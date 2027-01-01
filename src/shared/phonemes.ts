// Exact pronunciations for squares and chess terms, and the step from eSpeak's alphabet to the voice model's.
// The mapping follows misaki, the text library the voice model was trained with: https://github.com/hexgrad/misaki

const SYMBOLS: Record<string, string> = {
  a: 'ˈA', b: 'bˈi', c: 'sˈi', d: 'dˈi', e: 'ˈi', f: 'ˈɛf', g: 'ʤˈi', h: 'ˈAʧ',
  1: 'wˈʌn', 2: 'tˈu', 3: 'θɹˈi', 4: 'fˈɔɹ', 5: 'fˈIv', 6: 'sˈɪks', 7: 'sˈɛvən', 8: 'ˈAt'
}
const TERMS: Record<string, string> = {
  'en passant': 'ˌɑn pɑsˈɑnt', zugzwang: 'zˈʌɡzwæŋ', zwischenzug: 'tsvˈɪʃənzˌuɡ', fianchetto: 'fˌiənkˈɛtO', fianchettoed: 'fˌiənkˈɛtOd', luft: 'lˈʊft',
  'ruy lopez': 'ɹˈuˌi lˈOpɛz', 'caro-kann': 'kˈæɹO kˈɑn', philidor: 'fˈɪlədˌɔɹ', lucena: 'lusˈAnə', nimzo: 'nˈɪmzO', 'grünfeld': 'ɡɹˈunfɛld', grunfeld: 'ɡɹˈunfɛld',
  najdorf: 'nˈIdɔɹf', scheveningen: 'skˈAvənɪŋən', benoni: 'bənˈOni', 'réti': 'ɹˈAti', reti: 'ɹˈAti', 'giuoco piano': 'ʤwˈOkO piˈɑnO', giuoco: 'ʤwˈOkO', nimzowitsch: 'nˈɪmzəvˌɪʧ', zukertort: 'zˈukəɹtˌɔɹt', petrov: 'pˈɛtɹɔf', "petrov's": 'pˈɛtɹɔfs', 'sämisch': 'sˈAmɪʃ', 'van geet': 'væn ɡˈAt', "van't kruijs": 'vˈænt kɹˈYs', 'maróczy': 'mˈɑɹOtsi',
  bogoljubow: 'bˌOɡəljˈubɔf', 'max lange': 'mˈæks lˈɑŋə', keres: 'kˈɛɹɛs', taimanov: 'tImˈɑnɔf', euwe: 'ˈɜɹvə', jaenisch: 'jˈAnɪʃ', kan: 'kˈɑn', averbakh: 'ˌɑvəɹbˈɑk', mieses: 'mˈizəs', 'kotrč': 'kˈɑtəɹʧ', kieseritzky: 'kˌizəɹˈɪtski', tartakower: 'tˌɑɹtəkˈOvəɹ', muzio: 'mˈutsiO', janowski: 'jənˈɔfski', smyslov: 'smɪslˈɔf',
  zaitsev: 'zˈItsɛf', rauzer: 'ɹˈWzəɹ', chigorin: 'ʧɪɡˈɔɹɪn', meran: 'mɛɹˈɑn', breyer: 'bɹˈIəɹ', panov: 'pˈɑnɔf', ragozin: 'ɹəɡˈOzɪn', gligoric: 'ɡlˈiɡəɹɪʧ', geller: 'ɡˈɛləɹ', berger: 'bˈɜɹɡəɹ', lemberger: 'lˈɛmbɜɹɡəɹ', allgaier: 'ˈɔlɡIəɹ', alekhine: 'əljˈɛkin',
  pirc: 'pˈɪɹts', tarrasch: 'tˈɑɹəʃ', winawer: 'vˈɪnəvˌɛɹ', colle: 'kˈɑli', elo: 'ˈilO', maia: 'mˈIə'
}
const british = (ps: string) => ps.replace(/O/g, 'Q').replace(/([ɔɑ])ɹ(?![aeiouæɑɒɔəɛɪʊʌAIOQWY])/g, '$1ː').replace(/ɪɹ(?=t)/g, 'ɜː').replace(/i(?=$|[ ˈˌ])/g, 'iː').replace(/u(?=$|[ ˈˌfɡ])/g, 'uː')

