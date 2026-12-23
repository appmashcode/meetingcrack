import { useEffect, useState } from 'react'
import type { PublicAccount, PublicState, Settings } from '@shared/types'
import { CHAT_MODELS, HISTORY_DAYS, MIN_OPACITY, STT_MODELS } from '@shared/defaults'
import { listMicrophones } from '../audio/capture'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { EngineSections } from './EnginesCard'
import { Group, Section, SettingRow, Switch } from './settingsUi'
import { estimate, formatDuration, modelRoles, useNow } from '../lib/limits'

/** How much of one daily limit is left, as a slim bar. */
function DailyMeter({ role, account, model, now }: { role: string; account: PublicAccount; model: string; now: number }) {
  const u = account.usage.find((x) => x.model === model)
  if (!u?.requests) {
    return (
      <div className="acc-meter unknown">
        <span className="acc-meter-label">{role}</span>
        <span className="acc-meter-value">not checked yet</span>
        <span className="acc-meter-track" />
      </div>
    )
  }
  const est = estimate(u.requests, u.at, now)
  const pct = est.limit ? est.remaining / est.limit : 0
  const level = pct <= 0.1 ? 'low' : pct <= 0.3 ? 'mid' : 'ok'
  return (
    <div className={`acc-meter ${level}`} title={est.fullIn > 0 ? `Full again in ${formatDuration(est.fullIn)}` : 'Full'}>
      <span className="acc-meter-label">{role}</span>
      <span className="acc-meter-value">
        <b>{est.remaining.toLocaleString()}</b> / {est.limit.toLocaleString()} left today
      </span>
      <span className="acc-meter-track">
        <span style={{ width: `${Math.round(pct * 100)}%` }} />
      </span>
    </div>
  )
}

