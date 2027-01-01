import type { TableResult, TableStatus } from './tablebase'
import type { CoachModelStatus } from './coach-model'
import type { UpdateAnswer } from './updates'
import type { ShareStatus } from './share'
import type { Bot, CustomBot } from './bots'
import type { CoachQuestionAsked, CoachView } from './coach'
import type { CoachReport, NewReport, Said, SaidBy } from './reports'
import type { Lesson } from './lesson-of'
import type { Course } from './content'
import type { Goals } from './goals'
import type { Area, Insights, Slip } from './insights'
import type { Days, Stats } from './stats'
import type { SparReport, SparView } from './spar'
import type { GauntletReport } from './gauntlet'
import type { First, WeekChange, WeekView } from './week'
import type { DetailKey } from './weakness'
import type { DoubleView } from './double'
import type { OpeningResult } from './results'
import type { Answer, Memory } from './scheduler'
import type { Problem, Thought, Weighed } from './calculate'
import type { OwnPosition } from './exercise'
import type { Chapter, Notebook, NotebookChange, NotebookHead } from './notebook'
import type { ReadyHead } from './playbooks'
import type { Collection, CollectionChange, Library, PuzzleChoice } from './puzzles'
import type { CoachPlan, PlanAnswer } from './plan'
import type { Placement } from './placement'
import type { ImportResult } from './imports'
import type { Pace, Site, SiteAccount } from './sites'
import type { RepReport } from './rep-report'
import type { RepChange, RepMove, Side } from './repertoire'
import type { OwnLine, PracticeContent } from './practice'
import type { Analysis, Evaluation, Label, Quality, Verdict } from './review'
import type { Why } from './why-better'

export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[]; /** A key of PUZZLE_OPENINGS, for puzzles from the first twenty moves. */ opening?: string }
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
  /** How carefully the review was made. Missing in reviews from before there was a choice, which were normal. */
  quality?: Quality
  /** Set when the game started from a practice position. Such games are never rated. */
  drill?: { id: string; title: string; goal: 'win' | 'draw' | 'play'; area: Area; brief: string; plan: string[]; /** Moves already on the board at the start. */ from: number }
  /** Where an imported game came from. */
  imported?: { site: Site | 'pgn'; whiteRating: number | null; blackRating: number | null; url?: string; pace?: Pace; rated?: boolean; /** The side the person said was theirs. */ chosen?: 'w' | 'b' }
  /** The person's side in an imported game, or null when nobody knows. Worked out when games are read, never saved. */
  side?: 'w' | 'b' | null
  /** What the player asked the coach for, and what the coach said about it. */
  plan?: CoachPlan & { says: string }
}
export type SessionItem =
  | { kind: 'puzzle'; puzzle: Puzzle; why: string; review: boolean }
  | { kind: 'mistake'; slip: Slip; /** What the strongest move does, and what the person's own did instead. */ why: Why; gameId: string; opponent: string; date: string; color: 'w' | 'b' }
