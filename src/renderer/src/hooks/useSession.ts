import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AnswerLength,
  AnswerResult,
  AnswerStyle,
  ComposeResult,
  ExplainResult,
  HistoryItem,
  Settings,
  Speaker,
  SummaryResult,
  TranscriptLine
} from '@shared/types'
import { AudioCapture, getMicStream, getSystemAudioStream } from '../audio/capture'
import { buildNotes, notesName } from '../lib/notes'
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
  explain?: { status: 'loading' | 'done' | 'error'; data?: ExplainResult; error?: string }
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
  const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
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
  const linesRef = useRef<LiveLine[]>([])
  const suggestionsRef = useRef<Suggestion[]>([])
  const activeRef = useRef(-1)
  const settingsRef = useRef(settings)
  const capturesRef = useRef<Partial<Record<Speaker, AudioCapture>>>({})
  const levelsRef = useRef<Levels>({ them: 0, you: 0, themSpeaking: false, youSpeaking: false })
  const answerTokens = useRef(new Map<string, string>())
  const streamOwners = useRef(new Map<string, string>())
  const lastToast = useRef<{ message: string; at: number }>({ message: '', at: 0 })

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
    async (id: string) => {
      const sug = suggestionsRef.current.find((s) => s.id === id)
      if (!sug) return
      const token = uid()
      // Stop the answer this one replaces, so it stops using the Groq limit.
      const previous = answerTokens.current.get(id)
      if (previous && streamOwners.current.has(previous)) void window.api.cancelAnswer(previous)
      answerTokens.current.set(id, token)
      streamOwners.current.set(token, id)
      pendingDeltas.current.delete(id) // pieces of the answer this one replaces
      patchSuggestion(id, { status: 'loading', error: undefined, result: undefined, extrasLoading: false })
      const res = await window.api.answer({
        streamId: token,
        question: sug.question,
        language: sug.language,
        history: history(sug.lineId),
        length: sug.length,
        style: sug.style,
        simplify: sug.simplify
      })
      streamOwners.current.delete(token)
      if (answerTokens.current.get(id) !== token) return // a newer request replaced this one
      // The full answer is set below: pieces still waiting for a frame would repeat its end.
      pendingDeltas.current.delete(id)
      if (!res.ok) {
        patchSuggestion(id, { status: 'error', error: res.error })
        toast(res.error)
        return
      }
      const answer = res.data.answer
      patchSuggestion(id, {
        status: 'done',
        result: { answer, meaning: '', pronunciation: [] },
        extrasLoading: true
      })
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
    (question: string, language: string, lineId?: string, questionMeaning?: string, source?: Suggestion['source']): string => {
      const s = settingsRef.current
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
        status: 'loading'
      }
      setSuggestions((prev) => [...prev, sug])
      setActive(suggestionsRef.current.length - 1)
      void runAnswer(sug.id)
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
      patchSuggestion(sug.id, changes)
      void runAnswer(sug.id)
    },
    [patchSuggestion, runAnswer]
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

  const simplify = useCallback(() => regenerate({ simplify: true }), [regenerate])

  const explain = useCallback(async () => {
    let sug = activeSuggestion()
    if (!sug) {
      const id = answerLine()
      sug = suggestionsRef.current.find((s) => s.id === id)
      if (!sug) return
    }
    const id = sug.id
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
    const parts = [line.text]
    let prevTs = line.ts
    for (let i = idx - 1; i >= 0 && parts.length < 3; i--) {
      const l = all[i]
      if (l.speaker !== 'them' || prevTs - l.ts > TURN_GAP_MS) break
      if (suggestionsRef.current.some((s) => s.lineId === l.id)) break // already answered
      parts.unshift(l.text)
      prevTs = l.ts
    }
    return parts.join(' ')
  }, [])

  const processTheirLine = useCallback(
    async (line: LiveLine) => {
      const s = settingsRef.current
      const translate = s.autoTranslate && !understands(s.nativeLanguage, line.language)
      const isLive = (): boolean => statusRef.current === 'listening' || statusRef.current === 'paused'

      // Fast path: obvious question → start the answer now, in parallel with translation.
      let startedEarly = false
      if (s.autoAnswer && isLive() && looksLikeQuestion(line.text)) {
        createSuggestion(turnText(line), line.language || meetingLanguage(), line.id)
        startedEarly = true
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
    [createSuggestion, history, meetingLanguage, patchLine, patchSuggestion, toast, turnText]
  )

  const onUtterance = useCallback(
    async (speaker: Speaker, wav: ArrayBuffer) => {
      const id = uid()
      // Insert a placeholder now so lines stay in the order they were spoken.
      const now = Date.now()
      // The last words of the conversation help Whisper spell names and technical terms the same way.
      const prompt = linesRef.current
        .filter((l) => l.text && now - l.ts < 90_000)
        .slice(-2)
        .map((l) => l.text)
        .join(' ')
      setLines((prev) => [...prev, { id, speaker, text: '', language: '', ts: now, pending: true }])
      const res = await window.api.transcribe({ audio: wav, speaker, prompt: prompt || undefined })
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
        onUtterance: (wav) => void onUtterance(speaker, wav),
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
      } catch (err) {
        console.error(err)
        toast('No microphone found. Only the other person is being heard.')
      }
    }
    setStatus('listening')
    return null
  }, [flushSettings, onUtterance, setActive, setLines, setStatus, setSuggestions, stopCaptures, toast])

  const stop = useCallback(async () => {
    await stopCaptures()
    // Something to keep: lines that were heard, or questions that were pasted in.
    const said = linesRef.current.some((l) => l.text.trim())
    const pasted = suggestionsRef.current.some((s) => s.source)
    setStatus(said || pasted ? 'stopped' : 'idle')
    if (settingsRef.current.saveNotes && (said || pasted)) void saveNotesRef.current()
  }, [setStatus, stopCaptures])

  const togglePause = useCallback(() => {
    if (statusRef.current !== 'listening' && statusRef.current !== 'paused') return
    const pause = statusRef.current === 'listening'
    Object.values(capturesRef.current).forEach((c) => c?.setPaused(pause))
    setStatus(pause ? 'paused' : 'listening')
  }, [setStatus])

  const reset = useCallback(() => {
    setLines(() => [])
    setSuggestions(() => [])
    setActive(-1)
    setCompose({ status: 'idle' })
    setSummary({ status: 'idle' })
    setStatus('idle')
    notesPathRef.current = null
    setNotesPath(null)
  }, [setActive, setLines, setStatus, setSuggestions])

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

  /**
   * When a meeting ends: save everything said right away (so nothing is lost even if the AI is
   * slow), then write the summary, show it, and add it to the same file.
   */
  const saveMeetingNotes = async (): Promise<void> => {
    const endedAt = Date.now()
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
    const path = await write(undefined)
    if (path) toast('Meeting notes (PDF) saved in Downloads › Meetings', { label: 'Open', run: () => void window.api.openNotes(path) })
    const summary = await runSummary()
    await write(summary)
  }
  const saveNotesRef = useRef(saveMeetingNotes)
  saveNotesRef.current = saveMeetingNotes

  const closeSummary = useCallback(() => setSummary({ status: 'idle' }), [])

  // The level meters read this themselves, so the voice level never redraws the whole transcript.
  const readLevels = useCallback((): Levels => levelsRef.current, [])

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
    notesPath,
    askText,
    askImage,
    askClipboard,
    meetingLanguage,
    start,
    stop,
    togglePause,
    reset,
    answerLine,
    regenerate,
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
