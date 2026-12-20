import { useEffect, useState } from 'react'
import type { BackupProviderId, PublicState, Settings } from '@shared/types'
import { CHAT_MODELS, STT_MODELS } from '@shared/defaults'
import { listMicrophones } from '../audio/capture'
import { Icon } from '../components/Icon'
import { Card, Field, Segmented, Spinner, Toggle } from '../components/ui'
import { estimate, formatAgo, formatDuration, modelRoles, useNow, type Estimate } from '../lib/limits'

const GROQ_KEYS_URL = 'https://console.groq.com/keys'

function limitText(until: number): string {
  const mins = Math.max(1, Math.round((until - Date.now()) / 60000))
  return mins >= 60 ? `limit reached, back in ~${Math.round(mins / 60)} h` : `limit reached, back in ~${mins} min`
}

function ApiKeyCard({ state, onState }: { state: PublicState; onState: (s: PublicState) => void }) {
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const save = async (): Promise<void> => {
    const value = key.trim()
    if (!value) return
    setBusy('add')
    setMsg(null)
    const test = await window.api.testApiKey(value)
    if (!test.ok) {
      setBusy(null)
      setMsg({ text: test.error, ok: false })
      return
    }
    onState(await window.api.addAccount(label, value))
    setKey('')
    setLabel('')
    setBusy(null)
    setMsg({ text: 'Account added and the key works ✓', ok: true })
  }

  const test = async (id: string): Promise<void> => {
    setBusy(id)
    // Testing uses the active key, so switch to this account first.
    onState(await window.api.activateAccount(id))
    const res = await window.api.testApiKey()
    setBusy(null)
    setMsg(res.ok ? { text: 'Key works ✓', ok: true } : { text: res.error, ok: false })
  }

  return (
    <Card
      title="Groq Accounts (free)"
      icon={<Icon name="key" />}
      subtitle="Add several accounts. When one hits its limit, the app switches to the next automatically. Keys are stored encrypted."
    >
      {state.accounts.length > 0 ? (
        <div className="accounts">
          {state.accounts.map((a) => (
            <div
              key={a.id}
              className={`account-row${a.active ? ' active' : ''}${a.limitedUntil || a.invalid ? ' limited' : ''}`}
            >
              <span className="account-dot" />
              <b>{a.label}</b>
              <code>{a.hint}</code>
              <span className="account-status">
                {a.invalid ? 'Invalid key' : a.limitedUntil ? limitText(a.limitedUntil) : a.active ? 'Active' : 'Ready'}
              </span>
              <span className="spacer" />
              {!a.active && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!!busy}
                  onClick={async () => onState(await window.api.activateAccount(a.id))}
                >
                  Use
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void test(a.id)} disabled={!!busy}>
                {busy === a.id ? <Spinner small /> : 'Test'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!!busy}
                onClick={async () => onState(await window.api.removeAccount(a.id))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      ) : (
        <ol className="steps">
          <li>
            <button type="button" className="link" onClick={() => window.api.openExternal(GROQ_KEYS_URL)}>
              console.groq.com/keys <Icon name="external" size={13} />
            </button>{' '}
            and sign in with Google (free, no card needed).
          </li>
          <li>
            Click <b>Create API Key</b> and give it any name.
          </li>
          <li>
            Copy the key (<code>gsk_…</code>) and paste it below.
          </li>
        </ol>
      )}

      <div className="key-input">
        <input
          className="account-label"
          value={label}
          placeholder="Name (e.g. Abdullah)"
          onChange={(e) => setLabel(e.target.value)}
          spellCheck={false}
        />
        <input
          type="password"
          value={key}
          placeholder="gsk_..."
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="btn btn-primary" onClick={save} disabled={!!busy || !key.trim()}>
          {busy === 'add' ? <Spinner small /> : 'Add & Test'}
        </button>
      </div>
      {msg && <p className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}
    </Card>
  )
}

function Meter({ est, unit, per }: { est: Estimate; unit: string; per: string }) {
  const pct = est.limit ? est.remaining / est.limit : 0
  const level = pct <= 0.1 ? 'low' : pct <= 0.3 ? 'mid' : 'ok'
  return (
    <div className={`meter-row ${level}`}>
      <div className="meter-text">
        <span>
          <b>{est.remaining.toLocaleString()}</b> / {est.limit.toLocaleString()} {unit} left {per}
        </span>
        <span className="muted">{est.fullIn > 0 ? `full in ${formatDuration(est.fullIn)}` : 'full'}</span>
      </div>
      <div className="meter-track">
        <span style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
    </div>
  )
}

/** Remaining Groq limits for every account and every model the app uses. */
function LimitsCard({ state, onState }: { state: PublicState; onState: (s: PublicState) => void }) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const roles = modelRoles(state.settings)
  const accounts = state.accounts.filter((a) => !a.invalid)

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const res = await window.api.refreshUsage()
    onState(res.state)
    setError(res.error)
    setBusy(false)
  }

  return (
    <Card
      title="Groq limits"
      icon={<Icon name="gauge" />}
      subtitle="Updated after every request. Groq refills limits gradually, so the numbers climb back over time."
    >
      {accounts.length === 0 && <p className="muted">Add a Groq account to see its limits.</p>}
      {accounts.map((a) => (
        <div key={a.id} className="limits-account">
          <div className="limits-head">
            <b>{a.label}</b>
            {a.active && <span className="badge">Active</span>}
          </div>
          {roles.map(({ model, role }) => {
            const u = a.usage.find((x) => x.model === model)
            return (
              <div key={model} className="limits-model">
                <div className="limits-model-head">
                  <span className="limits-role">{role}</span>
                  <code>{model}</code>
                  <span className="spacer" />
                  <span className="muted small">{u ? formatAgo(u.at, now) : 'not checked yet'}</span>
                </div>
                {u?.requests && <Meter est={estimate(u.requests, u.at, now)} unit="requests" per="today" />}
                {u?.tokens && <Meter est={estimate(u.tokens, u.at, now)} unit="tokens" per="this minute" />}
              </div>
            )
          })}
        </div>
      ))}
      <div className="limits-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()} disabled={busy || !accounts.length}>
          {busy ? <Spinner small /> : <Icon name="refresh" size={14} />} Check now
        </button>
        <span className="hint">Uses 1 request of each model's limit per account.</span>
      </div>
      {error && <p className="msg err">{error}</p>}
    </Card>
  )
}

/** Speech-to-text on this computer: free and without limits. */
function LocalSttCard({ state, update }: { state: PublicState; update: (patch: Partial<Settings>) => void }) {
  const st = state.localStt
  const on = state.settings.localStt
  const busy = st.state === 'installing' || st.state === 'starting'
  const statusText =
    st.state === 'ready'
      ? `Running on ${st.gpu ? 'your graphics card (GPU)' : 'the processor (CPU)'} · ${st.model}`
      : st.state === 'missing'
        ? 'Not installed yet. Until then Groq does the listening.'
        : st.message
  return (
    <Card
      title="Speech recognition"
      icon={<Icon name="mic" />}
      subtitle="Local Whisper hears the meeting on this computer: free, private and with no daily limit. Groq takes over if it ever stops."
    >
      <Toggle
        label="Use local Whisper"
        hint="Recommended. Saves your Groq limit for answers."
        checked={on}
        onChange={(v) => update({ localStt: v })}
      />
      <div className={`stt-status ${st.state}`}>
        <span className="account-dot" />
        <span>{statusText}</span>
        <span className="spacer" />
        {(st.state === 'missing' || st.state === 'error') && on && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void window.api.installLocalStt()}>
            {st.state === 'error' ? 'Try again' : st.gpu ? 'Install (1.3 GB)' : 'Install (200 MB)'}
          </button>
        )}
        {busy && <Spinner small />}
      </div>
      {st.state === 'installing' && st.progress !== undefined && (
        <div className="meter-track">
          <span style={{ width: `${Math.round(st.progress * 100)}%` }} />
        </div>
      )}
    </Card>
  )
}

