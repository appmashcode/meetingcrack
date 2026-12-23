import type { PublicState, Settings } from '@shared/types'
import { Icon } from '../components/Icon'
import { Logo, TitleBar } from '../components/TitleBar'
import { Spinner } from '../components/ui'
import { MODE_INFO, STYLE_OPTIONS } from '../lib/options'
import { AnswerPage } from './AnswerPage'
import { HelpPage } from './HelpPage'
import { HistoryPage } from './HistoryPage'
import { profileScore } from '../lib/profileScore'
import { ModePage } from './ModePage'
import { SettingsPage } from './SettingsPage'

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)

export type SetupTab = 'mode' | 'answer' | 'history' | 'settings' | 'help'

const TABS: { id: SetupTab; label: string; icon: string }[] = [
  { id: 'mode', label: 'Meeting', icon: 'briefcase' },
  { id: 'answer', label: 'Answers', icon: 'sparkle' },
  { id: 'history', label: 'History', icon: 'clock' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'help', label: 'Help', icon: 'help' }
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
  // A one-line check before starting: is there something to listen and something to answer?
  const canListen = (s.localStt && state.localStt.state !== 'error') || (s.groqStt && state.hasApiKey)
  const canAnswer = s.answerOrder.some(
    (id) =>
      s.backups[id] &&
      (id === 'groq'
        ? state.hasApiKey
        : id === 'local'
          ? state.localLlm.state !== 'missing' && state.localLlm.state !== 'error'
          : !!state.providers.find((p) => p.id === id)?.configured)
  )
  const profile = profileScore(s)
  const problem = !canListen
    ? 'Listening is off · open Settings'
    : !canAnswer
      ? 'No AI can answer · open Settings'
      : null

  return (
    <div className="setup">
      <TitleBar>
        <Logo size={24} />
        <span className="app-name">BridgeTalk</span>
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
                {t.id === 'settings' && problem && <span className="dot-warn" title={problem} />}
              </button>
            ))}
          </div>

          <div className="start-panel">
            <button type="button" className="start-mode" onClick={() => onTab('mode')} title="Change the meeting type">
              <span className="start-mode-icon">
                <Icon name={MODE_INFO[s.mode].icon} size={18} />
              </span>
              <span className="start-mode-text">
                <b>{MODE_INFO[s.mode].label}</b>
                <span>
                  {cap(s.answerLength)} · {STYLE_OPTIONS.find((o) => o.value === s.answerStyle)?.label} · {s.nativeLanguage}
                </span>
              </span>
            </button>
            <button
              type="button"
              className={`start-profile ${profile.percent >= 80 ? 'good' : profile.percent >= 50 ? 'mid' : 'low'}`}
              onClick={() => onTab('mode')}
              title={profile.missing.length ? `Still to add: ${profile.missing.map((m) => m.label).join(', ')}` : 'Your profile is complete'}
            >
              <span className="start-profile-top">
                <span>Profile</span>
                <b>{profile.percent}%</b>
              </span>
              <span className="pm-bar">
                <span style={{ width: `${profile.percent}%` }} />
              </span>
            </button>
            <button
              type="button"
              className={`start-ready ${problem ? 'bad' : 'ok'}`}
              onClick={() => onTab('settings')}
              title="Who listens and who answers"
            >
              <span className="start-ready-dot" />
              {problem ?? 'Ready to start'}
            </button>
            {error && <p className="msg err">{error}</p>}
            <button type="button" className="start-cta" onClick={onStart} disabled={starting}>
              {starting ? <Spinner small /> : <Icon name="mic" size={18} />}
              {starting ? 'Starting…' : 'Start listening'}
            </button>
            {hasSession && (
              <button type="button" className="btn btn-ghost btn-sm full" onClick={onResume}>
                <Icon name="back" size={14} /> Back to last session
              </button>
            )}
          </div>
        </nav>

        <main className="content">
          {tab === 'mode' && <ModePage settings={s} update={update} />}
          {tab === 'answer' && <AnswerPage settings={s} update={update} />}
          {tab === 'history' && <HistoryPage settings={s} onSettings={() => onTab('settings')} />}
          {tab === 'settings' && <SettingsPage state={state} onState={onState} update={update} />}
          {tab === 'help' && <HelpPage />}
        </main>
      </div>
    </div>
  )
}
