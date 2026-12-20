import { MEETING_LANGUAGES } from '@shared/defaults'
import type {
  AnalyzeRequest,
  AnalyzeResult,
  AnswerRequest,
  ApiResult,
  ComposeRequest,
  ComposeResult,
  ExplainRequest,
  ExplainResult,
  ExtrasRequest,
  ExtrasResult,
  PronunciationTip,
  SummaryRequest,
  SummaryResult,
  TranscribeRequest,
  TranscribeResult
} from '@shared/types'
import {
  CancelledError,
  chatJson,
  chatStream,
  GroqError,
  groqTarget,
  PROVIDER_NAMES,
  testKey,
  transcribe as groqTranscribe,
  type ChatMessage,
  type ProviderId,
  type Target
} from './groq'
import {
  analyzePrompt,
  answerPrompt,
  composePrompt,
  explainPrompt,
  extrasPrompt,
  summaryPrompt
} from './prompts'
import { clearRest, isResting, markAnswered, markListening, rest } from './aiStatus'
import { localLlmBase, localLlmReady } from './localLlm'
import { getApiKey, getProvider, getSettings, groqAvailable } from './store'
import { localSttReady, transcribeLocal } from './whisper'

// ---------- providers: Groq first, then free backups when Groq is busy ----------

type Role = 'fast' | 'smart'

/**
 * Models on the backup providers, picked for speed: measured first words ~0.3-0.5 s on
 * Cloudflare gpt-oss-20b and ~0.5-0.8 s on Gemini Flash-Lite (Cloudflare's 120b took ~2 s).
 */
const BACKUP_MODELS: Record<'cloudflare' | 'gemini', Record<Role, string>> = {
  cloudflare: { fast: '@cf/openai/gpt-oss-20b', smart: '@cf/openai/gpt-oss-20b' },
  gemini: { fast: 'gemini-3.1-flash-lite', smart: 'gemini-3.1-flash-lite' }
}

/** Backups the user switched on, set up and not resting after a failure, in order. */
function backupTargets(role: Role, only?: ProviderId): Target[] {
  const on = getSettings().backups
  const ok = (p: ProviderId): boolean => (only ? p === only : on[p as keyof typeof on] && !isResting(p))
  const list: Target[] = []
  const cf = getProvider('cloudflare')
  if (cf && ok('cloudflare')) {
    list.push({
      provider: 'cloudflare',
      base: `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/ai/v1`,
      apiKey: cf.key,
      model: BACKUP_MODELS.cloudflare[role]
    })
  }
  const gm = getProvider('gemini')
  if (gm && ok('gemini')) {
    list.push({
      provider: 'gemini',
      base: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: gm.key,
      model: BACKUP_MODELS.gemini[role]
    })
  }
  // Last: the model on this computer. Only while it is loaded (during a live session).
  if (localLlmReady() && ok('local')) {
    list.push({ provider: 'local', base: localLlmBase(), apiKey: 'local', model: 'local' })
  }
  return list
}

/** Where to send a chat request, best first. */
function targets(model: string, role: Role): Target[] {
  const backups = backupTargets(role)
  const key = getApiKey()
  // When every Groq account is known to be limited, go straight to a backup: no wasted round trip.
  const useGroq = key && (groqAvailable() || backups.length === 0)
  return [...(useGroq ? [groqTarget(key, model, backups.length > 0)] : []), ...backups]
}

/**
 * Runs a chat call on the first provider that works. A provider that is rate-limited, down or
 * rejects its key is put on cooldown and the next one is tried at once.
 * `started` tells it a stream already showed text, after which switching would repeat words.
 */
async function withFallback<T>(
  model: string,
  role: Role,
  run: (t: Target) => Promise<T>,
  started: () => boolean = () => false
): Promise<T> {
  const list = targets(model, role)
  if (!list.length) throw new GroqError('No AI key set. Add a Groq account in Settings.')
  let firstError: unknown = null
  for (const t of list) {
    try {
      const out = await run(t)
      markAnswered(t.provider)
      return out
    } catch (err) {
      if (err instanceof CancelledError || started()) throw err
      firstError ??= err
      const status = err instanceof GroqError ? err.status : 0
      if (t.provider !== 'groq') {
        // Bad key: leave it alone for a while. Limit or outage: try it again a little later.
        rest(t.provider, status === 401 || status === 403 ? 10 * 60_000 : t.provider === 'local' ? 15_000 : 60_000)
      }
      console.warn(`[ai] ${t.provider} failed (${status}):`, err instanceof Error ? err.message : err)
    }
  }
  throw firstError
}

