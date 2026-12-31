// The person's own exercises: notebook chapters whose starting position has a goal. All of it is in the PGN headers, which other programs skip.
import { headersOf } from './notebook'
import { phaseOf } from './position'
import type { PracticePosition } from './practice'
import { headerLine } from './tree'

export type ExerciseGoal = PracticePosition['goal']
export interface Exercise { goal: ExerciseGoal; side: 'white' | 'black'; /** What to do, in the person's words. */ task: string; hints: string[]; /** A line of the chapter was practiced to its end. */ played?: true }
/** An exercise as the practice screen lists it. */
export interface OwnPosition extends PracticePosition { notebook: string; notebookId: string; chapter: string; /** It is practiced by playing the chapter's own moves. */ follows: boolean; played: boolean }

/** Header names have letters only: chess.js cannot read a file with a digit in one. */
const HINTS = ['ExerciseHintA', 'ExerciseHintB', 'ExerciseHintC', 'ExerciseHintD']
export const MOST_HINTS = HINTS.length, LONGEST_TEXT = 200
const HEADER = /^Exercise(Goal|Side|Task|Hint[A-D]|Played)$/
/** As a header can hold it. */
const clean = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_TEXT)

/** The exercise in a chapter's headers, or null. Values that make no sense are read as none. */
export function readExercise(headers: Record<string, string>): Exercise | null {
  const goal = headers.ExerciseGoal
  if (goal !== 'win' && goal !== 'draw' && goal !== 'play') return null
  const hints = HINTS.map((h) => clean(headers[h] ?? '')).filter(Boolean)
  return { goal, side: headers.ExerciseSide === 'black' ? 'black' : 'white', task: clean(headers.ExerciseTask ?? ''), hints, ...(headers.ExercisePlayed ? { played: true } : {}) }
}
/** The headers with this exercise in place of an earlier one, or with none. */
export function withExercise(headers: Record<string, string>, e: Exercise | null): Record<string, string> {
  const out = Object.fromEntries(Object.entries(headers).filter(([k]) => !HEADER.test(k)))
  if (!e) return out
  Object.assign(out, { ExerciseGoal: e.goal, ExerciseSide: e.side })
  if (clean(e.task)) out.ExerciseTask = clean(e.task)
  if (e.played) out.ExercisePlayed = 'yes'
  e.hints.map(clean).filter(Boolean).slice(0, MOST_HINTS).forEach((h, i) => { out[HINTS[i]] = h })
  return out
}
/** A chapter's PGN with its exercise noted as played. Nothing else in it changes. */
export const asPlayed = (pgn: string) => pgn.replace('\n\n', () => `\n${headerLine('ExercisePlayed', 'yes')}\n\n`)
/** Marks every chapter that is an exercise, for finding them in the database. */
export const MARKER = headerLine('ExerciseGoal', '').slice(0, -2)

/** Whether anything but comments follows the headers. */
export const hasMoves = (pgn: string) => /\d\.+\s*[a-hKQRBNO]/.test(pgn.slice(pgn.indexOf('\n\n')).replace(/\{[^}]*\}?/g, ' '))
const SAYS = { win: 'Win this position.', draw: 'Hold the draw.', play: 'Play this position out.' }
export const OWN = 'mine:'
/** A chapter as a position to play out, or null when it is not an exercise. */
export function ownPosition(c: { id: string; title: string; pgn: string; notebook: string; notebookId: string }): OwnPosition | null {
  const e = readExercise(headersOf(c.pgn))
  if (!e) return null
  const fen = /^\[FEN "([^"]+)"\]\r?$/m.exec(c.pgn.slice(0, c.pgn.indexOf('\n\n')))?.[1]
  const follows = e.goal === 'play' && hasMoves(c.pgn)
  return {
    id: OWN + c.id, chapter: c.id, notebook: c.notebook, notebookId: c.notebookId, title: c.title, level: 0,
    kind: fen && phaseOf(fen) === 'endgame' ? 'endgame' : 'middlegame', side: e.side, goal: e.goal, brief: e.task || (follows ? 'Play the moves of this chapter.' : SAYS[e.goal]), plan: e.hints, follows, played: !!e.played,
    ...(fen ? { fen } : { moves: '' })
  }
}

/** Why a goal may not fit its position, or null. `wdl` is exact, from the endgame tables, and `cp` is Stockfish's view. Both are for the person's side. */
export function doubt(goal: ExerciseGoal, by: { wdl: number } | { cp: number }): string | null {
  if (goal === 'play') return null
  const exact = 'wdl' in by
  const stands = exact ? (by.wdl === 2 ? 1 : by.wdl === -2 ? -1 : 0) : by.cp >= 150 ? 1 : by.cp <= -300 ? -1 : 0
  if (goal === 'win' && stands < 1) return exact
    ? `With best play this is ${stands ? 'lost' : 'a draw'}, so you can only win if your opponent goes wrong.`
    : 'Stockfish sees no winning advantage for you here, so you may only win if your opponent goes wrong.'
  if (goal === 'draw' && stands === -1) return exact ? 'With best play this is lost, so you can only hold it if your opponent goes wrong.' : 'Stockfish thinks this is lost, so holding it may not be possible.'
  if (goal === 'draw' && stands === 1) return 'You are better here, so you could aim to win.'
  return null
}
