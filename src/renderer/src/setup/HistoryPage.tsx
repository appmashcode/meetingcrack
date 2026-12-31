import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { MeetingHit, MeetingMeta, MeetingRecord, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { MODE_INFO } from '../lib/options'

const day = (ts: number): string =>
  new Date(ts).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const time = (ts: number): string => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

/** "Today", "Yesterday", or the date: the heading over each day's meetings. */
function dayHeading(ts: number): string {
  const start = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const today = start(new Date())
  const that = start(new Date(ts))
  if (that === today) return 'Today'
  if (that === today - 86_400_000) return 'Yesterday'
  return new Date(ts).toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(new Date(ts).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' })
  })
}

/** Meetings in groups by day, newest first. */
function byDay(list: MeetingMeta[]): { heading: string; items: MeetingMeta[] }[] {
  const out: { heading: string; items: MeetingMeta[] }[] = []
  for (const m of list) {
    const heading = dayHeading(m.startedAt)
    if (out[out.length - 1]?.heading === heading) out[out.length - 1].items.push(m)
    else out.push({ heading, items: [m] })
  }
  return out
}

/** A delete button that asks once: the first click turns it red, the second deletes. */
function DeleteButton({ onDelete, label = false }: { onDelete: () => void; label?: boolean }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), 4000)
    return () => clearTimeout(t)
  }, [sure])
  return (
    <button
      type="button"
      className={label ? `hist-act danger${sure ? ' sure' : ''}` : `icon-btn hist-del${sure ? ' sure' : ''}`}
      title={sure ? 'Click again to delete this meeting for good' : 'Delete this meeting'}
      aria-label={sure ? 'Confirm delete' : 'Delete meeting'}
      onClick={(e) => {
        e.stopPropagation()
        if (sure) onDelete()
        else setSure(true)
      }}
    >
      <Icon name="trash" size={14} />
      {(label || sure) && <span>{sure ? (label ? 'Delete for good?' : 'Delete?') : 'Delete'}</span>}
    </button>
  )
}

/** The text with every search word marked. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return (
    <>
      {text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))}
    </>
  )
}

/** A short piece of a long text around the first search word. */
function around(text: string, words: string[], size = 160): string {
  if (text.length <= size) return text
  const lower = text.toLowerCase()
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0), text.length)
  const start = Math.max(0, Math.min(at - 50, text.length - size))
  return (start > 0 ? '…' : '') + text.slice(start, start + size).trim() + (start + size < text.length ? '…' : '')
}

type Focus = { kind: 'line' | 'question' | 'answer' | 'summary'; index: number } | null

