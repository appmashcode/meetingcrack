// Types shared by the main process, preload and renderer.

export type MeetingMode = 'interview' | 'standup' | 'client'
export type AnswerLength = 'short' | 'medium' | 'long'
export type AnswerStyle = 'simple' | 'professional' | 'friendly' | 'technical' | 'confident'
export type Speaker = 'them' | 'you'
/** Where the meeting window sits: a wide bar along the top, small under the camera, or a side panel. */
/** The meeting window is a wide bar along the top (the only position kept). */
export type OverlayPosition = 'top-bar'

/** Interview uses the same fields as a client call: what you can do, what you want, the job, and your terms. */
export interface InterviewContext {
  skills: string
  custom: string
  project: string
  rates: string
}

export interface StandupContext {
  dailyUpdate: string
  agenda: string
  currentTasks: string
  custom: string
}

export interface ClientContext {
  project: string
  skills: string
  rates: string
  custom: string
}

export interface MeetingContexts {
  interview: InterviewContext
  standup: StandupContext
  client: ClientContext
}

export interface Profile {
  name: string
  role: string
}

/** Names and roles the user added, offered again in the dropdowns. */
/** What an interviewer may ask about the user. Every field is optional. */
export interface PersonDetails {
  title: string
  company: string
  experience: string
  location: string
  education: string
  languages: string
  certifications: string
  noticePeriod: string
  workPreference: string
  linkedin: string
  portfolio: string
  about: string
  strengths: string
  whyChange: string
}

export interface SavedPeople {
  names: string[]
  roles: string[]
  /** Details for each saved name, filled in the "Your details" form. */
  details: Record<string, Partial<PersonDetails>>
  /** Skills the user wrote for each role, per meeting type ("client|Role"), so switching back brings them again. */
  skills: Record<string, string>
  /** Everything of the saved names that are not in use now, put away until they are picked again. */
  workspaces: Record<string, Workspace>
}

/** One person's own data: what the Meeting page shows for them. */
export interface Workspace {
  role: string
  contexts: MeetingContexts
  stories: Story[]
  prepared: Record<MeetingMode, PreparedAnswer[]>
  /** Their saved skills per role and meeting type (see SavedPeople.skills). */
  skills: Record<string, string>
}

/** A real example from the user's work, kept ready for "tell me about a time..." questions. */
export interface Story {
  id: string
  title: string
  situation: string
  task: string
  action: string
  result: string
}

/** A likely question with an answer written before the meeting. */
export interface PreparedAnswer {
  id: string
  question: string
  answer: string
  /** prepBasis() of the details the answer was written from; another value means out of date. */
  basis?: string
}

export interface Settings {
  /** Language the user understands best; translations and explanations use it. */
  nativeLanguage: string
  /** 'auto' = detect from what the other person speaks, otherwise a language name such as "English". */
  meetingLanguage: string
  mode: MeetingMode
  answerLength: AnswerLength
  answerStyle: AnswerStyle
  autoTranslate: boolean
  autoAnswer: boolean
  captureMic: boolean
  micDeviceId: string
  sttModel: string
  fastModel: string
  smartModel: string
  /** Write answers with the fast model: noticeably quicker, a little less polished. */
  turboAnswers: boolean
  /** Transcribe on this computer with local Whisper when it is installed (free, no limits). */
  localStt: boolean
  /** Groq Whisper may be used for listening. */
  groqStt: boolean
  /** Who listens, best first: the first one that is on and working is used. */
  listenOrder: ListenerId[]
  /** Which answer engines are switched on (the name is kept for older settings files). */
  backups: BackupSwitches
  /** Who writes translations and answers, best first: the first one that is on and working is used. */
  answerOrder: ProviderId[]
  /** Open quietly in the tray when Windows starts. */
  startWithWindows: boolean
  /** The close button hides the app to the tray instead of quitting. */
  closeToTray: boolean
  /** When a meeting ends, save everything said (and a summary) to Downloads\Meetings. */
  saveNotes: boolean
  overlayPosition: OverlayPosition
  /** The meeting window stays exactly where it is: it cannot be moved or resized by accident. */
  overlayPinned: boolean
  /** Folder for the local AI models; empty means the default one in the user profile. */
  modelsDir: string
  /** The first-run setup (system check, model download) was finished or skipped. */
  setupDone: boolean
  overlayOpacity: number
  hideFromScreenShare: boolean
  profile: Profile
  saved: SavedPeople
  contexts: MeetingContexts
  /** Up to 6 real examples (situation, task, action, result) the answers may tell. */
  stories: Story[]
  /** Answers written before the meeting, per meeting type; a matching question shows one at once. */
  prepared: Record<MeetingMode, PreparedAnswer[]>
  /** Speed of the reading guide over an answer, in words a minute. */
  promptWpm: number
  /** The reading guide opens by itself on every answer to say. */
  promptAuto: boolean
  /** Listen while the other person is still talking and start the answer before they finish. */
  preAnswer: boolean
  /** Keep every meeting on this computer so it can be opened and searched later. */
  saveHistory: boolean
  /** Delete saved meetings after this many days; 0 keeps them. */
  historyDays: number
  /** The company or client of the next meeting: kept with it in the history and told to the AI. */
  meetingWith: string
  /**
   * Interview Mode was folded into Client Call: its fields and prepared answers were moved over
   * once. Set so that happens only once.
   */
  interviewMerged: boolean
}

