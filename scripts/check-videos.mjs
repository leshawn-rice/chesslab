// Checks that the videos linked from lessons still exist, and that their title and channel are what the lesson says. The
// automatic tests never go online, so run this by hand before a release:
//
//   node scripts/check-videos.mjs             (all of them, about a minute)
//   node scripts/check-videos.mjs --update    (also writes today's date to `verified` for the links that are right)
//
// It asks YouTube's public oEmbed address about one video at a time, with a pause, and does not identify who runs it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'

const DIR = 'content/courses', PAUSE = 500
const update = process.argv.includes('--update'), today = new Date().toLocaleDateString('sv')
const plain = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Whether all words of a text are in another one, in the same order. Lessons shorten titles and add the speaker to the channel. */
const within = (part, whole) => { const words = plain(whole).split(' '); let i = 0; return plain(part).split(' ').every((w) => { i = words.indexOf(w, i) + 1; return i > 0 }) }
/** Answers by address, because a video can be linked more than once. */
const answers = new Map()

async function ask(url) {
  if (answers.has(url)) return answers.get(url)
  if (answers.size) await new Promise((r) => setTimeout(r, PAUSE))
  let answer
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { headers: { 'User-Agent': 'video-link-check' }, signal: AbortSignal.timeout(10_000) })
    if (r.ok) { const { title, author_name: creator } = await r.json(); answer = { title, creator } }
    // 401 and 403 mean that the video exists but cannot be shown inside another page.
    else answer = { gone: r.status === 404 || r.status === 400, problem: `YouTube answered ${r.status}` }
  } catch (e) { answer = { problem: `could not ask (${e.cause?.message ?? e.message})` } }
  answers.set(url, answer)
  return answer
}

let links = 0, wrong = 0, unsure = 0
for (const name of readdirSync(DIR).filter((f) => f.endsWith('.yaml')).sort()) {
  const path = `${DIR}/${name}`
  let raw = readFileSync(path, 'utf8')
  const before = raw
  /** Where to look for the next link, so that a video linked twice gets both dates. */
  let from = 0
  for (const lesson of parse(raw).lessons ?? []) for (const step of lesson.steps ?? []) {
    if (step.type !== 'video') continue
    links++
    const a = await ask(step.url), at = `${name} ${lesson.id}`
    if (a.problem) {
      if (a.gone) wrong++; else unsure++
      console.log(`${a.gone ? 'GONE ' : 'CHECK'} ${at}: ${step.url} ${a.problem}`)
      continue
    }
    const differs = []
    if (!within(step.title, a.title)) differs.push('title')
    if (!within(a.creator, step.creator) && !within(step.creator, a.creator)) differs.push('creator')
    if (differs.length) {
      wrong++
      for (const k of differs) console.log(`DIFFERS ${at}: ${k} is ${JSON.stringify(a[k])}, the lesson says ${JSON.stringify(step[k])}`)
      continue
    }
    if (update) {
      const i = raw.indexOf(step.url, from), rest = raw.slice(i)
      // Only the date of this step: it must come before the next step or lesson starts.
      const own = rest.slice(0, (/\n\s*- (type|id): /.exec(rest)?.index ?? rest.length))
      raw = raw.slice(0, i) + own.replace(/verified: "[^"]*"/, `verified: "${today}"`) + rest.slice(own.length)
      from = i + step.url.length
    }
  }
  if (raw !== before) writeFileSync(path, raw)
}
console.log(`${links} links: ${links - wrong - unsure} right, ${wrong} wrong, ${unsure} not checked`)
if (wrong || unsure) process.exitCode = 1
