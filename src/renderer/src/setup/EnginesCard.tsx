import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { ListenerId, LocalEngineStatus, ProviderId, PublicState, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { formatDuration, useNow } from '../lib/limits'
import { Section, Switch } from './settingsUi'

type PillKind = 'inuse' | 'ready' | 'busy' | 'off' | 'missing' | 'loading' | 'error'
interface Pill {
  kind: PillKind
  text: string
  title?: string
}

const NAMES: Record<ProviderId, string> = {
  groq: 'Groq',
  cloudflare: 'Cloudflare',
  gemini: 'Gemini',
  local: 'Local AI'
}

function StatusPill({ pill }: { pill: Pill }) {
  return (
    <span className={`pill ${pill.kind}`} title={pill.title}>
      {pill.kind === 'loading' ? <Spinner small /> : <span className="pill-dot" />}
      {pill.text}
    </span>
  )
}

/** Status of a local engine (Whisper or the local AI) as a pill. */
function enginePill(st: LocalEngineStatus, on: boolean, inUse: boolean, stoppedText: string): Pill {
  if (!on) return { kind: 'off', text: 'Off' }
  switch (st.state) {
    case 'missing':
      return { kind: 'missing', text: 'Not installed' }
    case 'installing':
      return {
        kind: 'loading',
        text: st.progress !== undefined ? `Downloading ${Math.round(st.progress * 100)}%` : 'Installing…',
        title: st.message
      }
    case 'paused':
      return { kind: 'missing', text: `Paused ${Math.round((st.progress ?? 0) * 100)}%` }
    case 'starting':
      return { kind: 'loading', text: 'Loading…' }
    case 'stopped':
      return { kind: 'ready', text: stoppedText }
    case 'error':
      return { kind: 'error', text: 'Problem', title: st.message }
    default:
      return inUse ? { kind: 'inuse', text: 'In use' } : { kind: 'ready', text: 'Standby' }
  }
}

/** The list with one entry moved up (-1) or down (+1). */
function moved<T>(order: T[], id: T, dir: -1 | 1): T[] {
  const i = order.indexOf(id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= order.length) return order
  const next = [...order]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/** Main for the first one that is on and set up, then Backup 1, 2…; nothing for the rest. */
function roles<T>(order: T[], isOn: (id: T) => boolean): Map<T, string | undefined> {
  let n = 0
  return new Map(order.map((id) => [id, isOn(id) ? (n++ === 0 ? 'Main' : `Backup ${n - 1}`) : undefined]))
}

interface DragProps {
  dragging: boolean
  onDragOver: (e: DragEvent<HTMLDivElement>) => void
  onDrop: (e: DragEvent<HTMLDivElement>) => void
}

/**
 * Drag-to-reorder for one list. Rows move while dragging so the new order (and Main / Backup
 * labels) show before letting go; the order is saved on drop. Arrow keys on the handle also move it.
 */
function useReorder<T extends string>(order: T[], save: (next: T[]) => void, names: (id: T) => string) {
  const [dragging, setDragging] = useState<T | null>(null)
  const [preview, setPreview] = useState<T[] | null>(null)
  const previewRef = useRef<T[] | null>(null)
  const list = preview ?? order

  const show = (next: T[] | null): void => {
    previewRef.current = next
    setPreview(next)
  }
  const finish = (): void => {
    const next = previewRef.current
    if (next && next.join() !== order.join()) save(next)
    setDragging(null)
    show(null)
  }

  const handle = (id: T): ReactNode => (
    <span
      className="eng-grip"
      draggable
      role="button"
      tabIndex={0}
      title="Drag up or down to change the order"
      aria-label={`Move ${names(id)}: drag, or use the up and down arrow keys`}
      onDragStart={(e: DragEvent<HTMLSpanElement>) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', id)
        const row = e.currentTarget.closest('.eng-row')
        if (row) e.dataTransfer.setDragImage(row, 24, 24)
        setDragging(id)
        show([...order])
      }}
      onDragEnd={finish}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        save(moved(order, id, e.key === 'ArrowUp' ? -1 : 1))
      }}
    >
      <Icon name="grip" size={18} />
    </span>
  )

  const rowProps = (id: T): DragProps => ({
    dragging: dragging === id,
    onDragOver: (e) => {
      if (dragging === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const cur = previewRef.current ?? order
      if (id === dragging || cur.indexOf(id) < 0) return
      const next = cur.filter((x) => x !== dragging)
      next.splice(cur.indexOf(id), 0, dragging)
      if (next.join() !== cur.join()) show(next)
    },
    onDrop: (e) => {
      e.preventDefault()
      finish()
    }
  })

  return { list, handle, rowProps }
}

