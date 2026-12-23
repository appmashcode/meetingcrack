import type { MeetingMode } from '@shared/types'

/**
 * Questions that come up in almost every meeting of a type. When the AI cannot think of new
 * questions (small local models tend to repeat the ones already prepared), the next ones from
 * here are answered instead, so "Add 5 more" always adds something useful.
 */
const CALLS_AND_INTERVIEWS = [
  'Can you tell me about yourself?',
  'Why are you interested in this project or role?',
  'What similar projects have you worked on?',
  'Walk me through a recent project you are proud of.',
  'Which technologies would you use for this, and why?',
  'Tell me about a difficult problem you solved.',
  'How do you handle a deadline that is hard to meet?',
  'What do you do when the requirements change in the middle of a project?',
  'How do you make sure your code is good quality?',
  'How do you test your work before you deliver it?',
  'How do you keep the client or your team updated on progress?',
  'What are your rates or salary expectations?',
  'When can you start, and how many hours can you give each week?',
  'What is your biggest strength?',
  'What is a weakness you are working on?',
  'Why are you looking for a change?',
  'How do you handle feedback or criticism?',
  'Tell me about a time you worked with a difficult client or teammate.',
  'How do you keep your skills up to date?',
  'Do you have any questions for us?'
]

export const QUESTION_BANK: Record<MeetingMode, string[]> = {
  client: CALLS_AND_INTERVIEWS,
  interview: CALLS_AND_INTERVIEWS,
  standup: [
    'What did you work on yesterday?',
    'What will you work on today?',
    'Are there any blockers?',
    'When will this task be done?',
    'Do you need help from anyone?',
    'Can you give a quick update on the current feature?',
    'Is anything at risk for this sprint?',
    'What did you find out about the bug you were looking at?'
  ]
}
