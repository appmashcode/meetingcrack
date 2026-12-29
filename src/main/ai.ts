import { MEETING_LANGUAGES } from '@shared/defaults'
import { isCodingTask } from '@shared/code'
import { isMultipleChoice } from '@shared/choice'
import { isTypedAnswer } from '@shared/asked'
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
  PreparedAnswer,
  PrepareRequest,
  FieldRequest,
  PronunciationTip,
  ReadyAnswerRequest,
  SkillsRequest,
  Story,
  StoryDraft,
  StoryRequest,
  SummaryRequest,
  SummaryResult,
  TranscribeRequest,
  TranscribeResult
} from '@shared/types'
import type { ListenerId, Settings } from '@shared/types'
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
  skillsPrompt,
  extrasPrompt,
  customInstructions,
  preparePrompt,
  spokenWords,
  fieldPrompt,
  readyAnswerPrompt,
  storyPrompt,
  summaryPrompt
} from './prompts'
import { similarity } from '@shared/match'
import { QUESTION_BANK } from './questionBank'
import { pickTheme } from '@shared/storyThemes'
import { clearRest, isResting, markAnswered, markListening, rest } from './aiStatus'
import { getLocalLlmStatus, localLlmBase, localLlmReady, startLocalLlm } from './localLlm'
import { getApiKey, getProvider, getSettings, groqAvailable } from './store'
import { localSttReady, startLocalStt, transcribeLocal } from './whisper'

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

/** Where a backup provider is reached, if it is set up (and, for the local AI, loaded). */
function providerTarget(p: Exclude<ProviderId, 'groq'>, role: Role): Target | null {
  if (p === 'cloudflare') {
    const cf = getProvider('cloudflare')
    return cf
      ? {
          provider: 'cloudflare',
          base: `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/ai/v1`,
          apiKey: cf.key,
          model: BACKUP_MODELS.cloudflare[role]
        }
      : null
  }
  if (p === 'gemini') {
    const gm = getProvider('gemini')
    return gm
      ? {
          provider: 'gemini',
          base: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: gm.key,
          model: BACKUP_MODELS.gemini[role]
        }
      : null
  }
  // The model on this computer: only while it is loaded (during a live session).
  return localLlmReady() ? { provider: 'local', base: localLlmBase(), apiKey: 'local', model: 'local' } : null
}

/** The engine the user put first among those switched on: the one answers normally come from. */
function mainProvider(): ProviderId | undefined {
  const s = getSettings()
  return s.answerOrder.find((p) => s.backups[p])
}

