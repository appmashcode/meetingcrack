import { useEffect, useMemo, useRef, useState } from 'react'
import { WPM_RANGE } from '@shared/defaults'
import type { Levels, LiveLine } from '../hooks/useSession'
import { Icon } from '../components/Icon'

const norm = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** How long one word stays lit: longer at the end of a sentence, a little longer for long words. */
function wordMs(word: string, wpm: number): number {
  const base = 60_000 / wpm
  if (/[.!?]["”']?$/.test(word)) return base * 1.8
  if (/[,;:]$/.test(word)) return base * 1.3
  return word.length > 8 ? base * 1.2 : base
}

/**
 * Where the user is in the answer, from what they just said: the last few words they spoke,
 * found in the answer near the current place. -1 when they cannot be found.
 */
export function placeFromSpeech(answer: string[], spoken: string, from: number): number {
  const said = spoken.split(/\s+/).map(norm).filter(Boolean)
  if (!said.length) return -1
  const words = answer.map(norm)
  // Try the last 3 spoken words, then 2, then 1 (a long distinctive word only).
  for (let n = Math.min(3, said.length); n >= 1; n--) {
    const tail = said.slice(-n)
    if (n === 1 && tail[0].length < 5) break
    // Near the current place only: the same few words further on are not where the user is.
    for (let i = Math.max(0, from - 4); i <= Math.min(words.length - n, from + 25); i++) {
      if (tail.every((w, k) => words[i + k] === w)) return i + n
    }
  }
  return -1
}

/**
 * The reading guide: the answer's words light up one after another at speaking speed, so the
 * eyes never lose the place. With the microphone on it moves only while the user is talking, and
 * what Whisper hears them say, about every second, puts it on the word they are on.
 */
export function Teleprompter({
  text,
  wpm,
  onWpm,
  follow,
  readLevels,
  lines,
  heard,
  onFollow,
  auto,
  onAuto,
  onClose
}: {
  text: string
  wpm: number
  onWpm: (wpm: number) => void
  /** Move with the user's voice (needs the microphone). */
  follow: boolean
  readLevels: () => Levels
  lines: LiveLine[]
  /** What Whisper heard the user say in the last seconds, while following. */
  heard?: { text: string; at: number } | null
  /** Asks the session to read the user's speech every second (and gives the words coming next). */
  onFollow?: (on: boolean, hint?: string) => void
  /** The guide opens by itself on every answer to say. */
  auto: boolean
  onAuto: (auto: boolean) => void
  onClose: () => void
}) {
  const parts = useMemo(() => text.split(/(\s+)/).filter((p) => p !== ''), [text])
  const wordList = useMemo(() => parts.filter((p) => !/^\s+$/.test(p)), [parts])
  const [pos, setPos] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [byVoice, setByVoice] = useState(follow)
  const posRef = useRef(0)
  const spent = useRef(0)
  const lastVoice = useRef(0)
  const startedAt = useRef(Date.now())
  const currentRef = useRef<HTMLSpanElement>(null)
  // The user's own pace, measured from where Whisper heard them a moment apart: between two
  // hearings the guide moves at that pace, not at the set speed, so it glides instead of jumping.
  const heardMark = useRef<{ pos: number; time: number } | null>(null)
  const livePace = useRef(0)
  posRef.current = pos

  // A new answer starts from the top.
  useEffect(() => {
    setPos(0)
    spent.current = 0
    startedAt.current = Date.now()
    heardMark.current = null
    livePace.current = 0
  }, [text])

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const dt = now - last
      last = now
      if (byVoice) {
        // Moves only while the user is talking (and for a breath after), like a person following along.
        if (readLevels().youSpeaking) lastVoice.current = now
        if (now - lastVoice.current > 450) return
      }
      const i = posRef.current
      if (i >= wordList.length) return
      // Heard a moment ago: the user's pace, and never far past the last word heard (a wrong
      // guess that runs ahead could not be pulled back).
      const mark = heardMark.current
      const recent = byVoice && mark && Date.now() - mark.time < 4000
      if (recent && i >= mark.pos + 10) return
      spent.current += dt
      // Once measured, the user's pace holds while they keep talking, also when Whisper is busy
      // for a moment (it reads each finished sentence first).
      if (spent.current >= wordMs(wordList[i], byVoice && livePace.current ? livePace.current : wpm)) {
        spent.current = 0
        setPos(i + 1)
      }
    }, 50)
    return () => clearInterval(timer)
  }, [playing, byVoice, wpm, wordList, readLevels])

  // What the user was heard saying puts the guide on the right word.
  const lastLine = [...lines].reverse().find((l) => l.speaker === 'you' && l.text && l.ts >= startedAt.current)
  useEffect(() => {
    if (!byVoice || !lastLine) return
    const at = placeFromSpeech(wordList, lastLine.text, posRef.current)
    if (at >= 0 && at > posRef.current - 3) {
      spent.current = 0
      setPos(at)
    }
  }, [lastLine?.id, lastLine?.text, byVoice, wordList])

  // Word by word: while following the voice, the session reads the user's speech about every
  // second; off when paused, finished or closed. Whisper gets the words already said, never the
  // ones coming next: given those, it wrote them out before they were spoken.
  const following = byVoice && playing && pos < wordList.length
  useEffect(() => {
    if (!onFollow) return
    onFollow(following, following ? wordList.slice(Math.max(0, pos - 25), pos).join(' ') : '')
  }, [onFollow, following, pos, wordList])
  useEffect(() => () => onFollow?.(false), [onFollow])

  useEffect(() => {
    if (!byVoice || !heard || heard.at < startedAt.current) return
    // A little behind the guide too: it may have run ahead of the user.
    const at = placeFromSpeech(wordList, heard.text, Math.max(0, posRef.current - 10))
    if (at < 0) return
    const mark = heardMark.current
    const now = Date.now()
    if (mark && at > mark.pos && now - mark.time > 400 && now - mark.time < 6000) {
      const measured = Math.min(260, Math.max(70, (at - mark.pos) / ((now - mark.time) / 60_000)))
      livePace.current = livePace.current ? livePace.current * 0.5 + measured * 0.5 : measured
    }
    heardMark.current = { pos: at, time: now }
    spent.current = 0
    setPos(at)
  }, [heard, byVoice, wordList])

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [pos])

  const done = pos >= wordList.length
  let index = -1
  return (
    <div className="prompter">
      <p className="answer-text prompter-text">
        {parts.map((p, k) => {
          if (/^\s+$/.test(p)) return p
          index++
          const i = index
          const cls = i < pos ? 'read' : i === pos ? 'now' : ''
          return (
            <span
              key={k}
              ref={i === pos ? currentRef : undefined}
              className={`pw ${cls}`}
              onClick={() => {
                spent.current = 0
                setPos(i)
              }}
            >
              {p}
            </span>
          )
        })}
      </p>
      <div className="prompter-bar">
        <button
          type="button"
          className="icon-btn"
          title={done ? 'From the start' : playing ? 'Pause' : 'Go on'}
          onClick={() => {
            if (done) {
              setPos(0)
              setPlaying(true)
            } else setPlaying(!playing)
          }}
        >
          <Icon name={done ? 'refresh' : playing ? 'pause' : 'play'} size={15} />
        </button>
        <span className="prompter-speed" title="Speaking speed, words a minute">
          <button type="button" className="icon-btn" disabled={wpm <= WPM_RANGE.min} onClick={() => onWpm(wpm - WPM_RANGE.step)} aria-label="Slower" title="Slower: fewer words a minute">
            <Icon name="minus" size={14} />
          </button>
          <b>{wpm}</b>
          <span>words/min</span>
          <button type="button" className="icon-btn" disabled={wpm >= WPM_RANGE.max} onClick={() => onWpm(wpm + WPM_RANGE.step)} aria-label="Faster" title="Faster: more words a minute">
            <Icon name="plus" size={14} />
          </button>
        </span>
        {follow && (
          <button
            type="button"
            className={`prompter-voice${byVoice ? ' on' : ''}`}
            onClick={() => setByVoice(!byVoice)}
            title={byVoice ? 'Moves while you speak. Click to move by time instead' : 'Moves by time. Click to follow your voice'}
          >
            <Icon name="mic" size={13} /> {byVoice ? 'Follows your voice' : 'By time'}
          </button>
        )}
        <span className="spacer" />
        <label className="prompter-auto" title="Open the reading guide by itself on every answer to say">
          <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
          Opens by itself
        </label>
        <button type="button" className="icon-btn" title="Close the reading guide" onClick={onClose}>
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  )
}
