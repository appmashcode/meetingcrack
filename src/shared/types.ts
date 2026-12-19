// Types shared by the main process, preload and renderer.

export type MeetingMode = 'interview' | 'standup' | 'client'
export type AnswerLength = 'short' | 'medium' | 'long'
export type AnswerStyle = 'simple' | 'professional' | 'friendly' | 'technical' | 'confident'
export type Speaker = 'them' | 'you'
export type OverlayPosition = 'top-center' | 'right'

export interface InterviewContext {
  cv: string
  jobDescription: string
  company: string
  custom: string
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
  overlayPosition: OverlayPosition
  overlayOpacity: number
  hideFromScreenShare: boolean
  profile: Profile
  contexts: MeetingContexts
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
}

/** What the renderer sees: the API key itself never leaves the main process. */
export interface PublicState {
  settings: Settings
  hasApiKey: boolean
  apiKeyHint: string
  accounts: PublicAccount[]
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
}

export interface TranscribeResult {
  text: string
  language: string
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

export type HotkeyAction = 'answer' | 'explain' | 'simplify' | 'toggle-listening'

/** Every AI call resolves to this so errors reach the UI as readable text. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

export interface ImportedFile {
  name: string
  text: string
}
