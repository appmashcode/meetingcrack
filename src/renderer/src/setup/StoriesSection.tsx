import { useEffect, useMemo, useState } from 'react'
import { findUnbacked } from '@shared/factGuard'
import { MAX_STORIES } from '@shared/defaults'
import type { Settings, Story, StoryDraft } from '@shared/types'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { Section } from './settingsUi'

const uid = (): string => Math.random().toString(36).slice(2, 10)

const PARTS: { key: keyof StoryDraft; label: string; hint: string; rows: number }[] = [
  { key: 'situation', label: 'Situation', hint: 'Where were you and what was the problem?', rows: 2 },
  { key: 'task', label: 'Task', hint: 'What did you have to do?', rows: 2 },
  { key: 'action', label: 'Action', hint: 'What did you do, step by step? Which tools?', rows: 3 },
  { key: 'result', label: 'Result', hint: 'What changed? A number helps: faster, fewer bugs, more sales.', rows: 2 }
]

const EMPTY: StoryDraft = { title: '', situation: '', task: '', action: '', result: '' }

/**
 * What a story may draw on: the user's details and their other stories. The job post is left out
 * on purpose: it describes the job they want, not work they did.
 */
function storySources(s: Settings, skipId?: string): string {
  const parts: string[] = [s.profile.name, s.profile.role]
  const details = s.profile.name ? s.saved.details[s.profile.name] : undefined
  if (details) parts.push(...Object.values(details).filter((v): v is string => typeof v === 'string'))
  if (s.mode !== 'standup') {
    const c = s.contexts[s.mode]
    parts.push(c.skills, c.rates, c.custom)
  }
  for (const st of s.stories) if (st.id !== skipId) parts.push(st.title, st.situation, st.task, st.action, st.result)
  return parts.filter(Boolean).join('\n')
}

/**
 * "My stories": real examples from the user's work. When an interviewer asks "tell me about a
 * time…", the answer tells the story that fits instead of making one up.
 */
