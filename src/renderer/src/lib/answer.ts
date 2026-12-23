import type { Suggestion } from '../hooks/useSession'

/** The answer a card is showing: the prepared one, or the one the AI wrote now. */
export function shownAnswer(s: Suggestion): string {
  return s.view === 'prepared' && s.prepared ? s.prepared.answer : (s.result?.answer ?? '')
}
