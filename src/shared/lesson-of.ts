// What a bad move can teach: the idea behind it, and how to handle the same kind of position next time.
// Both come from the rules, and an idea is only named when the position shows it.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { NAMES } from './bots'
import type { CoachView, Moment } from './coach'
import { capital, gainOf, ideasOf, list, nameFor, other, passed, threatOn, type Naming } from './facts'
import { phaseOf } from './insights'
import { motifsOf, pinnedBy } from './motifs'
import { isWeak, type Evaluation } from './review'
import { lineWins, winningMotifs } from './weakness'
import { WORTH_IN_ATTACK } from './worth'

export interface Lesson { /** The principle behind it, or empty. */ idea: string; next: string; /** Set when the idea says that something is won, which one more look can test. */ claim?: Claim }
/** The position after the first move of the line, what the other side's best answer may still win back there, and what to say when it wins back more. */
export interface Claim { fen: string; spare: number; idea: string }
/** The lesson with its claim settled by a look at `claim.fen`. Without a look it stays as it is. */
export function settle({ claim, ...rest }: Lesson, e: Evaluation | null): Lesson {
  if (!claim || !e?.line?.length) return rest
  // A mate on the way is worth more than any material.
  const mover = claim.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  return mateFor(e, mover) || lineWins(claim.fen, e.line) <= claim.spare ? rest : { ...rest, idea: claim.idea }
}
function claimOf(fen: string, first: string, owed: number, idea: (san: string) => string): Claim {
  const g = new Chess(fen), x = g.move(first)
  return { fen: g.fen(), spare: (x.captured ? WORTH_IN_ATTACK[x.captured] : 0) + (x.promotion ? WORTH_IN_ATTACK[x.promotion] - 1 : 0) - owed - 1, idea: idea(x.san) }
}

const mateFor = (e: { mate?: number }, c: Color) => e.mate !== undefined && Math.sign(e.mate) === (c === 'w' ? 1 : -1)

/** Whether a mate happens along the king's own back row because its own pieces shut it in. */
function backRow(g: Chess, mated: Color): boolean {
  const king = g.findPiece({ type: 'k', color: mated })[0], home = mated === 'w' ? '1' : '8', front = mated === 'w' ? '2' : '7'
  if (!king || king[1] !== home || !g.attackers(king, other(mated)).some((s) => s[1] === home && 'rq'.includes(g.get(s)!.type))) return false
  const files = [-1, 0, 1].map((d) => String.fromCharCode(king.charCodeAt(0) + d)).filter((f) => f >= 'a' && f <= 'h')
  return files.every((f) => g.get(`${f}${front}` as Square)?.color === mated)
}

type Named = 'fork' | 'skewer' | 'discovered' | 'trapped' | 'pin'
/** What a tactic is called, how to see it coming, and how to find it. */
const ADVICE: Record<Named, { what: string; about: string; against: string; use: string }> = {
  fork: { what: 'a fork', about: ' A fork is one piece attacking two at once.', against: 'Before you move, look for squares where one enemy piece could attack two of yours, above all when one of the two is your king.', use: 'Look for a square where one of your pieces attacks two of theirs. Moves that also give check are the easiest to find.' },
  skewer: { what: 'a skewer', about: ' In a skewer, the front piece has to step aside, and the one behind it can be taken.', against: 'When two of your pieces stand on one row, column or diagonal, ask whether an enemy bishop, rook or queen can attack the front one.', use: 'When two enemy pieces stand on one row, column or diagonal, look for a bishop, rook or queen that can attack the front one.' },
  discovered: { what: 'a discovered attack', about: ' One piece moves, and the piece behind it attacks.', against: 'Look for enemy pieces standing in front of their own bishop, rook or queen. When the front one moves, the one behind it attacks.', use: 'When one of your pieces stands in front of your own bishop, rook or queen, look at every move the front one has. Try checks first.' },
  trapped: { what: 'a way to trap a piece', about: '', against: 'Before you send a piece far forward, check that it has a safe square to go back to.', use: 'When an enemy piece has only a few squares left, look for a safe way to attack it.' },
  pin: { what: 'a pin to use', about: '', against: 'When a piece of yours stands between your king and an enemy bishop, rook or queen, do not count on it to protect anything.', use: 'Look for enemy pieces that cannot move because their own king is behind them. What they seem to protect is often free to take.' }
}
/** The pin a line uses, told from the board. Pins are named wrongly too often to go by the name alone. */
function pinIn(fens: string[], pinned: Color): { on: Square; by: Square; g: Chess } | null {
  for (const fen of fens) {
    const g = new Chess(fen)
    for (const p of g.board().flat()) if (p?.color === pinned && p.type !== 'k') { const by = pinnedBy(g, p.square); if (by) return { on: p.square, by, g } }
  }
  return null
}
/**
 * A tactic that starts at once and wins something, with the moves that show it. Pieces left hanging and defenders that are drawn
 * away are told from the board elsewhere, because their names are wrong too often.
 */
