import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import type { TableMove, TableResult } from '../shared/tablebase.ts'
import { BareBoard } from './bare-board.ts'
import { MissingTable, Syzygy } from './syzygy.ts'

/** Files in a full set for up to 5 pieces: 145 endings, each with a result file and a distance file. */
export const FULL_SET = 290
const square = (s: number) => 'abcdefgh'[s & 7] + ((s >> 3) + 1)

/** Exact endgame results from the tablebase files in some folders. */
export class Tablebase {
  private readonly folders: string[]
  private readonly syzygy: Syzygy
  constructor(folders: string[]) {
    this.folders = folders
    this.syzygy = new Syzygy((file) => { const path = folders.map((f) => join(f, file)).find((p) => existsSync(p)); return path ? readFileSync(path) : null })
  }

  private ask<T>(fen: string, f: (b: BareBoard) => T): T | null {
    const [rows, , castling] = fen.split(' ')
    if (/[KQkq]/.test(castling) || rows.replace(/[^a-z]/gi, '').length > 5) return null
    try { return f(BareBoard.from(fen)) } catch (e) { if (e instanceof MissingTable) return null; throw e }
  }
  private result(b: BareBoard): number { return b.moves().length ? this.syzygy.wdl(b) : b.check(b.turn) ? -2 : 0 }

  /** 2 is a win for the side to move, 1 a win that the 50-move rule turns into a draw, 0 a draw, and so on down to -2. Null when no file covers the position. */
  wdl(fen: string): number | null { return this.ask(fen, (b) => this.result(b)) }
  dtz(fen: string): number | null { return this.ask(fen, (b) => this.syzygy.dtz(b)) }

  /** The exact result, and what each legal move leads to, best first. */
  look(fen: string): TableResult | null {
    return this.ask(fen, (b) => {
      const names = new Map(new Chess(fen).moves({ verbose: true }).map((m) => [m.lan, m.san]))
      const moves: TableMove[] = b.moves().map((m) => {
        const next = b.play(m), mate = next.isMate(), wdl = 0 - this.result(next)
        const uci = square(m.from) + square(m.to) + (m.pawn && (m.drop & 7) !== 1 ? ' pnbrqk'[m.drop & 7] : '')
        return { san: names.get(uci)!, uci, wdl, mate, zeroing: m.pawn || m.captures, dtz: mate || !wdl ? 0 : 0 - this.syzygy.dtz(next) }
      })
      // A winning capture or pawn move is progress in itself. When losing, the longest way is the best.
      const rank = (m: TableMove) => (m.mate ? 1e6 : m.wdl * 1e4 + (m.wdl > 0 && m.zeroing ? 500 : 0) - m.dtz)
      moves.sort((x, y) => rank(y) - rank(x))
      return { wdl: this.result(b), moves }
    })
  }

  /** The most pieces for which every ending is there. */
  covers(): number {
    const files = new Set(this.folders.flatMap((f) => (existsSync(f) ? readdirSync(f) : [])).filter((n) => /^K\w*vK\w*\.rtb[wz]$/.test(n)))
    return files.size >= FULL_SET ? 5 : [...files].filter((n) => n.length <= 10).length >= 70 ? 4 : 0
  }
}