function json<T>(model: string, role: Role, messages: ChatMessage[], opts: { temperature?: number; maxTokens?: number }): Promise<T> {
  return withFallback(model, role, (t) => chatJson<T>(t, messages, opts))
}

/** Phrases Whisper is known to invent on silence or music. */
const HALLUCINATIONS = new Set([
  'thank you',
  'thank you.',
  'thanks for watching',
  'thank you for watching',
  'thank you so much for watching',
  'please subscribe',
  'subtitles by the amara.org community',
  'you',
  'bye',
  '.'
])

/** On silence Whisper sometimes just repeats its prompt back: drop that. */
function echoesPrompt(text: string, prompt?: string): boolean {
  if (!prompt) return false
  const norm = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const t = norm(text)
  return t.length > 0 && norm(prompt).endsWith(t)
}

async function wrap<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Pronunciation tips, keeping only words that really are in the text (small models copy the example). */
function tips(v: unknown, text: string): PronunciationTip[] {
  if (!Array.isArray(v)) return []
  const lower = text.toLowerCase()
  return v
    .map((t) => ({ word: str(t?.word), say: str(t?.say) }))
    .filter((t) => t.word && t.say && lower.includes(t.word.toLowerCase()))
    .slice(0, 4)
}

const EXTRA_CODES: Record<string, string> = {
  bn: 'Bengali',
  fa: 'Persian',
  id: 'Indonesian',
  ko: 'Korean',
  pl: 'Polish',
  sv: 'Swedish',
  uk: 'Ukrainian',
  vi: 'Vietnamese',
  ms: 'Malay',
  pa: 'Punjabi'
}

/** Whisper may report "english" or "en"; the rest of the app wants "English". */
function languageName(lang: string): string {
  const l = lang.trim().toLowerCase()
  if (!l) return ''
  const byCode = MEETING_LANGUAGES.find((m) => m.code === l)?.name ?? EXTRA_CODES[l]
  if (byCode) return byCode
  return l[0].toUpperCase() + l.slice(1)
}

export function transcribe(req: TranscribeRequest): Promise<ApiResult<TranscribeResult>> {
  return wrap(async () => {
    const s = getSettings()
    const forced = MEETING_LANGUAGES.find((l) => l.name === s.meetingLanguage)
    // Only force the language for the other person; the user may speak their own language.
    const code = req.speaker === 'them' ? forced?.code : undefined
    // Whisper copies the style and spelling of the prompt: recent words keep names and terms right.
    const prompt = req.prompt?.slice(-220)
    let out: Awaited<ReturnType<typeof groqTranscribe>> | null = null
    let engine: 'local' | 'groq' = 'local'
    if (s.localStt && localSttReady()) {
      out = await transcribeLocal(req.audio, code, prompt).catch((err) => {
        console.warn('[stt] local Whisper failed, using Groq:', err instanceof Error ? err.message : err)
        return null
      })
    }
    if (!out) {
      engine = 'groq'
      out = await groqTranscribe(getApiKey(), s.sttModel, req.audio, code, prompt)
    }

    markListening(engine)
    const seconds = Math.max(0, req.audio.byteLength - 44) / 32000
    const normalized = out.text.toLowerCase().replace(/[!?.,\s]+$/g, '').trim()
    const isNoise =
      !out.text ||
      out.noSpeechProb > 0.7 ||
      // Local Whisper does not report how sure it is that there was speech: drop these outright.
      (HALLUCINATIONS.has(normalized) && (engine === 'local' || seconds < 1.5 || out.noSpeechProb > 0.15)) ||
      normalized.includes('amara.org')
    return {
      text: isNoise || echoesPrompt(out.text, prompt) ? '' : out.text,
      language: forced && req.speaker === 'them' ? forced.name : languageName(out.language),
      engine
    }
  })
}

