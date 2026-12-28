import { useEffect, useState } from 'react'
import type { Analysis } from '@shared/review'
import { START_FEN } from '@shared/position'
import { newTree, treeOf, type Tree } from '@shared/tree'
import { api } from './api'

export interface Board {
  tree: Tree
  /** The position on show. */
  at: number
  /** A position whose line the arrow keys follow. */
  tip: number
  flipped: boolean
  title: string
  /** Where the game came from. */
  back?: { to: string; label: string }
  headers?: Record<string, string>
}
/** What is on the analysis board, kept while the app is open so that leaving the page loses nothing. */
let kept: Board | null = null
export const freshBoard = (startFen = START_FEN): Board => ({ tree: newTree(startFen), at: 0, tip: 0, flipped: startFen.split(' ')[1] === 'b' && startFen !== START_FEN, title: startFen === START_FEN ? 'New analysis' : 'Custom position' })
export const keptBoard = () => kept
export const keepBoard = (b: Board) => { kept = b }

/** Puts a game on the analysis board. Go to /analysis afterwards. */
export function openGame(g: { startFen: string; moves: string[]; ply?: number } & Pick<Board, 'title' | 'back' | 'headers'> & { flipped?: boolean; /** With variations, in place of the moves. */ tree?: Tree }): void {
  const at = g.ply ?? 0
  kept = { tree: g.tree ?? treeOf(g.startFen, g.moves), at, tip: at, flipped: !!g.flipped, title: g.title, back: g.back, headers: g.headers }
}

let asked = 0
/** The engine's live view of a position. Null for a position it should leave alone. */
export function useEngine(fen: string | null): { analysis: Analysis | null; done: boolean; error: string } {
  const [state, setState] = useState<{ fen: string | null; analysis: Analysis | null; done: boolean; error: string }>({ fen: null, analysis: null, done: false, error: '' })
  useEffect(() => {
    if (!fen) return
    const id = ++asked
    const mine = (s: Partial<typeof state>) => { if (id === asked) setState((old) => ({ ...(old.fen === fen ? old : { analysis: null, done: false, error: '' }), fen, ...s })) }
    const off = window.chesslab.onAnalysis((from, analysis) => { if (from === id) mine({ analysis }) })
    // Someone stepping quickly through a game does not need every position looked at.
    const timer = setTimeout(() => { api('engine:explore', { id, fen }).then(() => mine({ done: true })).catch((e) => mine({ error: (e as Error).message, done: true })) }, 120)
    return () => {
      clearTimeout(timer)
      off()
      asked++
      void api('engine:explore', null)
    }
  }, [fen])
  return state.fen === fen ? state : { analysis: null, done: false, error: '' }
}
