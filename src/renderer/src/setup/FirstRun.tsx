import { useEffect, useRef, useState } from 'react'
import type { LocalEngineStatus, PublicState, Settings, SystemInfo } from '@shared/types'
import { Icon } from '../components/Icon'
import { Logo, TitleBar } from '../components/TitleBar'
import { Spinner } from '../components/ui'

type Step = 'check' | 'folder' | 'download' | 'done'
type Level = 'ok' | 'warn' | 'fail'

const STEPS: { id: Step; label: string }[] = [
  { id: 'check', label: 'Your computer' },
  { id: 'folder', label: 'Where to save' },
  { id: 'download', label: 'Download' },
  { id: 'done', label: 'Ready' }
]

const isDone = (s: LocalEngineStatus): boolean => s.state === 'stopped' || s.state === 'ready' || s.state === 'starting'
const mb = (bytes = 0): string =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.round(bytes / 1e3)} KB`
const driveOf = (path: string): string => (/^[a-z]:/i.test(path) ? path.slice(0, 2).toUpperCase() + '\\' : '')

/** The minimum this app needs, checked against this computer. */
function checks(info: SystemInfo, freeGB: number | null): { label: string; need: string; have: string; level: Level; note?: string }[] {
  const gpu = info.gpu
  return [
    {
      label: 'Windows',
      need: 'Windows 10 or 11, 64-bit',
      have: info.os,
      level: info.osOk ? 'ok' : 'fail'
    },
    {
      label: 'Memory (RAM)',
      need: 'At least 8 GB · 16 GB recommended',
      have: `${info.ramGB} GB`,
      level: info.ramGB >= 16 ? 'ok' : info.ramGB >= 8 ? 'warn' : 'fail',
      note: info.ramGB < 16 && info.ramGB >= 8 ? 'Works. Close heavy apps during a meeting.' : undefined
    },
    {
      label: 'Processor',
      need: 'At least 4 cores · 6 or more recommended',
      have: `${info.cpu} · ${info.cores} threads`,
      level: info.cores >= 6 ? 'ok' : info.cores >= 4 ? 'warn' : 'fail'
    },
    {
      label: 'Graphics card',
      need: 'NVIDIA with 6 GB or more recommended (GTX 1060 6 GB, RTX 2060 or newer)',
      have: gpu ? `${gpu.name} · ${gpu.vramGB} GB` : 'No NVIDIA card found',
      level: gpu && gpu.vramGB >= 6 ? 'ok' : 'warn',
      note: !gpu
        ? 'The AI will run on the processor: answers take a few seconds longer.'
        : gpu.vramGB < 6
          ? 'A small card: answers may be slower.'
          : undefined
    },
    {
      label: 'Free disk space',
      need: `About ${info.needGB} GB for the AI models`,
      have: freeGB === null ? 'Choose a folder' : `${freeGB} GB free`,
      level: freeGB === null ? 'warn' : freeGB >= info.needGB ? 'ok' : 'fail',
      note: freeGB !== null && freeGB < info.needGB ? 'Not enough space here: choose another drive in the next step.' : undefined
    },
    {
      label: 'Internet',
      need: 'Needed once, for the download',
      have: navigator.onLine ? 'Connected' : 'Offline',
      level: navigator.onLine ? 'ok' : 'fail'
    }
  ]
}

function LevelIcon({ level }: { level: Level }) {
  return (
    <span className={`fr-level ${level}`}>
      <Icon name={level === 'ok' ? 'check' : level === 'warn' ? 'help' : 'x'} size={12} />
    </span>
  )
}

/** Download speed and time left for one engine, from how its byte count grows. */
function useSpeed(st: LocalEngineStatus): { speed: number; left: number | null } {
  const last = useRef<{ at: number; done: number; total: number } | null>(null)
  const [out, setOut] = useState<{ speed: number; left: number | null }>({ speed: 0, left: null })
  useEffect(() => {
    if (st.state !== 'installing' || st.done === undefined) {
      last.current = null
      if (st.state !== 'installing') setOut({ speed: 0, left: null })
      return
    }
    const now = Date.now()
    const doneBytes = st.done
    const prev = last.current
    last.current = { at: now, done: st.done, total: st.total ?? 0 }
    if (!prev || prev.total !== (st.total ?? 0) || now - prev.at < 200) return
    const speed = ((st.done - prev.done) / (now - prev.at)) * 1000
    setOut((o) => {
      const smooth = o.speed ? o.speed * 0.7 + speed * 0.3 : speed
      const left = st.total && smooth > 0 ? (st.total - doneBytes) / smooth : null
      return { speed: smooth, left }
    })
  }, [st.state, st.done, st.total])
  return out
}

const timeLeft = (s: number | null): string =>
  s === null ? '' : s < 60 ? `${Math.max(1, Math.round(s))} s left` : `${Math.round(s / 60)} min left`

function EngineRow({ title, what, st }: { title: string; what: string; st: LocalEngineStatus }) {
  const { speed, left } = useSpeed(st)
  const done = isDone(st)
  const pct = done ? 100 : st.progress !== undefined ? Math.round(st.progress * 100) : 0
  const label =
    done
      ? 'Downloaded'
      : st.state === 'installing'
        ? st.progress === undefined
          ? st.message || 'Preparing…'
          : `${st.message.replace(/….*$/, '…')} ${pct}%`
        : st.state === 'paused'
          ? `Paused at ${pct}%`
          : st.state === 'error'
            ? 'Stopped'
            : 'Waiting'
  return (
    <div className={`fr-engine ${done ? 'done' : st.state}`}>
      <div className="fr-engine-head">
        <span className="fr-engine-icon">
          {done ? <Icon name="check" size={16} /> : st.state === 'installing' ? <Spinner small /> : <Icon name="download" size={16} />}
        </span>
        <div className="fr-engine-text">
          <b>{title}</b>
          <span>{what}</span>
        </div>
        <span className="fr-engine-label">{label}</span>
      </div>
      <div className="fr-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct}%` }} />
      </div>
      {st.state === 'installing' && st.done !== undefined && (
        <div className="fr-engine-meta">
          {mb(st.done)}
          {st.total ? ` of ${mb(st.total)}` : ''}
          {speed > 0 && ` · ${mb(speed)}/s`}
          {left !== null && ` · ${timeLeft(left)}`}
        </div>
      )}
      {st.state === 'error' && <div className="fr-engine-err">{st.message}</div>}
    </div>
  )
}

