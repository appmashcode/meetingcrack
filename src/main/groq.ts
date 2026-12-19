// Minimal Groq client (OpenAI-compatible API) with friendly errors and rate-limit retries.
// Requests go through Electron's net.fetch (Chromium's network stack): it keeps HTTP/2
// connections to Groq open and reuses them, so most calls skip the TLS handshake.
import { net } from 'electron'

const BASE = 'https://api.groq.com/openai/v1'

export class GroqError extends Error {
  constructor(
    message: string,
    readonly status = 0
  ) {
    super(message)
  }
}

/**
 * Called when Groq rate-limits (429) or rejects (401) a key. Returns another key to try
 * (another Groq account), or null when there is none.
 */
type LimitHandler = (apiKey: string, waitMs: number, status: number) => string | null
let onLimited: LimitHandler = () => null

export function setLimitHandler(handler: LimitHandler): void {
  onLimited = handler
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function retryAfterMs(res: Response): number {
  const header = res.headers.get('retry-after')
  const secs = header ? Number(header) : NaN
  return Number.isFinite(secs) ? secs * 1000 : 2000
}

async function friendlyError(res: Response): Promise<GroqError> {
  let detail = ''
  try {
    const body = await res.json()
    detail = body?.error?.message ?? ''
  } catch {
    /* body was not JSON */
  }
  switch (res.status) {
    case 401:
      return new GroqError('Groq API key is invalid. Add a valid key in Settings.', 401)
    case 403:
      return new GroqError('Groq blocked the request (403). Check the key or account.', 403)
    case 413:
      return new GroqError('Audio or context is too large. Shorten the context a little.', 413)
    case 429:
      return new GroqError(
        'Groq free limit reached on all accounts. Try again shortly, add another account in Settings, or pick a smaller model.',
        429
      )
    default:
      return new GroqError(
        `Groq error ${res.status}${detail ? `: ${detail}` : ''}`.slice(0, 300),
        res.status
      )
  }
}

async function request(apiKey: string, path: string, init: () => RequestInit): Promise<unknown> {
  return (await requestRaw(apiKey, path, init)).json()
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled')
    this.name = 'CancelledError'
  }
}

/**
 * Runs a request. On a rate limit it moves to another Groq account at once when one is
 * available, otherwise it retries 429/5xx a couple of times when the wait is short.
 */
async function requestRaw(
  apiKey: string,
  path: string,
  init: () => RequestInit,
  cancel?: AbortSignal
): Promise<Response> {
  if (!apiKey) throw new GroqError('Groq API key missing. Add a key in Settings.')
  const tried = new Set<string>()
  for (let attempt = 0; ; attempt++) {
    if (cancel?.aborted) throw new CancelledError()
    let res: Response
    try {
      const opts = init()
      const timeout = AbortSignal.timeout(45_000)
      res = await net.fetch(`${BASE}${path}`, {
        ...opts,
        headers: { Authorization: `Bearer ${apiKey}`, ...(opts.headers ?? {}) },
        signal: cancel ? AbortSignal.any([timeout, cancel]) : timeout
      })
    } catch (err) {
      if (cancel?.aborted) throw new CancelledError()
      if (attempt < 1) {
        await sleep(500)
        continue
      }
      const msg = err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'network'
      throw new GroqError(
        msg === 'timeout'
          ? 'Groq took too long to respond. Please try again.'
          : 'Could not reach Groq. Check your internet connection.'
      )
    }
    if (res.ok) return res

    const wait = retryAfterMs(res)
    if (res.status === 429 || res.status === 401) {
      // Another account is faster than waiting out a limit, and the only fix for a bad key.
      tried.add(apiKey)
      const next = onLimited(apiKey, wait, res.status)
      if (next && !tried.has(next)) {
        apiKey = next
        attempt = -1
        continue
      }
    }
    const retriable = res.status === 429 || res.status >= 500
    if (retriable && attempt < 2 && wait <= 8000) {
      await sleep(wait)
      continue
    }
    throw await friendlyError(res)
  }
}

export interface TranscriptionOut {
  text: string
  language: string
  noSpeechProb: number
}

export async function transcribe(
  apiKey: string,
  model: string,
  wav: ArrayBuffer,
  languageCode?: string
): Promise<TranscriptionOut> {
  const body = (await request(apiKey, '/audio/transcriptions', () => {
    const form = new FormData()
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav')
    form.append('model', model)
    form.append('response_format', 'verbose_json')
    form.append('temperature', '0')
    if (languageCode) form.append('language', languageCode)
    return { method: 'POST', body: form }
  })) as {
    text?: string
    language?: string
    segments?: { no_speech_prob?: number }[]
  }

  const segs = body.segments ?? []
  const noSpeechProb = segs.length
    ? segs.reduce((sum, s) => sum + (s.no_speech_prob ?? 0), 0) / segs.length
    : 0
  return { text: (body.text ?? '').trim(), language: body.language ?? '', noSpeechProb }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Chat completion that must return a JSON object. */
export async function chatJson<T>(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number } = {}
): Promise<T> {
  const body = (await request(apiKey, '/chat/completions', () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 800,
      response_format: { type: 'json_object' }
    })
  }))) as { choices?: { message?: { content?: string } }[] }

  const content = body.choices?.[0]?.message?.content ?? ''
  return parseJson<T>(content)
}

/**
 * Streaming chat completion: calls onDelta with each piece of text as Groq produces it,
 * so the first words reach the screen long before the whole answer is done.
 */
export async function chatStream(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  onDelta: (text: string) => void,
  opts: { temperature?: number; maxTokens?: number; signal?: AbortSignal } = {}
): Promise<string> {
  const res = await requestRaw(
    apiKey,
    '/chat/completions',
    () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.5,
      max_tokens: opts.maxTokens ?? 600,
      stream: true
    })
    }),
    opts.signal
  )
  if (!res.body) throw new GroqError('No stream received from Groq. Please try again.')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    if (opts.signal?.aborted) {
      void reader.cancel()
      throw new CancelledError()
    }
    const { value, done } = await reader.read().catch((err) => {
      if (opts.signal?.aborted) throw new CancelledError()
      throw err
    })
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') return full
      try {
        const chunk = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] }
        const delta = chunk.choices?.[0]?.delta?.content
        if (delta) {
          full += delta
          onDelta(delta)
        }
      } catch {
        /* ignore keep-alive or partial lines */
      }
    }
  }
  return full
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch {
    // Models sometimes wrap JSON in prose or code fences: pull out the outer object.
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1)) as T
      } catch {
        /* fall through */
      }
    }
    throw new GroqError('Could not read the AI response. Please try again.')
  }
}

export async function testKey(apiKey: string): Promise<void> {
  await request(apiKey, '/models', () => ({ method: 'GET' }))
}
