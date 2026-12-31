import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AnswerLength,
  AnswerResult,
  ApiResult,
  AnswerStyle,
  ComposeResult,
  ExplainResult,
  HistoryItem,
  MeetingRecord,
  PreparedAnswer,
  Settings,
  Speaker,
  SummaryResult,
  TranscriptLine
} from '@shared/types'
import { AudioCapture, getMicStream, getSystemAudioStream } from '../audio/capture'
import { isMultipleChoice } from '@shared/choice'
import { splitAsked } from '@shared/asked'
import { taskKind } from '@shared/task'
import { matchPrepared } from '@shared/match'
import { isStale, prepBasis } from '@shared/prepBasis'
import { shownAnswer } from '../lib/answer'
import { buildNotes, notesName } from '../lib/notes'
import { MODE_INFO } from '../lib/options'
import { randomFiller } from '../lib/phrases'

export type SessionStatus = 'idle' | 'starting' | 'listening' | 'paused' | 'stopped'

export interface LiveLine extends TranscriptLine {
  pending?: boolean
}

export interface Suggestion {
  id: string
  lineId?: string
  question: string
  questionMeaning?: string
  /** Set when the question was pasted in rather than heard. */
  source?: 'pasted' | 'screenshot'
  language: string
  length: AnswerLength
  style: AnswerStyle
  simplify: boolean
  filler: string
  status: 'loading' | 'done' | 'error'
  result?: AnswerResult
  extrasLoading?: boolean
  error?: string
  /** The explanation of the question; `hidden` when the user closed it (kept to show again at once). */
  explain?: { status: 'loading' | 'done' | 'error'; data?: ExplainResult; error?: string; hidden?: boolean }
  /** The full answer from before Simplify, brought back at once when Simplify is turned off. */
  normalResult?: AnswerResult
  /** An answer written before the meeting for a question like this one: shown at once. */
  prepared?: PreparedAnswer
  /** Which answer the card shows when there is a prepared one: it, or the one written now. */
  view?: 'prepared' | 'fresh'
  /** The answer was started while the other person was still finishing the question. */
  early?: boolean
  /** The question the AI found in a pasted or screenshot text (that text has much around it). */
  asked?: string
}

/** An answer started from a question that was still being spoken. */
interface EarlyAnswer {
  token: string
  question: string
  language: string
  text: string
  promise: Promise<ApiResult<{ answer: string }>>
}

/** Stream owner of an early answer that no card has taken yet. */
const EARLY = '#early'

const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

/**
 * True when the finished question is the one the early answer was started for: the same words,
 * give or take two (Whisper may add or drop a word once it hears the end).
 */
export function sameQuestion(early: string, final: string): boolean {
  const a = words(early)
  const b = words(final)
  if (!a.length || !b.length) return false
  if (Math.abs(a.length - b.length) > 2) return false
  const inB = new Set(b)
  const inA = new Set(a)
  const shared = a.filter((w) => inB.has(w)).length / a.length
  const covered = b.filter((w) => inA.has(w)).length / b.length
  return shared >= 0.9 && covered >= 0.85
}

export interface AsyncState<T> {
  status: 'idle' | 'loading' | 'done' | 'error'
  data?: T
  error?: string
}

export interface Toast {
  id: string
  message: string
  /** An optional button on the toast, e.g. "Open" for the saved notes. */
  action?: { label: string; run: () => void }
}

export interface Levels {
  them: number
  you: number
  themSpeaking: boolean
  youSpeaking: boolean
}

const uid = (): string => Math.random().toString(36).slice(2, 10)
const HISTORY_LINES = 30
const TURN_GAP_MS = 6000

const QUESTION_START =
  /^((so|and|okay|ok|alright|right|well|now|great|cool|nice|perfect|thanks|thank you),?\s+)*(what|why|how|when|where|who|whom|whose|which|can you|could you|would you|will you|do you|did you|does|are you|were you|have you|has|had you|is there|is it|are there|should|tell me|tell us|walk me|walk us|explain|describe|share|give me|give us|talk about|let'?s talk|i'?d like to (know|hear|understand)|i would like to (know|hear|understand)|i want(ed)? to (know|hear|ask|understand)|i was wondering|i'?m wondering|i'?m curious|please (tell|explain|describe|share|walk)|help me understand|let me know|any questions|what about|how about)\b/

/**
 * Instant local check so an answer can start right after transcription,
 * without waiting for the AI to classify the line.
 */
export function looksLikeQuestion(text: string): boolean {
  const t = text.trim().toLowerCase()
  return /[?？؟]\s*$/.test(t) || QUESTION_START.test(t)
}

/** True when a line mostly repeats what the other person said in the last few seconds. */
function isEcho(text: string, lines: LiveLine[], at: number): boolean {
  const mine = words(text)
  if (!mine.length) return false
  return lines.some((l) => {
    if (l.speaker !== 'them' || !l.text || Math.abs(at - l.ts) > 15_000) return false
    const theirs = new Set(words(l.text))
    return mine.filter((w) => theirs.has(w)).length / mine.length >= 0.7
  })
}

/** Languages the user already understands, so translating them adds nothing. */
function understands(native: string, spoken: string): boolean {
  const lang = spoken.toLowerCase()
  if (!lang) return false
  if (native === 'Roman Urdu' || native === 'Urdu' || native === 'Hindi') {
    return lang === 'urdu' || lang === 'hindi'
  }
  return lang === native.toLowerCase()
}

