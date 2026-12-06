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
    description: 'Job interview: CV, job description aur company ke hisaab se jawab.'
  },
  standup: {
    label: 'Standup / Meeting',
    icon: 'users',
    description: 'Daily standup ya team meeting: kal kya kiya, aaj kya karna hai, blockers.'
  },
  client: {
    label: 'Client Call',
    icon: 'briefcase',
    description: 'Freelancing client calls: project, skills, rate aur deadline ki baat.'
  }
}

export const HOTKEYS = [
  { keys: 'Ctrl + Shift + Space', action: 'Abhi jawab banao (last sawal ka)' },
  { keys: 'Ctrl + Shift + E', action: 'Sawal ko Urdu mein explain karo' },
  { keys: 'Ctrl + Shift + S', action: 'Jawab aur aasaan (Simplify) karo' },
  { keys: 'Ctrl + Shift + L', action: 'Listening pause / resume' },
  { keys: 'Ctrl + Shift + H', action: 'Window chhupao / dikhao' }
]
