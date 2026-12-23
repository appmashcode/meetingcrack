import { useEffect, useState } from 'react'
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
        <StoryForm initial={editing === 'new' ? EMPTY : editing} adding={editing === 'new'} onSave={save} onClose={() => setEditing(null)} />
      )}
    </Section>
  )
}

function StoryForm({
  initial,
  adding,
  onSave,
  onClose
}: {
  initial: StoryDraft
  adding: boolean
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
  const [writing, setWriting] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean; undo?: StoryDraft } | null>(null)
  const set = (k: keyof StoryDraft, v: string): void => setDraft((d) => ({ ...d, [k]: v }))
  const hasText = Object.values(draft).some((v) => v.trim())

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !writing) onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, writing])

  const write = async (): Promise<void> => {
    setWriting(true)
    setMsg(null)
    const res = await window.api.writeStory({ notes, title: draft.title })
    setWriting(false)
    if (!res.ok) return setMsg({ text: res.error, error: true })
    const before = draft
    setDraft({ ...res.data, title: res.data.title || draft.title })
    const holes = Object.values(res.data).join(' ').match(/\[[^\]]+\]/g)?.length ?? 0
    setMsg({
      text: holes ? `Done. Fill in the ${holes} part${holes > 1 ? 's' : ''} in [brackets] with the real details.` : 'Done. Check it and change anything that is not exactly right.',
      undo: before
    })
  }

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
          <button type="button" className="icon-btn" onClick={onClose} title="Close" disabled={writing}>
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
                placeholder="Example: Pichle saal ek delivery app pe kaam kiya, offline hone pe data gum ho jata tha. Maine local queue lagayi, crash 40% kam ho gaye."
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="story-help-row">
              <button type="button" className="btn btn-primary btn-sm" disabled={writing || notes.trim().length < 15} onClick={() => void write()}>
                {writing ? <Spinner small /> : <Icon name="sparkle" size={14} />}
                {writing ? 'Writing…' : 'Help me write'}
              </button>
              <span className="muted small">Only what you write is used; anything missing is left in [brackets] for you.</span>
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

          <label className="person-field wide">
            <span>Title</span>
            <input value={draft.title} placeholder="Example: Offline sync for a delivery app" onChange={(e) => set('title', e.target.value)} />
          </label>
          <div className="person-grid">
            {PARTS.map((p) => (
              <label key={p.key} className="person-field">
                <span>{p.label}</span>
                <textarea rows={p.rows} value={draft[p.key]} placeholder={p.hint} onChange={(e) => set(p.key, e.target.value)} />
              </label>
            ))}
          </div>
        </div>

        <footer className="person-foot">
          <span className="muted">Stays on this computer and is sent only to the AI that writes your answers.</span>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={writing}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!hasText || writing}>
            {adding ? 'Add story' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  )
}
