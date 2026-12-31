import type {
  ListenerId,
  MeetingContexts,
  MeetingMode,
  PersonDetails,
  PreparedAnswer,
  ProviderId,
  Settings,
  Story,
  Workspace
} from './types'

/**
 * The "Your details" form: what interviewers often ask. Shared so the AI gets the same labels.
 * `long` fields are a few lines; `options` makes a choice list.
 */
export const PERSON_FIELDS: {
  key: keyof PersonDetails
  label: string
  placeholder: string
  section: 'Work' | 'Background' | 'Availability' | 'Links' | 'Ready answers'
  long?: boolean
  options?: string[]
}[] = [
  { key: 'title', section: 'Work', label: 'Current job title', placeholder: 'Example: Senior React Developer' },
  { key: 'company', section: 'Work', label: 'Current company', placeholder: 'Example: Systems Ltd (or Freelancer)' },
  { key: 'experience', section: 'Work', label: 'Total experience', placeholder: 'Example: 4 years' },
  { key: 'location', section: 'Work', label: 'City and country', placeholder: 'Example: Karachi, Pakistan' },
  { key: 'education', section: 'Background', label: 'Education', placeholder: 'Example: BS Computer Science, FAST, 2020' },
  { key: 'languages', section: 'Background', label: 'Languages you speak', placeholder: 'Example: English, Urdu' },
  { key: 'certifications', section: 'Background', label: 'Certifications', placeholder: 'Example: AWS Cloud Practitioner' },
  { key: 'noticePeriod', section: 'Availability', label: 'Notice period / can start', placeholder: 'Example: 1 month, or right away' },
  {
    key: 'workPreference',
    section: 'Availability',
    label: 'Work preference',
    placeholder: 'Choose',
    options: ['Remote', 'Hybrid', 'On-site', 'Any']
  },
  { key: 'linkedin', section: 'Links', label: 'LinkedIn', placeholder: 'linkedin.com/in/…' },
  { key: 'portfolio', section: 'Links', label: 'GitHub or portfolio', placeholder: 'github.com/… or your website' },
  {
    key: 'about',
    section: 'Ready answers',
    label: 'Tell me about yourself',
    placeholder: 'A few lines about you, your work and what you are good at.',
    long: true
  },
  {
    key: 'strengths',
    section: 'Ready answers',
    label: 'Your strengths',
    placeholder: 'Example: Fast learner, clean code, good with clients.',
    long: true
  },
  {
    key: 'whyChange',
    section: 'Ready answers',
    label: 'Why you are looking for a change',
    placeholder: 'Example: I want to work on bigger products and grow as a lead.',
    long: true
  }
]

/** Most stories kept: more would crowd what the AI reads for every answer. */
export const MAX_STORIES = 6
/** Most prepared answers per meeting type. */
export const MAX_PREPARED = 20
export const WPM_RANGE = { min: 80, max: 200, step: 10 }
export const HISTORY_DAYS = [0, 7, 30, 90]

/** Lowest meeting-window opacity: below this the text cannot be read at all. */
export const MIN_OPACITY = 0.3

export const ANSWER_ENGINES: ProviderId[] = ['groq', 'cloudflare', 'gemini', 'local']
export const LISTENERS: ListenerId[] = ['local', 'groq']

export const NATIVE_LANGUAGES = [
  'Roman Urdu',
  'Urdu',
  'Hindi',
  'Arabic',
  'Bengali',
  'Persian',
  'Turkish',
  'Indonesian',
  'Spanish',
  'Portuguese',
  'French',
  'English'
]

/** Languages that can be forced for the meeting; Whisper needs ISO-639-1 codes. */
export const MEETING_LANGUAGES: { name: string; code: string }[] = [
  { name: 'English', code: 'en' },
  { name: 'Arabic', code: 'ar' },
  { name: 'German', code: 'de' },
  { name: 'French', code: 'fr' },
  { name: 'Spanish', code: 'es' },
  { name: 'Portuguese', code: 'pt' },
  { name: 'Italian', code: 'it' },
  { name: 'Dutch', code: 'nl' },
  { name: 'Turkish', code: 'tr' },
  { name: 'Russian', code: 'ru' },
  { name: 'Chinese', code: 'zh' },
  { name: 'Japanese', code: 'ja' },
  { name: 'Hindi', code: 'hi' },
  { name: 'Urdu', code: 'ur' }
]

