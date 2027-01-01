// How the coach says which opening a move leads to.
import { familyNow, openingsIn, type OpeningName } from './opening-names'
import { START_FEN } from './position'

/** Parts of names that say nothing when heard: "the Normal Variation". */
const EMPTY = /^(?:Normal\b|Main Line|Standard\b|Modern Variations|Early Deviations|Rare Defenses|Central$|Formation$)/
/** Endings that make a part of a name a noun of its own. To others, such as "Closed" or "Accelerated Dragon", "Variation" is added. */
const NOUN = /(?:Variation|Gambit|Gambit Reversed|Defen[sc]e|Attack|Line|System|System Reversed|Opening|Accepted|Declined|Deferred|Formation|Game|Counterattack|Countergambit|Trap|Piano|Pianissimo|Bind|Mate|Hybrid|Sacrifice|Folly|Invitation|Transfer|Connection|Dream|Hedgehog|Order|Swap|Break|Plan|Offer|Development|Refutation|Wall|Symmetry|Unpin)$|^The /
const SQUARE = /[a-h][1-8]/
/** "Sicilian Defense", then "Najdorf Variation" and so on. */
const partsOf = (o: OpeningName) => o.name.replace(': ', ', ').split(', ').map((p) => p.replace(/(?<= Attack) Variation$/, '')).map((p, i) => (!i || NOUN.test(p) || EMPTY.test(p) || SQUARE.test(p) || /^with /.test(p) ? p : `${p} Variation`))
const sayable = (part: string) => !EMPTY.test(part) && !SQUARE.test(part) && !/\.\.|[()]|\d$/.test(part)
/** "the Sicilian Defense", but "Petrov's Defense". */
const withThe = (s: string) => (/^The /.test(s) ? `the ${s.slice(4)}` : /^(?!King|Queen|Bishop|Knight|Lion|Monkey|Noah|Beginner)\p{L}+'s /u.test(s) ? s : `the ${s}`)

export interface Named { /** Such as "the Najdorf Variation of the Sicilian Defense". */ name: string; /** The opening as a whole, and not one of its variations. */ whole: boolean }
/** The most telling part of a name that was not reached before, with the opening it belongs to. */
function tell(o: OpeningName, before: Set<string>): Named | null {
  const parts = partsOf(o), opening = withThe(parts[0])
  // "the Najdorf Variation of the Sicilian Defense". The family "Formation" is only a drawer for a few odd ones.
  const within = (part: string) => (EMPTY.test(parts[0]) ? withThe(part) : `${withThe(part)} ${/(?:Variation|Line|System)$/.test(part) ? 'of' : 'in'} ${opening}`)
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i]
    if (before.has(part)) continue
    if (!i) return EMPTY.test(part) ? null : { name: opening, whole: true }
    if (/^with (?!\.)/.test(part)) { if (sayable(parts[i - 1])) return { name: `${i > 1 ? within(parts[i - 1]) : opening} ${part}`, whole: false } } else if (sayable(part)) return { name: within(part), whole: false }
  }
  return null
}

/** The opening or variation that the last of these moves reaches, by any order of moves. Null when it has no name of its own, or none that is new in this game. */
export function namedBy(startFen: string, moves: string[]): Named | null {
  if (startFen !== START_FEN) return null
  const all = openingsIn(moves), last = all.at(-1)
  return last?.ply === moves.length ? tell(last, new Set(all.slice(0, -1).flatMap(partsOf))) : null
}
/** The opening a game is in, for a question about it. */
export function openingOf(startFen: string, moves: string[]): string | null {
  const last = startFen === START_FEN ? openingsIn(moves).at(-1) : null
  return last ? tell(last, new Set())?.name ?? withThe(last.family) : null
}

const WHOLE = ['That move opens *.', "That's *.", 'That brings us to *.', 'This is *.', 'That starts *.', 'That one is called *.', 'That move takes us into *.']
const PART = ["That's *.", 'That brings us to *.', 'This is *.', 'That move takes us into *.', 'That one is called *.', 'That leads to *.', "With that, it's *."]
const STAY = ['That stays in *.', 'That move keeps to *.']
/**
 * The lines for a book move that can name its opening, or that the name is still the same. Empty when there is nothing to name.
 * `alone` means that the coach talks about one side's moves only, so a name the other side has just reached was not said yet.
 */
export function openingLines(startFen: string, moves: string[], plain: string[], alone: boolean): string[] {
  const named = namedBy(startFen, moves), put = (lines: string[], name: string) => lines.map((l) => l.replace('*', name))
  // Later in a game, a move that reaches another opening does not open anything, and White does not open Black's defense.
  const opens = named?.whole && moves.length <= 8 && !(moves.length % 2 && /(?:Defense|Accepted|Declined)$/.test(named.name))
  if (named) return put(opens ? WHOLE : PART, named.name)
  const family = startFen === START_FEN ? familyNow(moves) : null
  if (!family) return plain
  const theirs = alone && moves.length > 1 ? namedBy(startFen, moves.slice(0, -1)) : null
  if (theirs && openingsIn(moves).at(-1)!.family === family) return put(STAY, theirs.name)
  if (/^(?:King's|Queen's) Pawn|^Formation$/.test(family)) return plain
  const [one, two] = put(STAY, withThe(family))
  return [...plain.slice(0, 2), one, ...plain.slice(2, 4), two, ...plain.slice(4)]
}
