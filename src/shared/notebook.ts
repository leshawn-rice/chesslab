// Study notebooks: chapters that each hold one PGN, with side lines, comments, signs and drawings.
// On the screen they are called playbooks and lines. The code, the database, backups and addresses keep the first names, so that older data still opens.
import { Chess } from 'chess.js'
import type { GameRecord } from './api'
import { readGame, type Step } from './content'
import { plainMoves, VariantError } from './pgn'
import { explain } from './puzzles'
import type { Evaluation, ReviewedMove } from './review'
import type { Puzzle } from './api'
import type { Ready } from './playbooks'
import { addMove, annotate, cleanNote, headerLine, newTree, readTree, treeOf, treeToPgn, type Tree } from './tree'

export interface ChapterHead { id: string; title: string }
export interface Chapter extends ChapterHead {
  notebook: string
  pgn: string
  /** Seen from Black's side. */
  flipped: boolean
  /** The screen in ChessLab it was added from, or empty. */
  link: string
}
/** What is needed for a new chapter. */
export type Draft = Pick<Chapter, 'title' | 'pgn' | 'flipped'> & { link?: string }
export interface NotebookHead { id: string; name: string; chapters: number; changedAt: string }
export interface Notebook { id: string; name: string; chapters: ChapterHead[]; /** Only for one that comes with ChessLab. */ ready?: Ready }
export type NotebookChange =
  | { do: 'create' | 'rename'; id: string; name: string } | { do: 'delete'; id: string }
  | { do: 'add'; notebook: string; id: string; draft: Draft }
  /** With `sameDate`, the notebook does not count as changed. */
  | { do: 'save'; id: string; title?: string; pgn?: string; flipped?: boolean; sameDate?: boolean }
  | { do: 'remove'; id: string } | { do: 'move'; id: string; by: 1 | -1 }

export const LONGEST_NAME = 80, LONGEST_PGN = 300_000, MOST_CHAPTERS = 500
/** Only screens that can be opened again. */
export const LINK = /^(\/(review|lesson)\/[\w:.-]{1,100})?$/
/** Names to start with. */
export const IDEAS = ['My games', 'My openings', 'Master games', 'Tactics', 'Strategy', 'Endgames']

/** The headers of a game, without those that say where it starts, since the moves know that. */
export function headersOf(pgn: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of pgn.split(/\r?\n/)) {
    const h = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/.exec(line)
    if (h) { if (!/^(FEN|SetUp)$/i.test(h[1])) out[h[1]] = h[2].replace(/\\(.)/g, '$1').slice(0, 300) } else if (line.trim()) break
  }
  return out
}
const OURS = ['StudyName', 'ChapterName', 'Orientation']
const known = (name: string | undefined) => (name && name !== '?' ? name.trim() : '')

