// Turns lesson and coach text into words that a voice can read well.
// Squares and chess terms are wrapped in ‹ ›. The voice engine gives those an exact pronunciation (see phonemes.ts).

export interface Voice { id: string; name: string; about: string }
export const VOICES: Voice[] = [
  { id: 'af_heart', name: 'Heart', about: 'American' },
  { id: 'af_bella', name: 'Bella', about: 'American' },
  { id: 'am_fenrir', name: 'Fenrir', about: 'American' },
  { id: 'bf_emma', name: 'Emma', about: 'British' }
]
export const DEFAULT_VOICE = VOICES[0].id

const PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', '♔': 'king', '♕': 'queen', '♖': 'rook', '♗': 'bishop', '♘': 'knight', '♚': 'king', '♛': 'queen', '♜': 'rook', '♝': 'bishop', '♞': 'knight' }
const P = '[KQRBN♔♕♖♗♘♚♛♜♝♞]'
/** How a move begins. */
const MOVE = `${P}?[a-h]?[1-8]?[x×]?[a-h][1-8x×]|O-O|0-0`
const SAN = new RegExp(`(?<![\\w‹])(?:(O-O-O|0-0-0)|(O-O|0-0)|(${P})([a-h]?[1-8]?)([x×]?)([a-h][1-8])|([a-h])[x×]([a-h][1-8])(?:=?([QRBN]))?|([a-h][1-8])=?([QRBN])|([a-h][1-8]))([+#])?([!?]{1,2}(?=\\s+[a-z(]|[,;:.)]))?(?![\\w›])`, 'g')

function sayMove(...m: (string | undefined)[]): string {
  const [, long, short, piece, from, takes, to, pawnFrom, pawnTo, pawnPromo, promoSquare, promo, square, mark] = m
  const words = long ? 'castles queenside' : short ? 'castles kingside'
    : piece ? [PIECES[piece], from && `‹${from}›`, takes && 'takes', `‹${to}›`].filter(Boolean).join(' ')
    : pawnFrom ? `‹${pawnFrom}› takes ‹${pawnTo}›${pawnPromo ? `, promoting to a ${PIECES[pawnPromo]}` : ''}`
    : promoSquare ? `‹${promoSquare}›, promoting to a ${PIECES[promo!]}`
    : `‹${square}›`
  return words + (mark === '+' ? ', check' : mark === '#' ? ', checkmate' : '')
}

/** Text without its Markdown, as it looks on the screen. */
const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*]|#+)\s+/gm, '').replace(/\*+|`|_{2,}/g, '')

