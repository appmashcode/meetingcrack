// Meeting notes: a plain text file with the summary, the questions with their answers and
// everything that was said, written when a meeting ends.
import type { Settings, SummaryResult } from '@shared/types'
import type { LiveLine, Suggestion } from '../hooks/useSession'
import { MODE_INFO } from './options'

const time = (ts: number): string => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

const two = (n: number): string => String(n).padStart(2, '0')

/** File name like "2026-12-21 15-05 Client Call": sorts by date in the folder. */
export function notesName(startedAt: number, settings: Settings): string {
  const d = new Date(startedAt)
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
  return `${day} ${two(d.getHours())}-${two(d.getMinutes())} ${MODE_INFO[settings.mode].label}`
}

function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

const list = (items: string[]): string => items.map((i) => `  - ${i}`).join('\n')

/** The whole file. The summary is left out until it is ready (or when it could not be written). */
export function buildNotes(opts: {
  settings: Settings
  startedAt: number
  endedAt: number
  lines: LiveLine[]
  suggestions: Suggestion[]
  summary?: SummaryResult
  summaryNote?: string
}): string {
  const { settings: s, startedAt, endedAt, summary } = opts
  const lines = opts.lines.filter((l) => l.text.trim())
  const out: string[] = []
  const heading = (title: string): void => {
    out.push('', title.toUpperCase(), '-'.repeat(title.length))
  }

  out.push(`Meeting notes: ${MODE_INFO[s.mode].label}`)
  out.push('='.repeat(out[0].length))
  out.push(
    `Date: ${new Date(startedAt).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`
  )
  out.push(`Time: ${time(startedAt)} to ${time(endedAt)} (${duration(endedAt - startedAt)})`)
  const me = [s.profile.name, s.profile.role].filter(Boolean).join(', ')
  if (me) out.push(`You: ${me}`)

  heading('Summary')
  if (summary) {
    out.push(summary.overview)
    if (summary.overviewNative) out.push('', summary.overviewNative)
    if (summary.actionItems.length) out.push('', 'What you need to do:', list(summary.actionItems))
    if (summary.keyPoints.length) out.push('', 'Key points:', list(summary.keyPoints))
  } else {
    out.push(opts.summaryNote ?? 'The summary is being written and will be added here in a moment.')
  }

  const answered = opts.suggestions.filter((q) => q.result?.answer)
  if (answered.length) {
    heading('Questions and suggested answers')
    for (const q of answered) {
      const at = lines.find((l) => l.id === q.lineId)?.ts
      out.push('', `Q${at ? ` (${time(at)})` : ''}: ${q.question}`)
      if (q.questionMeaning) out.push(`   Meaning: ${q.questionMeaning}`)
      out.push(`A: ${q.result!.answer}`)
    }
  }

  heading('Everything that was said')
  if (!lines.length) out.push('Nothing was heard.')
  for (const l of lines) {
    const who = l.speaker === 'them' ? 'Them' : 'You'
    out.push(`[${time(l.ts)}] ${who}: ${l.text.trim()}`)
    if (l.translation && l.translation.trim() !== l.text.trim()) out.push(`          (${l.translation.trim()})`)
  }
  out.push('')
  return out.join('\n')
}
