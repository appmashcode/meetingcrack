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
export const CHAT_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b'
]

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
  fastModel: 'llama-3.1-8b-instant',
  smartModel: 'llama-3.3-70b-versatile',
  turboAnswers: false,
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
  return {
    ...d,
    ...s,
    profile: { ...d.profile, ...(s.profile ?? {}) },
    contexts: {
      interview: { ...d.contexts.interview, ...(s.contexts?.interview ?? {}) },
      standup: { ...d.contexts.standup, ...(s.contexts?.standup ?? {}) },
      client: { ...d.contexts.client, ...(s.contexts?.client ?? {}) }
    }
  }
}