const BACKUPS: { id: BackupProviderId; name: string; url: string; keyHint: string; needsAccount: boolean }[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    url: 'https://dash.cloudflare.com/profile/api-tokens',
    keyHint: 'API token',
    needsAccount: true
  },
  { id: 'gemini', name: 'Google Gemini', url: 'https://aistudio.google.com/apikey', keyHint: 'API key', needsAccount: false }
]

/** Free providers that answer when every Groq account is at its limit. */
function BackupCard({ state, onState }: { state: PublicState; onState: (s: PublicState) => void }) {
  const [editing, setEditing] = useState<BackupProviderId | null>(null)
  const [key, setKey] = useState('')
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState<BackupProviderId | null>(null)
  const [msg, setMsg] = useState<{ id: BackupProviderId; text: string; ok: boolean } | null>(null)

  const test = async (id: BackupProviderId): Promise<void> => {
    setBusy(id)
    setMsg(null)
    const res = await window.api.testProvider(id)
    setBusy(null)
    setMsg({ id, ...(res.ok ? { text: 'Works ✓', ok: true } : { text: res.error, ok: false }) })
  }

  const save = async (id: BackupProviderId): Promise<void> => {
    onState(await window.api.setProvider(id, key.trim(), account.trim()))
    setEditing(null)
    setKey('')
    setAccount('')
    await test(id)
  }

  return (
    <Card
      title="Backup AI (free)"
      icon={<Icon name="sparkle" />}
      subtitle="When every Groq account is at its limit, answers come from these instead, in this order. Keys are stored encrypted."
    >
      <div className="accounts">
        {BACKUPS.map((b) => {
          const p = state.providers.find((x) => x.id === b.id)
          return (
            <div key={b.id}>
              <div className={`account-row${p?.configured ? ' ready' : ''}`}>
                <span className="account-dot" />
                <b>{b.name}</b>
                {p?.configured && <code>{p.hint}</code>}
                <span className="account-status">{p?.configured ? 'Ready' : 'Not set up'}</span>
                <span className="spacer" />
                {p?.configured && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => void test(b.id)}>
                    {busy === b.id ? <Spinner small /> : 'Test'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditing(editing === b.id ? null : b.id)}
                >
                  {p?.configured ? 'Change' : 'Add'}
                </button>
                {p?.configured && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={async () => onState(await window.api.setProvider(b.id, ''))}
                  >
                    Remove
                  </button>
                )}
              </div>
              {editing === b.id && (
                <div className="key-input">
                  {b.needsAccount && (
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
                    placeholder={b.keyHint}
                    onChange={(e) => setKey(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!key.trim() || (b.needsAccount && !account.trim())}
                    onClick={() => void save(b.id)}
                  >
                    Save & Test
                  </button>
                  <button type="button" className="link" onClick={() => window.api.openExternal(b.url)}>
                    Get one <Icon name="external" size={13} />
                  </button>
                </div>
              )}
              {msg?.id === b.id && <p className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function SettingsPage({
  state,
  onState,
  update
}: {
  state: PublicState
  onState: (s: PublicState) => void
  update: (patch: Partial<Settings>) => void
}) {
  const s = state.settings
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])

  useEffect(() => {
    const load = (): void => {
      listMicrophones()
        .then(setMics)
        .catch(() => setMics([]))
    }
    load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => navigator.mediaDevices.removeEventListener('devicechange', load)
  }, [])

  return (
    <div className="page">
      <header className="page-head">
        <h2>Settings</h2>
        <p className="muted">API keys, audio, overlay and AI models.</p>
      </header>

      <ApiKeyCard state={state} onState={onState} />
      <LocalSttCard state={state} update={update} />
      <BackupCard state={state} onState={onState} />
      <LimitsCard state={state} onState={onState} />

      <Card title="Audio" icon={<Icon name="mic" />}>
        <p className="hint block">
          Meeting audio (Zoom, Teams, Meet) is picked up from your computer's speaker output. For best results use{' '}
          <b>headphones</b>.
        </p>
        <Toggle
          label="Also listen to my mic"
          hint="What you say is added to the transcript too, so the AI follows the whole conversation."
          checked={s.captureMic}
          onChange={(v) => update({ captureMic: v })}
        />
        {s.captureMic && (
          <Field label="Microphone">
            <select value={s.micDeviceId} onChange={(e) => update({ micDeviceId: e.target.value })}>
              <option value="default">System default</option>
              {mics
                .filter((m) => m.deviceId && m.deviceId !== 'default' && m.deviceId !== 'communications')
                .map((m, i) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label || `Microphone ${i + 1}`}
                  </option>
                ))}
            </select>
          </Field>
        )}
      </Card>

      <Card title="Private Overlay" icon={<Icon name="eye" />}>
        <div className="fields">
          <Field label="Overlay position" hint="Placing it under the camera makes it look like you are looking straight ahead while reading.">
            <Segmented
              value={s.overlayPosition}
              options={[
                { value: 'right', label: 'Right side panel' },
                { value: 'top-center', label: 'Top center (under the camera)' }
              ]}
              onChange={(v) => update({ overlayPosition: v })}
            />
          </Field>
          <Field label={`Transparency: ${Math.round(s.overlayOpacity * 100)}%`}>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.05}
              value={s.overlayOpacity}
              onChange={(e) => update({ overlayOpacity: Number(e.target.value) })}
            />
          </Field>
          <Toggle
            label="Hide from screen share"
            hint="When you share your screen, others cannot see this window (only you can)."
            checked={s.hideFromScreenShare}
            onChange={(v) => update({ hideFromScreenShare: v })}
          />
        </div>
      </Card>

      <Card title="AI Models (Groq)" icon={<Icon name="sparkle" />} subtitle="The defaults are fine. If you hit the limit, pick a smaller model.">
        <div className="grid-3">
          <Field label="Speech-to-Text" hint="Used when local Whisper is off or busy">
            <select value={s.sttModel} onChange={(e) => update({ sttModel: e.target.value })}>
              {STT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Fast model" hint="Translation and question detection">
            <select value={s.fastModel} onChange={(e) => update({ fastModel: e.target.value })}>
              {CHAT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Smart model" hint="Answers, explanations, summary">
            <select value={s.smartModel} onChange={(e) => update({ smartModel: e.target.value })}>
              {CHAT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
        </div>
      </Card>
    </div>
  )
}
