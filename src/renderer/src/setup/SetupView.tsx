import type { PublicState, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Logo, TitleBar } from '../components/TitleBar'
import { Spinner } from '../components/ui'
import { MODE_INFO } from '../lib/options'
import { AnswerPage } from './AnswerPage'
import { HelpPage } from './HelpPage'
import { ModePage } from './ModePage'
import { SettingsPage } from './SettingsPage'

export type SetupTab = 'mode' | 'answer' | 'settings' | 'help'

const TABS: { id: SetupTab; label: string; icon: string }[] = [
  { id: 'mode', label: 'Meeting Mode', icon: 'briefcase' },
  { id: 'answer', label: 'Answer Controls', icon: 'sliders' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'help', label: 'Help & Hotkeys', icon: 'help' }
]

export function SetupView({
  state,
  tab,
  onTab,
  onState,
  update,
  onStart,
  starting,
  error,
  hasSession,
  onResume
}: {
  state: PublicState
  tab: SetupTab
  onTab: (t: SetupTab) => void
  onState: (s: PublicState) => void
  update: (patch: Partial<Settings>) => void
  onStart: () => void
  starting: boolean
  error: string | null
  hasSession: boolean
  onResume: () => void
}) {
  const s = state.settings

  return (
    <div className="setup">
      <TitleBar>
        <Logo size={24} />
        <span className="app-name">Break Language Barrier</span>
        <span className="app-tag">Real-time meeting copilot</span>
      </TitleBar>

      <div className="setup-body">
        <nav className="sidebar">
          <div className="nav">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`nav-item ${tab === t.id ? 'active' : ''}`}
                onClick={() => onTab(t.id)}
              >
                <Icon name={t.icon} />
                <span>{t.label}</span>
                {t.id === 'settings' && !state.hasApiKey && <span className="dot-warn" title="API key missing" />}
              </button>
            ))}
          </div>

          <div className="start-box">
            <div className="start-summary">
              <span className="muted small">Mode</span>
              <b>{MODE_INFO[s.mode].label}</b>
              <span className="muted small">
                {s.answerLength} · {s.answerStyle} · {s.nativeLanguage}
              </span>
            </div>
            {!state.hasApiKey && (
              <button type="button" className="warn-box" onClick={() => onTab('settings')}>
                <Icon name="key" size={16} /> Pehle Settings mein Groq key daalein
              </button>
            )}
            {error && <p className="msg err">{error}</p>}
            <button type="button" className="start-button" onClick={onStart} disabled={starting}>
              <span className="start-ring">{starting ? <Spinner /> : <Icon name="mic" size={26} />}</span>
              <span>{starting ? 'Starting…' : 'Start Listening'}</span>
            </button>
            {hasSession && (
              <button type="button" className="btn btn-ghost btn-sm full" onClick={onResume}>
                <Icon name="back" size={14} /> Pichli session par wapas
              </button>
            )}
          </div>
        </nav>

        <main className="content">
          {tab === 'mode' && <ModePage settings={s} update={update} />}
          {tab === 'answer' && <AnswerPage settings={s} update={update} />}
          {tab === 'settings' && <SettingsPage state={state} onState={onState} update={update} />}
          {tab === 'help' && <HelpPage />}
        </main>
      </div>
    </div>
  )
}