/** One limit Groq reported for a model, e.g. requests per day or tokens per minute. */
export interface LimitBucket {
  limit: number
  remaining: number
  /** Time until the bucket is full again, in ms, measured at `at`. */
  resetMs: number
}

/** The latest limits Groq reported for one model on one account. */
export interface ModelUsage {
  model: string
  /** When Groq reported these numbers (epoch ms). */
  at: number
  requests?: LimitBucket
  tokens?: LimitBucket
}

/** A Groq account as the renderer sees it: only a hint of the key, never the key. */
export interface PublicAccount {
  id: string
  label: string
  hint: string
  active: boolean
  /** Set while Groq has this account rate-limited (epoch ms). */
  limitedUntil?: number
  /** Groq rejected this key. */
  invalid: boolean
  usage: ModelUsage[]
}

export type BackupProviderId = 'gemini' | 'cloudflare'

/** Everything that can write translations and answers, in the order they are tried. */
export type ProviderId = 'groq' | 'cloudflare' | 'gemini' | 'local'

/** What can turn speech into text: Whisper on this computer, or Groq Whisper. */
export type ListenerId = 'local' | 'groq'

/** Which answer engines the user has switched on. */
export interface BackupSwitches {
  groq: boolean
  cloudflare: boolean
  gemini: boolean
  /** The AI model on this computer's graphics card. */
  local: boolean
}

/** What is doing the work right now. */
export interface AiStatus {
  /** Who wrote the latest translation or answer; null until the first one arrives. */
  answers: ProviderId | null
  /** Who heard the latest line: local Whisper or Groq. */
  listening: ListenerId
  /** Providers resting after a limit or error, until this time (epoch ms). */
  busyUntil: Partial<Record<ProviderId, number>>
}

/** A backup AI provider as the renderer sees it. */
export interface PublicProvider {
  id: BackupProviderId
  configured: boolean
  hint: string
  /** Cloudflare: hint of the account id. */
  accountHint: string
}

export type LocalEngineState = 'missing' | 'installing' | 'paused' | 'stopped' | 'starting' | 'ready' | 'error'

/** A local engine running on this computer: Whisper (listening) or the local AI model (answers). */
export interface LocalEngineStatus {
  state: LocalEngineState
  /** Progress text while installing or starting, or the error. */
  message: string
  /** 0-1 while downloading. */
  progress?: number
  /** Bytes of the current file downloaded so far, and its size. */
  done?: number
  total?: number
  gpu: boolean
  model: string
}

/** What the renderer sees: the API key itself never leaves the main process. */
export interface PublicState {
  settings: Settings
  hasApiKey: boolean
  apiKeyHint: string
  accounts: PublicAccount[]
  providers: PublicProvider[]
  localStt: LocalEngineStatus
  /** The local AI model (last backup for answers). */
  localLlm: LocalEngineStatus
  ai: AiStatus
  /** When the next Groq account comes back from its limit, if all are limited (epoch ms). */
  groqBusyUntil?: number
}

export interface TranscriptLine {
  id: string
  speaker: Speaker
  text: string
  language: string
  ts: number
  translation?: string
  translating?: boolean
  isQuestion?: boolean
  question?: string
}

export interface HistoryItem {
  speaker: Speaker
  text: string
}

export interface PronunciationTip {
  word: string
  say: string
}

export interface TranscribeRequest {
  audio: ArrayBuffer
  speaker: Speaker
  /** What was said just before, so Whisper keeps names and terms consistent. */
  prompt?: string
  /** A look at speech that is still going on: only done on this computer, and skipped when Whisper is busy. */
  partial?: boolean
  /**
   * The user is reading an answer aloud and the prompt holds the words they just read: hearing
   * the same words again is the point, not an echo of the prompt.
   */
  reading?: boolean
}

export interface TranscribeResult {
  text: string
  language: string
  /** Which engine heard it: 'local' (Whisper on this PC) or 'groq'. */
  engine?: 'local' | 'groq'
}

export interface AnalyzeRequest {
  text: string
  language: string
  history: HistoryItem[]
}

export interface AnalyzeResult {
  translation: string
  isQuestion: boolean
  question: string
}

