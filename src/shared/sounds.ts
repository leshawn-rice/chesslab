// ChessLab's sounds. The pieces are real recordings (see THIRD-PARTY-NOTICES.md); the chimes are made from numbers.
import recorded from './pieces-recorded.json'

export const SOUNDS = ['move', 'capture', 'castle', 'check', 'promote', 'start', 'win', 'loss', 'draw', 'correct', 'wrong', 'complete', 'lowTime'] as const
export type SoundName = (typeof SOUNDS)[number]

type Mode = [hz: number, decaySeconds: number, level: number]
const RECORDED_RATE = 48000
const unpack = (base64: string): Float32Array => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return Float32Array.from(new Int16Array(bytes.buffer), (x) => x / 32768)
}
/** A stone piece set down, a piece dropped on wood, and several pieces rattling together. */
const HITS = { move: unpack(recorded.move), wood: unpack(recorded.wood), rattle: unpack(recorded.rattle) }

/** A soft mallet on a wooden bar. The overtones follow a real marimba's 1 : 4 : 10. */
const mallet = (hz: number, length: number): Mode[] => [[hz, length, 0.8], [hz * 2, length * 0.45, 0.08], [hz * 3.98, length * 0.22, 0.2], [hz * 9.9, length * 0.06, 0.05]]

const G4 = 392, C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, C6 = 1046.5

/** Makes one sound as mono samples between -1 and 1. */
export function synthesize(name: SoundName, rate = 48000, capture: 'rattle' | 'clink' = 'rattle'): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 4))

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
  /** Adds a recording. A higher pitch is also shorter, like a smaller piece. `cutoff` dulls the click above that many hertz, as felt would. */
  const hit = (at: number, level: number, pitch = 1, sample: keyof typeof HITS = 'move', cutoff = 0) => {
    const from = Math.round(at * rate), s = HITS[sample], step = (RECORDED_RATE / rate) * pitch
    const pass = cutoff ? 1 - Math.exp((-2 * Math.PI * cutoff) / rate) : 1
    let a = 0, b = 0
    for (let i = 0; i * step < s.length - 1; i++) {
      const x = i * step, k = Math.floor(x)
      a += pass * (s[k] + (s[k + 1] - s[k]) * (x - k) - a)
      b += pass * (a - b)
      out[from + i] += level * b
    }
  }
  const note = (at: number, hz: number, level: number, length = 0.32) => ring(at, mallet(hz, length * 0.7), level, 0.002)

  switch (name) {
    case 'move': hit(0, 0.7); break
    case 'capture':
      if (capture === 'rattle') {
        // The pieces knock together, and the winner is set down gently among them.
        hit(0, 0.42, 1, 'rattle', 6000)
        hit(0.09, 0.34, 0.92, 'move', 3500)
      } else {
        for (const [at, level, pitch] of [[0, 0.3, 1.3], [0.028, 0.42, 1.12], [0.05, 0.32, 1.42], [0.083, 0.2, 1.2], [0.121, 0.12, 1.36]]) hit(at, level, pitch, 'move', 3500)
      }
      break
    case 'castle': hit(0, 0.6, 1.05); hit(0.13, 0.7, 0.96); break
    case 'check': hit(0, 0.7); note(0.05, E5, 0.17, 0.22); note(0.14, G5, 0.17, 0.28); break
    case 'promote': hit(0, 0.7); [C5, E5, G5, C6].forEach((hz, i) => note(0.06 + i * 0.075, hz, 0.24)); break
    case 'start': hit(0, 0.5); note(0.08, G4, 0.24); note(0.2, C5, 0.26, 0.4); break
    case 'win': [C5, E5, G5].forEach((hz, i) => note(i * 0.11, hz, 0.27)); [C5, E5, C6].forEach((hz) => note(0.36, hz, 0.22, 0.45)); break
    case 'loss': note(0, E5, 0.24); note(0.17, D5, 0.24); note(0.34, G4, 0.28, 0.5); break
    case 'draw': note(0, D5, 0.24); note(0.18, D5, 0.24, 0.45); note(0.18, G4, 0.18, 0.45); break
    case 'correct': note(0, E5, 0.25, 0.2); note(0.09, C6, 0.25, 0.32); break
    case 'wrong': note(0, 233.08, 0.4, 0.11); note(0.11, 207.65, 0.4, 0.16); break
    case 'complete': [G4, C5, E5, G5].forEach((hz, i) => note(i * 0.09, hz, 0.25)); note(0.4, C6, 0.27, 0.45); break
    case 'lowTime': hit(0, 0.4, 1.4); hit(0.16, 0.4, 1.4); break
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
