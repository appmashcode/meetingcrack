import { useEffect, useRef, useState } from 'react'
import { PERSON_FIELDS } from '@shared/defaults'
import { findUnbacked } from '@shared/factGuard'
import type { PersonDetails, ReadyAnswerRequest } from '@shared/types'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'

type ReadyKey = ReadyAnswerRequest['key']
const READY: ReadyKey[] = ['about', 'strengths', 'whyChange']
const isReady = (k: keyof PersonDetails): k is ReadyKey => (READY as string[]).includes(k)

const SECTIONS = [...new Set(PERSON_FIELDS.map((f) => f.section))]

/** How many detail fields are filled, for the "5 of 14" hint. */
export const filledCount = (d: Partial<PersonDetails> | undefined): number =>
  PERSON_FIELDS.filter((f) => d?.[f.key]?.trim()).length

/**
 * "Your details": the name plus what interviewers often ask (job, experience, education,
 * notice period, ready answers…). Only the name is required; the AI uses whatever is filled.
 */
export function PersonForm({
  initialName,
  initial,
  takenNames,
  onSave,
  onClose,
  focusKey,
  aiSources = ''
}: {
  /** Empty when adding a new person. */
  initialName: string
  initial: Partial<PersonDetails>
  /** Other saved names, so the same name is not added twice. */
  takenNames: string[]
  onSave: (name: string, details: Partial<PersonDetails>) => void
  onClose: () => void
  /** The detail to put the cursor in when the form opens (from the profile meter). */
  focusKey?: keyof PersonDetails
  /** Role, skills and stories: what the AI may use besides this form, and what its facts are checked against. */
  aiSources?: string
}) {
  const [name, setName] = useState(initialName)
  const [details, setDetails] = useState<Partial<PersonDetails>>(initial)
  const adding = !initialName
  const clean = name.trim()
  const taken = takenNames.some((n) => n.toLowerCase() === clean.toLowerCase())
  const [writing, setWriting] = useState<ReadyKey | null>(null)
  const writingRef = useRef(writing)
  writingRef.current = writing
  // Per box: the last AI result note (with what to undo to) and details it added that are not the user's.
  const [notes, setNotes] = useState<Partial<Record<ReadyKey, { text: string; error?: boolean; undo?: string; odd?: string[] }>>>({})

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !writingRef.current) onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const set = (k: keyof PersonDetails, v: string): void => setDetails((d) => ({ ...d, [k]: v }))

  const writeReady = async (key: ReadyKey): Promise<void> => {
    setWriting(key)
    setNotes((n) => ({ ...n, [key]: undefined }))
    const before = details[key] ?? ''
    const res = await window.api.writeReadyAnswer({ key, name: clean, details })
    setWriting(null)
    if (!res.ok) return setNotes((n) => ({ ...n, [key]: { text: res.error, error: true } }))
    set(key, res.data)
    const known = [clean, aiSources, before, ...Object.entries(details).filter(([k]) => k !== key).map(([, v]) => v ?? '')].join('\n')
    const odd = [...new Set(findUnbacked(res.data, known).map((f) => f.text))]
    const holes = res.data.match(/\[[^\]]+\]/g)?.length ?? 0
    setNotes((n) => ({
      ...n,
      [key]: {
        text: holes ? `Done. Fill in the ${holes} part${holes > 1 ? 's' : ''} in [brackets].` : 'Done. Check it and change anything that is not right.',
        undo: before,
        odd
      }
    }))
  }
  const save = (): void => {
    if (!clean || taken) return
    const kept = Object.fromEntries(
      Object.entries(details).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v!.trim()])
    )
    onSave(clean, kept)
  }

  return (
    <div className="person-backdrop" onMouseDown={() => !writing && onClose()}>
      <form
        className="modal person-form"
        role="dialog"
        aria-label={adding ? 'Add your details' : 'Edit your details'}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <header className="modal-head">
          <h3>
            <Icon name="user" size={18} /> {adding ? 'Add your details' : 'Your details'}
          </h3>
          <span className="spacer" />
          <button type="button" className="icon-btn" onClick={onClose} title="Close" disabled={!!writing}>
            <Icon name="x" size={16} />
          </button>
        </header>

        <div className="modal-body person-body">
          <p className="muted person-intro">
            Interviewers often ask these. Fill what you can: the AI uses it to answer questions about you
            correctly. Everything stays on this computer.
          </p>

          <label className="person-field wide">
            <span>
              Full name <em>required</em>
            </span>
            <input autoFocus={adding} value={name} placeholder="Example: Abdullah Shah" onChange={(e) => setName(e.target.value)} />
            {taken && <small className="person-err">This name is already saved.</small>}
          </label>

          {SECTIONS.map((section) => (
            <fieldset key={section} className="person-section">
              <legend>{section}</legend>
              <div className="person-grid">
                {PERSON_FIELDS.filter((f) => f.section === section).map((f) =>
                  isReady(f.key) ? (
                    <ReadyField
                      key={f.key}
                      id={`person-${f.key}`}
                      label={f.label}
                      placeholder={f.placeholder}
                      value={details[f.key] ?? ''}
                      autoFocus={f.key === focusKey}
                      writing={writing}
                      me={f.key}
                      note={notes[f.key]}
                      onChange={(v) => set(f.key, v)}
                      onWrite={() => void writeReady(f.key as ReadyKey)}
                      onUndo={(v) => {
                        set(f.key, v)
                        setNotes((n) => ({ ...n, [f.key]: undefined }))
                      }}
                    />
                  ) : (
                  <label key={f.key} className={`person-field${f.long ? ' wide' : ''}`}>
                    <span>{f.label}</span>
                    {f.options ? (
                      <select autoFocus={f.key === focusKey} value={details[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}>
                        <option value="">{f.placeholder}</option>
                        {f.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : f.long ? (
                      <textarea
                        rows={3}
                        autoFocus={f.key === focusKey}
                        value={details[f.key] ?? ''}
                        placeholder={f.placeholder}
                        onChange={(e) => set(f.key, e.target.value)}
                      />
                    ) : (
                      <input
                        autoFocus={f.key === focusKey}
                        value={details[f.key] ?? ''}
                        placeholder={f.placeholder}
                        onChange={(e) => set(f.key, e.target.value)}
                      />
                    )}
                  </label>
                  )
                )}
              </div>
            </fieldset>
          ))}
        </div>

        <footer className="person-foot">
          <span className="muted">{filledCount(details)} of {PERSON_FIELDS.length} details filled</span>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!clean || taken}>
            {adding ? 'Add' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  )
}

/** A "Ready answers" box with a small AI button that writes it from the rest of the form. */
function ReadyField({
  id,
  label,
  placeholder,
  value,
  autoFocus,
  writing,
  me,
  note,
  onChange,
  onWrite,
  onUndo
}: {
  id: string
  label: string
  placeholder: string
  value: string
  autoFocus: boolean
  writing: ReadyKey | null
  me: ReadyKey
  note?: { text: string; error?: boolean; undo?: string; odd?: string[] }
  onChange: (v: string) => void
  onWrite: () => void
  onUndo: (v: string) => void
}) {
  const odd = (note?.odd ?? []).filter((f) => value.includes(f))
  return (
    <div className="person-field wide">
      <span className="story-part-label">
        <label htmlFor={id}>{label}</label>
        <button
          type="button"
          className="story-part-ai"
          disabled={!!writing}
          title={value.trim() ? 'Write it better with AI' : 'Write it with AI from your details'}
          aria-label={`Write "${label}" with AI`}
          onClick={onWrite}
        >
          {writing === me ? <Spinner small /> : <Icon name="sparkle" size={13} />}
        </button>
      </span>
      <textarea
        id={id}
        rows={Math.min(7, Math.max(3, Math.ceil(value.length / 90)))}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {note && (
        <span className={`ctx-msg${note.error ? ' err' : ''}`}>
          {note.text}
          {note.undo !== undefined && (
            <button type="button" className="link" onClick={() => onUndo(note.undo!)}>
              Undo
            </button>
          )}
        </span>
      )}
      {odd.length > 0 && (
        <p className="fact-note">
          <Icon name="alert" size={14} /> Not in your details: <b>{odd.join(', ')}</b>. Keep it only if it is true.
        </p>
      )}
    </div>
  )
}
