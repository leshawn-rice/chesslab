// The language models ChessLab offers to download for the coach, and which computers they suit.
// Tested with scripts/measure-coach.mjs on 2026-12-28: 120 comments and 16 requests each, on an RTX 3060 and an i7-11700K.

export interface CoachModel {
  id: string
  name: string
  file: string
  bytes: number
  sha256: string
  url: string
  /** The least memory of a graphics card it runs on quickly, in MiB, with room for the screen and other programs. */
  card: number
}
const at = (repo: string, commit: string, file: string) => `https://huggingface.co/google/${repo}/resolve/${commit}/${file}`
/**
 * The app's check let through 103 of 120 comments from both. Read by hand, 12 of those from E4B still said something the facts did not, against 4 from 12B.
 * 12B takes 7.3 GB of the graphics card and about 1.7 s for a comment, E4B 3.1 GB and 0.8 s, or about 6 s on the processor.
 * E2B is smaller still, but only 81 of its comments passed the check and it misread simple requests, so it is not offered.
 */
export const COACH_MODELS: CoachModel[] = [
  { id: 'e4b', name: 'Gemma 4 E4B', file: 'gemma-4-E4B_q4_0-it.gguf', bytes: 5154941280, sha256: '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee', card: 3800, url: at('gemma-4-E4B-it-qat-q4_0-gguf', '4b4a2c1d584be7264f87aac328a1bc739ce81b6c', 'gemma-4-E4B_q4_0-it.gguf') },
  { id: '12b', name: 'Gemma 4 12B', file: 'gemma-4-12b-it-qat-q4_0.gguf', bytes: 6975879296, sha256: '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b', card: 9500, url: at('gemma-4-12B-it-qat-q4_0-gguf', '29d097773436b69ff9feafd636ab4cf873786537', 'gemma-4-12b-it-qat-q4_0.gguf') }
]
export const LICENSE_NAME = 'Apache 2.0'

export interface GraphicsCard { name: string; /** In MiB. */ total: number; free: number }
export interface Computer { cards: GraphicsCard[]; /** Asking for the cards failed, so the driver may not work for the model either. */ unsure?: boolean; /** In bytes. */ memory: number; threads: number }

/** Reads what `llama-server --list-devices` prints, which is the same on every system. */
export const readDevices = (text: string): GraphicsCard[] =>
  [...text.matchAll(/^\s*\w+: (.+) \((\d+) MiB, (\d+) MiB free\)\s*$/gm)].map(([, name, total, free]) => ({ name: name.trim(), total: Number(total), free: Number(free) }))

/** Graphics built into the processor report a share of the computer's own memory as theirs, and are not much faster than the processor. AMD's are the ones called "... Graphics". */
const BUILT_IN = /\bIntel\b(?!.*\bArc\b.*\b[AB]\d{2,3}M?\b)|\b(AMD|Radeon)\b.*\bGraphics\b|\bRadeon(\(TM\))? \d{3}M\b|\b(Qualcomm|Adreno|Mali|Apple|llvmpipe|SwiftShader|Microsoft Basic)\b/i
export const ownCard = (c: Computer): GraphicsCard | null => c.cards.filter((x) => !BUILT_IN.test(x.name)).sort((a, b) => b.total - a.total)[0] ?? null

const GB = 1e9
export type Fit = 'fast' | 'slow' | 'weak'
/** Main memory is a little less than what is on the label, so 8 GB counts from 7. */
const enoughBeside = (c: Computer) => c.memory >= 7 * GB
/** Whether a model can run on the processor. Slower than on a graphics card, and only with room for it in the main memory. */
export const fitsProcessor = (m: CoachModel, c: Computer) => c.memory >= m.bytes + 6 * GB && c.threads >= 4
/** How well a model would run: on the graphics card, on the processor with some patience, or not at all. */
export function fitOf(m: CoachModel, c: Computer): Fit {
  const card = ownCard(c)
  if (card && card.total >= m.card && enoughBeside(c)) return 'fast'
  return m.id === 'e4b' && fitsProcessor(m, c) ? 'slow' : 'weak'
}
/** Why no model on offer runs here, for a computer where that is so. */
export function whyWeak(c: Computer): string {
  const memory = `${Math.round(c.memory / 2 ** 30)} GB of main memory`, card = ownCard(c), least = COACH_MODELS[0]
  if (card && card.total >= least.card) return `Its ${card.name} would do, but it also needs 8 GB of main memory, and there are ${Math.round(c.memory / 2 ** 30)} GB.`
  const has = card ? `the graphics card ${card.name} with ${Math.max(1, Math.round(card.total / 1024))} GB` : 'no separate graphics card that ChessLab recognizes'
  if (c.memory >= least.bytes + 6 * GB) return `It needs a graphics card with 4 GB of its own memory, or a processor that can do at least 4 things at once. This one can do ${c.threads}, and there is ${has}.`
  return `It needs a graphics card with 4 GB of its own memory and 8 GB of main memory${c.threads >= 4 ? ', or 12 GB of main memory without such a card' : ''}. This computer has ${memory} and ${has}.`
}

/** The most careful model that runs quickly here, otherwise the smaller one. */
export const recommended = (models: CoachModel[], c: Computer): CoachModel => [...models].sort((a, b) => b.card - a.card).find((m) => fitOf(m, c) === 'fast') ?? models[0]

export type CoachModelState = 'none' | 'downloading' | 'paused' | 'checking' | 'testing' | 'ready'
export interface CoachModelStatus {
  computer: Computer
  /** The model this is about: the one being set up or already there, otherwise the one to recommend. */
  model: CoachModel
  state: CoachModelState
  done: number
  /** Bytes a second lately, or null when not known yet. */
  speed: number | null
  /** The coach uses it now. */
  on: boolean
  problem: string | null
  /** It runs on the processor alone, because the person chose that. */
  alone: boolean
  /** It did not pass its test, and may do so without the graphics card. */
  tryAlone: boolean
  /** Free room on the disk, or null when not known. */
  disk: number | null
  /** What the coach said in the test, and how many seconds that took. */
  test: { text: string; seconds: number } | null
}
/** Room that has to stay free on the disk besides the download. */
export const DISK_SPARE = 1 * GB
export const tooFull = (s: Pick<CoachModelStatus, 'disk' | 'model' | 'done'>): boolean => s.disk !== null && s.disk < s.model.bytes - s.done + DISK_SPARE
export const gb = (n: number) => `${(n / GB).toFixed(1)} GB`
/** "about 6 minutes", from bytes and speed. */
export function timeLeft(bytes: number, speed: number): string {
  const min = Math.ceil(bytes / speed / 60)
  return min <= 1 ? 'about a minute' : min < 90 ? `about ${min} minutes` : `about ${Math.round(min / 60)} hours`
}
/** An answer slower than this gets in the way of a game. */
export const TOO_SLOW = 20
