// Every sound in ChessLab is made here from numbers, so there are no audio files to ship.
export const SOUNDS = ['move', 'capture', 'castle', 'check', 'promote', 'start', 'win', 'loss', 'draw', 'correct', 'wrong', 'complete', 'lowTime'] as const
export type SoundName = (typeof SOUNDS)[number]

type Mode = [hz: number, decaySeconds: number, level: number]
/** How a weighted wooden piece rings when it lands on a wooden board. */
const WOOD: Mode[] = [[196, 0.05, 0.9], [412, 0.034, 0.7], [873, 0.02, 0.42], [1490, 0.012, 0.24], [2630, 0.006, 0.12]]
/** A soft mallet on a wooden bar. The overtones follow a real marimba's 1 : 4 : 10. */
const mallet = (hz: number, length: number): Mode[] => [[hz, length, 0.8], [hz * 2, length * 0.45, 0.08], [hz * 3.98, length * 0.22, 0.2], [hz * 9.9, length * 0.06, 0.05]]

const G4 = 392, C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, C6 = 1046.5

/** Makes one sound as mono samples between -1 and 1. */
export function synthesize(name: SoundName, rate = 48000): Float32Array {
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
  /** The dull contact noise at the start of a knock. */
  const thud = (at: number, level: number, decay: number, cutoff: number) => {
    const from = Math.round(at * rate), k = 1 - Math.exp((-2 * Math.PI * cutoff) / rate)
    let a = 0, b = 0
    for (let i = 0; i < decay * 8 * rate; i++) {
      a += k * (noise() - a)
      b += k * (a - b)
      out[from + i] += level * b * Math.exp(-i / rate / decay) * Math.min(1, i / (0.0004 * rate))
    }
  }
  const knock = (at: number, level: number, pitch = 1) => {
    ring(at, WOOD.map(([hz, d, a]) => [hz * pitch, d, a]), level)
    thud(at, level * 1.6, 0.008, 3200)
  }
  const note = (at: number, hz: number, level: number, length = 0.32) => ring(at, mallet(hz, length * 0.7), level, 0.002)

  switch (name) {
    case 'move': knock(0, 0.5); break
    case 'capture': knock(0, 0.28, 1.5); knock(0.055, 0.5, 0.88); break
    case 'castle': knock(0, 0.46, 1.06); knock(0.13, 0.5, 0.94); break
    case 'check': knock(0, 0.5); note(0.03, E5, 0.2, 0.22); note(0.12, G5, 0.2, 0.28); break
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
  for (const [delay, gain] of [[0.011, 0.16], [0.019, 0.11], [0.031, 0.08], [0.047, 0.05]]) {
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
