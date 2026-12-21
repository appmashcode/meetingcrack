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

export function markListening(engine: AiStatus['listening']): void {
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

/** `isMain`: p is the engine the user put first, so this is a return to normal. */
let answeredOnce = false

export function markAnswered(p: ProviderId, isMain: boolean): void {
  const first = !answeredOnce
  answeredOnce = true
  if (state.answers === p) return
  const before = state.answers
  state.answers = p
  // The very first answer just shows who is working; there is nothing to switch back from.
  if (first && isMain) return listener('')
  const name = (id: ProviderId): string => NAMES[id].replace(/ \(slower\)$/, '')
  listener(isMain ? `Back on ${name(p)}.` : `${name(before)} is busy: using ${NAMES[p]} for now.`)
}
