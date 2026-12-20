// Which engine is doing the work right now, and which backups are resting after a failure.
// Kept apart from ai.ts so the settings screen can show it without import cycles.
import type { AiStatus, ProviderId } from '@shared/types'

const state: AiStatus = { answers: 'groq', listening: 'local', busyUntil: {} }
let listener: (message: string) => void = () => undefined

/** Called on every change; message is non-empty when the user should be told. */
export function onAiStatus(fn: (message: string) => void): void {
  listener = fn
}

export function getAiStatus(): AiStatus {
  const now = Date.now()
  const busyUntil = Object.fromEntries(Object.entries(state.busyUntil).filter(([, t]) => (t ?? 0) > now))
  return { ...state, busyUntil }
}

export const isResting = (p: ProviderId): boolean => (state.busyUntil[p] ?? 0) > Date.now()

export function rest(p: ProviderId, ms: number): void {
  state.busyUntil[p] = Date.now() + ms
  listener('')
}

export function clearRest(p: ProviderId): void {
  delete state.busyUntil[p]
  listener('')
}

export function markListening(engine: 'local' | 'groq'): void {
  if (state.listening === engine) return
  state.listening = engine
  listener('')
}

const NAMES: Record<ProviderId, string> = {
  groq: 'Groq',
  cloudflare: 'Cloudflare',
  gemini: 'Gemini',
  local: "your computer's AI (slower)"
}

export function markAnswered(p: ProviderId): void {
  if (state.answers === p) return
  const before = state.answers
  state.answers = p
  listener(p === 'groq' ? 'Back on Groq.' : `${NAMES[before].replace(/ \(slower\)$/, '')} is busy: using ${NAMES[p]} for now.`)
}
