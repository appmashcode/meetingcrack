import { useCallback, useEffect, useRef, useState } from 'react'
import type { PublicState, Settings } from '@shared/types'
import { Spinner } from './components/ui'
import { useSession } from './hooks/useSession'
import { LiveView } from './live/LiveView'
import { SetupView, type SetupTab } from './setup/SetupView'
import { FirstRun } from './setup/FirstRun'
import { DEFAULT_SETTINGS } from '@shared/defaults'

const EMPTY_STATE: PublicState = {
  settings: DEFAULT_SETTINGS,
  hasApiKey: false,
  apiKeyHint: '',
  accounts: [],
  providers: [],
  localStt: { state: 'missing', message: '', gpu: false, model: '' },
  localLlm: { state: 'missing', message: '', gpu: false, model: '' },
  ai: { answers: null, listening: 'local', busyUntil: {} }
}

export default function App() {
  const [state, setState] = useState<PublicState | null>(null)
  const [view, setView] = useState<'setup' | 'live'>('setup')
  const [tab, setTab] = useState<SetupTab>('mode')
  const [startError, setStartError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  const pending = useRef<Settings | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Windows 11: the page is translucent so the acrylic material behind the window shows through.
  useEffect(() => {
    void window.api.windowInfo().then((i) => document.documentElement.classList.toggle('material', i.material))
  }, [])

  useEffect(() => {
    window.api.getState().then((s) => {
      setState(s)
      if (!s.hasApiKey) setTab('settings')
    })
  }, [])

  const flushSettings = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const next = pending.current
    pending.current = null
    if (next) await window.api.saveSettings(next)
  }, [])

  // Update the UI at once, write to disk shortly after typing stops.
  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setState((prev) => {
        if (!prev) return prev
        const settings = { ...prev.settings, ...patch }
        pending.current = settings
        return { ...prev, settings }
      })
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => void flushSettings(), 400)
    },
    [flushSettings]
  )

  // The main process reports changes: account switches, backups, local engines, who is working now.
  // Take everything except settings: the ones in the renderer may be newer than the saved ones.
  useEffect(
    () =>
      window.api.onAccountsChanged(({ state: next }) =>
        setState((prev) => (prev ? { ...next, settings: prev.settings } : next))
      ),
    []
  )
  useEffect(() => window.api.onUsageChanged((accounts) => setState((prev) => (prev ? { ...prev, accounts } : prev))), [])

  const session = useSession((state ?? EMPTY_STATE).settings, updateSettings, flushSettings)

  const goLive = useCallback(async (live: boolean) => {
    setView(live ? 'live' : 'setup')
    await window.api.setLive(live)
  }, [])

  const start = useCallback(async () => {
    setStartError(null)
    setStarting(true)
    const err = await session.start()
    setStarting(false)
    if (err === 'NO_KEY') {
      setTab('settings')
      setStartError('No AI is ready yet. Download the AI models (Settings › AI models › Set up again).')
      return
    }
    if (err) {
      setStartError(err)
      return
    }
    await goLive(true)
  }, [goLive, session])

  // Global hotkeys from the main process.
  const hotkeyRef = useRef<(a: string) => void>(() => undefined)
  hotkeyRef.current = (action: string) => {
    if (action === 'toggle-listening') {
      session.togglePause()
      return
    }
    if (view !== 'live') return
    if (action === 'answer') session.answerLine()
    else if (action === 'explain') void session.explain()
    else if (action === 'simplify') session.simplify()
    else if (action === 'paste') void session.askClipboard()
  }
  useEffect(() => window.api.onHotkey((a) => hotkeyRef.current(a)), [])

  // Save pending edits if the window closes right after typing.
  useEffect(() => {
    const onUnload = (): void => void flushSettings()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [flushSettings])

  if (!state) {
    return (
      <div className="boot">
        <Spinner />
      </div>
    )
  }

  // First time on this computer: check it and download the AI models before anything else.
  if (!state.settings.setupDone && view !== 'live') {
    return (
      <FirstRun
        state={state}
        save={async (patch) => {
          updateSettings(patch)
          await flushSettings()
        }}
      />
    )
  }

  if (view === 'live') {
    return (
      <LiveView
        session={session}
        settings={state.settings}
        accounts={state.accounts}
        answering={state.ai.answers}
        main={state.settings.answerOrder.find((id) => state.settings.backups[id])}
        onSettings={updateSettings}
        onBack={() => void goLive(false)}
      />
    )
  }

  return (
    <SetupView
      state={state}
      tab={tab}
      onTab={setTab}
      onState={setState}
      update={updateSettings}
      onStart={() => void start()}
      starting={starting}
      error={startError}
      hasSession={session.status === 'stopped'}
      onResume={() => void goLive(true)}
    />
  )
}
