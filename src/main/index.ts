import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, extname, join, sep } from 'node:path'
import { Chess } from 'chess.js'
import { app, BrowserWindow, dialog, ipcMain, Menu, net, powerSaveBlocker, protocol, safeStorage, session, shell } from 'electron'
import { z } from 'zod'
import { TableDownload } from './table-download'
import { CoachModelSetup } from './coach-model'
import { newerVersions, RELEASES } from './updates'
import { ModelDownload } from './model-download'
import { Tablebase } from './tablebase'
import { BUDGETS, GOALS, type WeekGoal } from '@shared/week'
import { CHANNELS, type AiStatus, type ApiMap, type BackupSummary, type Channel, type GameRecord, type Puzzle, type RivalMade } from '@shared/api'
import { BUILT_IN_BOTS, canUseModel, coachPrompt, isLocal, LLAMA_CPP, type Bot, type CustomBot } from '@shared/bots'
import { answerFor, answerHolds, answerPrompt, askedAbout, plainAnswer, settled, whole } from '@shared/answers'
import { answerNow, asksHere, judgment } from '@shared/ask'
import { NewReportSchema, type Said, type SaidBy } from '@shared/reports'
import { aboutChess, fitsLesson, fromLessons, NOTHING_CHECKED, tied } from '@shared/general'
import { lessonOf, settle, type Lesson } from '@shared/lesson-of'
import { afterLead, closing, commentPrompt, leadOf, leftOpening, momentOf, plainRest, STOCK_LINES, staysOnFacts, tidy, worthWords, type CoachQuestionAsked, type CoachView, type Moment } from '@shared/coach'
import { weigh } from '@shared/calculate'
import { isReady, readyChapters, readyHead, readyNotebook } from '@shared/playbooks'
import { chapterFromPgn, chapterToPgn, LINK, LONGEST_NAME, LONGEST_PGN, MOST_CHAPTERS, type Draft } from '@shared/notebook'
import { asGood, COLLECTIONS, fits, PUZZLE_OPENINGS, type PuzzleChoice } from '@shared/puzzles'
import { bookView, openingChoices, planPrompt, readPlan, type OpeningChoice } from '@shared/plan'
import type { PracticeContent } from '@shared/practice'
import { RepMoveSchema, treeOfMoves } from '@shared/repertoire'
import { treeToPgn } from '@shared/tree'
import { PlacementSchema } from '@shared/placement'
import { readText, splitPgn, toPgn } from '@shared/pgn'
import { pickUsual, usualMovesAt } from '@shared/book'
import { byColor, ideasOf, list } from '@shared/facts'
import { gameTopic, plainQuestion } from '@shared/game-answers'
import { compareMoves, goOn, meaning, pastMove } from '@shared/talk'
import { rivalBot, timesOf, type Rival } from '@shared/double'
import { fetchRival, makeRival, playersIn, readApart } from './rivals'
import { problemWith, START_FEN } from '@shared/position'
import { hasLines, qualityOf, type Evaluation } from '@shared/review'
import { cleared, CustomBotSchema, isLocked, mayReturn, modelsToChoose, newServers, readBackup, saveBackup, settingsFrom, startOf, unlockBackup, type BackupData } from './backup'
import { BotManager } from './bot-manager'
import { RANK } from './uci'
import { loadCourses, loadKnowledge, loadPlaybooks, loadPractice, loadPuzzles } from './content'
import { LLAMA_PROGRAM, LlamaServer } from './llama'
import { MaiaProcess } from './maia-process'
import { openStockfish } from './stockfish-process'
import { Trainer } from './practice'
import { Sharer } from './share'
import { SHARE_SERVER } from '@shared/share'
import { GAUNTLET, gauntletReport } from '@shared/gauntlet'
import { Keys } from './keys'
import { chat, listModels, llmAccess } from './llm'
import { ChessSites, importGames, undoImport } from './chess-sites'
import { asidePath, openStore, setAside } from './open-store'
import { Store } from './store'
import { DEFAULT_VOICE, sentences, speakable, VOICES } from '@shared/speech'
import { VoiceEngine } from './voice'

// Tests run against their own profile. The app started from its source, or from a copy made for tests, has a folder of its own too, so that trying something never changes the data of the installed one.
const ownFolder = process.env.CHESSLAB_USER_DATA || (app.isPackaged && !existsSync(join(process.resourcesPath, 'testable-copy')) ? '' : join(app.getPath('appData'), 'ChessLab Dev'))
if (ownFolder) {
  mkdirSync(ownFolder, { recursive: true })
  app.setPath('userData', ownFolder)
}
const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

let win: BrowserWindow | null = null
let store: Store
let bots: BotManager
let maia: MaiaProcess
let llama: LlamaServer
let trainer: Trainer
let voice: VoiceEngine
const reviews = new Map<string, Promise<Evaluation[]>>()
const awaited = new Set<string>()
const quality = () => qualityOf(store.settings().analysis)
const look = (fen: string) => bots.look(fen, quality())
let puzzles: Puzzle[] | null = null
/** Programs chosen in the file dialog. The window cannot name any other program to run. */
const picked = new Set<string>()
/** Ways to start an engine that the person set up or agreed to: program, arguments and options together. */
const trusted = new Set<string>()

