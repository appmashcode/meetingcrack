// What kind of answer a question needs, decided in one place for the prompt, the model and the
// card. In this order, since the first that fits wins:
//   choice  options to pick, put in order or match: "Select B", "1-B, 2-A"
//   output  what given code prints or returns: the exact output, never new code
//   code    code to write, finish or fix: a working solution
//   typed   an answer box on the page: text to paste there
//   spoken  everything else, asked in the meeting: words to say

import { isTypedAnswer } from './asked'
import { isMultipleChoice } from './choice'
import { isCodingTask } from './code'

export type TaskKind = 'choice' | 'output' | 'code' | 'typed' | 'spoken'

/** Asks what given code prints, logs or returns, in English or Roman Urdu. */
const ASKS_FOR_OUTPUT =
  /\bwhat\s+(will|would|is|should)\s+(be\s+)?(the\s+)?(final\s+)?output\b|\b(predict(ed)?|guess|find|write|determine)\s+(the\s+|your\s+|its\s+)?(predicted\s+)?output\b|\boutput\s+(prediction|challenge|question)\b|\bwhat\s+(will|would|does|do)\s+(this|the|these|it|that)?\s*(following|above|below|given)?\s*(code|program|snippet|script|function|lines?)?\s*(print|log|output|return|display|show)s?\b|\bwhat\s+(gets|is|will\s+be)\s+(printed|logged|returned|displayed)\b|\boutput\s+(kya|kia)\s+(hoga|aayega|ayega|hogi|aaega)\b|\b(kya|kia)\s+(print|log|return)\s+(hoga|karega|kare\s*ga)\b|\boutput\s+likh/i

/** A test question about given code: what it prints, not code to write. */
export function isOutputTask(question: string): boolean {
  // A page (pasted or screenshot), never one spoken sentence: those are answered in words.
  return question.split('\n').filter((l) => l.trim()).length >= 3 && ASKS_FOR_OUTPUT.test(question)
}

export function taskKind(question: string): TaskKind {
  if (isMultipleChoice(question)) return 'choice'
  if (isOutputTask(question)) return 'output'
  if (isCodingTask(question)) return 'code'
  if (isTypedAnswer(question)) return 'typed'
  return 'spoken'
}

/** The short label the card shows, so it is clear at a glance what to do with the answer. */
export const TASK_LABEL: Record<TaskKind, string> = {
  choice: 'Select',
  output: 'Output',
  code: 'Code',
  typed: 'Type it',
  spoken: 'Say it'
}
