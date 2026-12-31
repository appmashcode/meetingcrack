import { useEffect, useRef, useState } from 'react'
import type { MeetingContexts, MeetingMode, PersonDetails, Settings } from '@shared/types'
import { PERSON_FIELDS, STARTER_TEXT } from '@shared/defaults'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { Group, Section } from './settingsUi'
import { PersonForm, filledCount } from './PersonForm'
import { removePerson, renamePerson, switchPerson } from '@shared/people'
import { MODE_INFO, ROLE_GROUPS, SHOWN_MODES } from '../lib/options'
import { defaultSkills } from '../lib/roleSkills'
import { profileScore, type ProfileTarget } from '../lib/profileScore'
import { ProfileMeter } from './ProfileMeter'
import { PrepSection } from './PrepSection'
import { StoriesSection } from './StoriesSection'

/** Meeting types that have a Skills & Portfolio field. */
const SKILL_MODES = ['client', 'interview'] as const

type ContextKey = keyof MeetingContexts['interview'] | keyof MeetingContexts['standup'] | keyof MeetingContexts['client']

interface FieldDef {
  key: ContextKey
  label: string
  placeholder: string
  rows: number
  importable?: boolean
  /** Can be written by the AI from the chosen role. */
  generate?: boolean
  /** The meeting type whose box this is, when another type's page shows it too (shared). */
  from?: MeetingMode
  /** Unique on the page, when two boxes share a key (both have "custom"). */
  id?: string
}

const FIELDS: Record<MeetingMode, FieldDef[]> = {
  interview: [
    { key: 'skills', label: 'Skills & Portfolio', placeholder: 'Your skills, past projects, portfolio links… or press Generate with AI.', rows: 6, importable: true, generate: true },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Example: Keep answers short. I want remote work. Do not mention my current company.', rows: 4 },
    { key: 'project', label: 'Project Details', placeholder: 'Paste the job post, the company and the project you would work on.', rows: 5, importable: true },
    { key: 'rates', label: 'Rate & Availability', placeholder: 'Example: Expected salary [X]. Notice period 1 month. Can start in 2 weeks.', rows: 4 }
  ],
  standup: [
    { key: 'dailyUpdate', label: 'Daily Update', placeholder: 'Yesterday: finished the login API.\nToday: integrating the frontend.\nBlockers: none.', rows: 5 },
    { key: 'currentTasks', label: 'Current Tasks', placeholder: 'Jira tickets, features, deadlines…', rows: 5, importable: true },
    { key: 'agenda', label: 'Agenda / Topic', placeholder: 'What is today\'s meeting about?', rows: 3 },
    { key: 'custom', id: 'standup-custom', label: 'Standup Instructions', placeholder: 'Example: The team lead is Ahmed. We use React Native. Keep my update under a minute.', rows: 3, generate: true },
    // The same boxes as Client Call / Interview Mode: written once, used in every meeting.
    { key: 'skills', from: 'client', label: 'Skills & Portfolio', placeholder: 'Your skills, past projects, portfolio links… or press Generate with AI.', rows: 6, importable: true, generate: true },
    { key: 'custom', from: 'client', id: 'client-custom', label: 'Custom Instructions', placeholder: 'Example: Keep answers short. Simple, confident English.', rows: 4, generate: true }
  ],
  client: [
    { key: 'skills', label: 'Skills & Portfolio', placeholder: 'Your skills, past projects, portfolio links… or press Generate with AI.', rows: 6, importable: true, generate: true },
    { key: 'custom', label: 'Custom Instructions', placeholder: 'Example: Keep answers short. Do not lower the price. I want remote work.', rows: 4, generate: true },
    { key: 'project', label: 'Project / Job Details', placeholder: 'Paste the client\'s project, or the job post and the company.', rows: 5, importable: true },
    { key: 'rates', label: 'Rate & Availability', placeholder: 'Example: $25/hour, or expected salary. Available 30 hours/week. Can start in 2 weeks.', rows: 4, generate: true }
  ]
}

