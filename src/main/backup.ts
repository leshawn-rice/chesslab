// A backup is one JSON file with everything the person has done in ChessLab. API keys are never part of it.
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import type { BackupSummary, GameRecord, Settings } from '@shared/api'
import { goodUsername, PACES } from '@shared/sites'
import { REACH } from '@shared/double'
import { isLocal, LLAMA_CPP, type CustomBot } from '@shared/bots'
import { refOf, repertoireProblem, RepMoveSchema } from '@shared/repertoire'
import { LINK, LONGEST_NAME, LONGEST_PGN, MOST_CHAPTERS } from '@shared/notebook'
import { MOST_REPORTS, ReportSchema } from '@shared/reports'
import { lineProblem, OwnLineSchema } from '@shared/practice'

const FORMAT = 1
const text = z.string().max(100_000)
const when = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)))
const count = z.number().int().min(0)
const flag = z.number().int().min(0).max(1)
const move = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
/** A new setting has to be listed here, or this does not compile. */
const SETTINGS: Record<Exclude<keyof Settings, 'coachAlone' | 'sharing'>, true> = { theme: true, board: true, pieces: true, coordinates: true, motion: true, textSize: true, coachUrl: true, coachModel: true, coachOffer: true, llamaModels: true, puzzleRating: true, playerName: true, placement: true, weekPlan: true, gauntlet: true, tips: true, readyPlaybooks: true, sound: true, soundVolume: true, voiceOn: true, voice: true, voiceVolume: true, voiceSpeed: true, voiceAuto: true, coachVoice: true, coachGame: true, analysis: true, offline: true }

