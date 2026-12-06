import type { PronunciationTip } from '@shared/types'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Segmented, Spinner } from '../components/ui'
import { LENGTH_OPTIONS, STYLE_OPTIONS } from '../lib/options'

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
        <div className="sug-head">
          <span className="sug-title">
            <Icon name="sparkle" size={16} /> Suggested Answer
          </span>
        </div>
        <p className="empty-text">
          {listening
            ? 'Jab aap se koi sawal poocha jayega, jawab yahan aa jayega.'
            : 'Listening band hai.'}
        </p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => session.answerLine()}>
          <Icon name="sparkle" size={14} /> Last baat ka jawab banao
        </button>
      </section>
    )
  }

  const loading = sug.status === 'loading'
  const result = sug.result

  return (
    <section className="suggestion">
      <div className="sug-head">
        <span className="sug-title">
          <Icon name="sparkle" size={16} /> Suggested Answer
          {sug.language && sug.language !== 'English' && <span className="lang-badge">{sug.language}</span>}
        </span>
        {suggestions.length > 1 && (
          <span className="sug-nav">
            <button
              type="button"
              className="icon-btn"
              disabled={activeIndex <= 0}
              onClick={() => session.setActiveIndex(activeIndex - 1)}
              title="Pichla"
            >
              <Icon name="left" size={16} />
            </button>
            <span className="muted small">
              {activeIndex + 1}/{suggestions.length}
            </span>
            <button
              type="button"
              className="icon-btn"
              disabled={activeIndex >= suggestions.length - 1}
              onClick={() => session.setActiveIndex(activeIndex + 1)}
              title="Agla"
            >
              <Icon name="right" size={16} />
            </button>
          </span>
        )}
      </div>

      <div className="question">
        <span className="q-label">Q</span>
        <div>
          <p>{sug.question}</p>
          {sug.questionMeaning && <p className="meaning">{sug.questionMeaning}</p>}
        </div>
      </div>

      <div className={`answer-box ${loading ? 'loading' : ''}`}>
        {loading && !result && (
          <div className="filler">
            <Spinner small />
            <span>
              Shuru karein: <b>“{sug.filler}”</b>
            </span>
          </div>
        )}
        {result && (
          <>
            <p className="answer-text">
              {result.answer}
              {loading && <span className="caret" />}
            </p>
            {result.meaning && <p className="meaning">{result.meaning}</p>}
            {sug.extrasLoading && <p className="meaning pending">Matlab aa raha hai…</p>}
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

      <div className="controls">
        <Segmented size="sm" value={sug.length} options={LENGTH_OPTIONS} onChange={session.setLength} />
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
          className="icon-btn"
          title="Copy"
          disabled={!result}
          onClick={() => result && onCopy(result.answer)}
        >
          <Icon name="copy" size={16} />
        </button>
        <button type="button" className="icon-btn" title="Naya jawab" disabled={loading} onClick={() => session.regenerate({ simplify: false })}>
          <Icon name="refresh" size={16} />
        </button>
      </div>

      <div className="action-row">
        <button type="button" className={`action ${sug.simplify ? 'active' : ''}`} onClick={session.simplify} disabled={loading}>
          <Icon name="sparkle" size={15} /> Simplify
        </button>
        <button
          type="button"
          className="action"
          onClick={() => void session.explain()}
          disabled={sug.explain?.status === 'loading'}
        >
          <Icon name="chat" size={15} /> Explain Question
        </button>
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
    </section>
  )
}