interface PickGroup {
  group: string
  items: string[]
  /** Items the user added: these get a delete button. */
  removable?: boolean
}

/**
 * A dropdown of choices in groups. Choices the user added can be deleted from the list, and the
 * last entry opens a box to add a new one.
 */
function PickOrAdd({
  value,
  groups,
  placeholder,
  addLabel,
  addPlaceholder,
  onPick,
  onAdd,
  onRemove,
  onEdit,
  onAddClick,
  id
}: {
  value: string
  groups: PickGroup[]
  placeholder: string
  addLabel: string
  addPlaceholder: string
  onPick: (v: string) => void
  onAdd: (v: string) => void
  onRemove: (v: string) => void
  /** Shows a pencil next to each saved item. */
  onEdit?: (v: string) => void
  /** Opens a bigger form instead of the one-line box. */
  onAddClick?: () => void
  /** Id of the button, so the profile meter can open this list. */
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  // The list is placed on the page (not inside the card) so the card's edges do not cut it off.
  const [at, setAt] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 0,
    left: 0,
    width: 0,
    maxHeight: 320
  })
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    // Scrolling the list itself keeps it open; scrolling the page moves the list with its button.
    const follow = (e: Event): void => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      const r = buttonRef.current?.getBoundingClientRect()
      if (!r || r.bottom < 0 || r.top > window.innerHeight) setOpen(false)
      else place()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', key)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', follow, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', key)
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', follow, true)
    }
  }, [open])

  function place(): void {
    const r = buttonRef.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const up = below < 220 && above > below
    const maxHeight = Math.max(120, Math.min(340, up ? above : below))
    setAt({ top: up ? r.top - 4 - maxHeight : r.bottom + 4, left: r.left, width: r.width, maxHeight })
  }

  const toggle = (): void => {
    if (!open) place()
    setOpen(!open)
  }

  const save = (): void => {
    const v = text.trim()
    if (!v) return
    onAdd(v)
    setText('')
    setAdding(false)
  }

  if (adding) {
    return (
      <span className="pick-add">
        <input
          autoFocus
          value={text}
          placeholder={addPlaceholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') setAdding(false)
          }}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={!text.trim()} onClick={save}>
          Add
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
          Cancel
        </button>
      </span>
    )
  }

  return (
    <div className="pick" ref={ref}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`pick-button${open ? ' open' : ''}${value ? '' : ' empty'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
      >
        <span>{value || placeholder}</span>
        <Icon name="down" size={14} />
      </button>
      {open && (
        <div className="pick-list" role="listbox" style={at}>
          {groups
            .filter((g) => g.items.length)
            .map((g) => (
              <div key={g.group} className="pick-group" role="group" aria-label={g.group}>
                <span className="pick-group-label">{g.group}</span>
                {g.items.map((item) => (
                  <div key={item} className={`pick-item${item === value ? ' selected' : ''}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={item === value}
                      className="pick-choose"
                      onClick={() => {
                        onPick(item)
                        setOpen(false)
                      }}
                    >
                      <span className="pick-check">{item === value && <Icon name="check" size={14} />}</span>
                      <span className="pick-text">{item}</span>
                    </button>
                    {g.removable && onEdit && (
                      <button
                        type="button"
                        className="pick-remove pick-edit"
                        title={`Edit "${item}"`}
                        aria-label={`Edit ${item}`}
                        onClick={() => {
                          setOpen(false)
                          onEdit(item)
                        }}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                    )}
                    {g.removable && (
                      <button
                        type="button"
                        className="pick-remove"
                        title={`Delete "${item}"`}
                        aria-label={`Delete ${item}`}
                        onClick={() => onRemove(item)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          <button
            type="button"
            className="pick-add-row"
            onClick={() => {
              setOpen(false)
              if (onAddClick) onAddClick()
              else setAdding(true)
            }}
          >
            <Icon name="plus" size={14} /> {addLabel}
          </button>
        </div>
      )}
    </div>
  )
}

