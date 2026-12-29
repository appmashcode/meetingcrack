// Coding tasks (a screenshot of a code editor, a pasted task, or "write a function that…"): the
// answer is working code, shown as code with a Copy button, not words to say.

/** Asks to write, finish or fix code. */
const ASKS_FOR_CODE =
  /\b(write|implement|complete|create|code|build)\s+(a|an|the|your|this|some)?\s*(\w+\s+)?(function|program|method|class|script|query|algorithm|solution|code|component|hook|endpoint|api)\b|\bwrite\s+your\s+code\b|\byour\s+code\s+(here|editor)\b|\bcode\s+editor\b|\bsubmit\s+code\b|\bexpected\s+output\b|\bfix\s+(the|this)\s+(bug|code)\b|\bwhat\s+(will|does)\s+(this|the following)\s+code\b/i

/** Lines that are code, not prose. */
const CODE_SYNTAX =
  /\bfunction\s+\w+\s*\(|\b(def|fn|func)\s+\w+\s*\(|=>\s*[{(]|\bconsole\.log\s*\(|\bSystem\.out\.print|#include\s*<|\bpublic\s+(static\s+)?\w+[\w<>[\]]*\s+\w+\s*\(|\bprint\s*\(.*\)\s*$|^\s*(const|let|var)\s+\w+\s*=|\bSELECT\s+[\w*,\s]+\s+FROM\s+\w+/im

/** True for a task that needs code in the answer. */
export function isCodingTask(question: string): boolean {
  return ASKS_FOR_CODE.test(question) || CODE_SYNTAX.test(question)
}

/** The answer split into words and fenced code blocks; a block still being written runs to the end. */
export function splitCode(answer: string): { code: boolean; lang: string; text: string }[] {
  const parts: { code: boolean; lang: string; text: string }[] = []
  const re = /```([\w+#.-]*)[^\n]*\n?([\s\S]*?)(```|$)/g
  let last = 0
  for (const m of answer.matchAll(re)) {
    const before = answer.slice(last, m.index).trim()
    if (before) parts.push({ code: false, lang: '', text: before })
    parts.push({ code: true, lang: m[1] || '', text: m[2].replace(/\s+$/, '') })
    last = (m.index ?? 0) + m[0].length
    if (!m[3]) break
  }
  const rest = answer.slice(last).trim()
  if (rest) parts.push({ code: false, lang: '', text: rest })
  return parts
}