export interface AnswerRequest {
  /** Tags the streamed pieces so the renderer can ignore an answer it has replaced. */
  streamId: string
  question: string
  language: string
  history: HistoryItem[]
  length: AnswerLength
  style: AnswerStyle
  simplify: boolean
}

export interface AnswerResult {
  answer: string
  meaning: string
  pronunciation: PronunciationTip[]
}

export interface AnswerDelta {
  streamId: string
  text: string
}

export interface ExtrasRequest {
  answer: string
  language: string
}

export interface ExtrasResult {
  meaning: string
  pronunciation: PronunciationTip[]
}

export interface ExplainRequest {
  question: string
  language: string
  history: HistoryItem[]
}

export interface ExplainResult {
  explanation: string
  expectedAnswer: string
  keyTerms: { term: string; meaning: string }[]
}

export interface ComposeRequest {
  input: string
  language: string
  history: HistoryItem[]
  style: AnswerStyle
}

export interface ComposeResult {
  text: string
  meaning: string
  pronunciation: PronunciationTip[]
}

/** Writes the "Skills & Portfolio" notes for a role. */
export interface SkillsRequest {
  role: string
  name: string
}

export interface SummaryRequest {
  history: HistoryItem[]
  language: string
}

export interface SummaryResult {
  overview: string
  overviewNative: string
  keyPoints: string[]
  actionItems: string[]
}

export type HotkeyAction = 'answer' | 'explain' | 'simplify' | 'toggle-listening' | 'paste'

/** Every AI call resolves to this so errors reach the UI as readable text. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

export interface ImportedFile {
  name: string
  text: string
}

/** This computer, for the first-run check and the choice of where the AI models go. */
export interface SystemInfo {
  os: string
  /** Windows 10 or 11, 64-bit. */
  osOk: boolean
  ramGB: number
  cpu: string
  cores: number
  gpu: { name: string; vramGB: number } | null
  drives: { root: string; freeGB: number; totalGB: number }[]
  /** Where the models go when no folder is chosen. */
  defaultDir: string
  /** Where they go now. */
  modelsDir: string
  /** Space the download needs on this computer (GPU or CPU build). */
  needGB: number
}

/** Rough notes about something the user did, to be written as a story. */
export interface StoryRequest {
  /** The user's own words about what happened (any language); may be empty. */
  notes: string
  /** What the form holds now: parts already written are kept and the rest fit them. */
  draft: Omit<Story, 'id'>
  /** Write only this part; without it, every empty part is written. */
  part?: keyof Omit<Story, 'id'>
  /** The saved story being edited, so it is not counted as one of the "other" stories. */
  id?: string
  /** The stories as the screen has them (saving them reaches the main process a moment later). */
  stories?: Story[]
}

export type StoryDraft = Omit<Story, 'id'>

/** Custom Instructions or Rate & Availability, written from everything the user has filled in. */
export interface FieldRequest {
  key: 'custom' | 'rates'
  /** The meeting type the box belongs to (the standup page also shows the client Custom Instructions). */
  mode?: MeetingMode
  /** What the box holds now (the screen may be a moment ahead of the saved settings). */
  current: string
}

/** One "Ready answers" box of "Your details", written from the rest of the form. */
export interface ReadyAnswerRequest {
  key: 'about' | 'strengths' | 'whyChange'
  name: string
  /** What the form holds now (not saved yet). */
  details: Partial<PersonDetails>
}

/** Likely questions for the coming meeting, answered from the user's details. */
export interface PrepareRequest {
  count: number
  /** Questions already prepared, so new ones are different. */
  skip: string[]
  /** When given, only these questions are answered (no new ones are thought up). */
  questions: string[]
}

export interface MeetingLineRecord {
  speaker: Speaker
  text: string
  translation?: string
  ts: number
}

export interface MeetingQaRecord {
  question: string
  answer: string
  source?: 'pasted' | 'screenshot'
  ts?: number
}

/** One finished meeting, saved on this computer. */
export interface MeetingRecord {
  id: string
  startedAt: number
  endedAt: number
  mode: MeetingMode
  title: string
  lines: MeetingLineRecord[]
  qa: MeetingQaRecord[]
  summary?: SummaryResult
  /** The PDF notes, when they were saved. */
  notesPath?: string
  /** The company or client the meeting was with. */
  company?: string
}

/** A saved meeting in the list, without everything that was said. */
export interface MeetingMeta {
  id: string
  startedAt: number
  endedAt: number
  mode: MeetingMode
  title: string
  company: string
  preview: string
  lineCount: number
  qaCount: number
  hasSummary: boolean
}

/** Where a search word was found in one meeting. */
export interface MeetingHit {
  meta: MeetingMeta
  hits: { kind: 'line' | 'question' | 'answer' | 'summary'; speaker?: Speaker; text: string; ts?: number; index: number }[]
}
