// What the coach does when several things are asked of it, when its language model is slow, wrong or gone, and when its voice starts.
import { Chess } from 'chess.js'
import { expect, it, vi } from 'vitest'
import type { Settings } from '@shared/api'
import { LLAMA_CPP } from '@shared/bots'
import { plainRest, STOCK_LINES, type CoachQuestionAsked, type CoachView } from '@shared/coach'
import { makeCoach, OFFLINE } from '../src/main/coach'
import { loadCourses, loadKnowledge } from '../src/main/content'

const START = new Chess().fen()
const BLUNDER: CoachView = { startFen: START, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'], color: 'w', playing: false, evals: [{ cp: 20, best: 'f1c4' }, { cp: -800, best: 'c6e5' }] }
const OTHER: CoachView = { startFen: START, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5'], color: 'w', playing: false, evals: [{ cp: 30, best: 'f1b5' }, { cp: -300, best: 'c6e5' }] }
const WHY: CoachQuestionAsked = { ...BLUNDER, question: 'Why was my last move bad?', earlier: [] }

interface Ask { text: string; stop?: AbortSignal; onText?: (soFar: string) => void; reply: (text: string) => void; fail: (e: Error) => void }
/** A coach whose model answers when the test says so. */
function setUp(settings: Partial<Settings> = {}, knowledge: ReturnType<typeof loadKnowledge>['entries'] = []) {
  const asks: Ask[] = [], said: string[] = [], loaded: string[] = []
  const now: Settings = { coachUrl: 'http://localhost:1234/v1', coachModel: 'small', voiceOn: 'off', ...settings } as Settings
  const voice = { say: vi.fn(async (text: string) => { said.push(text); return new Float32Array(1) }), has: () => false, drop: vi.fn(), warm: vi.fn(), stock: vi.fn(async () => undefined) }
  const look = vi.fn(async () => ({ cp: -800, best: 'c6e5' }))
  const coach = makeCoach({
    settings: () => now, look, voice: () => voice, bots: () => ({ look, among: async () => [], several: async () => [] }) as never,
    openings: () => [], practice: () => ({ openings: [], positions: [] }) as never, knowledge: () => knowledge, lessonTitle: (id) => `Title of ${id}`,
    chat: (_url, _model, messages, _heat, _ms, stop, onText) => new Promise((reply, fail) => {
      stop?.addEventListener('abort', () => fail(new Error('stopped')))
      asks.push({ text: messages.map((m) => m.content).join('\n'), stop, onText, reply, fail })
    }),
    load: async (file) => { loaded.push(file) }
  })
  return { coach, asks, said, loaded, voice, now, asked: (n: number) => vi.waitFor(() => { expect(asks.length).toBe(n); return asks[n - 1] }) }
}
/** An answer about BLUNDER that says only what is so. */
const GOOD = 'Nxe5 takes your queen on e5. Bc4 was better.'

it('writes a comment once, also when it is asked for twice, and then keeps it', async () => {
  const t = setUp(), first = t.coach.say(BLUNDER), second = t.coach.say(BLUNDER)
  ;(await t.asked(1)).reply(GOOD)
  expect(await first).toMatchObject({ by: 'worded', model: 'small' })
  expect((await first)!.text).toContain(GOOD)
  expect(await second).toEqual(await first)
  expect(await t.coach.say(BLUNDER)).toEqual(await first)
  expect((await t.coach.comment(BLUNDER)).written).toEqual(await first)
  expect(t.asks.length).toBe(1)
})

it('stops a comment for a newer one, and for a question', async () => {
  const t = setUp(), old = t.coach.say(BLUNDER)
  const a = await t.asked(1), next = t.coach.say(OTHER)
  expect(await old).toBeNull()
  expect(a.stop!.aborted).toBe(true)
  const b = await t.asked(2)
  void t.coach.ask(WHY)
  expect(b.stop!.aborted).toBe(true)
  expect(await next).toBeNull()
})

it('tries twice, and then says the facts itself', async () => {
  const t = setUp(), said = t.coach.say(BLUNDER)
  ;(await t.asked(1)).reply('Your rook on a8 is hanging and mate in two follows.')
  ;(await t.asked(2)).reply('The bishop on h1 wins the game.')
  expect(await said).toEqual({ text: plainRest((await t.coach.moment(BLUNDER)).m, BLUNDER), by: 'checked' })
  expect(t.asks.length).toBe(2)
})

it('tells when the model fails at a comment, and asks it again the next time', async () => {
  const t = setUp(), said = t.coach.say(BLUNDER)
  const a = await t.asked(1)
  a.fail(new Error('Nothing answered.'))
  await expect(said).rejects.toThrow('Nothing answered.')
  void t.coach.say(BLUNDER)
  await t.asked(2)
})

it('answers a question without the model when that fails, with a note beside the answer', async () => {
  const t = setUp(), answer = t.coach.ask(WHY)
  await vi.waitFor(() => expect(t.asks.length).toBeGreaterThan(0))
  const failing = setInterval(() => t.asks.forEach((a) => a.fail(new Error('Nothing answered.'))), 5)
  const a = await answer
  clearInterval(failing)
  expect(a).toMatchObject({ by: 'checked', trouble: 'Nothing answered.' })
  expect(a.text).toContain('queen')
  expect(a.text).not.toContain('Nothing answered')
})

it('needs no model for a question when there is none, or when the internet is off', async () => {
  for (const s of [{ coachModel: '' }, { coachUrl: 'https://models.example/v1', offline: 'on' }] as Partial<Settings>[]) {
    const t = setUp(s), a = await t.coach.ask(WHY)
    expect(a).toMatchObject({ by: 'checked' })
    expect(a).not.toHaveProperty('trouble')
    expect(t.asks).toEqual([])
  }
  await expect(async () => setUp({ coachUrl: 'https://models.example/v1', offline: 'on' }).coach.say(BLUNDER)).rejects.toThrow(OFFLINE)
  await expect(async () => setUp({ coachModel: '' }).coach.say(BLUNDER)).rejects.toThrow('Choose a model')
})

it('prepares the next comments in order, and stops when something else is wanted', async () => {
  const t = setUp({ voiceOn: 'on' }), ready = t.coach.ahead([BLUNDER, OTHER])
  expect(t.voice.drop).toHaveBeenCalledTimes(1)
  ;(await t.asked(1)).reply(GOOD)
  const second = await t.asked(2)
  // The opening line and the whole comment are spoken ahead.
  expect(t.said[0]).toBe((await t.coach.comment(BLUNDER)).lead)
  expect(t.said.length).toBeGreaterThan(1)
  await t.coach.ahead([])
  expect(second.stop!.aborted).toBe(true)
  await ready
  expect(t.asks.length).toBe(2)
})

it('goes on with a comment that is still wanted', async () => {
  const t = setUp()
  void t.coach.say(BLUNDER)
  const a = await t.asked(1)
  void t.coach.ahead([BLUNDER])
  await new Promise((r) => setTimeout(r, 20))
  expect(a.stop!.aborted).toBe(false)
  expect(t.asks.length).toBe(1)
  t.coach.stop()
  expect(a.stop!.aborted).toBe(true)
})

it('starts to speak with the first whole sentence, and is silent when its voice is off', async () => {
  for (const coachVoice of ['on', 'off']) {
    const t = setUp({ voiceOn: 'on', coachVoice }), said = t.coach.say(BLUNDER)
    const a = await t.asked(1)
    a.onText!(GOOD.slice(0, 8))
    expect(t.said).toEqual([])
    a.onText!(GOOD)
    expect(t.said.length).toBe(coachVoice === 'on' ? 1 : 0)
    a.reply(GOOD)
    await said
    expect(t.said.length > 0).toBe(coachVoice === 'on')
  }
})

it('gets its voice and its own model ready, but no other model', async () => {
  const t = setUp({ voiceOn: 'on', coachUrl: LLAMA_CPP, coachModel: 'own.gguf' })
  await t.coach.warm({ model: false })
  expect(t.loaded).toEqual([])
  expect(t.voice.stock.mock.calls[0]).toEqual([STOCK_LINES, expect.any(String), 1])
  await t.coach.warm({ model: true })
  expect(t.loaded).toEqual(['own.gguf'])
  const other = setUp()
  await other.coach.warm({ model: true })
  expect([other.loaded, other.voice.warm.mock.calls]).toEqual([[], []])
})

it('takes an answer from a lesson before anything else, and asks no model for it', async () => {
  const { entries } = loadKnowledge('content', loadCourses('content').courses)
  const t = setUp({}, entries), a = await t.coach.ask({ ...WHY, question: 'What is a fork?' })
  expect(a).toMatchObject({ by: 'checked', lesson: { id: expect.any(String), title: expect.stringContaining('Title of') } })
  expect(t.asks).toEqual([])
})

it('marks what only the model says about chess in general, and keeps the facts beside an answer in its words', async () => {
  const t = setUp()
  const answer = async (question: string, reply: string) => {
    const from = t.asks.length, a = t.coach.ask({ ...WHY, question })
    const replying = setInterval(() => t.asks.slice(from).forEach((x) => x.reply(x.text.includes('"now": [') ? '{}' : reply)), 5)
    return a.finally(() => clearInterval(replying))
  }
  const general = await answer('How do I stop getting nervous before chess tournaments?', 'Sleep well and arrive early.')
  expect(general.by).toBe('unchecked')
  expect(general.text).toContain('it may be wrong: Sleep well and arrive early.')
  const own = await answer('Why was my last move bad?', GOOD)
  expect(own).toMatchObject({ by: 'worded', model: 'small', about: 5 })
  expect(own.facts!.join(' ')).toContain('taking your queen on e5')
})

it('gets the names of openings ready: all of a game’s in a review, and of the likely next moves in a game', async () => {
  const t = setUp({ voiceOn: 'on' }), view: CoachView = { startFen: new Chess().fen(), moves: ['e2e4', 'c7c5', 'g1f3', 'a7a5'], color: 'w', playing: false, seed: 2 }
  await t.coach.openings(view)
  const lines = (n: number) => (t.voice.stock.mock.calls as unknown as string[][][])[n][0]
  expect(lines(0)[0]).toContain("the King's Pawn Game")
  expect(lines(0)[1]).toContain('the Sicilian Defense')
  expect(lines(0)).toEqual(expect.arrayContaining(STOCK_LINES))
  await t.coach.openings({ ...view, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], live: true })
  expect(lines(1).slice(0, 6).join()).toMatch(/Italian Game.*Ruy Lopez|Ruy Lopez.*Italian Game/)
  // After the player's own move there is nothing to get ready.
  await t.coach.openings({ ...view, moves: ['e2e4', 'e7e5', 'g1f3'], live: true })
  expect(t.voice.stock).toHaveBeenCalledTimes(2)
  // Past the opening there is nothing to name, and what is being recorded goes on.
  await t.coach.openings({ ...view, moves: ['a2a4', 'h7h5', 'a1a3', 'h8h6'], live: true })
  expect(t.voice.stock).toHaveBeenCalledTimes(2)
})
