import { useState } from 'react'
import type { Settings } from '@shared/types'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { TitleBar } from '../components/TitleBar'
import { ComposerPanel } from './ComposerPanel'
import { PhrasesPanel } from './PhrasesPanel'
import { SuggestionCard } from './SuggestionCard'
import { SummaryModal } from './SummaryModal'
import { TranscriptPanel } from './TranscriptPanel'

type Tab = 'transcript' | 'say' | 'phrases'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'transcript', label: 'Transcript', icon: 'list' },
  { id: 'say', label: 'Say it', icon: 'translate' },
  { id: 'phrases', label: 'Phrases', icon: 'chat' }
]

/** Five little bars that rise with the voice level. */
function Wave({ level, speaking, label }: { level: number; speaking: boolean; label: string }) {
  return (
    <span className={`wave ${speaking ? 'speaking' : ''}`} title={`${label} audio`}>
      <span className="wave-label">{label}</span>
      <span className="wave-bars">
        {[0.5, 0.8, 1, 0.8, 0.5].map((k, i) => (
          <span key={i} style={{ transform: `scaleY(${Math.max(0.15, Math.min(1, level * 2.2 * k))})` }} />
        ))}
      </span>
    </span>
  )
}

export function LiveView({
  session,
  settings,
  onBack
}: {
  session: Session
  settings: Settings
  onBack: () => void
}) {
  const [tab, setTab] = useState<Tab>('transcript')
  const [dockOpen, setDockOpen] = useState(true)
  const { status, levels } = session
  const active = status === 'listening' || status === 'paused'
  const activeLineId = session.suggestions[session.activeIndex]?.lineId
  const lastLine = [...session.lines].reverse().find((l) => l.text)

  const copy = (text: string): void => {
    void window.api.copy(text).then(() => session.toast('Copied ✓'))
  }

  const statusText =
    status === 'listening' ? 'Listening' : status === 'paused' ? 'Paused' : status === 'starting' ? 'Starting…' : 'Stopped'

  return (
    <div className="live">
      <TitleBar compact>
        <span className={`status-dot ${status}`} />
        <span className="status-text">{statusText}</span>
        {active && (
          <span className="waves">
            <Wave label="Them" level={levels.them} speaking={levels.themSpeaking} />
            {settings.captureMic && <Wave label="You" level={levels.you} speaking={levels.youSpeaking} />}
          </span>
        )}
        <span className="spacer" />
        <span className="live-actions no-drag">
          {active ? (
            <>
              <button
                type="button"
                className="icon-btn"
                onClick={session.togglePause}
                title={status === 'paused' ? 'Resume (Ctrl+Shift+L)' : 'Pause (Ctrl+Shift+L)'}
              >
                <Icon name={status === 'paused' ? 'play' : 'pause'} size={16} />
              </button>
              <button type="button" className="icon-btn danger" onClick={() => void session.stop()} title="Stop">
                <Icon name="stop" size={15} />
              </button>
            </>
          ) : (
            <button type="button" className="icon-btn" onClick={onBack} title="Setup par wapas">
              <Icon name="back" size={16} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => void session.runSummary()}
            disabled={!session.lines.some((l) => l.text)}
            title="Meeting summary"
          >
            <Icon name="doc" size={16} />
          </button>
        </span>
      </TitleBar>

      <div className={`live-body ${dockOpen ? '' : 'dock-closed'}`}>
        <div className="live-main">
          <SuggestionCard session={session} onCopy={copy} />
        </div>

        <div className="dock">
          <div className="dock-tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={dockOpen && tab === t.id ? 'active' : ''}
                onClick={() => {
                  setTab(t.id)
                  setDockOpen(true)
                }}
              >
                <Icon name={t.icon} size={14} /> {t.label}
              </button>
            ))}
            <span className="spacer" />
            <button
              type="button"
              className="dock-toggle"
              onClick={() => setDockOpen((v) => !v)}
              title={dockOpen ? 'Chhota karein' : 'Bara karein'}
            >
              <Icon name={dockOpen ? 'down' : 'up'} size={15} />
            </button>
          </div>
          {dockOpen ? (
            <div className="tab-body">
              {tab === 'transcript' && (
                <TranscriptPanel
                  lines={session.lines}
                  activeLineId={activeLineId}
                  onAnswer={(id) => session.answerLine(id)}
                />
              )}
              {tab === 'say' && <ComposerPanel session={session} onCopy={copy} />}
              {tab === 'phrases' && <PhrasesPanel onCopy={copy} />}
            </div>
          ) : (
            lastLine && (
              <p className="dock-peek">
                <b>{lastLine.speaker === 'them' ? 'Them' : 'You'}:</b> {lastLine.translation || lastLine.text}
              </p>
            )
          )}
        </div>
      </div>

      {session.toasts.length > 0 && (
        <div className="toasts">
          {session.toasts.map((t) => (
            <button type="button" key={t.id} className="toast" onClick={() => session.dismissToast(t.id)}>
              {t.message}
            </button>
          ))}
        </div>
      )}

      <SummaryModal
        summary={session.summary}
        onClose={session.closeSummary}
        onRetry={() => void session.runSummary()}
        onCopy={copy}
      />
    </div>
  )
}
