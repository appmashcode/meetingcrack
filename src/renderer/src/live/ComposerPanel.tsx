import { useState } from 'react'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { Pronunciation } from './SuggestionCard'

/** Type in Urdu / Roman Urdu / broken English, get a sentence ready to speak. */
export function ComposerPanel({ session, onCopy }: { session: Session; onCopy: (text: string) => void }) {
  const [input, setInput] = useState('')
  const { compose } = session

  const submit = (): void => {
    if (input.trim() && compose.status !== 'loading') void session.runCompose(input)
  }

  return (
    <div className="composer">
      <div className="composer-input">
        <textarea
          rows={2}
          value={input}
          placeholder={`Apni language mein likhein, e.g. "bolo ke 3 din mein kaam ho jayega" → ${session.meetingLanguage()}`}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!input.trim() || compose.status === 'loading'}>
          {compose.status === 'loading' ? <Spinner small /> : <Icon name="translate" size={16} />}
        </button>
      </div>
      {compose.status === 'error' && <p className="msg err">{compose.error}</p>}
      {compose.data && (
        <div className="composer-result">
          <div className="composer-text">
            <p className="answer-text small-answer">{compose.data.text}</p>
            <button type="button" className="icon-btn" title="Copy" onClick={() => onCopy(compose.data!.text)}>
              <Icon name="copy" size={16} />
            </button>
          </div>
          {compose.data.meaning && <p className="meaning">{compose.data.meaning}</p>}
          <Pronunciation tips={compose.data.pronunciation} />
        </div>
      )}
    </div>
  )
}
