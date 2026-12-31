// Uses the finished package of scripts/build-shared.mjs as the website does: installed, with types, and in Node.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..'), at = join(root, 'dist/try'), inside = join(at, 'node_modules/@chesslab/shared')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
rmSync(at, { recursive: true, force: true })
mkdirSync(inside, { recursive: true })
// Unpacked rather than installed, so that it needs no internet. chess.js and React are found in the folders above.
execFileSync('tar', ['-xzf', `../../release/chesslab-shared-${version}.tgz`, '--strip-components=1', '-C', 'node_modules/@chesslab/shared'], { cwd: at })

writeFileSync(join(at, 'use.ts'), `
import { BOARD_COLORS, useArrows, useBoardKeys, useNoPieceStops, useRedSquares, type BoardColor } from '@chesslab/shared/board'
import { HOUSE_BOTS, PORTRAITS, SHARED_BOTS, type HouseBot } from '@chesslab/shared/bots'
import { CLOCKS, GAME_FORMAT, type SharedGame } from '@chesslab/shared/game-format'
import { openingAt, type OpeningName } from '@chesslab/shared/openings'
import { PIECE_ART, PIECE_SETS, type PieceSet } from '@chesslab/shared/pieces'
import { houseMove } from '@chesslab/shared/play'
import { moveSound, synthesize, type SoundName } from '@chesslab/shared/sounds'
const bot: HouseBot = HOUSE_BOTS[0], move: string = houseMove(bot, ['e2e4'], () => 0.5), color: BoardColor = 'green', set: PieceSet = 'wood', sound: SoundName = moveSound('Nf3')
const ending: SharedGame['ending'] = 'Checkmate', rating: number = bot.rating
// @ts-expect-error A rating is a number. This fails when the types of the package cannot be found.
const wrong: string = bot.rating
export const all = [move, BOARD_COLORS[color].light, PIECE_ART[set].wK, PIECE_SETS[set], synthesize(sound), GAME_FORMAT, CLOCKS[0].minutes, PORTRAITS[bot.id].piece, SHARED_BOTS, ending, rating, wrong, useArrows, useBoardKeys, useNoPieceStops, useRedSquares]
export const named: OpeningName | null = openingAt(['e2e4', 'c7c5'])
`)
writeFileSync(join(at, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM', 'DOM.Iterable'], jsx: 'react-jsx', strict: true, noEmit: true, types: [] }, files: ['use.ts'] }))
execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', at], { stdio: 'inherit' })

writeFileSync(join(at, 'use.mjs'), `
export * as board from '@chesslab/shared/board'
export * as bots from '@chesslab/shared/bots'
export * as openings from '@chesslab/shared/openings'
export * as pieces from '@chesslab/shared/pieces'
export * as play from '@chesslab/shared/play'
export * as sounds from '@chesslab/shared/sounds'
export * as format from '@chesslab/shared/game-format'
export const files = ['tokens.css', 'icon.png', 'fonts/OFL-Figtree.txt', 'fonts/figtree-latin-wght-normal.woff2'].map((f) => import.meta.resolve('@chesslab/shared/' + f))
export { Chess } from 'chess.js'
export { createElement } from 'react'
export { renderToString } from 'react-dom/server'
`)
const { board, bots, openings, pieces, play, sounds, format, files, Chess, createElement, renderToString } = await import(pathToFileURL(join(at, 'use.mjs')).href)
for (const f of files) assert(readFileSync(new URL(f)).length > 100, f)
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'LICENSES/CC0-1.0.txt', 'README.md']) assert(readFileSync(join(inside, f), 'utf8').length > 100, f)
for (const bot of bots.HOUSE_BOTS) {
  assert(bots.PORTRAITS[bot.id].piece in pieces.PIECE_ART.rounded, bot.id)
  // Two moves of each side. The second pair is far from any opening.
  for (const moves of [['e2e4'], ['a2a4', 'h7h5', 'a1a3', 'h8h6']]) {
    const game = new Chess()
    for (const m of moves) game.move(m)
    assert(game.moves({ verbose: true }).some((m) => m.lan === play.houseMove(bot, moves, () => 0.5)), `${bot.name} after ${moves}`)
  }
}
for (const id of [...bots.HOUSE_BOTS.map((b) => b.id), 'maia', 'stockfish', 'stockfish-full']) assert(bots.SHARED_BOTS.includes(id), id)
assert.equal(openings.openingAt(['e2e4', 'c7c5']).family, 'Sicilian Defense')
assert(sounds.synthesize('capture').some((x) => Math.abs(x) > 0.05))
assert.equal(typeof format.GAME_FORMAT, 'number')
assert(format.CLOCKS.length > 0)
const Keys = () => {
  const { wrap, extras } = board.useBoardKeys({ fen: new Chess().fen(), orientation: 'white', active: true, selected: null, targets: [], click() {}, clear() {}, play() {} })
  const { red, style, handlers } = board.useRedSquares(new Chess().fen())
  assert.deepEqual([red, typeof style.backgroundColor, typeof handlers.onSquareRightClick, typeof handlers.onSquareMouseDown], [[], 'string', 'function', 'function'])
  return createElement('div', wrap, extras)
}
assert.match(renderToString(createElement(Keys)), /White to move/)
rmSync(at, { recursive: true, force: true })
console.log('The package works: types, bots, board, pieces, sounds and files.')
