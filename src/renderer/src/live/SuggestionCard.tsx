import { Fragment, useEffect, useMemo, useState } from 'react'
import type { PronunciationTip, Settings } from '@shared/types'
import { dropdownPicks, hasDropdowns, isMultipleChoice, isOrdering, pickedOptions } from '@shared/choice'
import { answerToType, guessAsked, isNoisy, isTypedAnswer, questionNumber, splitAsked } from '@shared/asked'
import { TASK_LABEL, taskKind } from '@shared/task'
import { splitCode } from '@shared/code'
import { factSources, findUnbacked, splitByFlags } from '@shared/factGuard'
import type { Session } from '../hooks/useSession'
import { Icon } from '../components/Icon'
import { Spinner } from '../components/ui'
import { Teleprompter } from './Teleprompter'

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

export function SuggestionCard({
  session,
  settings,
  onSettings
}: {
  session: Session
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
}) {
  const { suggestions, activeIndex } = session
  const sug = suggestions[activeIndex]
  const [prompting, setPrompting] = useState(false)
  // Each answer to say opens the reading guide by itself (when the user wants that); anything to
  // type, pick or copy does not. Another question starts again.
  const autoGuide = !!sug && settings.promptAuto && taskKind(sug.question) === 'spoken'
  useEffect(() => setPrompting(autoGuide), [sug?.id, sug?.view]) // eslint-disable-line react-hooks/exhaustive-deps

  const view = sug?.prepared ? (sug.view ?? 'prepared') : 'fresh'
  // While a noisy pasted question is answered, its "Question: …" line arrives first: it goes to the top.
  const live = splitAsked(sug?.result?.answer ?? '')
  const asked = sug?.asked || live.asked
  const full = !sug ? '' : view === 'prepared' ? sug.prepared!.answer : live.body
  // A test answer: the "Items:" line only helps the AI keep the letters right; it is not shown.
  // The "Output:" line above the output block says what the block already shows.
  const text = !sug
    ? full
    : isMultipleChoice(sug.question)
      ? full.replace(/^\s*Items\s*:.*(\n|$)/im, '').trim()
      : full.replace(/^\s*Output\s*:\s*(\n|$)/i, '')
  const streaming = !!sug && view === 'fresh' && sug.status === 'loading'
  const kind = sug ? taskKind(sug.question) : 'spoken'
  const choice = kind === 'choice'
  // Code and code output are typed in, not said: no fact marks, reading guide or meaning.
  const coding = kind === 'code' || kind === 'output'
  // An answer box on the page: the answer is pasted there, so it gets a Copy button. Code and
  // output come in a block with its own Copy button.
  const typed = kind === 'typed' || (choice && !!sug && isTypedAnswer(sug.question))
  // One dropdown per item: a row per dropdown with what to pick in it. A pick without a number is a
  // choice not seen yet, so the card says how to see the option numbers.
  const picks = choice && !!sug && hasDropdowns(sug.question) ? dropdownPicks(text) : []
  const dropdowns = picks.length >= 2
  const unseen = dropdowns && picks.some((p) => !p.numbered)

  // Details in the answer that the user never wrote down: checked once the answer is complete.
  const sources = useMemo(() => factSources(settings), [settings])
  const theirLines = session.lines
  const flags = useMemo(() => {
    // Test answers are technical, not about the user: step numbers and status codes are not made-up facts.
    if (!sug || !text || streaming || choice || coding || typed) return []
    const heard = theirLines.filter((l) => l.speaker === 'them' && l.text).map((l) => ({ speaker: l.speaker, text: l.text }))
    return findUnbacked(text, sources, sug.question, heard)
  }, [sug, text, streaming, choice, coding, typed, sources, theirLines])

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
          <span className="empty-action">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void session.askScreen()}
              title="Takes a picture of your screen, without this window, and answers the question on it"
            >
              <Icon name="camera" size={14} /> Take screenshot
            </button>
            <span className="kbd-hint">This window stays out of it</span>
          </span>
        </div>
      </section>
    )
  }

  const loading = sug.status === 'loading'
  const result = view === 'fresh' ? sug.result : undefined

  return (
    <section className="suggestion">
      <div className="sug-q">
        <div className="q-body">
          <p className="q-text" title={sug.source ? `Read from the ${sug.source === 'screenshot' ? 'screenshot' : 'pasted text'}:\n${sug.question}` : undefined}>
            {sug.source && (
              <span className="q-source">
                <Icon name={sug.source === 'screenshot' ? 'image' : 'copy'} size={11} />
                {sug.source === 'screenshot' ? 'Screenshot' : 'Pasted'}
              </span>
            )}
            {sug.early && (
              <span className="q-source early" title="The answer was started while the question was still being asked">
                <Icon name="bolt" size={11} />
                Early
              </span>
            )}
            {(sug.source || kind !== 'spoken') && (
              <span className={`q-kind ${kind}`} title="What to do with this answer">
                {TASK_LABEL[kind]}
              </span>
            )}
            {sug.source && questionNumber(sug.question) && <b className="q-number">{questionNumber(sug.question)}</b>}
            {asked || (isNoisy(sug.question) && guessAsked(sug.question)) || sug.question}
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

      {sug.prepared && (
        <div className="ans-views" role="tablist" aria-label="Which answer">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'prepared'}
            className={view === 'prepared' ? 'on' : ''}
            onClick={() => session.showView('prepared')}
            title={`Written before the meeting for: ${sug.prepared.question}`}
          >
            <Icon name="check" size={13} /> Prepared
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'fresh'}
            className={view === 'fresh' ? 'on' : ''}
            onClick={() => session.showView('fresh')}
            title="Written now for the exact question"
          >
            {loading ? <Spinner small /> : <Icon name="sparkle" size={13} />} Written now
          </button>
          {view === 'prepared' && <span className="ans-for">for: {sug.prepared.question}</span>}
        </div>
      )}

      <div className={`answer ${streaming ? 'loading' : ''}`}>
        {view === 'prepared' &&
          (prompting ? (
            <Teleprompter
              text={text}
              wpm={settings.promptWpm}
              onWpm={(promptWpm) => onSettings({ promptWpm })}
              follow={settings.captureMic}
              readLevels={session.readLevels}
              lines={session.lines}
              heard={session.heard}
              onFollow={session.followSpeech}
              auto={settings.promptAuto}
              onAuto={(promptAuto) => onSettings({ promptAuto })}
              onClose={() => setPrompting(false)}
            />
          ) : (
            <AnswerText text={text} flags={flags} />
          ))}
        {loading && !result && view === 'fresh' && (
          <p className="filler">
            <Spinner small />
            <span>
              {isMultipleChoice(sug.question) ? (
                <>Finding the right option…</>
              ) : coding ? (
                <>{kind === 'output' ? 'Working out the output…' : 'Writing the code…'}</>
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
            {isMultipleChoice(sug.question) && !dropdowns && pickedOptions(text).length > 0 && (
              <div className="picked">
                {pickedOptions(text).map((p, i) => (
                  <span key={i} className="picked-chip">
                    <Icon name="check" size={16} />
                    {p.question && <span className="picked-q">{p.question}</span>}
                    {isOrdering(sug.question) && p.letters.length > 1 ? (
                      <>
                        Order <b>{p.letters.join(' → ')}</b>
                      </>
                    ) : (
                      <>
                        Select <b>{p.letters.join(', ')}</b>
                      </>
                    )}
                  </span>
                ))}
              </div>
            )}
            {typed && !loading && text && <CopyAnswer text={choice ? answerToType(text) : text} />}
            {prompting && !streaming ? (
              <Teleprompter
                text={text}
                wpm={settings.promptWpm}
                onWpm={(promptWpm) => onSettings({ promptWpm })}
                follow={settings.captureMic}
                readLevels={session.readLevels}
                lines={session.lines}
                heard={session.heard}
                onFollow={session.followSpeech}
                auto={settings.promptAuto}
                onAuto={(promptAuto) => onSettings({ promptAuto })}
                onClose={() => setPrompting(false)}
              />
            ) : (
              dropdowns ? (
                <DropdownPicks picks={picks} />
              ) : (
                <AnswerText text={text} flags={flags} caret={loading} test={choice || typed} output={kind === 'output'} />
              )
            )}
            {unseen && !loading && (
              <p className="code-note dropdown-hint">
                <Icon name="image" size={12} /> Green: select exactly this option. Grey: not seen yet, pick the option that means this, or open one dropdown and take a screenshot to get its number.
              </p>
            )}
            {result.meaning && <p className="meaning answer-meaning">{result.meaning}</p>}
            {sug.extrasLoading && <p className="meaning pending">loading meaning…</p>}
            <Pronunciation tips={result.pronunciation} />
          </>
        )}
        {flags.length > 0 && (
          <p className="fact-note">
            <Icon name="alert" size={13} />
            <span>
              Not in your details: <b>{[...new Set(flags.map((f) => f.text))].join(', ')}</b>. Say it only if it is true.
            </span>
          </p>
        )}
        {sug.status === 'error' && !result && view === 'fresh' && (
          <div className="msg err">
            {sug.error}{' '}
            <button type="button" className="link" onClick={() => session.regenerate()}>
              Try again
            </button>
          </div>
        )}
      </div>

      {sug.explain && !sug.explain.hidden && (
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
          className={`icon-btn ${prompting ? 'on' : ''}`}
          title={prompting ? 'Close the reading guide' : 'Reading guide: lights up each word as you say it'}
          onClick={() => setPrompting(!prompting)}
          disabled={!text || streaming || choice || coding || typed}
        >
          <Icon name="prompter" size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${sug.simplify ? 'on' : ''}`}
          aria-pressed={sug.simplify}
          title={sug.simplify ? 'Simplify is on. Click to get the full answer back (Ctrl+Shift+S)' : 'Simplify: shorter answer in easier words (Ctrl+Shift+S)'}
          onClick={session.simplify}
          // While a simpler answer is being written, a click still brings the full one back.
          disabled={loading && !(sug.simplify && sug.normalResult)}
        >
          <Icon name="feather" size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${sug.explain && !sug.explain.hidden ? 'on' : ''}`}
          aria-pressed={!!sug.explain && !sug.explain.hidden}
          title={sug.explain && !sug.explain.hidden ? 'Close the explanation (Ctrl+Shift+E)' : 'Explain the question in your own language (Ctrl+Shift+E)'}
          onClick={() => void session.explain()}
          disabled={sug.explain?.status === 'loading'}
        >
          <Icon name="help" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="New answer: writes this answer again"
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

/** What to pick in each dropdown: its letter and item, then the choice, highlighted when it is one shown on the page. */
function DropdownPicks({ picks }: { picks: ReturnType<typeof dropdownPicks> }) {
  return (
    <div className="dropdown-picks">
      {picks.map((p) => (
        <div key={p.letter + p.item} className="dd-row">
          <span className="dd-letter">{p.letter}</span>
          <span className="dd-item">{p.item}</span>
          <Icon name="right" size={14} />
          <span className={`dd-pick${p.numbered ? ' exact' : ''}`}>{p.pick}</span>
        </div>
      ))}
    </div>
  )
}

/** For an answer box on the page: copies the answer, then says how to paste it. */
function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => setCopied(false), [text])
  return (
    <div className="copy-answer">
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => {
          void window.api.copy(text)
          setCopied(true)
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy answer'}
      </button>
      <span className="copy-hint">
        {copied ? 'Click the answer box on the page and press Ctrl+V.' : 'Then paste it into the answer box.'}
      </span>
    </div>
  )
}

/** A code block with its language and a Copy button. */
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="code-answer">
      <div className="code-head">
        <span>{/^(text|output|plaintext|console)$/i.test(lang) ? 'Output' : lang || 'code'}</span>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() => {
            void window.api.copy(code)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} size={13} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

/** The answer, with details the user never wrote down marked so they are checked before saying them. */
function AnswerText({
  text,
  flags,
  caret,
  test,
  output
}: {
  text: string
  flags: ReturnType<typeof findUnbacked>
  caret?: boolean
  /** A test answer (an option or an order): read, not said, so smaller, line by line. */
  test?: boolean
  /** The answer to a code output question: its block is the output, whatever the model named it. */
  output?: boolean
}) {
  // An answer with code: words as small notes, code as code.
  if (text.includes('```')) {
    return (
      <div className="answer-code">
        {splitCode(text).map((p, i) =>
          p.code ? <CodeBlock key={i} lang={output ? 'output' : p.lang} code={p.text} /> : <p key={i} className="code-note">{p.text}</p>
        )}
        {caret && <span className="caret" />}
      </div>
    )
  }
  return (
    <p className={`answer-text${test ? ' test' : ''}`}>
      {splitByFlags(text, flags).map((p, i) =>
        p.flag ? (
          <mark key={i} className="fact-flag" title="This is not in your details. Check it before you say it.">
            {p.text}
          </mark>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        )
      )}
      {caret && <span className="caret" />}
    </p>
  )
}
