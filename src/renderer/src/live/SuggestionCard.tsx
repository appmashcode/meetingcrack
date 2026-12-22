import type { PronunciationTip } from '@shared/types'
import { isMultipleChoice, pickedOptions } from '@shared/choice'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'

const LENGTHS = [
  { value: 'short', label: 'S', title: 'Short' },
  { value: 'medium', label: 'M', title: 'Medium' },
  { value: 'long', label: 'L', title: 'Long' }
] as const

export function Pronunciation({ tips }: { tips: PronunciationTip[] }) {
  if (!tips.length) return null
  return (
    <div className="pron">
      {tips.map((t) => (
        <span className="pron-chip" key={t.word} title="Say it like this">
          <b>{t.word}</b>
          <span>{t.say}</span>
        </span>
      ))}
    </div>
  )
}

export function SuggestionCard({ session }: { session: Session }) {
  const { suggestions, activeIndex } = session
  const sug = suggestions[activeIndex]

  if (!sug) {
    const listening = session.status === 'listening'
    return (
      <section className="suggestion empty">
        <span className="empty-icon">
          <Icon name="sparkle" size={22} />
        </span>
        <p className="empty-title">{listening ? 'Listening…' : 'Not listening'}</p>
        <p className="empty-text">
          {listening ? 'When you are asked a question, the answer appears here right away.' : 'Go back to setup to start again.'}
        </p>
        <div className="empty-actions">
          <span className="empty-action">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => session.answerLine()}>
              <Icon name="sparkle" size={14} /> Answer now
            </button>
            <span className="kbd-hint">Ctrl + Shift + Space</span>
          </span>
          <span className="empty-action">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void session.askClipboard()}
              title="Copy a question, or take a screenshot with Win + Shift + S, then press this"
            >
              <Icon name="paste" size={14} /> Paste question or screenshot
            </button>
            <span className="kbd-hint">Ctrl + Shift + V</span>
          </span>
        </div>
      </section>
    )
  }

  const loading = sug.status === 'loading'
  const result = sug.result

  return (
    <section className="suggestion">
      <div className="sug-q">
        <div className="q-body">
          <p className="q-text" title={sug.source ? sug.question : undefined}>
            {sug.source && (
              <span className="q-source">
                <Icon name={sug.source === 'screenshot' ? 'image' : 'copy'} size={11} />
                {sug.source === 'screenshot' ? 'Screenshot' : 'Pasted'}
              </span>
            )}
            {sug.question}
          </p>
          {sug.questionMeaning && <p className="meaning">{sug.questionMeaning}</p>}
        </div>
        {suggestions.length > 1 && (
          <span className="sug-nav">
            <button
              type="button"
              className="icon-btn"
              disabled={activeIndex <= 0}
              onClick={() => session.setActiveIndex(activeIndex - 1)}
              title="Previous question"
            >
              <Icon name="left" size={15} />
            </button>
            <span className="muted small">
              {activeIndex + 1}/{suggestions.length}
            </span>
            <button
              type="button"
              className="icon-btn"
              disabled={activeIndex >= suggestions.length - 1}
              onClick={() => session.setActiveIndex(activeIndex + 1)}
              title="Next question"
            >
              <Icon name="right" size={15} />
            </button>
          </span>
        )}
      </div>

      <div className={`answer ${loading ? 'loading' : ''}`}>
        {loading && !result && (
          <p className="filler">
            <Spinner small />
            <span>
              {isMultipleChoice(sug.question) ? (
                <>Finding the right option…</>
              ) : (
                <>
                  Start with: <b>“{sug.filler}”</b>
                </>
              )}
            </span>
          </p>
        )}
        {result && (
          <>
            {isMultipleChoice(sug.question) && pickedOptions(result.answer).length > 0 && (
              <div className="picked">
                {pickedOptions(result.answer).map((p, i) => (
                  <span key={i} className="picked-chip">
                    <Icon name="check" size={16} />
                    {p.question && <span className="picked-q">{p.question}</span>}
                    Select <b>{p.letters.join(', ')}</b>
                  </span>
                ))}
              </div>
            )}
            <p className="answer-text">
              {result.answer}
              {loading && <span className="caret" />}
            </p>
            {result.meaning && <p className="meaning answer-meaning">{result.meaning}</p>}
            {sug.extrasLoading && <p className="meaning pending">loading meaning…</p>}
            <Pronunciation tips={result.pronunciation} />
          </>
        )}
        {sug.status === 'error' && !result && (
          <div className="msg err">
            {sug.error}{' '}
            <button type="button" className="link" onClick={() => session.regenerate()}>
              Try again
            </button>
          </div>
        )}
      </div>

      {sug.explain && (
        <div className="explain">
          {sug.explain.status === 'loading' && (
            <span className="muted">
              <Spinner small /> Explaining the question…
            </span>
          )}
          {sug.explain.status === 'error' && <span className="msg err">{sug.explain.error}</span>}
          {sug.explain.data && (
            <>
              <p>{sug.explain.data.explanation}</p>
              {sug.explain.data.expectedAnswer && (
                <p className="muted">
                  <b>What to cover:</b> {sug.explain.data.expectedAnswer}
                </p>
              )}
              {sug.explain.data.keyTerms.length > 0 && (
                <div className="terms">
                  {sug.explain.data.keyTerms.map((t) => (
                    <span key={t.term}>
                      <b>{t.term}</b> = {t.meaning}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div className="answer-bar">
        <div className="len" role="radiogroup" aria-label="Answer length">
          {LENGTHS.map((l) => (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={sug.length === l.value}
              className={sug.length === l.value ? 'active' : ''}
              title={l.title}
              onClick={() => session.setLength(l.value)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button
          type="button"
          className={`icon-btn ${sug.simplify ? 'on' : ''}`}
          title="Simplify (Ctrl+Shift+S)"
          onClick={session.simplify}
          disabled={loading}
        >
          <Icon name="feather" size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${sug.explain ? 'on' : ''}`}
          title="Explain question (Ctrl+Shift+E)"
          onClick={() => void session.explain()}
          disabled={sug.explain?.status === 'loading'}
        >
          <Icon name="help" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="New answer"
          disabled={loading}
          onClick={() => session.regenerate({ simplify: false })}
        >
          <Icon name="refresh" size={16} />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-xs"
          title="Answer what they said last (Ctrl+Shift+Space)"
          onClick={() => session.answerLine()}
        >
          <Icon name="sparkle" size={13} /> Answer
        </button>
      </div>
    </section>
  )
}
