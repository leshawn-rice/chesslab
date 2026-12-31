// The gauntlet: opponents who play like people, each with openings of their own and one kind of mistake that keeps coming back.
// How far someone has come is always worked out from their saved games.
import { Chess } from 'chess.js'
import type { GameRecord } from './api'
import type { HumanBot } from './bots'
import { AHEAD, BEHIND, KINDS, type Failing, type HumanLevel, type OwnOpening } from './human'
import { phaseOf, points, studyGame, type Slip } from './insights'
import type { Placement } from './placement'
import { ratingHistory } from './rating'
import { winChance } from './review'

export interface Opponent extends HumanBot {
  /** What it does in most games. */
  habits: string[]
  /** Its typical mistake, in a few words, and what to do about it. */
  mistake: string
  beat: string
  /** A lesson about it, and puzzles when there are some. */
  lesson: string
  theme?: string
}
const o = (name: string, ...lines: string[]): OwnOpening => ({ name, lines })
const opponent = (id: string, name: string, rating: number, level: Partial<HumanLevel> & Pick<HumanLevel, 'ask' | 'failing' | 'much'>, rest: Omit<Opponent, 'id' | 'name' | 'badge' | 'rating' | 'kind' | 'level'>): Opponent =>
  ({ id, kind: 'human', name, badge: name[0], rating, level: { care: 0.05, sees: 0, depth: 3, nodes: 40000, ...level }, ...rest })

/** From the weakest to the strongest. The ratings were measured on 2026-12-31 in at least 300 games each
 * against bots outside the gauntlet, to within about 60 points. */
