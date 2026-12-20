import { useEffect, useState } from 'react'
import type { LimitBucket, ModelUsage, PublicAccount, Settings } from '@shared/types'

export interface Estimate {
  limit: number
  remaining: number
  /** ms until the bucket is full again, from now. */
  fullIn: number
}

/**
 * Groq refills a limit gradually (e.g. 100 requests a day = one back every 14.4 min).
 * Estimates how much is back since Groq last reported the numbers.
 */
export function estimate(b: LimitBucket, at: number, now: number): Estimate {
  const elapsed = Math.max(0, now - at)
  const missing = b.limit - b.remaining
  if (missing <= 0) return { limit: b.limit, remaining: b.remaining, fullIn: 0 }
  if (b.resetMs <= 0) return { limit: b.limit, remaining: b.limit, fullIn: 0 }
  const perUnit = b.resetMs / missing
  const remaining = Math.min(b.limit, b.remaining + Math.floor(elapsed / perUnit))
  return { limit: b.limit, remaining, fullIn: Math.max(0, b.resetMs - elapsed) }
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return 'now'
  const mins = Math.ceil(ms / 60_000)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

export function formatAgo(at: number, now: number): string {
  const secs = Math.round((now - at) / 1000)
  if (secs < 60) return 'just now'
  const mins = Math.round(secs / 60)
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`
}

/** What each configured model is used for, in display order. */
export function modelRoles(s: Settings): { model: string; role: string }[] {
  const roles = new Map<string, string[]>()
  const add = (model: string, role: string): void => {
    roles.set(model, [...(roles.get(model) ?? []), role])
  }
  add(s.sttModel, 'Speech-to-text')
  add(s.fastModel, 'Translation')
  add(s.smartModel, 'Answers')
  return [...roles].map(([model, r]) => ({ model, role: r.join(' + ') }))
}

/** Re-renders every `ms` so estimates keep counting up while the screen is open. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

/** The model of the active account with the fewest requests left today, for the overlay chip. */
export function tightestLimit(
  accounts: PublicAccount[],
  s: Settings,
  now: number
): { model: string; role: string; est: Estimate; usage: ModelUsage }[] {
  const active = accounts.find((a) => a.active)
  if (!active) return []
  return modelRoles(s)
    .map(({ model, role }) => {
      const usage = active.usage.find((u) => u.model === model)
      return usage?.requests ? { model, role, usage, est: estimate(usage.requests, usage.at, now) } : null
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.est.remaining - b.est.remaining)
}
