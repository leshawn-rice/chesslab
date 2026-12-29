// Who does what to which piece. "Your bishop took a pawn on c6" is wrong when it took a knight there,
// even though the bishop, the pawn and c6 all come up in the facts.
import type { Color } from 'chess.js'

export interface Thing { who: Color | 'either'; piece: string; square?: string }
/** What one side's piece takes: the piece that takes, what it takes and where. */
export interface Taking { by: Color; piece: string; with?: string; on?: string; san?: string; when: 'played' | 'better' | 'next' }
export interface Mover { san: string; by: Color; piece: string; when: 'played' | 'better' | 'next' }
type Kind = 'attack' | 'protect' | 'pin' | 'take'
interface Doer { who: Color | 'either'; piece?: string; square?: string; san?: string }
interface Deed { kind: Kind; by: Doer | null; of: Thing }

const PIECE = '(?:king|queen|rook|bishop|knight|pawn)(?=s?\\b)'
const OWNER = "your opponent's|the opponent's|white's|black's|their|his|her|your|my"
const SIDE = "your opponent|the opponent|white|black|they|you|i"
const THING = `(?:(${OWNER}|the|a|an|this|that) )(?:(?!and |or |on )[a-z]+ )?(${PIECE})s?(?: (?:on|at) ([a-h][1-8]))?`
const SAN = '(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])[+#]?'
const FILLER = '(?:(?:now|also|then|simply|just|already|immediately|directly|both|still|can|could|will|would|has|have|had|is|was|by) )*'
const VERBS: Record<Kind, string> = {
  attack: 'attack(?:s|ed|ing)?|threaten(?:s|ed|ing)?|target(?:s|ed|ing)?|(?:puts?|putting) pressure on',
  protect: 'protect(?:s|ed|ing)?|guard(?:s|ed|ing)?|defend(?:s|ed|ing)?|support(?:s|ed|ing)?|cover(?:s|ed|ing)?|shield(?:s|ed|ing)?',
  pin: 'pin(?:s|ned|ning)?',
  take: 'tak(?:e|es|ing|en)|took|captur(?:e|es|ing|ed)|w[io]n(?:s|ning)?|grab(?:s|bed|bing)?'
}
const LETTER: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', O: 'king' }
const plain = (san: string) => san.replace(/[+#]/g, '')
type Whose = (word: string) => Color | 'either'
const tidy = (s: string) => s.replace(/’/g, "'")
const sentences = (s: string) => tidy(s).split(/(?<=[.!?])\s+/)
const thing = (m: RegExpMatchArray, whose: Whose, i = 1): Thing => ({ who: /^(?:the|an?|this|that)$/i.test(m[i]) ? 'either' : whose(m[i]), piece: m[i + 1].toLowerCase(), square: m[i + 2] })
/** "your queen on d8 and rook on h8" at the start of a text. */
function thingsAt(text: string, whose: Whose): Thing[] {
  const out: Thing[] = []
  for (let rest = text; ; ) {
    const m = new RegExp(`^\\s*${out.length ? '(?:,? and |, )' : ''}(?:both )?${out.length ? THING.replace('(?:(', '(?:(?:(').replace('that) )', 'that) ))?') : THING}`, 'i').exec(rest)
    if (!m) return out
    const t = m[1] ? thing(m, whose) : { ...thing([m[0], 'the', m[2], m[3]] as unknown as RegExpMatchArray, whose), who: out.at(-1)!.who }
    out.push(t)
    rest = rest.slice(m[0].length)
  }
}

/** Every "X attacks, protects, pins or takes Y" in a text. */
function deedsIn(text: string, whose: Whose, pawnMoves: string[]): Deed[] {
  // A pawn's move looks like a square, so "the pawn on d4" does not name one.
  const move = new RegExp(`(?<![A-Za-z])${SAN}${pawnMoves.map((p) => `|(?<!\\b(?:on|from|to|at|pawn|and) )\\b${p}\\b(?![- ]?${PIECE})`).join('')}`, 'g')
  const out: Deed[] = []
  for (const s of sentences(text)) for (const kind of Object.keys(VERBS) as Kind[]) for (const m of s.matchAll(new RegExp(`\\b(${VERBS[kind]})\\b`, 'gi'))) {
    const of = thingsAt(s.slice(m.index + m[0].length), whose)
    if (!of.length) continue
    const head = s.slice(0, m.index)
    const direct = new RegExp(`(?<!ing )\\b${THING} ${FILLER}$`, 'i').exec(head), side = new RegExp(`\\b(${SIDE}) ${FILLER}$`, 'i').exec(head)
    // In "taking the bishop on b7 also protects your rook", the bishop protects nothing.
    let by: Doer | null = direct ? thing(direct, whose) : side ? { who: whose(side[1]) } : null
    if (!by) {
      // "Nxe5, taking your queen": the move named just before, unless somebody else comes in between.
      const last = [...head.matchAll(move)].at(-1)
      const after = last && head.slice(last.index + last[0].length)
      if (last && !new RegExp(`\\b(?:${SIDE}|them|him|me|${OWNER}|${PIECE})\\b`, 'i').test(after!)) by = { who: 'either', san: plain(last[0]) }
    }
    const tool = kind === 'take' ? new RegExp(`^[^.;,]*? with ${THING}`, 'i').exec(s.slice(m.index)) : null
    const used = tool && thing(tool, whose)
    if (used) by = { ...by, who: used.who === 'either' ? by?.who ?? 'either' : used.who, piece: used.piece, square: used.square }
    for (const o of of) out.push({ kind, by, of: o })
  }
  return out
}

type State = 'attacked' | 'safe' | 'pinned'
const STATES: Array<[State, string]> = [
  ['attacked', 'under attack|attacked|threatened|in (?:some |great |real )?danger|hanging|undefended|unprotected|unguarded|free|targeted'],
  ['safe', 'protected|defended|guarded|safe|safer|out of danger|supported|covered'],
  ['pinned', 'pinned']
]
/** Every "Y is under attack", "Y is protected" and the like. */
function statesIn(text: string, whose: Whose): Array<{ state: State; of: Thing; past: boolean; already: boolean }> {
  return sentences(text).flatMap((s) => STATES.flatMap(([state, words]) => [
    ...[...s.matchAll(new RegExp(`${THING}((?:,? and (?:(?:${OWNER}|the) )?${PIECE}s?(?: on [a-h][1-8])?)*) ((?:is|are|was|were|be|been|being|gets?|got|stays?|stayed|remains?|left) )(?:(?:now|also|already|both|still|then|even|well|much|a little|no longer) )*(?:${words})\\b(?!-)(?: (?:on|at) ([a-h][1-8]))?`, 'gi'))]
      .flatMap((m) => [thing(m, whose), ...thingsAt(m[4].replace(/^,? and /, ''), whose)].map((of) => ({ state, of: { ...of, square: of.square ?? m[6] }, past: /^(?:was|were|been)/i.test(m[5]), already: /\balready\b/i.test(m[0]) }))),
    ...[...s.matchAll(new RegExp(`\\b(?:leav(?:e|es|ing)|left|puts?|putting|keep(?:s|ing)?|kept|moves?|moved|moving|gets?|getting) ${THING} (?:${words}|${state === 'safe' ? 'to safety' : 'in danger'})\\b`, 'gi'))].map((m) => ({ state, of: thing(m, whose), past: false, already: false }))
  ]))
}

const fits = (a: Thing, b: Thing) => a.piece === b.piece && (a.who === 'either' || b.who === 'either' || a.who === b.who) && (!a.square || !b.square || a.square === b.square)
const flip = (c: Color): Color => (c === 'w' ? 'b' : 'w')

/** Whether every piece in a text does, and suffers, only what it does in the facts. */
export function rolesHold(text: string, facts: string[], about: { moves: Mover[]; captures: Taking[] }, whose: Whose): boolean {
  const played = about.moves.find((m) => m.when === 'played')
  const doerOf = (san: string): Doer => { const m = about.moves.find((x) => plain(x.san) === san); return m ? { who: m.by, piece: m.piece, san } : { who: 'either', piece: LETTER[san[0]] ?? 'pawn', san } }
  const complete = (d: Deed): Deed => (d.by?.san ? { ...d, by: doerOf(d.by.san) } : d)
  const pawnMoves = about.moves.map((m) => plain(m.san)).filter((s) => /^[a-h][1-8]$/.test(s))
  // "The move attacks" is about the move that was played.
  const known: Deed[] = facts.flatMap((f) => deedsIn(f, whose, pawnMoves).map((d) => complete(!d.by && played && /^the move\b/i.test(f) ? { ...d, by: { who: played.by, piece: played.piece, san: plain(played.san) } } : d)))
  for (const c of about.captures) known.push({ kind: 'take', by: { who: c.by, piece: c.with, san: c.san && plain(c.san) }, of: { who: flip(c.by), piece: c.piece, square: c.on } })
  // "Removes the attacker of your knight": something of the other side attacked it, and now it is safe.
  // With "an attacker", others are left.
  const removed = (t: string) => [...tidy(t).matchAll(new RegExp(`\\b(?:(the|an) )?attacker of ${THING}`, 'gi'))].map((m) => ({ only: m[1]?.toLowerCase() !== 'an', of: thing(m, whose, 2) }))
  const gone = facts.flatMap(removed), freed = gone.filter((x) => x.only).map((x) => x.of)
  for (const { of } of gone) known.push({ kind: 'attack', by: of.who === 'either' ? null : { who: flip(of.who) }, of })
  if (removed(text).some((x) => !gone.some((f) => (f.only || !x.only) && fits(x.of, f.of)))) return false
  // Whose pawn became a queen.
  const makers = about.moves.filter((m) => m.san.includes('=')).map((m) => ({ by: m.by, piece: LETTER[m.san[m.san.indexOf('=') + 1]] }))
  const NEW = '(?:makes?|made|gets?|got|has|promot\\w+|becomes?|became|turn(?:s|ed)?)'
  for (const m of tidy(text).matchAll(new RegExp(`\\b(?:(${OWNER}) pawn|(${SIDE}))(?: on [a-h][1-8])? ${FILLER}${NEW} (?:[a-z]+ ){0,3}?(queen|rook|bishop|knight)\\b`, 'gi'))) {
    const promotes = /\bnew\b|promot|bec[ao]me|turn/i.test(m[0]), who = whose(m[1] ?? m[2])
    if (promotes && !makers.some((c) => (who === 'either' || c.by === who) && c.piece === m[3].toLowerCase())) return false
  }
  const same = (a: Doer | null, b: Doer | null) => !a || !b || ((a.who === 'either' || b.who === 'either' || a.who === b.who) && (!a.piece || !b.piece || a.piece === b.piece) && (!a.san || !b.san || a.san === b.san))
  // What can be taken next is attacked now.
  const attacks = [...known.filter((d) => d.kind === 'attack'), ...about.captures.filter((c) => c.when === 'next').map((c): Deed => ({ kind: 'attack', by: { who: c.by, piece: c.with }, of: { who: flip(c.by), piece: c.piece, square: c.on } })),
    ...known.filter((d) => d.kind === 'take' && !about.captures.some((c) => c.when !== 'next' && c.san && plain(c.san) === d.by?.san))]
  for (const raw of deedsIn(text, whose, pawnMoves)) {
    const d = complete(raw), among = d.kind === 'attack' ? attacks : known.filter((k) => k.kind === d.kind)
    if (d.of.piece === 'king' && d.kind === 'attack') { if (!/\bcheck/i.test(facts.join(' '))) return false; continue }
    if (!among.some((k) => fits(d.of, k.of) && same(d.by, k.by))) return false
  }
  const states = facts.flatMap((f) => statesIn(f, whose))
  const things = (kind: Kind) => known.filter((d) => d.kind === kind).map((d) => d.of)
  // "Was already under attack" still holds after the move. Without "already" it is over.
  const before = states.filter((s) => s.state === 'attacked' && s.past && !s.already).map((s) => s.of)
  const attacked = [...attacks.map((d) => d.of), ...states.filter((s) => s.state === 'attacked' && (!s.past || s.already)).map((s) => s.of)]
  const guarded = [...freed, ...things('protect'), ...states.filter((s) => s.state === 'safe').map((s) => s.of)]
  for (const s of statesIn(text, whose)) {
    const right = s.state === 'pinned' ? things('pin') : s.state === 'attacked' ? [...attacked, ...(s.past ? [...before, ...freed, ...things('protect'), ...things('take')] : [])] : s.past ? [] : guarded
    if (!right.some((t) => fits(s.of, t))) return false
  }
  // What was given for it: "takes your queen for a knight".
  const price = (t: string) => sentences(t).flatMap((s) => [...s.matchAll(new RegExp(`\\b(?:${VERBS.take}|trad\\w+|exchang\\w+|giv\\w+|gave|g[eo]ts?)\\b[^.;]*? for (?:${OWNER}|the|an?) (${PIECE})`, 'gi'))].map((m) => m[1].toLowerCase()))
  const prices = price(facts.join(' '))
  if (price(text).some((p) => !prices.includes(p))) return false
  // A move is not bad because of something good that it does.
  return !/\b(?:mistake|blunder|inaccuracy|bad|wrong)\b[^.]*\bbecause (?:it|this|that|you|your \w+) (?:also )?(?:tak|took|captur|attack|protect|defend|brings?|develop|puts?|pins?|wins?|moves?|gives? check)\w*\b/i.test(tidy(text))
}
