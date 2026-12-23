// Meeting notes: a PDF with the summary, the questions with their answers and everything that
// was said, written when a meeting ends. This builds the page; the main process prints it to PDF.
import type { Settings, SummaryResult } from '@shared/types'
import type { LiveLine, Suggestion } from '../hooks/useSession'
import { shownAnswer } from './answer'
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

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const para = (s: string): string => esc(s.trim()).replace(/\n/g, '<br>')

const list = (items: string[]): string => `<ul>${items.map((i) => `<li>${para(i)}</li>`).join('')}</ul>`

const STYLE = `
@page { size: A4; margin: 16mm 15mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #1b1b1b; font-size: 10.5pt; line-height: 1.5; margin: 0; }
header { border-bottom: 2px solid #005fb8; padding-bottom: 10px; margin-bottom: 16px; }
h1 { font-size: 18pt; margin: 0 0 6px; color: #003e78; }
.meta { color: #555; font-size: 9.5pt; display: flex; flex-wrap: wrap; gap: 4px 18px; }
.meta b { color: #1b1b1b; font-weight: 600; }
h2 { font-size: 12pt; color: #005fb8; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #dde3ea; }
h3 { font-size: 10.5pt; margin: 12px 0 4px; }
p { margin: 0 0 8px; }
.native { background: #eef4fb; border-left: 3px solid #005fb8; padding: 8px 10px; color: #0b3d6e; border-radius: 4px; }
ul { margin: 0 0 8px; padding-left: 18px; }
li { margin-bottom: 3px; }
.todo li::marker { content: "☐  "; }
.muted { color: #777; font-style: italic; }
.qa { border: 1px solid #e3e7ec; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; page-break-inside: avoid; }
.qa .q { font-weight: 600; }
.qa .tag { display: inline-block; font-size: 8pt; font-weight: 600; color: #005fb8; background: #e6f0fa; border-radius: 8px; padding: 0 6px; margin-right: 6px; }
.qa .m { color: #0b3d6e; font-size: 9.5pt; margin-top: 2px; }
.qa .a { margin-top: 6px; }
.line { display: grid; grid-template-columns: 58px 44px 1fr; gap: 6px; padding: 3px 0; page-break-inside: avoid; }
.line .t { color: #888; font-size: 9pt; padding-top: 1px; }
.line .who { font-weight: 700; font-size: 9pt; padding-top: 1px; }
.line.them .who { color: #005fb8; }
.line.you .who { color: #6b4fbb; }
.line .tr { color: #0b3d6e; font-size: 9.5pt; }
footer { margin-top: 24px; color: #999; font-size: 8pt; text-align: center; }
`

/** The whole notes page. The summary is left out until it is ready (or when it could not be written). */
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
  const title = `Meeting notes: ${MODE_INFO[s.mode].label}`
  const date = new Date(startedAt).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const me = [s.profile.name, s.profile.role].filter(Boolean).join(', ')
  const out: string[] = []

  out.push(`<header><h1>${esc(title)}</h1><div class="meta">`)
  out.push(`<span><b>Date:</b> ${esc(date)}</span>`)
  out.push(`<span><b>Time:</b> ${time(startedAt)} to ${time(endedAt)} (${duration(endedAt - startedAt)})</span>`)
  if (me) out.push(`<span><b>You:</b> ${esc(me)}</span>`)
  out.push('</div></header>')

  out.push('<h2>Summary</h2>')
  if (summary) {
    out.push(`<p>${para(summary.overview)}</p>`)
    if (summary.overviewNative) out.push(`<p class="native">${para(summary.overviewNative)}</p>`)
    if (summary.actionItems.length) out.push('<h3>What you need to do</h3>', `<div class="todo">${list(summary.actionItems)}</div>`)
    if (summary.keyPoints.length) out.push('<h3>Key points</h3>', list(summary.keyPoints))
  } else {
    out.push(`<p class="muted">${esc(opts.summaryNote ?? 'The summary is being written and will be added in a moment.')}</p>`)
  }

  const answered = opts.suggestions.filter((q) => shownAnswer(q))
  if (answered.length) {
    out.push('<h2>Questions and suggested answers</h2>')
    for (const q of answered) {
      const at = lines.find((l) => l.id === q.lineId)?.ts
      const tag =
        q.source === 'screenshot' ? 'Screenshot' : q.source === 'pasted' ? 'Pasted' : at ? time(at) : ''
      out.push('<div class="qa">')
      out.push(`<div class="q">${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${para(q.question)}</div>`)
      if (q.questionMeaning) out.push(`<div class="m">${para(q.questionMeaning)}</div>`)
      out.push(`<div class="a">${q.view === 'prepared' && q.prepared ? '<span class="tag">Prepared</span>' : ''}${para(shownAnswer(q))}</div>`)
      out.push('</div>')
    }
  }

  out.push('<h2>Everything that was said</h2>')
  if (!lines.length) out.push('<p class="muted">Nothing was heard.</p>')
  for (const l of lines) {
    const who = l.speaker === 'them' ? 'Them' : 'You'
    const tr = l.translation && l.translation.trim() !== l.text.trim() ? `<div class="tr">${para(l.translation)}</div>` : ''
    out.push(
      `<div class="line ${l.speaker}"><span class="t">${time(l.ts)}</span><span class="who">${who}</span><div>${para(l.text)}${tr}</div></div>`
    )
  }
  out.push('<footer>Saved by BridgeTalk</footer>')

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${out.join('\n')}</body></html>`
}
