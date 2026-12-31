import { useEffect, useRef, useState } from 'react'
import { MIN_OPACITY } from '@shared/defaults'
import type { ProviderId, PublicAccount, Settings } from '@shared/types'
import type { Levels, Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { TitleBar } from '../components/TitleBar'
import { formatDuration, tightestLimit, useNow } from '../lib/limits'
import { AskBar } from './AskPanel'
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

/**
 * Both level meters. They check the voice level a few times a second and redraw only when it
 * visibly changes, so a quiet meeting costs nothing and the transcript is never redrawn for them.
 */
function Waves({ read, mic }: { read: () => Levels; mic: boolean }) {
  const [shown, setShown] = useState<Levels>(read)
  useEffect(() => {
    const step = (v: number): number => Math.round(Math.min(1, v * 2.2) * 10) / 10
    const timer = setInterval(() => {
      const l = read()
      setShown((prev) =>
        step(prev.them) === step(l.them) &&
        step(prev.you) === step(l.you) &&
        prev.themSpeaking === l.themSpeaking &&
        prev.youSpeaking === l.youSpeaking
          ? prev
          : l
      )
    }, 150)
    return () => clearInterval(timer)
  }, [read])
  return (
    <span className="waves">
      <Wave label="Them" level={shown.them} speaking={shown.themSpeaking} />
      {mic && <Wave label="You" level={shown.you} speaking={shown.youSpeaking} />}
    </span>
  )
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

const ENGINE_NAMES: Record<ProviderId, string> = {
  groq: 'Groq',
  cloudflare: 'Cloudflare',
  gemini: 'Gemini',
  local: 'the local AI on your graphics card'
}

/**
 * Opacity of the meeting window, so the screen behind it can be used. The window changes
 * while dragging; the setting is saved too. Also puts the window back in its default place.
 */
function OpacityControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [open, setOpen] = useState(false)
  // The title bar clips its contents, so the panel is placed on the page under the button.
  const [at, setAt] = useState<{ top: number; right: number }>({ top: 46, right: 8 })
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  const set = (v: number): void => {
    void window.api.setOpacity(v)
    onChange(v)
  }
  return (
    <span className="opacity-ctl" ref={ref}>
      <button
        type="button"
        className={`icon-btn${open ? ' on' : ''}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) })
          setOpen(!open)
        }}
        title={`See-through: ${Math.round(value * 100)}%`}
        aria-expanded={open}
      >
        <Icon name="eye" size={16} />
      </button>
      {open && (
        <span className="opacity-pop" style={at} role="dialog" aria-label="Window see-through">
          <span className="opacity-head">
            <b>See-through</b>
            <span>{Math.round(value * 100)}%</span>
          </span>
          <input
            type="range"
            min={MIN_OPACITY}
            max={1}
            step={0.05}
            value={value}
            onChange={(e) => set(Number(e.target.value))}
            aria-label="Window opacity"
          />
          <span className="opacity-presets">
            {[0.5, 0.75, 1].map((v) => (
              <button key={v} type="button" className={Math.abs(value - v) < 0.01 ? 'on' : ''} onClick={() => set(v)}>
                {Math.round(v * 100)}%
              </button>
            ))}
          </span>
          <button type="button" className="link opacity-reset" onClick={() => void window.api.resetOverlayPlace()}>
            Put the window back in its place
          </button>
        </span>
      )}
    </span>
  )
}

export function LiveView({
  session,
  settings,
  accounts,
  answering,
  main,
  onSettings,
  onBack
}: {
  session: Session
  settings: Settings
  accounts: PublicAccount[]
  /** Who wrote the latest answer (null before the first): shown only when it is a backup. */
  answering: ProviderId | null
  /** The engine the user put first among those switched on. */
  main?: ProviderId
  onSettings: (patch: Partial<Settings>) => void
  onBack: () => void
}) {
  const [tab, setTab] = useState<Tab>('transcript')
  // Answers are what matter during a meeting: in the small overlay the transcript stays folded
  // away until asked for; in a big window there is room for it beside the answer.
  const wide = useWide()
  const [dockOpen, setDockOpen] = useState(wide)
  useEffect(() => setDockOpen(wide), [wide])
  const { status } = session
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
          <Waves read={session.readLevels} mic={settings.captureMic} />
        )}
        <span className="spacer" />
        {main && answering && answering !== main && (
          <span
            className="backup-chip"
            title={`${ENGINE_NAMES[main]} is busy: answers come from ${ENGINE_NAMES[answering]} until it is back`}
          >
            {answering === 'local' ? 'Local AI' : ENGINE_NAMES[answering]}
          </span>
        )}
        <LimitChip accounts={accounts} settings={settings} />
        <span className="live-actions no-drag">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void session.askClipboard()}
            title="Answer what you copied: a question or a screenshot (Ctrl+Shift+V)"
          >
            <Icon name="paste" size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void window.api.resetOverlayPlace()}
            title="Fit back to its place at the top of the screen"
            aria-label="Fit to the top of the screen"
          >
            <Icon name="fit-top" size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn pin-btn${settings.overlayPinned ? ' on' : ''}`}
            aria-pressed={settings.overlayPinned}
            onClick={() => {
              const pin = !settings.overlayPinned
              onSettings({ overlayPinned: pin })
              session.toast(pin ? 'Pinned: the window stays here' : 'Unpinned: you can move the window')
            }}
            title={settings.overlayPinned ? 'Pinned here. Click to move it again' : 'Pin the window here'}
          >
            <Icon name="pin" size={16} />
          </button>
          <OpacityControl value={settings.overlayOpacity} onChange={(v) => onSettings({ overlayOpacity: v })} />
          {active ? (
            <>
              <button
                type="button"
                className="icon-btn"
                onClick={session.togglePause}
                title={status === 'paused' ? 'Resume listening (Ctrl+Shift+L)' : 'Pause listening: nothing is heard until you resume (Ctrl+Shift+L)'}
              >
                <Icon name={status === 'paused' ? 'play' : 'pause'} size={16} />
              </button>
              <button type="button" className="icon-btn danger" onClick={() => void session.stop()} title="Stop listening and save the meeting notes">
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
            disabled={!session.lines.some((l) => l.text) && !session.suggestions.some((s) => s.source)}
            title="Meeting summary: the main points and what to do next"
          >
            <Icon name="doc" size={16} />
          </button>
        </span>
      </TitleBar>

      <div className={`live-body ${dockOpen ? '' : 'dock-closed'}`}>
        <div className="live-main">
          <SuggestionCard session={session} settings={settings} onSettings={onSettings} />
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
                  <TranscriptPanel lines={session.lines} activeLineId={activeLineId} onAnswer={session.answerLine} />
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
          {/* Always on screen, next to the transcript: a pasted question is answered while listening goes on. */}
          <AskBar
            askText={session.askText}
            askImage={session.askImage}
            askClipboard={session.askClipboard}
            askScreen={session.askScreen}
          />
        </div>
      </div>

      {session.toasts.length > 0 && (
        <div className="toasts">
          {session.toasts.map((t) =>
            t.action ? (
              <div key={t.id} className="toast with-action" role="status">
                {t.message}
                <button
                  type="button"
                  className="toast-action"
                  onClick={() => {
                    t.action!.run()
                    session.dismissToast(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              </div>
            ) : (
              <button type="button" key={t.id} className="toast" onClick={() => session.dismissToast(t.id)}>
                {t.message}
              </button>
            )
          )}
        </div>
      )}

      <SummaryModal
        summary={session.summary}
        onClose={session.closeSummary}
        onRetry={() => void session.runSummary()}
        onCopy={copy}
        onOpenNotes={session.notesPath ? () => void window.api.openNotes(session.notesPath!) : undefined}
      />
    </div>
  )
}