export function tactic(fen: string, e: Evaluation, last: { to: string; captured: boolean } | null): { motif: Named; what: string; line: string; held: (theirs: Naming, by: Naming) => string } | null {
  if (!e.line || e.line.length < 3) return null
  const start = e.line.slice(0, 3), won = winningMotifs(fen, e, last ?? undefined), early = motifsOf(fen, start, last ?? undefined)
  const motif = (['fork', 'skewer', 'discovered', 'trapped', 'pin'] as const).find((x) => won.includes(x) && early.includes(x))
  if (!motif) return null
  const g = new Chess(fen), fens: string[] = [], sans = start.map((u) => { const san = g.move(u).san; fens.push(g.fen()); return san })
  const pin = motif === 'pin' ? pinIn(fens.slice(0, 2), other(new Chess(fen).turn())) : null
  if (motif === 'pin' && !pin) return null
  return {
    motif, what: ADVICE[motif].what, line: `${sans[0]}, then ${sans[1]} and ${sans[2]}`,
    held: (theirs, by) => (pin ? ` ${capital(theirs.has)} ${NAMES[pin.g.get(pin.on)!.type]} on ${pin.on} cannot leave its line, because ${by.has} ${NAMES[pin.g.get(pin.by)!.type]} on ${pin.by} would then attack the king.` : ADVICE[motif].about)
  }
}

