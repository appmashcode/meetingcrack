// Minimal client for OpenAI-compatible APIs (Groq first, Gemini and Cloudflare as backups)
// with friendly errors and rate-limit handling. Requests go through Electron's net.fetch
// (Chromium's network stack): it keeps HTTP/2 connections open and reuses them, so most
// calls skip the TLS handshake.
import { net } from 'electron'
import type { ProviderId } from '@shared/types'

export type { ProviderId }

export const GROQ_BASE = 'https://api.groq.com/openai/v1'

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  groq: 'Groq',
  gemini: 'Gemini',
  cloudflare: 'Cloudflare',
  local: 'Local AI'
}

/** Where one chat request goes: a provider, its key and the model to use there. */
export interface Target {
  provider: ProviderId
  base: string
  apiKey: string
  model: string
  /**
   * Groq only: throw a rate limit at once instead of waiting it out, because a backup
   * provider is ready to take the request.
   */
  failFast?: boolean
}

export const groqTarget = (apiKey: string, model: string, failFast = false): Target => ({
  provider: 'groq',
  base: GROQ_BASE,
  apiKey,
  model,
  failFast
})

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

/** One limit Groq reports in its x-ratelimit-* headers (e.g. requests per day, tokens per minute). */
export interface RateBucket {
  limit: number
  remaining: number
  /** Time until the bucket is full again, in ms. */
  resetMs: number
}

export interface RateInfo {
  requests?: RateBucket
  tokens?: RateBucket
}

type RateHandler = (apiKey: string, model: string, info: RateInfo) => void
let onRate: RateHandler = () => undefined

/** Receives the remaining Groq limits after every response. */
export function setRateHandler(handler: RateHandler): void {
  onRate = handler
}

/** Parses Groq durations such as "14m24s", "3.982s", "2h52m48s" or "120ms". */
function parseDuration(text: string | null): number {
  if (!text) return 0
  let ms = 0
  for (const [, num, unit] of text.matchAll(/([\d.]+)(ms|h|m|s)/g)) {
    const n = Number(num)
    ms += unit === 'h' ? n * 3_600_000 : unit === 'm' ? n * 60_000 : unit === 's' ? n * 1000 : n
  }
  return Math.round(ms)
}

function readRate(res: Response): RateInfo {
  const bucket = (kind: string): RateBucket | undefined => {
    const limit = Number(res.headers.get(`x-ratelimit-limit-${kind}`))
    const remaining = Number(res.headers.get(`x-ratelimit-remaining-${kind}`))
    if (!Number.isFinite(limit) || !limit || !Number.isFinite(remaining)) return undefined
    return { limit, remaining, resetMs: parseDuration(res.headers.get(`x-ratelimit-reset-${kind}`)) }
  }
  return { requests: bucket('requests'), tokens: bucket('tokens') }
}

/**
 * Reasoning models think before they answer: keep that short (or off) so answers stay fast. A test
 * question (multiple choice, an order, code) thinks more, where being right matters more than a
 * second: with little thought the model sorted the steps before it named their letters.
 */
function reasoningOptions(t: Target, think = false): Record<string, unknown> {
  if (t.provider === 'gemini') return { reasoning_effort: think ? 'low' : 'none' }
  // On the graphics card thinking would take far too long.
  if (t.provider === 'local') return { chat_template_kwargs: { enable_thinking: false } }
  return /gpt-oss|qwen/i.test(t.model) ? { reasoning_effort: think ? 'medium' : 'low' } : {}
}

/** Room for the model's (hidden) reasoning on top of the visible answer. */
const REASONING_TOKENS = 400
const THINKING_TOKENS = 2500

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function retryAfterMs(res: Response): number {
  const header = res.headers.get('retry-after')
  const secs = header ? Number(header) : NaN
  return Number.isFinite(secs) ? secs * 1000 : 2000
}

async function friendlyError(res: Response, provider: ProviderId = 'groq'): Promise<GroqError> {
  const name = PROVIDER_NAMES[provider]
  let detail = ''
  try {
    const body = await res.json()
    detail = body?.error?.message ?? ''
  } catch {
    /* body was not JSON */
  }
  switch (res.status) {
    case 401:
      return new GroqError(`${name} API key is invalid. Add a valid key in Settings.`, 401)
    case 403:
      return new GroqError(`${name} blocked the request (403). Check the key or account.`, 403)
    case 413:
      return new GroqError('Audio or context is too large. Shorten the context a little.', 413)
    case 429:
      return new GroqError(
        provider === 'groq'
          ? 'Groq free limit reached on all accounts. Try again shortly, add another account in Settings, or pick a smaller model.'
          : `${name} free limit reached. Try again shortly.`,
        429
      )
    default:
      return new GroqError(
        `${name} error ${res.status}${detail ? `: ${detail}` : ''}`.slice(0, 300),
        res.status
      )
  }
}

async function request(t: Target, path: string, init: () => RequestInit): Promise<unknown> {
  return (await requestRaw(t, path, init)).json()
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled')
    this.name = 'CancelledError'
  }
}

/**
 * Runs a request. On a Groq rate limit it moves to another Groq account at once when one is
 * available. Without one it either throws right away (failFast: a backup provider takes
 * over) or retries 429/5xx a couple of times when the wait is short. Backup providers never
 * wait: the caller moves on to the next one instead.
 */