/** Rewrites chess notation and formatting as plain spoken words. */
export function speakable(text: string): string {
  return plain(text)
    .replace(/\bSt\. (?=\p{Lu})/gu, 'Saint ').replace(/\bDr\. (?=\p{Lu})/gu, 'Doctor ')
    .replace(/([^.!?:;,\s])[ \t]*\n+/g, '$1.\n').replace(/\s+/g, ' ')
    .replace(/(?<!\S)1-0(?![\w-])/g, 'White wins').replace(/(?<!\S)0-1(?![\w-])/g, 'Black wins').replace(/(?:1\/2-1\/2|½-½)/g, 'a draw')
    // Move numbers are not spoken: "1. e4 e5 2. Nf3".
    .replace(new RegExp(`(?<=\\p{L}{2})(?=\\d{1,3}(?:\\.{1,3}|…)\\s*(?:${MOVE}))`, 'gu'), ' ')
    .replace(new RegExp(`(?<![\\w.])\\d{1,3}\\s?(?:\\.{1,3}|…)\\s*(?=${MOVE})`, 'g'), '')
    // Dots in front of a move, as in "...d5". After that a dash, as in "only move -e5", but not the one in "e2 - e4".
    .replace(new RegExp(`(?<=^|[\\s(])(?:\\.{2,}|…)\\s*(?=${MOVE})`, 'g'), '')
    .replace(/\b([a-h][1-8])\s?[-–→]\s?([a-h][1-8])\b/g, '$1 to $2')
    .replace(new RegExp(`\\s[-–]\\s?(?=${MOVE})`, 'g'), ', ')
    .replace(/\b([a-h][1-8])([a-h][1-8])([qrbn])?\b/g, (_m, a, b, p) => `${a} to ${b}${p ? `, promoting to a ${PIECES[p.toUpperCase()]}` : ''}`)
    // A capture that has lost its piece letter.
    .replace(/(?<![\w‹])[x×]([a-h][1-8])\b/g, 'takes $1')
    .replace(SAN, (...m) => sayMove(...(m as string[])))
    .replace(/(?<![\w‹])([a-h])([- ])(file|pawn|rook)(s?)\b/g, (m, f, gap, w, s) => (f === 'a' && gap === ' ' ? m : `‹${f}› ${w}${s}`))
    .replace(/(?<![\w.])\+(\d+(?:\.\d+)?)/g, 'plus $1').replace(/(?<![\w.)])[-−](\d+(?:\.\d+)?)/g, 'minus $1')
    .replace(/(\d)\s?[-–]\s?(?=\d)/g, '$1 to ')
    .replace(/(\d)\.(?=\d)/g, '$1 point ')
    // Ratings are said in pairs: 1850 is "eighteen fifty".
    .replace(/(?<![\w.])(1[1-9]|2[1-9])(\d\d)(?![\w])/g, (_m, a, b) => `${a} ${b === '00' ? 'hundred' : b[0] === '0' ? `oh ${b[1]}` : b}`)
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+/g, ' ').trim()
}

/** Cuts spoken text into pieces a voice handles well. The first is short, so speech starts quickly. */
export function sentences(spoken: string): string[] {
  const parts = spoken.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*["'”’)]*\s*/g) ?? []
  // A long first sentence is cut at its first comma after a few words, so that nobody waits for all of it.
  const first = parts[0] ?? ''
  const cut = first.length > 80 && /^.{40,}?[,;:]\s/.exec(first)?.[0]
  if (cut && first.length - cut.length > 20) parts.splice(0, 1, cut, first.slice(cut.length))
  const out: string[] = []
  for (const part of parts.flatMap((p) => (p.length > 180 ? p.match(/.{1,150}(?:[,;:]\s|\s|$)|\S+/g)! : [p]))) {
    const last = out.at(-1)
    // Very short pieces sound clipped on their own.
    if (last !== undefined && (last.length < 28 || (out.length > 1 && last.length + part.length < 120))) out[out.length - 1] = last + part
    else out.push(part)
  }
  return out.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s))
}

export interface Passage { /** What the voice gets. */ say: string; /** The same words as written. */ show: string; /** Squares it names, and how far into it, from 0 to 1. */ squares: { square: string; at: number }[] }

/** Cuts text for the voice like `sentences`, and finds the written words that belong to each piece. */
export function passages(text: string): Passage[] {
  const spoken = speakable(text), parts = sentences(spoken)
  const words = plain(text).match(/\S+\s*/g) ?? []
  // How long the speech is after each written word. A piece ends at the word where the speech is as long as it.
  const long = [0]
  for (let i = 1, so = ''; i <= words.length && parts.length > 1; i++) { so += words[i - 1]; long.push(speakable(so).length) }
  let from = 0, end = 0
  return parts.map((say, n) => {
    end = spoken.indexOf(say, end) + say.length
    let to = from
    if (n === parts.length - 1) to = words.length
    else while (to < words.length && Math.abs(long[to + 1] - end) <= Math.abs(long[to] - end)) to++
    const show = words.slice(from, to).join('').replace(/\s+/g, ' ').trim()
    from = to
    return { say, show, squares: [...say.matchAll(/‹([a-h][1-8])›/g)].map((m) => ({ square: m[1], at: m.index / say.length })) }
  })
}
