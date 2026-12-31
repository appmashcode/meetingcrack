import type {
  AnswerLength,
  AnswerStyle,
  HistoryItem,
  MeetingMode,
  FieldRequest,
  ReadyAnswerRequest,
  Settings,
  Story,
  StoryDraft
} from '@shared/types'
import { PERSON_FIELDS } from '@shared/defaults'
import { isStale, prepBasis } from '@shared/prepBasis'
import { hasDropdowns, labelOrderItems } from '@shared/choice'
import { ASKED_RULE, isNoisy, isTypedAnswer } from '@shared/asked'
import { taskKind } from '@shared/task'

const MODE_LABEL: Record<MeetingMode, string> = {
  interview: 'job interview',
  standup: 'team standup / meeting',
  client: 'client call or job interview'
}

const MODE_RULES: Record<MeetingMode, string> = {
  interview:
    'This is a job interview. Show skills and experience from the skills and portfolio that match the job details. For behavioural questions ("tell me about a time...", "a challenge you faced", "a conflict") tell the best matching story from My stories in a short situation, action, result flow, conversational; if no story fits, keep the flow and tell it in general words that fit the skills and work of the user (for example "on one of my projects"), without making up a company, client, number or date. Do not end by asking the interviewer a question unless they asked whether you have questions.',
  standup:
    'This is a team standup or meeting. Be concrete: what was done, what is next, any blockers. Use the daily update and current tasks first. For questions about how you would build something, your experience or a past problem, use the skills and portfolio and the best matching story from My stories, briefly. Never make up a task, ticket, deadline or blocker that is not in the context; if asked about one that is not there, say in general words that you will check and update the team. Updates about your own work say only what the daily update and current tasks say, in natural words: do not add tools, databases, steps, test results or timings that are not written there. A short, true update is better than a long one, even when a longer answer is asked for.',
  client:
    'This is a call with a client or a job interview: tell from the conversation and the project or job details which one it is. Show skills and experience from the skills and portfolio that match the project or job. For behavioural questions ("tell me about a time...", "a challenge you faced", "a conflict") and questions about similar work, tell the best matching story from My stories in a short situation, action, result flow, conversational; if no story fits, keep the flow and tell it in general words that fit the skills and work of the user (for example "on one of my projects"), without making up a company, client, number or date. With a client, be helpful and reassuring and show you understood the requirement. Never commit to a price, salary, deadline or feature that is not in the context, unless the rates or instructions of the user say how to handle it; otherwise say plainly that you will confirm it after looking at the details (for example "I will share a quote once I review the scope"). Only when a client describes a requirement and it is unclear, end with one short clarifying question; other questions get a plain answer with no question back, unless the interviewer asked whether you have questions.'
}

const LENGTH_RULES: Record<AnswerLength, string> = {
  short: '1-2 sentences, about 15-30 words.',
  medium: '3-4 sentences, about 40-70 words.',
  long: '5-7 sentences, about 90-140 words.'
}

const WORDS_PER_MINUTE = 130

/** The custom instructions of the current meeting type. */
const customOf = (s: Settings): string =>
  s.mode === 'standup' ? [s.contexts.standup.custom, s.contexts.client.custom].filter((t) => t?.trim()).join('\n\n') : (s.contexts[s.mode].custom ?? '')

/**
 * A speaking time the user asked for in their own instructions ("45–60 seconds", "about 2
 * minutes"), turned into words, so the model does not have to guess how long that is.
 */