const resource = (...p: string[]) => join(app.isPackaged ? process.resourcesPath : app.getAppPath(), ...p)
const unpacked = (...p: string[]) => join(app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'), ...p)
let practice: PracticeContent | null = null
function lazy<T>(make: () => T) { let it: T | null = null; return Object.assign(() => (it ??= make()), { reset: () => { it = null } }) }
const practiceContent = () => (practice ??= loadPractice(resource('content')))
let choices: OpeningChoice[] | null = null
const openings = () => (choices ??= openingChoices(practiceContent()))
const playbooks = lazy(() => {
  const { playbooks, errors } = loadPlaybooks(resource('content'))
  for (const e of errors) console.error('A ready-made playbook is broken:', e)
  return playbooks
})
const readyLines = lazy(() => playbooks().flatMap(readyChapters))
const readyBook = (id: string) => (isReady(id) ? playbooks().find((b) => readyHead(b).id === id) : undefined)
const allPuzzles = () => (puzzles ??= loadPuzzles(resource('content')))

const FIELDS: Record<string, string> = { name: 'The name', rating: 'The rating', moveTimeMs: 'The thinking time', model: 'The model', baseUrl: 'The server address', options: 'The engine options', args: 'The arguments' }
/** A form mistake in plain words. */
function explain(issue: z.core.$ZodIssue): string {
  const field = FIELDS[String(issue.path[0])] ?? 'Something in the form'
  if (issue.code === 'too_small' && issue.origin === 'string') return `${field} is missing.`
  if (issue.code === 'too_small') return `${field} is too low. The lowest allowed is ${issue.minimum}.`
  if (issue.code === 'too_big') return `${field} is too high. The highest allowed is ${issue.maximum}.`
  return `${field} is not valid.`
}

function savedModels(): Record<string, string> {
  try { return z.record(z.string(), z.string()).parse(JSON.parse(store.settings().llamaModels ?? '{}')) } catch { return {} }
}
/** Model files by name: those the person chose, and any in the project's own local-ai folder. */
function modelFiles(): Record<string, string> {
  const dir = resource('local-ai')
  const found = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.gguf') && !f.startsWith('mmproj')) : []
  return { ...Object.fromEntries(found.map((f) => [f, join(dir, f)])), ...savedModels(), ...coachSetup().files() }
}
const aiStatus = (): AiStatus => ({ llamaModels: Object.keys(modelFiles()).sort((a, b) => Number(b.startsWith('gemma')) - Number(a.startsWith('gemma')) || a.localeCompare(b)), keyOrigins: store.keyOrigins() })

async function checkBot(input: unknown): Promise<CustomBot> {
  const read = CustomBotSchema.safeParse(input)
  if (!read.success) throw new Error(explain(read.error.issues[0]))
  const bot = read.data as CustomBot
  if (bot.kind === 'uci') {
    const saved = store.customBots().some((b) => b.kind === 'uci' && b.command === bot.command)
    if (!saved && !picked.has(bot.command)) throw new Error('Choose the engine program with the Browse button.')
    if (!existsSync(bot.command)) throw new Error('That program no longer exists.')
    // The person agrees to the program outside the window, and again when it would start in another way: arguments can make a program do anything.
    const extra = [...bot.args, ...Object.entries(bot.options).map(([k, v]) => `${k} = ${v}`)]
    if (!trusted.has(startOf(bot)) && !store.customBots().some((b) => b.kind === 'uci' && startOf(b) === startOf(bot))) {
      const { response } = await dialog.showMessageBox(win!, { type: 'question', title: 'ChessLab', message: `Do you trust ${basename(bot.command)}?`, detail: `${bot.command}\n\nChessLab will start this program with full access: it can read, change and send your files, like any program you run. ChessLab does not check or limit it.${extra.length ? '\n\nIt starts with these arguments and options:\n' : ''}${extra.join('\n').slice(0, 2000)}${extra.join('\n').length > 2000 ? '\n(and more that does not fit here)' : ''}`, buttons: ['Trust and use it', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true })
      if (response !== 0) throw new Error('The engine was not changed.')
    }
    trusted.add(startOf(bot))
  }
  return bot
}

const OFFLINE = 'Internet is off under Privacy in Settings.'
/** While ChessLab closes, the settings can no longer be read, and requests that still come in then must not fail on that. */
let quitting = false
const offline = () => quitting || store.settings().offline === 'on'
/** The coach's model, or an error saying how to get one. */
function coachModel(): { url: string; model: string } {
  const { coachUrl: url, coachModel: model } = store.settings()
  if (url && model && !canUseModel(store.settings())) throw new Error(OFFLINE)
  if (!url || !model) throw new Error('Choose a model in Settings, under Coach, first.')
  return { url, model }
}
/** The last move of a view, with Stockfish's opinion before and after it. */
async function moment(view: CoachView) {
  const g = new Chess(view.startFen)
  for (const m of view.moves.slice(0, -1)) g.move(m)
  const before = g.fen()
  g.move(view.moves.at(-1)!)
  const [was, now] = view.evals ?? await Promise.all([look(before), look(g.fen())])
  const m = momentOf(view, was, now)
  const opening = view.opening && openings().find((o) => o.name === view.opening)
  return { m: opening ? { ...m, book: bookView(opening, before, view.moves.at(-1)!) } : m, now }
}

/** What the person can learn from their own move. In a game, small slips pass without a lesson. */
const taught = (m: Moment, v: CoachView): Lesson | null => (v.color && v.color !== m.color) || (!v.evals && m.verdict === 'inaccuracy') ? null : lessonOf(m, v)
/** "Wins a pawn" is looked at once more from the other side, because the first look can miss the best defense. */
const sure = async (l: Lesson | null) => (l?.claim ? settle(l, await bots.look(l.claim.fen, 'fast').catch(() => null)) : l)

/** The voice the coach speaks with, or null when it is silent. */
function speech(): { voice: string; speed: number } | null {
  const s = store.settings()
  return s.voiceOn === 'off' || s.coachVoice === 'off' ? null : { voice: VOICES.some((v) => v.id === s.voice) ? s.voice! : DEFAULT_VOICE, speed: Number(s.voiceSpeed ?? 1) }
}
/** Makes speech before the window asks for it. Resolves when the first sentence is ready. */
function voiceFor(text: string, ahead: boolean): Promise<unknown> {
  const how = speech()
  // The window asks for the later sentences itself, while the first one plays.
  const made = how ? sentences(speakable(text)).slice(0, ahead ? undefined : 1).map((p) => voice.say(p, how.voice, how.speed, ahead).catch(() => undefined)) : []
  return Promise.resolve(made[0])
}
/** Holds text for a moment, so that it appears together with its voice. */
const withVoice = async (text: string) => { await Promise.race([voiceFor(text, false), new Promise((r) => setTimeout(r, 500))]); return text }
function speakEarly(ahead: boolean, fits: (text: string) => boolean = () => true): (soFar: string) => void {
  let begun = false
  return (soFar) => {
    const [first, more] = begun ? [] : sentences(speakable(soFar))
    if (!more) return
    begun = true
    const how = speech()
    if (how && fits(soFar)) voice.say(first, how.voice, how.speed, ahead).catch(() => undefined)
  }
}

/** How comments open that were begun. Kept, because more lines may be ready by the time the rest of a comment is written. */
const begun = new Map<string, string>()
function withLead(m: Moment, view: CoachView): CoachView {
  const key = JSON.stringify([view.seed, view.startFen, view.moves, m.label]), how = speech()
  let lead = begun.get(key)
  if (!lead) {
    lead = leadOf(m, view, how ? (line) => voice.has(line, how.voice, how.speed) : undefined)
    if (begun.size >= 400) begun.delete(begun.keys().next().value!)
    begun.set(key, lead)
  }
  return { ...view, lead }
}

/** The comment being written. A newer one stops it, because a local model writes one at a time. */
let writing: { key: string; stop: AbortController; text: Promise<Said | null> } | null = null
/** Finished comments, so that going back is instant. */
const written = new Map<string, Said>()
const commentKey = ({ evals: _, ...view }: CoachView) => JSON.stringify([store.settings().coachUrl, store.settings().coachModel, view.startFen, view.moves, view.color, view.playing, view.colors, view.opening])
/** The rest of a comment in the model's words, or null when something newer took over. */
function write(asked: CoachView, ahead: boolean): Promise<Said | null> {
  const { url, model } = coachModel()
  const key = commentKey(asked)
  const done = written.get(key)
  if (done !== undefined) return Promise.resolve(done)
  if (writing?.key === key) return writing.text
  writing?.stop.abort()
  const stop = new AbortController()
  const work = async () => {
    try {
      const { m } = await moment(asked), view = withLead(m, asked)
      if (stop.signal.aborted) return null
      let rest: Said = { text: plainRest(m, view), by: 'checked' }
      if (worthWords(m)) {
        const start = leftOpening(m, view)
        const early = speakEarly(ahead, (t) => staysOnFacts(t, m, view))
        const lead = leadOf(m, view)
        // A second try often works. After that the facts are used without the model.
        for (const heat of [0.3, 0.6]) {
          const text = afterLead(byColor(tidy(await chat(url, model, commentPrompt(m, view), heat, 60000, stop.signal, (t) => early(start + afterLead(byColor(tidy(t), view), lead)))), view), lead)
          if (stop.signal.aborted) return null
          if (text && staysOnFacts(text, m, view)) { rest = { text: [start + text, closing(m, view)].filter(Boolean).join(' '), by: 'worded', model }; break }
        }
      }
      if (stop.signal.aborted) return null
      if (written.size >= 400) written.delete(written.keys().next().value!)
      written.set(key, rest)
      return rest
    } catch (e) {
      if (stop.signal.aborted) return null
      throw e
    } finally { if (writing === mine) writing = null }
  }
  const mine: NonNullable<typeof writing> = (writing = { key, stop, text: Promise.resolve().then(work) })
  return mine.text
}
let aim = 0

const listBots = (): Bot[] => [...BUILT_IN_BOTS, ...GAUNTLET, ...store.rivals().map(rivalBot), ...store.customBots()]
/** Games from a file, until the person has said whom to copy. */
let unpicked: GameRecord[] = []
function addRival(rival: Rival, problem?: string): RivalMade {
  store.saveRival(rival)
  return { id: rival.id, bots: listBots(), ...(problem ? { problem } : {}) }
}
function findBot(id: string): Bot {
  const bot = listBots().find((b) => b.id === id)
  if (!bot) throw new Error('That bot no longer exists.')
  return bot
}

/** The backup waiting for the person's yes, and the data it replaced. */
let opened: BackupData | null = null
let replaced: { data: BackupData; by: 'restore' | 'progress' | 'everything' } | null = null
let damagedBots = 0
/** A protected backup that still needs its password. */
let lockedFile: string | null = null
/** Checks a backup, keeps it ready, and says what is in it. */
function show(file: string): BackupSummary {
  const { data, summary, leftOut } = readBackup(file)
  opened = data
  damagedBots = leftOut
  lockedFile = null
  return { ...summary, servers: newServers(data, store.dump()) }
}
const JSON_FILE = [{ name: 'ChessLab backup', extensions: ['json'] }]
/** Saves what is there now before it is replaced or cleared. */
async function keepCopy(before: 'restore' | 'reset' | 'undo'): Promise<{ old: BackupData; copy: string }> {
  const now = new Date()
  const old = store.dump()
  const dir = join(app.getPath('userData'), 'backups')
  mkdirSync(dir, { recursive: true })
  const copy = join(dir, `before-${before}-${now.toISOString().replace(/[:.]/g, '-')}.json`)
  await saveBackup(copy, old, now)
  return { old, copy }
}
/** Swaps all data for other data. Returns the engine bots and model files left out, because a file must not decide what runs, or how. */
function swapData(d: BackupData): { bots: string[]; models: string[] } {
  sharer.cancel()
  for (const b of store.customBots()) { bots.forget(b.id); if (b.kind === 'uci') { picked.add(b.command); trusted.add(startOf(b)) } }
  const allowed = mayReturn(d.bots, trusted)
  const models = modelsToChoose(d, Object.keys(modelFiles()))
  store.load({ ...d, bots: allowed, settings: settingsFrom(d.settings, store.settings()) as BackupData['settings'] })
  trainer = new Trainer(store, allPuzzles)
  win?.setTitleBarOverlay(titleBar())
  return { bots: d.bots.filter((b) => !allowed.includes(b)).map((b) => b.name), models }
}

/** Characters or bytes. */
const LARGEST_IMPORT = 50_000_000
// Tests answer for the chess sites themselves, and only when the app is not installed.
const testHost = app.isPackaged ? undefined : process.env.CHESSLAB_SITES
const chessSites = new ChessSites(() => store, (url, init) => net.fetch(url, init), testHost ? { chesscom: `${testHost}/chesscom`, lichess: `${testHost}/lichess` } : undefined)
/** The tables for 5 pieces, which are downloaded only when asked for. */
const tableFolder = () => join(app.getPath('userData'), 'tablebases')
const tablebase = lazy(() => new Tablebase([resource('content', 'tablebases'), tableFolder()]))
const tableDownload = lazy(() => new TableDownload(tableFolder(), (url, init) => net.fetch(url, init), testHost && `${testHost}/tables`))
const llamaProgram = () => (app.isPackaged ? resource('llama', LLAMA_PROGRAM) : resource('vendor', 'llama', LLAMA_PROGRAM))
const modelFolder = () => join(app.getPath('userData'), 'models')
let awake: number | null = null
/** The coach's own model, which is downloaded only when asked for. */
const coachSetup = lazy(() => new CoachModelSetup({
  program: llamaProgram(),
  folder: modelFolder(),
  download: new ModelDownload(modelFolder(), (url, init) => net.fetch(url, init)),
  tryOut: tryCoach,
  alone: () => ({ on: true, off: false })[store.settings().coachAlone ?? ''],
  setAlone: (on) => { store.setSetting('coachAlone', on === undefined ? '' : on ? 'on' : 'off') },
  inUse: () => (store.settings().coachUrl === LLAMA_CPP ? store.settings().coachModel : undefined),
  forbidden: () => (offline() ? OFFLINE : null),
  turnOn: (file) => { if (quitting) return; store.setSetting('coachUrl', LLAMA_CPP); store.setSetting('coachModel', file) },
  turnOff: async (file) => {
    llama.stop()
    if (store.settings().coachUrl === LLAMA_CPP && store.settings().coachModel === file) store.setSetting('coachModel', '')
  },
  busy: (on) => {
    if (awake !== null) powerSaveBlocker.stop(awake)
    awake = on ? powerSaveBlocker.start('prevent-app-suspension') : null
  }
}, testHost && process.env.CHESSLAB_MODELS ? JSON.parse(process.env.CHESSLAB_MODELS) : undefined))
/** Well-known mistakes: allowing the scholar's mate, and giving a knight away. */
const TRIALS: CoachView[] = [
  { startFen: START_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'], color: 'b', playing: false },
  { startFen: START_FEN, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5'], color: 'w', playing: false }
]
/** A comment in the model's own words that passed the usual check, or null after six tries. The time is that of the first answer, without loading the model. */
async function tryCoach(file: string): Promise<{ text: string; seconds: number } | null> {
  await llmAccess.llama(file)
  let seconds = 0
  for (const view of TRIALS) {
    const { m } = await moment(view)
    const lead = leadOf(m, view)
    for (const heat of [0.3, 0.6, 0.6]) {
      const began = Date.now()
      const text = afterLead(tidy(await chat(LLAMA_CPP, file, commentPrompt(m, view), heat, 180000)), lead)
      seconds ||= (Date.now() - began) / 1000
      if (text && staysOnFacts(text, m, view)) return { text: `${lead} ${text}`, seconds }
    }
  }
  return null
}
/** The newest version found by the last check. */
let newest: string | null = null
let checking: AbortController | null = null
/** Does nothing unless the person turned sharing on. */
const sharer = new Sharer({ store: () => store, server: testHost ? { url: `${testHost}/v1/games`, months: 12 } : SHARE_SERVER, app: app.getVersion(), net: (url, init) => net.fetch(url, init), offline })
const share = () => { if (!quitting) void sharer.tick().then((soon) => { if (soon) setTimeout(share, soon + 1000).unref() }).catch((e) => { if (!quitting) console.error('Games could not be shared:', e) }) }
const SiteWant = z.object({ site: z.enum(['chesscom', 'lichess']), username: z.string(), days: z.number().int().min(1).max(3660) })
/** The games in these texts, or in files the person picks when there are none. Null when they picked nothing. */
async function pgnsFrom(texts?: string[]): Promise<string[] | null> {
  if (!texts) {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'PGN chess games', extensions: ['pgn', 'txt'] }], properties: ['openFile', 'multiSelections'] })
    if (r.canceled || !r.filePaths.length) return null
    if (r.filePaths.reduce((n, f) => n + statSync(f).size, 0) > LARGEST_IMPORT) throw new Error('That is too much at once. Import at most 50 MB at a time.')
    texts = r.filePaths.map((f) => readText(readFileSync(f)))
  }
  const list = z.array(z.string()).min(1).max(200).parse(texts)
  if (list.reduce((n, t) => n + t.length, 0) > LARGEST_IMPORT) throw new Error('That is too much at once. Import at most 50 MB at a time.')
  return list.flatMap(splitPgn)
}
const onImport = (done: number, total: number | null) => win?.webContents.send('import-progress', done, total)

