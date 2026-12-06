import { useState } from 'react'
import type { Settings } from '@shared/types'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { TitleBar } from '../components/TitleBar'
import { MODE_INFO } from '../lib/options'
import { ComposerPanel } from './ComposerPanel'
import { PhrasesPanel } from './PhrasesPanel'
import { SuggestionCard } from './SuggestionCard'
import { SummaryModal } from './SummaryModal'
import { TranscriptPanel } from './TranscriptPanel'

type Tab = 'transcript' | 'say' | 'phrases'

function Meter({ label, level, speaking }: { label: string; level: number; speaking: boolean }) {
  return (
    <span className={`meter ${speaking ? 'speaking' : ''}`} title={`${label} audio level`}>
      <span className="meter-label">{label}</span>
      <span className="meter-bar">
        <span style={{ width: `${Math.round(level * 100)}%` }} />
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
  const { status, levels } = session
  const active = status === 'listening' || status === 'paused'
  const activeLineId = session.suggestions[session.activeIndex]?.lineId

  const copy = (text: string): void => {
    void window.api.copy(text).then(() => session.toast('Copied ✓'))
  }

  const statusText =
    status === 'listening' ? 'Listening…' : status === 'paused' ? 'Paused' : status === 'starting' ? 'Starting…' : 'Stopped'

  return (
    <div className="live">
      <TitleBar compact>
        <span className={`status-dot ${status}`} />
        <span className="status-text">{statusText}</span>
        <span className="mode-badge">{MODE_INFO[settings.mode].label}</span>
        {active && (
          <span className="meters">
            <Meter label="Them" level={levels.them} speaking={levels.themSpeaking} />
            {settings.captureMic && <Meter label="You" level={levels.you} speaking={levels.youSpeaking} />}
          </span>
        )}
      </TitleBar>

      <div className="live-toolbar">
        {active ? (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={session.togglePause} title="Ctrl+Shift+L">
              <Icon name={status === 'paused' ? 'play' : 'pause'} size={14} />
              {status === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void session.stop()}>
              <Icon name="stop" size={14} /> Stop
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <Icon name="back" size={14} /> Setup
          </button>
        )}
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void session.runSummary()}
          disabled={!session.lines.some((l) => l.text)}
        >
          <Icon name="doc" size={14} /> Summary
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => session.answerLine()} title="Ctrl+Shift+Space">
          <Icon name="sparkle" size={14} /> Answer now
        </button>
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

      <div className="live-body">
        <div className="live-main">
          <SuggestionCard session={session} onCopy={copy} />
        </div>

        <div className="live-side">
          <div className="tabs">
            <button type="button" className={tab === 'transcript' ? 'active' : ''} onClick={() => setTab('transcript')}>
              <Icon name="list" size={14} /> Transcript
            </button>
            <button type="button" className={tab === 'say' ? 'active' : ''} onClick={() => setTab('say')}>
              <Icon name="translate" size={14} /> Say it
            </button>
            <button type="button" className={tab === 'phrases' ? 'active' : ''} onClick={() => setTab('phrases')}>
              <Icon name="chat" size={14} /> Phrases
            </button>
          </div>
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
        </div>
      </div>

      <SummaryModal
        summary={session.summary}
        onClose={session.closeSummary}
        onRetry={() => void session.runSummary()}
        onCopy={copy}
      />
    </div>
  )
}
