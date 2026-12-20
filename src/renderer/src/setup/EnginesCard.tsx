import { useState, type ReactNode } from 'react'
import type { BackupProviderId, LocalEngineStatus, ProviderId, PublicState, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Card, Spinner } from '../components/ui'
import { formatDuration, useNow } from '../lib/limits'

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
  local: 'Local AI (your graphics card)'
}

const KEY_LINKS: Record<BackupProviderId, string> = {
  cloudflare: 'https://dash.cloudflare.com/profile/api-tokens',
  gemini: 'https://aistudio.google.com/apikey'
}

function StatusPill({ pill }: { pill: Pill }) {
  return (
    <span className={`pill ${pill.kind}`} title={pill.title}>
      {pill.kind === 'loading' ? <Spinner small /> : <span className="pill-dot" />}
      {pill.text}
    </span>
  )
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={on ? 'On: click to turn off' : 'Off: click to turn on'}
      className={`switch ${on ? 'on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  )
}

function Row({
  num,
  name,
  role,
  sub,
  pill,
  toggle,
  actions,
  children
}: {
  num: number
  name: string
  role: string
  sub: string
  pill: Pill
  toggle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className={`chain-row ${pill.kind}`}>
      <div className="chain-line">
        <span className="chain-num">{num}</span>
        <div className="chain-main">
          <div className="chain-name">
            <b>{name}</b>
            <span className={`chain-role ${role === 'Main' ? 'main' : ''}`}>{role}</span>
          </div>
          <span className="chain-sub">{sub}</span>
        </div>
        <StatusPill pill={pill} />
        {actions}
        <span className="chain-toggle">{toggle}</span>
      </div>
      {pill.kind === 'error' && pill.title && <p className="msg err chain-msg">{pill.title}</p>}
      {children}
    </div>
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
    case 'starting':
      return { kind: 'loading', text: 'Loading…' }
    case 'stopped':
      return { kind: 'ready', text: stoppedText }
    case 'error':
      return { kind: 'error', text: 'Problem', title: st.message }
    default:
      return inUse ? { kind: 'inuse', text: 'In use now' } : { kind: 'ready', text: 'Standby' }
  }
}

/** Inline editor for a backup provider's key. */
function KeyEditor({
  id,
  configured,
  onState,
  onDone
}: {
  id: BackupProviderId
  configured: boolean
  onState: (s: PublicState) => void
  onDone: () => void
}) {
  const [key, setKey] = useState('')
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const needsAccount = id === 'cloudflare'

  const save = async (): Promise<void> => {
    setBusy(true)
    onState(await window.api.setProvider(id, key.trim(), account.trim()))
    const res = await window.api.testProvider(id)
    setBusy(false)
    if (res.ok) onDone()
    else setMsg({ text: res.error, ok: false })
  }

  return (
    <div className="chain-edit">
      <div className="key-input">
        {needsAccount && (
          <input
            className="account-label"
            value={account}
            placeholder="Account ID"
            onChange={(e) => setAccount(e.target.value)}
            spellCheck={false}
          />
        )}
        <input
          type="password"
          value={key}
          placeholder={needsAccount ? 'API token' : 'API key'}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !key.trim() || (needsAccount && !account.trim())}
          onClick={() => void save()}
        >
          {busy ? <Spinner small /> : 'Save & Test'}
        </button>
      </div>
      <div className="chain-edit-foot">
        <button type="button" className="link" onClick={() => window.api.openExternal(KEY_LINKS[id])}>
          Get a free key <Icon name="external" size={13} />
        </button>
        {configured && (
          <button
            type="button"
            className="link danger"
            onClick={async () => {
              onState(await window.api.setProvider(id, ''))
              onDone()
            }}
          >
            Remove key
          </button>
        )}
      </div>
      {msg && <p className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}
    </div>
  )
}

/**
 * One card that shows, in order, who listens and who answers: what is main, what is a backup,
 * what is switched on and what is working right now.
 */
export function EnginesCard({
  state,
  onState,
  update
}: {
  state: PublicState
  onState: (s: PublicState) => void
  update: (patch: Partial<Settings>) => void
}) {
  const now = useNow(15_000)
  const [editing, setEditing] = useState<BackupProviderId | null>(null)
  const [testing, setTesting] = useState<ProviderId | null>(null)
  const [testMsg, setTestMsg] = useState<{ id: ProviderId; text: string; ok: boolean } | null>(null)
  const s = state.settings
  const { ai, localStt, localLlm } = state
  const usable = state.accounts.filter((a) => !a.invalid).length

  // Who answers next: the last one used, unless Groq is busy and nothing has answered since.
  const backupReady = (id: ProviderId): boolean =>
    id === 'local'
      ? s.backups.local && localLlm.state !== 'missing' && localLlm.state !== 'error'
      : id !== 'groq' && s.backups[id] && !!state.providers.find((x) => x.id === id)?.configured && !ai.busyUntil[id]
  const answering: ProviderId | null =
    ai.answers === 'groq' && state.groqBusyUntil
      ? ((['cloudflare', 'gemini', 'local'] as ProviderId[]).find(backupReady) ?? null)
      : ai.answers

  const busyPill = (until: number): Pill => ({ kind: 'busy', text: `Busy · back in ${formatDuration(until - now)}` })

  // ---- listening ----
  const localSttWorks = s.localStt && localStt.state === 'ready'
  const listenLocalPill = enginePill(localStt, s.localStt, ai.listening === 'local', 'Starting soon')
  const listenGroqPill: Pill = !state.hasApiKey
    ? { kind: 'missing', text: 'No Groq account' }
    : state.groqBusyUntil
      ? busyPill(state.groqBusyUntil)
      : !localSttWorks || ai.listening === 'groq'
        ? { kind: 'inuse', text: 'In use now' }
        : { kind: 'ready', text: 'Standby' }

  // ---- answers ----
  const groqPill: Pill = !state.hasApiKey
    ? { kind: 'missing', text: 'No account' }
    : state.groqBusyUntil
      ? busyPill(state.groqBusyUntil)
      : answering === 'groq'
        ? { kind: 'inuse', text: 'In use now' }
        : { kind: 'ready', text: 'Ready' }

  const backupPill = (id: BackupProviderId): Pill => {
    const p = state.providers.find((x) => x.id === id)
    if (!p?.configured) return { kind: 'missing', text: 'No key' }
    if (!s.backups[id]) return { kind: 'off', text: 'Off' }
    const until = ai.busyUntil[id]
    if (until) return busyPill(until)
    return answering === id ? { kind: 'inuse', text: 'In use now' } : { kind: 'ready', text: 'Standby' }
  }
  const localPill = enginePill(localLlm, s.backups.local, answering === 'local', 'Loads during a meeting')

  const setBackup = (id: keyof Settings['backups'], on: boolean): void =>
    update({ backups: { ...s.backups, [id]: on } })

  const test = async (id: ProviderId): Promise<void> => {
    setTesting(id)
    setTestMsg(null)
    const res = await window.api.testProvider(id as BackupProviderId | 'local')
    setTesting(null)
    setTestMsg({ id, ...(res.ok ? { text: 'Works ✓', ok: true } : { text: res.error, ok: false }) })
  }

  const listeningNow = localSttWorks && ai.listening === 'local' ? 'your graphics card' : 'Groq'
  const answersNow = !answering
    ? 'nobody: everything is busy or off'
    : answering === 'local'
      ? 'your graphics card (local AI)'
      : NAMES[answering]

  const backupRow = (id: BackupProviderId, num: number, role: string, sub: string) => {
    const p = state.providers.find((x) => x.id === id)
    return (
      <Row
        num={num}
        name={NAMES[id]}
        role={role}
        sub={sub}
        pill={backupPill(id)}
        toggle={p?.configured ? <Switch on={s.backups[id]} onChange={(v) => setBackup(id, v)} label={NAMES[id]} /> : undefined}
        actions={
          <>
            {p?.configured && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={!!testing} onClick={() => void test(id)}>
                {testing === id ? <Spinner small /> : 'Test'}
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${p?.configured ? 'btn-ghost' : 'btn-primary'}`}
              onClick={() => setEditing(editing === id ? null : id)}
            >
              {p?.configured ? 'Key' : 'Add key'}
            </button>
          </>
        }
      >
        {editing === id && (
          <KeyEditor id={id} configured={!!p?.configured} onState={onState} onDone={() => setEditing(null)} />
        )}
        {testMsg?.id === id && <p className={`msg chain-msg ${testMsg.ok ? 'ok' : 'err'}`}>{testMsg.text}</p>}
      </Row>
    )
  }

  return (
    <Card
      title="Who listens and who answers"
      icon={<Icon name="sliders" />}
      subtitle="The app always uses the first one in each list that is on and working. A backup only takes over when everything above it is busy, then hands back by itself."
    >
      <div className="chain-now">
        <span>
          <Icon name="mic" size={14} /> Listening now: <b>{listeningNow}</b>
        </span>
        <span>
          <Icon name="chat" size={14} /> Answering now: <b>{answersNow}</b>
        </span>
      </div>

      <div className="chain">
        <p className="chain-title">
          <Icon name="mic" size={15} /> Listening <span className="muted">· turns what is said into text</span>
        </p>
        <Row
          num={1}
          name="Your graphics card"
          role="Main"
          sub={`Local Whisper · free, no limit${localStt.model ? ` · ${localStt.model}` : ''}`}
          pill={listenLocalPill}
          toggle={<Switch on={s.localStt} onChange={(v) => update({ localStt: v })} label="Local Whisper" />}
          actions={
            s.localStt &&
            (localStt.state === 'missing' || localStt.state === 'error') && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void window.api.installLocalStt()}>
                {localStt.state === 'error' ? 'Try again' : `Install (${localStt.gpu ? '1.3 GB' : '200 MB'})`}
              </button>
            )
          }
        />
        <Row num={2} name="Groq Whisper" role="Backup" sub="Uses your Groq daily limit" pill={listenGroqPill} />
      </div>

      <div className="chain">
        <p className="chain-title">
          <Icon name="chat" size={15} /> Translation and answers
        </p>
        <Row
          num={1}
          name="Groq"
          role="Main"
          sub={`Fastest and best · ${usable} account${usable === 1 ? '' : 's'}, switches between them by itself`}
          pill={groqPill}
        />
        {backupRow('cloudflare', 2, 'Backup 1', 'Free · fast (gpt-oss-20b)')}
        {backupRow('gemini', 3, 'Backup 2', 'Free · Gemini Flash-Lite')}
        <Row
          num={4}
          name="Your graphics card"
          role="Last backup"
          sub={`Local AI${localLlm.model ? ` · ${localLlm.model}` : ''} · works without internet, slower and simpler`}
          pill={localPill}
          toggle={<Switch on={s.backups.local} onChange={(v) => setBackup('local', v)} label="Local AI" />}
          actions={
            <>
              {localLlm.state === 'ready' && (
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!testing} onClick={() => void test('local')}>
                  {testing === 'local' ? <Spinner small /> : 'Test'}
                </button>
              )}
              {s.backups.local && (localLlm.state === 'missing' || localLlm.state === 'error') && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void window.api.installLocalLlm()}>
                  {localLlm.state === 'error' ? 'Try again' : `Install (${localLlm.gpu ? '3.4 GB' : '3 GB'})`}
                </button>
              )}
            </>
          }
        >
          {testMsg?.id === 'local' && (
            <p className={`msg chain-msg ${testMsg.ok ? 'ok' : 'err'}`}>{testMsg.text}</p>
          )}
        </Row>
      </div>

      <div className="chain-legend">
        <StatusPill pill={{ kind: 'inuse', text: 'In use now' }} />
        <StatusPill pill={{ kind: 'ready', text: 'Standby: takes over if needed' }} />
        <StatusPill pill={{ kind: 'busy', text: 'Busy: limit reached' }} />
        <StatusPill pill={{ kind: 'off', text: 'Off' }} />
      </div>
    </Card>
  )
}