/** History: every finished meeting, kept only on this computer, with search across all of them. */
export function HistoryPage({ settings, onSettings }: { settings: Settings; onSettings: () => void }) {
  const [list, setList] = useState<MeetingMeta[] | null>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<MeetingHit[] | null>(null)
  const [open, setOpen] = useState<{ rec: MeetingRecord; focus: Focus } | null>(null)
  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query])

  const refresh = (): void => void window.api.listMeetings().then(setList)
  useEffect(refresh, [])

  // Search as the user types, a moment after they stop.
  useEffect(() => {
    if (!words.length) {
      setHits(null)
      return
    }
    const t = setTimeout(() => void window.api.searchMeetings(query).then(setHits), 180)
    return () => clearTimeout(t)
  }, [query, words.length])

  const remove = async (id: string): Promise<void> => {
    await window.api.deleteMeeting(id)
    refresh()
    if (words.length) void window.api.searchMeetings(query).then(setHits)
  }

  const show = async (id: string, focus: Focus = null): Promise<void> => {
    const rec = await window.api.getMeeting(id)
    if (rec) setOpen({ rec, focus })
  }

  if (open) {
    return (
      <MeetingView
        rec={open.rec}
        focus={open.focus}
        words={words}
        onBack={() => setOpen(null)}
        onDeleted={() => {
          setOpen(null)
          refresh()
          if (words.length) void window.api.searchMeetings(query).then(setHits)
        }}
      />
    )
  }

  return (
    <div className="page settings-page history-page">
      <header className="page-head">
        <h2>History</h2>
        <p className="muted">Your past meetings: what was said, the questions with their answers, and the summary. Only on this computer.</p>
      </header>

      <label className="hist-search">
        <Icon name="search" size={16} />
        <input
          type="search"
          value={query}
          placeholder="Search all meetings: budget, deadline, a name…"
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {query && (
          <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear search" title="Clear the search">
            <Icon name="x" size={14} />
          </button>
        )}
      </label>

      {!settings.saveHistory && (
        <p className="msg warn hist-off">
          New meetings are not being kept.{' '}
          <button type="button" className="link" onClick={onSettings}>
            Turn it on in Settings
          </button>
        </p>
      )}

      {list === null ? (
        <p className="muted">
          <Spinner small /> Loading…
        </p>
      ) : hits ? (
        hits.length ? (
          <div className="hist-list">
            <p className="muted small">
              Found in {hits.length} meeting{hits.length > 1 ? 's' : ''}
            </p>
            {hits.map((h) => (
              <div key={h.meta.id} className="hist-item hist-hit">
                <button type="button" className="hist-head" onClick={() => void show(h.meta.id)}>
                  <MetaLine meta={h.meta} />
                </button>
                <ul className="hit-list">
                  {h.hits.map((x, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => void show(h.meta.id, { kind: x.kind, index: x.index })}>
                        <span className={`hit-kind ${x.speaker ?? x.kind}`}>
                          {x.kind === 'line' ? (x.speaker === 'you' ? 'You' : 'Them') : x.kind === 'question' ? 'Question' : x.kind === 'answer' ? 'Answer' : 'Summary'}
                        </span>
                        <span className="hit-text">
                          <Marked text={around(x.text, words)} words={words} />
                        </span>
                        {x.ts ? <span className="hit-time">{time(x.ts)}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="hist-empty muted">Nothing found for “{query}”.</p>
        )
      ) : list.length ? (
        <div className="hist-list">
          <p className="hist-count muted small">
            {list.length} meeting{list.length > 1 ? 's' : ''} · {list.filter((m) => m.company).length} with a company name
          </p>
          {byDay(list).map((g) => (
            <section key={g.heading} className="hist-day">
              <h3 className="hist-day-head">{g.heading}</h3>
              {g.items.map((m) => (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  className="hist-item hist-card"
                  onClick={() => void show(m.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      void show(m.id)
                    }
                  }}
                >
                  <div className="hist-card-top">
                    <MetaLine meta={m} />
                    <DeleteButton onDelete={() => void remove(m.id)} />
                  </div>
                  {m.preview ? (
                    <p className="hist-preview">{m.preview}</p>
                  ) : (
                    <p className="hist-preview none">Nothing was said in this meeting.</p>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="hist-empty">
          <span className="empty-icon">
            <Icon name="clock" size={22} />
          </span>
          <p>No meetings yet. When you press Stop, the meeting is kept here so you can read and search it later.</p>
        </div>
      )}
    </div>
  )
}

function MetaLine({ meta }: { meta: MeetingMeta }) {
  return (
    <span className="hist-meta">
      <span className="hist-icon">
        <Icon name={MODE_INFO[meta.mode].icon} size={16} />
      </span>
      <span className="hist-title">
        <span className="hist-name">
          <b>{meta.company || MODE_INFO[meta.mode].label}</b>
          {meta.company && <span className="hist-mode">{MODE_INFO[meta.mode].label}</span>}
        </span>
        <span className="hist-facts">
          <span title={day(meta.startedAt)}>
            <Icon name="clock" size={12} /> {time(meta.startedAt)} · {duration(meta.endedAt - meta.startedAt)}
          </span>
          {meta.qaCount > 0 && (
            <span>
              <Icon name="chat" size={12} /> {meta.qaCount} question{meta.qaCount > 1 ? 's' : ''}
            </span>
          )}
          {meta.lineCount > 0 && (
            <span>
              <Icon name="list" size={12} /> {meta.lineCount} line{meta.lineCount > 1 ? 's' : ''} said
            </span>
          )}
          {meta.hasSummary && (
            <span className="hist-has">
              <Icon name="check" size={12} /> Summary
            </span>
          )}
        </span>
      </span>
    </span>
  )
}

function MeetingView({
  rec,
  focus,
  words,
  onBack,
  onDeleted
}: {
  rec: MeetingRecord
  focus: Focus
  words: string[]
  onBack: () => void
  onDeleted: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [company, setCompany] = useState(rec.company ?? '')
  const [editing, setEditing] = useState<string | null>(null)
  const saveCompany = async (next: string): Promise<void> => {
    const res = await window.api.setMeetingCompany(rec.id, next)
    if (res) setCompany(res.company)
    setEditing(null)
  }
  const body = useRef<HTMLDivElement>(null)
  const focusId = focus ? `h-${focus.kind === 'answer' ? 'question' : focus.kind}-${focus.index}` : ''

  useEffect(() => {
    if (!focusId) return
    const el = document.getElementById(focusId)
    el?.scrollIntoView({ block: 'center' })
    el?.classList.add('flash')
  }, [focusId])

  const s = rec.summary
  const copySummary = (): void => {
    if (!s) return
    const text = [
      s.overview,
      s.actionItems.length ? '\nWhat to do:\n' + s.actionItems.map((a) => `- ${a}`).join('\n') : '',
      s.keyPoints.length ? '\nKey points:\n' + s.keyPoints.map((a) => `- ${a}`).join('\n') : ''
    ].join('\n')
    void window.api.copy(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className="page settings-page history-page" ref={body}>
      <header className="hist-view-head">
        <button type="button" className="hist-back" onClick={onBack} title="Back to the list of meetings">
          <Icon name="back" size={15} /> All meetings
        </button>
        <span className="spacer" />
        <div className="hist-actions">
          {rec.notesPath && (
            <button
              type="button"
              className="hist-act"
              title="Open the PDF notes of this meeting"
              onClick={() => void window.api.openNotes(rec.notesPath)}
            >
              <Icon name="doc" size={14} /> Open PDF
            </button>
          )}
          {s && (
            <button type="button" className="hist-act" title="Copy the summary and what to do" onClick={copySummary}>
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy summary'}
            </button>
          )}
          <DeleteButton label onDelete={() => void window.api.deleteMeeting(rec.id).then(onDeleted)} />
        </div>
      </header>

      <div className="hist-view">
        <h2>{company ? `Meeting with ${company}` : rec.title}</h2>
        <p className="muted">
          {MODE_INFO[rec.mode].label} · {day(rec.startedAt)} · {time(rec.startedAt)} to {time(rec.endedAt)} ·{' '}
          {duration(rec.endedAt - rec.startedAt)}
        </p>
        <div className="hist-company">
          <Icon name="briefcase" size={15} />
          {editing !== null ? (
            <form
              className="hist-company-edit"
              onSubmit={(e) => {
                e.preventDefault()
                void saveCompany(editing)
              }}
            >
              <input
                autoFocus
                value={editing}
                maxLength={120}
                placeholder="Company or client name"
                onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Save
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </form>
          ) : company ? (
            <>
              <span>
                Company: <b>{company}</b>
              </span>
              <button type="button" className="icon-btn" title="Change the company name" onClick={() => setEditing(company)}>
                <Icon name="edit" size={13} />
              </button>
            </>
          ) : (
            <button type="button" className="link" onClick={() => setEditing('')}>
              Add the company or client this meeting was with
            </button>
          )}
        </div>

        <section className="hist-sec">
          <h3>Summary</h3>
          {s ? (
            <>
              <p id="h-summary-0">
                <Marked text={s.overview} words={words} />
              </p>
              {s.overviewNative && <p className="meaning block">{s.overviewNative}</p>}
              {s.actionItems.length > 0 && (
                <>
                  <h4>What to do</h4>
                  <ul className="checklist">
                    {s.actionItems.map((a, i) => (
                      <li key={i} id={`h-summary-${1 + s.keyPoints.length + i}`}>
                        <Marked text={a} words={words} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {s.keyPoints.length > 0 && (
                <>
                  <h4>Key points</h4>
                  <ul>
                    {s.keyPoints.map((p, i) => (
                      <li key={i} id={`h-summary-${1 + i}`}>
                        <Marked text={p} words={words} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <p className="muted">No summary was written for this meeting.</p>
          )}
        </section>

        {rec.qa.length > 0 && (
          <section className="hist-sec">
            <h3>Questions and answers</h3>
            {rec.qa.map((q, i) => (
              <div key={i} className="hist-qa" id={`h-question-${i}`}>
                <p className="hist-q">
                  {q.source && <span className="q-source">{q.source === 'screenshot' ? 'Screenshot' : 'Pasted'}</span>}
                  <Marked text={q.question} words={words} />
                </p>
                <p className="hist-a">
                  <Marked text={q.answer} words={words} />
                </p>
              </div>
            ))}
          </section>
        )}

        <section className="hist-sec">
          <h3>Everything that was said</h3>
          {rec.lines.length ? (
            rec.lines.map((l, i) => (
              <div key={i} className={`hist-line ${l.speaker}`} id={`h-line-${i}`}>
                <span className="t">{l.ts ? time(l.ts) : ''}</span>
                <span className="who">{l.speaker === 'them' ? 'Them' : 'You'}</span>
                <div>
                  <Marked text={l.text} words={words} />
                  {l.translation && l.translation.trim() !== l.text.trim() && <div className="meaning">{l.translation}</div>}
                </div>
              </div>
            ))
          ) : (
            <p className="muted">Nothing was heard.</p>
          )}
        </section>
      </div>
    </div>
  )
}
