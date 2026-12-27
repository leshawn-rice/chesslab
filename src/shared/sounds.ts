// Every sound in ChessLab is made here from numbers, so there are no audio files to ship.
export const SOUNDS = ['move', 'capture', 'castle', 'check', 'promote', 'start', 'win', 'loss', 'draw', 'correct', 'wrong', 'complete', 'lowTime'] as const
export type SoundName = (typeof SOUNDS)[number]

type Mode = [hz: number, decaySeconds: number, level: number]
/** How a ceramic piece sounds on a wooden board. Levels are for the hard click of the piece and the body of the board. */
export interface Feel { click: number; body: number; /** Pitch of the board. */ pitch: number; /** Seconds the board rings. */ ring: number; /** Loudness of the slide before the piece lands. */ slide: number }
export const FEELS = {
  crisp: { click: 0.5, body: 0.75, pitch: 1.12, ring: 0.018, slide: 0 },
  slide: { click: 0.42, body: 0.8, pitch: 1, ring: 0.02, slide: 0.11 },
  deep: { click: 0.2, body: 0.72, pitch: 0.76, ring: 0.028, slide: 0 }
} satisfies Record<string, Feel>
/** A soft mallet on a wooden bar. The overtones follow a real marimba's 1 : 4 : 10. */
const mallet = (hz: number, length: number): Mode[] => [[hz, length, 0.8], [hz * 2, length * 0.45, 0.08], [hz * 3.98, length * 0.22, 0.2], [hz * 9.9, length * 0.06, 0.05]]

const G4 = 392, C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, C6 = 1046.5

