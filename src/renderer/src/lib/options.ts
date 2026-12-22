import type { AnswerLength, AnswerStyle, MeetingMode } from '@shared/types'

export const LENGTH_OPTIONS: { value: AnswerLength; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' }
]

export const STYLE_OPTIONS: { value: AnswerStyle; label: string; hint: string }[] = [
  { value: 'simple', label: 'Simple English', hint: 'Everyday words and short sentences: the easiest to read out loud.' },
  { value: 'professional', label: 'Professional', hint: 'Polished and formal, for interviews and senior people.' },
  { value: 'friendly', label: 'Friendly', hint: 'Warm and relaxed, like talking to a colleague.' },
  { value: 'technical', label: 'Technical', hint: 'Precise terms and details, for engineering conversations.' },
  { value: 'confident', label: 'Confident', hint: 'Direct and sure of itself, no hedging.' }
]

export const LENGTH_HINTS: Record<AnswerLength, string> = {
  short: '1-2 sentences: quick to read during a call.',
  medium: 'A short paragraph with one example.',
  long: 'A full answer with details and examples.'
}

// Shown in this order on the Meeting page.
export const MODE_INFO: Record<MeetingMode, { label: string; icon: string; description: string }> = {
  client: {
    label: 'Client Call',
    icon: 'briefcase',
    description: 'Freelance client calls: project, skills, rates and deadlines.'
  },
  interview: {
    label: 'Interview Mode',
    icon: 'user',
    description: 'Job interview: answers based on your skills, the job details and your salary and availability.'
  },
  standup: {
    label: 'Standup / Meeting',
    icon: 'users',
    description: 'Daily standup or team meeting: what you did, what is next, blockers.'
  }
}

export const HOTKEYS = [
  { keys: 'Ctrl + Shift + Space', action: 'Answer now', hint: 'Writes an answer to the last question', icon: 'sparkle' },
  { keys: 'Ctrl + Shift + E', action: 'Explain the question', hint: 'In your own language', icon: 'help' },
  { keys: 'Ctrl + Shift + S', action: 'Simplify the answer', hint: 'Shorter, easier words', icon: 'feather' },
  { keys: 'Ctrl + Shift + L', action: 'Pause or resume listening', hint: 'The transcript stops while paused', icon: 'pause' },
  { keys: 'Ctrl + Shift + H', action: 'Hide or show the window', hint: 'It keeps listening while hidden', icon: 'eye' },
  {
    keys: 'Ctrl + Shift + V',
    action: 'Answer what you copied',
    hint: 'A question you copied, or a screenshot (Win + Shift + S), from any app',
    icon: 'copy'
  }
]

/** Development roles offered in "Your role", by group. */
export const ROLE_GROUPS: { group: string; roles: string[] }[] = [
  {
    group: 'Web',
    roles: [
      'Full Stack Developer',
      'MERN Stack Developer',
      'MEAN Stack Developer',
      'Frontend Developer',
      'Backend Developer',
      'React Developer',
      'Next.js Developer',
      'Angular Developer',
      'Vue.js Developer',
      'Node.js Developer',
      'Python Developer',
      'Django Developer',
      'Java Developer',
      'Spring Boot Developer',
      '.NET Developer',
      'PHP Developer',
      'Laravel Developer',
      'Ruby on Rails Developer',
      'Go Developer',
      'WordPress Developer',
      'Shopify Developer'
    ]
  },
  {
    group: 'Mobile',
    roles: ['Mobile App Developer', 'React Native Developer', 'Flutter Developer', 'iOS Developer', 'Android Developer']
  },
  {
    group: 'AI and data',
    roles: [
      'AI Engineer',
      'Generative AI Engineer',
      'Machine Learning Engineer',
      'Data Scientist',
      'Data Engineer',
      'Data Analyst'
    ]
  },
  {
    group: 'Cloud and DevOps',
    roles: ['DevOps Engineer', 'Cloud Engineer', 'Site Reliability Engineer', 'Cybersecurity Engineer']
  },
  {
    group: 'Quality and design',
    roles: ['QA Engineer', 'Test Automation Engineer', 'UI/UX Designer']
  },
  {
    group: 'More',
    roles: [
      'Software Engineer',
      'Game Developer',
      'Unity Developer',
      'Blockchain Developer',
      'Embedded Systems Engineer',
      'Software Architect',
      'Technical Lead',
      'Engineering Manager',
      'Product Manager',
      'Project Manager',
      'Scrum Master',
      'Business Analyst'
    ]
  }
]