/** How an answer was given. The scheduler uses it to decide when to ask again. */
export type How = Omit<Answer, 'ok'>
export type SessionMode = 'daily' | 'mistakes' | 'weak' | 'gifts'
export interface PracticeReport {
  insights: Insights
  /** What to work on first, the same as on the Statistics page and in the plan for the week. */
  first: First | null
  /** Finished games of the player's that Stockfish has not looked at yet, newest first. */
  unstudied: string[]
  /** Reviewed games from before the engine's lines were kept, which detailed weaknesses need. */
  unlined: string[]
  /** Chances after an opponent's mistake that can be tried now. */
  giftsDue: number
  mistakesDue: number
  /** Mistakes ready to try again in each area. */
  dueByArea: Partial<Record<Area, number>>
  openingsDue: string[]
  openingsSeen: string[]
  today: number
  streak: number
  best: Record<string, number>
  /** Puzzles, mistakes and lines by how well they are known, from the latest answer to each. */
  memory: Record<Memory, number>
  /** Names in imported games where it is not known which player the person is. */
  names: string[]
}
/** What is in a backup file that is about to be restored. */
export interface BackupSummary { createdAt: string; games: number; lessons: number; puzzles: number; /** Model servers on other computers that it would start to use. */ servers: string[] }
export interface Progress {
  lessons: Record<string, { step: number; done: boolean }>
  puzzleRating: number
  puzzlesSolved: number
  puzzlesDue: number
}
export interface CoachQuestion { fen: string; played: string; best: string; evalBefore: string; evalAfter: string; reply?: string }
export type Settings = Partial<Record<'theme' | 'board' | 'pieces' | 'coordinates' | 'motion' | 'textSize' | 'coachUrl' | 'coachModel' | 'coachOffer' | 'coachAlone' | 'llamaModels' | 'puzzleRating' | 'playerName' | 'placement' | 'sound' | 'soundVolume' | 'voiceOn' | 'voice' | 'voiceVolume' | 'voiceSpeed' | 'voiceAuto' | 'coachVoice' | 'analysis' | 'offline' | 'weekPlan' | /** The opponent that the gauntlet started with. */ 'gauntlet' | /** The tips that were closed, with commas between them. */ 'tips' | /** The color, style and level chosen last for a game with the coach. */ 'coachGame' | /** 'off' hides the ready-made playbooks. */ 'readyPlaybooks' | /** What was agreed to about sharing games. Only the main process sets it. */ 'sharing', string>>

/** What the window may know about AI connections. Keys themselves never leave the main process. */
export interface AiStatus { llamaModels: string[]; keyOrigins: string[]; picked?: string }