const content = lazy(() => loadCourses(resource('content')))
/** What the coach may say about chess in general, and the names of the lessons it comes from. */
const knowledge = lazy(() => loadKnowledge(resource('content'), content().courses).entries)
const lessonTitle = (id: string) => content().courses.flatMap((c) => c.lessons).find((l) => l.id === id)?.title ?? 'the lesson'

type Handlers = { [C in Channel]: (...args: ApiMap[C][0]) => ApiMap[C][1] | Promise<ApiMap[C][1]> }
/** Answers a question to the coach. `failed` hears why its language model did not answer, or null once it did. */
async function answerQuestion(q: CoachQuestionAsked, failed: (e: Error | null) => void): Promise<ApiMap['coach:ask'][1]> {
  const { coachUrl: url, coachModel: model } = store.settings()
  // Questions come before the comment being written.
  writing?.stop.abort()
  aim++
  const g = new Chess(q.startFen)
  for (const m of q.moves) g.move(m)
  let asked: CoachQuestionAsked = { ...q, question: q.question.slice(0, 500), aim: undefined }
  const tools = { look, among: (fen: string, moves: string[]) => bots.among(fen, moves), several: (fen: string) => bots.several(fen) }
  // Most questions need no model.
  const checked = fromLessons(asked.question, knowledge())
  const lesson = async () => ({ text: await withVoice(checked!.text), by: 'checked' as const, lesson: { id: checked!.lesson, title: lessonTitle(checked!.lesson) } })
  if (checked && (aboutChess(asked.question) || fitsLesson(asked.question, knowledge())) && !await asksHere(asked)) return lesson()
  // "Why?" and "why not my knight?" get their meaning from the board and from what was said before.
  const meant = q.game && gameTopic(plainQuestion(asked.question.replace(/’/g, "'"), q.game.names), q.game.result !== '*') ? null : await meaning(asked, url && model && canUseModel(store.settings()) ? (m) => chat(url, model, m, 0, 30000).catch((e) => { failed(e); throw e }) : null)
  // The move an answer was about can be further on in the game than the position on the board.
  if (meant?.aim && q.game && meant.aim > q.moves.length) {
    q = { ...q, moves: q.game.moves.slice(0, meant.aim), evals: undefined }
    asked = { ...asked, moves: q.moves, evals: undefined }
    for (const m of q.moves.slice(g.history().length)) g.move(m)
  }
  const compared = meant?.moves.length ? await compareMoves(asked, meant.moves, tools) : null
  if (compared) return { text: await withVoice(compared), by: 'checked' }
  if (meant) asked = { ...asked, aim: meant.aim, question: meant.question ?? asked.question }
  const own = await answerNow(asked, { ...tools, known: () => !!checked })
  if (own) return { text: await withVoice(own), by: 'checked', about: pastMove(asked, own) }
  if (checked && !tied(asked.question)) return lesson()
  const now = await look(g.fen())
  const n = askedAbout(asked)
  // A review's own scores belong to its last move only.
  const last = n ? (await moment(n === q.moves.length ? q : { ...q, moves: q.moves.slice(0, n), evals: undefined })).m : null
  const a = answerFor(asked, q.evals?.[1] ?? now, last)
  // Someone who asks why a move of theirs was bad also gets something to take along.
  const next = last && !a.general && /\b(why|bad|wrong|mistake|blunder|inaccura\w*|explain|better)\b/i.test(asked.question) ? taught(last, { ...asked, evals: undefined })?.next : undefined
  const say = async (text: string, by: SaidBy = 'checked') => {
    const more = last && !a.general ? await goOn(asked, text, n, look) : text
    if (more !== text) return { by: 'checked' as const, about: n, text: await withVoice(more) }
    return { by, about: a.general ? undefined : pastMove(asked, text), ...(by !== 'checked' ? { model: model! } : {}), ...(by === 'worded' ? { facts: [a.start, ...a.facts, a.danger].filter(Boolean) } : {}), text: await withVoice(next ? `${text} Next time: ${next.charAt(0).toLowerCase()}${next.slice(1)}` : text) }
  }
  // The model would only guess.
  const open = a.general ? null : await judgment(asked, look)
  if (open) return say(`${open} ${plainAnswer(a).replace(/^I have no checked answer to that\. /, '')}`)
  if (settled(a) || !url || !model || !canUseModel(store.settings())) return say(plainAnswer(a))
  for (const heat of [0.3, 0.6]) {
    let reply: string
    // The answer without the model is ready, so a model that fails or takes too long only gets a note.
    try { reply = await chat(url, model, answerPrompt(asked, a), heat, 90000) } catch (e) { failed(e as Error); return say(plainAnswer(a)) }
    failed(null)
    const text = afterLead(a.general ? tidy(reply) : byColor(tidy(reply), asked), a.start)
    if (text && answerHolds(text, asked, a)) return a.general ? say(`${NOTHING_CHECKED} The language model says this, and it may be wrong: ${whole(a, text)}`, 'unchecked') : say(whole(a, text), 'worded')
  }
  return say(plainAnswer(a))
}

