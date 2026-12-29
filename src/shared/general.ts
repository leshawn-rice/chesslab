// Tells questions about chess in general from questions about the game on the board, and answers them from the checked entries.
import { sansIn, squaresIn } from './facts'
import { findKnowledge, type Knowledge } from './knowledge'

const PIECE = '(?:king|queen|rook|bishop|knight|pawn|piece|horse|castle)'
/** Points at the game: "here", "this move", "am I", or anything that already happened. */
const TIED = /\b(here|now|this|that|these|those|currently|today|just|next|last|again|still|instead|was|were|did|had|has|been|played|moved|won|lost|took|am i|are we|i am|i'm|we are|my opponent|the opponent|he|she|they|him|them|his|her|their|white|black|your?|yours|coach|current|(good|bad|better|worse|winning|losing|safe|smart|wise|ok|okay|right|wrong) for me|move \d+)\b/
/** Words with which "you" means anyone. */
const ANYONE = /\b(do|can|should|does|could|would|must|if|when|do for|get|gets|give|gives) you\b/
/** Openings, which many people type without the apostrophe: "the kings indian". */
const OPENING = /\b(king|queen|bishop)s (?=(indian|gambit|opening|pawn (game|opening)|fianchetto)\b)/g
const read = (question: string) => question.toLowerCase().replace(/’/g, "'").replace(OPENING, "$1's ").trim()
/** Phases and habits, about which "my king" is any king. */
const ALWAYS = /\b(in|during) (the |an? |my )?(\w+ )?(endgames?|middle ?games?|openings?)\b|\b(early|always|ever|never|usually|generally|in general|too (soon|early|late)|every game|every move)\b|\bstop \w+ing\b|\b(get|become) better\b|\bimprove\b/
const OWN = new RegExp(`\\b(my|the|our) (\\w+ )?${PIECE}s?\\b(?!')`)
const NAMING = new RegExp(`\\b(an?) (\\w+[ -]){0,3}\\w+|\\b(\\w+ )?${PIECE}s\\b|\\bagainst (?!me\\b|it\\b)\\w+`)

/** Questions about the rules or about openings that look like questions about a move. */
const RULES = /\bcastl(e|ing) .*\b(once|after|when|if) .*\b(moved|check|attacked)\b|\bhow (long|often|much|many \w+) (should|do|does|must) (i|we|one|you|a beginner|beginners)\b.*\b(study|practi[cs]e|train|learn)\b|\bchess (clocks?|sets?|boards?|books?|players?|tournaments?|ratings?)\b|\b(castle|castling) (through|out of|into|while in|in|after) (check|moving)\b|\b(check)?mate with (just |only )?(a |an |one |two |the )?(lone )?(king|queen|rook|bishop|knight|pawn)s?\b|\b(accept|offer|claim) (a |the )?draw\b|\bwhat openings? (should|can|do|would) (i|we|one|beginners)\b.*\b(play|learn|start|study|pick|choose)\b/

/** Questions about practicing, which name "my games" or something that happened, and mean chess at large. */
const PRACTICE = /\bmy rating\b|\btake back (a|my) move\b|\bpuzzles? .*\b(every|each|per|a) (day|week)\b|\b(review|analy[sz]e|go over|learn from) my (own )?(games|losses)\b|\b(run|running) out of time\b|\bhow .*\b(keep|take|get|lose|have) the initiative\b|^\W*how (should|do|can|must) (i|we|one) (practi[cs]e|study|train|improve|get better)\W*$/

/** "How can I improve my bishop?" and "how do I make my position better?" ask for a move. */
const IMPROVE = new RegExp(`\\b(improve|activate|strengthen) (my|the) (\\w+ )?(${PIECE}s?|position|structure|setup)\\b(?! (\\w+ ){0,3}(play|endgames?|endings?|skills?))|\\bmake (my|the) (\\w+ ){1,3}(better|stronger|safer|more \\w+)\\b`)

/** "Is the pin on my knight dangerous?" is about that knight, and "when does my knight belong on the edge?" about any. */
const MINE = new RegExp(`^\\W*(is|are|was|were|can|should)\\b(?!.*\\b(when|if|once|after|castled)\\b).*\\bmy (\\w+ )?${PIECE}s?\\b`)
/** Whether a question points at the game, so that a general answer would miss it. */
export const tied = (question: string) => /\b(is|are) there\b|^\W*(is|are) the (center|centre|position|game)\b|\bdo (i|we) have\b(?! to\b)|\b(is|are|what are|what is|what's) my\b/i.test(question) || MINE.test(read(question)) || (squaresIn(question).length > 0 && /^\W*(is|are|was|were|can|should)\b/i.test(question)) || TIED.test(read(question).replace(ANYONE, '').replace(/\b(as|with|for) (white|black)\b|\b(when|if) (i am|i'm|we are|we're|im)\b/g, ''))

/** Whether a question reads as one about chess at large. "Should I castle?" is about the game, and "When should I castle?" is not. */
export function aboutChess(question: string): boolean {
  const q = read(question).replace(ANYONE, (m) => m.replace('you', 'one')).replace(/\b(when|if) (i am|i'm|we are|we're|im)\b/g, '$1 one is').replace(/\b(as|with|for) (white|black)\b/g, '').trim()
  if (asksName(question)) return true
  if ((RULES.test(q) || PRACTICE.test(q)) && !/\b(now|here|this (game|position))\b/.test(q)) return true
  if (IMPROVE.test(q)) return false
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

/** History, which no lesson tells. */
const INVENTED = /\b(invent\w*|who (created|named|discovered|first played)|came up with|thought of|named after|the history of|come from)\b/
/** Whether a question is about who invented something or where its name comes from. "Why is that called a mistake?" is about the move. */
export function asksName(question: string): boolean {
  const q = read(question)
  if (/\b(why|how come) .*\bcalled\b/.test(q)) return !/\b(this|that|these|those|my|your|his|her|their|mistakes?|blunders?|inaccura\w*|good|great|best|brilliant|bad|wrong)\b/.test(q) && !squaresIn(question).length && !sansIn(question).length
  return INVENTED.test(q)
}
/** Words that point at the board even when a lesson fits well. */
const POINTS = /\b(here|now|this|these|those|currently|still|again|instead|last|next|was|were|did|just|he|she|they|them|am i|are we|my opponent|the opponent|coach|current)\b|\b(is|are) there\b|\bdo (i|we) have\b(?! to\b)|\b(should|can) (i|we) have\b/
/** Whether a lesson fits a question so well that it is about chess at large, however it is put. */
export function fitsLesson(question: string, entries: Knowledge[]): boolean {
  const q = read(question).replace(ANYONE, '').replace(/\bwith (just|only)\b/g, 'with').replace(/\bwhen there (is|are)\b/g, 'when')
  if (POINTS.test(q) || IMPROVE.test(q) || squaresIn(question).length || sansIn(question).length || asksName(question)) return false
  const best = findKnowledge(question, entries)[0]
  if (!best) return false
  // An opening that is named is not a question about the next move, also with "White" or "Black" in it.
  if (best.entry.kind === 'opening' && best.score >= 5) return true
  if (/\b(white|black)\b|\b(good|bad|better|worse|winning|losing|safe|smart|wise|ok|okay|right|wrong) for me\b/.test(q) || MINE.test(q) || best.entry.id === 'check') return false
  const any = /\b(when|once|if) (i|we|one|both|the|a|you)\b|\bcastled king\b/.test(q) || ALWAYS.test(q)
  // "Should I attack on the kingside?" and "is the knight pinned?" ask about the board.
  if (/^\W*(should|shall|can|could|may) (i|we)\b|^\W*(is|are) (the|it)\b|\bunder attack\b/.test(q) && !any) return false
  return best.score >= (any ? 5.5 : 9)
}

/** What the checked entries say, and the lesson it comes from. Null when nothing fits. */
export function fromLessons(question: string, entries: Knowledge[]): { text: string; lesson: string } | null {
  if (asksName(question)) return null
  const found = findKnowledge(question, entries)
  if (!found.length) return null
  // "What is the difference between a pin and a skewer?" needs both.
  const both = /\b(difference|versus|vs|or|compare)\b/i.test(question) && found[1] && found[1].score >= found[0].score * 0.8 || (/\bbetter than\b/i.test(question) && found[1]?.entry.kind === 'opening' && found[0].entry.kind === 'opening') ? found.slice(0, 2) : found.slice(0, 1)
  return { text: both.map((f) => f.entry.says).join(' '), lesson: found[0].entry.lesson }
}

export const NOTHING_CHECKED = 'I have no checked answer to that.'