/** Groq accounts with what is left of each daily limit; the app switches between them by itself. */
function AccountsSection({ state, onState }: { state: PublicState; onState: (s: PublicState) => void }) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const models = modelRoles(state.settings)

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const res = await window.api.refreshUsage()
    onState(res.state)
    setError(res.error)
    setBusy(false)
  }

  const status = (a: PublicAccount): { kind: string; text: string } =>
    a.invalid
      ? { kind: 'error', text: 'Key not working' }
      : a.limitedUntil && a.limitedUntil > now
        ? { kind: 'busy', text: `Limit reached · ${formatDuration(a.limitedUntil - now)}` }
        : a.active
          ? { kind: 'inuse', text: 'In use' }
          : { kind: 'ready', text: 'Standby' }

  return (
    <Section
      title="Groq accounts"
      desc="When one account reaches its daily limit, the next one takes over by itself."
      action={
        state.accounts.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()} disabled={busy}>
            {busy ? <Spinner small /> : <Icon name="refresh" size={14} />} Check limits
          </button>
        )
      }
    >
      <Group>
        {state.accounts.length === 0 && (
          <SettingRow icon="key" title="No Groq accounts" desc="Groq keys are read from the app's key file when it starts." />
        )}
        {state.accounts.map((a) => {
          const st = status(a)
          return (
            <div key={a.id} className={`acc-row${a.active ? ' active' : ''}`}>
              <div className="acc-head">
                <span className="acc-avatar">{a.label.slice(0, 1).toUpperCase()}</span>
                <span className="acc-name">
                  <b>{a.label}</b>
                  <code>{a.hint}</code>
                </span>
                <span className={`pill ${st.kind}`}>
                  <span className="pill-dot" />
                  {st.text}
                </span>
                {!a.active && !a.invalid && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={async () => onState(await window.api.activateAccount(a.id))}
                  >
                    Use now
                  </button>
                )}
              </div>
              {!a.invalid && (
                <div className="acc-meters">
                  {models.map(({ model, role }) => (
                    <DailyMeter key={model} role={role} account={a} model={model} now={now} />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </Group>
      {error && <p className="s-warn">{error}</p>}
    </Section>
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
    <div className="page settings-page">
      <header className="page-head">
        <h2>Settings</h2>
        <p className="muted">Choose who listens and answers, and how the app behaves.</p>
      </header>

      <div className="settings-grid">
        <div className="settings-col">
          <EngineSections state={state} update={update} />
          <AccountsSection state={state} onState={onState} />
        </div>

        <div className="settings-col">
          <Section title="Audio" desc="Meeting sound (Zoom, Teams, Meet) is taken from your speakers. Headphones work best.">
            <Group>
              <SettingRow icon="mic" title="Listen to my microphone" desc="What you say is added to the transcript too.">
                <Switch on={s.captureMic} onChange={(v) => update({ captureMic: v })} label="Listen to my microphone" />
              </SettingRow>
              {s.captureMic && (
                <SettingRow icon="sliders" title="Microphone">
                  <select
                    className="s-select"
                    value={s.micDeviceId}
                    onChange={(e) => update({ micDeviceId: e.target.value })}
                  >
                    <option value="default">System default</option>
                    {mics
                      .filter((m) => m.deviceId && m.deviceId !== 'default' && m.deviceId !== 'communications')
                      .map((m, i) => (
                        <option key={m.deviceId} value={m.deviceId}>
                          {m.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                  </select>
                </SettingRow>
              )}
            </Group>
          </Section>

          <Section title="Meeting window" desc="The small window you read from during a meeting.">
            <Group>
              <SettingRow
                icon="pin"
                title="Pin the window"
                desc="It opens as a bar along the top of the screen. Move or resize it during a meeting, then pin it: it stays exactly there and cannot be moved by accident. Also in the meeting window (pin button)."
              >
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.api.resetOverlayPlace()}>
                  Back to the top
                </button>
                <Switch on={s.overlayPinned} onChange={(v) => update({ overlayPinned: v })} label="Pin the window" />
              </SettingRow>
              <SettingRow icon="gauge" title="See-through" desc="Lower it to work on what is behind the window. Also in the meeting window (eye button).">
                <span className="s-range">
                  <input
                    type="range"
                    min={MIN_OPACITY}
                    max={1}
                    step={0.05}
                    value={s.overlayOpacity}
                    onChange={(e) => update({ overlayOpacity: Number(e.target.value) })}
                    aria-label="See-through"
                  />
                  <span>{Math.round(s.overlayOpacity * 100)}%</span>
                </span>
              </SettingRow>
              <SettingRow
                icon="eye"
                title="Hide from screen share"
                desc="Others never see this window, even when you share your screen."
              >
                <Switch
                  on={s.hideFromScreenShare}
                  onChange={(v) => update({ hideFromScreenShare: v })}
                  label="Hide from screen share"
                />
              </SettingRow>
            </Group>
          </Section>

          <Section title="AI models">
            <Group>
              <SettingRow
                icon="file"
                title="AI models on this computer"
                desc={`Saved in ${s.modelsDir || 'the default folder (your user profile)'}. Set up again to check this computer, download the models to another drive or finish a download.`}
              >
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.api.openModelsFolder()}>
                  Open folder
                </button>
                <button type="button" className="btn btn-sm" onClick={() => update({ setupDone: false })}>
                  Set up again
                </button>
              </SettingRow>
            </Group>
          </Section>

          <Section title="After the meeting">
            <Group>
              <SettingRow
                icon="doc"
                title="Save meeting notes"
                desc="When you press Stop, a PDF with a summary, the questions and everything that was said is saved in Downloads › Meetings."
              >
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.api.openNotes()}>
                  Open folder
                </button>
                <Switch on={s.saveNotes} onChange={(v) => update({ saveNotes: v })} label="Save meeting notes" />
              </SettingRow>
              <SettingRow
                icon="clock"
                title="Keep meetings in History"
                desc="Every meeting is kept on this computer (never uploaded), so you can open it and search all of them later."
              >
                <Switch on={s.saveHistory} onChange={(v) => update({ saveHistory: v })} label="Keep meetings in History" />
              </SettingRow>
              <SettingRow icon="trash" title="Delete old meetings" desc="Meetings older than this are deleted when the app starts.">
                <select
                  className="s-select"
                  value={s.historyDays}
                  onChange={(e) => update({ historyDays: Number(e.target.value) })}
                >
                  {HISTORY_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d ? `After ${d} days` : 'Never'}
                    </option>
                  ))}
                </select>
                <ClearHistory />
              </SettingRow>
            </Group>
          </Section>

          <Section title="Windows">
            <Group>
              <SettingRow icon="refresh" title="Start with Windows" desc="Opens quietly by the clock when you sign in.">
                <Switch on={s.startWithWindows} onChange={(v) => update({ startWithWindows: v })} label="Start with Windows" />
              </SettingRow>
              <SettingRow
                icon="minus"
                title="Keep running when closed"
                desc="The close button hides the app by the clock. Right-click its icon there to quit."
              >
                <Switch on={s.closeToTray} onChange={(v) => update({ closeToTray: v })} label="Keep running when closed" />
              </SettingRow>
            </Group>
          </Section>

          <Section title="Advanced">
            <details className="s-details">
              <summary>
                <span className="s-row-icon">
                  <Icon name="sparkle" size={18} />
                </span>
                <span className="s-row-text">
                  <span className="s-row-title">Groq models</span>
                  <span className="s-row-desc">The defaults are best. Change only if a model keeps hitting its limit.</span>
                </span>
                <Icon name="down" size={16} />
              </summary>
              <SettingRow title="Speech-to-text" desc="When Groq Whisper listens">
                <select className="s-select" value={s.sttModel} onChange={(e) => update({ sttModel: e.target.value })}>
                  {STT_MODELS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow title="Fast model" desc="Translation and question detection">
                <select className="s-select" value={s.fastModel} onChange={(e) => update({ fastModel: e.target.value })}>
                  {CHAT_MODELS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow title="Smart model" desc="Answers, explanations and summary">
                <select className="s-select" value={s.smartModel} onChange={(e) => update({ smartModel: e.target.value })}>
                  {CHAT_MODELS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </SettingRow>
            </details>
          </Section>
        </div>
      </div>
    </div>
  )
}

/** Deletes every saved meeting, after a second click to be sure. */
function ClearHistory() {
  const [sure, setSure] = useState(false)
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`btn btn-sm ${sure ? 'btn-danger' : 'btn-ghost'}`}
      disabled={done}
      onClick={() => {
        if (!sure) {
          setSure(true)
          setTimeout(() => setSure(false), 4000)
          return
        }
        void window.api.clearMeetings().then(() => {
          setSure(false)
          setDone(true)
          setTimeout(() => setDone(false), 2500)
        })
      }}
    >
      {done ? 'Deleted' : sure ? 'Delete all for good?' : 'Delete all'}
    </button>
  )
}
