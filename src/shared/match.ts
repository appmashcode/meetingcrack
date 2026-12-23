// Finds the prepared answer whose question is the same as the one just asked, by comparing
// the meaningful words. No AI: it takes well under a millisecond, so a match shows at once.
import type { PreparedAnswer } from './types'

const STOP = new Set(
  (
    'a,an,the,and,or,but,so,of,to,in,on,at,for,with,from,by,as,about,into,over,is,are,was,were,be,been,being,' +
    'am,do,does,did,doing,have,has,had,can,could,would,will,should,may,might,shall,must,what,whats,which,who,' +
    'whom,whose,when,where,why,how,i,me,my,mine,we,us,our,you,your,yours,he,she,they,them,their,it,its,this,' +
    'that,these,those,there,here,please,tell,give,share,talk,let,know,okay,ok,so,now,well,then,just,also,some,' +
    'any,much,many,little,bit,really,very,like,kind,sort,thing,things,quick,quickly,briefly,go,ahead,sure,' +
    'want,wanted,would,like,love,hear,understand,curious,wondering,could,explain,describe,walk,through,one,more,' +
    'great,good,nice,cool,alright,right,thanks,thank,say,most,biggest,greatest,main,done,worked,before,ever,per,' +
    'over,other,others,candidate,candidates,people,someone,anyone,already,currently,usually,generally,typically'
  ).split(',')
)

/** Words that mean the same thing in a question. */
const SAME: Record<string, string> = {
  yourself: 'self',
  introduce: 'self',
  introduction: 'self',
  background: 'self',
  strengths: 'strength',
  strong: 'strength',
  weaknesses: 'weakness',
  weak: 'weakness',
  hire: 'choose',
  choose: 'choose',
  select: 'choose',
  pick: 'choose',
  rate: 'rate',
  rates: 'rate',
  charge: 'rate',
  hourly: 'rate',
  salary: 'salary',
  compensation: 'salary',
  expectations: 'expect',
  expected: 'expect',
  expecting: 'expect',
  challenging: 'challenge',
  challenges: 'challenge',
  difficult: 'challenge',
  hardest: 'challenge',
  toughest: 'challenge',
  deal: 'handle',
  manage: 'handle',
  cope: 'handle'
}

function stem(w: string): string {
  if (SAME[w]) return SAME[w]
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2)
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

export function keyWords(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{N}#+.]+/gu) ?? []
  return new Set(words.map((w) => w.replace(/\.+$/, '')).filter((w) => w && !STOP.has(w)).map(stem))
}

/** How alike two questions are, 0 to 1, by their meaningful words. */
export function similarity(a: string, b: string): number {
  const x = keyWords(a)
  const y = keyWords(b)
  if (!x.size || !y.size) return 0
  const shared = [...x].filter((w) => y.has(w)).length
  if (!shared) return 0
  const overlap = shared / Math.min(x.size, y.size)
  const jaccard = shared / (x.size + y.size - shared)
  // One shared word is enough only when it is the whole of one question and the other is short
  // ("Tell me about yourself" / "Introduce yourself briefly"), not for longer questions.
  if (shared < 2 && (Math.min(x.size, y.size) > 1 || Math.max(x.size, y.size) > 2)) return 0
  return overlap * 0.6 + jaccard * 0.4
}

/** The prepared answer for this question, or null when none is close enough to trust. */
export function matchPrepared(question: string, items: PreparedAnswer[], min = 0.7): PreparedAnswer | null {
  let best: PreparedAnswer | null = null
  let score = min
  for (const p of items) {
    if (!p.answer.trim() || !p.question.trim()) continue
    const s = similarity(question, p.question)
    if (s >= score) {
      best = p
      score = s
    }
  }
  return best
}
