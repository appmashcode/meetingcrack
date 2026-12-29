// A pasted or screenshot question carries text from around it (browser tabs, buttons, other
// windows). The answer to one starts with "Question: …", the question found in it, which the
// card shows instead of all that text.

/** Text with lines from around the question, worth finding the question in. */
export function isNoisy(question: string): boolean {
  return question.includes('\n') && question.length > 120
}

/** The line every prompt asks for first when the question is noisy. */
export const ASKED_RULE =
  'The text has lines from around the question (browser tabs, buttons, other windows). The very first line of your reply, exactly: "Question: " and the question or task found in the text, short, in its own language, with no answer in it. Then your answer below it, as the rules say.'

/** The answer without its "Question: …" line, and that question; a line still being written counts. */
export function splitAsked(answer: string): { asked: string; body: string } {
  // The first characters of the line, before "Question:" is complete, show nothing yet.
  if (/^\s*Q(u(e(s(t(i(o(n\s*)?)?)?)?)?)?)?$/i.test(answer)) return { asked: '', body: '' }
  const m = answer.match(/^\s*Question\s*:\s*([^\n]*)(\n|$)/i)
  if (!m) return { asked: '', body: answer }
  return { asked: m[1].trim(), body: answer.slice(m[0].length).trimStart() }
}
