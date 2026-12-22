// Multiple-choice questions (often a pasted screenshot of a test): the answer names the option
// to pick first, and the answer card shows it as a big "Select B" badge.

/** True when the text lists options such as "A. …", "B) …", "(c) …"; both A and B must be there. */
export function isMultipleChoice(question: string): boolean {
  const letters = new Set<string>()
  // Lookarounds, so one option never swallows the next: OCR can read a radio button as "C)"
  // right before "A. …", and both must still count.
  for (const m of question.matchAll(/(?<=^|[\s(])([A-Fa-f])\s?[.):](?=\s+\S)/gm)) letters.add(m[1].toUpperCase())
  return letters.has('A') && letters.has('B')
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
