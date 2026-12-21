import type { SummaryResult } from '@shared/types'
import type { AsyncState } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'

function asText(s: SummaryResult): string {
  const parts = [s.overview]
  if (s.keyPoints.length) parts.push('\nKey points:\n' + s.keyPoints.map((p) => `- ${p}`).join('\n'))
  if (s.actionItems.length) parts.push('\nAction items:\n' + s.actionItems.map((p) => `- ${p}`).join('\n'))
  return parts.join('\n')
}

export function SummaryModal({
  summary,
  onClose,
  onRetry,
  onCopy,
  onOpenNotes
}: {
  summary: AsyncState<SummaryResult>
  onClose: () => void
  onRetry: () => void
  onCopy: (text: string) => void
  /** Set when the meeting notes were saved to a file. */
  onOpenNotes?: () => void
}) {
  if (summary.status === 'idle') return null
  const s = summary.data

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Meeting summary">
        <header className="modal-head">
          <h3>
            <Icon name="doc" size={18} /> Meeting Summary
          </h3>
          <span className="spacer" />
          {onOpenNotes && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenNotes} title="Saved in Downloads › Meetings">
              <Icon name="doc" size={14} /> Open notes file
            </button>
          )}
          {s && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCopy(asText(s))}>
              <Icon name="copy" size={14} /> Copy
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <Icon name="x" size={16} />
          </button>
        </header>

        <div className="modal-body">
          {summary.status === 'loading' && (
            <p className="muted">
              <Spinner small /> Writing summary…
            </p>
          )}
          {summary.status === 'error' && (
            <p className="msg err">
              {summary.error}{' '}
              <button type="button" className="link" onClick={onRetry}>
                Try again
              </button>
            </p>
          )}
          {s && (
            <>
              <p>{s.overview}</p>
              {s.overviewNative && <p className="meaning block">{s.overviewNative}</p>}
              {s.actionItems.length > 0 && (
                <>
                  <h4>Action items (what you need to do)</h4>
                  <ul className="checklist">
                    {s.actionItems.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </>
              )}
              {s.keyPoints.length > 0 && (
                <>
                  <h4>Key points</h4>
                  <ul>
                    {s.keyPoints.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
