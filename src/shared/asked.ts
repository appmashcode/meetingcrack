// A pasted or screenshot question carries text from around it (browser tabs, buttons, other
// windows). The answer to one starts with "Question: …", the question found in it, which the
// card shows instead of all that text.

/** Text with lines from around the question, worth finding the question in. */
export function isNoisy(question: string): boolean {
  return question.includes('\n') && question.length > 120
}

/** The line every prompt asks for first when the question is noisy. */
export const ASKED_RULE =
  'The text has lines from around the question (browser tabs, buttons, other windows). The very first line of your reply, exactly: "Question: " and the question or task found in the text, short, in its own language, with no answer in it, and without its number, title, tags or level. When a line starts with "Question:" or "Task:", use what it asks; never a title, a topic, a category or a score. Then your answer below it, as the rules say.'

/** An answer box to type into ("Apna answer type karo", "Type your answer"): the answer is pasted, not said. */
const TYPE_ANSWER =
  /\b(type|write|enter)\s+(your\s+|the\s+)?(answer|response|solution)\b|\b(answer|jawab)\s+(type|likh\w*)\s+kar|\bapna\s+(answer|jawab)\b|\byour\s+(\w+\s+)?answer\s*:/i

/** A pasted or screenshot task whose answer is typed into a box on the page. */
export function isTypedAnswer(question: string): boolean {
  // Several lines (a page), never one spoken sentence.
  return question.split('\n').filter((l) => l.trim()).length >= 3 && TYPE_ANSWER.test(question)
}

const ASKING =
  /\b(match|choose|select|pick|arrange|order|sequence|explain|describe|write|implement|which|what|how|why|karo|likho|batao)\b/i

/** The question in noisy text, for the card when the answer has no "Question:" line: never browser tabs. */
export function guessAsked(question: string): string {
  const lines = question.split('\n').map((l) => l.trim()).filter(Boolean)
  const labelled = lines.find((l) => /^(question|task)\s*\d*\s*[:.-]\s*\S/i.test(l))
  if (labelled) return labelled.replace(/^(question|task)\s*\d*\s*[:.-]\s*/i, '')
  const fits = (l: string) => l.length >= 12 && l.length <= 220
  const asks = lines.filter((l) => fits(l) && /\?\s*$/.test(l))
  if (asks.length) return asks[asks.length - 1]
  return lines.find((l) => fits(l) && ASKING.test(l) && !TYPE_ANSWER.test(l)) ?? ''
}

/** The question's number on the page ("Question 12", "Q7 of 20"), shown with it on the card; '' when none. */
export function questionNumber(question: string): string {
  const m = question.match(/\b(?:question|ques|q)\s*(?:no\.?|number|#)?\s*[.:#-]?\s*(\d{1,3})(?:\s*(?:of|\/)\s*(\d{1,3}))?(?!\d)/i)
  if (!m) return ''
  return m[2] ? `Q${m[1]} of ${m[2]}` : `Q${m[1]}`
}

/** What to paste into the answer box from a test answer: the value of its first "Answer:" line. */
export function answerToType(answer: string): string {
  const m = answer.match(/^\s*(?:Q?\s*\d+\s*)?Answer\s*:\s*(.+)$/im)
  if (!m) return answer.trim()
  return m[1].replace(/\s*\(Options?\s+[^)]*\bcorrect\)\s*$/i, '').trim()
}

/** The answer without its "Question: …" line, and that question; a line still being written counts. */
export function splitAsked(answer: string): { asked: string; body: string } {
  // The first characters of the line, before "Question:" is complete, show nothing yet.
  if (/^\s*Q(u(e(s(t(i(o(n\s*)?)?)?)?)?)?)?$/i.test(answer)) return { asked: '', body: '' }
  const m = answer.match(/^\s*Question\s*:\s*([^\n]*)(\n|$)/i)
  if (!m) return { asked: '', body: answer }
  return { asked: m[1].trim(), body: answer.slice(m[0].length).trimStart() }
}