export const STT_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3']
// Groq retired the Llama 3.x chat models; these are the ones it serves now.
export const CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']

/**
 * Ready text that a new install starts with, and that the Reset button next to a field brings back.
 */
export const STARTER_TEXT: Partial<Record<MeetingMode, Record<string, string>>> = {
  client: {
    custom: "When someone asks me to introduce myself, provide a professional, natural, and concise introduction that takes approximately 45–60 seconds to deliver verbally.\n\nHighlight my experience as a MERN Stack Developer with Generative AI expertise, key technical skills, relevant project experience, and professional strengths.\n\nUse simple, confident English that sounds natural in a real interview or client meeting. Avoid overly formal language and unnecessary technical details.",
    rates: "Whenever a client asks about pricing or rates, always ask for their budget first before sharing your own pricing.\n\nOnce the client shares their budget, suggest a reasonable and competitive price that maximizes the chances of winning the project.\n\nI don't have any fixed pricing requirements or a specific minimum/maximum budget. Be flexible with pricing and prioritize winning the project while keeping the rate reasonable.\n\nNever quote a price before understanding the client's budget.\n\n**Availability:** Available to start immediately."
  },
  interview: {
    custom: "When someone asks for my introduction, keep it professional, natural, and concise. My introduction should take approximately 45–60 seconds when spoken."
  }
}

export const DEFAULT_SETTINGS: Settings = {
  nativeLanguage: 'Roman Urdu',
  meetingLanguage: 'auto',
  mode: 'client',
  answerLength: 'medium',
  answerStyle: 'simple',
  autoTranslate: true,
  autoAnswer: true,
  captureMic: true,
  micDeviceId: 'default',
  sttModel: 'whisper-large-v3-turbo',
  // Two different models: Groq counts limits per model, so this doubles the daily room.
  fastModel: 'openai/gpt-oss-20b',
  smartModel: 'openai/gpt-oss-120b',
  turboAnswers: false,
  localStt: true,
  groqStt: true,
  listenOrder: ['local', 'groq'],
  backups: { groq: true, cloudflare: true, gemini: true, local: true },
  answerOrder: ['groq', 'cloudflare', 'gemini', 'local'],
  startWithWindows: true,
  closeToTray: true,
  saveNotes: true,
  overlayPosition: 'top-bar',
  overlayPinned: false,
  modelsDir: '',
  setupDone: false,
  overlayOpacity: 1,
  hideFromScreenShare: true,
  profile: { name: '', role: '' },
  saved: { names: [], roles: [], details: {}, skills: {}, workspaces: {} },
  contexts: {
    interview: { skills: '', custom: STARTER_TEXT.interview!.custom, project: '', rates: '' },
    standup: { dailyUpdate: '', agenda: '', currentTasks: '', custom: '' },
    client: { project: '', skills: '', rates: STARTER_TEXT.client!.rates, custom: STARTER_TEXT.client!.custom }
  },
  stories: [],
  prepared: { interview: [], standup: [], client: [] },
  promptWpm: 130,
  promptAuto: true,
  preAnswer: true,
  saveHistory: true,
  historyDays: 0,
  meetingWith: '',
  interviewMerged: true
}

/** A list of non-empty, unique strings. */
function strings(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x.trim()))] : []
}

/** Saved person details, keeping only text fields. */
function people(saved: unknown): Record<string, Partial<PersonDetails>> {
  const out: Record<string, Partial<PersonDetails>> = {}
  if (!saved || typeof saved !== 'object') return out
  for (const [name, d] of Object.entries(saved as Record<string, unknown>)) {
    if (!d || typeof d !== 'object') continue
    const clean = Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === 'string' && v.trim()))
    if (Object.keys(clean).length) out[name] = clean as Partial<PersonDetails>
  }
  return out
}

