import type { AnswerLength, AnswerStyle, MeetingMode } from '@shared/types'

export const LENGTH_OPTIONS: { value: AnswerLength; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' }
]

export const STYLE_OPTIONS: { value: AnswerStyle; label: string }[] = [
  { value: 'simple', label: 'Simple English' },
  { value: 'professional', label: 'Professional' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'technical', label: 'Technical' },
  { value: 'confident', label: 'Confident' }
]

export const MODE_INFO: Record<MeetingMode, { label: string; icon: string; description: string }> = {
  interview: {
    label: 'Interview Mode',
    icon: 'user',
    description: 'Job interview: answers based on your CV, the job description and the company.'
  },
  standup: {
    label: 'Standup / Meeting',
    icon: 'users',
    description: 'Daily standup or team meeting: what you did, what is next, blockers.'
  },
  client: {
    label: 'Client Call',
    icon: 'briefcase',
    description: 'Freelance client calls: project, skills, rates and deadlines.'
  }
}

export const HOTKEYS = [
  { keys: 'Ctrl + Shift + Space', action: 'Answer now (last question)' },
  { keys: 'Ctrl + Shift + E', action: 'Explain the question in your language' },
  { keys: 'Ctrl + Shift + S', action: 'Simplify the answer' },
  { keys: 'Ctrl + Shift + L', action: 'Listening pause / resume' },
  { keys: 'Ctrl + Shift + H', action: 'Hide / show window' }
]
