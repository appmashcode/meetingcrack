import type { MeetingMode, PreparedAnswer, Settings } from './types'

/**
 * A short fingerprint of everything a prepared answer is written from: the user's details, the
 * meeting type's fields, the stories and the answer settings. A prepared answer keeps the
 * fingerprint it was written with; when the details change, the two differ and the answer is
 * out of date.
 */
export function prepBasis(s: Settings, mode: MeetingMode = s.mode): string {
  const name = s.profile.name
  const details = (name && s.saved.details[name]) || {}
  const parts = [
    mode,
    name,
    s.profile.role,
    sorted(details),
    sorted(s.contexts[mode] as unknown as Record<string, string>),
    // Standups also use the client skills and instructions.
    mode === 'standup' ? [s.contexts.client.skills.trim(), s.contexts.client.custom.trim()] : [],
    s.stories.map((st) => [st.title, st.situation, st.task, st.action, st.result]),
    s.answerLength,
    s.answerStyle
  ]
  return hash(JSON.stringify(parts))
}

/** An answer written by the AI (or checked by the user) before the details last changed. */
export const isStale = (p: PreparedAnswer, basis: string): boolean => !!p.answer.trim() && p.basis !== basis

/** Object values in key order, trimmed, so the same details always give the same fingerprint. */
function sorted(o: Record<string, unknown>): [string, string][] {
  return Object.keys(o)
    .sort()
    .map((k): [string, string] => [k, typeof o[k] === 'string' ? (o[k] as string).trim() : ''])
    .filter(([, v]) => v)
}

/** FNV-1a, 32 bit: enough to tell two versions of the details apart. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}
