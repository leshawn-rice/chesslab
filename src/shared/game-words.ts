// Words for how a game ended and where it was played. They are in a file of their own because the website uses them too.
export const ENDINGS = ['Checkmate', 'Time', 'Resignation', 'Abandoned', 'Stalemate', 'Agreement', 'Repetition', '50-move rule', 'Insufficient material', 'Unfinished'] as const
export type Ending = (typeof ENDINGS)[number]
export type Site = 'chesscom' | 'lichess'
/** Paces, in the order they are listed. Chess.com's daily games are Lichess's correspondence games. */
export const PACES = ['Bullet', 'Blitz', 'Rapid', 'Classical', 'Daily'] as const
export type Pace = (typeof PACES)[number]
