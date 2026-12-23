import { useEffect, useState } from 'react'
import { PERSON_FIELDS } from '@shared/defaults'
import type { PersonDetails } from '@shared/types'
import { Icon } from '../components/Icon'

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
  focusKey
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
}) {
  const [name, setName] = useState(initialName)
  const [details, setDetails] = useState<Partial<PersonDetails>>(initial)
  const adding = !initialName
  const clean = name.trim()
  const taken = takenNames.some((n) => n.toLowerCase() === clean.toLowerCase())

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const set = (k: keyof PersonDetails, v: string): void => setDetails((d) => ({ ...d, [k]: v }))
  const save = (): void => {
    if (!clean || taken) return
    const kept = Object.fromEntries(
      Object.entries(details).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v!.trim()])
    )
    onSave(clean, kept)
  }

  return (
    <div className="person-backdrop" onMouseDown={onClose}>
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
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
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
                {PERSON_FIELDS.filter((f) => f.section === section).map((f) => (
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
                ))}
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