/** `share` is how many players in a hundred choose the move, when that is known. */
export interface Surprise { uci: string; san: string; share: number | null }
export interface Judged { verdict: Verdict; /** About the move, in plain sentences. */ says: string; best: { uci: string; san: string; ideas: string } | null }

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
  /** The coach's own model: what suits this computer, and how far its setup is. */
  'model:status': [[], CoachModelStatus]
  /** Downloads the named model, tries it and turns it on. It can be paused, go on later, and be deleted. */
  'model:setup': [[what: 'start' | 'pause' | 'remove', id?: string, /** Without the graphics card. */ alone?: boolean], CoachModelStatus]
  'bots:move': [[{ botId: string; rating?: number; startFen: string; moves: string[]; plan?: CoachPlan; /** Milliseconds on the bot's clock, in a game with one. */ left?: number }], { uci: string; note?: string }]
  'engine:hint': [[string], Evaluation]
  /** Stockfish's view of every position of a game. `background` work waits for everything else. `again` replaces the review there is. */
  'engine:review': [[id: string, how?: { background?: boolean; again?: boolean }], Evaluation[]]
  /** The exact result of an ending and of each move in it. Null when no table covers it. */
  'table:look': [[string], TableResult | null]
  'table:status': [[], TableStatus]
  /** Starts or stops the download of the tables for 5 pieces, or deletes them. */
  'table:download': [['start' | 'stop' | 'remove'], TableStatus]
  /** Starts a live look at a position, reported through onAnalysis under the given number. Null stops it. */
  'engine:explore': [[{ id: number; fen: string } | null], void]
  'coach:explain': [[CoachQuestion], string]
  /** A comment on the last move: its opening line, the rest from Stockfish and the rules alone, and the rest in the model's words if that is already written. */
  'coach:comment': [[CoachView], { lead: string; plain: string; written: Said | null; verdict: Label; /** The idea behind a bad move, and what to do next time. */ lesson: Lesson | null }]
  /** The rest of the comment in the language model's words. Null when it was replaced by a newer one. */
  'coach:say': [[CoachView], Said | null]
  'coach:ask': [[CoachQuestionAsked], { text: string; /** How many moves into the game the move was that the answer is about, when it is about one that was played. */ about?: number; /** Where an answer about chess in general comes from. */ lesson?: { id: string; title: string }; by: SaidBy; model?: string; /** The checked facts a model put into words. */ facts?: string[]; /** Why the language model did not answer. */ trouble?: string }]
  'reports:list': [[], CoachReport[]]
  'reports:add': [[NewReport], void]
  'reports:delete': [[string], CoachReport[]]
  /** Turns a request in plain words into a plan for a game. Null when the model gave no usable answer. */
  'coach:plan': [[string], PlanAnswer | null]
  /** Prepares comments the player is likely to want next, in order. Replaces what was asked before, so an empty list stops it. */
  'coach:ahead': [[CoachView[]], void]
  /** Loads the coach's voice, and its model if asked, ahead of the first comment. */
  'coach:warm': [[{ model: boolean }], void]
  /** Gets the voice ready to name the openings of a whole game, or in a live game of the moves that are likely next. */
  'coach:openings': [[CoachView], void]
  /** One or two sentences as 24 kHz mono samples. Use `say` in the window's audio.ts instead of calling this. */
  'voice:say': [[{ text: string; voice: string; speed: number }], Float32Array]
  /** Makes these passages ready, most urgent first, and forgets everything else that is waiting. */
  'voice:prepare': [[{ parts: string[]; voice: string; speed: number }], void]
  'games:list': [[], GameRecord[]]
  /** How many records are damaged. */
  'data:unreadable': [[], Record<'games' | 'custom_bots' | 'sites' | 'rivals' | 'reports', number>]
  'games:save': [[GameRecord], void]
  'games:delete': [[string], void]
  'games:export': [[string], string | null]
  /** Imports the texts of PGN files, or asks for files when given none. Null when the person picked nothing. */
  'games:import': [[string[]?], ImportResult | null]
  /** Removes the games of an import. */
  'games:undoImport': [[string[]], void]
  'games:side': [[string, 'w' | 'b'], void]
  /** The person has gone through the review of this game. */
  'games:reviewed': [[string], void]
  /** Adds a name the person goes by in imported games. */
  'games:me': [[string], Settings]
  'sites:list': [[], SiteAccount[]]
  /** Goes online for the ratings and recent games of one account. The only call that reaches a chess site. */
  'sites:fetch': [[{ site: Site; username: string; days: number }], ImportResult]
  'sites:cancel': [[], void]
  'sites:forget': [[Site], SiteAccount[]]
  'puzzles:next': [[PuzzleChoice & { review?: boolean; skip?: string }], Puzzle | null]
  /** Whether another move is as good as the solution's move number `ply`. */
  'puzzles:check': [[{ id: string; ply: number; uci: string }], boolean]
  'puzzles:library': [[], Library]
  'notebooks:list': [[], NotebookHead[]]
  'notebooks:get': [[string], Notebook | null]
  'notebooks:chapter': [[string], Chapter | null]
  /** Whether any chapter outside the example has moves. */
  'notebooks:begun': [[], boolean]
  /** The playbooks that come with ChessLab. `notebooks:get` and `notebooks:chapter` open them too. */
  'notebooks:ready': [[], ReadyHead[]]
  /** Copies one of them, for the person to change. Gives the new notebook. */
  'notebooks:copy': [[string], string]
  'notebooks:change': [[NotebookChange], void]
  /** The chapters that are exercises, ready to play out. */
  'notebooks:exercises': [[], OwnPosition[]]
  /** Adds every game of a PGN as a chapter. */
  'notebooks:import': [[{ notebook: string; pgn: string; /** For a PGN with a single game. */ title?: string }], { added: number; skipped: number; /** The first new chapter. */ first: string }]
  /** Saves a notebook, or one chapter of it, as a PGN file. Gives the file's name, or null when canceled. */
  'notebooks:export': [[{ notebook: string; chapter?: string }], string | null]
  'collections:list': [[], Collection[]]
  'collections:change': [[CollectionChange], Collection[]]
  'puzzles:record': [[{ id: string; solved: boolean } & How], { progress: Progress; due: string | null }]
  /** Adds the engine's lines to a game reviewed before they were kept. Its scores stay as they are. */
  'engine:lines': [[string], void]
  /** What is only known once a puzzle or mistake is over. */
  'practice:finish': [[{ ref: string; tries: number; ms: number; shown: boolean }], void]
  'lesson:save': [[{ id: string; step: number; done: boolean }], Progress]
  'placement:puzzle': [[{ rating: number; skip: string[] }], Puzzle | null]
  'placement:save': [[Placement], { settings: Settings; progress: Progress }]
  'practice:content': [[], PracticeContent]
  /** Lines saved before there was a repertoire. */
  'lines:list': [[], OwnLine[]]
  'lines:delete': [[string], OwnLine[]]
  'repertoire:get': [[], RepMove[]]
  /** Saves and deletes moves of the repertoire. Returns all of it. */
  'repertoire:change': [[RepChange], RepMove[]]
  'repertoire:results': [[], { ref: string; asked: number; missed: number }[]]
  /** Likely moves one side has no answer to, where the person left it in games, and what Stockfish should look at. */
  'repertoire:report': [[Side], RepReport]
  /** The person's own games by opening and color. Practice from set positions does not count. */
  'openings:results': [[], OpeningResult[]]
  /** The opponent that plays like the person: what it plays, how strong it is, and the mistakes it repeats. */
  'double:get': [[string?], DoubleView]
  /** Goes online for somebody else's public games and makes an opponent from them. Asking again for the same player brings it up to date. */
  'rivals:fetch': [[{ site: Site; username: string; days: number }], RivalMade]
  /** The players in some PGN texts, or in files the person picks when given none. Null when they picked nothing. */
  'rivals:read': [[string[]?], { name: string; games: number }[] | null]
  /** Makes an opponent of one of those players. */
  'rivals:make': [[string], RivalMade]
  'rivals:delete': [[string], Bot[]]
  /** A move people really play here that is not among the known ones, or null. */
  'openings:surprise': [[{ fen: string; known: string[]; rating: number }], Surprise | null]
  /** Stockfish's view of the last of these moves, played from the usual start, told to the person who has this color. */
  'openings:judge': [[{ moves: string[]; color: 'w' | 'b' }], Judged]
  /** Saves one side as a PGN file the person picks. Returns its name. */
  'repertoire:export': [[Side], string | null]
  'practice:report': [[], PracticeReport]
  'stats:get': [[Days], Stats]
  /** The plan for this week. The second one changes it. */
  'week:get': [[], WeekView]
  'week:change': [[WeekChange], WeekView]
  /** Takes how many lessons are finished in each interactive course. */
  'goals:get': [[{ done: number; of: number }[]], Goals]
  'practice:session': [[{ mode: SessionMode; area?: Area; detail?: DetailKey }], SessionItem[]]
  'practice:rush': [[], Puzzle[]]
  /** A position to spar from. `skip` holds the ids of those that were turned down. */
  'practice:spar': [[{ key?: string; skip?: string[] }], SparView]
  /** How a finished sparring game went. It has to be analyzed first. */
  'practice:sparred': [[string], SparReport | null]
  /** What a finished game shows about an opponent in the gauntlet. It has to be analyzed first. */
  'gauntlet:report': [[string], GauntletReport | null]
  /** Positions around the person's level, for drill questions. */
  'practice:drill': [[], Puzzle[]]
  /** Positions to remember, by how many pieces are on the board. */
  'practice:boards': [[], Record<number, string[]>]
  /** Positions for "Think it through", from the person's own games and from puzzles in turn. */
  'practice:problems': [[], Problem[]]
  /** What each candidate move allows. Asking early, with part of the thought, makes the full answer quick. */
  'practice:weigh': [[{ problem: Pick<Problem, 'fen' | 'before'>; thought: Pick<Thought, 'lines' | 'stands'> }], Weighed]
  'practice:score': [[{ mode: string; score: number }], { best: number; record: boolean }]
  'practice:record': [[{ kind: 'lesson' | 'mistake' | 'opening' | 'rush'; ref: string; themes: string[]; ok: boolean; rating?: number } & How], { due: string | null }]
  /** Saves everything but API keys to a file the person picks. Returns its name. With a password, the file is encrypted. */
  'backup:save': [[password?: string], string | null]
  /** Lets the person pick a backup and checks it. Nothing changes until backup:restore. */
  'backup:open': [[], BackupSummary | 'locked' | null]
  /** Opens the protected backup that was picked last. */
  'backup:unlock': [[password: string], BackupSummary]
  /** Replaces everything with the backup opened last. `copy` is where the old data went, `skipped` names engine bots that have to be added again, `models` model files that have to be chosen again. */
  'backup:restore': [[], { copy: string; skipped: string[]; models: string[] }]
  /** `copy` is where the data went that was there until the undo. */
  'backup:undo': [[], { copy: string }]
  /** What backup:undo would undo, until ChessLab closes. */
  'backup:undoable': [[], 'restore' | 'progress' | 'everything' | null]
  /** Clears progress, or everything. Keeps a copy of what was there, and backup:undo brings it back, apart from API keys. */
  'data:reset': [['progress' | 'everything'], { copy: string }]
  'progress:get': [[], Progress]
  /** Sharing finished games with ChessLab's developers. Off unless the person typed the word for it. */
  'share:status': [[], ShareStatus]
  'share:start': [[word: string], ShareStatus]
  'share:stop': [[], ShareStatus]
  'share:skip': [[id: string], ShareStatus]
  'update:version': [[], string]
  /** Asks GitHub for newer versions. */
  'update:check': [[], UpdateAnswer]
  /** Opens the page of the newest version that was found, in the browser. */
  'update:open': [[], void]
  'settings:get': [[], Settings]
  'settings:set': [[keyof Settings, string], Settings]
}
export interface RivalMade { id: string; bots: Bot[]; /** Why some games are missing. */ problem?: string }
export type Channel = keyof ApiMap
export const CHANNELS: Channel[] = [
  'content:get', 'bots:list', 'bots:save', 'bots:delete', 'bots:pickProgram', 'bots:test', 'bots:localModels', 'bots:move', 'ai:status', 'ai:pickModel', 'ai:setKey', 'model:status', 'model:setup', 'share:status', 'share:start', 'share:stop', 'share:skip', 'update:version', 'update:check', 'update:open',
  'engine:hint', 'table:look', 'table:status', 'table:download', 'engine:review', 'engine:explore', 'coach:explain', 'coach:comment', 'coach:openings', 'coach:say', 'coach:ask', 'reports:list', 'reports:add', 'reports:delete', 'coach:plan', 'coach:ahead', 'coach:warm', 'voice:say', 'voice:prepare', 'games:list', 'data:unreadable', 'games:save', 'games:delete', 'games:export', 'games:import', 'games:undoImport', 'games:side', 'games:reviewed', 'games:me', 'sites:list', 'sites:fetch', 'sites:cancel', 'sites:forget',
  'puzzles:next', 'puzzles:check', 'puzzles:library', 'notebooks:list', 'notebooks:get', 'notebooks:chapter', 'notebooks:begun', 'notebooks:ready', 'notebooks:copy', 'notebooks:exercises', 'notebooks:change', 'notebooks:import', 'notebooks:export', 'collections:list', 'collections:change', 'puzzles:record', 'practice:finish', 'engine:lines', 'lesson:save', 'placement:puzzle', 'placement:save', 'practice:content', 'lines:list', 'lines:delete', 'repertoire:get', 'repertoire:change', 'repertoire:export', 'repertoire:results', 'repertoire:report', 'openings:results', 'double:get', 'rivals:fetch', 'rivals:read', 'rivals:make', 'rivals:delete', 'openings:surprise', 'openings:judge', 'practice:report', 'stats:get', 'week:get', 'week:change', 'goals:get', 'practice:session', 'practice:rush', 'practice:spar', 'practice:sparred', 'gauntlet:report', 'practice:drill', 'practice:boards', 'practice:problems', 'practice:weigh', 'practice:score', 'practice:record', 'backup:save', 'backup:open', 'backup:unlock', 'backup:restore', 'backup:undo', 'backup:undoable', 'data:reset', 'progress:get', 'settings:get', 'settings:set'
]
export interface Bridge {
  invoke<C extends Channel>(channel: C, ...args: ApiMap[C][0]): Promise<ApiMap[C][1]>
  /** Counts the games read so far while importing. The total is not always known. */
  onImportProgress(cb: (done: number, total: number | null) => void): () => void
  onReviewProgress(cb: (gameId: string, done: number, total: number) => void): () => void
  onAnalysis(cb: (id: number, analysis: Analysis) => void): () => void
}