/** Prepared answers that still match the details: an out-of-date one is not shown in the meeting. */
function currentPrepared(s: Settings): PreparedAnswer[] {
  const basis = prepBasis(s)
  return s.prepared[s.mode].filter((p) => !isStale(p, basis))
}

export function useSession(
  settings: Settings,
  updateSettings: (patch: Partial<Settings>) => void,
  flushSettings: () => Promise<void>
) {
  const [status, setStatusState] = useState<SessionStatus>('idle')
  const [lines, setLinesState] = useState<LiveLine[]>([])
  const [suggestions, setSuggestionsState] = useState<Suggestion[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [compose, setCompose] = useState<AsyncState<ComposeResult>>({ status: 'idle' })
  const [summary, setSummary] = useState<AsyncState<SummaryResult>>({ status: 'idle' })
  const [toasts, setToasts] = useState<Toast[]>([])
  const [notesPath, setNotesPath] = useState<string | null>(null)
  const notesPathRef = useRef<string | null>(null)
  // Streamed answer pieces waiting for the next screen frame, by suggestion id.
  const pendingDeltas = useRef(new Map<string, string>())
  const startedAtRef = useRef(Date.now())

  const statusRef = useRef<SessionStatus>('idle')
  const onProgressRef = useRef<(wav: ArrayBuffer) => Promise<void>>(async () => undefined)
  const linesRef = useRef<LiveLine[]>([])
  const suggestionsRef = useRef<Suggestion[]>([])
  const activeRef = useRef(-1)
  const settingsRef = useRef(settings)
  const capturesRef = useRef<Partial<Record<Speaker, AudioCapture>>>({})
  const levelsRef = useRef<Levels>({ them: 0, you: 0, themSpeaking: false, youSpeaking: false })
  const answerTokens = useRef(new Map<string, string>())
  const streamOwners = useRef(new Map<string, string>())
  const lastToast = useRef<{ message: string; at: number }>({ message: '', at: 0 })
  const earlyRef = useRef<EarlyAnswer | null>(null)
  const partialRef = useRef<ReturnType<typeof window.api.transcribe> | null>(null) // reading of the last short pause
  // Names this meeting in the history; a new one for every Start.
  const meetingIdRef = useRef('')

  settingsRef.current = settings

  // ---------- small state helpers that keep refs and React state in sync ----------
  const setStatus = useCallback((s: SessionStatus) => {
    statusRef.current = s
    setStatusState(s)
  }, [])

  const setLines = useCallback((fn: (prev: LiveLine[]) => LiveLine[]) => {
    linesRef.current = fn(linesRef.current)
    setLinesState(linesRef.current)
  }, [])

  const patchLine = useCallback(
    (id: string, patch: Partial<LiveLine>) =>
      setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l))),
    [setLines]
  )

  const setSuggestions = useCallback((fn: (prev: Suggestion[]) => Suggestion[]) => {
    suggestionsRef.current = fn(suggestionsRef.current)
    setSuggestionsState(suggestionsRef.current)
  }, [])

  const patchSuggestion = useCallback(
    (id: string, patch: Partial<Suggestion>) =>
      setSuggestions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s))),
    [setSuggestions]
  )

  const setActive = useCallback((i: number) => {
    activeRef.current = i
    setActiveIndex(i)
  }, [])

  /** Shows a short message; returns its id so it can be taken away early. */
  const toast = useCallback((message: string, action?: Toast['action']): string | undefined => {
    const now = Date.now()
    // Rate-limit errors can fire for every utterance; show each message once in a while.
    if (lastToast.current.message === message && now - lastToast.current.at < 8000) return
    lastToast.current = { message, at: now }
    const id = uid()
    setToasts((prev) => [...prev.slice(-2), { id, message, action }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), action ? 12000 : 7000)
    return id
  }, [])

  // Tell the user when a used-up Groq account was swapped for another.
  useEffect(() => window.api.onAccountsChanged((d) => d.message && toast(d.message)), [toast])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  // ---------- conversation helpers ----------
  const history = useCallback((beforeId?: string): HistoryItem[] => {
    let list = linesRef.current.filter((l) => l.text)
    if (beforeId) {
      const idx = list.findIndex((l) => l.id === beforeId)
      if (idx >= 0) list = list.slice(0, idx)
    }
    return list.slice(-HISTORY_LINES).map((l) => ({ speaker: l.speaker, text: l.text }))
  }, [])

  /** Forced meeting language, or the language the other person has used most recently. */
  const meetingLanguage = useCallback((): string => {
    const forced = settingsRef.current.meetingLanguage
    if (forced && forced !== 'auto') return forced
    const recent = linesRef.current.filter((l) => l.speaker === 'them' && l.language).slice(-8)
    const counts = new Map<string, number>()
    for (const l of recent) counts.set(l.language, (counts.get(l.language) ?? 0) + 1)
    let best = 'English'
    let max = 0
    for (const [lang, n] of counts) {
      if (n > max) {
        best = lang
        max = n
      }
    }
    return best
  }, [])

  // ---------- answers ----------
  const runAnswer = useCallback(
    async (id: string, early?: EarlyAnswer) => {
      const sug = suggestionsRef.current.find((s) => s.id === id)
      if (!sug) return
      const token = early?.token ?? uid()
      // Stop the answer this one replaces, so it stops using the Groq limit.
      const previous = answerTokens.current.get(id)
      if (previous && streamOwners.current.has(previous)) void window.api.cancelAnswer(previous)
      answerTokens.current.set(id, token)
      streamOwners.current.set(token, id)
      pendingDeltas.current.delete(id) // pieces of the answer this one replaces
      // An early answer already has its first words: they show at once and the rest streams on.
      patchSuggestion(id, {
        status: 'loading',
        error: undefined,
        result: early?.text ? { answer: early.text, meaning: '', pronunciation: [] } : undefined,
        extrasLoading: false
      })
      const res = await (early?.promise ??
        window.api.answer({
          streamId: token,
          question: sug.question,
          language: sug.language,
          history: history(sug.lineId),
          length: sug.length,
          style: sug.style,
          simplify: sug.simplify
        }))
      streamOwners.current.delete(token)
      if (answerTokens.current.get(id) !== token) return // a newer request replaced this one
      // The full answer is set below: pieces still waiting for a frame would repeat its end.
      pendingDeltas.current.delete(id)
      if (!res.ok) {
        patchSuggestion(id, { status: 'error', error: res.error })
        toast(res.error)
        return
      }
      // A noisy pasted question: its "Question: …" line goes to the top of the card.
      const { asked, body: answer } = splitAsked(res.data.answer)
      // Code is typed in and a test answer is picked, not said: neither needs meaning or pronunciation.
      // A typed answer is pasted into the page, so it needs no pronunciation either.
      const code = taskKind(sug.question) !== 'spoken'
      patchSuggestion(id, {
        status: 'done',
        result: { answer, meaning: '', pronunciation: [] },
        extrasLoading: !code,
        ...(asked ? { asked } : {})
      })
      if (code) return
      // Meaning and pronunciation come second, so they never delay the answer itself.
      const extras = await window.api.answerExtras({ answer, language: sug.language })
      if (answerTokens.current.get(id) !== token) return
      patchSuggestion(id, {
        extrasLoading: false,
        ...(extras.ok ? { result: { answer, ...extras.data } } : {})
      })
    },
    [history, patchSuggestion, toast]
  )

  // Streamed answer pieces arrive here. Pieces that arrive within one screen frame are added
  // together, so a fast stream redraws at most once per frame instead of once per word.
  useEffect(() => {
    const pending = pendingDeltas.current
    let frame = 0
    const flush = (): void => {
      frame = 0
      const add = new Map(pending)
      pending.clear()
      setSuggestions((prev) =>
        prev.map((s) =>
          add.has(s.id)
            ? { ...s, result: { answer: (s.result?.answer ?? '') + add.get(s.id), meaning: '', pronunciation: [] } }
            : s
        )
      )
    }
    const off = window.api.onAnswerDelta(({ streamId, text }) => {
      const id = streamOwners.current.get(streamId)
      if (id === EARLY) {
        // No card yet: keep the words until the question is finished and a card takes them.
        if (earlyRef.current?.token === streamId) earlyRef.current.text += text
        return
      }
      if (!id || answerTokens.current.get(id) !== streamId) return
      pending.set(id, (pending.get(id) ?? '') + text)
      if (!frame) frame = requestAnimationFrame(flush)
    })
    return () => {
      off()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [setSuggestions])

  const createSuggestion = useCallback(
    (
      question: string,
      language: string,
      lineId?: string,
      questionMeaning?: string,
      source?: Suggestion['source'],
      early?: EarlyAnswer
    ): string => {
      const s = settingsRef.current
      // A question answered before the meeting shows that answer at once; a fresh one is still written.
      // A prepared answer is something to say: only for a spoken question.
      const prepared = taskKind(question) !== 'spoken' ? null : matchPrepared(question, currentPrepared(s))
      const sug: Suggestion = {
        id: uid(),
        lineId,
        question,
        questionMeaning,
        source,
        language,
        length: s.answerLength,
        style: s.answerStyle,
        simplify: false,
        filler: randomFiller(language),
        status: 'loading',
        prepared: prepared ?? undefined,
        view: prepared ? 'prepared' : undefined,
        early: !!early
      }
      setSuggestions((prev) => [...prev, sug])
      setActive(suggestionsRef.current.length - 1)
      void runAnswer(sug.id, early)
      return sug.id
    },
    [runAnswer, setActive, setSuggestions]
  )

  /** Answers a transcript line (default: what the other person said last). */
  const answerLine = useCallback(
    (lineId?: string): string | null => {
      const all = linesRef.current.filter((l) => l.text)
      let line: LiveLine | undefined
      let question = ''
      if (lineId) {
        line = all.find((l) => l.id === lineId)
        question = line?.question || line?.text || ''
      } else {
        // Join everything the other person said since the user last spoke (max 3 lines),
        // because a question is often split across pauses.
        const lastYou = all.map((l) => l.speaker).lastIndexOf('you')
        const theirs = all.slice(lastYou + 1).filter((l) => l.speaker === 'them').slice(-3)
        line = theirs[theirs.length - 1] ?? [...all].reverse().find((l) => l.speaker === 'them')
        if (line?.question) question = line.question
        else question = (theirs.length ? theirs : line ? [line] : []).map((l) => l.text).join(' ')
      }
      if (!line || !question) {
        toast('The other person has not said anything yet.')
        return null
      }
      const existing = suggestionsRef.current.findIndex((s) => s.lineId === line!.id)
      if (existing >= 0) {
        setActive(existing)
        return suggestionsRef.current[existing].id
      }
      return createSuggestion(question, line.language || meetingLanguage(), line.id, line.translation)
    },
    [createSuggestion, meetingLanguage, setActive, toast]
  )

  // ---------- pasted questions ----------
  /** Answers a question that was pasted (copied from chat, a test page, an email…). */
  const askText = useCallback(
    (text: string, source: Suggestion['source'] = 'pasted'): string | null => {
      const question = text.replace(/\s+\n/g, '\n').trim().slice(0, 4000)
      if (!question) return null
      return createSuggestion(question, meetingLanguage(), undefined, undefined, source)
    },
    [createSuggestion, meetingLanguage]
  )

  /** Reads a screenshot with Windows' own OCR (offline, under a second), then answers it. */
  const askImage = useCallback(
    async (pngBase64: string): Promise<void> => {
      const reading = toast('Reading the screenshot…')
      const res = await window.api.readImageText(pngBase64)
      if (reading) setToasts((prev) => prev.filter((t) => t.id !== reading))
      if (!res.ok) {
        toast(res.error)
        return
      }
      if (!res.data.text.trim()) {
        toast('No text found in the screenshot. Try a closer, clearer one.')
        return
      }
      askText(res.data.text, 'screenshot')
    },
    [askText, toast]
  )

  /** The Screenshot button: takes one of the screen (without this window) and answers it, as if pasted. */
  const askScreen = useCallback(async (): Promise<void> => {
    const shot = await window.api.captureScreen()
    if (!shot.ok) {
      toast(shot.error)
      return
    }
    await askImage(shot.data.png)
  }, [askImage, toast])

  /** Ctrl+Shift+V or the Paste button: answers whatever was copied last, text or screenshot. */
  const askClipboard = useCallback(async (): Promise<void> => {
    const clip = await window.api.readClipboard()
    if (clip.kind === 'image') return askImage(clip.png)
    if (clip.kind === 'text') {
      askText(clip.text)
      return
    }
    toast('Copy a question or take a screenshot (Win + Shift + S) first.')
  }, [askImage, askText, toast])

  const activeSuggestion = (): Suggestion | undefined => suggestionsRef.current[activeRef.current]

  const regenerate = useCallback(
    (changes: Partial<Pick<Suggestion, 'length' | 'style' | 'simplify'>> = {}) => {
      const sug = activeSuggestion()
      if (!sug) return
      // Simplify keeps the full answer, so turning it off brings that back without asking again.
      const keep =
        changes.simplify === true && !sug.simplify && sug.status === 'done' && sug.result
          ? { normalResult: sug.normalResult ?? sug.result }
          : { normalResult: undefined }
      // Asking for a new answer means the one written now, not the prepared one.
      patchSuggestion(sug.id, { ...changes, ...keep, ...(sug.prepared ? { view: 'fresh' as const } : {}) })
      void runAnswer(sug.id)
    },
    [patchSuggestion, runAnswer]
  )

  /** Stops the answer being written for a card, so it cannot replace what the card shows now. */
  const stopAnswer = (id: string): void => {
    const token = answerTokens.current.get(id)
    if (!token) return
    if (streamOwners.current.has(token)) void window.api.cancelAnswer(token)
    streamOwners.current.delete(token)
    answerTokens.current.delete(id)
    pendingDeltas.current.delete(id)
  }

  /** Shows the prepared answer or the one written now, on a card that has both. */
  const showView = useCallback(
    (view: 'prepared' | 'fresh') => {
      const sug = activeSuggestion()
      if (sug?.prepared) patchSuggestion(sug.id, { view })
    },
    [patchSuggestion]
  )

  const setLength = useCallback(
    (length: AnswerLength) => {
      updateSettings({ answerLength: length })
      regenerate({ length, simplify: false })
    },
    [regenerate, updateSettings]
  )

  const setStyle = useCallback(
    (style: AnswerStyle) => {
      updateSettings({ answerStyle: style })
      regenerate({ style, simplify: false })
    },
    [regenerate, updateSettings]
  )

  /** Simplify turns on and off: off brings the full answer back at once. */
  const simplify = useCallback(() => {
    const sug = activeSuggestion()
    if (!sug) return
    if (!sug.simplify) return regenerate({ simplify: true })
    if (sug.normalResult) {
      stopAnswer(sug.id)
      patchSuggestion(sug.id, {
        simplify: false,
        result: sug.normalResult,
        normalResult: undefined,
        status: 'done',
        error: undefined,
        extrasLoading: false
      })
      return
    }
    regenerate({ simplify: false })
  }, [regenerate, patchSuggestion])

  /** Explain opens and closes: closing hides it, opening again shows the same one at once. */
  const explain = useCallback(async () => {
    let sug = activeSuggestion()
    if (!sug) {
      const id = answerLine()
      sug = suggestionsRef.current.find((s) => s.id === id)
      if (!sug) return
    }
    const id = sug.id
    const shown = sug.explain
    if (shown?.status === 'loading') return
    if (shown && !shown.hidden) {
      patchSuggestion(id, { explain: { ...shown, hidden: true } })
      return
    }
    if (shown?.status === 'done') {
      patchSuggestion(id, { explain: { ...shown, hidden: false } })
      return
    }
    patchSuggestion(id, { explain: { status: 'loading' } })
    const res = await window.api.explain({
      question: sug.question,
      language: sug.language,
      history: history(sug.lineId)
    })
    patchSuggestion(
      id,
      res.ok
        ? { explain: { status: 'done', data: res.data } }
        : { explain: { status: 'error', error: res.error } }
    )
  }, [answerLine, history, patchSuggestion])

  // ---------- transcript pipeline ----------
  /** This line plus the other person's earlier lines in the same turn (a question split by pauses). */
  const turnText = useCallback((line: LiveLine): string => {
    const all = linesRef.current.filter((l) => l.text)
    const idx = all.findIndex((l) => l.id === line.id)
    return joinTurn(line.text, line.ts, idx >= 0 ? all.slice(0, idx) : all)
  }, [])

  /** `text` (said at `ts`) with the other person's unanswered lines just before it. */
  const joinTurn = (text: string, ts: number, before: LiveLine[]): string => {
    const parts = [text]
    let prevTs = ts
    for (let i = before.length - 1; i >= 0 && parts.length < 3; i--) {
      const l = before[i]
      if (l.speaker !== 'them' || prevTs - l.ts > TURN_GAP_MS) break
      if (suggestionsRef.current.some((s) => s.lineId === l.id)) break // already answered
      parts.unshift(l.text)
      prevTs = l.ts
    }
    return parts.join(' ')
  }

  /** Stops an early answer that no card took (the question turned out different). */
  const dropEarly = useCallback(() => {
    const early = earlyRef.current
    if (!early) return
    earlyRef.current = null
    if (streamOwners.current.get(early.token) === EARLY) {
      streamOwners.current.delete(early.token)
      void window.api.cancelAnswer(early.token)
    }
  }, [])

  /** Takes the early answer if it was started for this question; otherwise stops it. */
  const takeEarly = useCallback(
    (question: string): EarlyAnswer | undefined => {
      const early = earlyRef.current
      if (early && sameQuestion(early.question, question)) {
        earlyRef.current = null
        return early
      }
      dropEarly()
      return undefined
    },
    [dropEarly]
  )

  const processTheirLine = useCallback(
    async (line: LiveLine) => {
      const s = settingsRef.current
      const translate = s.autoTranslate && !understands(s.nativeLanguage, line.language)
      const isLive = (): boolean => statusRef.current === 'listening' || statusRef.current === 'paused'

      // Fast path: obvious question → start the answer now, in parallel with translation.
      let startedEarly = false
      if (s.autoAnswer && isLive() && looksLikeQuestion(line.text)) {
        const question = turnText(line)
        createSuggestion(question, line.language || meetingLanguage(), line.id, undefined, undefined, takeEarly(question))
        startedEarly = true
      } else {
        dropEarly()
      }

      if (!translate && !s.autoAnswer) return
      patchLine(line.id, { translating: translate })
      const res = await window.api.analyze({
        text: line.text,
        language: line.language,
        history: history(line.id)
      })
      if (!res.ok) {
        patchLine(line.id, { translating: false })
        toast(res.error)
        return
      }
      const { translation, isQuestion, question } = res.data
      patchLine(line.id, {
        translating: false,
        translation: translate ? translation : undefined,
        isQuestion,
        question
      })
      if (startedEarly) {
        // Answer is already streaming; just add the question's translation to its card.
        const sug = suggestionsRef.current.find((x) => x.lineId === line.id)
        if (sug && translate) patchSuggestion(sug.id, { questionMeaning: translation })
      } else if (isQuestion && settingsRef.current.autoAnswer && isLive()) {
        createSuggestion(question || line.text, line.language || meetingLanguage(), line.id, translation)
      }
    },
    [createSuggestion, dropEarly, history, meetingLanguage, patchLine, patchSuggestion, takeEarly, toast, turnText]
  )

  /** The last words of the conversation: they help Whisper spell names and terms the same way. */
  const recentWords = (now: number): string =>
    linesRef.current
      .filter((l) => l.text && now - l.ts < 90_000)
      .slice(-2)
      .map((l) => l.text)
      .join(' ')

  /**
   * A short pause while the other person is talking: read what they said so far and, if it is a
   * finished question, start the answer now. When the line is complete a moment later and is the
   * same question, its card takes this answer, which is already on its way.
   */
  const onPartial = useCallback(
    async (wav: ArrayBuffer) => {
      const s = settingsRef.current
      if (!s.preAnswer || !s.autoAnswer || statusRef.current !== 'listening') return
      const now = Date.now()
      const pending = window.api.transcribe({ audio: wav, speaker: 'them', prompt: recentWords(now) || undefined, partial: true })
      partialRef.current = pending
      const res = await pending
      if (!res.ok || statusRef.current !== 'listening') return
      const text = res.data.text.trim()
      const count = words(text).length
      // Whisper adds the question mark only when the question sounds finished.
      const finished = /[?？؟]\s*$/.test(text) || (looksLikeQuestion(text) && count >= 6)
      if (!text || count < 3 || !finished) return
      const question = joinTurn(text, now, linesRef.current.filter((l) => l.text))
      if (earlyRef.current && sameQuestion(earlyRef.current.question, question)) return
      dropEarly()
      // A multiple-choice question, or one with a prepared answer, needs no head start.
      if (isMultipleChoice(question) || matchPrepared(question, currentPrepared(s))) return
      const token = uid()
      streamOwners.current.set(token, EARLY)
      const language = res.data.language || meetingLanguage()
      earlyRef.current = {
        token,
        question,
        language,
        text: '',
        promise: window.api.answer({
          streamId: token,
          question,
          language,
          history: history(),
          length: s.answerLength,
          style: s.answerStyle,
          simplify: false
        })
      }
      // Nobody took it: stop it before it uses more of the limit.
      const mine = earlyRef.current
      setTimeout(() => earlyRef.current === mine && dropEarly(), 10_000)
    },
    [dropEarly, history, meetingLanguage]
  )

  const onUtterance = useCallback(
    async (speaker: Speaker, wav: ArrayBuffer, asPartial = false) => {
      const id = uid()
      // Insert a placeholder now so lines stay in the order they were spoken.
      const now = Date.now()
      const prompt = recentWords(now)
      setLines((prev) => [...prev, { id, speaker, text: '', language: '', ts: now, pending: true }])
      // Nothing was said after the short pause: the words are the ones being read for the early
      // answer, so wait for that instead of making Whisper read the same audio twice.
      const partial = asPartial && speaker === 'them' ? partialRef.current : null
      partialRef.current = null
      let res = partial ? await partial : null
      if (!res || !res.ok || !res.data.text) {
        res = await window.api.transcribe({ audio: wav, speaker, prompt: prompt || undefined })
      }
      if (!res.ok || !res.data.text) {
        setLines((prev) => prev.filter((l) => l.id !== id))
        if (!res.ok) toast(res.error)
        return
      }
      // Without headphones the microphone also hears the speakers: a "You" line that repeats what
      // the other person just said is that echo, not the user speaking.
      if (speaker === 'you' && isEcho(res.data.text, linesRef.current, now)) {
        setLines((prev) => prev.filter((l) => l.id !== id))
        return
      }
      patchLine(id, { text: res.data.text, language: res.data.language, pending: false })
      if (speaker === 'them') {
        // The echo may have been written down first: take it away now that the real line is here.
        const echoes = linesRef.current.filter(
          (l) => l.speaker === 'you' && l.text && isEcho(l.text, [{ ...l, speaker: 'them', text: res.data.text, ts: now }], l.ts)
        )
        if (echoes.length) setLines((prev) => prev.filter((l) => !echoes.includes(l)))
      }
      const line = linesRef.current.find((l) => l.id === id)
      if (speaker === 'them' && line) void processTheirLine(line)
    },
    [patchLine, processTheirLine, setLines, toast]
  )

  // ---------- session control ----------
  const stopCaptures = useCallback(async () => {
    const caps = capturesRef.current
    capturesRef.current = {}
    await Promise.all(Object.values(caps).map((c) => c?.stop()))
    levelsRef.current = { them: 0, you: 0, themSpeaking: false, youSpeaking: false }
  }, [])

  /** Returns an error message, or null when listening started. */
  const start = useCallback(async (): Promise<string | null> => {
    if (statusRef.current === 'starting' || statusRef.current === 'listening') return null
    await flushSettings()
    const state = await window.api.getState()
    // A new computer has no Groq key: the AI downloaded to this computer is enough to start.
    const s = state.settings
    const installed = (st: typeof state.localStt): boolean => ['stopped', 'starting', 'ready'].includes(st.state)
    const canListen = (s.localStt && installed(state.localStt)) || (s.groqStt && state.hasApiKey)
    const canAnswer =
      (s.backups.groq && state.hasApiKey) ||
      (s.backups.local && installed(state.localLlm)) ||
      state.providers.some((p) => p.configured && s.backups[p.id])
    if (!canListen || !canAnswer) return 'NO_KEY'
    void window.api.warmup()

    setStatus('starting')
    // A new meeting: new notes file.
    startedAtRef.current = Date.now()
    meetingIdRef.current = `${startedAtRef.current.toString(36)}-${uid()}`
    dropEarly()
    notesPathRef.current = null
    setNotesPath(null)
    setLines(() => [])
    setSuggestions(() => [])
    setActive(-1)
    setCompose({ status: 'idle' })
    setSummary({ status: 'idle' })
    answerTokens.current.clear()

    const makeCapture = (speaker: Speaker, stream: MediaStream): AudioCapture =>
      new AudioCapture(stream, {
        onUtterance: (wav, asPartial) => void onUtterance(speaker, wav, asPartial),
        // Only the other person's questions are answered, so only their speech is read early.
        onPartial: speaker === 'them' ? (wav) => void onPartial(wav) : undefined,
        // The user's own speech, while the reading guide follows it.
        onProgress: speaker === 'you' ? (wav) => void onProgressRef.current(wav) : undefined,
        onLevel: (level, speaking) => {
          const l = levelsRef.current
          levelsRef.current =
            speaker === 'them'
              ? { ...l, them: level, themSpeaking: speaking }
              : { ...l, you: level, youSpeaking: speaking }
        }
      })

    try {
      const them = makeCapture('them', await getSystemAudioStream())
      await them.start()
      capturesRef.current.them = them
    } catch (err) {
      console.error(err)
      await stopCaptures()
      setStatus('idle')
      return 'Could not capture meeting audio. Restart the app and try again.'
    }

    if (settingsRef.current.captureMic) {
      try {
        const you = makeCapture('you', await getMicStream(settingsRef.current.micDeviceId))
        await you.start()
        capturesRef.current.you = you
        you.setProgress(follow.current.on)
      } catch (err) {
        console.error(err)
        toast('No microphone found. Only the other person is being heard.')
      }
    }
    setStatus('listening')
    return null
  }, [dropEarly, flushSettings, onPartial, onUtterance, setActive, setLines, setStatus, setSuggestions, stopCaptures, toast])

  const stop = useCallback(async () => {
    dropEarly()
    await stopCaptures()
    // Something to keep: lines that were heard, or questions that were pasted in.
    const said = linesRef.current.some((l) => l.text.trim())
    const pasted = suggestionsRef.current.some((s) => s.source)
    setStatus(said || pasted ? 'stopped' : 'idle')
    if (said || pasted) void saveNotesRef.current()
  }, [dropEarly, setStatus, stopCaptures])

  const togglePause = useCallback(() => {
    if (statusRef.current !== 'listening' && statusRef.current !== 'paused') return
    const pause = statusRef.current === 'listening'
    Object.values(capturesRef.current).forEach((c) => c?.setPaused(pause))
    setStatus(pause ? 'paused' : 'listening')
  }, [setStatus])

  const reset = useCallback(() => {
    dropEarly()
    setLines(() => [])
    setSuggestions(() => [])
    setActive(-1)
    setCompose({ status: 'idle' })
    setSummary({ status: 'idle' })
    setStatus('idle')
    notesPathRef.current = null
    setNotesPath(null)
  }, [dropEarly, setActive, setLines, setStatus, setSuggestions])

  // ---------- composer and summary ----------
  const runCompose = useCallback(
    async (input: string) => {
      const text = input.trim()
      if (!text) return
      setCompose({ status: 'loading' })
      const res = await window.api.compose({
        input: text,
        language: meetingLanguage(),
        history: history(),
        style: settingsRef.current.answerStyle
      })
      setCompose(res.ok ? { status: 'done', data: res.data } : { status: 'error', error: res.error })
    },
    [history, meetingLanguage]
  )

  const runSummary = useCallback(async (): Promise<SummaryResult | string> => {
    setSummary({ status: 'loading' })
    const all = linesRef.current
      .filter((l) => l.text)
      .map((l) => ({ speaker: l.speaker, text: l.text }))
    // Pasted questions (and the answers given) are part of the meeting too.
    for (const s of suggestionsRef.current) {
      if (!s.source) continue
      all.push({ speaker: 'them', text: s.question })
      if (s.result?.answer) all.push({ speaker: 'you', text: s.result.answer })
    }
    const res = await window.api.summary({ history: all, language: meetingLanguage() })
    setSummary(res.ok ? { status: 'done', data: res.data } : { status: 'error', error: res.error })
    return res.ok ? res.data : res.error
  }, [meetingLanguage])

  /** This meeting as it is kept in the history. */
  const meetingRecord = (endedAt: number, summary?: SummaryResult): MeetingRecord => {
    const s = settingsRef.current
    const project = ((s.contexts[s.mode] as unknown as Record<string, string>).project ?? '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean)
    const label = MODE_INFO[s.mode].label
    return {
      id: meetingIdRef.current || `${startedAtRef.current.toString(36)}-${uid()}`,
      startedAt: startedAtRef.current,
      endedAt,
      mode: s.mode,
      title: project ? `${label} · ${project.length > 70 ? project.slice(0, 67) + '…' : project}` : label,
      lines: linesRef.current
        .filter((l) => l.text.trim())
        .map((l) => ({ speaker: l.speaker, text: l.text, translation: l.translation, ts: l.ts })),
      qa: suggestionsRef.current
        .filter((q) => shownAnswer(q))
        .map((q) => ({
          question: q.question,
          answer: shownAnswer(q),
          source: q.source,
          ts: linesRef.current.find((l) => l.id === q.lineId)?.ts
        })),
      summary,
      notesPath: notesPathRef.current ?? undefined,
      company: s.meetingWith.trim() || undefined
    }
  }

  /**
   * When a meeting ends: save everything said right away (so nothing is lost even if the AI is
   * slow) as a PDF and in the history, then write the summary, show it, and add it to both.
   */
  const saveMeetingNotes = async (): Promise<void> => {
    const { saveNotes, saveHistory } = settingsRef.current
    if (!saveNotes && !saveHistory) return
    const endedAt = Date.now()
    const keep = async (summary?: SummaryResult): Promise<void> => {
      if (!saveHistory) return
      const res = await window.api.saveMeeting(meetingRecord(endedAt, summary))
      if (!res.ok) toast(res.error)
    }
    const write = async (extra: Parameters<typeof buildNotes>[0]['summary'] | string | undefined): Promise<string | null> => {
      const html = buildNotes({
        settings: settingsRef.current,
        startedAt: startedAtRef.current,
        endedAt,
        lines: linesRef.current,
        suggestions: suggestionsRef.current,
        summary: typeof extra === 'object' ? extra : undefined,
        summaryNote: typeof extra === 'string' ? `No summary: ${extra}` : undefined
      })
      const res = await window.api.saveNotes({
        name: notesName(startedAtRef.current, settingsRef.current),
        html,
        path: notesPathRef.current ?? undefined
      })
      if (!res.ok) {
        toast(res.error)
        return null
      }
      notesPathRef.current = res.data.path
      setNotesPath(res.data.path)
      return res.data.path
    }
    const path = saveNotes ? await write(undefined) : null
    await keep()
    if (path) toast('Meeting notes (PDF) saved in Downloads › Meetings', { label: 'Open', run: () => void window.api.openNotes(path) })
    else if (saveHistory && !saveNotes) toast('Meeting saved in History')
    const summary = await runSummary()
    if (saveNotes) await write(summary)
    await keep(typeof summary === 'object' ? summary : undefined)
  }
  const saveNotesRef = useRef(saveMeetingNotes)
  saveNotesRef.current = saveMeetingNotes

  const closeSummary = useCallback(() => setSummary({ status: 'idle' }), [])

  // The level meters read this themselves, so the voice level never redraws the whole transcript.
  const readLevels = useCallback((): Levels => levelsRef.current, [])

  // The reading guide follows the user word by word: while it asks, the microphone's last seconds
  // are read about every second, on this computer only, one at a time (a busy Whisper skips them).
  const [heard, setHeard] = useState<{ text: string; at: number } | null>(null)
  const follow = useRef({ on: false, hint: '' })
  const followBusy = useRef(false)
  const followSpeech = useCallback((on: boolean, hint = '') => {
    follow.current = { on, hint }
    capturesRef.current.you?.setProgress(on)
  }, [])
  onProgressRef.current = async (wav: ArrayBuffer) => {
    if (!follow.current.on || followBusy.current) return
    followBusy.current = true
    try {
      const res = await window.api.transcribe({ audio: wav, speaker: 'you', prompt: follow.current.hint || undefined, partial: true, reading: true })
      if (res.ok && res.data.text.trim() && follow.current.on) setHeard({ text: res.data.text, at: Date.now() })
    } catch {
      /* the next look comes in a second */
    } finally {
      followBusy.current = false
    }
  }

  // Dev only: fills the live view with a sample conversation to check the layout.
  useEffect(() => {
    if (!import.meta.env.DEV && import.meta.env.VITE_DEMO !== '1') return
    ;(window as unknown as { __demo?: () => void }).__demo = () => {
      const now = Date.now()
      setLines(() => [
        { id: 'l1', speaker: 'them', text: 'Hi, thanks for joining. Can you hear me okay?', language: 'English', ts: now - 40000, translation: 'Salam, aane ka shukriya. Kya aap ko meri awaaz theek aa rahi hai?' },
        { id: 'l2', speaker: 'you', text: 'Yes, I can hear you clearly. Thank you for having me.', language: 'English', ts: now - 35000 },
        { id: 'l3', speaker: 'them', text: 'Great. So tell me about a challenging project you worked on recently and how you handled it?', language: 'English', ts: now - 20000, isQuestion: true, question: 'Tell me about a challenging project you worked on recently and how you handled it?', translation: 'Haal hi mein kisi mushkil project ke baare mein batayein aur aap ne use kaise handle kiya?' }
      ])
      setSuggestions(() => [
        {
          id: 's1', lineId: 'l3', question: 'Tell me about a challenging project you worked on recently and how you handled it?',
          questionMeaning: 'Haal hi mein kisi mushkil project ke baare mein batayein aur aap ne use kaise handle kiya?',
          language: 'English', length: 'medium', style: 'simple', simplify: false, filler: "That's a great question.", status: 'done',
          result: {
            answer: 'Sure. Last year I built a delivery tracking app in React Native that had to work offline. The hard part was syncing data when the connection came back. I added a local queue and conflict checks, and crashes went down by about 40 percent.',
            meaning: 'Zaroor. Pichle saal maine React Native mein delivery tracking app banayi jo offline bhi chalti thi. Mushkil hissa connection wapas aane par data sync karna tha. Maine local queue aur conflict checks lagaye, aur crashes taqreeban 40 percent kam ho gaye.',
            pronunciation: [{ word: 'conflict', say: 'KON-flikt' }, { word: 'queue', say: 'kyoo' }]
          }
        }
      ])
      setActive(0)
      setStatus('listening')
    }
  }, [setActive, setLines, setStatus, setSuggestions])

  // Release the microphone and loopback if the app is closed mid-session.
  useEffect(() => () => void stopCaptures(), [stopCaptures])

  return {
    status,
    lines,
    suggestions,
    activeIndex,
    setActiveIndex: setActive,
    compose,
    summary,
    toasts,
    readLevels,
    heard,
    followSpeech,
    notesPath,
    askText,
    askImage,
    askClipboard,
    askScreen,
    meetingLanguage,
    start,
    stop,
    togglePause,
    reset,
    answerLine,
    regenerate,
    showView,
    setLength,
    setStyle,
    simplify,
    explain,
    runCompose,
    runSummary,
    closeSummary,
    dismissToast,
    toast
  }
}

export type Session = ReturnType<typeof useSession>
