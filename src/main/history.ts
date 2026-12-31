// Meeting history: every finished meeting is kept as a small JSON file on this computer
// (%APPDATA%\BridgeTalk\meetings), so it can be opened and searched later. Nothing leaves the PC.
import { app } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { MeetingHit, MeetingMeta, MeetingMode, MeetingRecord, SummaryResult } from '@shared/types'

const MODES: MeetingMode[] = ['interview', 'standup', 'client']
const MAX_HITS_PER_MEETING = 6
const MAX_RESULTS = 60

const dir = (): string => join(app.getPath('userData'), 'meetings')
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{4,40}$/i.test(id)
const fileOf = (id: string): string => join(dir(), `${id}.json`)
const str = (v: unknown, max = 20_000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

// Every meeting, read once from disk and then kept in memory: search stays instant.
let cache: Map<string, MeetingRecord> | null = null

function clean(raw: unknown): MeetingRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!validId(r.id)) return null
  const summary = r.summary as SummaryResult | undefined
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x, 2000)).filter(Boolean).slice(0, 20) : [])
  return {
    id: r.id,
    startedAt: num(r.startedAt),
    endedAt: num(r.endedAt),
    mode: MODES.includes(r.mode as MeetingMode) ? (r.mode as MeetingMode) : 'client',
    title: str(r.title, 200),
    lines: (Array.isArray(r.lines) ? r.lines : [])
      .map((l) => ({
        speaker: (l?.speaker === 'you' ? 'you' : 'them') as 'you' | 'them',
        text: str(l?.text, 4000),
        translation: str(l?.translation, 4000) || undefined,
        ts: num(l?.ts)
      }))
      .filter((l) => l.text.trim()),
    qa: (Array.isArray(r.qa) ? r.qa : [])
      .map((q) => ({
        question: str(q?.question, 4000),
        answer: str(q?.answer, 6000),
        source: q?.source === 'pasted' || q?.source === 'screenshot' ? q.source : undefined,
        ts: num(q?.ts) || undefined
      }))
      .filter((q) => q.question.trim()),
    summary:
      summary && typeof summary === 'object'
        ? {
            overview: str(summary.overview, 4000),
            overviewNative: str(summary.overviewNative, 4000),
            keyPoints: list(summary.keyPoints),
            actionItems: list(summary.actionItems)
          }
        : undefined,
    notesPath: str(r.notesPath, 1000) || undefined,
    company: str(r.company, 120).trim() || undefined
  }
}

function all(): Map<string, MeetingRecord> {
  if (cache) return cache
  cache = new Map()
  if (!existsSync(dir())) return cache
  for (const name of readdirSync(dir())) {
    if (!name.endsWith('.json')) continue
    try {
      const rec = clean(JSON.parse(readFileSync(join(dir(), name), 'utf8')))
      if (rec) cache.set(rec.id, rec)
    } catch (err) {
      console.warn('[history] could not read', name, err instanceof Error ? err.message : err)
    }
  }
  return cache
}

function meta(r: MeetingRecord): MeetingMeta {
  const firstThem = r.lines.find((l) => l.speaker === 'them')?.text ?? r.qa[0]?.question ?? ''
  const preview = (r.summary?.overview || firstThem).replace(/\s+/g, ' ').trim()
  return {
    id: r.id,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    mode: r.mode,
    title: r.title,
    company: r.company ?? '',
    preview: preview.length > 180 ? preview.slice(0, 177) + '…' : preview,
    lineCount: r.lines.length,
    qaCount: r.qa.length,
    hasSummary: !!r.summary?.overview
  }
}

/** Saves (or updates) one meeting. The file is written next to the old one and then swapped in. */
export function saveMeeting(raw: unknown): { ok: true; data: { id: string } } | { ok: false; error: string } {
  const rec = clean(raw)
  if (!rec) return { ok: false, error: 'This meeting could not be saved.' }
  try {
    mkdirSync(dir(), { recursive: true })
    const tmp = fileOf(rec.id) + '.tmp'
    writeFileSync(tmp, JSON.stringify(rec), 'utf8')
    renameSync(tmp, fileOf(rec.id))
    all().set(rec.id, rec)
    return { ok: true, data: { id: rec.id } }
  } catch (err) {
    return { ok: false, error: `Could not save the meeting: ${err instanceof Error ? err.message : String(err)}` }
  }
}

/** Every saved meeting, newest first. */
export function listMeetings(): MeetingMeta[] {
  return [...all().values()].sort((a, b) => b.startedAt - a.startedAt).map(meta)
}

export function getMeeting(id: unknown): MeetingRecord | null {
  return validId(id) ? (all().get(id) ?? null) : null
}

export function deleteMeeting(id: unknown): void {
  if (!validId(id)) return
  rmSync(fileOf(id), { force: true })
  all().delete(id)
}

/** Sets (or clears) the company a saved meeting was with. */
export function setMeetingCompany(id: unknown, company: unknown): MeetingMeta | null {
  const rec = getMeeting(id)
  if (!rec) return null
  const next = { ...rec, company: str(company, 120).trim() || undefined }
  const res = saveMeeting(next)
  return res.ok ? meta(next) : null
}

export function deleteAllMeetings(): void {
  for (const id of [...all().keys()]) deleteMeeting(id)
}

/** Deletes meetings older than `days` (0 keeps everything). */
export function purgeOldMeetings(days: number): number {
  if (!days) return 0
  const before = Date.now() - days * 86_400_000
  const old = [...all().values()].filter((r) => (r.endedAt || r.startedAt) < before)
  for (const r of old) deleteMeeting(r.id)
  return old.length
}

/**
 * Meetings where every word of the query appears in one line, question, answer or the summary.
 * Case and accents are ignored. Newest meetings first.
 */
export function searchMeetings(query: unknown): MeetingHit[] {
  const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const words = fold(str(query, 200)).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const matches = (text: string): boolean => {
    const t = fold(text)
    return words.every((w) => t.includes(w))
  }
  const out: MeetingHit[] = []
  for (const r of [...all().values()].sort((a, b) => b.startedAt - a.startedAt)) {
    const hits: MeetingHit['hits'] = []
    const push = (h: MeetingHit['hits'][number]): void => {
      if (hits.length < MAX_HITS_PER_MEETING) hits.push(h)
    }
    if (r.summary) {
      const s = [r.summary.overview, ...r.summary.keyPoints, ...r.summary.actionItems]
      s.forEach((text, index) => matches(text) && push({ kind: 'summary', text, index }))
    }
    r.qa.forEach((q, index) => {
      if (matches(q.question)) push({ kind: 'question', text: q.question, ts: q.ts, index })
      else if (matches(q.answer)) push({ kind: 'answer', text: q.answer, ts: q.ts, index })
    })
    r.lines.forEach((l, index) => {
      if (matches(l.text) || (l.translation && matches(l.translation))) {
        push({ kind: 'line', speaker: l.speaker, text: matches(l.text) ? l.text : l.translation!, ts: l.ts, index })
      }
    })
    if (!hits.length && r.company && matches(r.company)) hits.push({ kind: 'summary', text: `Meeting with ${r.company}`, index: -1 })
    if (!hits.length && matches(r.title)) hits.push({ kind: 'summary', text: r.title, index: -1 })
    if (hits.length) out.push({ meta: meta(r), hits })
    if (out.length >= MAX_RESULTS) break
  }
  return out
}