/** Where to send a chat request, in the order the user chose, skipping what is off, missing or resting. */
function targets(model: string, role: Role): Target[] {
  const s = getSettings()
  const list: Target[] = []
  for (const p of s.answerOrder) {
    if (!s.backups[p]) continue
    if (p === 'groq') {
      const key = getApiKey()
      if (key) list.push(groqTarget(key, model, false))
    } else if (!isResting(p)) {
      const t = providerTarget(p, role)
      if (t) list.push(t)
    }
  }
  // When every Groq account is known to be limited, skip it: no wasted round trip.
  const others = list.filter((t) => t.provider !== 'groq')
  const out = groqAvailable() || others.length === 0 ? list : others
  // Groq gives up at once on a limit when something else can take over.
  return out.map((t, i) => (t.provider === 'groq' ? { ...t, failFast: i < out.length - 1 } : t))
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
  let list = targets(model, role)
  // Only the local AI is on and it is still loading (the first seconds of a meeting): wait for it.
  if (!list.length && getSettings().backups.local && getLocalLlmStatus().state === 'starting') {
    await startLocalLlm()
    list = targets(model, role)
  }
  if (!list.length) {
    const s = getSettings()
    const local = getLocalLlmStatus()
    throw new GroqError(
      s.backups.local && local.state === 'missing'
        ? 'The local AI is not installed, and the online engines are off. Install it, or turn on Groq, in Settings.'
        : s.backups.local && local.state === 'error'
          ? `The local AI could not start (${local.message}). Turn on Groq in Settings.`
          : s.backups.local
            ? 'The local AI is not ready yet. Try again in a moment, or turn on Groq in Settings.'
            : 'Every answer engine is off or not set up. Turn one on in Settings.'
    )
  }
  let firstError: unknown = null
  for (const t of list) {
    try {
      const out = await run(t)
      markAnswered(t.provider, t.provider === mainProvider())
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
function echoesPrompt(text: string, prompt?: string, words?: string): boolean {
  const norm = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const t = norm(text)
  if (!t) return false
  if (prompt && norm(prompt).endsWith(t)) return true
  // A run of the user's own names and terms on its own is the glossary read back, not speech.
  return !!words && t.length >= 12 && norm(words).includes(t)
}

/**
 * The user's name, role and the technical words in their details, so Whisper spells them right
 * from the first line of the meeting ("NestJS", "PostgreSQL", their own name).
 */
function glossary(s: Settings): string {
  const ctx = s.contexts[s.mode] as unknown as Record<string, string>
  const text = [ctx.skills, ctx.project, ctx.currentTasks, ctx.agenda].filter(Boolean).join(' ')
  const terms = [...new Set(text.match(/[A-Za-z][\w.+#-]*[\w+#]/g) ?? [])].filter(
    (w) => /[A-Z]/.test(w.slice(1)) || /[.#+\d]/.test(w)
  )
  let out = [s.profile.name, s.profile.role].filter(Boolean).join(', ')
  for (const w of terms) {
    if (out.length + w.length > 140) break
    out += (out ? ', ' : '') + w
  }
  return out ? out + '.' : ''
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
    const words = glossary(s)
    const prompt = [words, req.prompt?.slice(-160)].filter(Boolean).join(' ') || undefined
    if (req.partial) {
      // Only on this computer: a look at unfinished speech must not spend the Groq limit.
      if (!s.localStt || !localSttReady()) return { text: '', language: '', engine: 'local' as const }
      const part = await transcribeLocal(req.audio, code, prompt, true, true)
      const t = part.text.toLowerCase().replace(/[!?.,\s]+$/g, '').trim()
      const noise = !part.text || HALLUCINATIONS.has(t) || echoesPrompt(part.text, req.prompt, words)
      return { text: noise ? '' : part.text, language: forced && req.speaker === 'them' ? forced.name : languageName(part.language), engine: 'local' as const }
    }
    let out: Awaited<ReturnType<typeof groqTranscribe>> | null = null
    let engine: ListenerId = 'local'
    let firstError: unknown = null
    // Try the listeners in the order the user chose; the next one takes over if one fails.
    for (const id of s.listenOrder) {
      try {
        // Whisper is loaded only while it can be needed: wait for it if it is still loading.
        if (id === 'local' && s.localStt && !localSttReady()) await startLocalStt()
        if (id === 'local' && s.localStt && localSttReady()) out = await transcribeLocal(req.audio, code, prompt, req.speaker === 'them')
        else if (id === 'groq' && s.groqStt && getApiKey()) out = await groqTranscribe(getApiKey(), s.sttModel, req.audio, code, prompt)
        else continue
        engine = id
        break
      } catch (err) {
        firstError ??= err
        console.warn(`[stt] ${id} failed:`, err instanceof Error ? err.message : err)
      }
    }
    if (!out) {
      if (firstError) throw firstError
      throw new GroqError('Listening is off or not ready. Turn on Local Whisper or Groq Whisper in Settings.')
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
      text: isNoise || echoesPrompt(out.text, req.prompt, words) ? '' : out.text,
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
    // Code needs room for the whole solution and a steady hand. A test question (code, multiple
    // choice, an order) gets the larger model and more thought: being right matters more there.
    const code = isCodingTask(req.question)
    const test = code || isMultipleChoice(req.question) || isTypedAnswer(req.question)
    const text = await withFallback(
      s.turboAnswers && !test ? s.fastModel : s.smartModel,
      s.turboAnswers && !test ? 'fast' : 'smart',
      (t) =>
        chatStream(
          t,
          messages,
          (d) => {
            sent = true
            onDelta(d)
          },
          { temperature: test ? 0.2 : 0.5, maxTokens: code ? 1500 : 600, signal, think: test }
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
/**
 * The local AI reads the user's details once when the meeting starts, so the first question is
 * answered as quickly as the later ones (it keeps what it read and starts from there next time).
 */
export async function primeLocal(): Promise<void> {
  const s = getSettings()
  const t = s.backups.local ? providerTarget('local', 'smart') : null
  if (!t) return
  const [system, user] = answerPrompt(s, 'Hello.', 'English', [], s.answerLength, s.answerStyle, false)
  const stop = new AbortController()
  await chatStream(
    t,
    [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    () => stop.abort(),
    { maxTokens: 1, signal: stop.signal }
  ).catch(() => undefined)
}

export function warmup(): void {
  const s = getSettings()
  if (!s.backups.groq && !s.groqStt) return
  const key = getApiKey()
  if (key) testKey(key).catch(() => undefined)
}

/** Checks a backup with a tiny request. */
export async function testBackup(id: 'gemini' | 'cloudflare' | 'local'): Promise<ApiResult<null>> {
  return wrap(async () => {
    const t = providerTarget(id, 'fast')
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

/** True when some engine can write a reply right now (switched on, set up and not resting). */
export function canAnswer(): boolean {
  return targets(getSettings().smartModel, 'smart').length > 0
}

/** An online engine (not the local AI) can take a job right now. */
export function canAnswerOnline(): boolean {
  return targets(getSettings().smartModel, 'smart').some((t) => t.provider !== 'local')
}

/** Writes skills notes from the role alone (the CV is not used). */
export function skills(req: SkillsRequest): Promise<ApiResult<{ text: string }>> {
  return wrap(async () => {
    const role = str(req.role)
    if (!role) throw new Error('Pick your role first.')
    const s = getSettings()
    const [system, user] = skillsPrompt(role, str(req.name))
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.4, maxTokens: 900 }
    )
    const text = str(r.text).replace(/\*\*/g, '')
    if (!text) throw new Error('The AI returned nothing. Please try again.')
    return { text }
  })
}

/** Some models put the whole story, labelled, into one part: keep only that part's text. */
function onlyPart(text: string, key: keyof StoryDraft): string {
  const labels = /(?<!\[)\b(title|situation|task|action|result)\s*:/gi // not "[result: …]" placeholders
  const found = [...text.matchAll(labels)]
  if (found.length < 2) return text.replace(new RegExp(`^\\s*${key}\\s*:\\s*`, 'i'), '')
  const at = found.findIndex((m) => m[1].toLowerCase() === key)
  if (at < 0) return text
  const start = found[at].index! + found[at][0].length
  const end = at + 1 < found.length ? found[at + 1].index! : text.length
  return text.slice(start, end).trim().replace(/[.\s]+$/, '') + '.'
}

/** Each part stays as short as the form asks: a longer one has wandered into the other parts. */
const PART_SENTENCES: Record<keyof StoryDraft, number> = { title: 1, situation: 2, task: 2, action: 3, result: 2 }
function capSentences(text: string, key: keyof StoryDraft): string {
  const parts = text.split(/(?<=[.!?\]])\s+/)
  return parts.length > PART_SENTENCES[key] ? parts.slice(0, PART_SENTENCES[key]).join(' ') : text
}

/** Sentences that repeat another part of the story (some models retell it all in one part) go. */
function withoutCopies(text: string, draft: StoryDraft, key: keyof StoryDraft): string {
  const wordsOf = (t: string): string[] => t.toLowerCase().match(/[a-z0-9]+/g) ?? []
  const others = (Object.keys(draft) as (keyof StoryDraft)[])
    .filter((k) => k !== key && draft[k])
    .flatMap((k) => draft[k].split(/(?<=[.!?])\s+/))
    .map((t) => new Set(wordsOf(t)))
    .filter((s) => s.size)
  if (!others.length) return text
  const kept = text.split(/(?<=[.!?\]])\s+/).filter((sentence) => {
    const w = wordsOf(sentence)
    if (!w.length) return false
    return !others.some((o) => w.filter((x) => o.has(x)).length / w.length >= 0.8 && (o.size <= 8 || w.length >= 4))
  })
  return kept.join(' ').trim()
}

/** Custom Instructions or Rate & Availability, from everything the user filled in. */
export function writeField(req: FieldRequest): Promise<ApiResult<string>> {
  return wrap(async () => {
    if (req?.key !== 'custom' && req?.key !== 'rates') throw new Error('Unknown box.')
    const s = getSettings()
    const mode = req.mode === 'client' || req.mode === 'standup' ? req.mode : s.mode
    if (req.key === 'rates' && mode === 'standup') throw new Error('Standups have no rates.')
    const [system, user] = fieldPrompt(s, { key: req.key, current: str(req.current), mode })
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.3, maxTokens: 900 }
    )
    const text = str(r.text).replace(/\*\*/g, '')
    if (!text) throw new Error('The AI returned nothing. Please try again.')
    return text
  })
}

/** One "Ready answers" box of "Your details". */
export function writeReadyAnswer(req: ReadyAnswerRequest): Promise<ApiResult<string>> {
  return wrap(async () => {
    if (!['about', 'strengths', 'whyChange'].includes(req?.key)) throw new Error('Unknown box.')
    const s = getSettings()
    const details = Object.fromEntries(Object.entries(req.details ?? {}).map(([k, v]) => [k, str(v)]))
    const [system, user] = readyAnswerPrompt(s, { key: req.key, name: str(req.name), details })
    const r = await json<Record<string, unknown>>(
      s.smartModel,
      'smart',
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      { temperature: 0.3, maxTokens: 600 }
    )
    const text = str(r.text)
    if (!text) throw new Error('The AI returned nothing. Please try again.')
    return text
  })
}

/** A STAR story written from the user's notes, details and skills. */
export function writeStory(req: StoryRequest): Promise<ApiResult<StoryDraft>> {
  return wrap(async () => {
    const notes = str(req.notes)
    const keys = ['title', 'situation', 'task', 'action', 'result'] as const
    const given = Object.fromEntries(keys.map((k) => [k, str(req.draft?.[k])])) as StoryDraft
    const s = getSettings()
    // Standups share the skills of Client Call / Interview Mode.
    const c = s.mode === 'standup' ? s.contexts.client : s.contexts[s.mode]
    const known = notes || keys.some((k) => given[k]) || s.profile.role.trim() || c?.skills.trim()
    if (!known) throw new Error('Add your role and skills first, or write a few lines about what happened.')
    const part = req.part && keys.includes(req.part) ? req.part : undefined
    // One part, or every empty part (all of them, rewritten, when nothing is empty).
    const empty = keys.filter((k) => !given[k])
    const rewrite = !part && !empty.length
    const write = part ? [part] : rewrite ? [...keys] : empty
    const list: Story[] = Array.isArray(req.stories)
      ? req.stories.slice(0, 12).map((st) => ({
          id: str(st?.id),
          title: str(st?.title),
          situation: str(st?.situation),
          task: str(st?.task),
          action: str(st?.action),
          result: str(st?.result)
        }))
      : s.stories
    const others = list.filter((st) => st.id !== req.id && (st.situation || st.action))
    // A new story with nothing to go on but the details: give it a theme the other stories do
    // not cover, so two stories never tell the same kind of thing.
    const fresh = !notes && !rewrite && write.includes('situation') && write.includes('action')
    const tried: string[] = []
    const skills = c?.skills ?? ''
    const about = others.map((st) => `${st.title} ${st.task}`)

    const attempt = async (): Promise<StoryDraft> => {
      const theme = fresh ? pickTheme(about, skills, tried) : null
      if (theme) tried.push(theme.id)
      const [system, user] = storyPrompt(s, notes, given, write, { others, theme: theme?.about, earlier: rewrite ? given : undefined })
      const r = await json<Record<string, unknown>>(
        s.smartModel,
        'smart',
        [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ],
        { temperature: notes ? 0.3 : 0.2, maxTokens: part ? 260 : 700 }
      )
      // Rewriting the whole story: nothing of the old text is "kept", so nothing is filtered out.
      const kept = rewrite ? { ...given, title: '', situation: '', task: '', action: '', result: '' } : given
      const draft = { ...given }
      for (const k of write) {
        draft[k] = k === 'title' ? str(r[k]).slice(0, 120) : capSentences(withoutCopies(onlyPart(str(r[k]), k), kept, k), k)
      }
      if (!write.some((k) => draft[k])) throw new Error('The AI returned nothing. Please try again.')
      // A part the AI left out keeps what the user had.
      for (const k of write) if (!draft[k]) draft[k] = given[k]
      return draft
    }

    let draft = await attempt()
    // Still too close to a story the user has: once more, on the next theme.
    const gist = (st: StoryDraft): string => `${st.title} ${st.situation} ${st.task}`
    if (fresh && others.some((o) => similarity(gist(o), gist(draft)) >= 0.4)) draft = await attempt()
    return draft
  })
}

/** Likely questions with answers, a few at a time (each call stays well inside the time limit). */
export function prepare(req: PrepareRequest): Promise<ApiResult<Omit<PreparedAnswer, 'id'>[]>> {
  return wrap(async () => {
    const s = getSettings()
    const questions = (Array.isArray(req.questions) ? req.questions : []).map(str).filter(Boolean).slice(0, 5)
    const count = Math.min(5, Math.max(1, Number(req.count) || 5))
    const skip = (Array.isArray(req.skip) ? req.skip : []).map(str).filter(Boolean)
    const ask = async (n: number, avoid: string[], given = questions): Promise<{ question: string; answer: string }[]> => {
      const [system, user] = preparePrompt(s, n, avoid, given)
      const r = await json<Record<string, unknown>>(
        s.smartModel,
        'smart',
        [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ],
        { temperature: 0.25, maxTokens: 320 * (given.length || n) }
      )
      return (Array.isArray(r.items) ? r.items : [])
        .map((x) => ({ question: str(x?.question), answer: str(x?.answer).replace(/^["“]|["”]$/g, '') }))
        .filter((x) => x.question && x.answer)
    }
    let out: { question: string; answer: string }[]
    if (questions.length) {
      // Answers to given questions keep the user's own wording of the question.
      const items = await ask(questions.length, [])
      out = questions.map((q, i) => ({ question: q, answer: items[i]?.answer ?? '' })).filter((x) => x.answer)
    } else {
      // Small models often list the questions they were told are prepared already: those are
      // dropped here. While the AI still comes up with new ones it is asked again; once it does
      // not, common questions for this meeting type that are not prepared yet are answered instead.
      out = []
      const seen = [...skip]
      const isNew = (q: string): boolean => !seen.some((x) => similarity(x, q) >= 0.6)
      for (let tries = 0; tries < 2 && out.length < count; tries++) {
        const before = out.length
        for (const x of await ask(count - out.length, seen)) {
          if (out.length >= count || !isNew(x.question)) continue
          seen.push(x.question)
          out.push(x)
        }
        if (out.length === before) break
      }
      const common = QUESTION_BANK[s.mode].filter(isNew).slice(0, count - out.length)
      if (common.length) {
        const items = await ask(common.length, [], common)
        common.forEach((q, i) => items[i]?.answer && out.push({ question: q, answer: items[i].answer }))
      }
    }
    if (!out.length) throw new Error('The AI returned nothing. Please try again.')
    // Written five at a time, a long introduction the user asked for comes out cut short: write
    // that one again on its own, where the model keeps to the length.
    const want = spokenWords(customInstructions(s))
    const intro = /\b(yourself|introduce|introduction|about you)\b/i
    const short = want && out.findIndex((x) => intro.test(x.question) && x.answer.split(/\s+/).length < want.min * 0.85)
    if (want && typeof short === 'number' && short >= 0 && questions.length !== 1) {
      const again = await prepare({ count: 1, skip: [], questions: [out[short].question] })
      if (again.ok && again.data[0]) out[short] = { ...out[short], answer: again.data[0].answer }
    }
    return out.slice(0, questions.length || count)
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
