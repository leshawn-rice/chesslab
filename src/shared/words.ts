// Words a language model may use when it rephrases the coach's facts. Anything else could be a claim that
// was not checked, such as "it locks the center" or "bishops are worth less than knights", so it is refused.

const PLAIN = new Set(`a an the and or but so because since while with without from to of on in at by for as into onto it its this that these those which who what when where how why
than then now next also just simply here there their they them your you i my me we our his her him he she opponent opponents white black
is are was were be been being am do does did done has have had can could will would should may might not no yes let lets letting allow allows allowed allowing
instead better best move moves moved moving play plays played playing make makes made making take takes took taken taking capture captures captured capturing
win wins won winning lose loses lost losing get gets getting got give gives gave given giving put puts putting bring brings brought bringing place places placed placing
piece pieces king kings queen queens rook rooks bishop bishops knight knights pawn pawns
out away up back right left one both same more first second answer answers reply replies strongest strong stronger good great nice simple solid excellent perfect fine mistake blunder inaccuracy
choice option idea reason means mean meant after before during already immediately directly by using use used uses square squares side turn chance opportunity
leave leaves leaving left go goes going went come comes coming came stand stands standing keep keeps kept keeping see sees watch happen happens call called think consider look looks looking
other another own even once start starts starting way line help helps helped helping well much little bit very really quite about be able was too it's
step steps job work works working result results time moment played-move under over off through between against toward towards during if though although however
exactly clearly unfortunately careful remember notice try trying want wants need needs deliver delivers respond likely some claim claims traded`.split(/\s+/))

/** Words for the same thing. The facts may use one, and the model another. */
const SAME = [
  'game develop develops developed developing development active activate activates join joins joined joining',
  'attack attacks attacked attacking threaten threatens threatened threatening threat threats target targets targeted targeting pressure pressures danger',
  'protect protects protected protecting guard guards guarded guarding defend defends defended defending defense support supports supported supporting shield shields shielding shielded cover covers safe',
  'safe safety safer safely secure secures castle castles castled castling kingside queenside',
  'check checks checking', 'center central centre', 'space room', 'pin pins pinned pinning',
  'return trade trades traded trading exchange exchanges recapture recaptures recaptured recapturing swap swaps',
  'free undefended unprotected unguarded hanging', 'checkmate mate mates mated mating forced force forces', 'better improve improves improved',
  'early opening beginning', 'new promote promotes promoted promoting become becomes became turn turns turned turning', 'draw draws drawn repetition repeat repeats', 'shielding blocking blocked block blocks', 'equal even balanced'
].map((s) => s.split(' '))
const stem = (w: string) => w.replace(/(?:ing|ed|es|s|e)$/, '')
const groups = (w: string) => SAME.flatMap((g, i) => (g.some((x) => stem(x) === stem(w)) ? [i] : []))
const SAN = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])[+#]?|\b[a-h][1-8]\b/g
const words = (text: string) => (text.replace(SAN, ' ').toLowerCase().replace(/’/g, "'").replace(/n't\b/g, ' not').replace(/'(s|re|ve|ll|d|m)?(?![a-z])/g, '').match(/[a-z]+(?:-[a-z]+)*/g) ?? []).filter((w) => w.length > 1)

/** The words in a text that say something the facts do not. */
export function newWords(text: string, facts: string[]): string[] {
  const known = words(facts.join(' ')), stems = new Set(known.map(stem)), kinds = new Set(known.flatMap(groups))
  return words(text).filter((w) => !PLAIN.has(w) && !stems.has(stem(w)) && !groups(w).some((g) => kinds.has(g)))
}

/** Words that make a claim about every case, deny something, or say that something has to be so. Each is fine when the facts use it. */
const SWEEPING = [/\b(?:not|no|nor|none|nobody|neither|hardly|barely)\b|n['’]t\b/, /\balways\b/, /\bnever\b/, /(?<!\bnot )\bonly\b/, /(?<!\b(?:at|after) )\ball\b/, /\bevery\w*\b/, /\bany(?:more|way|thing|where)?\b/, /\b(?:cannot|can not|can't|can’t|unable)\b/, /\b(?:has|have|had) to\b/, /\bmust\b/, /\bforever\b|\bfor good\b/, /\bworth\b/, /\bnothing\b/, /\btoo\s+(?!\W|$)\w+/, /\balready\b/, /\b(?:one|two|three|a) (?:piece|pawn|rook|queen|knight|bishop|exchange)s? (?:up|down|more|less)\b|\bup (?:a|an|one|two) \w+\b/, /\bby force\b/, /\bat once\b/, /\bstrongest\b/, /\bfirst\b/, /\bwithout\b/, /\bright away\b/, /\bagain\b/,
  // What one thing is worth against another, and taking the center or space away from somebody.
  /\b(?:make|makes|made|making) up for\b/, /\bas (?!well\b|soon\b)\w+ as\b/, /\b(?:is|are|was|be) fine\b/, /\b(?:center|space|squares?)\b.*\bfrom (?:black|white|your opponent|the opponent|them|you)\b/, /\bdanger to\b/, /\binto danger\b/, /\bout of check\b/]
export const sweeping = (text: string, facts: string[]): boolean => { const t = text.toLowerCase(), f = facts.join(' ').toLowerCase(); return SWEEPING.some((s) => s.test(t) && !s.test(f)) }
