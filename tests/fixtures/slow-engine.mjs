// A chess engine that always finds the first move below, after a while. It names itself after what it was asked, so tests can see the order.
import { createInterface } from 'node:readline'
let timer, asked = '', ready = 0
const say = (s) => process.stdout.write(s + '\n')
const answer = () => { clearTimeout(timer); if (!asked) return; asked = ''; say('bestmove e2e4') }
createInterface({ input: process.stdin }).on('line', (l) => {
  if (l === 'uci') { say('id name Slow'); say('uciok') }
  else if (l === 'isready') { ready++; say('readyok') }
  // Asked to think for 7777 ms, it crashes when it is interrupted.
  else if (l === 'stop' && asked.includes('7777')) process.exit(1)
  else if (l === 'stop') answer()
  else if (l === 'quit' || l === 'go die') process.exit(1)
  else if (l.startsWith('go ')) {
    asked = l
    const ms = Number(/movetime (\d+)/.exec(l)?.[1] ?? 0)
    say(`info depth 1 score cp ${ms} pv e2e4 e7e5`)
    say(`info string ready ${ready}`)
    timer = setTimeout(answer, ms)
  }
})
