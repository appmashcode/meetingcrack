/**
 * What interviewers ask stories about. Each story should answer a different kind of question, so
 * a new story gets a theme the user's stories do not cover yet.
 */
export interface StoryTheme {
  id: string
  /** Told to the AI: what the story is about. */
  about: string
  /** Words that show a story is already about this. */
  words: RegExp
  /** Only when the skills mention one of these (an AI story for someone with no AI skills makes no sense). */
  needs?: RegExp
}

export const STORY_THEMES: StoryTheme[] = [
  {
    id: 'speed',
    about: 'a slow page, query or API that the user made much faster',
    words: /\b(slow|faster|speed|performance|optimi[sz]|latency|load time|lag)/i
  },
  {
    id: 'bug',
    about: 'a bug or failure in production that the user tracked down and fixed under pressure',
    words: /\b(bug|crash|outage|broke|failure|incident|hotfix|production issue)/i
  },
  {
    id: 'deadline',
    about: 'a tight deadline the user still delivered on, and how they planned it',
    words: /\b(deadline|on time|urgent|tight schedule|launch date)/i
  },
  {
    id: 'requirements',
    about: 'a client or manager who changed or was unclear about the requirements, and how the user handled it',
    words: /\b(requirement|changed (the|their) mind|unclear|scope|expectation)/i
  },
  {
    id: 'ai',
    about: 'an AI feature the user built into a product',
    words: /\b(ai|llm|openai|gpt|chatbot|rag|machine learning|embedding|langchain)\b/i,
    needs: /\b(ai|llm|openai|gpt|rag|machine learning|langchain|hugging ?face|claude)\b/i
  },
  {
    id: 'realtime',
    about: 'a real-time feature such as live updates, notifications or chat between users',
    words: /\b(real[- ]?time|socket|websocket|live update|notification)/i
  },
  {
    id: 'security',
    about: 'securing logins, permissions or user data',
    words: /\b(security|secure|auth|jwt|login|permission|role[- ]based|encrypt)/i
  },
  {
    id: 'data',
    about: 'designing or fixing a database or data model',
    words: /\b(database|schema|data model|migration|index|aggregation)/i
  },
  {
    id: 'delivery',
    about: 'automating testing or deployment so releases became safer',
    words: /\b(deploy|ci\/?cd|pipeline|automated test|docker|release)/i
  },
  {
    id: 'learning',
    about: 'learning a new technology quickly because a project needed it',
    words: /\b(learn(ed|t)? (a |the )?new|picked up|never used before|quickly learn)/i
  },
  {
    id: 'team',
    about: 'a disagreement or problem in the team that the user helped solve',
    words: /\b(disagree|conflict|teammate|team member|code review|mentor)/i
  }
]

/** The first theme that the other stories do not cover and that fits the skills; skips `tried`. */
export function pickTheme(others: string[], skills: string, tried: string[] = []): StoryTheme | null {
  const covered = (t: StoryTheme): boolean => others.some((text) => t.words.test(text))
  const fits = (t: StoryTheme): boolean => !t.needs || t.needs.test(skills)
  return STORY_THEMES.find((t) => !tried.includes(t.id) && fits(t) && !covered(t)) ?? null
}
