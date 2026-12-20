import type { Settings } from './types'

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

export const DEFAULT_SETTINGS: Settings = {
  nativeLanguage: 'Roman Urdu',
  meetingLanguage: 'auto',
  mode: 'interview',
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
  backups: { cloudflare: true, gemini: true, local: true },
  overlayPosition: 'right',
  overlayOpacity: 1,
  hideFromScreenShare: true,
  profile: { name: '', role: '' },
  contexts: {
    interview: { cv: '', jobDescription: '', company: '', custom: '' },
    standup: { dailyUpdate: '', agenda: '', currentTasks: '', custom: '' },
    client: { project: '', skills: '', rates: '', custom: '' }
  }
}

/** Deep-merge saved settings over defaults so new fields added later get sane values. */
export function mergeSettings(saved: unknown): Settings {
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
    backups: { ...d.backups, ...(s.backups ?? {}) },
    contexts: {
      interview: { ...d.contexts.interview, ...(s.contexts?.interview ?? {}) },
      standup: { ...d.contexts.standup, ...(s.contexts?.standup ?? {}) },
      client: { ...d.contexts.client, ...(s.contexts?.client ?? {}) }
    }
  }
}
