import { PHRASE_GROUPS } from '../lib/phrases'

export function PhrasesPanel({ onCopy }: { onCopy: (text: string) => void }) {
  return (
    <div className="phrases">
      {PHRASE_GROUPS.map((g) => (
        <div className="phrase-group" key={g.title}>
          <div className="phrase-head">
            <b>{g.title}</b>
            <span className="muted small">{g.hint}</span>
          </div>
          {g.phrases.map((p) => (
            <button type="button" className="phrase" key={p.text} onClick={() => onCopy(p.text)} title="Click to copy">
              <span>{p.text}</span>
              <span className="meaning">{p.meaning}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
