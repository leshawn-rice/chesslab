// Measures whether a language model understands which moves a question to the coach is about, the way the app asks it (src/shared/talk.ts).
//
//   npx vite-node -c vitest.config.ts scripts/measure-questions.ts <model.gguf> [--cpu | --layers 12]
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { meantByRules, meantPrompt, meaning, readMeant } from '../src/shared/talk'
import { chat } from '../src/main/llm'
import { LlamaServer } from '../src/main/llama'

const KNIGHT = 'e4 d5 Nc3 d4', QUIET = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', PIN = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'
const BEST = { question: 'whats the best move for white here?', answer: 'The best move for you is Nb1. It moves your knight out of danger. Nce2 is about as good.' }
const D4 = { question: 'what did my opponent just do?', answer: 'Your opponent played d4, and it was the best move. This move attacks your knight on c3 and takes space in the center.' }
const CASTLE = { question: 'what should I do?', answer: 'The best move for you is Re1.' }
const COMPARED = [
  { question: 'why not jump into the middle with it', answer: 'Nce2 and Nb1 are about equally good here. Nd5 is playable but a little worse. After Nd5, Stockfish expects c6 to attack the knight, which then has to move again, to b4.' },
  { question: "couldn't my horse go to the edge instead?", answer: 'Nb1 and Nce2 are about equally good here. Na4 is playable but a little worse. After Na4, the strongest answer is e5, which takes space in the center.' }
]
type Case = [line: string, earlier: Array<{ question: string; answer: string }>, question: string, now: string[] | 'none', played?: number, only?: boolean]
/** The moves that have to be among those found, or "none", the number of the move that was played, and whether other moves are wrong. */
const CASES: Case[] = [
  [KNIGHT, [BEST], 'why undo the last move?', ['Nb1']],
  [KNIGHT, [BEST], "Right but why isn't it better to move my knight forward out of danger?", ['Nd5', 'Nb5']],
  [KNIGHT, [BEST], 'Why?', ['Nb1']],
  [KNIGHT, [BEST], "that's just going home again, isn't it?", ['Nb1']],
  [KNIGHT, [BEST], 'and what about the other one you mentioned', ['Nce2']],
  [KNIGHT, [BEST], 'why not jump into the middle with it', ['Nd5']],
  [KNIGHT, [], "couldn't my horse go to the edge instead?", ['Na4']],
  [KNIGHT, [], 'why not just hit back at that pawn with the c pawn', 'none'],
  [KNIGHT, [], 'what if I ignore it and push my e pawn', ['e5']],
  [KNIGHT, [], 'whats the best move for white here?', 'none'],
  [KNIGHT, [], 'why did they push that pawn?', 'none', 4],
  [KNIGHT, COMPARED, 'what if I ignore it and push my e pawn', ['e5'], undefined, true],
  [KNIGHT, COMPARED, 'why did they push that pawn?', 'none', 4],
  [KNIGHT, COMPARED, 'and with the a pawn?', ['a3', 'a4'], undefined, true],
  [KNIGHT, [BEST], 'what should I play then?', 'none'],
  [KNIGHT, [], 'what do you suggest', 'none'],
  [KNIGHT, [D4], 'was that a good idea?', 'none', 4],
  [KNIGHT, [D4], 'and my move before it?', 'none', 3],
  [KNIGHT, [], 'is my knight in danger?', 'none'],
  [KNIGHT, [], 'who is winning', 'none'],
  [QUIET, [CASTLE], 'why there?', ['Re1']],
  [QUIET, [CASTLE], 'why not start attacking with my queenside pawns', ['b4']],
  [QUIET, [], 'should I put my dark bishop on the long pin square against their knight', ['Bg5']],
  [QUIET, [], 'is it too early to open the center with the d pawn', ['d4']],
  [QUIET, [], 'can I hit that bishop on c5 with a pawn', ['b4']],
  [QUIET, [], 'did I castle too early', 'none', 11],
  [PIN, [], 'my knight is pinned, can it still take that pawn in the middle', ['Nxe5']],
  [PIN, [], 'how do I kick that bishop away', ['h3']],
  [PIN, [], 'why was g6 played', 'none', 8],
  [PIN, [], 'what do you think of the position', 'none']
]
const file = process.argv.find((a) => a.endsWith('.gguf'))
if (!file) throw new Error('Name a model file.')
const server = new LlamaServer(resolve('vendor/llama/llama-server.exe'), process.argv.includes('--cpu') ? ['--device', 'none'] : process.argv.includes('--layers') ? ['-ngl', process.argv[process.argv.indexOf('--layers') + 1]] : [])
const { url, key } = await server.connect(resolve(file)), real = globalThis.fetch
globalThis.fetch = (u, init) => real(u, { ...init, headers: { ...init?.headers, Authorization: `Bearer ${key}` } })
let right = 0
const times: number[] = []
try {
  for (const [line, earlier, question, now, played, only] of CASES) {
    const g = new Chess(), moves = line.split(' ').map((m) => g.move(m).lan), q = { startFen: new Chess().fen(), moves, color: 'w' as const, playing: false, question, earlier }
    const began = Date.now(), reply = await chat(url, 'm', meantPrompt(q), 0)
    times.push((Date.now() - began) / 1000)
    // The model is asked about every case, also those that the app reads by itself.
    const m = readMeant(reply, q), used = await meaning(q, async () => reply)
    const ok = !!m && (now === 'none' ? !used?.moves.length : now.every((s) => used?.moves.some((x) => x.replace(/[+#]/, '') === s))) && (!only || used?.moves.length === now.length) && (!played || used?.aim === played)
    right += Number(ok)
    console.log(`${ok ? 'ok   ' : 'WRONG'} ${question}\n      model: ${reply.replace(/\s+/g, ' ')}\n      used: ${JSON.stringify(used)}${meantByRules(q) ? ' (without the model)' : ''}`)
  }
} finally { server.stop() }
times.sort((a, b) => a - b)
console.log(`${right} of ${CASES.length} right. ${times[times.length >> 1].toFixed(1)} s in the middle, ${times.at(-1)!.toFixed(1)} s at most.`)
