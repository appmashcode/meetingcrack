// Multiple-choice questions (often a pasted screenshot of a test): the answer names the option
// to pick first, and the answer card shows it as a big "Select B" badge.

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
  const letters = new Set<string>()
  // Lookarounds, so one option never swallows the next: OCR can read a radio button as "C)"
  // right before "A. …", and both must still count.
  for (const m of question.matchAll(/(?<=^|[\s(])([A-Fa-f])\s?[.):](?=\s+\S)/gm)) letters.add(m[1].toUpperCase())
  const lines = question.split('\n').map((l) => l.trim()).filter(Boolean)
  for (const l of lines) {
    // A letter alone on its line, or a capital letter then the option ("B To store…"); "A" as a
    // word starting a sentence still needs a "B …" line to count.
    const m = l.match(/^\(?([A-F])\)?$/) ?? l.match(/^([A-F])\s+[A-Z0-9"']/)
    if (m) letters.add(m[1])
  }
  if (letters.has('A') && letters.has('B')) return true
  // Options without letters: only for pasted text (several lines), never one spoken sentence.
  return lines.length >= 4 && ASKS_TO_CHOOSE.test(question)
}

/** The options an answer says to pick, from its "Answer: B) …" or "Q3 Answer: B) …" lines. */
export function pickedOptions(answer: string): { question: string; letters: string[] }[] {
  const out: { question: string; letters: string[] }[] = []
  for (const m of answer.matchAll(/^\s*(?:(Q?\s*\d+)\s*)?Answer\s*:\s*(.+)$/gim)) {
    // The first option may be written "B)", "B.", "(B)" or "B:"; more options as ", D)".
    const first = m[2].match(/^\(?([A-F])(?:[).:]|\s|$)/)
    const more = [...m[2].matchAll(/[\s,(]([A-F])\)/g)].map((x) => x[1])
    const letters = [...(first ? [first[1]] : []), ...more]
    if (letters.length) out.push({ question: (m[1] ?? '').replace(/\s+/g, ''), letters: [...new Set(letters)] })
  }
  return out
}