/** The lesson of a move that was not good, for the side that played it. Null for good moves. */
export function lessonOf(m: Moment, v: CoachView): Lesson | null {
  if (!isWeak(m.label)) return null
  const me = nameFor(m.color, v), foe = other(m.color), them = nameFor(foe, v)
  const before = new Chess(m.fenBefore), moved = before.move(m.san), after = new Chess(m.fenAfter)
  const reply = m.reply ? new Chess(m.fenAfter).move(m.reply) : null
  const best = m.bestSan ? new Chess(m.fenBefore).move(m.bestSan) : null
  const piece = NAMES[moved.promotion ?? moved.piece]

  if (m.now.draw) return { idea: 'A game is a draw when the same position comes up three times.', next: 'When you are ahead, notice when a position comes back a second time, and choose another plan.' }
  // Checkmates come first.
  if (reply?.san.endsWith('#')) {
    after.move(reply.san)
    return backRow(after, m.color)
      ? { idea: `This is a back rank checkmate: ${me.has} own pieces kept ${me.own} king from leaving the back row.`, next: 'Once the big pieces are out, give your king a way out by moving a pawn in front of it, or keep a rook on the back row.' }
      : { idea: '', next: `Before every move, look at each check ${v.color === m.color && !v.colors ? 'your opponent' : 'the other side'} could give afterward. There are usually only a few, and one of them may be checkmate.` }
  }
  if (mateFor(m.was, m.color) && !mateFor(m.now, m.color)) return { idea: `${capital(me.is)} had a forced checkmate here.`, next: 'When the enemy king has few squares left, look at every check first, also the ones that seem to give a piece away.' }
  if (mateFor(m.now, foe) && !mateFor(m.was, foe)) return { idea: `${capital(me.has)} king can no longer get away from the checks.`, next: 'When your king is open, look at the checks against it before anything else, and bring pieces back to defend.' }

  if (reply?.captured) {
    // What the move itself took counts too, or an even trade would look like a lost piece.
    const took = moved.captured ? WORTH_IN_ATTACK[moved.captured] : 0, gain = gainOf(m.fenAfter, reply) - took
    // Nor is anything lost when Stockfish's line wins it back.
    const back = (m.now.line?.length ?? 0) >= 3 && lineWins(m.fenAfter, m.now.line!) <= took
    if (gain > 0 && !back) {
      const lost = NAMES[reply.captured], on = reply.to
      if (reply.isEnPassant()) return { idea: 'A pawn that moves two squares can be taken in passing, as if it had moved only one.', next: 'Before you move a pawn two squares, look for an enemy pawn beside the square where it lands.' }
      if (on === moved.to) {
        const cheap = WORTH_IN_ATTACK[reply.piece] < WORTH_IN_ATTACK[reply.captured], guards = after.attackers(on, m.color).length
        return { idea: `${capital(them.has)} ${NAMES[reply.piece]} was already watching ${on}${cheap ? `, and it is worth less than ${me.has} ${piece}` : guards ? '' : `, and nothing of ${me.has === 'your' ? 'yours' : me.has === 'my' ? 'mine' : me.has} protected it there`}.`, next: 'Before you let go of a piece, look at the square it is going to and ask who can take there. Check enemy pawns first.' }
      }
      const start = new Chess(m.fenBefore), free = passed(m.fenBefore)
      // The piece that moved was the one keeping it safe.
      const guarded = start.get(on)?.color === m.color && start.attackers(on, m.color).includes(moved.from) && !after.attackers(on, m.color).includes(moved.to)
      const could = free?.moves({ verbose: true }).some((x) => x.captured && x.to === reply.to && gainOf(free.fen(), x) > 0)
      if (guarded && !could) return { idea: `${capital(me.has)} ${NAMES[moved.piece]} on ${moved.from} was protecting ${me.own} ${lost} on ${on}. When it left, the ${lost} was no longer safe.`, next: 'Before you move a piece, ask what it is doing where it stands. If it protects something, that has to be safe without it.' }
      // A line that opened up when the piece left it.
      const opened = !start.attackers(on, foe).includes(reply.from) && after.attackers(on, foe).includes(reply.from)
      if (opened && 'brq'.includes(reply.piece)) return { idea: `${capital(me.has)} ${NAMES[moved.piece]} was in the way of ${them.has} ${NAMES[reply.piece]}. Moving it opened the line to ${me.own} ${lost}.`, next: 'Before you move a piece, look along the lines behind it. A bishop, rook or queen may be waiting for it to leave.' }
      // The piece that moved now stands in the way of the one that protected it.
      const blocked = start.get(on)?.color === m.color ? start.attackers(on, m.color).find((s) => s !== moved.from && !after.attackers(on, m.color).includes(s)) : undefined
      if (blocked && !could) return { idea: `${capital(me.has)} ${piece} now stands between ${me.own} ${NAMES[start.get(blocked)!.type]} and ${me.own} ${lost} on ${on}, so the ${lost} lost its protection.`, next: 'Before you move, check that you are not stepping in the way of your own rook, bishop or queen.' }
      if (could) return { idea: `There was already a threat to ${me.has} ${lost} on ${on}, and this move did not answer it.`, next: `After each ${v.colors ? 'move of the other side' : 'of your opponent\'s moves'}, ask what it attacks now. Deal with that first, or make a bigger threat of your own.` }
    }
  }
  if (best?.captured && gainOf(m.fenBefore, best) >= 3) return missed(m, best, them.has, moved)
  const now = tactic(m.fenAfter, m.now, { to: moved.to, captured: !!moved.captured })
  if (now) return { idea: `Now ${them.is} ${them.is === 'I' || them.is === 'you' ? 'have' : 'has'} ${now.what}: ${now.line}.${now.held(me, them)}`, next: ADVICE[now.motif].against }
  const had = tactic(m.fenBefore, m.was, m.came && { to: m.came.to, captured: !!m.came.captured })
  if (had) return { idea: `${capital(me.is)} had ${had.what} here: ${had.line}.${had.held(them, me)}`, next: ADVICE[had.motif].use }
  if (best?.captured && gainOf(m.fenBefore, best) > 0) return missed(m, best, them.has, moved)
  const took = moved.captured ? WORTH_IN_ATTACK[moved.captured] : 0
  // A line can win something and still be no good, so the score has to agree. Winning back what was lost only has to even things out.
  const sign = m.color === 'w' ? 1 : -1, cp = (e: Evaluation) => (e.mate !== undefined ? Math.sign(e.mate) * 2000 : e.cp) * sign, swing = (cp(m.was) - cp(m.now)) / 100
  const worth = (x: ReturnType<typeof follow>, good: number) => (x && (x.back || good >= 80) ? x : null)
  const costs = worth(follow(m.fenAfter, m.now.line, took), -cp(m.now)), had2 = follow(m.fenBefore, m.was.line, 0), chance = worth(had2 && had2.points > took ? had2 : null, cp(m.was))
  // When the score says far more than the material, checks against the king are the reason.
  if (reply && chased(m.fenAfter, m.now.line) && cp(m.now) < -150 && swing >= Math.max(costs?.points ?? 0, chance?.points ?? 0) + (Math.max(costs?.points ?? 0, chance?.points ?? 0) > 2 ? 3 : 1.4)) return { idea: `After ${reply.san}, ${me.own === 'their' ? me.has : me.own} king comes under attack, with one check after another.`, next: 'Before every move, look at the checks against your king, and count how many squares it could go to.' }
  if (costs && !(chance && chance.points > costs.points)) return { idea: `The answer ${costs.line} wins ${costs.back}${costs.what} for ${them.to}${costs.later}.`, claim: claimOf(m.fenAfter, m.now.line![0], took, (san) => `The answer ${san} threatens to win ${costs.back}${costs.what}.`), next: `Before you let go of a piece, look at every ${reply?.san.includes('+') ? 'check' : reply?.captured ? 'capture' : 'check and capture'} ${v.color === m.color && !v.colors ? 'your opponent' : 'the other side'} has afterward, and follow it for two or three moves.` }
  if (chance) return { idea: chance.later ? `${chance.line} would have won ${chance.back}${chance.what}${chance.later}.` : `${chance.line.includes(',') ? 'The line ' : ''}${chance.line} would have won ${chance.back}${chance.what}.`, claim: claimOf(m.fenBefore, m.was.line![0], 0, (san) => `${san} would have threatened to win ${chance.back}${chance.what}.`), next: 'Look at checks first, then captures, then threats, and follow each for two or three moves before you choose.' }
  if (moved.piece === 'k' && reply?.san.includes('+')) return { idea: `The king went where it can be put in check right away.`, next: 'Before you move your king, look along every row, column and diagonal that leads to its new square.' }
  if (moved.piece === 'k' && best?.piece !== 'k' && !moved.isKingsideCastle() && !moved.isQueensideCastle() && phaseOf(m.fenBefore) !== 'endgame' && new RegExp(m.color === 'w' ? '[KQ]' : '[kq]').test(m.fenBefore.split(' ')[2])) return { idea: 'Once the king has moved, it can never castle in this game.', next: 'Leave your king where it is until you can castle, unless it is in check and nothing else helps.' }
  if (reply && !reply.captured && !'kp'.includes(moved.piece) && after.get(moved.to)) {
    const g = new Chess(m.fenAfter)
    g.move(reply.san)
    if (g.attackers(moved.to, foe).includes(reply.to) && (WORTH_IN_ATTACK[reply.piece] < WORTH_IN_ATTACK[moved.piece] || !g.attackers(moved.to, m.color).length)) return { idea: `${capital(me.has)} ${piece} can be attacked on ${moved.to} right away, so it has to move again or be protected.`, next: 'Before you move a piece, ask whether a pawn or a smaller piece can attack it on its new square.' }
  }
  if (best?.captured && moved.captured && moved.to === best.to) return missed(m, best, them.has, moved)
  if (best) return plans(m, v, best, me.has, moved)
  return null
}

