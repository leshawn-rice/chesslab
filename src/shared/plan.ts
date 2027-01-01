import { Chess } from 'chess.js'
import { z } from 'zod'
import { positionKey, type Style } from './engine'
import { openingName, OPENINGS } from './openings'
import { readLine, type PracticeContent } from './practice'

/** What the player asked the coach for. The app carries it out; a language model only fills it in. */
export interface CoachPlan {
  opening?: string
  style?: Style
}
/** The choices on the Coach page. Null means the coach decides. */
export interface PlanDraft { opening: string | null; position: string | null; color: 'w' | 'b' | 'random' | null; style: Style | null; level: number | null }

export const STYLES: Array<{ id: Style; name: string; says: string }> = [
  { id: 'attack', name: 'Attack my king', says: 'going for your king' },
  { id: 'trade', name: 'Trade pieces', says: 'trading pieces whenever it is fair' },
  { id: 'defend', name: 'Defend solidly', says: 'keeping everything protected' },
  { id: 'grab', name: 'Grab material', says: 'grabbing whatever I can' },
  { id: 'pawns', name: 'Push pawns', says: 'pushing my pawns' }
]
/** Our own bots are the only ones that can be given a style. This is between Otto and Vera, near the best of them. */
export const STYLE_LIMIT = 1950

