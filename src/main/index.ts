import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron'
import { Chess } from 'chess.js'
import { z } from 'zod'
import { CHANNELS, type ApiMap, type Channel, type GameRecord, type Puzzle } from '@shared/api'
import { BUILT_IN_BOTS, type Bot, type CustomBot } from '@shared/bots'
import { toPgn } from '@shared/pgn'
import { BotManager } from './bot-manager'
import { loadCourses, loadPuzzles } from './content'
import { chat, listModels } from './llm'
import { Store } from './store'

// Tests run against their own profile.
if (process.env.CHESSLAB_USER_DATA) app.setPath('userData', process.env.CHESSLAB_USER_DATA)
const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

let win: BrowserWindow | null = null
let store: Store
let bots: BotManager
let puzzles: Puzzle[] | null = null
/** Programs chosen in the file dialog. The window cannot name any other program to run. */
const picked = new Set<string>()

const resource = (...p: string[]) => join(app.isPackaged ? process.resourcesPath : app.getAppPath(), ...p)
const unpacked = (...p: string[]) => join(app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'), ...p)
const allPuzzles = () => (puzzles ??= loadPuzzles(resource('content')))

const Base = { id: z.string().regex(/^custom-[\w-]{1,60}$/), name: z.string().trim().min(1).max(40), blurb: z.string().max(200), badge: z.string().max(2), rating: z.number().int().min(100).max(4000).optional() }
const CustomBotSchema = z.discriminatedUnion('kind', [
  z.object({ ...Base, kind: z.literal('uci'), command: z.string(), args: z.array(z.string()).max(40), moveTimeMs: z.number().int().min(50).max(60000), options: z.record(z.string().regex(/^[^\r\n]+$/), z.string().regex(/^[^\r\n]*$/)) }),
  z.object({ ...Base, kind: z.literal('llm'), baseUrl: z.string().url(), model: z.string().min(1), temperature: z.number().min(0).max(2) })
])

function checkBot(input: unknown): CustomBot {
  const bot = CustomBotSchema.parse(input) as CustomBot
  if (bot.kind === 'uci') {
    const saved = store.customBots().some((b) => b.kind === 'uci' && b.command === bot.command)
    if (!saved && !picked.has(bot.command)) throw new Error('Choose the engine program with the Browse button.')
    if (!existsSync(bot.command)) throw new Error('That program no longer exists.')
  }
  return bot
}

const listBots = (): Bot[] => [...BUILT_IN_BOTS, ...store.customBots()]
function findBot(id: string): Bot {
  const bot = listBots().find((b) => b.id === id)
  if (!bot) throw new Error('That bot no longer exists.')
  return bot
}

type Handlers = { [C in Channel]: (...args: ApiMap[C][0]) => ApiMap[C][1] | Promise<ApiMap[C][1]> }
const handlers: Handlers = {
  'content:get': () => loadCourses(resource('content')),
  'bots:list': listBots,
  'bots:save': (input) => {
    const bot = checkBot(input)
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
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a UCI chess engine', filters: [{ name: 'Programs', extensions: ['exe'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    picked.add(r.filePaths[0])
    return r.filePaths[0]
  },
  'bots:test': async (input) => {
    try {
      return { ok: true, message: await bots.test(checkBot(input)) }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    }
  },
  'bots:localModels': (url) => listModels(url),
  'bots:move': ({ botId, rating, startFen, moves }) => bots.move(findBot(botId), rating, startFen, moves),
  'engine:hint': (fen) => bots.hint(fen),
  'engine:review': async (id) => {
    const g = store.game(id)
    if (!g) throw new Error('That game no longer exists.')
    if (g.evals) return g.evals
    const evals = await bots.review(g.startFen, g.moves, (done, total) => win?.webContents.send('review-progress', done, total))
    const latest = store.game(id)
    if (latest) store.saveGame({ ...latest, evals })
    return evals
  },
  'coach:explain': async (q) => {
    const { coachUrl, coachModel } = store.settings()
    if (!coachUrl || !coachModel) throw new Error('Choose a coach model in Settings first.')
    const reply = await chat(coachUrl, coachModel, [
      { role: 'system', content: 'You are a friendly chess coach for an improving player. A strong engine has already analyzed the position; trust its verdict and do not invent other moves. Explain in at most four short sentences, in plain American English, what the played move missed and what the better move does.' },
      { role: 'user', content: `Position (FEN): ${q.fen}\nPieces: ${describe(q.fen)}\nPlayed: ${q.played} (score after it: ${q.evalAfter})\nBetter: ${q.best} (score before the move: ${q.evalBefore})\nScores are from White's side, in pawns.` }
    ], 0.3)
    return reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() || 'The model gave an empty answer. Try again, or pick another model.'
  },
  'games:list': () => store.games(),
  'games:save': (g) => store.saveGame(g),
  'games:delete': (id) => store.deleteGame(id),
  'games:export': async (id) => {
    const g = store.game(id)
    if (!g) return null
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), `chesslab-${g.createdAt.slice(0, 10)}-${g.botName.replace(/[^\w-]+/g, '-')}.pgn`), filters: [{ name: 'PGN chess game', extensions: ['pgn'] }] })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, toPgn(g))
    return basename(r.filePath)
  },
  'games:import': async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'PGN chess game', extensions: ['pgn'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    const game = new Chess()
    game.loadPgn(readFileSync(r.filePaths[0], 'utf8'))
    const h = game.getHeaders()
    const history = game.history({ verbose: true })
    if (!history.length) throw new Error('That file has no moves in it.')
    const stamp = new Date().toISOString()
    const result = (['1-0', '0-1', '1/2-1/2'] as const).find((x) => x === h.Result) ?? '1/2-1/2'
    const g: GameRecord = {
      id: randomUUID(), createdAt: stamp, updatedAt: stamp, botId: 'imported', botName: `${h.White ?? '?'} vs. ${h.Black ?? '?'}`, botRating: null, playerColor: 'w',
      startFen: history[0].before, moves: history.map((m) => m.lan), result, ending: 'Imported game', clock: null, timeLeft: null, assisted: true, evals: null
    }
    store.saveGame(g)
    return g
  },
  'puzzles:next': (want) => store.nextPuzzle(allPuzzles(), want),
  'puzzles:record': ({ id, solved }) => {
    const p = allPuzzles().find((x) => x.id === id)
    if (p) store.recordPuzzle(p, solved)
    return store.progress()
  },
  'lesson:save': (p) => {
    store.saveLesson(p)
    return store.progress()
  },
  'progress:get': () => store.progress(),
  'settings:get': () => store.settings(),
  'settings:set': (k, v) => store.setSetting(k, v)
}

