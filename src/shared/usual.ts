// What is usual for players of different ratings. Made by scripts/usual-play.mjs from 2,335 Lichess games. Do not edit.
/** For each number, what players rated `first`, halfway and `last` on Lichess have, in percent. In between it changes about evenly. */
export const USUAL = {
  first: 900, last: 2300, games: 2335,
  at: {
    'opening': [85, 91, 94.6],
    'tactics': [53, 60.7, 71.6],
    'strategy': [83.5, 86.3, 89.9],
    'endgame': [88.1, 88.4, 92.6],
    'best': [34.6, 38.8, 45.2],
    'good': [51.6, 50.4, 47.8],
    'inaccuracy': [6.6, 6.4, 4.6],
    'mistake': [2.6, 2.2, 1.4],
    'blunder': [4.7, 2.2, 1.1],
    '1–10': [5.8, 1.7, 0.5],
    '11–20': [10.7, 6, 2.5],
    '21–30': [7.8, 6.5, 4],
    '31–40': [4.4, 5.2, 3.4],
    '41–50': [3.7, 3.9, 3.2],
    '51+': [2.6, 2.4, 3.1],
    'punished': [62.3, 66.9, 76.5],
    'won': [68.1, 83.4, 88.6],
    'saved': [30.9, 16.6, 12.3]
  }
} as const
