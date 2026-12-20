import { useEffect, useState } from 'react'
import type { ProviderId, PublicAccount, Settings } from '@shared/types'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { TitleBar } from '../components/TitleBar'
import { formatDuration, tightestLimit, useNow } from '../lib/limits'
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

const WIDE = '(min-width: 1100px)'

/** True while the window is wide enough to show the transcript beside the answer. */
function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const onChange = (): void => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return wide
}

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

/** How many Groq requests are left today for the model that will run out first. */
function LimitChip({ accounts, settings }: { accounts: PublicAccount[]; settings: Settings }) {
  const now = useNow(15_000)
  const limits = tightestLimit(accounts, settings, now)
  if (!limits.length) return null
  const first = limits[0]
  const pct = first.est.remaining / first.est.limit
  const level = pct <= 0.1 ? 'low' : pct <= 0.3 ? 'mid' : 'ok'
  // Plenty left: nothing to look at. The chip only appears when the limit is getting low.
  if (level === 'ok') return null
  const title = limits
    .map((l) => `${l.role}: ${l.est.remaining}/${l.est.limit} requests left today${l.est.fullIn ? `, full in ${formatDuration(l.est.fullIn)}` : ''}`)
    .join('\n')
  return (
    <span className={`limit-chip ${level}`} title={title}>
      <Icon name="gauge" size={13} /> {first.est.remaining} left
    </span>
  )
}

export function LiveView({
  session,
  settings,
  accounts,
  answering,
  onBack
}: {
  session: Session
  settings: Settings
  accounts: PublicAccount[]
  /** Who writes answers right now: shown when it is a backup instead of Groq. */
  answering: ProviderId
  onBack: () => void
}) {
  const [tab, setTab] = useState<Tab>('transcript')
  // Answers are what matter during a meeting: in the small overlay the transcript stays folded
  // away until asked for; in a big window there is room for it beside the answer.
  const wide = useWide()
  const [dockOpen, setDockOpen] = useState(wide)
  useEffect(() => setDockOpen(wide), [wide])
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
        {answering !== 'groq' && (
          <span
            className="backup-chip"
            title={`Groq is at its limit: answers come from ${
              answering === 'local' ? 'the local AI on your graphics card' : answering === 'cloudflare' ? 'Cloudflare' : 'Gemini'
            } until it refills`}
          >
            {answering === 'local' ? 'Local AI' : answering === 'cloudflare' ? 'Cloudflare' : 'Gemini'}
          </span>
        )}
        <LimitChip accounts={accounts} settings={settings} />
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
            <button type="button" className="icon-btn" onClick={onBack} title="Back to setup">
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
          <SuggestionCard session={session} />
        </div>

        <div className="dock">
          {dockOpen ? (
            <>
              <div className="dock-tabs">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={tab === t.id ? 'active' : ''}
                    onClick={() => setTab(t.id)}
                  >
                    <Icon name={t.icon} size={14} /> {t.label}
                  </button>
                ))}
                <span className="spacer" />
                <button type="button" className="dock-toggle" onClick={() => setDockOpen(false)} title="Hide">
                  <Icon name="down" size={15} />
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
            </>
          ) : (
            <button type="button" className="dock-bar" onClick={() => setDockOpen(true)} title="Show transcript">
              <span className="dock-peek">
                {lastLine ? (
                  <>
                    <b>{lastLine.speaker === 'them' ? 'Them' : 'You'}:</b> {lastLine.translation || lastLine.text}
                  </>
                ) : (
                  <span className="muted">Transcript</span>
                )}
              </span>
              <Icon name="up" size={15} />
            </button>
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
