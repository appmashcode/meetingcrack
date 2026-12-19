// Ready-made phrases. Fillers are shown while an answer is being generated so the
// user can start speaking right away instead of sitting in silence.

const FILLERS: Record<string, string[]> = {
  English: [
    "That's a great question.",
    'Let me think about that for a second.',
    'Good question. So,',
    'Sure, let me explain.',
    "Yes, that's something I have worked on."
  ],
  Arabic: ['سؤال جيد.', 'دعني أفكر للحظة.', 'بالتأكيد، دعني أوضح.'],
  German: ['Gute Frage.', 'Lassen Sie mich kurz nachdenken.', 'Ja, gerne erkläre ich das.'],
  French: ['Bonne question.', 'Laissez-moi réfléchir une seconde.', 'Bien sûr, je vous explique.'],
  Spanish: ['Buena pregunta.', 'Déjeme pensar un segundo.', 'Claro, le explico.'],
  Portuguese: ['Boa pergunta.', 'Deixe-me pensar um segundo.', 'Claro, vou explicar.'],
  Turkish: ['Güzel soru.', 'Bir saniye düşüneyim.', 'Tabii, açıklayayım.']
}

export function randomFiller(language: string): string {
  const list = FILLERS[language] ?? FILLERS.English
  return list[Math.floor(Math.random() * list.length)]
}

export interface PhraseGroup {
  title: string
  hint: string
  phrases: { text: string; meaning: string }[]
}

export const PHRASE_GROUPS: PhraseGroup[] = [
  {
    title: 'Did not understand',
    hint: 'When the question is unclear',
    phrases: [
      { text: 'Sorry, could you please repeat that?', meaning: 'Maaf kijiye, dobara bata dein?' },
      { text: 'Could you say that a bit more slowly, please?', meaning: 'Thora aahista bol dein?' },
      { text: 'Just to make sure I understand, do you mean…?', meaning: 'Confirm kar raha hoon, aap ka matlab hai…?' },
      { text: 'Could you give me an example?', meaning: 'Koi misaal de dein?' }
    ]
  },
  {
    title: 'Buying time',
    hint: 'While the answer loads',
    phrases: [
      { text: "That's a great question.", meaning: 'Bohat achha sawal hai.' },
      { text: 'Let me think about that for a second.', meaning: 'Ek second sochne dein.' },
      { text: 'Good point. Let me explain my approach.', meaning: 'Achhi baat hai, main apna tareeqa batata hoon.' }
    ]
  },
  {
    title: 'Client calls',
    hint: 'Useful for freelancing',
    phrases: [
      { text: 'Let me check and get back to you with an exact estimate.', meaning: 'Check karke exact estimate bhejta hoon.' },
      { text: 'Could you share the requirements in writing as well?', meaning: 'Requirements likh kar bhi bhej dein?' },
      { text: "I'll send you a short summary after this call.", meaning: 'Call ke baad short summary bhej doonga.' },
      { text: 'What is your expected timeline for this?', meaning: 'Aap ko ye kab tak chahiye?' }
    ]
  },
  {
    title: 'Wrapping up',
    hint: 'At the end of the meeting',
    phrases: [
      { text: 'Thank you for your time. It was great talking to you.', meaning: 'Waqt dene ka shukriya.' },
      { text: 'Do you have any other questions for me?', meaning: 'Aur koi sawal hai?' },
      { text: 'What would be the next step?', meaning: 'Agla qadam kya hoga?' }
    ]
  }
]