export function StoriesSection({
  settings,
  update,
  openNew,
  onOpened
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  /** Set from outside (the profile meter) to open a new story at once. */
  openNew?: boolean
  onOpened?: () => void
}) {
  const [editing, setEditing] = useState<Story | 'new' | null>(null)
  const stories = settings.stories
  const full = stories.length >= MAX_STORIES

  useEffect(() => {
    if (!openNew) return
    onOpened?.()
    if (!full) setEditing('new')
  }, [openNew, full, onOpened])

  const save = (draft: StoryDraft): void => {
    const next =
      editing && editing !== 'new'
        ? stories.map((s) => (s.id === editing.id ? { ...s, ...draft } : s))
        : [...stories, { id: uid(), ...draft }].slice(0, MAX_STORIES)
    update({ stories: next })
    setEditing(null)
  }

  return (
    <Section
      title="My stories"
      desc={'Real examples from your work. When they ask "tell me about a time…", the answer tells the one that fits.'}
      action={
        <span className="ctx-count">
          {stories.length} of {MAX_STORIES}
        </span>
      }
    >
      <div className="stories" id="stories">
        {stories.map((st) => (
          <div key={st.id} className="story-card">
            <span className="story-icon">
              <Icon name="book" size={16} />
            </span>
            <button type="button" className="story-main" onClick={() => setEditing(st)} title="Edit this story">
              <b>{st.title.trim() || 'Untitled story'}</b>
              <span>{(st.result || st.action || st.situation).trim() || 'Nothing written yet'}</span>
            </button>
            <button type="button" className="pick-remove pick-edit" title="Edit" aria-label={`Edit ${st.title}`} onClick={() => setEditing(st)}>
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              className="pick-remove"
              title="Delete"
              aria-label={`Delete ${st.title}`}
              onClick={() => update({ stories: stories.filter((s) => s.id !== st.id) })}
            >
              <Icon name="trash" size={14} />
            </button>
          </div>
        ))}
        <button type="button" className="story-add" disabled={full} onClick={() => setEditing('new')}>
          <Icon name="plus" size={15} />
          {full ? `Up to ${MAX_STORIES} stories: delete one to add another` : stories.length ? 'Add another story' : 'Add your first story'}
        </button>
      </div>
      {editing && (
        <StoryForm
          initial={editing === 'new' ? EMPTY : editing}
          adding={editing === 'new'}
          sources={storySources(settings, editing === 'new' ? undefined : editing.id)}
          storyId={editing === 'new' ? undefined : editing.id}
          stories={stories}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  )
}

function StoryForm({
  initial,
  adding,
  sources,
  storyId,
  stories,
  onSave,
  onClose
}: {
  initial: StoryDraft
  adding: boolean
  sources: string
  storyId?: string
  stories: Story[]
  onSave: (d: StoryDraft) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<StoryDraft>({
    title: initial.title,
    situation: initial.situation,
    task: initial.task,
    action: initial.action,
    result: initial.result
  })
  const [notes, setNotes] = useState('')
  // Which part the AI is writing: 'all' for the big button, or one part's key.
  const [writing, setWriting] = useState<keyof StoryDraft | 'all' | null>(null)
  const [msg, setMsg] = useState<{ text: string; error?: boolean; undo?: StoryDraft } | null>(null)
  const set = (k: keyof StoryDraft, v: string): void => setDraft((d) => ({ ...d, [k]: v }))
  const hasText = Object.values(draft).some((v) => v.trim())
  // Details the AI wrote that are not in the notes or the user's details. Only its own words are
  // checked (what the user types is theirs), and a detail drops off once it is edited away.
  const [aiFlags, setAiFlags] = useState<string[]>([])
  const odd = useMemo(() => {
    const text = Object.values(draft).join('\n')
    return aiFlags.filter((f) => text.includes(f))
  }, [aiFlags, draft])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !writing) onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, writing])

  const write = async (part?: keyof StoryDraft): Promise<void> => {
    setWriting(part ?? 'all')
    setMsg(null)
    const before = draft
    const res = await window.api.writeStory({ notes, draft, part, id: storyId, stories })
    setWriting(null)
    if (!res.ok) return setMsg({ text: res.error, error: true })
    setDraft(res.data)
    const written = (part ? [part] : (Object.keys(res.data) as (keyof StoryDraft)[])).filter((k) => res.data[k] !== before[k])
    const known = [sources, notes, ...Object.values(before)].join('\n')
    const found = written.flatMap((k) => findUnbacked(res.data[k], known).map((f) => f.text))
    setAiFlags((prev) => [...new Set([...(part ? prev : []), ...found])])
    const holes = Object.values(res.data).join(' ').match(/\[[^\]]+\]/g)?.length ?? 0
    setMsg({
      text: holes ? `Done. Fill in the ${holes} part${holes > 1 ? 's' : ''} in [brackets] with the real details.` : 'Done. Check it and change anything that is not exactly right.',
      undo: before
    })
  }

  /** The small button beside a part's name: writes only that part, to fit the rest. */
  const partButton = (k: keyof StoryDraft, label: string) => (
    <button
      type="button"
      className="story-part-ai"
      disabled={!!writing}
      title={draft[k].trim() ? `Write ${label} again with AI` : `Write ${label} with AI`}
      aria-label={`Write ${label} with AI`}
      onClick={(e) => {
        e.preventDefault()
        void write(k)
      }}
    >
      {writing === k ? <Spinner small /> : <Icon name="sparkle" size={13} />}
    </button>
  )

  return (
    <div className="person-backdrop" onMouseDown={() => !writing && onClose()}>
      <form
        className="modal person-form story-form"
        role="dialog"
        aria-label={adding ? 'Add a story' : 'Edit story'}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (hasText) onSave(draft)
        }}
      >
        <header className="modal-head">
          <h3>
            <Icon name="book" size={18} /> {adding ? 'Add a story' : 'Edit story'}
          </h3>
          <span className="spacer" />
          <button type="button" className="icon-btn" onClick={onClose} title="Close" disabled={!!writing}>
            <Icon name="x" size={16} />
          </button>
        </header>

        <div className="modal-body person-body">
          <div className="story-help">
            <label className="person-field wide">
              <span>Write it the easy way (any language)</span>
              <textarea
                rows={3}
                value={notes}
                autoFocus={adding}
                placeholder="Example: Last year I worked on a delivery app. Orders were lost when the phone went offline. I added a local queue that synced later, and crashes dropped by 40%."
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="story-help-row">
              <button type="button" className="btn btn-primary btn-sm" disabled={!!writing} onClick={() => void write()}>
                {writing === 'all' ? <Spinner small /> : <Icon name="sparkle" size={14} />}
                {writing === 'all' ? 'Writing…' : 'Generate with AI'}
              </button>
              <span className="muted small">
                {notes.trim() ? 'Uses what you wrote above and your details.' : 'Uses your role, skills and details.'}{' '}
                {Object.values(draft).every((v) => v.trim()) ? 'Writes the story again.' : 'Fills the empty boxes.'} Check it before you save.
              </span>
            </div>
            {msg && (
              <span className={`ctx-msg${msg.error ? ' err' : ''}`}>
                {msg.text}
                {msg.undo && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setDraft(msg.undo!)
                      setMsg(null)
                    }}
                  >
                    Undo
                  </button>
                )}
              </span>
            )}
          </div>

          <div className="person-field wide">
            <span className="story-part-label">
              <label htmlFor="story-title">Title</label> {partButton('title', 'the title')}
            </span>
            <input id="story-title" value={draft.title} placeholder="Example: Offline sync for a delivery app" onChange={(e) => set('title', e.target.value)} />
          </div>
          <div className="person-grid">
            {PARTS.map((p) => (
              <div key={p.key} className="person-field">
                <span className="story-part-label">
                  <label htmlFor={`story-${p.key}`}>{p.label}</label> {partButton(p.key, p.label)}
                </span>
                <textarea id={`story-${p.key}`} rows={Math.min(6, Math.max(p.rows, Math.ceil(draft[p.key].length / 52)))} value={draft[p.key]} placeholder={p.hint} onChange={(e) => set(p.key, e.target.value)} />
              </div>
            ))}
          </div>
          {odd.length > 0 && (
            <p className="fact-note">
              <Icon name="alert" size={14} /> Not in your notes or details: <b>{odd.join(', ')}</b>. Keep it only if it is true.
            </p>
          )}
        </div>

        <footer className="person-foot">
          <span className="muted">Stays on this computer and is sent only to the AI that writes your answers.</span>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={!!writing}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!hasText || !!writing}>
            {adding ? 'Add story' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  )
}
