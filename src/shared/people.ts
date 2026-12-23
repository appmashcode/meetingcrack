import { DEFAULT_SETTINGS, STARTER_TEXT } from './defaults'
import type { MeetingContexts, Settings, Workspace } from './types'

/**
 * Each saved name has its own role, meeting fields, stories and prepared answers. The person in
 * use keeps theirs in the usual settings fields (so everything that reads them works as before);
 * everyone else's is put away in saved.workspaces until they are picked again.
 */

/** What the person in use has now. */
export function currentWorkspace(s: Settings): Workspace {
  return {
    role: s.profile.role,
    contexts: s.contexts,
    stories: s.stories,
    prepared: s.prepared,
    skills: s.saved.skills
  }
}

/**
 * A new person starts with empty fields. The ready instructions a new install has are kept,
 * without the sentence that describes one particular job.
 */
export function freshWorkspace(): Workspace {
  const d = DEFAULT_SETTINGS.contexts
  const custom = (STARTER_TEXT.client?.custom ?? '').replace(
    /Highlight my experience as [^.]*\./,
    'Highlight my experience, key skills, relevant project experience, and professional strengths.'
  )
  const contexts: MeetingContexts = {
    interview: { ...d.interview },
    standup: { ...d.standup },
    client: { ...d.client, custom }
  }
  return { role: '', contexts, stories: [], prepared: { interview: [], standup: [], client: [] }, skills: {} }
}

const keep = (list: string[], ...items: string[]): string[] => [...new Set([...list, ...items.filter((x) => x && x.trim())])]

/** Everything that changes when another person is picked (or a new name is added). */
export function switchPerson(s: Settings, next: string): Partial<Settings> {
  const current = s.profile.name
  if (next === current) return {}
  const workspaces = { ...s.saved.workspaces }
  if (current) workspaces[current] = currentWorkspace(s)
  // Data that belonged to no name yet becomes the first name's.
  const target = workspaces[next] ?? (current ? freshWorkspace() : currentWorkspace(s))
  delete workspaces[next]
  return {
    profile: { ...s.profile, name: next, role: target.role },
    contexts: target.contexts,
    stories: target.stories,
    prepared: target.prepared,
    saved: { ...s.saved, names: keep(s.saved.names, current, next), workspaces, skills: target.skills }
  }
}

/** A person renamed: their details and put-away data move to the new name. */
export function renamePerson(s: Settings, old: string, next: string): SavedMove {
  const workspaces = { ...s.saved.workspaces }
  if (old && old !== next && workspaces[old]) {
    workspaces[next] = workspaces[old]
    delete workspaces[old]
  }
  return { workspaces }
}

interface SavedMove {
  workspaces: Record<string, Workspace>
}

/**
 * A person deleted with everything of theirs. When it is the person in use, the next saved person
 * is picked (or an empty start when there is none).
 */
export function removePerson(s: Settings, item: string): Partial<Settings> {
  const names = s.saved.names.filter((n) => n !== item)
  const details = { ...s.saved.details }
  delete details[item]
  const workspaces = { ...s.saved.workspaces }
  delete workspaces[item]
  if (s.profile.name !== item) return { saved: { ...s.saved, names, details, workspaces } }
  const nextName = names[0] ?? ''
  const target = (nextName && workspaces[nextName]) || freshWorkspace()
  delete workspaces[nextName]
  return {
    profile: { ...s.profile, name: nextName, role: target.role },
    contexts: target.contexts,
    stories: target.stories,
    prepared: target.prepared,
    saved: { ...s.saved, names, details, workspaces, skills: target.skills }
  }
}
