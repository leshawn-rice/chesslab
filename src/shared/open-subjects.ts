// Questions about things ChessLab does not work out, such as long-term plans or whether a king is weak. It says so first, and then
// what it does know, so that the player does not take the facts about a move for the answer.
import { Chess, type Color } from 'chess.js'
import { capital, list, nameFor, other, type Company } from './facts'
import { Structure } from './structure'

const MY = "(?:my|your|his|her|their|our|the|white['’]s|black['’]s|(?:my|the) opponent['’]s)"
const SUBJECTS: Array<[RegExp, string]> = [
  [new RegExp(`\\b(?:weak\\w*|expos\\w*|unsafe|vulnerable|open(?:s|ed)? up)\\b.{0,20}\\b${MY} king(?!side)\\b|\\b${MY} king(?!side)(?:['’]s)?\\b.{0,20}\\b(?:weak\\w*|expos\\w*|unsafe|vulnerable|safety)\\b`, 'i'), 'I cannot judge how weak a king is. I only see checks, captures and forced checkmates.'],
  [/\bweak(?:en\w*)? (?:my|your|his|her|their|the) (?:king|queen) ?side\b|\bopen(?:s|ed)? (?:up )?(?:my|your|his|her|their|the) (?:king|queen) ?side\b|\b(?:my|your|his|her|their) king(?:['’]s)? position\b/i, 'I cannot judge how weak a king is. I only see checks, captures and forced checkmates.'],
  [/\b(?:my|your|the) strategy\b|\blong[- ]term\b|\bstrategic\w*\b|\bwhich (?:side|wing) (?:of the board )?(?:should|do|to)\b/i, 'I cannot work out long-term plans. I only see the best next move.'],
  [/\b(?:worst|least active|most active|strongest|weakest) piece\b|\b(?:bishop|knight|rook)s? (?:is |are )?(?:better|stronger|worse) than (?:my|your|his|her|their|the|a) (?:\w+ )?(?:bishop|knight|rook)|\b(?:good|bad) bishop\b|\bbishop (?:good|bad)\b|\bbetter pieces\b|\b(?:badly|well|poorly) placed\b/i, 'I cannot judge which piece is better or worse placed.'],
  [/\bweak(?:er|est)? (?:\w+ )?squares?\b|\bweakness(?:es)?\b/i, 'I cannot judge which squares are weak.'],
  [/\b(?:more|less|enough|control\w*) space\b|\bspace advantage\b|\bthe initiative\b|\bactive\b|\bactivity\b|\bdevelopment\b/i, 'I cannot measure space, development, activity or the initiative.'],
  [/\b(?:is|was) (?:the|this|it an?|this an?) (?:position |game )?(?:open|closed)(?: or (?:open|closed))?\b(?! file)/i, 'I cannot judge how open or closed a position is.']
]
const PAWNS = /\bpawn (?:structure|formation|chain|skeleton|island)s?\b|\b(?:my|your|their|his|her) pawns (?:weak|bad|good|ok|okay|broken|healthy)\b|\bpawn on [a-h][1-8] weak\b|\b(?:are|why are) (?:my|your|their|his|her) pawns\b.*\b(?:weak|bad|good|broken|healthy)\b/i

/** What stands out about the pawns, straight from the board. */
export function pawnFacts(fen: string, v: Company): string {
  const s = new Structure(fen), g = new Chess(fen)
  const side = (c: Color): string[] => {
    const pawns = g.board().flat().filter((p) => p?.type === 'p' && p.color === c).map((p) => p!.square)
    const has = nameFor(c, v).has
    const say = (squares: string[], word: string) => (squares.length ? [`${capital(has)} pawn${squares.length > 1 ? 's' : ''} on ${list(squares.sort())} ${squares.length > 1 ? 'are' : 'is'} ${word}.`] : [])
    return [...say(pawns.filter((p) => s.doubled(p)), 'doubled'), ...say(pawns.filter((p) => s.isolated(p)), `isolated, with no pawn on the files beside ${pawns.filter((p) => s.isolated(p)).length > 1 ? 'them' : 'it'}`), ...say(pawns.filter((p) => s.passed(p)), 'passed')]
  }
  const first = v.color ?? 'w', out = [...side(first), ...side(other(first))]
  return out.length ? `${out.join(' ')} I cannot judge how much that matters here.` : 'Neither side has doubled, isolated or passed pawns. I cannot judge the pawn structure beyond that.'
}

/** What to say first when a question is about something ChessLab does not work out, or null. */
export function openSubject(question: string, fen: string, v: Company): string | null {
  if (PAWNS.test(question)) return pawnFacts(fen, v)
  return SUBJECTS.find(([r]) => r.test(question))?.[1] ?? null
}
