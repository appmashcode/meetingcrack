import type { PronunciationTip } from '@shared/types'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { STYLE_OPTIONS } from '../lib/options'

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
        <span className="pron-chip" key={t.word} title="Aise bolein">
          <b>{t.word}</b>
          <span>{t.say}</span>
        </span>
      ))}
    </div>
  )
}

export function SuggestionCard({ session, onCopy }: { session: Session; onCopy: (text: string) => void }) {
  const { suggestions, activeIndex } = session
  const sug = suggestions[activeIndex]

  if (!sug) {
    const listening = session.status === 'listening'
    return (
      <section className="suggestion empty">
        <span className="empty-icon">
          <Icon name="sparkle" size={22} />
        </span>
        <p className="empty-title">{listening ? 'Sun raha hoon…' : 'Listening band hai'}</p>
        <p className="empty-text">
          {listening ? 'Sawal poocha jayega to jawab yahan foran aa jayega.' : 'Setup par ja kar dobara shuru karein.'}
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => session.answerLine()}>
          <Icon name="sparkle" size={14} /> Abhi jawab banao
        </button>
        <span className="kbd-hint">Ctrl + Shift + Space</span>
      </section>
    )
  }

  const loading = sug.status === 'loading'
  const result = sug.result

  return (
    <section className="suggestion">
      <div className="sug-q">
        <div className="q-body">
          <p className="q-text">{sug.question}</p>
          {sug.questionMeaning && <p className="meaning">{sug.questionMeaning}</p>}
        </div>
        {suggestions.length > 1 && (
          <span className="sug-nav">
            <button
              type="button"
              className="icon-btn"
              disabled={activeIndex <= 0}
              onClick={() => session.setActiveIndex(activeIndex - 1)}
              title="Pichla sawal"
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
              title="Agla sawal"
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
              Shuru karein: <b>“{sug.filler}”</b>
            </span>
          </p>
        )}
        {result && (
          <>
            <p className="answer-text">
              {result.answer}
              {loading && <span className="caret" />}
            </p>
            {result.meaning && <p className="meaning answer-meaning">{result.meaning}</p>}
            {sug.extrasLoading && <p className="meaning pending">matlab aa raha hai…</p>}
            <Pronunciation tips={result.pronunciation} />
          </>
        )}
        {sug.status === 'error' && !result && (
          <div className="msg err">
            {sug.error}{' '}
            <button type="button" className="link" onClick={() => session.regenerate()}>
              Dobara try karein
            </button>
          </div>
        )}
      </div>

      {sug.explain && (
        <div className="explain">
          {sug.explain.status === 'loading' && (
            <span className="muted">
              <Spinner small /> Sawal samjha raha hoon…
            </span>
          )}
          {sug.explain.status === 'error' && <span className="msg err">{sug.explain.error}</span>}
          {sug.explain.data && (
            <>
              <p>{sug.explain.data.explanation}</p>
              {sug.explain.data.expectedAnswer && (
                <p className="muted">
                  <b>Kya batana hai:</b> {sug.explain.data.expectedAnswer}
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
        <select
          className="style-select"
          value={sug.style}
          onChange={(e) => session.setStyle(e.target.value as typeof sug.style)}
          title="Answer style"
        >
          {STYLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="spacer" />
        <button
          type="button"
          className={`icon-btn ${sug.simplify ? 'on' : ''}`}
          title="Aasaan banao (Ctrl+Shift+S)"
          onClick={session.simplify}
          disabled={loading}
        >
          <Icon name="feather" size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${sug.explain ? 'on' : ''}`}
          title="Sawal samjhao (Ctrl+Shift+E)"
          onClick={() => void session.explain()}
          disabled={sug.explain?.status === 'loading'}
        >
          <Icon name="help" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Naya jawab"
          disabled={loading}
          onClick={() => session.regenerate({ simplify: false })}
        >
          <Icon name="refresh" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Copy"
          disabled={!result}
          onClick={() => result && onCopy(result.answer)}
        >
          <Icon name="copy" size={16} />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-xs"
          title="Saamne wale ki last baat ka jawab (Ctrl+Shift+Space)"
          onClick={() => session.answerLine()}
        >
          <Icon name="sparkle" size={13} /> Answer
        </button>
      </div>
    </section>
  )
}