/** The put-away data of each saved name, cleaned the same way as the fields in use. */
function workspaces(v: unknown): Record<string, Workspace> {
  const out: Record<string, Workspace> = {}
  if (!v || typeof v !== 'object') return out
  const d = DEFAULT_SETTINGS
  for (const [name, w] of Object.entries(v as Record<string, Partial<Workspace>>)) {
    if (!name.trim() || !w || typeof w !== 'object') continue
    const c = (w.contexts ?? {}) as Partial<MeetingContexts>
    out[name] = {
      role: typeof w.role === 'string' ? w.role.slice(0, 120) : '',
      contexts: {
        interview: { ...d.contexts.interview, ...(c.interview ?? {}) },
        standup: { ...d.contexts.standup, ...(c.standup ?? {}) },
        client: { ...d.contexts.client, ...(c.client ?? {}) }
      },
      stories: stories(w.stories),
      prepared: {
        interview: preparedList(w.prepared?.interview),
        standup: preparedList(w.prepared?.standup),
        client: preparedList(w.prepared?.client)
      },
      skills: texts(w.skills)
    }
  }
  return out
}

/** A saved map of text, keeping only non-empty strings. */
function texts(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object') return {}
  return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string' && x.trim())) as Record<string, string>
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const id = (v: unknown): string => (typeof v === 'string' && v ? v : Math.random().toString(36).slice(2, 10))

/** Saved stories: text fields only, empty ones dropped, at most MAX_STORIES. */
function stories(v: unknown): Story[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      id: id(x.id),
      title: text(x.title, 120),
      situation: text(x.situation, 1200),
      task: text(x.task, 1200),
      action: text(x.action, 1500),
      result: text(x.result, 1200)
    }))
    .filter((s) => [s.title, s.situation, s.task, s.action, s.result].some((f) => f.trim()))
    .slice(0, MAX_STORIES)
}

function preparedList(v: unknown): PreparedAnswer[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      id: id(x.id),
      question: text(x.question, 400),
      answer: text(x.answer, 2000),
      ...(typeof x.basis === 'string' && x.basis ? { basis: x.basis.slice(0, 20) } : {})
    }))
    .filter((p) => p.question.trim() || p.answer.trim())
    .slice(0, MAX_PREPARED)
}

/** A saved order, cleaned: unknown or repeated entries dropped, missing ones added at the end. */
function order<T>(saved: unknown, all: T[]): T[] {
  const kept = Array.isArray(saved) ? all.filter((x) => saved.includes(x)).sort((a, b) => saved.indexOf(a) - saved.indexOf(b)) : []
  return [...kept, ...all.filter((x) => !kept.includes(x))]
}

/** Deep-merge saved settings over defaults so new fields added later get sane values. */
export function mergeSettings(saved: unknown): Settings {
  const merged = mergeFields(saved)
  return merged.interviewMerged ? merged : foldInterview(merged)
}

/**
 * Interview Mode and Client Call became one meeting type. What the user wrote for interviews is
 * kept: a client field that is still empty (or still the starter text) takes the interview text,
 * and when both hold the user's own text, the interview lines the client text does not have yet
 * are added below it. Prepared interview
 * answers join the client ones. The interview fields stay in the file, untouched.
 */