const handlers: Handlers = {
  'content:get': () => content(),
  'bots:list': listBots,
  'bots:save': async (input) => {
    const bot = await checkBot(input)
    store.saveBot(bot)
    bots.forget(bot.id)
    return listBots()
  },
  'bots:delete': (id) => {
    bots.forget(id)
    store.deleteBot(id)
    return listBots()
  },
  'bots:pickProgram': async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a UCI chess engine', filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe'] }] : [], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    picked.add(r.filePaths[0])
    return r.filePaths[0]
  },
  'bots:test': async (input) => {
    try {
      return { ok: true, message: await bots.test(await checkBot(input)) }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    }
  },
  'bots:localModels': (url) => listModels(url),
  'ai:status': aiStatus,
  'ai:pickModel': async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a model file', filters: [{ name: 'GGUF models', extensions: ['gguf'] }], properties: ['openFile'] })
    const file = r.canceled ? undefined : r.filePaths[0]
    if (file) store.setSetting('llamaModels', JSON.stringify({ ...savedModels(), [basename(file)]: file }))
    return { ...aiStatus(), picked: file && basename(file) }
  },
  'ai:setKey': async ({ url, key }) => {
    const { origin } = new URL(url)
    if (!key) store.setKey(origin, null)
    else await new Keys(store, safeStorage).save(origin, key.trim())
    return aiStatus()
  },
  'bots:move': async ({ botId, rating, startFen, moves, plan, left }) => {
    const bot = findBot(botId)
    const own = bot.kind === 'double' && startFen === START_FEN ? trainer.doubleMove(botId, moves) : null
    if (own) return { uci: own.uci, note: botId === 'double' ? `From your games: you played this ${timesOf(own)} you were here.` : `From their games: ${bot.name} played this ${timesOf(own)} they were here.` }
    return bots.move(bot, rating, startFen, moves, plan && { style: plan.style, opening: openings().find((o) => o.name === plan.opening) }, left)
  },
  'engine:hint': (fen) => bots.hint(fen),
  'engine:review': async (id, how) => {
    const g = store.game(id)
    if (!g) throw new Error('That game no longer exists.')
    if (g.evals && !how?.again) return g.evals
    if (!how?.background) awaited.add(id)
    // Opening a review twice joins the analysis that is already running.
    let run = reviews.get(id)
    if (!run) {
      const as = quality()
      run = bots.review(g.startFen, g.moves, (done, total) => win?.webContents.send('review-progress', id, done, total), as, () => (awaited.has(id) ? RANK.watched : RANK.background)).then((evals) => {
        const latest = store.game(id)
        if (latest) store.saveGame({ ...latest, evals, quality: as })
        return evals
      }).finally(() => { reviews.delete(id); awaited.delete(id) })
      reviews.set(id, run)
    }
    return run
  },
  'engine:lines': async (id) => {
    const g = store.game(id)
    if (!g?.evals || hasLines(g.evals)) return
    const seen = await bots.review(g.startFen, g.moves, (done, total) => win?.webContents.send('review-progress', id, done, total), g.quality, () => RANK.background)
    const latest = store.game(id)
    // A line for another best move would contradict the review the person has seen.
    if (latest?.evals?.length === seen.length) store.saveGame({ ...latest, evals: latest.evals.map((e, i) => ({ ...e, line: seen[i].line?.[0] === e.best ? seen[i].line : e.best ? [e.best] : [] })) })
  },
  'engine:explore': (want) => {
    if (!want) return bots.explore(null, () => {})
    const problem = problemWith(want.fen)
    if (problem) throw new Error(problem)
    return bots.explore(want.fen, (a) => win?.webContents.send('analysis', want.id, a))
  },
  'model:status': () => coachSetup().status(),
  'model:setup': async (what, id, alone) => {
    if (what === 'start') await coachSetup().start(z.string().parse(id), z.boolean().optional().parse(alone))
    else if (what === 'pause') coachSetup().pause()
    else if (what === 'remove') await coachSetup().remove()
    return coachSetup().status()
  },
  'coach:explain': async (q) => {
    const { url, model } = coachModel()
    const reply = await chat(url, model, coachPrompt(q), 0.3)
    return reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() || 'The model gave an empty answer. Try again, or pick another model.'
  },
  'coach:comment': async (view) => {
    const { m } = await moment(view)
    const plain = plainRest(m, view)
    return { lead: withLead(m, view).lead!, plain, written: m.over ? { text: plain, by: 'checked' } : written.get(commentKey(view)) ?? null, verdict: m.label, lesson: await sure(taught(m, view)) }
  },
  'coach:say': async (view) => {
    const said = await write(view, false)
    return said && { ...said, text: await withVoice(said.text) }
  },
  'coach:ahead': async (views) => {
    const mine = ++aim
    const model = canUseModel(store.settings())
    voice.drop()
    const keys = views.slice(0, 2).map(commentKey)
    if (writing && !keys.includes(writing.key)) writing.stop.abort()
    for (const view of views.slice(0, 2)) {
      const lead = await moment(view).then(({ m }) => withLead(m, view).lead!, () => '')
      if (mine !== aim) return
      if (lead) void voiceFor(lead, true)
      const text = await (model ? write(view, true).then((s) => s && s.text) : moment(view).then(({ m }) => plainRest(m, view))).catch(() => null)
      if (text === null || mine !== aim) return
      void voiceFor(text, true)
    }
  },
  'coach:ask': async (q) => {
    let trouble: Error | null = null
    const answer = await answerQuestion(q, (e) => { trouble = e })
    // Beside the answer and not in it, so that it is not read aloud.
    return trouble ? { ...answer, trouble: (trouble as Error).message } : answer
  },
  'reports:list': () => store.reports(),
  'reports:add': (r) => {
    const report = NewReportSchema.parse(r)
    store.addReport({ ...report, id: randomUUID(), at: new Date().toISOString() })
  },
  'reports:delete': (id) => { store.deleteReport(z.string().max(60).parse(id)); return store.reports() },
  'coach:plan': async (request) => {
    const { url, model } = coachModel()
    return readPlan(await chat(url, model, planPrompt(request.slice(0, 500), openings(), practiceContent()), 0, 90000), request, openings(), practiceContent())
  },
  'coach:warm': async ({ model }) => {
    const how = speech()
    if (how) {
      voice.warm(how.voice)
      void voice.stock(STOCK_LINES, how.voice, how.speed)
    }
    const { coachUrl, coachModel } = store.settings()
    if (model && coachUrl === LLAMA_CPP && coachModel) await llmAccess.llama(coachModel)
  },
  'voice:say': (q) => voice.say(q.text, q.voice, q.speed),
  'voice:prepare': (q) => voice.prepare(Array.isArray(q.parts) ? q.parts.slice(0, 40) : [], q.voice, q.speed),
  'games:list': () => store.ownGames(),
  'data:unreadable': () => store.unreadable(),
  'games:save': (g) => { store.saveGame(g); if (g.result !== '*') share() },
  'games:delete': (id) => { sharer.cancel(); store.deleteGame(id) },
  'games:export': async (id) => {
    const g = store.game(id)
    if (!g) return null
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), `chesslab-${g.createdAt.slice(0, 10)}-${g.botName.replace(/[^\w-]+/g, '-')}.pgn`), filters: [{ name: 'PGN chess game', extensions: ['pgn'] }] })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, toPgn(g))
    return basename(r.filePath)
  },
  'games:import': async (texts) => {
    const pgns = await pgnsFrom(texts)
    return pgns && chessSites.once(() => importGames(store, pgns, onImport))
  },
  'rivals:fetch': (want) => {
    if (offline()) throw new Error(OFFLINE)
    const { site, username, days } = SiteWant.parse(want)
    return chessSites.once(async (signal) => { const { rival, problem } = await fetchRival(chessSites, store, site, username.trim(), days, onImport, signal); return addRival(rival, problem) })
  },
  'rivals:read': async (texts) => {
    const pgns = await pgnsFrom(texts)
    if (!pgns) return null
    unpicked = await chessSites.once(() => readApart(pgns, onImport))
    const players = playersIn(unpicked)
    if (!players.length) throw new Error('No game in that has a player name and the usual starting position.')
    return players
  },
  'rivals:make': (name) => {
    const made = addRival(makeRival(z.string().min(1).max(100).parse(name), 'pgn', unpicked, store.rivals(), new Date()))
    unpicked = []
    return made
  },
  'rivals:delete': (id) => { store.deleteRival(id); return listBots() },
  'games:undoImport': (ids) => chessSites.once(async () => undoImport(store, z.array(z.string()).max(100_000).parse(ids))),
  'games:reviewed': (id) => store.addReview(id),
  'games:side': (id, side) => {
    const g = store.game(id)
    if (g?.botId !== 'imported' || !['w', 'b'].includes(side)) throw new Error('Only imported games have a side to choose.')
    store.saveGame({ ...g, imported: { ...(g.imported ?? { site: 'pgn', whiteRating: null, blackRating: null }), chosen: side } })
  },
  'games:me': (name) => {
    const clean = z.string().trim().min(1).max(100).parse(name).replace(/\n/g, ' ')
    const known = (store.settings().playerName ?? '').split('\n').filter(Boolean)
    return store.setSetting('playerName', [...known.filter((n) => n.toLowerCase() !== clean.toLowerCase()), clean].join('\n'))
  },
  'sites:list': () => store.accounts(),
  'sites:fetch': (want) => {
    if (offline()) throw new Error(OFFLINE)
    const { site, username, days } = SiteWant.parse(want)
    return chessSites.once((signal) => chessSites.fetch(site, username.trim(), days, onImport, signal))
  },
  'sites:cancel': () => chessSites.cancel(),
  'sites:forget': (site) => {
    store.forgetAccount(site)
    return store.accounts()
  },
  'puzzles:next': (want) => store.nextPuzzle(allPuzzles(), want),
  'puzzles:check': async (q) => {
    const { id, ply, uci } = z.object({ id: z.string(), ply: z.number().int().min(1), uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/) }).parse(q)
    const p = allPuzzles().find((x) => x.id === id)
    if (!p || ply >= p.moves.length) return false
    const g = new Chess(p.fen)
    for (const m of p.moves.slice(0, ply)) g.move(m)
    const fen = g.fen(), then = (m: string) => new Chess(fen).move(m).after
    const [solution, other] = await Promise.all([then(p.moves[ply]), then(uci)].map((f) => bots.look(f)))
    return asGood(p, ply, solution, other)
  },
  'puzzles:library': () => {
    const all = allPuzzles(), seen = store.seenPuzzles()
    const count = (c: PuzzleChoice) => { const l = all.filter((p) => fits(p, c)); return { all: l.length, seen: l.filter((p) => seen.has(p.id)).length } }
    return { all: all.length, collections: Object.fromEntries(COLLECTIONS.map((c) => [c.id, count(c.choice)])), openings: Object.fromEntries(Object.keys(PUZZLE_OPENINGS).map((o) => [o, count({ opening: o })])) }
  },
  'notebooks:list': () => store.notebooks(),
  'notebooks:get': (id) => { const b = readyBook(id); return b ? readyNotebook(b) : store.notebook(id) },
  'notebooks:chapter': (id) => (isReady(id) ? readyLines().find((c) => c.id === id) ?? null : store.chapter(id)),
  'notebooks:ready': () => playbooks().map(readyHead),
  'notebooks:copy': (id) => {
    const b = readyBook(id)
    if (!b) throw new Error('That playbook does not exist.')
    const copy = randomUUID()
    store.changeNotebooks({ do: 'create', id: copy, name: `${b.name} (my copy)` })
    // Without its lines, the copy would only be in the way.
    try { store.addChapters(copy, readyChapters(b).map((c) => ({ id: randomUUID(), title: c.title, pgn: c.pgn, flipped: c.flipped }))) } catch (e) { store.changeNotebooks({ do: 'delete', id: copy }); throw e }
    return copy
  },
  'notebooks:begun': () => store.notebooksBegun(),
  'notebooks:exercises': () => store.exercises(),
  'notebooks:change': (c) => {
    const id = z.string().min(1).max(60), name = z.string().trim().min(1, 'Give it a name.').max(LONGEST_NAME)
    const pgn = z.string().max(LONGEST_PGN, 'This line is too long. Split it into two.')
    const read = z.discriminatedUnion('do', [
      z.object({ do: z.literal(['create', 'rename']), id, name }), z.object({ do: z.literal('delete'), id }),
      z.object({ do: z.literal('add'), notebook: id, id, draft: z.object({ title: name, pgn, flipped: z.boolean(), link: z.string().regex(LINK).optional() }) }),
      z.object({ do: z.literal('save'), id, title: name.optional(), pgn: pgn.optional(), flipped: z.boolean().optional(), sameDate: z.boolean().optional() }),
      z.object({ do: z.literal('remove'), id }), z.object({ do: z.literal('move'), id, by: z.union([z.literal(1), z.literal(-1)]) })
    ]).safeParse(c)
    if (!read.success) throw new Error(read.error.issues[0].message)
    store.changeNotebooks(read.data)
  },
  'notebooks:import': async ({ notebook, pgn, title }) => {
    if (typeof pgn !== 'string' || pgn.length > 20_000_000) throw new Error('That file is too large for a playbook.')
    const book = store.notebook(notebook)
    if (!book) throw new Error('That playbook no longer exists.')
    const games = splitPgn(pgn), room = MOST_CHAPTERS - book.chapters.length
    if (games.length > room) throw new Error(`That has ${games.length} games, and ${room === MOST_CHAPTERS ? 'a playbook holds up to' : 'this playbook has room for'} ${room}. Split it up, or import it in My games.`)
    const drafts: Array<Draft & { id: string }> = []
    let skipped = 0
    for (const [i, game] of games.entries()) {
      try {
        const d = chapterFromPgn(game, `Line ${book.chapters.length + i + 1}`)
        if (d.pgn.length > LONGEST_PGN) throw new Error('Too long')
        drafts.push({ ...d, id: randomUUID() })
      } catch { skipped++ }
      // Keeps the window responsive while many games are read.
      await new Promise((r) => setImmediate(r))
    }
    if (!drafts.length) throw new Error('ChessLab could not find a game or a position it can read in that.')
    const name = typeof title === 'string' ? title.trim().slice(0, LONGEST_NAME) : ''
    if (name && games.length === 1) drafts[0].title = name
    store.addChapters(notebook, drafts)
    return { added: drafts.length, skipped, first: drafts[0].id }
  },
  'notebooks:export': async ({ notebook, chapter }) => {
    const book = store.notebook(notebook)
    if (!book) throw new Error('That playbook no longer exists.')
    const list = store.chapters(notebook).filter((c) => !chapter || c.id === chapter)
    if (!list.length) throw new Error('There is nothing in it to save yet.')
    const text = list.map((c) => chapterToPgn(book.name, c)).join('\n')
    const name = (chapter ? list[0].title : book.name).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'playbook'
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), `chesslab-${name}.pgn`), filters: [{ name: 'PGN chess game', extensions: ['pgn'] }] })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, text)
    return basename(r.filePath)
  },
  'collections:list': () => store.collections(),
  'collections:change': (c) => {
    const id = z.string().min(1).max(60), puzzle = z.string().refine((p) => allPuzzles().some((x) => x.id === p))
    return store.changeCollections(z.discriminatedUnion('do', [
      z.object({ do: z.literal('create'), id, name: z.string().trim().min(1).max(60), puzzle: puzzle.optional() }),
      z.object({ do: z.literal('delete'), id }), z.object({ do: z.literal('add'), id, puzzle }), z.object({ do: z.literal('remove'), id, puzzle })
    ]).parse(c))
  },
  'puzzles:record': ({ id, solved, ...how }) => {
    const p = allPuzzles().find((x) => x.id === id)
    const due = p ? store.recordPuzzle(p, solved, how) : null
    return { progress: store.progress(), due }
  },
  'practice:finish': ({ ref, ...end }) => store.finishAttempt(ref, end),
  'lesson:save': (p) => {
    store.saveLesson(p)
    return store.progress()
  },
  'placement:puzzle': ({ rating, skip }) => trainer.placementPuzzle(rating, skip),
  'placement:save': (input) => {
    const p = PlacementSchema.parse(input)
    if (p.puzzleRating) store.setSetting('puzzleRating', String(p.puzzleRating))
    return { settings: store.setSetting('placement', JSON.stringify(p)), progress: store.progress() }
  },
  'practice:content': practiceContent,
  'lines:list': () => store.ownLines(),
  'lines:delete': (id) => {
    store.deleteLine(id)
    return store.ownLines()
  },
  'repertoire:get': () => store.repertoire(),
  'repertoire:change': (input) => store.changeRepertoire(z.object({ put: z.array(RepMoveSchema).max(10000), drop: z.array(RepMoveSchema.pick({ side: true, key: true, uci: true })).max(10000) }).parse(input)),
  'repertoire:results': () => store.repertoireResults(),
  'repertoire:report': async (side) => {
    const s = z.enum(['white', 'black']).parse(side)
    await trainer.ready()
    return trainer.repertoireReport(s, practiceContent().openings)
  },
  'openings:results': async () => { await trainer.ready(); return trainer.openingResults() },
  'double:get': async (id) => { if (id && id !== 'double') return trainer.rival(id); await trainer.ready(); return trainer.double() },
  'openings:surprise': async (q) => {
    const { fen, known, rating } = z.object({ rating: z.number(), fen: z.string().max(100), known: z.array(z.string()).max(200) }).parse(q)
    const san = (uci: string) => new Chess(fen).move(uci).san
    const usual = usualMovesAt(fen, rating).filter((m) => !known.includes(m.uci))
    const uci = pickUsual(usual)
    if (uci) return { uci, san: san(uci), share: usual.find((m) => m.uci === uci)!.share }
    // A sound move outside the book that the repertoire has no answer to.
    const others = new Chess(fen).moves({ verbose: true }).map((m) => m.lan).filter((m) => !known.includes(m))
    if (!others.length) return null
    const best = await bots.among(fen, others)
    return { uci: best, san: san(best), share: null }
  },
  'table:look': (fen) => tablebase().look(z.string().max(120).parse(fen)),
  'table:status': () => tableDownload().status(),
  'table:download': (what) => {
    if (what === 'start') { if (offline()) throw new Error(OFFLINE); tableDownload().start() }
    else if (what === 'stop') tableDownload().stop()
    else if (what === 'remove') { tableDownload().remove(); tablebase.reset() }
    return tableDownload().status()
  },
  'openings:judge': async (q) => {
    const { moves, color } = z.object({ moves: z.array(z.string()).min(1).max(400), color: z.enum(['w', 'b']) }).parse(q)
    const view: CoachView = { startFen: START_FEN, moves, color, playing: false }
    const { m } = await moment(view)
    const best = m.was.best ? new Chess(m.fenBefore).move(m.was.best) : null
    return { verdict: m.verdict, says: plainRest(m, view), best: best && { uci: best.lan, san: best.san, ideas: list(ideasOf(m.fenBefore, best.san, view, m.came).slice(0, 2)) } }
  },
  'repertoire:export': async (side) => {
    if (side !== 'white' && side !== 'black') throw new Error('Choose a color.')
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), `chesslab-repertoire-${side}.pgn`), filters: [{ name: 'PGN chess game', extensions: ['pgn'] }] })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, treeToPgn(treeOfMoves(store.repertoire(), side).tree, { Event: `Repertoire for ${side === 'white' ? 'White' : 'Black'}` }))
    return basename(r.filePath)
  },
  'practice:report': async () => { await trainer.ready(); return trainer.report() },
  'stats:get': async (days) => { await trainer.ready(); return trainer.stats(days) },
  'week:get': async () => { await trainer.ready(); return trainer.week(content().courses) },
  'week:change': async (c) => {
    const change = z.object({ minutes: z.number().int().refine((n) => BUDGETS.some(([b]) => b === n)).optional(), goal: z.enum(Object.keys(GOALS) as [WeekGoal, ...WeekGoal[]]).optional(), more: z.literal(true).optional(), rest: z.array(z.number().int().min(0).max(6)).max(6).optional() }).parse(c)
    await trainer.ready()
    return trainer.week(content().courses, change)
  },
  'goals:get': (courses) => trainer.goals(courses),
  'practice:session': async ({ mode, area, detail }) => { await trainer.ready(); return trainer.session(mode, area, detail) },
  'practice:rush': () => trainer.rush(),
  'practice:spar': async (q) => {
    const { key, skip } = z.object({ key: z.string().max(60).optional(), skip: z.array(z.string().max(300)).max(200).optional() }).parse(q)
    await trainer.ready()
    return trainer.spar(practiceContent().positions, key, skip)
  },
  'practice:sparred': async (id) => { await trainer.ready(); return trainer.sparred(z.string().max(100).parse(id)) },
  'gauntlet:report': (id) => { const game = store.game(z.string().max(100).parse(id)); return game ? gauntletReport(game) : null },
  'practice:drill': () => trainer.drill(),
  'practice:boards': () => trainer.boards(),
  'practice:problems': async () => { await trainer.ready(); return trainer.problems() },
  'practice:weigh': async (q) => {
    const move = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/), fen = z.string().max(120)
    const { problem, thought } = z.object({
      problem: z.object({ fen, before: z.object({ fen, uci: move }).nullable() }),
      thought: z.object({ lines: z.array(z.array(move).min(1).max(3)).min(1).max(3), stands: z.array(z.enum(['better', 'equal', 'worse']).nullable()).max(3) })
    }).parse(q)
    return weigh(problem, thought, { look: (f) => bots.look(f), several: (f) => bots.several(f) })
  },
  'practice:score': ({ mode, score }) => store.saveScore(mode, score),
  'practice:record': (a) => trainer.record(a),
  'backup:save': async (password) => {
    if (password !== undefined && z.string().min(8).max(200).safeParse(password).error) throw new Error('Use a password of at least 8 characters.')
    const now = new Date()
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    const r = await dialog.showSaveDialog(win!, { title: 'Save a backup', defaultPath: join(app.getPath('documents'), `chesslab-backup-${day}.json`), filters: JSON_FILE })
    if (r.canceled || !r.filePath) return null
    await saveBackup(r.filePath, store.dump(), now, password)
    return basename(r.filePath)
  },
  'backup:open': async () => {
    opened = null
    lockedFile = null
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a backup', filters: JSON_FILE, properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    const file = readFileSync(r.filePaths[0], 'utf8')
    lockedFile = isLocked(file) ? file : null
    return lockedFile ? 'locked' : show(file)
  },
  'backup:unlock': async (password) => {
    if (!lockedFile) throw new Error('Choose a backup first.')
    return show(await unlockBackup(lockedFile, z.string().max(200).parse(password)))
  },
  'backup:restore': () => chessSites.once(async () => {
    const chosen = opened, lost = damagedBots
    if (!chosen) throw new Error('Choose a backup first.')
    const { old, copy } = await keepCopy('restore')
    // A file does not turn the internet back on.
    const skipped = swapData(offline() ? { ...chosen, settings: { ...chosen.settings, offline: 'on' } } : chosen)
    opened = null
    replaced = { data: old, by: 'restore' }
    return { copy, skipped: [...skipped.bots, ...(lost ? [lost === 1 ? 'a damaged bot' : `${lost} damaged bots`] : [])], models: skipped.models }
  }),
  'backup:undo': () => chessSites.once(async () => {
    if (!replaced) throw new Error('There is nothing to undo.')
    // The undo can come hours later, so what was done since then is kept in a file.
    const { copy } = await keepCopy('undo')
    swapData(replaced.data)
    replaced = null
    return { copy }
  }),
  'backup:undoable': () => replaced?.by ?? null,
  'data:reset': (what) => chessSites.once(async () => {
    if (what !== 'progress' && what !== 'everything') throw new Error('Choose what to clear.')
    const { old, copy } = await keepCopy('reset')
    swapData(cleared(old, what, new Date()))
    // As if ChessLab were new, so its tips come back too.
    if (what === 'everything') { store.forgetKeys(); store.setSetting('tips', '') }
    opened = null
    replaced = { data: old, by: what }
    return { copy }
  }),
  'progress:get': () => store.progress(),
  'share:status': () => sharer.status(),
  'share:start': (word) => sharer.start(word),
  'share:stop': () => sharer.stop(),
  'share:skip': (id) => sharer.skip(z.string().max(100).parse(id)),
  'update:version': () => app.getVersion(),
  'update:check': async () => {
    if (offline()) throw new Error(OFFLINE)
    checking?.abort()
    checking = new AbortController()
    const newer = await newerVersions(app.getVersion(), (url, init) => net.fetch(url, init), testHost && `${testHost}/releases`, undefined, undefined, checking.signal)
    newest = newer[0]?.version ?? null
    return { mine: app.getVersion(), newer }
  },
  // The address is made here, so that an answer from outside cannot send anyone to another page.
  'update:open': () => shell.openExternal(newest ? `${RELEASES}/tag/v${newest}` : RELEASES),
  'settings:get': () => store.settings(),
  'settings:set': (k, v) => {
    if (!['theme', 'board', 'pieces', 'coordinates', 'motion', 'textSize', 'coachUrl', 'coachModel', 'coachOffer', 'playerName', 'sound', 'soundVolume', 'voiceOn', 'voice', 'voiceVolume', 'voiceSpeed', 'voiceAuto', 'coachVoice', 'coachGame', 'analysis', 'offline', 'gauntlet', 'tips', 'readyPlaybooks'].includes(k)) throw new Error('That setting cannot be changed here.')
    const saved = store.setSetting(k, v)
    if (k === 'offline' && v === 'on') { tableDownload().stop(); coachSetup().pause(); checking?.abort(); sharer.cancel(); chessSites.cancel(); writing?.stop.abort() }
    // The coach panel starts it again for the new voice.
    if (['voiceOn', 'coachVoice', 'voice', 'voiceSpeed'].includes(k)) void voice.stock([], '', 1)
    if (k === 'theme' || k === 'textSize') win?.setTitleBarOverlay(titleBar())
    if (k === 'textSize') win?.webContents.setZoomFactor(zoom())
    return saved
  }
}

