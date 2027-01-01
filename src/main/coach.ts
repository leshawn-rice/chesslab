// The coach: what it says about moves and questions, in its own words or those of a language model, and when its voice starts on them.
import { Chess } from 'chess.js'
import type { ApiMap, Channel, Settings } from '@shared/api'
import { canUseModel, coachPrompt, LLAMA_CPP } from '@shared/bots'
import { answerFor, answerHolds, answerPrompt, askedAbout, plainAnswer, settled, whole } from '@shared/answers'
import { answerNow, asksHere, judgment } from '@shared/ask'
import type { Said, SaidBy } from '@shared/reports'
import { aboutChess, fitsLesson, fromLessons, NOTHING_CHECKED, tied } from '@shared/general'
import { lessonOf, settle, type Lesson } from '@shared/lesson-of'
import { usualMoves } from '@shared/book'
import { bookPly } from '@shared/opening-names'
import { afterLead, bookLead, closing, commentPrompt, leadOf, leftOpening, momentOf, plainRest, STOCK_LINES, staysOnFacts, tidy, worthWords, type CoachQuestionAsked, type CoachView, type Moment } from '@shared/coach'
import { bookView, planPrompt, readPlan, type OpeningChoice } from '@shared/plan'
import type { PracticeContent } from '@shared/practice'
import { byColor } from '@shared/facts'
import { gameTopic, plainQuestion } from '@shared/game-answers'
import { compareMoves, goOn, meaning, pastMove } from '@shared/talk'
import { START_FEN } from '@shared/position'
import type { Evaluation } from '@shared/review'
import type { BotManager } from './bot-manager'
import { DEFAULT_VOICE, sentences, speakable, VOICES } from '@shared/speech'
import type { VoiceEngine } from './voice'
import type { chat as chatWith } from './llm'

type Handlers = { [C in Channel]: (...args: ApiMap[C][0]) => ApiMap[C][1] | Promise<ApiMap[C][1]> }
type Answered = ApiMap['coach:ask'][1]
export const OFFLINE = 'Internet is off under Privacy in Settings.'

/** What the coach needs from the rest of the app. The engine and the voice start later than this is made, so they are asked for each time. */
export interface CoachNeeds {
  settings: () => Settings
  /** Stockfish's view of a position, as careful as the person chose. */
  look: (fen: string) => Promise<Evaluation>
  bots: () => Pick<BotManager, 'look' | 'among' | 'several'>
  voice: () => Pick<VoiceEngine, 'say' | 'has' | 'drop' | 'warm' | 'stock'>
  openings: () => OpeningChoice[]
  practice: () => PracticeContent
  /** What the coach may say about chess in general. */
  knowledge: () => Parameters<typeof fromLessons>[1]
  lessonTitle: (id: string) => string
  chat: typeof chatWith
  /** Loads a model file on this computer. */
  load: (file: string) => Promise<unknown>
}