/** One engine in an ordered list: handle, rank, name and role, status, action, switch. */
function EngineRow({
  rank,
  name,
  role,
  desc,
  pill,
  grip,
  drag,
  toggle,
  action
}: {
  rank: number
  name: string
  role?: string
  desc: string
  pill: Pill
  grip: ReactNode
  drag: DragProps
  toggle?: ReactNode
  action?: ReactNode
}) {
  return (
    <div
      className={`eng-row ${pill.kind}${drag.dragging ? ' dragging' : ''}`}
      onDragOver={drag.onDragOver}
      onDrop={drag.onDrop}
    >
      <div className="eng-line">
        {grip}
        <span className="eng-rank">{rank}</span>
        <div className="eng-text">
          <span className="eng-name">
            {name}
            {role && <span className={`eng-role${role === 'Main' ? ' main' : ''}`}>{role}</span>}
          </span>
          <span className="eng-desc">{desc}</span>
        </div>
        {action}
        <StatusPill pill={pill} />
        <span className="eng-toggle">{toggle}</span>
      </div>
      {pill.kind === 'error' && pill.title && <p className="eng-msg">{pill.title}</p>}
    </div>
  )
}

/** Who is listening and who is answering right now, and the two ordered lists of engines. */
export function EngineSections({
  state,
  update
}: {
  state: PublicState
  update: (patch: Partial<Settings>) => void
}) {
  const now = useNow(15_000)
  const s = state.settings
  const { ai, localStt, localLlm } = state
  const usable = state.accounts.filter((a) => !a.invalid).length
  const configured = (id: ProviderId): boolean => !!state.providers.find((x) => x.id === id)?.configured

  // Who does the work next: the first one in each list that is on and able to.
  const groqFree = state.hasApiKey && !state.groqBusyUntil
  const engineReady = (id: ProviderId): boolean =>
    !s.backups[id]
      ? false
      : id === 'groq'
        ? groqFree
        : id === 'local'
          ? localLlm.state !== 'missing' && localLlm.state !== 'error'
          : configured(id) && !ai.busyUntil[id]
  const answering = s.answerOrder.find(engineReady) ?? null
  const listenerReady = (id: ListenerId): boolean =>
    id === 'local'
      ? s.localStt && localStt.state !== 'missing' && localStt.state !== 'error' && localStt.state !== 'installing'
      : s.groqStt && groqFree
  const listening = s.listenOrder.find(listenerReady) ?? null

  const listenDrag = useReorder(s.listenOrder, (next) => update({ listenOrder: next }), (id) =>
    id === 'local' ? 'Local Whisper' : 'Groq Whisper'
  )
  const answerDrag = useReorder(s.answerOrder, (next) => update({ answerOrder: next }), (id) => NAMES[id])
  const listenRoles = roles(listenDrag.list, (id) => (id === 'local' ? s.localStt : s.groqStt && state.hasApiKey))
  const answerRoles = roles(
    answerDrag.list,
    (id) => s.backups[id] && (id === 'groq' ? state.hasApiKey : id === 'local' || configured(id))
  )

  const busyPill = (until: number): Pill => ({ kind: 'busy', text: `Busy · ${formatDuration(until - now)}` })
  const groqPill = (on: boolean, inUse: boolean): Pill =>
    !on
      ? { kind: 'off', text: 'Off' }
      : !state.hasApiKey
        ? { kind: 'missing', text: 'No account' }
        : state.groqBusyUntil
          ? busyPill(state.groqBusyUntil)
          : inUse
            ? { kind: 'inuse', text: 'In use' }
            : { kind: 'ready', text: 'Standby' }
  const backupPill = (id: 'cloudflare' | 'gemini'): Pill => {
    if (!configured(id)) return { kind: 'missing', text: 'Not set up' }
    if (!s.backups[id]) return { kind: 'off', text: 'Off' }
    const until = ai.busyUntil[id]
    if (until) return busyPill(until)
    return answering === id ? { kind: 'inuse', text: 'In use' } : { kind: 'ready', text: 'Standby' }
  }
  const setOn = (id: ProviderId, on: boolean): void => update({ backups: { ...s.backups, [id]: on } })

  const installButton = (st: LocalEngineStatus, on: boolean, size: string, install: () => void): ReactNode =>
    on && (st.state === 'missing' || st.state === 'error' || st.state === 'paused') ? (
      <button type="button" className="btn btn-primary btn-sm" onClick={install}>
        {st.state === 'error' ? 'Try again' : st.state === 'paused' ? 'Resume' : `Install · ${size}`}
      </button>
    ) : null

  const listeningName = !listening ? 'Nobody' : listening === 'local' ? 'Your graphics card' : 'Groq Whisper'
  const answeringName = !answering ? 'Nobody' : answering === 'local' ? 'Your graphics card' : NAMES[answering]

  return (
    <>
      <div className="now-strip">
        <div className={`now-tile${listening ? '' : ' none'}`}>
          <span className="now-icon">
            <Icon name="mic" size={18} />
          </span>
          <span className="now-text">
            <span className="now-label">Listening now</span>
            <b>{listeningName}</b>
            <span className="now-sub">
              {!listening
                ? 'Everything is off or not ready'
                : listening === 'local'
                  ? 'Local Whisper · free, no limit'
                  : 'Online · uses the Groq limit'}
            </span>
          </span>
        </div>
        <div className={`now-tile${answering ? '' : ' none'}`}>
          <span className="now-icon">
            <Icon name="chat" size={18} />
          </span>
          <span className="now-text">
            <span className="now-label">Answering now</span>
            <b>{answeringName}</b>
            <span className="now-sub">
              {!answering
                ? 'Everything is off or busy'
                : answering === 'local'
                  ? 'Local AI · works offline, slower'
                  : answering === 'groq'
                    ? 'Fastest and best'
                    : 'Free backup'}
            </span>
          </span>
        </div>
      </div>

      <Section
        title="Listening"
        desc="Turns what is said into text. The top one that is on does the work; the ones below take over if it fails. Drag to reorder."
      >
        <div className="eng-list">
          {listenDrag.list.map((id, i) =>
            id === 'local' ? (
              <EngineRow
                key={id}
                rank={i + 1}
                grip={listenDrag.handle(id)}
                drag={listenDrag.rowProps(id)}
                name="Your graphics card"
                role={listenRoles.get(id)}
                desc="Local Whisper · free, no limit"
                pill={enginePill(localStt, s.localStt, listening === 'local', 'Loads when needed')}
                action={installButton(localStt, s.localStt, localStt.gpu ? '1.3 GB' : '200 MB', () => void window.api.installLocalStt())}
                toggle={<Switch on={s.localStt} onChange={(v) => update({ localStt: v })} label="Local Whisper" />}
              />
            ) : (
              <EngineRow
                key={id}
                rank={i + 1}
                grip={listenDrag.handle(id)}
                drag={listenDrag.rowProps(id)}
                name="Groq Whisper"
                role={listenRoles.get(id)}
                desc="Online · uses the Groq daily limit"
                pill={groqPill(s.groqStt, listening === 'groq')}
                toggle={<Switch on={s.groqStt} onChange={(v) => update({ groqStt: v })} label="Groq Whisper" />}
              />
            )
          )}
        </div>
        {!s.localStt && !s.groqStt && <p className="s-warn">Both are off, so nothing will hear the meeting. Turn one on.</p>}
      </Section>

      <Section
        title="Translation and answers"
        desc="The top one that is on writes everything; the ones below take over when it is busy, then hand back. Drag to reorder."
      >
        <div className="eng-list">
          {answerDrag.list.map((id, i) => {
            const rank = i + 1
            const grip = answerDrag.handle(id)
            const drag = answerDrag.rowProps(id)
            const role = answerRoles.get(id)
            if (id === 'groq')
              return (
                <EngineRow
                  key={id}
                  rank={rank}
                  grip={grip}
                  drag={drag}
                  role={role}
                  name="Groq"
                  desc={`Online · fastest and best · ${usable} account${usable === 1 ? '' : 's'}`}
                  pill={groqPill(s.backups.groq, answering === 'groq')}
                  toggle={<Switch on={s.backups.groq} onChange={(v) => setOn('groq', v)} label="Groq" />}
                />
              )
            if (id === 'local')
              return (
                <EngineRow
                  key={id}
                  rank={rank}
                  grip={grip}
                  drag={drag}
                  role={role}
                  name="Your graphics card"
                  desc={`Local AI${localLlm.model ? ` · ${localLlm.model}` : ''} · works offline, slower`}
                  pill={enginePill(localLlm, s.backups.local, answering === 'local', 'Loads in meetings')}
                  action={installButton(localLlm, s.backups.local, localLlm.gpu ? '3.4 GB' : '3 GB', () => void window.api.installLocalLlm())}
                  toggle={<Switch on={s.backups.local} onChange={(v) => setOn('local', v)} label="Local AI" />}
                />
              )
            return (
              <EngineRow
                key={id}
                rank={rank}
                grip={grip}
                drag={drag}
                role={role}
                name={NAMES[id]}
                desc={id === 'cloudflare' ? 'Online · free · gpt-oss-20b' : 'Online · free · Gemini Flash-Lite'}
                pill={backupPill(id)}
                toggle={
                  <Switch on={s.backups[id]} disabled={!configured(id)} onChange={(v) => setOn(id, v)} label={NAMES[id]} />
                }
              />
            )
          })}
        </div>
        {!s.answerOrder.some((id) => s.backups[id]) && (
          <p className="s-warn">Everything is off, so nothing will translate or answer. Turn one on.</p>
        )}
      </Section>
    </>
  )
}
