// Multiple-choice questions (often a pasted screenshot of a test): the answer names the option
// to pick first, and the answer card shows it as a big "Select B" badge.

/** "Arrange in the correct order", "correct sequence": the answer is every letter, in order. */
const ASKS_TO_ORDER =
  /\b(arrange|re-?arrange|sequence|put\s+(them|these|the\s+\w+)\s+in\s+(the\s+)?(correct|right)?\s*order|(correct|right|proper)\s+order|order\s+(the|these)\s+(steps|items|events))\b/i

/** A task to put items in order (several lines, never one spoken sentence). */
/**
 * Each item picks its match in its own dropdown: the vision reader marks one "[dropdown, shows: …]",
 * and in OCR text the dropdowns' current value repeats under every item.
 */
export function hasDropdowns(question: string): boolean {
  if (/\[dropdown\b/i.test(question)) return true
  const counts = new Map<string, number>()
  for (const line of question.split('\n')) {
    const l = line.trim().toLowerCase()
    if (l.length >= 12) counts.set(l, (counts.get(l) ?? 0) + 1)
  }
  return [...counts.values()].some((n) => n >= 3)
}

export interface DropdownPick {
  letter: string
  item: string
  pick: string
  /** The pick is a choice shown on the page, with its number: select exactly that. */
  numbered: boolean
}

/** "A. map() → 2. Array ko transform karta hai": what to pick in each dropdown, from the answer. */
export function dropdownPicks(answer: string): DropdownPick[] {
  const out: DropdownPick[] = []
  for (const line of answer.split('\n')) {
    const m = line.match(/^\s*\**([A-H])\s*[.):]\s*(.+?)\s*(?:→|->|=>|—)\s*(.+?)\s*$/)
    if (m) out.push({ letter: m[1], item: m[2].replace(/\*+/g, '').trim(), pick: m[3].replace(/\*+/g, '').trim(), numbered: /^\d+\s*[.)]/.test(m[3].trim()) })
  }
  return out
}

export function isOrdering(question: string): boolean {
  return question.split('\n').filter((l) => l.trim()).length >= 4 && ASKS_TO_ORDER.test(question)
}

/** Table headings and other lines above the items, not items themselves. */
const ITEM_HEADING = /^(#|no\.?|sr\.?|step|steps|action|actions|item|items|order|letter|option|options)(\s+(step|steps|action|actions|item|items))?:?$/i
/** Where the items end: the answer box, the task line, an example. */
const AFTER_ITEMS = /\b(task|answer|example|submit|type|likho|jawab)\b/i

/**
 * An order task whose letters the OCR lost (they sit in a narrow column): the item lines get
 * "A. ", "B. "… in the order they are listed, so the model never has to work them out (it sorted
 * the steps first, then named them A, B, C). Text that already has letters is left as it is.
 */
export function labelOrderItems(question: string): string {
  if (!isOrdering(question) || hasLetters(question)) return question
  const lines = question.split('\n')
  const start = lines.findIndex((l) => ASKS_TO_ORDER.test(l))
  if (start < 0) return question
  // The end: the task line or the answer box, not a second instruction line ("…in order mein likho").
  let end = lines.findIndex((l, i) => i > start && AFTER_ITEMS.test(l) && !ASKS_TO_ORDER.test(l))
  if (end < 0) end = lines.length
  // The items: the longest run of lines in between. Headings, the instruction and bits of the
  // letter column the OCR did catch ("8", "c") break a run, so a title above the table is left out.
  let best: number[] = []
  let run: number[] = []
  for (let i = start + 1; i <= end; i++) {
    const l = i < end ? lines[i].trim() : ''
    const item = l.length >= 4 && l.length <= 100 && !ASKS_TO_ORDER.test(l) && !ITEM_HEADING.test(l)
    if (item) run.push(i)
    else if (l) {
      if (run.length > best.length) best = run
      run = []
    }
  }
  if (best.length < 3 || best.length > 8) return question
  best.forEach((n, k) => (lines[n] = `${'ABCDEFGH'[k]}. ${lines[n].trim()}`))
  return lines.join('\n')
}

/** "A. …", "B) …", "A To store…" or letters on their own lines: both A and B. */
function hasLetters(question: string): boolean {
  const letters = new Set<string>()
  // Lookarounds, so one option never swallows the next: OCR can read a radio button as "C)"
  // right before "A. …", and both must still count.
  for (const m of question.matchAll(/(?<=^|[\s(])([A-Fa-f])\s?[.):](?=\s+\S)/gm)) letters.add(m[1].toUpperCase())
  for (const l of question.split('\n').map((x) => x.trim())) {
    // A letter alone on its line, or a capital letter then the option ("B To store…"); "A" as a
    // word starting a sentence still needs a "B …" line to count.
    const m = l.match(/^\(?([A-F])\)?$/) ?? l.match(/^([A-F])\s+[A-Z0-9"']/)
    if (m) letters.add(m[1])
  }
  return letters.has('A') && letters.has('B')
}

/** "Choose the correct answer", "Which of the following…": a test question, with or without letters. */
const ASKS_TO_CHOOSE =
  /\b(choose|select|pick|mark|tick)\s+(the\s+|one\s+|all\s+|an?\s+)?(correct|right|best|true|false|valid|appropriate|following)\b|\bwhich\s+(one\s+)?of\s+the\s+following\b|\bcorrect\s+(answer|option)\b/i

/**
 * True when the text lists options to choose from: "A. …", "B) …", "(c) …"; "A To store…" (the
 * letter in a circle, no dot); letters on lines of their own (OCR reads round badges apart from
 * their text); or several lines under "Choose the correct answer". Both A and B must be there,
 * except in the last case, where the options may have no letters at all.
 */
export function isMultipleChoice(question: string): boolean {
  if (hasLetters(question)) return true
  // Options without letters: only for pasted text (several lines), never one spoken sentence.
  const lines = question.split('\n').filter((l) => l.trim())
  return lines.length >= 4 && (ASKS_TO_CHOOSE.test(question) || ASKS_TO_ORDER.test(question))
}

/** The options an answer says to pick, from its "Answer: B) …" or "Q3 Answer: B) …" lines. */
export function pickedOptions(answer: string): { question: string; letters: string[] }[] {
  const out: { question: string; letters: string[] }[] = []
  for (const m of answer.matchAll(/^\s*(?:(Q?\s*\d+)\s*)?Answer\s*:\s*(.+)$/gim)) {
    // An order: "B, C, A, D, E" or "B → C → A": every letter, as written.
    const order = m[2].match(/^\(?[A-F]\)?(?:\s*(?:,|→|->|>|-)\s*\(?[A-F]\)?)+/)
    // The first option may be written "B)", "B.", "(B)" or "B:"; more options as ", D)".
    const first = m[2].match(/^\(?([A-F])(?:[).:,]|\s|$)/)
    const more = [...m[2].matchAll(/[\s,(]([A-F])\)/g)].map((x) => x[1])
    const letters = order ? (order[0].match(/[A-F]/g) ?? []) : [...(first ? [first[1]] : []), ...more]
    if (letters.length) out.push({ question: (m[1] ?? '').replace(/\s+/g, ''), letters: [...new Set(letters)] })
  }
  return out
}
