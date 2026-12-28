// Tells questions about chess in general from questions about the game on the board, and answers them from the checked entries.
import { sansIn, squaresIn } from './facts'
import { findKnowledge, type Knowledge } from './knowledge'

const PIECE = '(?:king|queen|rook|bishop|knight|pawn|piece|horse|castle)'
/** Points at the game: "here", "this move", "am I", or anything that already happened. */
const TIED = /\b(here|now|this|that|these|those|currently|today|just|next|last|again|still|instead|was|were|did|had|has|been|played|moved|won|lost|took|am i|are we|i am|i'm|we are|my opponent|the opponent|he|she|they|him|them|his|her|their|white|black|your?|yours|coach|current|move \d+)\b/
/** Words with which "you" means anyone. */
const ANYONE = /\b(do|can|should|does|could|would|must|if|when) you\b/
/** Phases and habits, about which "my king" is any king. */
const ALWAYS = /\b(in|during) (the |an? |my )?(\w+ )?(endgames?|middle ?games?|openings?)\b|\b(early|always|ever|never|usually|generally|in general|too (soon|early|late)|every game|every move)\b|\bstop \w+ing\b|\b(get|become) better\b|\bimprove\b/
const OWN = new RegExp(`\\b(my|the|our) (\\w+ )?${PIECE}s?\\b(?!')`)
const NAMING = new RegExp(`\\b(an?) (\\w+[ -]){0,3}\\w+|\\b(\\w+ )?${PIECE}s\\b|\\bagainst (?!me\\b|it\\b)\\w+`)

/** Questions about the rules or about openings that look like questions about a move. */
const RULES = /\b(castle|castling) (through|out of|into|while in|in|after) (check|moving)\b|\b(check)?mate with (just |only )?(a |an |one |two |the )?(lone )?(king|queen|rook|bishop|knight|pawn)s?\b|\b(accept|offer|claim) (a |the )?draw\b|\bwhat openings? (should|can|do|would) (i|we|one|beginners)\b.*\b(play|learn|start|study|pick|choose)\b/

/** Whether a question points at the game, so that a general answer would miss it. */
export const tied = (question: string) => /\b(is|are) there\b|\bdo (i|we) have\b|\b(is|are|what are|what is|what's) my\b/i.test(question) || TIED.test(question.toLowerCase().replace(/’/g, "'").replace(ANYONE, '').replace(/\b(as|with|for) (white|black)\b|\b(when|if) (i am|i'm|we are|we're|im)\b/g, ''))

/** Whether a question reads as one about chess at large. "Should I castle?" is about the game, and "When should I castle?" is not. */
export function aboutChess(question: string): boolean {
  const q = question.toLowerCase().replace(/’/g, "'").replace(ANYONE, (m) => m.replace('you', 'one')).replace(/\b(when|if) (i am|i'm|we are|we're|im)\b/g, '$1 one is').replace(/\b(as|with|for) (white|black)\b/g, '').trim()
  if (RULES.test(q) && !/\b(now|here)\b/.test(q)) return true
  if (TIED.test(q) || squaresIn(question).length || sansIn(question).length) return false
  // "Is trading queens good?" is about doing it now.
  if (/^\W*who\b.*\b(better|worse|ahead|behind)\b|^\W*(is|would|does) \w+ing (off )?(the )?\w+ (\w+ )?(good|bad|better|ok|okay|wise|help|hurt|work|lose|win)\b/.test(q) && !ALWAYS.test(q)) return false
  if (OWN.test(q) && !ALWAYS.test(q) && !/^\W*when\b/.test(q)) return false
  if (/\bthe (threat|threats|plan|best move|score|idea|position)\W*$/.test(q) && !/\bthe [\w-]+ position\W*$/.test(q)) return false
  if (/\b(when|if) one is\b/.test(q)) return true
  if (/^\W*(so |and |ok |okay |hey |but )*when (should|do|does|can|is|must)\b/.test(q)) return true
  if (/^\W*(so |and |ok |okay |hey |but )*(what's|whats|what (is|are|does)|who|how (much|many|does)|explain|tell me|define|describe)\b/.test(q)) return ALWAYS.test(q) || !/\b(best|better|good|right|my) (next )?(moves?|reply|replies|plan)\W*$|\b(my|winning|losing|the game|i have|we have|turning point|called|under attack|possible|in danger)\b/.test(q)
  if (/^\W*(so |and |ok |okay |hey |but )*(is|are|do|does|can|could) (?!i\b|we\b|one\b|it\b|there\b|my\b)/.test(q)) return NAMING.test(q) && !/\bpossible\b/.test(q)
  if (/\b(how|what|where|why)\b/.test(q)) return NAMING.test(q) && !/\bhow (do|can|should) (i|we) (win|lose|save|protect|trap|get|take) (a|an) (\w+ )?(piece|pawn|queen|rook|bishop|knight)\W*$/.test(q) || ALWAYS.test(q) || /\bhow (do|can|should|to|would)( i| one| we)? (play|meet|beat|face|counter|win) (?!on\b|it\b|an? )\w+/.test(q)
  return /\bshould (i|we|one)\b/.test(q) && (ALWAYS.test(q) || /\b(when|if) (i|we|one)\b/.test(q))
}

/** What the checked entries say, and the lesson it comes from. Null when nothing fits. */
export function fromLessons(question: string, entries: Knowledge[]): { text: string; lesson: string } | null {
  const found = findKnowledge(question, entries)
  if (!found.length) return null
  // "What is the difference between a pin and a skewer?" needs both.
  const both = /\b(difference|versus|vs|or|compare)\b/i.test(question) && found[1] && found[1].score >= found[0].score * 0.8 ? found.slice(0, 2) : found.slice(0, 1)
  return { text: both.map((f) => f.entry.says).join(' '), lesson: found[0].entry.lesson }
}

export const NOTHING_CHECKED = 'I have no checked answer to that.'