/** Whether a line starts with one check after another. */
function chased(fen: string, line: string[] | undefined): boolean {
  if (!line || line.length < 3) return false
  const g = new Chess(fen), moves = line.slice(0, 3).map((u) => g.move(u))
  return moves[0].san.includes('+') && moves[2].san.includes('+')
}
/** Material of the side to move minus the other's. */
function ahead(fen: string): number {
  const [board, turn] = fen.split(' ')
  return [...board].reduce((sum, x) => sum + (WORTH_IN_ATTACK[x.toLowerCase() as PieceSymbol] ?? 0) * ((x < 'a') === (turn === 'w') ? 1 : -1), 0)
}
/** Whether both sides have taken the same after two moves of a line, and still after four. */
function even(fen: string, line: string[] | undefined): boolean {
  if (!line || line.length < 2) return false
  const g = new Chess(fen)
  let sum = 0
  return line.slice(0, 4).every((u, i) => {
    const x = g.move(u)
    sum += ((x.captured ? WORTH_IN_ATTACK[x.captured] : 0) + (x.promotion ? WORTH_IN_ATTACK[x.promotion] - 1 : 0)) * (i % 2 ? -1 : 1)
    return i % 2 === 0 || sum === 0
  })
}
/** Material that a line wins within its first moves, beyond what it has to make up for, and the moves that show it. */
export function follow(fen: string, line: string[] | undefined, owed: number): { line: string; /** Every move up to there, such as "Nf3, Bg5 and Bxd8". */ moves: string; what: string; points: number; /** Set when it only makes up for material that was lost before. */ back: string; later: string } | null {
  if (!line || line.length < 3 || lineWins(fen, line) <= owed) return null
  const g = new Chess(fen), me = g.turn(), sans: string[] = []
  let sum = -owed
  const played = line.slice(0, 10).map((uci) => g.move(uci)), won = played.map((x) => (sum += ((x.captured ? WORTH_IN_ATTACK[x.captured] : 0) + (x.promotion ? WORTH_IN_ATTACK[x.promotion] - 1 : 0)) * (x.color === me ? 1 : -1)))
  for (const [i, x] of played.slice(0, 9).entries()) {
    sans.push(x.san)
    sum = won[i]
    if (sum <= 0 || x.color !== me) continue
    // It has to last to the end of the line, or it is only the first half of a trade.
    const points = Math.min(sum, lineWins(fen, line) - owed)
    // The first capture is the whole story only when nothing more is won after it.
    // What the other side takes right back is not won yet.
    if (points < sum || (won[i + 1] ?? sum) < points || (sans.length < 2 && lineWins(fen, line) - owed > sum)) continue
    // A long line is hard to follow in a sentence, so only its first move is named.
    return { moves: list(sans), line: sans.length > 5 || sans.length === 1 ? sans[0] : `${sans[0]}, then ${sans.length === 3 ? `${sans[1]} and ${sans[2]}` : sans.slice(1, -1).join(', ') + ` and ${sans.at(-1)}`},`, what: points === 1 ? 'a pawn' : points === 2 ? 'the value of two pawns' : points === 3 ? 'the value of a knight or bishop' : points === 4 ? 'the value of a knight and a pawn' : points === 5 ? 'the value of a rook' : 'a lot of material', points, back: ahead(fen) - owed <= -points ? 'back ' : '', later: sans.length > 5 ? ' a few moves later' : '' }
  }
  return null
}