/** Openings people ask for that the bots do not play by themselves. */
export const EXTRA_OPENINGS: Array<{ name: string; line: string }> = [
  { name: "King's Gambit", line: 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6' },
  { name: "King's Gambit, Declined", line: 'e4 e5 f4 Bc5 Nf3 d6 c3 Nf6' },
  { name: 'Italian Game, Evans Gambit', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4' },
  { name: 'Italian Game, Fried Liver Attack', line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3 Ke6' },
  { name: 'Danish Gambit', line: 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5' },
  { name: 'Philidor Defense', line: 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7' },
  { name: 'Alekhine Defense', line: 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4' },
  { name: 'Sicilian Defense, Najdorf', line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5' },
  { name: 'Sicilian Defense, Dragon', line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O' },
  { name: 'Sicilian Defense, Smith-Morra Gambit', line: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6' },
  { name: 'French Defense, Winawer', line: 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3 bxc3 Ne7' },
  { name: 'Budapest Gambit', line: 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4' },
  { name: 'Benko Gambit', line: 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6' },
  { name: 'Trompowsky Attack', line: 'd4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6' },
  { name: 'Bird Opening', line: 'f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7 O-O O-O' }
]

interface Line { name: string; moves: Array<{ uci: string; san: string; before: string; note?: string }> }
export interface OpeningChoice { name: string; side: 'w' | 'b'; lines: Line[]; /** The moves every line shares. */ start: string[] }

/** The wider names a line goes by: "Queen's Gambit Declined" is also a Queen's Gambit. */
const families = (name: string) => {
  const base = name.split(',')[0].replace(/^Caro-Kann$/, 'Caro-Kann Defense')
  return base.startsWith("Queen's Gambit ") ? [base, "Queen's Gambit"] : [base]
}
const BLACK = /Defense|Caro-Kann|Benoni|Declined|Accepted|Budapest|Benko/
const NOT_BLACK = /Alapin|Smith-Morra/

/** Every opening the coach can steer into, with all the lines known for it. */
export function openingChoices(practice: PracticeContent): OpeningChoice[] {
  const lines: Line[] = [...OPENINGS, ...EXTRA_OPENINGS].map((o) => ({ name: o.name, moves: readLine(o.line) }))
  // Opening courses add more lines, with a note on many moves. A line may go by another name there.
  for (const c of practice.openings) for (const l of c.lines) {
    const moves = readLine(l.pgn)
    let name: string | null = null
    for (let n = moves.length; n >= 2 && !name; n--) name = openingName(moves.slice(0, n).map((m) => m.uci))
    lines.push({ name: name ?? c.name, moves })
  }
  const names = [...new Set(lines.flatMap((l) => [...families(l.name), l.name]))].sort((a, b) => a.localeCompare(b))
  return names.map((name) => {
    const mine = lines.filter((l) => l.name === name || families(l.name).includes(name))
    const start: string[] = []
    while (start.length < 10 && mine.every((l) => l.moves[start.length]?.san === mine[0].moves[start.length]?.san) && mine[0].moves[start.length]) start.push(mine[0].moves[start.length].san)
    return { name, side: BLACK.test(name) && !NOT_BLACK.test(name) ? 'b' : 'w', lines: mine, start }
  })
}

/** Where a game stands against the lines of an opening. Compares positions, so another order of moves still counts. */
export function bookAt(choice: OpeningChoice, fen: string): Line['moves'] {
  const key = positionKey(fen)
  return choice.lines.flatMap((l) => l.moves.filter((m) => positionKey(m.before) === key))
}
export function planMove(choice: OpeningChoice, fen: string, random: () => number = Math.random): string | null {
  const next = bookAt(choice, fen)
  if (next.length) return next[Math.floor(random() * next.length)].uci
  // Off the lines, a move that leads back into one is still what was asked for.
  return new Chess(fen).moves({ verbose: true }).find((m) => bookAt(choice, m.after).length)?.lan ?? null
}
/** What the opening says about the last move: a note on it, or that it left every line. */
export function bookView(choice: OpeningChoice, fenBefore: string, uci: string): { note?: string; left?: string[] } {
  const known = bookAt(choice, fenBefore)
  if (!known.length) return {}
  const same = known.filter((m) => m.uci === uci)
  const g = new Chess(fenBefore)
  g.move(uci)
  if (!same.length && bookAt(choice, g.fen()).length) return {}
  return same.length ? { note: same.find((m) => m.note)?.note } : { left: [...new Set(known.map((m) => m.san))].slice(0, 2) }
}

/** A request that leaves the exact choice to the coach. */
export type Broad = 'opening' | 'middlegame' | 'endgame' | 'tactics' | 'weakness' | 'any'
export interface PlanAnswer { draft: PlanDraft; exact: boolean; broad: Broad | null; /** Compared with the player's own level. */ harder: -1 | 0 | 1; /** Something they named that is not on offer. */ missing?: string }

/** Openings the coach suggests by itself, with the rating each suits from. Sharp ones are for people who ask for tactics. */
export const SUGGESTED: Array<{ name: string; level: number; sharp?: boolean }> = [
  { name: 'Italian Game', level: 400 }, { name: 'London System', level: 500 }, { name: 'Four Knights Game', level: 600 }, { name: 'Scotch Game', level: 700, sharp: true },
  { name: 'Danish Gambit', level: 700, sharp: true }, { name: 'Scandinavian Defense', level: 800 }, { name: 'Italian Game, Evans Gambit', level: 900, sharp: true }, { name: 'Caro-Kann Defense', level: 900 },
  { name: 'Vienna Game', level: 900 }, { name: "Queen's Gambit", level: 1000 }, { name: 'French Defense', level: 1000 }, { name: "King's Gambit", level: 1100, sharp: true },
  { name: 'Ruy Lopez', level: 1200 }, { name: 'Sicilian Defense, Smith-Morra Gambit', level: 1200, sharp: true }, { name: 'Slav Defense', level: 1300 }, { name: 'English Opening', level: 1400 },
  { name: "King's Indian Defense", level: 1500 }, { name: 'Sicilian Defense, Dragon', level: 1600, sharp: true }, { name: 'Nimzo-Indian Defense', level: 1700 }, { name: 'Sicilian Defense, Najdorf', level: 1800, sharp: true }
]
export interface Idea { opening: string | null; position: string | null; title: string }
/** Things to practice of one kind, best first: near the player's level, and not practiced lately. `recent` holds opening names and position ids, newest first. */
export function ideasFor(kind: Exclude<Broad, 'weakness'>, practice: PracticeContent, choices: OpeningChoice[], rating: number, recent: string[], color: PlanDraft['color'] = null): Idea[] {
  const side = color === 'random' ? null : color
  const openings = kind === 'middlegame' || kind === 'endgame' ? [] : SUGGESTED.filter((o) => kind !== 'tactics' || o.sharp)
    .map((o) => ({ opening: o.name, position: null, title: o.name, level: o.level, side: choices.find((c) => c.name === o.name)?.side ?? 'w' }))
  const positions = kind === 'opening' || kind === 'tactics' ? [] : practice.positions.filter((p) => kind === 'any' || p.kind === kind)
    .map((p) => ({ opening: null, position: p.id, title: p.title, level: p.level, side: p.side === 'white' ? 'w' : 'b' }))
  const score = (x: { opening: string | null; position: string | null; level: number }) => {
    const at = recent.indexOf(x.opening ?? x.position!)
    // Too hard counts for more than too easy, and something played lately waits its turn.
    return (x.level > rating ? (x.level - rating) * 2 : rating - x.level) + (at < 0 ? 0 : 5000 / (at + 1))
  }
  const all = [...openings, ...positions]
  const fits = all.filter((x) => !side || x.side === side)
  return (fits.length ? fits : all).sort((a, b) => score(a) - score(b)).map(({ opening, position, title }) => ({ opening, position, title }))
}

const numbered = (sans: string[]) => sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')

export const sideFor = (d: PlanDraft, choices: Pick<OpeningChoice, 'name' | 'side'>[], practice: PracticeContent): 'w' | 'b' | 'random' => {
  const pos = practice.positions.find((p) => p.id === d.position)
  if (pos) return pos.side === 'white' ? 'w' : 'b'
  return d.color ?? choices.find((c) => c.name === d.opening)?.side ?? 'w'
}
/** Tosses the coin for a random side. A practice position keeps the side it was made for. */
export const settleSide = (d: PlanDraft, random: () => number = Math.random): PlanDraft => (d.color === 'random' && !d.position ? { ...d, color: random() < 0.5 ? 'w' : 'b' } : d)
export const levelFor = (d: PlanDraft, usual: number) => Math.min(d.style ? STYLE_LIMIT : 2200, Math.max(400, d.level ?? usual))

/** What the person chose last for games with the coach. Null stands for what ChessLab would choose. */
export type Habits = Pick<PlanDraft, 'color' | 'style' | 'level'>
const Kept = z.object({
  color: z.enum(['w', 'b', 'random']).nullable().catch(null), style: z.enum(['attack', 'trade', 'defend', 'grab', 'pawns']).nullable().catch(null), level: z.number().int().min(400).max(2200).nullable().catch(null)
})
export function readHabits(saved: string | undefined): Habits {
  try { return Kept.parse(JSON.parse(saved ?? '{}')) } catch { return { color: null, style: null, level: null } }
}
/** Fills in what a plan leaves open with the usual choices. An opening goes with the side it belongs to, unless the person likes a random one, and a position has only one side. */
export const withHabits = (d: PlanDraft, h: Habits): PlanDraft => ({
  ...d, color: d.color ?? (d.position || (d.opening && h.color !== 'random') ? null : h.color), level: d.level ?? h.level,
  // Someone who asks for a stronger coach than a style allows gets the stronger coach.
  style: d.style ?? ((d.level ?? 0) > STYLE_LIMIT ? null : h.style)
})

/** The coach's one line before the game, made from the plan itself, so it always matches what will happen. */
export function describePlan(d: PlanDraft, choices: OpeningChoice[], practice: PracticeContent, usual: number): string {
  const pos = practice.positions.find((p) => p.id === d.position)
  const opening = pos ? undefined : choices.find((c) => c.name === d.opening)
  const style = STYLES.find((s) => s.id === d.style)
  const side = { w: 'you have White', b: 'you have Black', random: 'your side will be random' }[sideFor(d, choices, practice)]
  const what = pos ? `We'll start from "${pos.title}", and ${side}.${d.color === 'random' ? ' It only works from that side.' : ''}` : opening ? `We'll play the ${opening.name}, and ${side}.` : `We'll play a normal game, and ${side}.`
  const how = `I'll play at about ${levelFor(d, usual)}${style ? `, ${style.says}` : ''}.`
  return `${what} ${how}${opening?.start.length ? ` It starts ${numbered(opening.start)}.` : ''}`
}

const Reply = z.object({
  opening: z.string().nullish().catch(null), position: z.string().nullish().catch(null),
  color: z.enum(['white', 'black', 'random']).nullish().catch(null),
  style: z.enum(['attack', 'trade', 'defend', 'grab', 'pawns']).nullish().catch(null),
  level: z.number().min(100).max(4000).nullish().catch(null), exact: z.boolean().catch(false),
  broad: z.enum(['opening', 'middlegame', 'endgame', 'tactics', 'weakness', 'any']).nullish().catch(null), difficulty: z.enum(['easier', 'harder']).nullish().catch(null), missing: z.string().nullish().catch(null)
})

export function planPrompt(request: string, choices: OpeningChoice[], practice: PracticeContent): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    { role: 'system', content: `You turn a chess player's request for a practice game into settings. Answer with one JSON object and nothing else:
{"opening": name or null, "position": id or null, "color": "white", "black", "random" or null, "style": "attack", "trade", "defend", "grab", "pawns" or null, "level": number or null, "difficulty": "easier", "harder" or null, "broad": "opening", "middlegame", "endgame", "tactics", "weakness", "any" or null, "missing": name or null, "exact": true or false}
- missing: when they name an opening, or an endgame or theme, that is not in the lists, copy its name as they wrote it. For example "Hippo Defense". Otherwise null. General words such as "openings" or "gambits" are never missing.
- broad: use this when they name a kind of practice but nothing specific, and leave opening and position null. "openings" or "teach me an opening" is "opening"; "endgames" is "endgame"; "strategy" or "plans" is "middlegame"; "tactics", "sharp" or "gambits" is "tactics"; "what I am bad at" is "weakness"; "anything", "surprise me" or "something hard" is "any". A theme in the list, such as rook endgames, is specific, not broad.
- opening: copy one name exactly from the list of openings. For "against the X", use X.
- position: only for a request about an endgame or a middlegame theme. Copy one id exactly. Use either opening or position, not both.
- color: the side the player will have. Null unless they say, or unless they want to play against a defense (white) or against a White opening (black). "random" only if they ask for a random side.
- style: how the opponent should play, only if they ask. A player who wants to practice defending needs an opponent with "attack".
- level: the opponent's rating, only if they give a number.
- difficulty: only if they ask for something easy or hard, or for a weaker or stronger opponent.
- exact: false if they want something specific that is not in the lists. Then choose the closest one. If the request is not about chess, leave everything null.` },
    { role: 'user', content: `Openings: ${choices.map((c) => c.name).join('; ')}\n\nPositions: ${practice.positions.map((p) => `${p.id} (${p.title}, ${p.kind}, player is ${p.side})`).join('; ')}\n\nRequest: ${request}` }
  ]
}

const words = (s: string) => s.toLowerCase().replace(/['’]/g, '').split(/[^a-zé]+/).filter((w) => w.length > 2 && !/^(the|game|defense|opening|attack|gambit|system|open)$/.test(w))
/** Whether the request itself names the opening, whatever the model says about how well it fits. */
const names = (request: string, opening: string) => { const asked = words(request); const own = words(opening.split(',').at(-1)!); return own.length > 0 && own.every((w) => asked.includes(w)) }

/** The kind of practice a request mentions, for when the model does not say. */
function broadWord(request: string): Broad | null {
  const has = (r: RegExp) => r.test(request.toLowerCase())
  if (has(/weak|bad at|struggl|improve|mistakes i/)) return 'weakness'
  if (has(/end ?-?game|ending/)) return 'endgame'
  if (has(/middle ?-?game|strateg|positional|plans?\b/)) return 'middlegame'
  if (has(/tactic|gambit|sharp|combination|sacrific/)) return 'tactics'
  if (has(/opening/)) return 'opening'
  if (has(/anything|surprise|something|whatever|random game|you (pick|choose|decide)/)) return 'any'
  return null
}

/** Reads the model's answer. Anything that is not really on offer is dropped. Null when it is not an answer at all. */
export function readPlan(reply: string, request: string, choices: OpeningChoice[], practice: PracticeContent): PlanAnswer | null {
  const word = broadWord(request)
  const nothing: PlanAnswer | null = word && { draft: { opening: null, position: null, color: null, style: null, level: null }, exact: true, broad: word, harder: 0 }
  // Thinking aloud may hold braces of its own.
  const json = /\{[\s\S]*\}/.exec(reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, ''))?.[0]
  if (!json) return nothing
  let raw: unknown
  try { raw = JSON.parse(json) } catch { return nothing }
  const r = Reply.safeParse(raw)
  if (!r.success) return nothing
  const a = r.data
  const position = practice.positions.find((p) => p.id === a.position)?.id ?? null
  const opening = position ? null : choices.find((c) => c.name.toLowerCase() === a.opening?.toLowerCase())?.name ?? null
  const dropped = (!!a.opening && !opening && !position) || (!!a.position && !position)
  const fits = a.exact || (opening ? names(request, opening) : !position && !!(a.style || a.level || a.difficulty))
  const level = a.level ? Math.min(2200, Math.max(400, Math.round(a.level / 100) * 100)) : null
  // Only a name the player really wrote, and that no list has.
  const said = a.missing?.trim().replace(/^the /i, '') ?? ''
  const own = words(said)
  const generic = /^(play|practi[cs]e|lines?|moves?|endings?|chess|strategy|tactics?|(opening|endgame|middlegame|gambit|mate|checkmate|rook|pawn|queen|king|bishop|knight|white|black)s?)$/
  const missing = own.some((w) => !generic.test(w)) && own.every((w) => words(request).includes(w)) && !choices.some((c) => names(said, c.name)) ? said : undefined
  // Something specific wins. Otherwise a style or a level alone is a normal game, and the rest is for the coach to choose.
  const broad = opening || position || ((a.style || a.level) && (a.broad === 'any' || a.broad === 'weakness')) ? null : a.broad ?? (a.style || a.level || a.difficulty ? null : word)
  return { ...(missing ? { missing } : {}), broad: broad ?? (missing && !opening && !position ? 'opening' : null), harder: a.difficulty === 'harder' ? 1 : a.difficulty === 'easier' ? -1 : 0, draft: { opening, position, color: a.color === 'white' ? 'w' : a.color === 'black' ? 'b' : a.color ?? null, style: a.style ?? null, level }, exact: !!broad || (fits && !dropped) }
}