/** Makes one sound as mono samples between -1 and 1. */
export function synthesize(name: SoundName, rate = 48000, feel: Feel = FEELS.crisp): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 4))
  // A fixed seed: a sound is the same every time.
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741824 - 1)

  const ring = (at: number, modes: Mode[], level: number, attack = 0.0006) => {
    const from = Math.round(at * rate)
    for (const [hz, decay, amp] of modes) {
      const n = Math.min(out.length - from, Math.round(decay * 7 * rate))
      for (let i = 0; i < n; i++) {
        const t = i / rate
        out[from + i] += level * amp * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / decay) * Math.min(1, t / attack)
      }
    }
  }
  /** Noise between two frequencies, shaped by a loudness curve. */
  const hiss = (at: number, length: number, low: number, high: number, shape: (t: number) => number) => {
    const from = Math.round(at * rate), kl = 1 - Math.exp((-2 * Math.PI * low) / rate), kh = 1 - Math.exp((-2 * Math.PI * high) / rate)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < length * rate; i++) {
      a += kh * (noise() - a)
      b += kh * (a - b)
      c += kl * (b - c)
      out[from + i] += (b - c) * shape(i / rate)
    }
  }
  /** One contact. Real objects ring at many unrelated pitches at once, so each contact has dozens of short, uneven ones. */
  const contact = (at: number, level: number, pitch: number) => {
    const spread = (n: number, low: number, high: number, decay: (hz: number) => number, amp: (hz: number) => number): Mode[] =>
      Array.from({ length: n }, (_, i) => { const hz = low * (high / low) ** ((i + 0.5 + 0.45 * noise()) / n); return [hz, decay(hz), amp(hz) * (0.65 + 0.35 * noise())] })
    const board = spread(16, 260 * feel.pitch * pitch, 2100 * feel.pitch * pitch, (hz) => feel.ring * (700 / (hz + 350)) ** 0.6, (hz) => 0.2 * Math.exp(-(Math.log2(hz / (620 * feel.pitch * pitch)) ** 2) / 1.3))
    const piece = spread(9, 2500 * pitch, 7600 * pitch, (hz) => 0.0075 * (3000 / hz) ** 0.7, (hz) => 0.17 * (2500 / hz) ** 0.5)
    ring(at, board, level * feel.body, 0.0005)
    ring(at, piece, level * feel.click, 0.00015)
    hiss(at, 0.012, 500, 6500, (t) => level * 0.9 * Math.exp(-t / 0.0016))
  }
  /** A piece set down: it lands on one edge, then settles flat. */
  const knock = (at: number, level: number, pitch = 1) => {
    contact(at, level, pitch)
    contact(at + 0.021, level * 0.24, pitch * 1.09)
    contact(at + 0.034, level * 0.09, pitch * 1.16)
  }
  /** Ceramic brushing over wood. Returns when it ends. */
  const slide = (length: number): number => {
    if (!feel.slide) return 0
    hiss(0, length, 900, 3800, (t) => feel.slide * Math.max(0, Math.sin((Math.PI * t) / length)) ** 1.5 * (1 + 0.5 * Math.sin(2 * Math.PI * 85 * t)))
    return length * 0.93
  }
  const note = (at: number, hz: number, level: number, length = 0.32) => ring(at, mallet(hz, length * 0.7), level, 0.002)

  switch (name) {
    case 'move': knock(slide(0.085), 0.62); break
    // The taken piece clinks against the one that takes it, then the winner lands harder.
    case 'capture': { const t = slide(0.06); ring(t, [[3150, 0.012, 0.13], [4720, 0.008, 0.1], [6900, 0.005, 0.06]], 1, 0.00015); contact(t, 0.3, 1.3); knock(t + 0.048, 0.78, 0.94); break }
    case 'castle': { const t = slide(0.085); knock(t, 0.55, 1.05); knock(t + 0.135, 0.62, 0.96); break }
    case 'check': knock(0, 0.62); note(0.05, E5, 0.17, 0.22); note(0.14, G5, 0.17, 0.28); break
    case 'promote': knock(0, 0.45); [C5, E5, G5, C6].forEach((hz, i) => note(0.06 + i * 0.075, hz, 0.24)); break
    case 'start': knock(0, 0.32, 1.1); note(0.08, G4, 0.24); note(0.2, C5, 0.26, 0.4); break
    case 'win': [C5, E5, G5].forEach((hz, i) => note(i * 0.11, hz, 0.27)); [C5, E5, C6].forEach((hz) => note(0.36, hz, 0.22, 0.45)); break
    case 'loss': note(0, E5, 0.24); note(0.17, D5, 0.24); note(0.34, G4, 0.28, 0.5); break
    case 'draw': note(0, D5, 0.24); note(0.18, D5, 0.24, 0.45); note(0.18, G4, 0.18, 0.45); break
    case 'correct': note(0, E5, 0.25, 0.2); note(0.09, C6, 0.25, 0.32); break
    case 'wrong': note(0, 233.08, 0.4, 0.11); note(0.11, 207.65, 0.4, 0.16); break
    case 'complete': [G4, C5, E5, G5].forEach((hz, i) => note(i * 0.09, hz, 0.25)); note(0.4, C6, 0.27, 0.45); break
    case 'lowTime': knock(0, 0.24, 2.4); knock(0.16, 0.24, 2.4); break
  }

  // A few quiet, softened echoes place the sound in a small room.
  const dry = out.slice()
  for (const [delay, gain] of [[0.007, 0.1], [0.013, 0.07], [0.023, 0.04]]) {
    let low = 0
    for (let i = Math.round(delay * rate), j = 0; i < out.length; i++, j++) out[i] += gain * (low += 0.3 * (dry[j] - low))
  }
  // Trim the silent end and fade the last 10 ms, so nothing clicks.
  let end = out.length
  while (end > 1 && Math.abs(out[end - 1]) < 0.002) end--
  const fade = Math.min(end, Math.round(rate * 0.01))
  for (let i = 0; i < fade; i++) out[end - 1 - i] *= i / fade
  return out.slice(0, end)
}

/** The sound that fits a move in standard notation. */
export function moveSound(san: string): SoundName {
  if (/[+#]/.test(san)) return 'check'
  if (san.includes('=')) return 'promote'
  if (san.startsWith('O-O')) return 'castle'
  return san.includes('x') ? 'capture' : 'move'
}
