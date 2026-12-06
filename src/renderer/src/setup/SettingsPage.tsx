import { useEffect, useState } from 'react'
import type { PublicState, Settings } from '@shared/types'
import { CHAT_MODELS, STT_MODELS } from '@shared/defaults'
import { listMicrophones } from '../audio/capture'
import { Icon } from '../components/Icon'
import { Card, Field, Segmented, Spinner, Toggle } from '../components/ui'

const GROQ_KEYS_URL = 'https://console.groq.com/keys'

function ApiKeyCard({ state, onState }: { state: PublicState; onState: (s: PublicState) => void }) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const save = async (): Promise<void> => {
    const value = key.trim()
    if (!value) return
    setBusy(true)
    setMsg(null)
    const test = await window.api.testApiKey(value)
    if (!test.ok) {
      setBusy(false)
      setMsg({ text: test.error, ok: false })
      return
    }
    onState(await window.api.setApiKey(value))
    setKey('')
    setBusy(false)
    setMsg({ text: 'Key save ho gayi aur kaam kar rahi hai ✓', ok: true })
  }

  const test = async (): Promise<void> => {
    setBusy(true)
    const res = await window.api.testApiKey()
    setBusy(false)
    setMsg(res.ok ? { text: 'Key kaam kar rahi hai ✓', ok: true } : { text: res.error, ok: false })
  }

  const remove = async (): Promise<void> => {
    onState(await window.api.setApiKey(''))
    setMsg({ text: 'Key hata di gayi.', ok: true })
  }

  return (
    <Card title="Groq API Key (free)" icon={<Icon name="key" />} subtitle="Key aap ke computer par encrypted save hoti hai. Kisi ko share na karein.">
      {state.hasApiKey ? (
        <div className="key-status ok">
          <Icon name="check" size={16} />
          <span>
            Key saved: <code>{state.apiKeyHint}</code>
            {state.keyFromEnv && <span className="muted"> (GROQ_API_KEY environment variable se)</span>}
          </span>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={test} disabled={busy}>
            {busy ? <Spinner small /> : 'Test'}
          </button>
          {!state.keyFromEnv && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={remove} disabled={busy}>
              Remove
            </button>
          )}
        </div>
      ) : (
        <ol className="steps">
          <li>
            <button type="button" className="link" onClick={() => window.api.openExternal(GROQ_KEYS_URL)}>
              console.groq.com/keys <Icon name="external" size={13} />
            </button>{' '}
            kholein aur Google se login karein (free, card nahi chahiye).
          </li>
          <li>
            <b>Create API Key</b> dabayein, koi bhi naam dein.
          </li>
          <li>
            Key (<code>gsk_…</code>) copy karke neeche paste karein.
          </li>
        </ol>
      )}

      <div className="key-input">
        <input
          type="password"
          value={key}
          placeholder={state.hasApiKey ? 'Nayi key se badalna ho to yahan paste karein' : 'gsk_...'}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !key.trim()}>
          {busy ? <Spinner small /> : 'Save & Test'}
        </button>
      </div>
      {msg && <p className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}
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
        <p className="muted">API key, audio, overlay aur AI models.</p>
      </header>

      <ApiKeyCard state={state} onState={onState} />

      <Card title="Audio" icon={<Icon name="mic" />}>
        <p className="hint block">
          Meeting ki awaaz (Zoom, Teams, Meet) computer ke speaker output se khud suni jati hai. Best result ke liye{' '}
          <b>headphones</b> use karein.
        </p>
        <Toggle
          label="Mera mic bhi suno"
          hint="Aap ki baatein bhi transcript mein aayengi, taake AI ko poori conversation yaad rahe."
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
          <Field label="Overlay ki jagah" hint="Camera ke neeche rakhne se parhte waqt aisa lagta hai ke aap seedha dekh rahe hain.">
            <Segmented
              value={s.overlayPosition}
              options={[
                { value: 'right', label: 'Right side panel' },
                { value: 'top-center', label: 'Top center (camera ke neeche)' }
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
            label="Screen share mein na dikhe"
            hint="Jab aap screen share karein to ye window doosron ko nazar nahi aayegi (sirf aap dekh sakte hain)."
            checked={s.hideFromScreenShare}
            onChange={(v) => update({ hideFromScreenShare: v })}
          />
        </div>
      </Card>

      <Card title="AI Models (Groq)" icon={<Icon name="sparkle" />} subtitle="Default theek hain. Limit khatam ho to chhota model chunein.">
        <div className="grid-3">
          <Field label="Speech-to-Text">
            <select value={s.sttModel} onChange={(e) => update({ sttModel: e.target.value })}>
              {STT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Fast model" hint="Translation + sawal pehchaanna">
            <select value={s.fastModel} onChange={(e) => update({ fastModel: e.target.value })}>
              {CHAT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Smart model" hint="Jawab, explain, summary">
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
