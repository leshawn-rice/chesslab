// Everything ChessLab plays: short sounds, and the coach's voice.
//   playSound('correct')      a sound
//   say('Nf3 wins a pawn.')   reads any lesson or coach text aloud, chess notation included
//   stopSpeaking()            silence
import { useSyncExternalStore } from 'react'
import type { Settings } from '@shared/api'
import { DEFAULT_VOICE, sentences, speakable, VOICES } from '@shared/speech'
import { synthesize, type SoundName } from '@shared/sounds'
import { api } from './api'

const VOICE_RATE = 24000
/** Seconds of quiet between sentences. */
const GAP = 0.22

/** The saved choices with their defaults filled in. */
export const audioSettings = (s: Settings) => ({
  sound: s.sound !== 'off',
  soundVolume: Number(s.soundVolume ?? 70),
  voiceOn: s.voiceOn !== 'off',
  voice: VOICES.some((v) => v.id === s.voice) ? s.voice! : DEFAULT_VOICE,
  voiceVolume: Number(s.voiceVolume ?? 90),
  voiceSpeed: Number(s.voiceSpeed ?? 1),
  voiceAuto: s.voiceAuto === 'on'
})
let now = audioSettings({})

let ctx: AudioContext | null = null
let soundGain: GainNode, voiceGain: GainNode
function context(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext()
    soundGain = ctx.createGain()
    voiceGain = ctx.createGain()
    soundGain.connect(ctx.destination)
    voiceGain.connect(ctx.destination)
    setVolumes()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}
// Hearing is not linear, so the slider is squared.
const level = (percent: number) => (Math.min(100, Math.max(0, percent)) / 100) ** 2
function setVolumes() {
  if (!ctx) return
  soundGain.gain.value = level(now.soundVolume)
  voiceGain.gain.value = level(now.voiceVolume)
}
/** Called whenever settings change. */
export function applyAudioSettings(s: Settings): void {
  now = audioSettings(s)
  setVolumes()
  if (!now.voiceOn) stopSpeaking()
}

const KNOCKS = new Set<SoundName>(['move', 'capture', 'castle'])
const buffers = new Map<SoundName, AudioBuffer>()
/** `delay` in seconds leaves room for the knock of the move that caused the sound. */
export function playSound(name: SoundName, delay = 0): void {
  if (!now.sound || !now.soundVolume) return
  const c = context()
  let b = buffers.get(name)
  if (!b) {
    const data = synthesize(name, c.sampleRate)
    b = c.createBuffer(1, data.length, c.sampleRate)
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
    buffers.set(name, b)
  }
  const n = c.createBufferSource()
  n.buffer = b
  // No two real knocks are quite the same.
  if (KNOCKS.has(name)) n.playbackRate.value = 0.98 + Math.random() * 0.04
  n.connect(soundGain)
  n.start(c.currentTime + delay)
}

export interface Speaking { text: string; state: 'loading' | 'playing' }
let speaking: Speaking | null = null
let error: { text: string; message: string } | null = null
let run = 0
/** Whether anything has been read aloud since ChessLab opened. */
let used = false
/** Settles when what is being said ends or stops. */
let ending: Promise<void> = Promise.resolve()
let nodes: AudioBufferSourceNode[] = []
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useSpeaking = () => useSyncExternalStore(subscribe, () => speaking)
export const isSpeaking = (text: string) => speaking?.text === text
export const useSpeechError = () => useSyncExternalStore(subscribe, () => error)

export function stopSpeaking(): void {
  run++
  for (const n of nodes) { n.onended = null; n.stop() }
  nodes = []
  if (speaking) { speaking = null; tell() }
}

/**
 * Reads text aloud, stopping anything already being read. Resolves when it ends or is stopped. Passages in a list are cut separately, so each can be prepared on its own.
 * With `after`, it waits for what is being read, and is dropped if that is stopped.
 */
export async function say(passages: string | string[], options: { voice?: string; after?: boolean } = {}): Promise<void> {
  if (!now.voiceOn) return
  used = true
  const list = [passages].flat()
  const text = list.join(' ')
  const parts = list.flatMap((p) => sentences(speakable(p)))
  if (!options.after) stopSpeaking()
  if (!parts.length) return
  const mine = run
  if (options.after && speaking) {
    await ending
    if (mine !== run) return
  }
  let end = () => {}
  ending = new Promise((r) => (end = r))
  try { await read(text, parts, options.voice ?? now.voice, mine) } finally { end() }
}

/**
 * Gets text ready to be read aloud, most urgent first, so that it starts at once. Replaces what was being prepared before.
 * `later` holds passages of which only the first sentence is needed for a quick start. Does nothing for people who do not listen.
 */
export function prepare(soon: string[], later: string[] = []): void {
  if (!now.voiceOn || !(now.voiceAuto || used)) return
  const cut = (t: string) => sentences(speakable(t))
  // The next thing's first sentence comes before the rest of this one, which is not needed until its own first sentence ends.
  const [one, ...rest] = soon.flatMap(cut)
  const next = later[0] ? cut(later[0])[0] : ''
  const parts = [one, next, ...rest, ...later.map((t) => cut(t)[0]).filter(Boolean), ...later.flatMap((t) => cut(t).slice(1))]
  void api('voice:prepare', { parts: [...new Set(parts)].filter(Boolean), voice: now.voice, speed: now.voiceSpeed }).catch(() => undefined)
}

async function read(text: string, parts: string[], voice: string, mine: number): Promise<void> {
  const c = context()
  speaking = { text, state: 'loading' }
  error = null
  tell()
  const { voiceSpeed: speed } = now
  try {
    let next = api('voice:say', { text: parts[0], voice, speed })
    let at = 0
    for (let i = 0; i < parts.length; i++) {
      const wave = await next
      if (mine !== run) return
      // The following part is made while this one plays.
      if (i + 1 < parts.length) { next = api('voice:say', { text: parts[i + 1], voice, speed }); next.catch(() => undefined) }
      if (!wave.length) continue
      const b = c.createBuffer(1, wave.length, VOICE_RATE)
      b.copyToChannel(wave as Float32Array<ArrayBuffer>, 0)
      const n = c.createBufferSource()
      n.buffer = b
      n.connect(voiceGain)
      at = Math.max(at + GAP, c.currentTime + 0.02)
      n.start(at)
      at += b.duration
      nodes.push(n)
      if (speaking?.state === 'loading') { speaking = { text, state: 'playing' }; tell() }
      // Wait until shortly before the end, so a stop takes effect and little is prepared for nothing.
      await new Promise((r) => setTimeout(r, Math.max(0, (at - c.currentTime - 0.6) * 1000)))
      if (mine !== run) return
    }
    await new Promise((r) => setTimeout(r, Math.max(0, (at - c.currentTime) * 1000)))
  } catch (e) {
    if (mine === run) error = { text, message: (e as Error).message }
  }
  if (mine !== run) return
  nodes = []
  speaking = null
  tell()
}
