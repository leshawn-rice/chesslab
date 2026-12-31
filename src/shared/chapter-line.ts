// Practicing a notebook chapter one line at a time, from the start to where the line ends.
import { moveNumber, type Tree } from './tree'

type Color = 'w' | 'b'
/** Whose move leads to a position. */
export const moverOf = (tree: Tree, id: number) => tree.nodes[tree.nodes[id].parent].fen.split(' ')[1] as Color

/** The signs ?, ?? and ?!. */
const BAD = [2, 4, 6]
/**
 * Every line of a chapter that one side can practice, as the numbers of its positions without the start, the main line first.
 * Moves of that side which the chapter marks as bad are left out, with all that follows them. The other side's mistakes stay, since they need an answer.
 */
export function linesOf(tree: Tree, mine: Color): number[][] {
  const out: number[][] = []
  const open: { id: number; line: number[] }[] = [{ id: 0, line: [] }]
  while (open.length) {
    const { id, line } = open.pop()!
    const next = tree.nodes[id].children.filter((c) => moverOf(tree, c) !== mine || !tree.nodes[c].nags?.some((n) => BAD.includes(n)))
    if (!next.length && line.some((x) => moverOf(tree, x) === mine)) out.push(line)
    open.push(...next.map((c) => ({ id: c, line: [...line, c] })).reverse())
  }
  return out
}

/** What tells each line from those before it: the first move that is new. When the person has to find that move, the line only has a number until it is finished. */
export function lineNames(tree: Tree, lines: number[][], mine: Color, finished: ReadonlySet<number>): string[] {
  const seen = new Set<number>()
  return lines.map((line, i) => {
    const fresh = line.find((id) => !seen.has(id))!
    for (const id of line) seen.add(id)
    if (!i) return 'Main line'
    return moverOf(tree, fresh) === mine && !finished.has(i) ? `Line ${i + 1}` : `With ${moveNumber(tree, fresh)} ${tree.nodes[fresh].san}`
  })
}

/** The line to go on with after a move: the one being practiced if it has the move, then one not finished yet. Null when no line has the move here. */
export function lineAfter(tree: Tree, lines: number[][], line: number, played: number, uci: string, finished: ReadonlySet<number>): number | null {
  const at = played ? lines[line][played - 1] : 0
  const to = tree.nodes[at].children.find((c) => tree.nodes[c].uci === uci)
  if (to === undefined) return null
  if (lines[line][played] === to) return line
  const all = lines.flatMap((l, i) => (l[played] === to ? [i] : []))
  return all.find((i) => !finished.has(i)) ?? all[0] ?? null
}
/** The next line that is not finished, or null when all are. */
export function nextLine(count: number, line: number, finished: ReadonlySet<number>): number | null {
  for (let k = 1; k < count; k++) if (!finished.has((line + k) % count)) return (line + k) % count
  return null
}

/** The moves that are right for the person after a number of moves in a line, or at their next turn. */
export function answersAt(tree: Tree, lines: number[][], line: number, played: number, mine: Color): number[] {
  const i = lines[line].findIndex((id, k) => k >= played && moverOf(tree, id) === mine)
  if (i < 0) return []
  const { parent } = tree.nodes[lines[line][i]]
  return tree.nodes[parent].children.filter((c) => lines.some((l) => l[i] === c))
}

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }
/** Whether a text names a move, in notation or in simple words. A pawn move can also be found where only its square is meant. */
export function names(text: string, { san, uci }: { san: string; uci: string }): boolean {
  const to = uci.slice(2, 4)
  const forms = [`${uci.slice(0, 2)}\\s?[-–→]?\\s?${to}`]
  if (san[0] === 'O') forms.push(san.startsWith('O-O-O') ? '[O0]-[O0]-[O0]|castl(?:e|es|ing) (?:queenside|long)' : '(?<!-)[O0]-[O0](?!-)|castl(?:e|es|ing)')
  else if (NAMES[san[0]]) forms.push(`${san[0]}[a-h]?[1-8]?x?${to}`, `${NAMES[san[0]]} (?:(?:goes |moves |takes |captures )?(?:to |on )?)?${to}`)
  // "My e4 repertoire" and "the e4 pawn" are not about playing it.
  else forms.push(`${san.replace(/[=+#].*$/, '')}(?! (?:opening|repertoire|system|player|pawn|square)s?\\b)`, `(?:takes?|captures?|taking|capturing) (?:on )?${to}`)
  return new RegExp(`(?<![A-Za-z0-9])(?:${forms.join('|')})(?![A-Za-z0-9])`, 'i').test(text)
}

/** Which notes of a line have been told after a number of moves. One that names the move to find waits until that move is played, or until the person has asked for it, at one of the positions in `asked`. */
export function notesTold(tree: Tree, lines: number[][], line: number, played: number, mine: Color, asked: readonly number[]): number[] {
  const path = [0, ...lines[line].slice(0, played)]
  const answers = path.map((_, k) => (asked.includes(k) ? [] : answersAt(tree, lines, line, k, mine)))
  return path.filter((id, i) => { const { note } = tree.nodes[id]; return !!note && answers.slice(i).some((all) => !all.some((a) => names(note, tree.nodes[a]))) })
}