/** The page has its own address, because a page opened from disk could read other files. */
const PAGE = 'app://chesslab/index.html'
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }])
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' }
async function servePage(request: Request, csp: string): Promise<Response> {
  const root = join(__dirname, '../renderer')
  const { host, pathname } = new URL(request.url)
  let file = ''
  try { file = join(root, decodeURIComponent(pathname)) } catch { /* Not a valid file name. */ }
  const type = TYPES[extname(file)]
  if (host !== 'chesslab' || request.method !== 'GET' || !file.startsWith(root + sep) || !type) return new Response(null, { status: 404 })
  try { return new Response(new Uint8Array(await readFile(file)), { headers: { 'Content-Type': type, 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff' } }) } catch { return new Response(null, { status: 404 }) }
}

/** Only our own page counts as the app. */
function isAppUrl(url: string): boolean {
  if (isDev) return url.startsWith(new URL(process.env.ELECTRON_RENDERER_URL!).origin + '/')
  return url.split(/[#?]/)[0] === PAGE
}

function secureSession(): void {
  const csp = [
    "default-src 'self'",
    isDev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    isDev ? "connect-src 'self' ws:" : "connect-src 'self'",
    'frame-src https://www.youtube-nocookie.com',
    "object-src 'none'", "base-uri 'none'", "form-action 'none'"
  ].join('; ')
  const s = session.defaultSession
  protocol.handle('app', (r) => servePage(r, csp))
  if (isDev) s.webRequest.onHeadersReceived((d, cb) => cb(isAppUrl(d.url) ? { responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [csp] } } : {}))
  // YouTube's player refuses to run without a referrer, and pages with an address like ours send none.
  // Models are asked in llm.ts. Everything else goes through here: videos, chess sites and downloads.
  s.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^(https?|wss?):/i.test(d.url) && !isLocal(d.url) && offline() }))
  s.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*'] }, (d, cb) => {
    const h = { ...d.requestHeaders }
    if (!h.Referer && !h.referer) h.Referer = 'https://www.youtube-nocookie.com/'
    cb({ requestHeaders: h })
  })
  // Asking and checking are separate, and without the second one Electron says yes to everything.
  const allowed = (permission: string) => permission === 'fullscreen' || permission === 'clipboard-sanitized-write'
  s.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed(permission)))
  s.setPermissionCheckHandler((_wc, permission) => allowed(permission))
}