async function requestRaw(t: Target, path: string, init: () => RequestInit, cancel?: AbortSignal): Promise<Response> {
  const name = PROVIDER_NAMES[t.provider]
  const isGroq = t.provider === 'groq'
  let apiKey = t.apiKey
  const model = t.model
  if (!apiKey) throw new GroqError(`${name} API key missing. Add a key in Settings.`)
  const tried = new Set<string>()
  for (let attempt = 0; ; attempt++) {
    if (cancel?.aborted) throw new CancelledError()
    let res: Response
    try {
      const opts = init()
      const timeout = AbortSignal.timeout(45_000)
      res = await net.fetch(`${t.base}${path}`, {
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
          ? `${name} took too long to respond. Please try again.`
          : t.provider === 'local'
            ? // The local AI runs on this PC: no internet is involved, it is loading or has stopped.
              'Local AI is not answering: it may still be loading, or it stopped. Wait a moment and try again.'
            : `Could not reach ${name}. Check your internet connection.`
      )
    }
    if (isGroq) {
      const rate = readRate(res)
      if (model && (rate.requests || rate.tokens)) onRate(apiKey, model, rate)
    }
    if (res.ok) return res

    const wait = retryAfterMs(res)
    if (!isGroq) {
      // A backup provider: one quick retry on a server hiccup, otherwise let the caller move on.
      if (res.status >= 500 && attempt < 1) {
        await sleep(400)
        continue
      }
      throw await friendlyError(res, t.provider)
    }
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
    const retriable = (res.status === 429 && !t.failFast) || res.status >= 500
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
  languageCode?: string,
  prompt?: string
): Promise<TranscriptionOut> {
  const body = (await request(groqTarget(apiKey, model), '/audio/transcriptions', () => {
    const form = new FormData()
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav')
    form.append('model', model)
    form.append('response_format', 'verbose_json')
    form.append('temperature', '0')
    if (languageCode) form.append('language', languageCode)
    if (prompt) form.append('prompt', prompt)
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
  t: Target,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number } = {}
): Promise<T> {
  const body = (await request(t, '/chat/completions', () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: t.model,
      messages,
      temperature: opts.temperature ?? 0.4,
      max_tokens: (opts.maxTokens ?? 800) + REASONING_TOKENS,
      response_format: { type: 'json_object' },
      ...reasoningOptions(t)
    })
  }))) as { choices?: { message?: { content?: string } }[] }

  const content = body.choices?.[0]?.message?.content ?? ''
  return parseJson<T>(content)
}

/**
 * Streaming chat completion: calls onDelta with each piece of text as the model produces it,
 * so the first words reach the screen long before the whole answer is done.
 */
export async function chatStream(
  t: Target,
  messages: ChatMessage[],
  onDelta: (text: string) => void,
  opts: { temperature?: number; maxTokens?: number; signal?: AbortSignal; think?: boolean } = {}
): Promise<string> {
  const res = await requestRaw(
    t,
    '/chat/completions',
    () => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: t.model,
        messages,
        temperature: opts.temperature ?? 0.5,
        max_tokens: (opts.maxTokens ?? 600) + (opts.think ? THINKING_TOKENS : REASONING_TOKENS),
        stream: true,
        ...reasoningOptions(t, opts.think)
      })
    }),
    opts.signal
  )
  if (!res.body) throw new GroqError(`No stream received from ${PROVIDER_NAMES[t.provider]}. Please try again.`)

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
  await request(groqTarget(apiKey, ''), '/models', () => ({ method: 'GET' }))
}

/** Checks a backup provider's key and model with the smallest chat request it accepts. */
export async function testTarget(t: Target): Promise<void> {
  await request(t, '/chat/completions', () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: t.model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 8 })
  }))
}

/** Half a second of silence as a 16 kHz WAV, the smallest possible Whisper request. */
function silentWav(): ArrayBuffer {
  const samples = 8000
  const buf = new ArrayBuffer(44 + samples * 2)
  const v = new DataView(buf)
  const str = (o: number, t: string): void => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + samples * 2, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 16000, true)
  v.setUint32(28, 32000, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, samples * 2, true)
  return buf
}

/**
 * Asks Groq for a model's current limits with the cheapest request it accepts. Costs one
 * request (and a few tokens) of that model's limit. Never switches accounts.
 */
export async function probeLimits(apiKey: string, model: string): Promise<RateInfo> {
  const opts = /whisper/i.test(model)
    ? (() => {
        const form = new FormData()
        form.append('file', new Blob([silentWav()], { type: 'audio/wav' }), 'probe.wav')
        form.append('model', model)
        return { method: 'POST', body: form }
      })()
    : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 })
      }
  const res = await net.fetch(`${GROQ_BASE}${/whisper/i.test(model) ? '/audio/transcriptions' : '/chat/completions'}`, {
    ...opts,
    headers: { Authorization: `Bearer ${apiKey}`, ...((opts as { headers?: Record<string, string> }).headers ?? {}) },
    signal: AbortSignal.timeout(20_000)
  })
  const rate = readRate(res)
  if (rate.requests || rate.tokens) onRate(apiKey, model, rate)
  if (!res.ok && res.status !== 400 && !rate.requests) throw await friendlyError(res)
  return rate
}