export function analyze(req: AnalyzeRequest): Promise<ApiResult<AnalyzeResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = analyzePrompt(s, req.text, req.language, req.history)
    const r = await json<Record<string, unknown>>(
      s.fastModel,
      'fast',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.1, maxTokens: 400 }
    )
    const isQuestion = r.is_question === true || r.is_question === 'true'
    return {
      translation: str(r.translation),
      isQuestion,
      question: isQuestion ? str(r.question) || req.text : ''
    }
  })
}

/** Streams the answer text; each piece goes to onDelta as soon as Groq sends it. */
export function answer(
  req: AnswerRequest,
  onDelta: (text: string) => void,
  signal?: AbortSignal
): Promise<ApiResult<{ answer: string }>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = answerPrompt(
      s,
      req.question,
      req.language,
      req.history,
      req.length,
      req.style,
      req.simplify
    )
    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
    let sent = false
    const text = await withFallback(
      s.turboAnswers ? s.fastModel : s.smartModel,
      s.turboAnswers ? 'fast' : 'smart',
      (t) =>
        chatStream(
          t,
          messages,
          (d) => {
            sent = true
            onDelta(d)
          },
          { temperature: 0.5, maxTokens: 600, signal }
        ),
      () => sent
    )
    const clean = text.trim().replace(/^["“]|["”]$/g, '').trim()
    if (!clean) throw new Error('The AI returned an empty answer. Please try again.')
    return { answer: clean }
  })
}

/** Meaning + pronunciation, fetched with the fast model after the answer is shown. */
export function answerExtras(req: ExtrasRequest): Promise<ApiResult<ExtrasResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = extrasPrompt(s, req.answer, req.language)
    const r = await json<Record<string, unknown>>(
      s.fastModel,
      'fast',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.2, maxTokens: 500 }
    )
    return { meaning: str(r.meaning), pronunciation: tips(r.pronunciation, req.answer) }
  })
}

/** Opens the HTTPS connection to Groq early so the first real request skips the handshake. */
export function warmup(): void {
  const key = getApiKey()
  if (key) testKey(key).catch(() => undefined)
}

/** Checks a backup with a tiny request. */
export async function testBackup(id: 'gemini' | 'cloudflare' | 'local'): Promise<ApiResult<null>> {
  return wrap(async () => {
    const t = backupTargets('fast', id)[0]
    if (!t) throw new Error(id === 'local' ? 'The local AI is not loaded yet.' : `${PROVIDER_NAMES[id]} is not set up.`)
    await chatJson<unknown>(t, [{ role: 'user', content: 'Reply with {"ok":true}' }], { maxTokens: 20 }).catch((err) => {
      // A reply that is not JSON still proves the key works.
      if (err instanceof GroqError && err.status === 0 && /read the AI response/.test(err.message)) return
      throw err
    })
    clearRest(id)
    return null
  })
}

export function explain(req: ExplainRequest): Promise<ApiResult<ExplainResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = explainPrompt(s, req.question, req.language, req.history)
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.2, maxTokens: 600 }
    )
    const terms = Array.isArray(r.key_terms) ? r.key_terms : []
    return {
      explanation: str(r.explanation),
      expectedAnswer: str(r.expected_answer),
      keyTerms: terms
        .map((t) => ({ term: str(t?.term), meaning: str(t?.meaning) }))
        .filter((t) => t.term && t.meaning)
        .slice(0, 4)
    }
  })
}

export function compose(req: ComposeRequest): Promise<ApiResult<ComposeResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = composePrompt(s, req.input, req.language, req.history, req.style)
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.3, maxTokens: 700 }
    )
    const text = str(r.text)
    if (!text) throw new Error('The AI returned an empty answer. Please try again.')
    return { text, meaning: str(r.meaning), pronunciation: tips(r.pronunciation, text) }
  })
}

export function summarize(req: SummaryRequest): Promise<ApiResult<SummaryResult>> {
  return wrap(async () => {
    if (!req.history.length) throw new Error('Nothing has been recorded yet.')
    const s = getSettings()
    const [system, user] = summaryPrompt(s, req.history)
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.2, maxTokens: 1200 }
    )
    const list = (v: unknown): string[] =>
      Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 10) : []
    return {
      overview: str(r.overview),
      overviewNative: str(r.overview_native),
      keyPoints: list(r.key_points),
      actionItems: list(r.action_items)
    }
  })
}