const zoom = () => ({ large: 1.15, larger: 1.3 })[store.settings().textSize ?? ''] ?? 1
/** The window buttons are drawn over the app's own background. */
const TITLE_BARS: Record<string, { color: string; symbolColor: string }> = { dark: { color: '#16181b', symbolColor: '#f2f3f4' }, light: { color: '#f2f3f1', symbolColor: '#1c2023' }, contrast: { color: '#000000', symbolColor: '#ffffff' } }
const titleBar = () => ({ ...(TITLE_BARS[store.settings().theme ?? ''] ?? TITLE_BARS.dark), height: Math.round(36 * zoom()) })

function createWindow(): void {
  const icon = join(app.getAppPath(), 'build', 'icon.png')
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 940, minHeight: 640, show: false, backgroundColor: titleBar().color, title: 'ChessLab', autoHideMenuBar: true,
    titleBarStyle: 'hidden', titleBarOverlay: titleBar(),
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.webContents.on('did-finish-load', () => win?.webContents.setZoomFactor(zoom()))
  win.once('ready-to-show', () => {
    win?.show()
    // Usually nothing to do. After an update or a restored backup, this saves waiting on the first page that needs it.
    setTimeout(() => !quitting && void trainer.ready().catch((e) => console.error('Games could not be studied:', e)), 3000)
  })
  win.on('closed', () => (win = null))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => { if (!isAppUrl(url)) e.preventDefault() })
  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL! + '/')
  else void win.loadURL(PAGE)
}

