import { useEffect, useState } from 'react'
import { MAX_PREPARED } from '@shared/defaults'
import { similarity } from '@shared/match'
import { factSources, findUnbacked } from '@shared/factGuard'
import type { PreparedAnswer, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { Section } from './settingsUi'

const uid = (): string => Math.random().toString(36).slice(2, 10)

/**
 * "Prepared answers": likely questions for this meeting with answers written in advance, from
 * the user's details and the job or project. When one of them is asked live, its answer is on
 * screen at once (no waiting for the AI), and a fresh answer is written beside it.
 */
export function PrepSection({
  settings,
  update,
  onlyLocal
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  /** Only the AI on this computer is on: tell the user it takes a little longer. */
  onlyLocal: boolean
}) {
  const mode = settings.mode
  const items = settings.prepared[mode]
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null)
  const [writingId, setWritingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ text: string; error?: boolean; undo?: PreparedAnswer[] } | null>(null)
  const ctx = settings.contexts[mode] as unknown as Record<string, string>
  const ready = !!settings.profile.role.trim() || (ctx.project ?? '').trim().length > 20
  // Details in a prepared answer that the user never wrote down: shown so they are fixed before the meeting.
  const sources = factSources(settings)
  const unbacked = (p: PreparedAnswer): string[] => [...new Set(findUnbacked(p.answer, sources, p.question).map((f) => f.text))]

  // Read the latest list when a step finishes: the user may have edited it meanwhile.
  const settingsRef = useLatest(settings)
  const latest = (): PreparedAnswer[] => settingsRef.current.prepared[mode]
  const setItems = (next: PreparedAnswer[]): void =>
    update({ prepared: { ...settingsRef.current.prepared, [mode]: next.slice(0, MAX_PREPARED) } })

  const prepare = async (): Promise<void> => {
    if (!ready) return setMsg({ text: 'Choose your role, or paste the job post or project above, first.', error: true })
    const rounds = items.length ? 1 : 2
    const room = Math.min(rounds * 5, MAX_PREPARED - items.length)
    if (room <= 0) return setMsg({ text: `Up to ${MAX_PREPARED} prepared answers. Delete some to add more.`, error: true })
    setMsg(null)
    let made = 0
    // Questions so far, kept here: the screen may not have caught up with the last round yet.
    const known = latest().map((p) => p.question)
    const added: PreparedAnswer[] = []
    setBusy({ done: 0, of: room })
    for (let round = 0; made < room && round < 3; round++) {
      const count = Math.min(5, room - made)
      const res = await window.api.prepare({ count, skip: known, questions: [] })
      if (!res.ok) {
        setBusy(null)
        return setMsg({ text: made ? `${made} ready. Then: ${res.error}` : res.error, error: true })
      }
      // The same question in other words is left out.
      const fresh: PreparedAnswer[] = []
      for (const x of res.data) {
        if (known.some((q) => similarity(q, x.question) >= 0.6)) continue
        known.push(x.question)
        fresh.push({ id: uid(), ...x })
      }
      made += fresh.length
      added.push(...fresh)
      // Everything added in this run, on top of the list as it is now (edits made meanwhile stay).
      const now = latest()
      setItems([...now, ...added.filter((a) => !now.some((p) => p.id === a.id))])
      setBusy({ done: made, of: room })
      await new Promise((r) => setTimeout(r, 0))
    }
    setBusy(null)
    setMsg({ text: `${made} questions with answers ready. Read them and change anything that is not right.` })
  }

  const writeOne = async (p: PreparedAnswer): Promise<void> => {
    if (!p.question.trim()) return
    setWritingId(p.id)
    setMsg(null)
    const res = await window.api.prepare({ count: 1, skip: [], questions: [p.question] })
    setWritingId(null)
    if (!res.ok) return setMsg({ text: res.error, error: true })
    setItems(latest().map((x) => (x.id === p.id ? { ...x, answer: res.data[0]?.answer ?? x.answer } : x)))
  }

  const add = (): void => {
    const p = { id: uid(), question: '', answer: '' }
    setItems([...items, p])
    setOpen(p.id)
  }

  const edit = (id: string, patch: Partial<PreparedAnswer>): void => setItems(items.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  // Success notes fade; errors stay.
  useEffect(() => {
    if (!msg || msg.error) return
    const t = setTimeout(() => setMsg(null), 9000)
    return () => clearTimeout(t)
  }, [msg])

  return (
    <Section
      title="Prepared answers"
      desc="Likely questions with answers written before the meeting. When one is asked, its answer is on screen at once."
      action={<span className="ctx-count">{items.filter((p) => p.answer.trim()).length} ready</span>}
    >
      <div className="prep" id="prepared">
        <div className="prep-actions">
          <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => void prepare()}>
            {busy ? <Spinner small /> : <Icon name="sparkle" size={14} />}
            {busy ? `Writing… ${busy.done} of ${busy.of}` : items.length ? 'Add 5 more' : 'Prepare for this meeting'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy || items.length >= MAX_PREPARED} onClick={add}>
            <Icon name="plus" size={14} /> Add my own question
          </button>
          <span className="spacer" />
          {items.length > 0 && !busy && (
            <button
              type="button"
              className="link small"
              onClick={() => {
                setMsg({ text: 'All prepared answers deleted.', undo: items })
                setItems([])
              }}
            >
              Delete all
            </button>
          )}
        </div>
        {busy && onlyLocal && <span className="ctx-msg wait">Using the AI on your graphics card: about 20 seconds for every 5…</span>}
        {msg && (
          <span className={`ctx-msg${msg.error ? ' err' : ''}`}>
            {msg.text}
            {msg.undo && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setItems(msg.undo!)
                  setMsg(null)
                }}
              >
                Undo
              </button>
            )}
          </span>
        )}
        {!items.length && !busy && (
          <p className="prep-empty muted">
            {ready
              ? 'Press Prepare: 10 likely questions are written with answers from your details and the job or project above.'
              : 'Choose your role, or paste the job post or project above, then press Prepare.'}
          </p>
        )}
        <div className="prep-list">
          {items.map((p, i) => {
            const isOpen = open === p.id
            const odd = unbacked(p)
            return (
              <div key={p.id} className={`prep-item${isOpen ? ' open' : ''}`}>
                <div className="prep-head">
                  <span className="prep-n">{i + 1}</span>
                  {isOpen ? (
                    <input
                      autoFocus={!p.question}
                      value={p.question}
                      placeholder="The question, e.g. Why do you want this job?"
                      onChange={(e) => edit(p.id, { question: e.target.value })}
                    />
                  ) : (
                    <button type="button" className="prep-q" onClick={() => setOpen(p.id)} title="Open to read or change">
                      <b>
                        {odd.length > 0 && (
                          <span className="prep-warn" title={`Not in your details: ${odd.join(', ')}`}>
                            <Icon name="alert" size={12} />
                          </span>
                        )}
                        {p.question || 'New question'}
                      </b>
                      <span>{p.answer || 'No answer yet'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="pick-remove pick-edit"
                    title={isOpen ? 'Close' : 'Open'}
                    aria-label={isOpen ? 'Close' : 'Open'}
                    onClick={() => setOpen(isOpen ? null : p.id)}
                  >
                    <Icon name={isOpen ? 'up' : 'edit'} size={14} />
                  </button>
                  <button
                    type="button"
                    className="pick-remove"
                    title="Delete"
                    aria-label="Delete"
                    onClick={() => setItems(items.filter((x) => x.id !== p.id))}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
                {isOpen && (
                  <div className="prep-body">
                    <textarea
                      rows={4}
                      value={p.answer}
                      placeholder="What you will say. Or press Write answer."
                      onChange={(e) => edit(p.id, { answer: e.target.value })}
                    />
                    <div className="prep-row">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        disabled={!p.question.trim() || writingId === p.id}
                        onClick={() => void writeOne(p)}
                      >
                        {writingId === p.id ? <Spinner small /> : <Icon name="sparkle" size={13} />}
                        {p.answer.trim() ? 'Write again' : 'Write answer'}
                      </button>
                      {/\[[^\]]+\]/.test(p.answer) && (
                        <span className="prep-hole">
                          <Icon name="alert" size={12} /> Fill in the parts in [brackets]
                        </span>
                      )}
                    </div>
                    {odd.length > 0 && (
                      <p className="fact-note">
                        <Icon name="alert" size={13} />
                        <span>
                          Not in your details: <b>{odd.join(', ')}</b>. Change it to what is true, or add it to your details.
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </Section>
  )
}

/** A ref that always holds the latest value, for async steps that finish later. */
function useLatest<T>(value: T): { current: T } {
  const [ref] = useState(() => ({ current: value }))
  ref.current = value
  return ref
}