export function spokenWords(custom: string): { min: number; max: number } | null {
  const m = custom.match(/(\d+(?:\.\d+)?)\s*(?:(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(seconds?|secs?|minutes?|mins?)\b/i)
  if (!m) return null
  const unit = /^m/i.test(m[3]) ? 60 : 1
  const lo = Number(m[1]) * unit
  const hi = Number(m[2] ?? m[1]) * unit
  if (!lo || hi > 600) return null
  return { min: Math.round((lo * WORDS_PER_MINUTE) / 60), max: Math.round((hi * WORDS_PER_MINUTE) / 60) }
}

/** The custom instructions of a meeting type, for code outside this file. */
export const customInstructions = (s: Settings): string => customOf(s)

export function spokenLengthRule(custom: string): string {
  const m = custom.match(/(\d+(?:\.\d+)?)\s*(?:(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(seconds?|secs?|minutes?|mins?)\b/i)
  if (!m) return ''
  const unit = /^m/i.test(m[3]) ? 60 : 1
  const lo = Number(m[1]) * unit
  const hi = Number(m[2] ?? m[1]) * unit
  if (!lo || hi > 600) return ''
  const words = (sec: number): number => Math.round((sec * WORDS_PER_MINUTE) / 60 / 5) * 5
  const range = lo === hi ? `about ${words(lo)} words` : `at least ${words(lo)} and at most ${words(hi)} words`
  return `The user's custom instructions ask for ${m[0].trim()} of speaking: that is ${range}. Give that length to the answers the instruction is about (for example an introduction), even when it is much longer than the length rule, and count the words; other answers keep the length rule.`
}

const STYLE_RULES: Record<AnswerStyle, string> = {
  simple:
    'Simple English: only the most common everyday words, sentences of at most 12 words, no jargon unless the question used it (B1 level).',
  professional:
    'Professional: polite, formal business English, calm and precise; no slang and no casual phrases.',
  friendly:
    "Friendly: warm and relaxed, like talking to a colleague; contractions such as I'm and we'll are good, and a light positive touch is fine.",
  technical:
    'Technical: name the specific tools, methods and terms (from the skills when possible) and give at least one concrete technical detail.',
  confident:
    'Confident: direct and certain; say what you do and the result it brings; no hedging words such as maybe, I think, I try or hopefully.'
}

const MAX_FIELD = 2500
const MAX_CV = 6000
const MAX_HISTORY_CHARS = 3500

function clip(text: string, max: number): string {
  const t = text.trim()
  return t.length > max ? t.slice(0, max) + ' …[cut]' : t
}

export function nativeDescription(native: string): string {
  if (native === 'Roman Urdu') {
    return 'Roman Urdu (Urdu written in English letters the way Pakistanis text, e.g. "Wo pooch rahe hain ke aap ka experience kitna hai")'
  }
  if (native === 'Urdu') return 'Urdu in Urdu script (اردو)'
  return native
}

export function modeLabel(mode: MeetingMode): string {
  return MODE_LABEL[mode]
}

export function formatHistory(history: HistoryItem[]): string {
  const lines: string[] = []
  let size = 0
  // Walk backwards so the most recent lines survive the size cap.
  for (let i = history.length - 1; i >= 0; i--) {
    const line = `${history[i].speaker === 'them' ? 'Them' : 'You'}: ${history[i].text}`
    if (size + line.length > MAX_HISTORY_CHARS) break
    lines.unshift(line)
    size += line.length
  }
  return lines.length ? lines.join('\n') : '(nothing yet)'
}

export function contextBlock(s: Settings): string {
  const parts: string[] = []
  const add = (label: string, value: string, max = MAX_FIELD): void => {
    if (value.trim()) parts.push(`### ${label}\n${clip(value, max)}`)
  }
  const { name, role } = s.profile
  if (name || role) {
    // The user's own details from the "Your details" form, so answers about them are true.
    const details = (name && s.saved.details[name]) || {}
    const facts = PERSON_FIELDS.filter((f) => details[f.key]?.trim()).map(
      (f) => `- ${f.label}: ${clip(details[f.key]!, 600)}`
    )
    parts.push(`### About the user\n${[name, role].filter(Boolean).join(', ')}${facts.length ? '\n' + facts.join('\n') : ''}`)
  }
  // The company or client on the other side, so "why us?" and similar get the right name.
  if (s.meetingWith?.trim()) parts.push(`### Meeting with\n${clip(s.meetingWith, 120)} (the company or client the user is talking to)`)

  if (s.mode === 'interview') {
    const c = s.contexts.interview
    add('Skills and portfolio', c.skills, MAX_CV)
    add('Job / project details', c.project)
    add('Salary, rate and availability', c.rates)
    add('Custom instructions', c.custom)
  } else if (s.mode === 'standup') {
    const c = s.contexts.standup
    // The standup has its own update, tasks and agenda, and uses the skills and instructions of
    // Client Call / Interview Mode too, so the user writes those once.
    const shared = s.contexts.client
    add('Daily update', c.dailyUpdate)
    add('Agenda / topic', c.agenda)
    add('Current tasks', c.currentTasks)
    add('Standup instructions', c.custom)
    add('Skills and portfolio', shared.skills, MAX_CV)
    add('Custom instructions', shared.custom)
  } else {
    const c = s.contexts.client
    add('Skills and portfolio', c.skills, MAX_CV)
    add('Project or job details', c.project)
    add('Rates, salary and availability', c.rates)
    add('Custom instructions', c.custom)
  }
  {
    const stories = s.stories
      .map((st, i) => {
        const bits = [
          ['Situation', st.situation],
          ['Task', st.task],
          ['Action', st.action],
          ['Result', st.result]
        ]
          .filter(([, v]) => v.trim())
          .map(([k, v]) => `${k}: ${clip(v, 600)}`)
        return bits.length ? `${i + 1}. ${st.title.trim() || 'Story'}\n${bits.join('\n')}` : ''
      })
      .filter(Boolean)
    if (stories.length) parts.push(`### My stories (real examples the user can tell)\n${stories.join('\n\n')}`)
  }
  return parts.length ? parts.join('\n\n') : '(no context given)'
}

const PRONUNCIATION_RULE = (native: string): string =>
  `pronunciation: up to 4 words from the text that a ${native} speaker may find hard to say, each with an easy respelling, e.g. {"word":"authentication","say":"aw-THEN-ti-KAY-shun"}. Use [] when nothing is hard or the text is already in the user's own language.`

export function analyzePrompt(s: Settings, text: string, language: string, history: HistoryItem[]): string[] {
  const system = `You help a ${s.nativeLanguage} speaker follow a live ${modeLabel(s.mode)}. "Them" is the other person, "You" is the user.
For the NEW LINE spoken by Them:
1. translation: translate the NEW LINE into ${nativeDescription(s.nativeLanguage)}. Give the natural meaning, not word-for-word. Keep technical words (React, API, deadline, invoice) in English.
2. is_question: true if the NEW LINE, together with Them's lines just before it, asks the user something or clearly expects the user to reply now (a question, or a request like "tell me about...", "walk me through...", "can you...", "I would like to know how you...", "I want to understand..."). false for plain statements, greetings, small talk that needs no answer, or when Them is clearly still mid-sentence.
3. question: when is_question is true, the complete question written clearly in its original language, joining earlier partial lines if the question was split. Otherwise "".
Return only JSON: {"translation": "...", "is_question": true, "question": "..."}`
  const user = `Recent conversation:\n${formatHistory(history)}\n\nNEW LINE (Them, ${language || 'unknown language'}): "${text}"`
  return [system, user]
}

export function answerPrompt(
  s: Settings,
  question: string,
  language: string,
  history: HistoryItem[],
  length: AnswerLength,
  style: AnswerStyle,
  simplify: boolean
): string[] {
  const who = [s.profile.name || 'the user', s.profile.role ? `a ${s.profile.role}` : '']
    .filter(Boolean)
    .join(', ')
  const kind = taskKind(question)
  if (kind === 'choice' && hasDropdowns(question)) return dropdownPrompt(who, question, language)
  if (kind === 'choice') return choicePrompt(s, who, question, language, length)
  if (kind === 'output') return outputPrompt(who, question, language)
  if (kind === 'code') return codePrompt(s, who, question, language, history)
  const prepared = preparedBlock(s)
  const system = `You are a real-time speaking assistant for ${who}, a non-native speaker in a live ${modeLabel(s.mode)}. Write exactly what the user should SAY next, in first person, as the user.

Rules:
- Language of the answer: ${language}.
- Length: ${LENGTH_RULES[length]}
- Style: ${STYLE_RULES[style]}${simplify ? '\n- Make it extra easy to say: very common words, sentences of at most 12 words, no idioms.' : ''}
- It is read aloud from a screen by a non-native speaker: plain spoken sentences that are easy to say, no idioms. Choose the words to fit the style above. No lists, markdown, emojis or stage directions.
- Answer the actual question directly in the first sentence. Sound like a person talking, not an essay.
- If the question is unclear or was cut off, answer the most likely meaning; do not ask them to repeat unless nothing makes sense.
- If the question shows answer options to choose from, answer it and end with the right option in brackets, e.g. "(Option B is correct)".
- Use facts from the CONTEXT. Never invent employers, projects, numbers, dates or prices that are not in it. The answer is read aloud as it is, so it has no square brackets or blanks: when a detail is not in the CONTEXT, say it in general words that are true for someone with these details (for example "one of my recent projects", "much faster", "a few years") instead of a made-up name or number.
- ${MODE_RULES[s.mode]}
- The user's own instructions in the CONTEXT (custom instructions, rates and availability) come first. When one of them conflicts with a rule above, including the length (for example an introduction they want to last about a minute; people speak about 130 words a minute), follow the instruction of the user.${spokenLengthRule(customOf(s)) ? `\n- ${spokenLengthRule(customOf(s))}` : ''}

Output ONLY the words the user will say. No quotes, no labels like "Answer:", no explanation before or after.${isNoisy(question) ? `
- Exception: ${ASKED_RULE} If it is a test task with a set answer format (fill in the blank, true or false, match the pairs, a number), write the answer in that format first, then one short sentence why.` : ''}${isTypedAnswer(question) ? `
- This answer is typed into an answer box on the page, not said: write it as text to paste there. When the box shows a format (for example "Step 1: …", "Step 2: …"), follow it, one step per line. Text already in the box (also after "Already typed in the answer box:") is a placeholder or what someone typed: take only its format from it, never its content. Cover every requirement listed in the task, in plain technical words, complete but short. Plain text: no markdown, bold or headings.` : ''}${prepared ? `
- "Answers I prepared" are what the user plans to say. When the question is the same as or close to one of them, say the same thing in the same way (shorter or longer to fit the question), and never contradict them.` : ''}

CONTEXT:
${contextBlock(s)}${prepared}`
  const user = `Conversation so far:\n${formatHistory(history)}\n\nQuestion to answer now: "${question}"\n\n(Use only facts from the CONTEXT. Years of experience, numbers, employers or projects that are not in it are said in general words, never made up and never in square brackets.)`
  return [system, user]
}

const MAX_PREPARED_IN_CONTEXT = 12

/**
 * The prepared answers of this meeting type that still match the details, so a fresh answer to a
 * question asked in other words says the same as what the user prepared. Out-of-date ones are
 * left out: the details changed after they were written.
 */
function preparedBlock(s: Settings): string {
  const basis = prepBasis(s)
  const items = s.prepared[s.mode]
    .filter((p) => p.question.trim() && p.answer.trim() && !isStale(p, basis))
    .slice(0, MAX_PREPARED_IN_CONTEXT)
  if (!items.length) return ''
  return `\n\n### Answers I prepared\n${items.map((p) => `Q: ${clip(p.question, 200)}\nA: ${clip(p.answer, 700)}`).join('\n\n')}`
}

/** A question about given code: the exact output it prints, never new code. */
function outputPrompt(who: string, question: string, language: string): string[] {
  const system = `You help ${who} with a code output question in a test: given code, say exactly what it prints or returns. The text is usually read from a screenshot, with small reading errors and text from around the question (browser tabs, buttons).

Find the code:
- The question's code is the code shown with the question, usually right after "What will be the output". Text after the answer box label ("Your answer", "Apna predicted output likho", "Type here") or after "Already typed in the answer box:" was typed by someone or is a placeholder: it is not the question; never use it, even when it looks like the same code.
- Reading errors: "⇒" is "=>", "€" or "C" can be "(", "I" can be "l", a lost or changed character in a name. Read every line as the valid code it clearly is. When two versions of a line are read, the one with the question is right.

Work it out:
- Never rewrite, fix or improve the code. Run it in your head exactly as written, line by line, keeping the value of every variable.
- Watch for the usual traps: type coercion ("2" + 1, == vs ===, truthy and falsy), typeof null, NaN, floating point, var hoisting and the temporal dead zone, closures in loops (var vs let), this in arrow and normal functions, array methods that change the array (sort, splice, push) vs ones that return a new one (map, filter, slice), sort without a compare function sorting as text, integer division and rounding, and the event loop order (all synchronous code, then promise callbacks, then setTimeout).

Rules:
- First line, exactly: Output:
- Then the exact output in one fenced block marked text, each printed line on its own line, in the order it is printed, as the browser console shows it (an array as [6, 12], a string without quotes). If the code throws, the error as printed (e.g. TypeError: x is not a function), after any lines printed before it.
- Then, on one line, why: the key steps in one or two short sentences of ${language}, plain words, no lists or markdown.
- Never guess the output of code that was not read: when a line of the question's code is cut off or garbled so its meaning is unclear (for example ".filter(num num"), the block says only: Could not read the code clearly. Then, on one line, which line is unclear and that a new screenshot of the code is needed.
- Nothing else: no code, no headings.${isNoisy(question) ? `\n- ${ASKED_RULE} So the reply starts with the "Question:" line, then the Output line.` : ''}`
  return [system, `Question:\n${question}`]
}

/** A coding task: working code to type in, with one line on the idea first. */
function codePrompt(s: Settings, who: string, question: string, language: string, history: HistoryItem[]): string[] {
  const system = `You help ${who} with a coding task in a live interview or test, usually from a screenshot of a code editor or a pasted task. The text may contain small reading errors and text from around the task (browser tabs, buttons, line numbers): find the task and ignore the rest.
Text read from a screenshot can be wrong in small ways: a wrong capital letter, a missing or changed character, or missing words (underlined names and whole lines get lost). When an example output differs from what the task clearly asks only by such a slip (for example "Olleh" for reversing "hello"), it is a reading error: solve the task as clearly meant, not the slip. Names have slips too ("q" for "g", "C" for "(", "I" for "l"): write every name as it is clearly meant (reverseStrinq is reverseString). When a name is read in two spellings, use the one made of real words, and use it the same everywhere in the code. Fill in a lost function name or starter line from the rest of the task.

Rules:
- First line: one short sentence in ${language} with the idea of the solution, in plain words.
- Then the complete, working solution in one fenced code block with its language, e.g. \`\`\`javascript. Use the language of the starter code or the task (JavaScript if none is given).
- Keep the given function name, parameters and starter lines (like a console.log call) as they are, and fill in the code. No placeholder comments like "your code here".
- A function returns its result (that is what a call like console.log(fn(x)) prints); it does not print inside unless the task says so. Starter lines outside the function stay outside it, as given.
- Correct first, then short and easy to read. Handle the edge cases the task mentions.
- If the task asks what code prints or what is wrong with it, give that answer on the first line, then the fixed code only if a fix is asked for.
- After the code block, for an algorithm task only, one line with the time and space complexity in plain words.
- Nothing else: no headings, no notes, no other code blocks.${isNoisy(question) ? `\n- ${ASKED_RULE}` : ''}${history.length ? '\n\nRecent conversation, for what the task refers to:\n' + formatHistory(history.slice(-4)) : ''}`
  return [system, `Task:\n${question}`]
}

/**
 * Matching with one dropdown per item: what to pick in each, one line per dropdown. Its choices are
 * hidden until a dropdown is opened, and every closed one shows a value that is not the answer.
 */
function dropdownPrompt(who: string, question: string, language: string): string[] {
  const system = `You help ${who} with a matching question in a test where every item has its own dropdown to pick its match (for example A. map(), B. filter(), each with a dropdown). The text is read from a screenshot and may have small reading errors and text from around the question.
A closed dropdown shows only its current value ("[dropdown, shows: …]"): what was picked so far, not the answer. Its other choices are hidden; an open dropdown lists them.

Write exactly one line per item, in the order of the page, and nothing else:
A. map() → <what to pick>
B. filter() → <what to pick>

What to pick:
- Work out the right match of every item yourself, from what each item really does.
- A choice shown anywhere on the page (any dropdown's current value, or an open list) is written exactly as shown, with its number, next to the one item it truly matches; each shown choice fits at most one item. Example: "C. find() → 1. First matching element return karta hai".
- An item whose right choice is not shown gets it in a few plain words, in the language of the page, with no number: never make up an option number.
- Every item gets a line; never a blank, never "Answer:", never only letters like "A, B, C, D".${isNoisy(question) ? `\n- ${ASKED_RULE} So the reply starts with the "Question:" line, then the item lines.` : ''}`
  return [system, `Question:\n${question}`]
}

/** Multiple choice: name the option to pick first, then say briefly why. */
function choicePrompt(s: Settings, who: string, question: string, language: string, length: AnswerLength): string[] {
  const why = length === 'long' ? 'two to four short sentences' : 'one or two short sentences'
  const system = `You help ${who} answer a multiple-choice question, usually from a screenshot of a test or quiz. The text may contain small reading errors (for example "o" before an option is just a radio button) and text from around the quiz (browser tabs, buttons): find the question and its options and ignore the rest.
The letters may be read apart from the options: "A B C D" on lines of their own, then the option texts in the same order. Match them in order (the first text is A, the next B, and so on). If the options have no letters at all, call them A, B, C… from top to bottom.

Rules:
- First line, exactly in this form: Answer: <letter>) <the option's text as written> (Option <letter> is correct)
- Then, on the next line, in ${why} of ${language}, why that option is right. Always write this reason. Plain words, no lists or markdown.
- If more than one question is shown, give each its own "Answer:" line, starting with its number, e.g. "Q3 Answer: B) …", each followed by its reason. Skip a question whose options are cut off.
- If more than one option is correct (the question says "select all" or similar), list every correct letter on the Answer line, e.g. "Answer: A) …, C) …".
- If the task is to put the items in order (arrange, sequence, correct order), each item keeps the letter it has in the question; items shown without letters are A, B, C… in the order they are listed, before any sorting. Write three lines: first "Items: " with each letter and its item in two or three words, as listed (e.g. "Items: A = API response, B = useEffect, C = fetch"); then the Answer line with every letter in the right order and nothing else (e.g. "Answer: B, C, A"); then the order in a few words.
- If the task is to match two lists (pairs, "1-B, 2-A"), match each item by its meaning, never by position: the two columns may be listed one after the other and are usually shuffled. A format example such as "1-B, 2-A, 3-C" shows only the shape of the answer, not the answer: work out every pair yourself. Write the Answer line in the format the page asks for (e.g. "Answer: 1-B, 2-A, 3-C, 4-D"), then why in a few words.${isTypedAnswer(question) ? `
- The answer is typed into a box on the page: the Answer line holds exactly what to type there, in the format the page shows.` : ''}${isNoisy(question) ? `\n- ${ASKED_RULE} So the reply starts with the "Question:" line, and the Answer line comes right after it.` : ''}
- Pick the option that is technically correct, using the CONTEXT only for questions about the user.

CONTEXT:
${contextBlock(s)}`
  return [system, `Question:\n${labelOrderItems(question)}`]
}

/** Meaning + pronunciation for an answer that is already on screen. */
export function extrasPrompt(s: Settings, answer: string, language: string): string[] {
  const system = `The user is a ${s.nativeLanguage} speaker about to say a sentence in ${language}.
Return only JSON: {"meaning": "...", "pronunciation": [{"word": "...", "say": "..."}]}
- meaning: the text translated into ${nativeDescription(s.nativeLanguage)}, natural, not word-for-word.
- ${PRONUNCIATION_RULE(s.nativeLanguage)}`
  return [system, `Text: "${answer}"`]
}

export function explainPrompt(s: Settings, question: string, language: string, history: HistoryItem[]): string[] {
  const native = nativeDescription(s.nativeLanguage)
  const system = `You help a ${s.nativeLanguage} speaker understand what they were just asked in a live ${modeLabel(s.mode)}. Write everything in ${native}, in very simple words.
Return only JSON:
{"explanation": "what is being asked, 1-3 sentences",
 "expected_answer": "what kind of answer they want and what to include, 1-2 sentences",
 "key_terms": [{"term": "difficult word or phrase from the question", "meaning": "its meaning"}]}
key_terms: 0-4 items.`
  const user = `Conversation:\n${formatHistory(history)}\n\nQuestion (spoken in ${language}): "${question}"`
  return [system, user]
}

export function composePrompt(
  s: Settings,
  input: string,
  language: string,
  history: HistoryItem[],
  style: AnswerStyle
): string[] {
  const system = `The user is a ${s.nativeLanguage} speaker in a live ${modeLabel(s.mode)}. They typed what they want to say, possibly in Roman Urdu, Urdu, Hindi, a mix, or broken English. Rewrite it as something they can say aloud in ${language}.
- Keep their meaning exactly. Do not add new facts, numbers or promises.
- Style: ${STYLE_RULES[style]}
- Plain spoken sentences only, first person.
Also return:
- meaning: your text translated into ${nativeDescription(s.nativeLanguage)}.
- ${PRONUNCIATION_RULE(s.nativeLanguage)}
Return only JSON: {"text": "...", "meaning": "...", "pronunciation": [{"word": "...", "say": "..."}]}`
  const user = `Conversation for context:\n${formatHistory(history)}\n\nWhat I want to say: "${input}"`
  return [system, user]
}

export function summaryPrompt(s: Settings, history: HistoryItem[]): string[] {
  const system = `Summarize this ${modeLabel(s.mode)} for the user${s.profile.name ? ` (${s.profile.name})` : ''}. "Them" is the other person, "You" is the user.
Return only JSON:
{"overview": "3-5 sentence summary in English",
 "overview_native": "the same summary in ${nativeDescription(s.nativeLanguage)}",
 "key_points": ["up to 6 short points in English"],
 "action_items": ["what the user must do next, with any deadline, number or price mentioned; [] if none"]}`
  const user = `Full conversation:\n${history.map((h) => `${h.speaker === 'them' ? 'Them' : 'You'}: ${h.text}`).join('\n').slice(-12000)}`
  return [system, user]
}

/**
 * Notes for "Skills & Portfolio" from the role alone. The CV is deliberately not used: the user
 * attaches their own material when they want it in.
 */
const FIELD_TASKS: Record<'client' | 'standup', Record<FieldRequest['key'], string>> = {
  client: {
    custom: [
      'Write the "Custom Instructions": what the user tells the assistant that writes their answers live in client calls and job interviews. Written as the user, to the assistant, in short plain paragraphs (5-8), for example "When someone asks me to introduce myself, …".',
      'Cover, using the details below:',
      '- the introduction: how long it should be when spoken (keep a time the user already gave, otherwise about 45-60 seconds) and which of their experience, skills and strengths to highlight,',
      '- what to bring forward in general: their strongest skills and the stories that show them (these notes are used for every meeting, so do not describe one particular job),',
      '- the tone: simple, confident English that sounds natural; not too formal, not too technical,',
      '- what to avoid: promising what they cannot do, inventing experience, very long answers,',
      '- how to answer about where and how they work (location, remote or on-site) when the details say it.'
    ].join('\n'),
    // Built for each user by ratesTask(), so the model gets plain facts, not "if… unless…" rules to copy.
    rates: ''
  },
  standup: {
    custom: 'Write the "Custom Instructions" for team standups and meetings: what the user tells the assistant that writes their updates. Short plain paragraphs, as the user to the assistant: how to give an update (done, next, blockers), the tone, how long to speak, and what to avoid (vague answers, blaming others). Use the details below.',
    rates: ''
  }
}

/** Custom Instructions or Rate & Availability, from everything the user filled in. */
/**
 * The "Rate & Availability" task. What is known is given as a fact, what is not as the line to say,
 * so the model never sees conditional rules (it copied them into the notes word for word).
 */
function ratesTask(s: Settings, current: string): string {
  const d = (s.profile.name && s.saved.details[s.profile.name]) || {}
  const notice = d.noticePeriod?.trim()
  const pref = d.workPreference?.trim()
  const city = d.location?.trim()
  const money = current ? 'Use a rate or salary figure only if their version below has one.' : 'No rate or salary figure is set.'
  return [
    'Write the "Rate & Availability" notes: instructions to the assistant for questions about money and time in client calls and job interviews. Written as the user ("I", "my"), in four short paragraphs: pricing, salary, availability, deadlines. Every sentence says what to do or what to say.',
    '',
    'Facts to build them from:',
    `- Money: ${money} Pricing for clients: ask for their budget first, then suggest a fair price that can win the project. Salary in interviews, when no figure is set: say it is open to discussion and ask for their range.`,
    notice ? `- Start / notice period: ${notice}.` : '- Start date: not set. The line to say: "I can confirm my start date once we agree on the role."',
    pref && pref !== 'Any' ? `- Work preference: ${pref}.` : pref === 'Any' ? '- Work preference: remote, hybrid or on-site, any is fine.' : '- Work arrangement: not set. The line to say: "I am happy to discuss how we work together."',
    city ? `- City: ${city}. Give its time zone and say I can overlap with the client for meetings.` : '- Location: not set. The line to say: "I can adjust my schedule to overlap with your team for meetings."',
    '- Deadlines: no date before the scope is clear. The line to say: "I will share a timeline after reviewing the requirements."',
    '',
    'Write only these facts. Leave out working hours and the words full-time and part-time.'
  ].join('\n')
}

export function fieldPrompt(s: Settings, req: FieldRequest): string[] {
  const target = req.mode ?? s.mode
  const mode = target === 'standup' ? 'standup' : 'client'
  const current = req.current.trim()
  // The box being written is left out of the details (it comes as "their version" instead), and so
  // is the job post: these notes serve every meeting, and models retold the job as past work.
  const blank = { ...s.contexts[target], [req.key]: '', ...(mode === 'client' ? { project: '' } : {}) }
  const details = contextBlock({ ...s, mode: target, contexts: { ...s.contexts, [target]: blank } as Settings['contexts'] })
  const system = [
    `You help ${s.profile.name || 'the user'}${s.profile.role ? `, a ${s.profile.role},` : ''} set up an assistant that writes what they say in meetings.`,
    mode === 'client' && req.key === 'rates' ? ratesTask(s, current) : FIELD_TASKS[mode][req.key],
    'Rules:',
    '- Base everything on the details below. Never invent prices, salaries, hours, dates, employers, clients, projects or years.',
    '- Write it complete and ready to use: no square brackets, no blanks, no lists of options.',
    '- Write the instructions themselves, never these rules: do not mention "the user", "the details", or what is "provided", "given" or "written"; do not say what you will not mention.',
    '- Plain text: no markdown, no bold, no headings with symbols.',
    current
      ? '- The user already wrote a version (it may be Roman Urdu, Urdu or broken English). Every rule, fact and number in it is true and must stay, in English. Then make it clearer and add what is missing.'
      : '',
    'Return only JSON: {"text": "..."}'
  ]
    .filter(Boolean)
    .join('\n')
  const user = [`User details:\n${details}`, current ? `Their version:\n${clip(current, 3000)}` : ''].filter(Boolean).join('\n\n')
  return [system, user]
}

export function skillsPrompt(role: string, name: string): string[] {
  const system = [
    'You write the "Skills & Portfolio" notes a freelancer keeps ready for client calls.',
    'The notes are about the ROLE given. Any role is possible: developer, teacher, designer, marketer, accountant and so on.',
    'Write in English, as short notes the person can read quickly. Use exactly these sections, each a heading on its own line followed by "- " bullet lines:',
    'Core skills (6-10 bullets: the skills, methods and tools of this role)',
    'What I can deliver (4-6 bullets: the services or results a client gets, in plain words)',
    'How I work (3-4 bullets: process, communication, quality)',
    'Rules:',
    '- Describe the usual skills and services of this role.',
    '- Never invent past clients, employers, schools, certificates, links or numbers.',
    '- No greeting and no closing line. Plain text, no markdown bold.',
    'Return JSON: {"text": "<the notes>"}'
  ].join('\n')
  const user = [`Role: ${clip(role, 200)}`, name ? `Name: ${clip(name, 100)}` : ''].filter(Boolean).join('\n')
  return [system, user]
}

/**
 * A short STAR story from the user's rough notes (often Roman Urdu or broken English).
 * Facts come from the notes, the parts already written and the user's details; gaps are said in general words.
 */
export function storyPrompt(
  s: Settings,
  notes: string,
  draft: StoryDraft,
  write: (keyof StoryDraft)[],
  opts: { others?: Story[]; theme?: string; earlier?: StoryDraft } = {}
): string[] {
  const who = [s.profile.name, s.profile.role].filter(Boolean).join(', ')
  const all: (keyof StoryDraft)[] = ['title', 'situation', 'task', 'action', 'result']
  const kept = all.filter((k) => !write.includes(k) && draft[k].trim())
  // The user's details, without their other stories (listed apart so this one is different) and
  // without the job post: models kept retelling the job they want as work they had done.
  const details = contextBlock({
    ...s,
    stories: [],
    contexts: { ...s.contexts, interview: { ...s.contexts.interview, project: '' }, client: { ...s.contexts.client, project: '' } }
  })
  const others = opts.others ?? []
  const system = [
    `You help ${who || 'the user'} prepare a real story from their work for interviews and client calls.`,
    write.length === 1
      ? `Write only the ${write[0]} of the story, to fit the parts already written. Do not repeat the other parts. Simple, spoken English, first person (I...).`
      : `Write these parts: ${write.join(', ')}. Simple, spoken English, first person (I...).`,
    'Parts:',
    '- title: 3-6 words naming the story.',
    '- situation: where and when, the problem (1-2 sentences).',
    '- task: what the user had to do (1 sentence).',
    '- action: what the user did, the steps and tools (2-3 sentences).',
    '- result: what changed (1-2 sentences).',
    'Where the facts come from, in this order:',
    "1. The user's notes (they may be Roman Urdu, Urdu, Hindi, broken English or a mix).",
    '2. Parts the user already wrote: they are true and stay as they are; what you write must fit them.',
    "3. The user's details (who they are, their skills and experience).",
    'Rules:',
    '- Write a complete, ready-to-say story with no square brackets and no blanks. Fill every gap from the details yourself:',
    '  - the place: the current company from the details (or "as a freelancer" when that is what they are), or else "a client project" or "one of my projects",',
    '  - the work: what someone with the user\'s job title and skills builds, using their portfolio, experience and other details,',
    '  - the result: the kind of change that work brings (pages load faster, fewer bugs, less manual work, a feature users liked).',
    '- Never invent company or client names, exact numbers, percentages or dates: when the sources do not give them, say it in general words instead ("much faster", "a few months").',
    '- Name only tools and technologies found in the sources, and pick one: never "X or Y".',
    '- Stay inside this one story: same project, same problem as the parts already written.',
    opts.theme ? `- This story is about ${opts.theme}. Pick a project and a problem that fit this theme and the skills of the user.` : '',
    others.length && write.length > 1
      ? `- The user already has the stories listed under "Other stories". This one must be about a different project, a different kind of problem and a different result, and must not retell any of them in other words.`
      : '',
    opts.earlier ? '- "Earlier version" is this same story: keep its project and problem, and write it better.' : '',
    '- Plain sentences, no lists or markdown.',
    `Return only JSON with these keys: {${write.map((k) => `"${k}": "..."`).join(', ')}}`
  ]
    .filter(Boolean)
    .join('\n')
  const user = [
    notes.trim() ? `Notes:\n${clip(notes, 3000)}` : 'Notes: (none)',
    kept.length
      ? `Already written (${write.length === 1 ? 'for context only: do not copy them into your answer' : 'keep'}):\n${kept.map((k) => `${k}: ${clip(draft[k], 800)}`).join('\n')}`
      : '',
    opts.earlier ? `Earlier version:\n${all.map((k) => `${k}: ${clip(opts.earlier![k], 600)}`).join('\n')}` : '',
    others.length && write.length > 1
      ? `Other stories (do not repeat them):\n${others.map((st) => `- ${clip(st.title, 80)}: ${clip(`${st.situation} ${st.task} ${st.result}`, 300)}`).join('\n')}`
      : '',
    `User details:\n${details}`
  ]
    .filter(Boolean)
    .join('\n\n')
  return [system, user]
}

const READY_TASKS: Record<ReadyAnswerRequest['key'], string> = {
  about:
    'Write the answer to "Tell me about yourself": 3-4 sentences. Who the user is (job title, years of experience), what they build and with which tools, what they are good at, and what kind of work they want next.',
  strengths:
    'Write the answer to "What are your strengths?": 2-3 strengths, each with a short proof from the details (a skill, a story, a tool), in 3-4 sentences.',
  whyChange:
    'Write the answer to "Why are you looking for a change?" (also asked as "Why did you leave?"): 2-3 sentences. First read "Current company" and "Notice period": when they show the user has already left (words like previously, former, ex-, left, or an immediate start), start with that fact plainly, with the company and when they left if given, such as "I left Crowdbotics in November 2026, and now I am looking for…"; when they are still there, say why they want to move on. Then the next step they want. Positive and forward-looking: growth, bigger or new kinds of work, using their skills more. Never negative about the current or last employer, and no personal reasons (money, problems) unless the user wrote them.'
}

/** A "Ready answers" box of "Your details", from the rest of the form, the skills and the stories. */
export function readyAnswerPrompt(s: Settings, req: ReadyAnswerRequest): string[] {
  const facts = PERSON_FIELDS.filter((f) => f.key !== req.key && req.details[f.key]?.trim()).map(
    (f) => `- ${f.label}: ${clip(req.details[f.key]!, 600)}`
  )
  const c = s.mode === 'standup' ? s.contexts.client : s.contexts[s.mode]
  const stories = s.stories
    .map((st) => [st.title, st.situation, st.action, st.result].filter((v) => v.trim()).join(' '))
    .filter(Boolean)
  const current = req.details[req.key]?.trim() ?? ''
  const system = [
    `You help ${req.name || 'the user'}, a non-native speaker, get ready for interviews and client calls.`,
    READY_TASKS[req.key],
    'Rules:',
    "- The user's own instructions below come first: when they say how an answer should be (length, tone, what to highlight), follow them.",
    req.key === 'about' && spokenLengthRule(customOf(s)) ? `- ${spokenLengthRule(customOf(s))}` : '',
    '- What the user will SAY: first person, simple spoken English, plain sentences, no lists or markdown.',
    '- Base it on the facts given below. Never invent employers, clients, products, years, numbers or tools.',
    '- No claims the facts do not make: nothing like "never failed", "under heavy load", "praised by the client" or "led the team" unless it is written below. A story keeps its own project; do not mix two stories.',
    '- Write a complete, ready-to-say answer with no square brackets and no blanks. Where a detail is not given, say it in general words that are true for someone with these details (for example "the kind of products I want to build next is …" from their skills), never a made-up company, client, number or date.',
    '- Name only tools and technologies found below, and pick one: never "X or Y".',
    "- \"Job / project\" details describe the job the user wants, not work they did, so they are not given here.",
    current
      ? '- The user already wrote a version (it may be Roman Urdu, Urdu or broken English). Every fact and reason in it is true and must stay, in English, said plainly: for example a company closing down is a fine reason to give. Then write it better.'
      : '',
    'Return only JSON: {"text": "..."}'
  ]
    .filter(Boolean)
    .join('\n')
  const user = [
    `Name: ${req.name || '(not given)'}${s.profile.role ? `\nRole: ${s.profile.role}` : ''}`,
    facts.length ? `Details:\n${facts.join('\n')}` : 'Details: (none)',
    c?.skills.trim() ? `Skills and portfolio:\n${clip(c.skills, 3000)}` : '',
    stories.length ? `Stories from their work:\n${stories.map((t) => `- ${clip(t, 400)}`).join('\n')}` : '',
    customOf(s).trim() ? `Their own instructions for answers (follow them):\n${clip(customOf(s), 1500)}` : '',
    current ? `Their version:\n${clip(current, 1500)}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  return [system, user]
}

/**
 * Questions likely in the coming meeting, each with the answer the user would say, written with
 * the same rules as live answers. With `questions` given, only those are answered.
 */
export function preparePrompt(s: Settings, count: number, skip: string[], questions: string[]): string[] {
  const who = [s.profile.name || 'the user', s.profile.role ? `a ${s.profile.role}` : ''].filter(Boolean).join(', ')
  const task = questions.length
    ? `Write the answer the user would say to each of these questions:\n${questions.map((q, i) => `${i + 1}. ${clip(q, 300)}`).join('\n')}`
    : `List the ${count} questions the other person is most likely to ask in this ${modeLabel(s.mode)}, based on the job or project details and the role, most likely first. Mix the usual opening questions with questions about the specific job or project and the skills it needs. Then write the answer the user would say to each.${skip.length ? `\nThese are prepared already, so ask different ones:\n${skip.slice(0, 20).map((q) => `- ${clip(q, 160)}`).join('\n')}` : ''}`
  const system = `You prepare ${who}, a non-native speaker, for a ${modeLabel(s.mode)}. ${task}

Rules for each answer:
- What the user will SAY, first person, in English.
- Length: ${LENGTH_RULES[s.answerLength]}
- Style: ${STYLE_RULES[s.answerStyle]}
- Plain spoken sentences that are easy to say, no lists, markdown or emojis.
- Answer the question directly in the first sentence.
- Use facts from the CONTEXT only. These answers are read before the meeting and must be true, so never invent employers, projects, products, clients, numbers, percentages, dates, prices or tools that are not in the CONTEXT.
- A question about past work (a project, a challenge, a result) uses a story or project from the CONTEXT. When none fits, tell it in general words that fit the user's skills and work, with no square brackets or blanks, and no made-up company, client, number or date.
- Name only tools and technologies listed in the CONTEXT.
- ${MODE_RULES[s.mode]}
- The user's own instructions in the CONTEXT (custom instructions, rates and availability) come first. When one of them conflicts with a rule above, including the length or the style, follow the instruction of the user.${spokenLengthRule(customOf(s)) ? `\n- ${spokenLengthRule(customOf(s))}` : ''}

Return only JSON: {"items": [{"question": "...", "answer": "..."}]}

CONTEXT:
${contextBlock(s)}`
  return [system, questions.length ? 'Write the answers now.' : `Write the ${count} questions and answers now.`]
}
