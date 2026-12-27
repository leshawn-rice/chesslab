import type { Bot, CustomBot } from './bots'
import type { Course } from './content'
import type { Evaluation } from './review'

export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
export interface GameRecord {
  id: string
  createdAt: string
  updatedAt: string
  botId: string
  botName: string
  botRating: number | null
  playerColor: 'w' | 'b'
  startFen: string
  moves: string[]
  result: '*' | '1-0' | '0-1' | '1/2-1/2'
  ending: string
  /** Starting minutes and increment seconds; null for no clock. */
  clock: { minutes: number; increment: number } | null
  /** Milliseconds left for White and Black. */
  timeLeft: [number, number] | null
  /** Hints or takebacks were used, so the game does not count toward the rating. */
  assisted: boolean
  evals: Evaluation[] | null
}
export interface Progress {
  lessons: Record<string, { step: number; done: boolean }>
  puzzleRating: number
  puzzlesSolved: number
  puzzlesDue: number
}
export interface CoachQuestion { fen: string; played: string; best: string; evalBefore: string; evalAfter: string; reply?: string }
export type Settings = Partial<Record<'theme' | 'board' | 'coachUrl' | 'coachModel' | 'llamaModels' | 'puzzleRating' | 'sound' | 'soundVolume' | 'voiceOn' | 'voice' | 'voiceVolume' | 'voiceSpeed' | 'voiceAuto', string>>

/** What the window may know about AI connections. Keys themselves never leave the main process. */
export interface AiStatus { llamaModels: string[]; keyOrigins: string[]; picked?: string }

/** Every call the window can make, as [arguments, result]. */
export interface ApiMap {
  'content:get': [[], { courses: Course[]; errors: string[] }]
  'bots:list': [[], Bot[]]
  'bots:save': [[CustomBot], Bot[]]
  'bots:delete': [[string], Bot[]]
  'bots:pickProgram': [[], string | null]
  'bots:test': [[CustomBot], { ok: boolean; message: string }]
  'bots:localModels': [[string], string[]]
  'ai:status': [[], AiStatus]
  'ai:pickModel': [[], AiStatus]
  'ai:setKey': [[{ url: string; key: string }], AiStatus]
  'bots:move': [[{ botId: string; rating?: number; startFen: string; moves: string[] }], { uci: string; note?: string }]
  'engine:hint': [[string], Evaluation]
  'engine:review': [[string], Evaluation[]]
  'coach:explain': [[CoachQuestion], string]
  /** One or two sentences as 24 kHz mono samples. Use `say` in the window's audio.ts instead of calling this. */
  'voice:say': [[{ text: string; voice: string; speed: number }], Float32Array]
  'games:list': [[], GameRecord[]]
  'games:save': [[GameRecord], void]
  'games:delete': [[string], void]
  'games:export': [[string], string | null]
  'games:import': [[], { games: GameRecord[]; skipped: number }]
  'puzzles:next': [[{ theme?: string; review?: boolean; skip?: string }], Puzzle | null]
  'puzzles:record': [[{ id: string; solved: boolean }], Progress]
  'lesson:save': [[{ id: string; step: number; done: boolean }], Progress]
  'progress:get': [[], Progress]
  'settings:get': [[], Settings]
  'settings:set': [[keyof Settings, string], Settings]
}
export type Channel = keyof ApiMap
export const CHANNELS: Channel[] = [
  'content:get', 'bots:list', 'bots:save', 'bots:delete', 'bots:pickProgram', 'bots:test', 'bots:localModels', 'bots:move', 'ai:status', 'ai:pickModel', 'ai:setKey',
  'engine:hint', 'engine:review', 'coach:explain', 'voice:say', 'games:list', 'games:save', 'games:delete', 'games:export', 'games:import',
  'puzzles:next', 'puzzles:record', 'lesson:save', 'progress:get', 'settings:get', 'settings:set'
]
export interface Bridge {
  invoke<C extends Channel>(channel: C, ...args: ApiMap[C][0]): Promise<ApiMap[C][1]>
  onReviewProgress(cb: (gameId: string, done: number, total: number) => void): () => void
}