/** Opens the data. When that fails, the person decides, because otherwise no window would appear. */
function openData(path: string): Store | null {
  // Tests cannot press a button of a system dialog. They name it instead, and only when the app is not installed.
  const ask = (message: string, detail: string, buttons: string[]): string => {
    const test = app.isPackaged ? undefined : process.env.CHESSLAB_ANSWER
    if (test && buttons.includes(test)) return test
    return buttons[dialog.showMessageBoxSync({ type: 'error', title: 'ChessLab', message, detail, buttons, defaultId: buttons.length - 1, cancelId: buttons.length - 1, noLink: true })]
  }
  const FRESH = 'Start with empty data', ANYWAY = 'Open it anyway'
  const failed = (o: { message: string }) => { ask('ChessLab could not open its data.', o.message, ['Quit']); return null }
  const opened = openStore(path)
  if (opened.store) return opened.store
  if (opened.problem === 'damaged') {
    const to = asidePath(path, new Date())
    const about = `ChessLab can put the damaged file aside and start with empty data. You can then restore a backup under Settings, if you saved one. API keys have to be entered again.\n\nThe damaged file is kept as:\n${to}`
    const answer = opened.readable
      ? ask('Your ChessLab data is damaged.', `Some of it can still be read, so you can open it and try to save a backup under Settings. Things may be missing or not work, and ChessLab goes on writing to the damaged file.\n\n${about}`, [FRESH, ANYWAY, 'Quit'])
      : ask('Your ChessLab data is damaged and cannot be opened.', about, [FRESH, 'Quit'])
    if (answer === 'Quit') return null
    if (answer === ANYWAY) { const again = openStore(path, true); return again.store ?? failed(again) }
    try { setAside(path, to) } catch (e) { ask('The damaged file could not be moved.', `${(e as Error).message}\n\nNothing was changed.`, ['Quit']); return null }
    const again = openStore(path)
    return again.store ?? failed(again)
  }
  ask('ChessLab could not open your data.', `${opened.message}\n\nYour data was not changed.`, ['Quit'])
  return null
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  void app.whenReady().then(() => {
    // Where the system does not allow a sandbox, the start script of the AppImage turns it off. Web pages such as YouTube's player should never run like that.
    if (process.platform === 'linux' && app.isPackaged && app.commandLine.hasSwitch('no-sandbox')) {
      const message = 'ChessLab cannot start safely here.', detail = 'It was started without a sandbox, which protects your computer from web pages such as the player for video lessons. The AppImage does that where the system does not allow a sandbox.\n\nOn Ubuntu, install the .deb package of ChessLab. On other systems, allow unprivileged user namespaces.'
      console.error(`${message} ${detail}`)
      dialog.showMessageBoxSync({ type: 'error', title: 'ChessLab cannot start', message, detail, buttons: ['Quit'] })
      app.exit(1)
      return
    }
    const opened = openData(join(app.getPath('userData'), 'chesslab.sqlite'))
    if (!opened) { app.exit(1); return }
    store = opened
    // Answers from the chess sites that older versions left in the browser's cache.
    void session.defaultSession.clearCache().catch(() => {})
    trainer = new Trainer(store, allPuzzles)
    maia = new MaiaProcess(join(__dirname, 'maia-worker.js'))
    bots = new BotManager({
      stockfish: openStockfish(join(__dirname, 'stockfish-worker.js'), unpacked('node_modules', 'stockfish', 'bin', 'stockfish-19-lite-single.js')),
      maia: { maia3: resource('models', 'maia3-5m.onnx'), maia2: resource('models', 'maia2-rapid.onnx') },
      houseWorker: join(__dirname, 'house-worker.js'),
      maiaMove: maia.move,
      humanMove: maia.human
    })
    voice = new VoiceEngine(resource('models', 'voice'), join(__dirname, 'voice-worker.js'), join(app.getPath('userData'), 'voice-lines'))
    llama = new LlamaServer(llamaProgram())
    llmAccess.llama = (model) => { const file = modelFiles()[model]; return file ? llama.connect(file, model in coachSetup().files() && store.settings().coachAlone === 'on') : Promise.reject(new Error(model ? `ChessLab no longer knows where ${model} is. Choose it again.` : 'Choose a model file (GGUF) first.')) }
    llmAccess.offline = offline
    llmAccess.key = (origin) => new Keys(store, safeStorage).read(origin)
    secureSession()
    for (const c of CHANNELS)
      ipcMain.handle(c, (e, ...args) => {
        if (!win || e.senderFrame !== win.webContents.mainFrame || !isAppUrl(e.senderFrame.url)) throw new Error('Untrusted sender')
        return (handlers[c] as (...a: unknown[]) => unknown)(...args)
      })
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'fileMenu' }, { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'reload' } as const, { role: 'toggleDevTools' } as const])] }
    ]))
    createWindow()
    setTimeout(share, 60_000)
    setInterval(share, 3600_000)
    // Loading the voice takes a few seconds, so when "read aloud" is on it is loaded before the first lesson.
    setTimeout(() => {
      // A request that arrives while ChessLab closes must not fail on the closed database, because the error would keep it from closing.
      if (quitting) return
      const { voiceAuto, voiceOn, voice: id } = store.settings()
      if (voiceAuto === 'on' && voiceOn !== 'off') voice.warm(VOICES.some((v) => v.id === id) ? id! : DEFAULT_VOICE)
    }, 1500)
  })
  app.on('web-contents-created', (_e, c) => c.on('will-attach-webview', (e) => e.preventDefault()))
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => { quitting = true; sharer.cancel(); tableDownload().stop(); coachSetup().pause(); voice?.close(); bots?.close(); maia?.close(); llama?.stop(); store?.close() })
}
