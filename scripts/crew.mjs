// Starts the players for measure-bots.mjs and measure-positions.mjs. Some bots think for a set time, and many players at once slow each
// other down. So each player keeps timing a small fixed search against the best time on a quiet computer, and gives the bots that much more
// time: they search as deeply as they would alone.
import { fork } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const BEST = 'out/quiet-time.json'
export async function startCrew(count) {
  const crew = Array.from({ length: count }, () => fork('out/measure-player.mjs', ['--play']))
  const took = await new Promise((done) => { crew[0].once('message', (m) => done(m.took)); crew[0].send({ time: true }) })
  // The computer may be busy right now, so the best time of all runs counts.
  const quiet = Math.min(took, existsSync(BEST) ? JSON.parse(readFileSync(BEST, 'utf8')) : Infinity)
  writeFileSync(BEST, JSON.stringify(quiet))
  for (const c of crew) c.send({ quiet })
  console.log(`${count} at once. The fixed search takes ${quiet.toFixed(0)} ms on a quiet computer, and took ${took.toFixed(0)} now`)
  return crew
}
