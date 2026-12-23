// How complete the user's details are for the chosen meeting type, and what to add next.
// Weights follow how often the missing detail makes the AI write a [placeholder] instead of a fact.
import type { PersonDetails, Settings } from '@shared/types'

export type ProfileTarget =
  | { kind: 'name' }
  | { kind: 'role' }
  | { kind: 'person'; key: keyof PersonDetails }
  | { kind: 'field'; key: string }
  | { kind: 'stories' }
  | { kind: 'prepare' }

export interface ProfileItem {
  label: string
  weight: number
  done: boolean
  target: ProfileTarget
}

export interface ProfileScore {
  percent: number
  items: ProfileItem[]
  missing: ProfileItem[]
}

const filled = (v: string | undefined, min = 1): boolean => (v ?? '').trim().length >= min

export function profileScore(s: Settings): ProfileScore {
  const { name, role } = s.profile
  const d: Partial<PersonDetails> = (name && s.saved.details[name]) || {}
  const ctx = s.contexts[s.mode] as unknown as Record<string, string>
  const stories = s.stories.filter((st) => filled(st.action) || filled(st.situation)).length
  const items: ProfileItem[] = [
    { label: 'Your name', weight: 2, done: filled(name), target: { kind: 'name' } },
    { label: 'Your role', weight: 2, done: filled(role), target: { kind: 'role' } }
  ]
  const person = (label: string, key: keyof PersonDetails, weight: number): void => {
    items.push({ label, weight, done: filled(d[key]), target: name ? { kind: 'person', key } : { kind: 'name' } })
  }
  const field = (label: string, key: string, weight: number, min = 1): void => {
    items.push({ label, weight, done: filled(ctx[key], min), target: { kind: 'field', key } })
  }

  if (s.mode === 'standup') {
    field('Daily update', 'dailyUpdate', 4, 20)
    field('Current tasks', 'currentTasks', 3, 10)
    field('Agenda', 'agenda', 1)
    // Shared with Client Call / Interview Mode.
    items.push({ label: 'Skills & Portfolio', weight: 2, done: filled(s.contexts.client.skills, 60), target: { kind: 'field', key: 'skills' } })
    person('Current or last job', 'title', 1)
    items.push({ label: 'A story from your work', weight: 1, done: stories >= 1, target: { kind: 'stories' } })
  } else {
    person('Total experience', 'experience', 3)
    person('Tell me about yourself', 'about', 3)
    person('Current or last job', 'title', 2)
    field('Skills & Portfolio', 'skills', 3, 60)
    field('Project or job post', 'project', 2, 40)
    field('Rates or salary', 'rates', 2, 10)
    items.push({
      label: 'Two stories from your work',
      weight: 2,
      done: stories >= 2,
      target: { kind: 'stories' }
    })
    person('Your strengths', 'strengths', 1)
    person('Why you want a change', 'whyChange', 1)
    person('Education', 'education', 1)
    person('Portfolio link', 'portfolio', 1)
    items.push({
      label: 'Prepared answers',
      weight: 1,
      done: s.prepared[s.mode].some((p) => filled(p.answer)),
      target: { kind: 'prepare' }
    })
  }

  const total = items.reduce((n, i) => n + i.weight, 0)
  const got = items.filter((i) => i.done).reduce((n, i) => n + i.weight, 0)
  return {
    percent: Math.round((got / total) * 100),
    items,
    missing: items.filter((i) => !i.done).sort((a, b) => b.weight - a.weight)
  }
}