export const GAUNTLET: Opponent[] = [
  opponent('benny', 'Benny', 550, { ask: 700, care: 0.028, failing: 'hanging', much: 0.5 }, {
    blurb: 'Attacks early and does not look back.',
    habits: ['Puts a bishop on c4 and hopes for an attack on f7', 'Jumps to g5 with his knight when f7 is weak'],
    mistake: 'Leaves pieces unprotected', beat: 'After every move of his, look at each of his pieces and ask what protects it. Sooner or later one of them is free.', lesson: 'wm-safety', theme: 'hangingPiece',
    own: {
      w: [o('Italian Game', 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5', 'e4 e5 Nf3 d6 Bc4 Nf6 Nc3', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'), o('Bishop on c4 against the Sicilian', 'e4 c5 Bc4 Nc6 Nf3 e6 O-O', 'e4 c5 Bc4 e6 Nf3 d5 exd5'), o('French and Caro-Kann, Exchange', 'e4 e6 d4 d5 exd5 exd5 Nf3', 'e4 c6 d4 d5 exd5 cxd5'), o('Scandinavian', 'e4 d5 exd5 Qxd5 Nc3')],
      b: [o("King's Pawn Game", 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6', 'e4 e5 Bc4 Nf6'), o("Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6', 'd4 d5 Bf4 Nf6 e3 e6', 'd4 d5 Nf3 Nf6')]
    }
  }),
  opponent('cleo', 'Cleo', 800, { ask: 650, care: 0.023, failing: 'mate', much: 5 }, {
    blurb: 'Busy with her own plans, and forgets about her king.',
    habits: ['Leads with the queenside knight', 'Brings her queen out early when you open with your king pawn'],
    mistake: 'Overlooks threats of checkmate', beat: 'Point your pieces at her king, and look at every check. Watch her back rank most of all: when nothing guards it, a rook or queen there can end the game.', lesson: 'cm-back-rank', theme: 'backRankMate',
    own: {
      w: [o('Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4', 'e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Bc5', 'e4 e5 Nc3 Bc5 Nf3 d6 Bc4'), o('Closed Sicilian', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6', 'e4 c5 Nc3 d6 g3 Nc6 Bg2'), o('French, Classical', 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7', 'e4 e6 d4 d5 Nc3 Bb4 e5'), o('Caro-Kann, Two Knights', 'e4 c6 Nc3 d5 Nf3 dxe4 Nxe4'), o('Scandinavian', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4')],
      b: [o('Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6', 'e4 d5 exd5 Qxd5 Nf3 Nf6', 'e4 d5 exd5 Qxd5 d4 Nf6', 'e4 d5 e5 Bf5 d4 e6', 'e4 d5 Nc3 dxe4 Nxe4 Nf6'), o('Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6', 'd4 d5 c4 c6 Nc3 Nf6 Nf3 e6', 'd4 d5 Bf4 Nf6 e3 c6', 'd4 d5 Nf3 Nf6')]
    }
  }),
  opponent('walt', 'Walt', 1000, { ask: 850, care: 0.045, failing: 'fork', much: 12, depth: 4, nodes: 60000 }, {
    blurb: 'Builds the same solid wall in every game and stops looking once it stands.',
    habits: ['Plays the same setup whatever you do', 'Puts his pawns on c6 and d5 as Black'],
    mistake: 'Walks into forks', beat: 'Look for squares where one of your pieces attacks two of his. Knights are best at it, because they jump over his pawns.', lesson: 'wm-fork', theme: 'fork',
    own: {
      w: [o('London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Bd3 c5 c3 Nc6 Nbd2', 'd4 d5 Bf4 c5 e3 Nc6 c3 Nf6 Nd2 e6 Ngf3', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3', 'd4 Nf6 Bf4 e6 e3 c5 c3 d5 Nd2', 'd4 Nf6 Bf4 d5 e3 c5 c3', 'd4 f5 Bf4 Nf6 e3 e6 Nf3', 'd4 e6 Bf4 d5 e3', 'd4 d6 Bf4 Nf6 e3 g6 Nf3')],
      b: [o('Caro-Kann Defense', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6', 'e4 c6 Nf3 d5 exd5 cxd5', 'e4 c6 Nc3 d5 Nf3 Bg4', 'e4 c6 Bc4 d5'), o('Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5', 'd4 d5 c4 c6 Nc3 Nf6 e3 e6', 'd4 d5 Bf4 Nf6 e3 e6', 'd4 d5 Nf3 Nf6')]
    }
  }),
  opponent('zara', 'Zara', 1250, { ask: 950, care: 0.038, failing: 'king', much: 0.05, style: 'attack', taste: 0.8 }, {
    blurb: 'Throws everything at your king and has no time to bring her own to safety.',
    habits: ['Offers a pawn in the first moves', 'Rarely castles'],
    mistake: 'Leaves her king in the center', beat: 'Get your pieces out and castle. Then open the center with a pawn, because her king is still standing there.', lesson: 'op-king', theme: 'mateIn2',
    own: {
      w: [o("King's Gambit", 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5', 'e4 e5 f4 exf4 Nf3 d6 d4 g5 h4', 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4', 'e4 e5 f4 Bc5 Nf3 d6 Nc3 Nf6 Bc4', 'e4 e5 f4 d5 exd5 e4 d3', 'e4 e5 f4 Nc6 Nf3'), o('Sicilian, Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bc4', 'e4 c5 Nc3 d6 f4 Nc6 Nf3', 'e4 c5 Nc3 e6 f4 d5 Nf3'), o('French and Caro-Kann, Advance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3', 'e4 c6 d4 d5 e5 Bf5 h4')],
      b: [o('Sicilian Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 Nc6 Qd2 Bd7', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be2 Bg7 Be3 Nc6', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7', 'e4 c5 Bc4 e6 Nf3 Nc6', 'e4 c5 Nf3 d6 Bb5 Bd7'), o('Dutch Defense', 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3 d6', 'd4 f5 g3 Nf6 Bg2 g6', 'd4 f5 Nf3 Nf6 Bf4 g6', 'd4 f5 Bf4 Nf6')]
    }
  }),
  opponent('ivan', 'Ivan', 1350, { ask: 1400, care: 0.09, failing: 'lines', much: 8, depth: 4, nodes: 60000 }, {
    blurb: 'Likes slow, clever positions and does not look along the open lines.',
    habits: ['Opens with his c-pawn instead of a center pawn', 'Answers your king pawn with a small step to e6'],
    mistake: 'Overlooks attacks along lines', beat: 'Put your bishops, rooks and queen on open lines. When two of his pieces, or a piece and his king, stand on the same line, look for a pin, a skewer or a discovered attack.', lesson: 'tp-pin', theme: 'pin',
    own: {
      w: [o('English Opening', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O', 'c4 e5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6', 'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7', 'c4 Nf6 Nc3 e6 Nf3 d5 d4 Be7 Bg5', 'c4 Nf6 Nc3 g6 g3 Bg7 Bg2 O-O', 'c4 e6 Nc3 d5 d4 Nf6 Nf3', 'c4 c6 Nf3 d5 g3', 'c4 d5 cxd5 Qxd5 Nc3')],
      b: [o('French Defense', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6', 'e4 e6 Nf3 d5 exd5 exd5', 'e4 e6 Nf3 d5 e5 c5'), o("Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O', 'd4 d5 c4 e6 Nf3 Nf6 Bg5 Be7', 'd4 d5 Bf4 Nf6 e3 e6', 'd4 d5 Nf3 Nf6')]
    }
  }),
  opponent('mabel', 'Mabel', 1500, { ask: 1800, care: 0.22, failing: 'ahead', much: -0.1, sees: 0.1, depth: 5, nodes: 100000, style: 'trade', taste: 0.4 }, {
    blurb: 'Plays well until she is winning. Then she thinks the work is done.',
    habits: ['Opens the center early and trades pieces', 'Copies your first moves when you open with your king pawn'],
    mistake: 'Gets careless when she is ahead', beat: 'Do not give up when you are behind. Keep pieces on the board, set small problems, and check every move of hers for a gift.', lesson: 'ta-defense', theme: 'equality',
    own: {
      w: [o('Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4'), o('Open Sicilian', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3'), o('French and Caro-Kann, Exchange', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3'), o('Scandinavian', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4')],
      b: [o('Petrov Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7', 'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Nd7', 'e4 e5 Nf3 Nf6 Nc3 Nc6', 'e4 e5 Bc4 Nf6 d3 c6', 'e4 e5 Nc3 Nf6 Bc4 Nc6'), o("Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6', 'd4 d5 c4 dxc4 e3 Nf6 Bxc4 e6', 'd4 d5 c4 dxc4 e4 e5', 'd4 d5 Bf4 Nf6 e3 e6', 'd4 d5 Nf3 Nf6')]
    }
  }),
  opponent('kofi', 'Kofi', 1700, { ask: 1900, care: 0.25, failing: 'endgame', much: -0.07, sees: 0.1, depth: 5, nodes: 100000, style: 'active', taste: 0.4 }, {
    blurb: 'Knows his openings and is dangerous with many pieces on the board. He has never studied an endgame.',
    habits: ['Plays main lines, and plays them well', 'Puts his pieces where they have the most to do'],
    mistake: 'Plays endgames badly', beat: 'Trade pieces when the trade is fair, above all the queens. Then bring your king out before he does.', lesson: 'pe-king', theme: 'endgame',
    own: {
      w: [o('Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3', 'e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3 O-O O-O', 'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3'), o('Open Sicilian', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3'), o('French, Classical', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3'), o('Caro-Kann, Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O')],
      b: [o('Sicilian Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6', 'e4 c5 Nf3 d6 Bb5 Bd7 Bxd7 Qxd7', 'e4 c5 Nc3 Nc6'), o("King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6', 'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O', 'd4 Nf6 Nf3 g6')]
    }
  }),
  opponent('ingrid', 'Ingrid', 1950, { ask: 2200, care: 0.17, failing: 'behind', much: -0.45, sees: 0.06, depth: 6, nodes: 200000, style: 'squeeze', taste: 0.4 }, {
    blurb: 'Outplays you quietly when things go her way. When they do not, she loses her patience.',
    habits: ['Puts her bishop on the long diagonal and presses', 'Leaves your pieces few squares to go to'],
    mistake: 'Goes wrong under pressure', beat: 'Take the first small advantage and keep it. Do not hurry, and do not let her trade her way out. She makes it worse herself.', lesson: 'st-two-weaknesses', theme: 'quietMove',
    own: {
      w: [o('Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7', 'd4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O O-O', 'd4 Nf6 c4 e6 g3 Bb4 Bd2'), o("King's Indian and Grünfeld", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3'), o('Slav', 'd4 d5 c4 c6 Nf3 Nf6 e3 Bf5 Nc3 e6 Nh4'), o("Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O'), o('Dutch', 'd4 f5 g3 Nf6 Bg2 e6 Nf3')],
      b: [o('Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3 Qxc3 b6 Bg5 Bb7', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6'), o("Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4 Bd2 Be7', 'd4 Nf6 Nf3 e6 Bf4 b6', 'd4 Nf6 Bf4 e6 e3 c5'), o('Closed Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6', 'e4 e5 Nc3 Nf6', 'e4 e5 Bc4 Nf6')]
    }
  })
]

/** Like PORTRAITS in bots.ts. */
export const FACES: Record<string, { piece: string; hue: string }> = {
  benny: { piece: 'wP', hue: 'orange' }, cleo: { piece: 'wK', hue: 'pink' }, walt: { piece: 'wB', hue: 'green' }, zara: { piece: 'bQ', hue: 'red' },
  ivan: { piece: 'bN', hue: 'blue' }, mabel: { piece: 'wR', hue: 'orange' }, kofi: { piece: 'bK', hue: 'green' }, ingrid: { piece: 'wQ', hue: 'blue' }
}
export const inGauntlet = (botId: string): boolean => GAUNTLET.some((b) => b.id === botId)

type Played = Pick<GameRecord, 'botId' | 'result' | 'playerColor' | 'assisted' | 'drill' | 'botRating' | 'createdAt' | 'moves'>
/** Whether a game can get someone past its opponent. */
export const counts = (g: Played): boolean => inGauntlet(g.botId) && g.result !== '*' && !g.assisted && !g.drill
export interface Standing { id: string; /** Won with each color. */ w: boolean; b: boolean; past: boolean; /** Whether it can be played yet. */ open: boolean; games: number }
export interface Run { standings: Standing[]; /** The first opponent, chosen by the person's rating before their first game here. */ first: number; /** Who comes next, or null once everyone from the first on is beaten. */ next: number | null }

/** Where someone stands. `games` may be in any order. `began` is the opponent they started with, which is saved with the first game: later games
 * and placements change the rating, and must not move the start. */
export function runOf(games: Played[], placement?: Placement | null, began?: string): Run {
  const order = [...games].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), rating = ratingHistory(order, placement).at(-1)!, saved = GAUNTLET.findIndex((b) => b.id === began)
  const first = saved >= 0 ? saved : GAUNTLET.reduce((best, b, i) => (Math.abs(b.rating - rating) < Math.abs(GAUNTLET[best].rating - rating) ? i : best), 0)
  const standings = GAUNTLET.map((b): Standing => {
    const mine = order.filter((g) => g.botId === b.id && counts(g)), won = (c: 'w' | 'b') => mine.some((g) => g.playerColor === c && points(g as GameRecord, c) === 1)
    return { id: b.id, w: won('w'), b: won('b'), past: won('w') && won('b'), open: false, games: mine.length }
  })
  standings.forEach((s, i) => { s.open = i <= first || s.past || standings[i - 1].past })
  const next = standings.findIndex((s, i) => i >= first && !s.past)
  return { standings, first, next: next < 0 ? null : next }
}
/** The color to play next against an opponent: the one that is still missing. */
export const colorFor = (s: Standing): 'w' | 'b' => (s.w && !s.b ? 'b' : 'w')

export interface Moment { ply: number; number: string; san: string; what: string; /** Whether the person's answer kept what the mistake gave them, or null when the game ended with the mistake. */ punished: boolean | null }
export interface GauntletReport { id: string; name: string; mistake: string; /** The bot's own moves in the game. */ moves: number; /** Its typical mistakes. */ typical: Moment[]; /** How many other mistakes it made. */ others: number; text: string; good: boolean }

/** Whether a king still stands in the center while there are enough pieces to attack it. */
export const inCenter = (fen: string, color: 'w' | 'b'): boolean => phaseOf(fen) !== 'endgame' && /^[de][1278]$/.test(new Chess(fen).findPiece({ type: 'k', color })[0])
/** Whether the best answers to a mistake go for the king: one of the first three gives check. */
function chased(slip: Slip, answers: string[]): boolean {
  const g = new Chess(slip.fen)
  g.move(slip.uci)
  return answers.slice(0, 5).some((uci, i) => { const m = g.move(uci); return i % 2 === 0 && /[+#]$/.test(m.san) })
}
/** Whether a mistake is the kind that this bot keeps making. `slip` is seen from the bot's side, and `answers` is the best line after it. */
export function isTypical(failing: Failing, slip: Slip, color: 'w' | 'b', answers: string[] = []): boolean {
  const chance = color === 'w' ? winChance(slip.before) : 100 - winChance(slip.before)
  if (failing === 'ahead') return chance >= AHEAD
  if (failing === 'behind') return chance <= BEHIND
  if (failing === 'endgame') return slip.phase === 'endgame'
  // A piece that was simply left hanging has nothing to do with the king.
  if (failing === 'king') return inCenter(slip.fen, color) && !slip.details.includes('allowed:hanging') && chased(slip, answers)
  return KINDS[failing].some((k) => slip.details.includes(`allowed:${k}`)) || (failing === 'mate' && slip.area === 'threats')
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
/** What an analyzed game shows about its opponent's weak spot. */
export function gauntletReport(g: GameRecord): GauntletReport | null {
  const bot = GAUNTLET.find((b) => b.id === g.botId)
  if (!bot || g.result === '*' || g.evals?.length !== g.moves.length + 1) return null
  const color = g.playerColor === 'w' ? 'b' : 'w', { slips, lossByPhase } = studyGame(g, color), mine = studyGame(g, g.playerColor)
  const missed = new Set(mine.slips.map((s) => s.ply))
  const typical = slips.filter((s) => isTypical(bot.level.failing, s, color, g.evals![s.ply + 1].line)).map((s): Moment => ({
    ply: s.ply, number: `${s.fen.split(' ')[5]}${color === 'w' ? '.' : '...'}`, san: s.san, what: `${s.bestSan} was better.`, punished: s.ply + 1 < g.moves.length ? !missed.has(s.ply + 1) : null
  }))
  const hit = typical.filter((m) => m.punished).length, answered = typical.filter((m) => m.punished !== null).length, n = typical.length
  const text = !typical.length ? `${bot.name} did not make the usual mistake in this game.`
    : !answered ? 'It happened once, and the game ended with it.'
    : `It happened ${times(n)}, and you ${hit === answered ? `punished it${hit > 1 && hit === n ? ' every time' : ''}` : hit ? `punished it ${times(hit)}` : 'let it go'}.`
  return { id: bot.id, name: bot.name, mistake: bot.mistake, moves: Object.values(lossByPhase).reduce((a, p) => a + p.moves, 0), typical, others: slips.length - typical.length, text, good: hit > 0 && hit === answered }
}
