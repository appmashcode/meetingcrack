// Fact guard: finds details in an answer (numbers, years, names of companies or tools, promises
// of time) that appear nowhere in what the user wrote about themselves or in the conversation.
// Pure text matching: it runs in about a millisecond, so it never slows an answer down.
import type { HistoryItem, Settings } from './types'

export interface FactFlag {
  start: number
  end: number
  text: string
  kind: 'number' | 'name' | 'promise'
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  hundred: 100, dozen: 12, half: 0.5
}

// A number word counts as a claim only before one of these ("five years", not "one of them").
const UNIT =
  '(?:\\+\\s*)?(?:years?|yrs?|months?|weeks?|days?|hours?|hrs?|percent|clients?|customers?|projects?|apps?|applications?|websites?|sites?|products?|people|members?|engineers?|developers?|users?|downloads?|companies|countries|teams?|times)\\b'

const NUMBER_WORD_CLAIM = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\s+${UNIT}`, 'gi')
const DIGIT_CLAIM = /(?<![\w.])\$?\d[\d,]*(?:\.\d+)?(?:\s*(?:k|%|\+))?/gi
// A name right after "at", "for", "with"…: an employer, a client, a project or a tool.
const NAME_CLAIM =
  /\b(?:[Aa]t|[Ff]or|[Ww]ith|[Ff]rom|called|named|joined|[Uu]sing|built on|worked on)\s+((?:[A-Z][\w&.+#-]*|[A-Z]{2,})(?:\s+(?:[A-Z][\w&.+#-]*|of|and|&)){0,3})/g
const PROMISE_CLAIM =
  /\b(immediately|right away|tomorrow|this week|next week|by (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tonight|the end of (?:the )?(?:day|week|month))|guarantee[ds]?)\b/gi

/** Capitalised words that are never a made-up fact. */
const PLAIN_NAMES = new Set(
  (
    'i,i\'m,i\'ve,i\'ll,i\'d,ok,okay,yes,no,hi,hello,thanks,sir,madam,mr,ms,mrs,dr,' +
    'monday,tuesday,wednesday,thursday,friday,saturday,sunday,january,february,march,april,may,june,july,' +
    'august,september,october,november,december,english,urdu,hindi,arabic,the,a,an,and,of,my,our,your,this,that'
  ).split(',')
)

const norm = (s: string): string => s.toLowerCase().replace(/[’`]/g, "'")

function numberValue(raw: string): string | null {
  const word = NUMBER_WORDS[raw.toLowerCase()]
  if (word !== undefined) return String(word)
  const digits = raw.replace(/[$,%+\s]/g, '').replace(/k$/i, '')
  return /^\d+(\.\d+)?$/.test(digits) ? String(Number(digits)) : null
}

/** Every number written anywhere in the sources, as digits ("five" counts as 5). */
function numbersIn(text: string): Set<string> {
  const out = new Set<string>()
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const v = numberValue(m[0])
    if (v) out.add(v)
  }
  for (const m of text.matchAll(new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'gi'))) {
    out.add(String(NUMBER_WORDS[m[1].toLowerCase()]))
  }
  return out
}

/** Places inside [square brackets]: placeholders the user fills in, never a claim. */
function placeholders(text: string): [number, number][] {
  return [...text.matchAll(/\[[^\]]*\]/g)].map((m) => [m.index!, m.index! + m[0].length])
}

/** What the user wrote about themselves for this meeting type, as one text. */
export function factSources(s: Settings): string {
  const parts: string[] = [s.profile.name, s.profile.role]
  const details = s.profile.name ? s.saved.details[s.profile.name] : undefined
  if (details) parts.push(...Object.values(details).filter((v): v is string => typeof v === 'string'))
  parts.push(...Object.values(s.contexts[s.mode] as unknown as Record<string, string>))
  // Standups use the skills and instructions of Client Call / Interview Mode too.
  if (s.mode === 'standup') parts.push(s.contexts.client.skills, s.contexts.client.custom)
  for (const st of s.stories) parts.push(st.title, st.situation, st.task, st.action, st.result)
  return parts.filter(Boolean).join('\n')
}

/**
 * Details in `answer` that appear in none of the sources. `sources` is the user's own details;
 * the question and conversation count too, so repeating what the other person said is fine.
 */
export function findUnbacked(answer: string, sources: string, question = '', history: HistoryItem[] = []): FactFlag[] {
  if (!answer.trim()) return []
  const all = [sources, question, ...history.map((h) => h.text)].join('\n')
  const known = norm(all)
  const knownNumbers = numbersIn(all)
  const holes = placeholders(answer)
  const inHole = (i: number): boolean => holes.some(([a, b]) => i >= a && i < b)
  const flags: FactFlag[] = []
  const add = (start: number, text: string, kind: FactFlag['kind']): void => {
    const end = start + text.length
    if (inHole(start) || flags.some((f) => start < f.end && end > f.start)) return
    flags.push({ start, end, text, kind })
  }

  for (const m of answer.matchAll(NUMBER_WORD_CLAIM)) {
    const v = numberValue(m[1])
    if (v && !knownNumbers.has(v)) add(m.index!, m[0], 'number')
  }
  for (const m of answer.matchAll(DIGIT_CLAIM)) {
    const raw = m[0].trim()
    const v = numberValue(raw)
    if (!v || knownNumbers.has(v)) continue
    // Take the unit along so the mark covers "5 years", not only "5".
    const unit = answer.slice(m.index! + m[0].length).match(new RegExp(`^\\s*${UNIT}`, 'i'))
    add(m.index!, raw + (unit ? unit[0] : ''), 'number')
  }
  for (const m of answer.matchAll(NAME_CLAIM)) {
    // "At Systems Limited I built…": the "I" that starts the next part is not part of the name.
    const parts = m[1].replace(/[.,]+$/, '').split(/\s+/)
    while (parts.length > 1 && (PLAIN_NAMES.has(norm(parts[parts.length - 1])) || /^(of|and|&)$/i.test(parts[parts.length - 1]))) parts.pop()
    const name = parts.join(' ')
    const words = name.split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !PLAIN_NAMES.has(norm(w)))
    if (!words.length) continue
    const found = words.filter((w) => {
      const key = norm(w).replace(/[.]+$/, '')
      return new RegExp(`(^|[^\\p{L}\\p{N}])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'u').test(known)
    })
    if (found.length * 2 < words.length || !found.length) add(m.index! + m[0].indexOf(m[1]), name, 'name')
  }
  for (const m of answer.matchAll(PROMISE_CLAIM)) {
    if (!known.includes(norm(m[1]))) add(m.index!, m[0], 'promise')
  }
  return flags.sort((a, b) => a.start - b.start)
}

/** The answer cut into plain and flagged pieces, for drawing. */
export function splitByFlags(answer: string, flags: FactFlag[]): { text: string; flag?: FactFlag }[] {
  const out: { text: string; flag?: FactFlag }[] = []
  let at = 0
  for (const f of flags) {
    if (f.start > at) out.push({ text: answer.slice(at, f.start) })
    out.push({ text: answer.slice(f.start, f.end), flag: f })
    at = f.end
  }
  if (at < answer.length) out.push({ text: answer.slice(at) })
  return out
}