function foldInterview(s: Settings): Settings {
  const starter = (mode: 'client' | 'interview', key: string): string => STARTER_TEXT[mode]?.[key]?.trim() ?? ''
  const client = { ...s.contexts.client }
  for (const key of ['skills', 'project', 'rates', 'custom'] as const) {
    const mine = (client[key] ?? '').trim()
    const old = (s.contexts.interview[key] ?? '').trim()
    if (!old || old === starter('interview', key) || mine.includes(old)) continue
    if (!mine || mine === starter('client', key)) {
      client[key] = old
      continue
    }
    const norm = (l: string): string => l.replace(/^[\s\-*•]+/, '').trim().toLowerCase()
    const have = new Set(mine.split('\n').map(norm))
    const extra = old.split('\n').filter((l) => norm(l) && !have.has(norm(l)))
    if (extra.length) client[key] = `${mine}\n\nFrom Interview Mode:\n${extra.join('\n')}`
  }
  const known = new Set(s.prepared.client.map((p) => p.question.trim().toLowerCase()))
  const moved = s.prepared.interview.filter((p) => !known.has(p.question.trim().toLowerCase()))
  return {
    ...s,
    mode: s.mode === 'interview' ? 'client' : s.mode,
    contexts: { ...s.contexts, client },
    prepared: { ...s.prepared, client: [...s.prepared.client, ...moved].slice(0, MAX_PREPARED) },
    interviewMerged: true
  }
}

function mergeFields(saved: unknown): Settings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Settings>
  const d = DEFAULT_SETTINGS
  // A model saved earlier may have been retired by Groq since: fall back to the default.
  const model = (value: unknown, list: string[], fallback: string): string =>
    typeof value === 'string' && list.includes(value) ? value : fallback
  return {
    ...d,
    ...s,
    sttModel: model(s.sttModel, STT_MODELS, d.sttModel),
    fastModel: model(s.fastModel, CHAT_MODELS, d.fastModel),
    smartModel: model(s.smartModel, CHAT_MODELS, d.smartModel),
    profile: { ...d.profile, ...(s.profile ?? {}) },
    saved: {
      names: strings(s.saved?.names),
      roles: strings(s.saved?.roles),
      details: people(s.saved?.details),
      skills: texts(s.saved?.skills),
      workspaces: workspaces(s.saved?.workspaces)
    },
    backups: { ...d.backups, ...(s.backups ?? {}) },
    // A settings file from before the first-run setup existed means this computer is set up already.
    setupDone: typeof s.setupDone === 'boolean' ? s.setupDone : Object.keys(s).length > 0,
    modelsDir: typeof s.modelsDir === 'string' ? s.modelsDir : '',
    // Only the top bar is left; older "under the camera" / "right side" choices become it.
    overlayPosition: 'top-bar',
    overlayOpacity: Math.min(1, Math.max(MIN_OPACITY, Number(s.overlayOpacity) || d.overlayOpacity)),
    stories: stories(s.stories),
    prepared: {
      interview: preparedList(s.prepared?.interview),
      standup: preparedList(s.prepared?.standup),
      client: preparedList(s.prepared?.client)
    },
    promptWpm: Math.min(WPM_RANGE.max, Math.max(WPM_RANGE.min, Math.round(Number(s.promptWpm) || d.promptWpm))),
    promptAuto: typeof s.promptAuto === 'boolean' ? s.promptAuto : d.promptAuto,
    preAnswer: typeof s.preAnswer === 'boolean' ? s.preAnswer : d.preAnswer,
    saveHistory: typeof s.saveHistory === 'boolean' ? s.saveHistory : d.saveHistory,
    historyDays: HISTORY_DAYS.includes(Number(s.historyDays)) ? Number(s.historyDays) : d.historyDays,
    meetingWith: typeof s.meetingWith === 'string' ? s.meetingWith.slice(0, 120) : '',
    // Saved files from before the merge have no flag: they still need it.
    interviewMerged: s.interviewMerged === true,
    listenOrder: order(s.listenOrder, LISTENERS),
    answerOrder: order(s.answerOrder, ANSWER_ENGINES),
    contexts: {
      // Old interview fields (CV, job description) stay in the file untouched but are no longer shown or sent.
      interview: { ...d.contexts.interview, ...(s.contexts?.interview ?? {}) },
      standup: { ...d.contexts.standup, ...(s.contexts?.standup ?? {}) },
      client: { ...d.contexts.client, ...(s.contexts?.client ?? {}) }
    }
  }
}
