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
          {list.map((m) => (
            <button key={m.id} type="button" className="hist-item" onClick={() => void show(m.id)}>
              <MetaLine meta={m} />
              {m.preview && <span className="hist-preview">{m.preview}</span>}
            </button>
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
        <b>{meta.title}</b>
        <span className="muted small">
          {day(meta.startedAt)} · {time(meta.startedAt)} · {duration(meta.endedAt - meta.startedAt)}
          {meta.qaCount ? ` · ${meta.qaCount} question${meta.qaCount > 1 ? 's' : ''}` : ''}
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
  const [sure, setSure] = useState(false)
  const [copied, setCopied] = useState(false)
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
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <Icon name="back" size={14} /> All meetings
        </button>
        <span className="spacer" />
        {rec.notesPath && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.api.openNotes(rec.notesPath)}>
            <Icon name="doc" size={14} /> Open PDF
          </button>
        )}
        {s && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={copySummary}>
            <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy summary'}
          </button>
        )}
        <button
          type="button"
          className={`btn btn-sm ${sure ? 'btn-danger' : 'btn-ghost'}`}
          onClick={() => {
            if (!sure) {
              setSure(true)
              setTimeout(() => setSure(false), 4000)
              return
            }
            void window.api.deleteMeeting(rec.id).then(onDeleted)
          }}
        >
          <Icon name="trash" size={14} /> {sure ? 'Delete for good?' : 'Delete'}
        </button>
      </header>

      <div className="hist-view">
        <h2>{rec.title}</h2>
        <p className="muted">
          {day(rec.startedAt)} · {time(rec.startedAt)} to {time(rec.endedAt)} · {duration(rec.endedAt - rec.startedAt)}
        </p>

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