// Loose, so that fields added to games later are kept.
const Game = z.looseObject({
  id: z.string().min(1).max(100), createdAt: when, updatedAt: z.string().max(40), botId: text, botName: text, botRating: z.number().nullable(), playerColor: z.enum(['w', 'b']),
  startFen: z.string().max(120), moves: z.array(move), result: z.enum(['*', '1-0', '0-1', '1/2-1/2']), ending: text,
  clock: z.object({ minutes: z.number().positive(), increment: z.number().min(0) }).nullable(), timeLeft: z.tuple([z.number(), z.number()]).nullable(), assisted: z.boolean(),
  evals: z.array(z.object({ cp: z.number(), mate: z.number().optional(), best: move.nullable(), line: z.array(move).max(20).optional(), shaky: z.number().min(0).max(100).optional() })).nullable(), quality: z.enum(['fast', 'normal', 'deep']).optional(),
  drill: z.looseObject({ id: text, title: text, goal: z.enum(['win', 'draw', 'play']), area: text, brief: text, plan: z.array(text), from: count }).optional(),
  imported: z.looseObject({ site: z.enum(['chesscom', 'lichess', 'pgn']), whiteRating: z.number().nullable(), blackRating: z.number().nullable(), url: z.string().regex(/^https:\/\/(www\.chess\.com|lichess\.org)\//).optional(), pace: z.enum(PACES).optional(), chosen: z.enum(['w', 'b']).optional() }).optional(),
  plan: z.looseObject({ opening: text.optional(), style: text.optional(), says: text }).optional()
}).transform((g) => (g.evals && g.evals.length !== g.moves.length + 1 ? { ...g, evals: null } : g))

const BotBase = { id: z.string().regex(/^custom-[\w-]{1,60}$/), name: z.string().trim().min(1).max(40), blurb: z.string().max(200), badge: z.string().max(2), rating: z.number().int().min(100).max(4000).optional() }
export const CustomBotSchema = z.discriminatedUnion('kind', [
  z.object({ ...BotBase, kind: z.literal('uci'), command: z.string(), args: z.array(z.string()).max(40), moveTimeMs: z.number().int().min(50).max(60000), options: z.record(z.string().regex(/^[^\r\n]+$/), z.string().regex(/^[^\r\n]*$/)) }),
  z.object({ ...BotBase, kind: z.literal('llm'), baseUrl: z.union([z.literal(LLAMA_CPP), z.string().url()]), model: z.string().min(1), temperature: z.number().min(0).max(2) })
])

/** Missing in backups from before reviews adapted. */
const some = z.number().nonnegative().nullable().default(null)
// A stability or difficulty outside the scheduler's range would break every later review.
const adaptive = { stability: z.number().min(0.001).max(1e6).nullable().default(null), difficulty: z.number().min(1).max(10).nullable().default(null), reps: some, lapses: some }
const Account = z.object({
  site: z.enum(['chesscom', 'lichess']), username: z.string().refine(goodUsername), from: z.number().nullable(), through: z.number().nullable(), checkedAt: when.nullable(),
  ratings: z.array(z.object({ pace: z.enum(PACES), rating: z.number(), best: z.number().optional(), games: z.number().optional(), rough: z.boolean().optional() })),
  history: z.array(z.object({ pace: z.enum(PACES), points: z.array(z.tuple([when, z.number()])) }))
})
const Copied = z.object({
  id: z.string().regex(/^rival:[\w-]{1,60}$/), name: z.string().min(1).max(100), site: z.enum(['chesscom', 'lichess', 'pgn']), at: when,
  games: z.array(z.object({ color: z.enum(['w', 'b']), moves: z.array(move).max(REACH), result: z.enum(['*', '1-0', '0-1', '1/2-1/2']), at: when, rating: z.number().nullable() })).max(5000)
})
/** Tables with one record of JSON in each row, and what a good record looks like. */
export const RECORDS = { games: Game, custom_bots: CustomBotSchema, sites: Account, rivals: Copied, reports: ReportSchema }
export type RecordTable = keyof typeof RECORDS

const Lesson = z.object({ lesson_id: text, step: count, done: flag })
const PuzzleState = z.object({ puzzle_id: text, solved: flag, streak: count, due_at: when.nullable(), seen_at: when, ...adaptive })
const Reviewed = z.object({ game_id: text, at: when })
const Answered = z.object({ at: when, kind: z.enum(['puzzle', 'review', 'rush', 'lesson', 'mistake', 'opening']), ref: text, themes: z.string().refine((s) => { try { return z.array(z.string()).safeParse(JSON.parse(s)).success } catch { return false } }), ok: flag, rating: z.number().nullable(), mine: z.number().nullable(), ms: some, hints: some, idea: flag.nullable().default(null), tries: some, shown: flag.nullable().default(null), gap: some })
const CardState = z.object({ id: text, streak: count, due_at: when.nullable(), seen_at: when, ...adaptive })
const Score = z.object({ mode: text, best: count })
const ChapterSchema = z.object({ id: z.string().min(1).max(60), title: z.string().min(1).max(LONGEST_NAME), pgn: z.string().max(LONGEST_PGN), flipped: z.boolean(), link: z.string().regex(LINK) })
const GoodLine = OwnLineSchema.refine((l) => !lineProblem(l))
const id = z.string().min(1).max(60)
/** What a good row looks like in the other tables. Whether it fits the rest of the data is checked in the store. */
export const ROWS = {
  settings: z.object({ key: z.string(), value: text }), lesson_progress: Lesson, puzzle_state: PuzzleState, attempts: Answered, cards: CardState, scores: Score, reviews: Reviewed, own_lines: GoodLine,
  repertoire: z.object({ hard: flag, next: z.string() }).loose().transform((r) => ({ ...r, to: r.next, hard: !!r.hard })).refine((r) => { const m = RepMoveSchema.safeParse(r); return m.success && !repertoireProblem([m.data], []) }),
  collections: z.object({ id, name: id }), collection_puzzles: z.object({ puzzle_id: z.string().min(1).max(20) }), notebooks: z.object({ id, name: z.string().min(1).max(LONGEST_NAME), changed_at: when }),
  chapters: z.object({ flipped: z.unknown() }).loose().transform((c) => ({ ...c, flipped: !!c.flipped })).pipe(ChapterSchema)
}
export const TABLES = ['settings', 'custom_bots', 'games', 'lesson_progress', 'puzzle_state', 'attempts', 'cards', 'scores', 'own_lines', 'repertoire', 'sites', 'collections', 'collection_puzzles', 'notebooks', 'chapters', 'reviews', 'rivals', 'reports'] as const
export type Table = (typeof TABLES)[number]
/** What a damaged row holds can be anything. Bytes are kept as they are, so that the row comes back the same. */
const Cell = z.union([z.string(), z.number(), z.null(), z.object({ base64: z.base64() }), z.object({ integer: z.string().regex(/^-?\d{16,19}$/) })])
export type Cell = z.infer<typeof Cell>

/** Rows as they are in the database, apart from games and bots, which are whole records. */
export const DataSchema = z.object({
  settings: z.record(z.string(), text),
  bots: z.array(z.unknown()),
  games: z.array(Game),
  /** Rows that could not be read when the backup was made, with their cells by column. */
  damaged: z.array(z.object({ table: z.enum(TABLES), cells: z.record(z.string(), Cell) })).default([]),
  lessons: z.array(Lesson),
  puzzles: z.array(PuzzleState),
  /** Missing in backups from before people could add lines. */
  lines: z.array(GoodLine).default([]),
  /** Missing in backups from before there was a repertoire. The lines are used then. */
  repertoire: z.array(RepMoveSchema).refine((all) => new Set(all.map(refOf)).size === all.length && !repertoireProblem(all, all)).optional(),
  /** Missing in backups from before there were collections. */
  collections: z.array(z.object({ id: z.string().min(1).max(60), name: z.string().min(1).max(60), puzzles: z.array(z.string().min(1).max(20)).max(50_000).refine((all) => new Set(all).size === all.length) })).refine((all) => new Set(all.map((c) => c.id)).size === all.length).default([]),
  /** Missing in backups from before there were notebooks. A chapter that cannot be read says so when it is opened. */
  notebooks: z.array(z.object({
    id: z.string().min(1).max(60), name: z.string().min(1).max(LONGEST_NAME), changedAt: when,
    chapters: z.array(ChapterSchema).max(MOST_CHAPTERS)
  })).refine((all) => [all.map((n) => n.id), all.flatMap((n) => n.chapters.map((c) => c.id))].every((ids) => new Set(ids).size === ids.length)).default([]),
  sites: z.array(Account).default([]),
  /** Missing in backups from before it was kept which reviews the person went through. */
  reviews: z.array(Reviewed).refine((all) => new Set(all.map((r) => r.game_id)).size === all.length).default([]),
  /** Missing in backups from before other players could be copied. */
  rivals: z.array(Copied).refine((all) => new Set(all.map((r) => r.id)).size === all.length).default([]),
  /** Missing in backups from before explanations could be reported. */
  reports: z.array(ReportSchema).max(MOST_REPORTS).refine((all) => new Set(all.map((r) => r.id)).size === all.length).default([]),
  attempts: z.array(Answered),
  cards: z.array(CardState),
  scores: z.array(Score)
})
export type BackupData = Omit<z.infer<typeof DataSchema>, 'bots' | 'games'> & { bots: CustomBot[]; games: GameRecord[] }

export const writeBackup = (data: BackupData, at: Date): string => JSON.stringify({ app: 'ChessLab', format: FORMAT, createdAt: at.toISOString(), data })

// A protected backup is the same file, encrypted with a key made from the person's password.
const LOCKED = 2
const bytes = (n?: number) => z.string().regex(/^[A-Za-z0-9+/]+=*$/).transform((s) => Buffer.from(s, 'base64')).refine((b) => !n || b.length === n)
const Locked = z.object({ app: z.literal('ChessLab'), format: z.literal(LOCKED), salt: bytes(16), iv: bytes(12), tag: bytes(16), data: bytes() })
// Slow on purpose, against guessing passwords.
const keyFrom = (password: string, salt: Buffer) => new Promise<Buffer>((done, fail) => scrypt(password.normalize('NFC'), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }, (e, key) => (e ? fail(e) : done(key))))
export async function lockBackup(file: string, password: string): Promise<string> {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', await keyFrom(password, salt), iv)
  const data = Buffer.concat([c.update(file, 'utf8'), c.final()])
  return JSON.stringify({ app: 'ChessLab', format: LOCKED, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') })
}
export const isLocked = (file: string): boolean => { try { const x = JSON.parse(file.replace(/^\uFEFF/, '')); return x?.app === 'ChessLab' && x.format === LOCKED } catch { return false } }
export async function unlockBackup(file: string, password: string): Promise<string> {
  const read = Locked.safeParse(JSON.parse(file.replace(/^\uFEFF/, '')))
  if (!read.success) throw new Error('That backup is damaged, so ChessLab left your data as it is.')
  const { salt, iv, tag, data } = read.data
  const c = createDecipheriv('aes-256-gcm', await keyFrom(password, salt), iv, { authTagLength: 16 })
  c.setAuthTag(tag)
  try { return Buffer.concat([c.update(data), c.final()]).toString('utf8') } catch { throw new Error('That password does not open this backup. If you are sure of it, the file is damaged.') }
}

/** Everything that decides what happens when an engine starts. The same program can do anything with other arguments. */
export const startOf = (b: Extract<CustomBot, { kind: 'uci' }>): string => JSON.stringify([b.command, b.args, Object.entries(b.options).sort(([x], [y]) => (x < y ? -1 : 1))])
/** The bots a backup may bring back: engines only if they start exactly as one that was set up here. */
export const mayReturn = (saved: CustomBot[], trusted: ReadonlySet<string>): CustomBot[] => saved.filter((b) => b.kind !== 'uci' || trusted.has(startOf(b)))
/** Model servers on other computers that are in a backup but not in use here, for the coach or for bots. */
export function newServers(d: Pick<BackupData, 'settings' | 'bots'>, now: Pick<BackupData, 'settings' | 'bots'>): string[] {
  const forBots = (x: Pick<BackupData, 'bots'>) => x.bots.flatMap((b) => (b.kind === 'llm' ? [b.baseUrl] : []))
  const coach = d.settings.coachUrl, known = new Set([now.settings.coachUrl, ...forBots(now)])
  const found = [...(coach && coach !== now.settings.coachUrl ? [coach] : []), ...forBots(d).filter((u) => !known.has(u))].filter((u) => !isLocal(u))
  // Without a name and password, which could make one server look like another.
  return [...new Set(found.map((u) => { try { const { protocol, host, pathname } = new URL(u); return `${protocol}//${host}${pathname}`.slice(0, 200) } catch { return u.slice(0, 200) } }))]
}

/** The settings of a backup as they may come back. Where model files are, and whether the graphics card works, is decided on this computer. Sharing games never comes back by itself. A tip that was closed stays closed. */
export function settingsFrom(saved: Settings, now: Settings): Settings {
  const { llamaModels: _m, coachAlone: _a, sharing: _s, tips: _t, ...rest } = saved
  const tips = [...new Set([saved.tips, now.tips].flatMap((t) => t?.split(',') ?? []).filter(Boolean))].join()
  return { ...rest, ...(tips && { tips }), ...(now.llamaModels && { llamaModels: now.llamaModels }), ...(now.coachAlone && { coachAlone: now.coachAlone }) }
}
/** Names of model files in a backup that have to be chosen again, first those that the coach and the bots use. `here` are the names known on this computer. */
export function modelsToChoose({ settings: saved, bots }: Pick<BackupData, 'settings' | 'bots'>, here: string[]): string[] {
  const used = [...(saved.coachUrl === LLAMA_CPP && saved.coachModel ? [saved.coachModel] : []), ...bots.flatMap((b) => (b.kind === 'llm' && b.baseUrl === LLAMA_CPP ? [b.model] : []))]
  let names: string[] = []
  try { names = Object.keys(z.record(z.string(), z.unknown()).parse(JSON.parse(saved.llamaModels ?? '{}'))) } catch { /* Not worth refusing the backup. */ }
  return [...new Set([...used, ...names])].filter((n) => !here.includes(n)).map((n) => n.slice(0, 100)).slice(0, 10)
}

/** What is left after clearing. Settings about how ChessLab looks and works outlive the progress, and so do the person's bots. */
export function cleared(d: BackupData, what: 'progress' | 'everything', now: Date): BackupData {
  const none = { games: [], damaged: [], lessons: [], puzzles: [], attempts: [], cards: [], scores: [], lines: [], repertoire: [], sites: [], collections: [], notebooks: [], reviews: [], rivals: [], reports: [] }
  if (what === 'everything') return { ...none, settings: {}, bots: [] }
  const { puzzleRating: _p, playerName: _n, weekPlan: _w, gauntlet: _g, placement, ...settings } = d.settings
  // Without its rating, the placement only says that the person has been asked before.
  if (placement) settings.placement = JSON.stringify({ at: now.toISOString(), known: [], missed: [] })
  return { ...none, settings, bots: d.bots, rivals: d.rivals, damaged: d.damaged.filter((x) => x.table === 'custom_bots' || x.table === 'rivals') }
}

/** Checks a whole backup before anything is touched. `isBot` decides whether a saved bot is well formed. */
export function readBackup(file: string, isBot = (b: unknown) => CustomBotSchema.safeParse(b).success): { data: BackupData; summary: Omit<BackupSummary, 'servers'>; /** Damaged bots that were not taken from the file. */ leftOut: number } {
  let raw: { app?: unknown; format?: unknown; createdAt?: unknown; data?: unknown } | null
  try { raw = JSON.parse(file.replace(/^\uFEFF/, '')) } catch { raw = null }
  if (!raw || typeof raw !== 'object' || raw.app !== 'ChessLab') throw new Error('That file is not a ChessLab backup.')
  if (typeof raw.format === 'number' && raw.format > FORMAT) throw new Error('That backup was made by a newer version of ChessLab.')
  const read = DataSchema.safeParse(raw.data)
  if (raw.format !== FORMAT || !read.success || !when.safeParse(raw.createdAt).success || !read.data.bots.every(isBot)) throw new Error('That backup is damaged, so ChessLab left your data as it is.')
  const unique = (ids: string[]) => new Set(ids).size === ids.length
  const d = read.data as BackupData
  if (!unique(d.games.map((g) => g.id)) || !unique(d.lessons.map((l) => l.lesson_id)) || !unique(d.puzzles.map((p) => p.puzzle_id)) || !unique(d.cards.map((c) => c.id)) || !unique(d.sites.map((s) => s.site)) || !unique(d.lines.map((l) => l.id)) || !unique(d.scores.map((s) => s.mode)) || !unique(d.bots.map((b) => b.id))) throw new Error('That backup is damaged, so ChessLab left your data as it is.')
  const settings = Object.fromEntries(Object.entries(d.settings).filter(([k]) => k in SETTINGS))
  return {
    // A later version might accept a row that this one refuses. For a bot or a setting, that could start a program or contact a server without asking.
    data: { ...d, settings, damaged: d.damaged.filter((x) => x.table !== 'custom_bots' && x.table !== 'settings') },
    leftOut: d.damaged.filter((x) => x.table === 'custom_bots').length,
    summary: { createdAt: raw.createdAt as string, games: d.games.length, lessons: d.lessons.filter((l) => l.done).length, puzzles: d.puzzles.filter((p) => p.solved).length }
  }
}

/** Writes a backup and reads it back. It takes the place of an older file only when it can be restored. */
export async function saveBackup(path: string, data: BackupData, now: Date, password?: string): Promise<void> {
  const half = `${path}.part`
  try {
    const plain = writeBackup(data, now)
    writeFileSync(half, password ? await lockBackup(plain, password) : plain)
    const file = readFileSync(half, 'utf8')
    try {
      const back = password ? await unlockBackup(file, password) : file
      if (back !== plain) throw new Error('not the same')
      readBackup(back)
    } catch { throw new Error('The backup could not be read back after it was written, so ChessLab did not keep it. Your data was not changed.') }
    renameSync(half, path)
  } catch (e) { rmSync(half, { force: true }); throw e }
}