/**
 * Shown the first time the app opens on a computer: checks it can run the app, lets the user
 * choose the drive for the AI models, downloads them with a progress bar (pause and resume),
 * then opens the app.
 */
export function FirstRun({
  state,
  save
}: {
  state: PublicState
  save: (patch: Partial<Settings>) => Promise<void>
}) {
  const [step, setStep] = useState<Step>('check')
  const [info, setInfo] = useState<SystemInfo | null>(null)
  const [dir, setDir] = useState('')
  const [busy, setBusy] = useState(false)
  const { localStt, localLlm } = state

  useEffect(() => {
    void window.api.systemInfo().then((i) => {
      setInfo(i)
      setDir(i.modelsDir)
    })
  }, [])

  const bothDone = isDone(localStt) && isDone(localLlm)
  const downloading = localStt.state === 'installing' || localLlm.state === 'installing'
  const stopped = !downloading && !bothDone && [localStt.state, localLlm.state].some((s) => s === 'paused' || s === 'error')

  // Everything downloaded: move on by itself.
  useEffect(() => {
    if (step === 'download' && bothDone) setStep('done')
  }, [step, bothDone])

  if (!info) {
    return (
      <div className="boot">
        <Spinner />
      </div>
    )
  }

  const drive = driveOf(dir)
  const free = info.drives.find((d) => d.root === drive)?.freeGB ?? null
  const rows = checks(info, free)
  const blocked = rows.some((r) => r.level === 'fail' && r.label !== 'Free disk space')
  const enough = free === null || free >= info.needGB

  const startDownload = async (): Promise<void> => {
    setBusy(true)
    // The folder is saved first, so the engines download into it.
    await save({ modelsDir: dir === info.defaultDir ? '' : dir })
    setBusy(false)
    setStep('download')
    void window.api.installAllEngines()
  }

  const finish = (): Promise<void> =>
    save({ setupDone: true, localStt: true, backups: { ...state.settings.backups, local: true } })

  const skip = (): Promise<void> => save({ setupDone: true })

  const pickFolder = async (): Promise<void> => {
    const picked = await window.api.pickModelsFolder()
    if (picked) setDir(picked)
  }

  const index = STEPS.findIndex((s) => s.id === step)

  return (
    <div className="firstrun">
      <TitleBar>
        <Logo size={24} />
        <span className="app-name">Break Language Barrier</span>
        <span className="app-tag">Setup</span>
      </TitleBar>

      <div className="fr-body">
        <ol className="fr-steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className={i < index ? 'past' : i === index ? 'now' : ''}>
              <span>{i < index ? <Icon name="check" size={12} /> : i + 1}</span>
              {s.label}
            </li>
          ))}
        </ol>

        {step === 'check' && (
          <section className="fr-card">
            <h1>Welcome! Let's check your computer</h1>
            <p className="fr-lead">
              The app listens and answers with AI that runs on this computer, so meetings stay private and fast. This is
              what it needs:
            </p>
            <div className="fr-checks">
              {rows.map((r) => (
                <div key={r.label} className="fr-check">
                  <LevelIcon level={r.level} />
                  <div className="fr-check-text">
                    <b>{r.label}</b>
                    <span>{r.need}</span>
                    {r.note && <span className={`fr-note ${r.level}`}>{r.note}</span>}
                  </div>
                  <span className="fr-have">{r.have}</span>
                </div>
              ))}
            </div>
            {blocked && (
              <p className="fr-warn">This computer is below the minimum. You can still continue, but the app may not work well.</p>
            )}
            <div className="fr-actions">
              <button type="button" className="btn btn-ghost" onClick={() => void skip()}>
                Skip for now
              </button>
              <span className="spacer" />
              <button type="button" className="btn btn-primary" onClick={() => setStep('folder')}>
                Next
              </button>
            </div>
          </section>
        )}

        {step === 'folder' && (
          <section className="fr-card">
            <h1>Where should the AI models go?</h1>
            <p className="fr-lead">
              The download is about <b>{info.needGB} GB</b>. Pick a drive with enough free space. A fast SSD loads the models
              quicker.
            </p>
            <div className="fr-drives" role="radiogroup" aria-label="Drive">
              {info.drives.map((d) => {
                const target = d.root === driveOf(info.defaultDir) ? info.defaultDir : `${d.root}BreakLanguageBarrier`
                const fits = d.freeGB >= info.needGB
                const chosen = driveOf(dir) === d.root
                return (
                  <button
                    key={d.root}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    disabled={!fits}
                    className={`fr-drive${chosen ? ' on' : ''}`}
                    onClick={() => setDir(target)}
                  >
                    <span className="fr-drive-name">
                      <Icon name="drive" size={16} /> Drive {d.root.slice(0, 2)}
                    </span>
                    <span className="fr-drive-bar">
                      <span style={{ width: `${Math.min(100, (1 - d.freeGB / d.totalGB) * 100)}%` }} />
                    </span>
                    <span className="fr-drive-free">
                      {fits ? `${d.freeGB} GB free of ${d.totalGB} GB` : `Only ${d.freeGB} GB free: not enough`}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="fr-path">
              <span>
                Saved in <b>{dir}</b>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void pickFolder()}>
                Choose another folder…
              </button>
            </div>
            {!enough && <p className="fr-warn">Not enough space on {drive}: choose another drive or folder.</p>}
            <div className="fr-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setStep('check')}>
                Back
              </button>
              <span className="spacer" />
              <button type="button" className="btn btn-primary" disabled={!enough || busy} onClick={() => void startDownload()}>
                <Icon name="download" size={14} /> Download · {info.needGB} GB
              </button>
            </div>
          </section>
        )}

        {step === 'download' && (
          <section className="fr-card">
            <h1>Downloading the AI models</h1>
            <p className="fr-lead">
              {stopped
                ? 'The download stopped. Press Resume: it goes on from where it stopped, nothing is downloaded twice.'
                : 'You can pause any time, or even close the app: the download goes on from the same point next time.'}
            </p>
            <EngineRow
              title="Listening"
              what={localStt.gpu || info.gpu ? 'Whisper speech-to-text for your graphics card' : 'Whisper speech-to-text'}
              st={localStt}
            />
            <EngineRow title="Answers" what="Local AI model (Qwen 3.5, 4B)" st={localLlm} />
            <p className="fr-path small">
              Saving to <b>{dir}</b>
            </p>
            <div className="fr-actions">
              <button type="button" className="btn btn-ghost" onClick={() => void skip()}>
                Finish later
              </button>
              <span className="spacer" />
              {downloading ? (
                <button type="button" className="btn" onClick={() => void window.api.pauseDownloads()}>
                  <Icon name="pause" size={14} /> Pause
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => void window.api.installAllEngines()}>
                  <Icon name="play" size={14} /> Resume
                </button>
              )}
            </div>
          </section>
        )}

        {step === 'done' && (
          <section className="fr-card fr-done">
            <span className="fr-done-icon">
              <Icon name="check" size={30} />
            </span>
            <h1>All set!</h1>
            <p className="fr-lead">
              The AI is installed on this computer{info.gpu ? ' and runs on your graphics card' : ''}. Next, add your name,
              role and skills so the answers sound like you.
            </p>
            <div className="fr-actions center">
              <button type="button" className="btn btn-primary" onClick={() => void finish()}>
                Start using the app
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