function missed(m: Moment, best: Move, theirs: string, moved: Move): Lesson {
  if (moved.captured && moved.to === best.to) return { idea: `Taking on ${best.to} was right, but the ${NAMES[best.piece]}${best.piece === moved.piece ? ` from ${best.from}` : ''} was the one to do it.`, next: 'When more than one of your pieces can take, compare what each of them leaves behind, and what can take back.' }
  const free = !new Chess(m.fenBefore).attackers(best.to, other(m.color)).length
  return { idea: `${capital(theirs)} ${NAMES[best.captured!]} ${best.isEnPassant() ? 'could be taken in passing' : `on ${best.to} was ${free ? 'not protected' : 'not protected well enough'}`}.`, next: 'Before you choose a move, look at every capture you have, also the ones that look odd at first.' }
}

/** Moves that lose no material at once, where the better move shows what was needed. */
function plans(m: Moment, v: CoachView, best: Move, my: string, moved: Move): Lesson | null {
  const ideas = ideasOf(m.fenBefore, best.san, v, m.came), phase = phaseOf(m.fenBefore), has = (r: RegExp) => ideas.some((i) => r.test(i))
  if (best.isKingsideCastle() || best.isQueensideCastle()) return { idea: `King safety came first here: ${my} king was still in the center.`, next: 'When you can castle and nothing is under attack, castle. It also brings a rook into the game.' }
  if (has(/^moves .* out of danger/) && best.from === moved.from) return { idea: `${capital(my)} ${NAMES[best.piece]} on ${best.from} was in danger, so it had to move, but there was a better square for it.`, next: 'When a piece has to move, look at every safe square it has before you pick one.' }
  if (has(/^moves .* out of danger/)) return { idea: 'One of the pieces was in danger, and that needed an answer.', next: 'Start every turn by checking which of your pieces could be taken.' }
  if (phase === 'opening' && has(/center/)) return { idea: 'In the opening, pawns in the center give your pieces room and take squares from the other side.', next: 'When a center pawn can safely move up, look at that before moves on the side of the board.' }
  if (phase === 'opening' && has(/into the game/) && 'nb'.includes(moved.piece) && moved.from[1] === (m.color === 'w' ? '1' : '8')) return { idea: 'Bringing out a piece was a good thought, but another one, or another square for it, was better.', next: 'Before you bring out a piece, compare the squares it could go to, and ask which piece needs to come out most.' }
  if (phase === 'opening' && has(/into the game/)) return { idea: `${moved.piece === 'q' ? 'The queen moved while other pieces were still at home.' : moved.piece === 'p' ? 'A pawn move does not bring a piece into the game.' : 'Pieces that are still at home cannot help.'}`, next: 'In the opening, bring out a new knight or bishop with each move, until all of them are in play.' }
  if (phase === 'endgame' && best.piece === 'k') return { idea: 'In the endgame the king is a strong piece, and it belongs near the action.', next: 'When most pieces are gone, ask on every move whether your king could take a step closer.' }
  if (phase === 'endgame' && best.piece === 'p') return { idea: 'In the endgame, a pawn that gets through becomes a queen, so every pawn move counts.', next: 'Look for the pawn that has no enemy pawns in its way, and push it when that is safe.' }
  if (best.captured && !even(m.fenBefore, m.was.line)) return { idea: '', next: 'Look at every capture before you choose, and follow what each side takes until it is over.' }
  if (best.captured) return { idea: `An exchange on ${best.to} was the better choice here.`, next: 'Look at every capture before you choose, also the even trades. Ask whose pieces stand better after it.' }
  if (moved.san && new Chess(m.fenAfter).isCheck() === false && m.reply?.includes('x')) return { idea: '', next: 'Before each move, look at every capture the other side has afterward, and ask who stands better when the trades are over.' }
  if (best.san.includes('+')) return { idea: 'A check would have forced an answer, which gains time.', next: 'Look at checks first, then captures, then threats. They leave the other side the fewest choices.' }
  if (has(/^attacks/)) return { idea: 'The better move makes a threat, so the other side has to react.', next: 'When two moves look equally good, prefer the one that attacks something.' }
  const threats = passed(m.fenBefore)
  if (threats && threatOn(threats)) return { idea: '', next: 'Start every turn by checking which of your pieces could be taken. Then compare the ways to answer that.' }
  return { idea: '', next: { opening: 'In the opening, look for a move that brings out a piece, helps the center or makes your king safe.', middlegame: 'When nothing is under attack, find your piece that does the least, and give it a better square.', endgame: 'In the endgame, compare your king and your pawns with theirs before you move, and improve the weaker of the two.' }[phase] }
}