export function makeCoach({ settings, look, bots, voice, openings, practice, knowledge, lessonTitle, chat, load }: CoachNeeds) {
  /** The coach's model, or an error saying how to get one. */
  function coachModel(): { url: string; model: string } {
    const { coachUrl: url, coachModel: model } = settings()
    if (url && model && !canUseModel(settings())) throw new Error(OFFLINE)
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
  const sure = async (l: Lesson | null) => (l?.claim ? settle(l, await bots().look(l.claim.fen, 'fast').catch(() => null)) : l)

  /** The voice the coach speaks with, or null when it is silent. */
  function speech(): { voice: string; speed: number } | null {
    const s = settings()
    return s.voiceOn === 'off' || s.coachVoice === 'off' ? null : { voice: VOICES.some((v) => v.id === s.voice) ? s.voice! : DEFAULT_VOICE, speed: Number(s.voiceSpeed ?? 1) }
  }
  /** Makes speech before the window asks for it. Resolves when the first sentence is ready. */
  function voiceFor(text: string, ahead: boolean): Promise<unknown> {
    const how = speech()
    // The window asks for the later sentences itself, while the first one plays.
    const made = how ? sentences(speakable(text)).slice(0, ahead ? undefined : 1).map((p) => voice().say(p, how.voice, how.speed, ahead).catch(() => undefined)) : []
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
      if (how && fits(soFar)) voice().say(first, how.voice, how.speed, ahead).catch(() => undefined)
    }
  }

  /** How comments open that were begun. Kept, because more lines may be ready by the time the rest of a comment is written. */
  const begun = new Map<string, string>()
  function withLead(m: Moment, view: CoachView): CoachView {
    const key = JSON.stringify([view.seed, view.startFen, view.moves, m.label]), how = speech()
    let lead = begun.get(key)
    if (!lead) {
      lead = leadOf(m, view, how ? (line) => voice().has(line, how.voice, how.speed) : undefined)
      if (begun.size >= 400) begun.delete(begun.keys().next().value!)
      begun.set(key, lead)
    }
    return { ...view, lead }
  }

  /** The comment being written. A newer one stops it, because a local model writes one at a time. */
  let writing: { key: string; stop: AbortController; text: Promise<Said | null> } | null = null
  /** Finished comments, so that going back is instant. */
  const written = new Map<string, Said>()
  const commentKey = ({ evals: _, ...view }: CoachView) => JSON.stringify([settings().coachUrl, settings().coachModel, view.startFen, view.moves, view.color, view.playing, view.colors, view.opening])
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

  /** Answers a question to the coach. `failed` hears why its language model did not answer, or null once it did. */
  async function answerQuestion(q: CoachQuestionAsked, failed: (e: Error | null) => void): Promise<Answered> {
    const { coachUrl: url, coachModel: model } = settings()
    // Questions come before the comment being written.
    writing?.stop.abort()
    aim++
    const g = new Chess(q.startFen)
    for (const m of q.moves) g.move(m)
    let asked: CoachQuestionAsked = { ...q, question: q.question.slice(0, 500), aim: undefined }
    const tools = { look, among: (fen: string, moves: string[]) => bots().among(fen, moves), several: (fen: string) => bots().several(fen) }
    // Most questions need no model.
    const checked = fromLessons(asked.question, knowledge())
    const lesson = async () => ({ text: await withVoice(checked!.text), by: 'checked' as const, lesson: { id: checked!.lesson, title: lessonTitle(checked!.lesson) } })
    if (checked && (aboutChess(asked.question) || fitsLesson(asked.question, knowledge())) && !await asksHere(asked)) return lesson()
    // "Why?" and "why not my knight?" get their meaning from the board and from what was said before.
    const meant = q.game && gameTopic(plainQuestion(asked.question.replace(/’/g, "'"), q.game.names), q.game.result !== '*') ? null : await meaning(asked, url && model && canUseModel(settings()) ? (m) => chat(url, model, m, 0, 30000).catch((e) => { failed(e); throw e }) : null)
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
    if (settled(a) || !url || !model || !canUseModel(settings())) return say(plainAnswer(a))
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

  /** Well-known mistakes: allowing the scholar's mate, and giving a knight away. */
  const TRIALS: CoachView[] = [
    { startFen: START_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'], color: 'b', playing: false },
    { startFen: START_FEN, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5'], color: 'w', playing: false }
  ]
  /** A comment in the model's own words that passed the usual check, or null after six tries. The time is that of the first answer, without loading the model. */
  async function tryOut(file: string): Promise<{ text: string; seconds: number } | null> {
    await load(file)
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

  return {
    /** The last move of a view, with Stockfish's opinion before and after it. */
    moment,
    tryOut,
    /** Stops the comment being written. */
    stop: () => { writing?.stop.abort() },
    explain: async (q) => {
      const { url, model } = coachModel()
      const reply = await chat(url, model, coachPrompt(q), 0.3)
      return reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() || 'The model gave an empty answer. Try again, or pick another model.'
    },
    comment: async (view) => {
      const { m } = await moment(view)
      const plain = plainRest(m, view)
      return { lead: withLead(m, view).lead!, plain, written: m.over ? { text: plain, by: 'checked' } : written.get(commentKey(view)) ?? null, verdict: m.label, lesson: await sure(taught(m, view)) }
    },
    say: async (view) => {
      const said = await write(view, false)
      return said && { ...said, text: await withVoice(said.text) }
    },
    ahead: async (views) => {
      const mine = ++aim
      const model = canUseModel(settings())
      voice().drop()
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
    ask: async (q) => {
      let trouble: Error | null = null
      const answer = await answerQuestion(q, (e) => { trouble = e })
      // Beside the answer and not in it, so that it is not read aloud.
      return trouble ? { ...answer, trouble: (trouble as Error).message } : answer
    },
    plan: async (request) => {
      const { url, model } = coachModel()
      return readPlan(await chat(url, model, planPrompt(request.slice(0, 500), openings(), practice()), 0, 90000), request, openings(), practice())
    },
    openings: (view) => {
      const how = speech(), { startFen, moves } = view
      // In a game the coach says nothing about the other side's moves.
      if (!how || (view.live && (moves.length % 2 === 0) !== (view.color === 'w'))) return
      const book = (list: string[]) => bookPly(startFen, list) === list.length
      // In a game these are the moves people choose most here, likeliest first.
      const lists = view.live ? (book(moves) ? usualMoves(moves, 1500).slice(0, 6).map((m) => [...moves, m.uci]).filter(book) : []) : moves.slice(0, bookPly(startFen, moves)).map((_, i) => moves.slice(0, i + 1))
      if (lists.length) void voice().stock([...new Set([...lists.map((list) => bookLead({ ...view, moves: list })), ...STOCK_LINES])], how.voice, how.speed)
    },
    warm: async ({ model }) => {
      const how = speech()
      if (how) {
        voice().warm(how.voice)
        void voice().stock(STOCK_LINES, how.voice, how.speed)
      }
      const { coachUrl, coachModel } = settings()
      if (model && coachUrl === LLAMA_CPP && coachModel) await load(coachModel)
    }
  } satisfies { [K in 'explain' | 'comment' | 'say' | 'ahead' | 'ask' | 'plan' | 'openings' | 'warm']: Handlers[`coach:${K}`] } & Record<string, unknown>
}