function describe(fen: string): string {
  const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
  return new Chess(fen).board().flat().filter((p) => p !== null).map((p) => `${p.color === 'w' ? 'White' : 'Black'} ${names[p.type]} ${p.square}`).join(', ')
}

/** Only our own page counts as the app. */
function isAppUrl(url: string): boolean {
  if (isDev) return url.startsWith(new URL(process.env.ELECTRON_RENDERER_URL!).origin + '/')
  return url.split(/[#?]/)[0] === pathToFileURL(join(__dirname, '../renderer/index.html')).href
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
  s.webRequest.onHeadersReceived((d, cb) => cb(isAppUrl(d.url) ? { responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [csp] } } : {}))
  // YouTube's player refuses to run without a referrer, and pages opened from disk send none.
  s.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*'] }, (d, cb) => {
    const h = { ...d.requestHeaders }
    if (!h.Referer && !h.referer) h.Referer = 'https://www.youtube-nocookie.com/'
    cb({ requestHeaders: h })
  })
  s.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'))
}

function createWindow(): void {
  const icon = join(app.getAppPath(), 'build', 'icon.png')
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 940, minHeight: 640, show: false, backgroundColor: '#111518', title: 'ChessLab', autoHideMenuBar: true,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => (win = null))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => { if (!isAppUrl(url)) e.preventDefault() })
  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL! + '/')
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  void app.whenReady().then(() => {
    store = new Store(join(app.getPath('userData'), 'chesslab.sqlite'))
    bots = new BotManager({
      // Stockfish runs as its own program: this executable, acting as plain Node.
      stockfish: { command: process.execPath, args: [unpacked('node_modules', 'stockfish', 'bin', 'stockfish-19-lite-single.js')], env: { ELECTRON_RUN_AS_NODE: '1' } },
      maiaModel: resource('models', 'maia2-rapid.onnx'),
      houseWorker: join(__dirname, 'house-worker.js')
    })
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
  })
  app.on('web-contents-created', (_e, c) => c.on('will-attach-webview', (e) => e.preventDefault()))
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => { bots?.close(); store?.close() })
}