/** Reads one game of a PGN as a chapter. Throws when a move of the game itself makes no sense. */
export function chapterFromPgn(pgn: string, fallback: string): Draft {
  const headers = headersOf(pgn)
  if (headers.Variant && !/^(standard|from position|chess)$/i.test(headers.Variant)) throw new VariantError(`${headers.Variant} games cannot be read.`)
  let tree: Tree
  try { tree = readTree(pgn) } catch { tree = readTree(plainMoves(pgn)) }
  if (!tree.nodes[0].children.length && !headers.ChapterName && !tree.nodes[0].note && tree.nodes[0].fen === new Chess().fen()) throw new Error('There are no moves in it.')
  const [white, black] = [known(headers.White), known(headers.Black)]
  const title = known(headers.ChapterName) || (white && black ? `${white} vs. ${black}` : '') || known(headers.Event) || fallback
  const flipped = headers.Orientation?.toLowerCase() === 'black'
  for (const h of OURS) delete headers[h]
  // Some programs write the result only after the moves.
  headers.Result ??= /(1-0|0-1|1\/2-1\/2)\s*$/.exec(pgn)?.[1] ?? '*'
  return { title: title.slice(0, LONGEST_NAME), pgn: treeToPgn(tree, headers), flipped }
}
/** A chapter as other programs can read it, with its name and the notebook's. */
export const chapterToPgn = (notebook: string, c: Pick<Chapter, 'title' | 'pgn' | 'flipped'>): string =>
  // Whether an exercise was played is about the person, not the chapter.
  withHeaders(c.pgn.replace(/^\[ExercisePlayed "[^"\n]*"\]\n/m, ''), { StudyName: notebook, ChapterName: c.title, Orientation: c.flipped ? 'black' : 'white' })
/** Adds headers to a PGN that ChessLab wrote. Reading all its moves again would make saving a long notebook slow. */
function withHeaders(pgn: string, more: Record<string, string>): string {
  const end = pgn.indexOf('\n\n')
  const kept = pgn.slice(0, end).split('\n').filter((l) => !Object.keys(more).some((k) => l.startsWith(`[${k} `)))
  return `${[...kept, ...Object.entries(more).map(([k, v]) => headerLine(k, v))].join('\n')}${pgn.slice(end)}`
}

const SIGN = { inaccuracy: 6, mistake: 2, missed: 2, blunder: 4 } as Record<string, number>
/** A reviewed game: its mistakes marked, each with the better line beside it. */
export function draftOfReview(game: Pick<GameRecord, 'id' | 'startFen' | 'moves'>, moves: ReviewedMove[], evals: Evaluation[], about: { title: string; flipped: boolean; headers: Record<string, string> }): Draft {
  let tree = treeOf(game.startFen, game.moves)
  for (const m of moves) {
    if (!SIGN[m.label]) continue
    // The game's own moves are numbered from 1.
    tree = annotate(tree, m.ply + 1, { nags: [SIGN[m.label]], ...(m.bestSan ? { note: `${m.bestSan} was better.` } : {}) })
    let at = m.ply
    for (const uci of (evals[m.ply].line ?? (m.bestUci ? [m.bestUci] : [])).slice(0, 6)) {
      try { const next = addMove(tree, at, uci); tree = next.tree; at = next.id } catch { break }
    }
  }
  return { title: about.title, pgn: treeToPgn(tree, about.headers), flipped: about.flipped, link: `/review/${game.id}` }
}

/** A puzzle with its solution, and why it works. */
export function draftOfPuzzle(p: Puzzle, title: string): Draft {
  const tree = annotate(treeOf(p.fen, p.moves), 2, { note: explain(p) })
  return { title, pgn: treeToPgn(tree, { Event: 'Puzzle' }), flipped: p.fen.split(' ')[1] === 'w' }
}

const plain = (md: string) => cleanNote(md.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#+|[-*>])\s+/gm, '').replace(/[*_`]/g, ''))
/** What one step of a lesson has on the board, or null when it has no board. */
export function draftOfStep(step: Step, title: string, lesson: string): Draft | null {
  const link = `/lesson/${lesson}`
  if (step.type === 'game') {
    const { moves } = readGame(step)
    let tree = treeOf(new Chess().fen(), moves.map((m) => m.uci))
    moves.forEach((m, i) => { if (m.note) tree = annotate(tree, i + 1, { note: cleanNote(m.note) }) })
    if (step.intro) tree = annotate(tree, 0, { note: plain(step.intro) })
    return { title: `${step.white} vs. ${step.black}`.slice(0, LONGEST_NAME), pgn: treeToPgn(tree, { Event: step.event, White: step.white, Black: step.black, Result: step.result }), flipped: step.view === 'black', link }
  }
  if (step.type === 'video' || !step.fen) return null
  const marks = [...('arrows' in step ? step.arrows : []), ...('highlight' in step ? step.highlight : [])].map((a) => `G${a}`)
  let tree = newTree(step.fen)
  const says = step.type === 'text' ? step.md : step.type === 'choice' ? `${step.prompt} ${step.options[step.answer]}. ${step.explain}` : step.prompt
  tree = annotate(tree, 0, { note: plain(says), marks })
  if (step.type === 'move') {
    let at = 0
    step.line.forEach((san, i) => {
      const next = addMove(tree, at, san)
      tree = next.tree; at = next.id
      const note = i === step.line.length - 1 ? step.explain : i % 2 ? '' : step.notes[i / 2]
      if (note) tree = annotate(tree, at, { note: plain(note) })
    })
  }
  const view = ('view' in step ? step.view : undefined) ?? (step.fen.split(' ')[1] === 'b' ? 'black' : 'white')
  return { title: title.slice(0, LONGEST_NAME), pgn: treeToPgn(tree, { Event: 'ChessLab lesson' }), flipped: view === 'black', link }
}
