import { memo, useEffect, useRef } from 'react'
import type { LiveLine } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'

/**
 * Memoised: it redraws only when a line or the highlighted line changes, not on every piece of
 * a streaming answer, so a long meeting stays smooth.
 */
export const TranscriptPanel = memo(function TranscriptPanel({
  lines,
  activeLineId,
  onAnswer
}: {
  lines: LiveLine[]
  activeLineId?: string
  onAnswer: (lineId: string) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  // Follow new lines unless the user scrolled up to read something.
  useEffect(() => {
    const el = listRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [lines])

  const onScroll = (): void => {
    const el = listRef.current
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
  }

  return (
    <div className="transcript" ref={listRef} onScroll={onScroll}>
      {lines.length === 0 && (
        <p className="empty-text">The transcript appears here as soon as someone speaks in the meeting.</p>
      )}
      {lines.map((l) => (
        <div
          key={l.id}
          className={`line ${l.speaker} ${l.isQuestion ? 'question' : ''} ${l.id === activeLineId ? 'active' : ''}`}
        >
          <div className="line-head">
            <span className="speaker">{l.speaker === 'them' ? 'Them' : 'You'}</span>
            {l.language && l.speaker === 'them' && <span className="lang">{l.language}</span>}
            {l.isQuestion && <span className="q-tag">Question</span>}
            <span className="spacer" />
            {l.speaker === 'them' && !l.pending && (
              <button type="button" className="mini-btn" onClick={() => onAnswer(l.id)} title="Answer this line">
                <Icon name="sparkle" size={12} /> Answer
              </button>
            )}
          </div>
          {l.pending ? (
            <span className="muted small">
              <Spinner small /> listening…
            </span>
          ) : (
            <p className="line-text">{l.text}</p>
          )}
          {l.translating && <span className="muted small">translating…</span>}
          {l.translation && <p className="meaning">{l.translation}</p>}
        </div>
      ))}
    </div>
  )
})
