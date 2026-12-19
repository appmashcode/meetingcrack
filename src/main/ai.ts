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
import { chatJson, chatStream, testKey, transcribe as groqTranscribe } from './groq'
import {
  analyzePrompt,
  answerPrompt,
  composePrompt,
  explainPrompt,
  extrasPrompt,
  summaryPrompt
} from './prompts'
import { getApiKey, getSettings } from './store'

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

async function wrap<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function tips(v: unknown): PronunciationTip[] {
  if (!Array.isArray(v)) return []
  return v
    .map((t) => ({ word: str(t?.word), say: str(t?.say) }))
    .filter((t) => t.word && t.say)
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
    const out = await groqTranscribe(getApiKey(), s.sttModel, req.audio, code)

    const normalized = out.text.toLowerCase().replace(/[!?.,\s]+$/g, '').trim()
    const isNoise =
      !out.text ||
      out.noSpeechProb > 0.7 ||
      (HALLUCINATIONS.has(normalized) && out.noSpeechProb > 0.15) ||
      normalized.includes('amara.org')
    return {
      text: isNoise ? '' : out.text,
      language: forced && req.speaker === 'them' ? forced.name : languageName(out.language)
    }
  })
}

export function analyze(req: AnalyzeRequest): Promise<ApiResult<AnalyzeResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = analyzePrompt(s, req.text, req.language, req.history)
    const r = await chatJson<Record<string, unknown>>(
      getApiKey(),
      s.fastModel,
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
    const text = await chatStream(
      getApiKey(),
      s.turboAnswers ? s.fastModel : s.smartModel,
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      onDelta,
      { temperature: 0.5, maxTokens: 600, signal }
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
    const r = await chatJson<Record<string, unknown>>(
      getApiKey(),
      s.fastModel,
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.2, maxTokens: 500 }
    )
    return { meaning: str(r.meaning), pronunciation: tips(r.pronunciation) }
  })
}

/** Opens the HTTPS connection to Groq early so the first real request skips the handshake. */
export function warmup(): void {
  const key = getApiKey()
  if (key) testKey(key).catch(() => undefined)
}

export function explain(req: ExplainRequest): Promise<ApiResult<ExplainResult>> {
  return wrap(async () => {
    const s = getSettings()
    const [system, user] = explainPrompt(s, req.question, req.language, req.history)
    const r = await chatJson<Record<string, unknown>>(
      getApiKey(),
      s.smartModel,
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
    const r = await chatJson<Record<string, unknown>>(
      getApiKey(),
      s.smartModel,
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.3, maxTokens: 700 }
    )
    const text = str(r.text)
    if (!text) throw new Error('The AI returned an empty answer. Please try again.')
    return { text, meaning: str(r.meaning), pronunciation: tips(r.pronunciation) }
  })
}

export function summarize(req: SummaryRequest): Promise<ApiResult<SummaryResult>> {
  return wrap(async () => {
    if (!req.history.length) throw new Error('Nothing has been recorded yet.')
    const s = getSettings()
    const [system, user] = summaryPrompt(s, req.history)
    const r = await chatJson<Record<string, unknown>>(
      getApiKey(),
      s.smartModel,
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