const TERM = new RegExp(`‹([a-h1-8]{1,2})›|(?<![\\p{L}])(${Object.keys(TERMS).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'giu')
/** Small words that eSpeak stresses when a square or term cuts the sentence right beside them. */
const LIGHT = /(?<=^|\s)(ðˈə|ˈɔn|ˈɒn|ˈɪz|ˈɪn|tˈuː?|ˈæt|ˈat|fɹˈʌm|fɹˈɒm|ˈænd|ˈand|ˈɔɹ|ˈɔː|wˈɪð|ˈʌv|ˈɒv|bˈI|ˈæz|ˈaz)(?=\s|$)/g
const PUNCTUATION = /(\s*[;:,.!?—…"“”()]+\s*)/

export function fromEspeak(ps: string, gb: boolean): string {
  ps = ps.replace(/\u0361|\u200d/g, '')
    .replace(/aɪ/g, 'I').replace(/aʊ/g, 'W').replace(/dʒ/g, 'ʤ').replace(/eɪ/g, 'A').replace(/tʃ/g, 'ʧ').replace(/ɔɪ/g, 'Y').replace(/əl(?![a-zæɑɒɔəɛɪʊʌ])/g, 'ᵊl')
    .replace(/ʲo/g, 'jo').replace(/ʲə/g, 'jə').replace(/ʲ/g, '')
  ps = gb ? ps.replace(/eə/g, 'ɛː').replace(/iə/g, 'ɪə').replace(/əʊ/g, 'Q') : ps.replace(/oʊ/g, 'O').replace(/ɜːɹ?/g, 'ɜɹ').replace(/ɪə/g, 'iə').replace(/ː/g, '')
  return ps.replace(/ɚ/g, 'əɹ').replace(/r/g, 'ɹ').replace(/[xç]/g, 'k').replace(/ɐ/g, 'ə').replace(/ɬ/g, 'l').replace(/e/g, 'A').replace(/o/g, 'ɔ')
    .replace(/ɾ/g, 'T').replace(/ʔ/g, 't').replace(/(\S)\u0329/g, 'ᵊ$1').replace(/\u0303/g, '')
}

/** Turns speakable text into the voice model's phonemes. `espeak` handles ordinary words. */
export async function toPhonemes(text: string, gb: boolean, espeak: (words: string) => Promise<string>): Promise<string> {
  const out: string[] = []
  const plain = async (s: string) => {
    for (const piece of s.replace(/[‘’]/g, "'").split(PUNCTUATION)) {
      if (!piece) continue
      if (PUNCTUATION.test(piece)) { out.push(piece.replace(/"/g, '”')); continue }
      if (!piece.trim()) { out.push(' '); continue }
      out.push(/^\s/.test(piece) ? ' ' : '', fromEspeak((await espeak(piece.trim())).trim(), gb).replace(LIGHT, (w) => w.replace('ˈ', '')), /\s$/.test(piece) ? ' ' : '')
    }
  }
  let at = 0
  for (const m of text.matchAll(TERM)) {
    await plain(text.slice(at, m.index))
    const ps = m[1] ? [...m[1].toLowerCase()].map((c) => SYMBOLS[c]).join(' ') : TERMS[m[2].toLowerCase()]
    out.push(gb ? ps.split(' ').map(british).join(' ') : ps)
    at = m.index + m[0].length
  }
  await plain(text.slice(at))
  return out.join('').replace(/ {2,}/g, ' ').replace(/(?<=\S)(?=hˈʌndɹ[ɪəᵻ]d)/g, ' ')
    // "the" rhymes with "see" before a vowel: the a-pawn, the endgame.
    .replace(/(?<=^|\s)ðə(?= [ˈˌ]?[aeiouæɑɒɔəɛɪʊʌAIOQWY])/g, 'ði').trim()
}