export function ModePage({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}) {
  const [importMsg, setImportMsg] = useState<{ field: string; text: string; error?: boolean; undo?: string } | null>(null)
  const [generating, setGenerating] = useState<string | null>(null)
  // The "Your details" form: '' adds a new person, a name edits that person.
  const [person, setPerson] = useState<string | null>(null)
  const [focusKey, setFocusKey] = useState<keyof PersonDetails | undefined>(undefined)
  const [newStory, setNewStory] = useState(false)
  // After a person is deleted: a note with Undo under the name.
  const [nameMsg, setNameMsg] = useState<{ text: string; undo: Partial<Settings> } | null>(null)
  const onlyLocal =
    settings.backups.local && !settings.backups.groq && !settings.backups.cloudflare && !settings.backups.gemini
  const { name, role } = settings.profile
  const names = [...new Set([...settings.saved.names, ...(name ? [name] : [])])]
  const knownRoles = ROLE_GROUPS.flatMap((g) => g.roles)
  const myRoles = [...new Set([...settings.saved.roles, ...(role && !knownRoles.includes(role) ? [role] : [])])]
  const mode = settings.mode

  const setField = (key: string, value: string, of: MeetingMode = mode): void => {
    update({
      contexts: { ...settings.contexts, [of]: { ...settings.contexts[of], [key]: value } }
    })
  }
  /** A box's text: from its own meeting type (shared boxes belong to Client Call). */
  const valueOf = (f: FieldDef): string => (settings.contexts[f.from ?? mode] as unknown as Record<string, string>)[f.key] ?? ''

  // Choosing another name or role keeps the old one in the list, so it can be picked again.
  const keep = (list: string[], ...items: string[]): string[] => [
    ...new Set([...list, ...items.filter((x) => x && x.trim())])
  ]
  // Another name brings that person's own role, fields, stories and prepared answers.
  const setName = (next: string): void => {
    setNameMsg(null)
    update(switchPerson(settings, next))
  }
  // A new role brings its own skills: the ones the user wrote for it before, or ready-made ones.
  // What was written for the old role is kept, so switching back brings it again.
  const setRole = (next: string): void => {
    const contexts = { ...settings.contexts }
    const skills = { ...settings.saved.skills }
    let before: string | undefined
    if (next !== role) {
      for (const m of SKILL_MODES) {
        const cur = contexts[m].skills
        if (role) {
          if (cur.trim() && cur !== defaultSkills(role)) skills[`${m}|${role}`] = cur
          else delete skills[`${m}|${role}`]
        }
        if (m === mode) before = cur
        contexts[m] = { ...contexts[m], skills: skills[`${m}|${next}`] ?? defaultSkills(next) }
      }
    }
    update({
      profile: { ...settings.profile, role: next },
      contexts,
      saved: {
        ...settings.saved,
        roles: keep(settings.saved.roles, ...[role, next].filter((r) => !knownRoles.includes(r))),
        skills
      }
    })
    if (before === undefined || !(SKILL_MODES as readonly string[]).includes(mode)) return
    const now = (contexts[mode] as unknown as Record<string, string>).skills
    if (now === before) return
    setImportMsg({
      field: 'skills',
      text: now ? `Skills for ${next}. Edit them as you like.` : `No ready skills for ${next}. Press Generate with AI.`,
      undo: before
    })
  }

  // The note after deleting a person stays long enough to undo, then goes.
  useEffect(() => {
    if (!nameMsg) return
    const t = setTimeout(() => setNameMsg(null), 20000)
    return () => clearTimeout(t)
  }, [nameMsg])

  // Success notes (with Undo) fade away by themselves after a few seconds; errors stay.
  useEffect(() => {
    if (!importMsg || importMsg.error) return
    const t = setTimeout(() => setImportMsg(null), 8000)
    return () => clearTimeout(t)
  }, [importMsg])

  // Deleting a person deletes everything of theirs, so it can be undone for a while.
  const removeName = (item: string): void => {
    const before = { profile: settings.profile, contexts: settings.contexts, stories: settings.stories, prepared: settings.prepared, saved: settings.saved }
    update(removePerson(settings, item))
    setNameMsg({ text: `${item} and everything saved for them was deleted.`, undo: before })
  }

  // Adding a person picks them; renaming moves their details to the new name.
  const savePerson = (next: string, info: Partial<PersonDetails>): void => {
    const old = person ?? ''
    const details = { ...settings.saved.details }
    if (old && old !== next) delete details[old]
    if (Object.keys(info).length) details[next] = info
    else delete details[next]
    const list = settings.saved.names.map((n) => (n === old ? next : n))
    const saved = { ...settings.saved, ...renamePerson(settings, old, next), names: keep(list, ...(name && name !== old ? [name] : []), next), details }
    if (!old && next !== name) {
      // A new person: picked at once, with their own empty page.
      const moved = switchPerson({ ...settings, saved }, next)
      update({ ...moved, saved: { ...moved.saved!, details } })
    } else {
      update({ profile: { ...settings.profile, name: name === old ? next : name }, saved })
    }
    setPerson(null)
  }
  const myDetails = name ? settings.saved.details[name] : undefined
  const detailsFilled = filledCount(myDetails)
  const removeRole = (item: string): void =>
    update({
      profile: { ...settings.profile, role: role === item ? '' : role },
      saved: {
        ...settings.saved,
        roles: settings.saved.roles.filter((r) => r !== item),
        skills: Object.fromEntries(Object.entries(settings.saved.skills).filter(([k]) => !k.endsWith(`|${item}`)))
      }
    })

  const generate = async (f: FieldDef): Promise<void> => {
    const key = f.key
    const fid = f.id ?? key
    const of = f.from ?? mode
    if (key === 'skills' && !role) return setImportMsg({ field: fid, text: 'Choose your role first (About you).', error: true })
    setGenerating(fid)
    setImportMsg(null)
    const before = valueOf(f)
    // Skills come from the role alone; the other boxes from everything filled in, keeping what is written.
    const res =
      key === 'skills'
        ? await window.api.generateSkills({ role, name })
        : await window.api
            .writeField({ key: key as 'custom' | 'rates', current: before, mode: of })
            .then((r) => (r.ok ? { ok: true as const, data: { text: r.data } } : r))
    setGenerating(null)
    if (!res.ok) return setImportMsg({ field: fid, text: res.error, error: true })
    setField(key, res.data.text, of)
    setImportMsg({ field: fid, text: 'Done ✓', undo: before })
  }

  const importInto = async (f: FieldDef): Promise<void> => {
    const fid = f.id ?? f.key
    const res = await window.api.importFile()
    if (!res.ok) return setImportMsg({ field: fid, text: res.error, error: true })
    if (!res.data) return
    setField(f.key, res.data.text, f.from ?? mode)
    setImportMsg({ field: fid, text: `Added ${res.data.text.length.toLocaleString()} characters from ${res.data.name}.` })
  }

  const filled = FIELDS[mode].filter((f) => valueOf(f).trim()).length
  const score = profileScore(settings)

  /** Brings a part of the page into view and lights it up for a moment. */
  const reveal = (id: string, focus = true): void => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.remove('flash')
    void el.offsetWidth
    el.classList.add('flash')
    if (focus) setTimeout(() => (el as HTMLElement).focus({ preventScroll: true }), 300)
  }

  // A missing item in the profile meter opens the place where it is filled in.
  const go = (t: ProfileTarget): void => {
    if (t.kind === 'name') setPerson(name || '')
    else if (t.kind === 'role') {
      reveal('pick-role', false)
      setTimeout(() => document.getElementById('pick-role')?.click(), 350)
    } else if (t.kind === 'person') {
      setFocusKey(t.key)
      setPerson(name)
    } else if (t.kind === 'field') reveal(`ctx-${t.key}`)
    else if (t.kind === 'stories') {
      reveal('stories', false)
      setNewStory(true)
    } else reveal('prepared', false)
  }

  return (
    <div className="page settings-page">
      <header className="page-head">
        <h2>Meeting</h2>
        <p className="muted">Pick the kind of meeting and add your details. The more the AI knows, the better it answers.</p>
      </header>

      <ProfileMeter score={score} onGo={go} />

      <Section title="Meeting type">
        <div className="mode-cards" role="radiogroup" aria-label="Meeting type">
          {SHOWN_MODES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              className={`mode-card ${mode === m ? 'active' : ''}`}
              onClick={() => update({ mode: m })}
            >
              <span className="mode-top">
                <span className="mode-icon">
                  <Icon name={MODE_INFO[m].icon} size={20} />
                </span>
                <span className="mode-radio" />
              </span>
              <span className="mode-title">{MODE_INFO[m].label}</span>
              <span className="mode-desc">{MODE_INFO[m].description}</span>
            </button>
          ))}
        </div>
        <label className="meet-with">
          <span className="meet-with-icon">
            <Icon name="briefcase" size={16} />
          </span>
          <span className="meet-with-text">
            <b>Who is this meeting with?</b>
            <small>The company or client. Kept with the meeting in History, so later you know which meeting was with whom.</small>
          </span>
          <input
            value={settings.meetingWith}
            maxLength={120}
            placeholder="Example: Acme Corp, or the client's name"
            onChange={(e) => update({ meetingWith: e.target.value })}
          />
        </label>
      </Section>

      <Section title="About you" desc="Answers are written as if you are speaking.">
        <Group>
          <div className="form-grid">
            <div className="form-field">
              <span>Your name</span>
              <PickOrAdd
                value={settings.profile.name}
                groups={[{ group: 'Saved names', items: names, removable: true }]}
                placeholder="Choose your name"
                addLabel="Add a name…"
                addPlaceholder="Your name"
                onPick={(next) => setName(next)}
                onAdd={(next) => setName(next)}
                onRemove={removeName}
                onEdit={(item) => setPerson(item)}
                onAddClick={() => setPerson('')}
              />
              {name && (
                <button type="button" className={`person-edit${detailsFilled ? '' : ' empty'}`} onClick={() => setPerson(name)}>
                  <Icon name={detailsFilled ? 'user' : 'plus'} size={13} />
                  {detailsFilled ? `Your details · ${detailsFilled} of ${PERSON_FIELDS.length} filled` : 'Add interview details (job, experience, education…)'}
                </button>
              )}
              {nameMsg && (
                <span className="ctx-msg">
                  {nameMsg.text}
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      update(nameMsg.undo)
                      setNameMsg(null)
                    }}
                  >
                    Undo
                  </button>
                </span>
              )}
            </div>
            <div className="form-field">
              <span>Your role</span>
              <PickOrAdd
                value={settings.profile.role}
                groups={[
                  ...(myRoles.length ? [{ group: 'My roles', items: myRoles, removable: true }] : []),
                  ...ROLE_GROUPS.map((g) => ({ group: g.group, items: g.roles }))
                ]}
                placeholder="Choose your role"
                addLabel="Custom role…"
                addPlaceholder="Example: MERN Stack & AI Engineer"
                onPick={(next) => setRole(next)}
                onAdd={(next) => setRole(next)}
                onRemove={removeRole}
                id="pick-role"
              />
            </div>
          </div>
        </Group>
        {person !== null && (
          <PersonForm
            initialName={person}
            initial={person ? settings.saved.details[person] ?? {} : {}}
            takenNames={names.filter((n) => n !== person)}
            onSave={(n, info) => {
              savePerson(n, info)
              setFocusKey(undefined)
            }}
            onClose={() => {
              setPerson(null)
              setFocusKey(undefined)
            }}
            focusKey={focusKey}
            aiSources={[
              settings.profile.role,
              settings.mode === 'standup' ? '' : settings.contexts[settings.mode].skills,
              ...settings.stories.flatMap((st) => [st.title, st.situation, st.task, st.action, st.result])
            ].join('\n')}
          />
        )}
      </Section>

      <Section
        title={`${MODE_INFO[mode].label} details`}
        desc="Stays on this computer and is sent only to the AI that writes your answers."
        action={
          <span className="ctx-count">
            {filled} of {FIELDS[mode].length} filled
          </span>
        }
      >
        <div className="ctx-grid">
          {FIELDS[mode].map((f) => {
            const key = f.key
            const fid = f.id ?? key
            const of = f.from ?? mode
            const value = valueOf(f)
            return (
              <div key={fid} className={`ctx-field${f.rows >= 5 ? ' big' : ''}`}>
                <div className="ctx-head">
                  <span className={`ctx-dot${value.trim() ? ' done' : ''}`}>
                    {value.trim() ? <Icon name="check" size={11} /> : null}
                  </span>
                  <b>{f.label}</b>
                  {f.from && (
                    <span className="ctx-shared" title={`The same box as in ${MODE_INFO[f.from].label}: changing it here changes it there too.`}>
                      Shared
                    </span>
                  )}
                  <span className="spacer" />
                  {value && <span className="ctx-len">{value.length.toLocaleString()} characters</span>}
                  {f.generate && (
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={generating === fid}
                      onClick={() => void generate(f)}
                      title={
                        key !== 'skills'
                          ? value.trim()
                            ? 'Write it better from your details, keeping what you wrote'
                            : 'Write it from your details'
                          : settings.profile.role
                            ? `Write skills for: ${settings.profile.role}`
                            : 'Choose your role first'
                      }
                    >
                      {generating === fid ? <Spinner small /> : <Icon name="sparkle" size={14} />}
                      {generating === fid ? 'Writing…' : 'Generate with AI'}
                    </button>
                  )}
                  {STARTER_TEXT[of]?.[key] !== undefined && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      disabled={value === STARTER_TEXT[of]?.[key]}
                      title={value === STARTER_TEXT[of]?.[key] ? 'This is the ready text' : 'Put back the ready text'}
                      onClick={() => {
                        setField(key, STARTER_TEXT[of]![key], of)
                        setImportMsg({ field: fid, text: 'Ready text is back.', undo: value })
                      }}
                    >
                      <Icon name="refresh" size={14} /> Reset
                    </button>
                  )}
                  {f.importable && (
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => importInto(f)}>
                      <Icon name="upload" size={14} /> Upload file
                    </button>
                  )}
                </div>
                <textarea
                  id={`ctx-${fid}`}
                  rows={f.rows}
                  value={value}
                  placeholder={f.placeholder}
                  onChange={(e) => setField(key, e.target.value, of)}
                />
                {generating === fid && onlyLocal && (
                  <span className="ctx-msg wait">Using the AI on your graphics card: this takes about 10 seconds…</span>
                )}
                {importMsg?.field === fid && (
                  <span className={`ctx-msg${importMsg.error ? ' err' : ''}`}>
                    {importMsg.text}
                    {importMsg.undo !== undefined && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setField(key, importMsg.undo ?? '', of)
                          setImportMsg(null)
                        }}
                      >
                        Undo
                      </button>
                    )}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </Section>

      <StoriesSection settings={settings} update={update} openNew={newStory} onOpened={() => setNewStory(false)} />
      <PrepSection settings={settings} update={update} onlyLocal={onlyLocal} />
    </div>
  )
}
