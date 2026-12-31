import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check, Lock } from 'lucide-react'
import { Chess } from 'chess.js'
import type { GameRecord } from '@shared/api'
import { colorFor, GAUNTLET, inGauntlet, runOf, type GauntletReport, type Opponent } from '@shared/gauntlet'
import { readPlacement } from '@shared/placement'
import { api } from '../api'
import { useApp } from '../state'
import { ClockPicker, type Clock } from '../components/ClockPicker'
import { useArrows } from '../components/useArrows'
import { Back, Badge, Bar, Empty, PageHeader, Segmented } from '../components/ui'
import { How, Tip } from '../components/Tips'

/** Eight opponents who play like people, one after the other. */
export function Gauntlet() {
  const [params] = useSearchParams()
  const game = params.get('game')
  return game ? <Result key={game} id={game} /> : <Ladder />
}

/** The lesson and the puzzles about an opponent's typical mistake. */
function Study({ bot }: { bot: Opponent }) {
  const { courses } = useApp()
  const lesson = courses.flatMap((c) => c.lessons).find((l) => l.id === bot.lesson)
  return (
    <p className="row wrap small" style={{ columnGap: 16, rowGap: 0 }}>
      {lesson && <Link className="link" to={`/lesson/${lesson.id}`}>Lesson: {lesson.title}</Link>}
      {bot.theme && <Link className="link" to={`/puzzles?theme=${bot.theme}`}>Puzzles about it</Link>}
    </p>
  )
}

function Ladder() {
  const { games, settings, setSetting, reloadGames } = useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const run = runOf(games, readPlacement(settings.placement), settings.gauntlet)
  const asked = GAUNTLET.findIndex((b) => b.id === params.get('with'))
  const at = asked >= 0 ? asked : run.next ?? GAUNTLET.length - 1
  const bot = GAUNTLET[at], standing = run.standings[at]
  const [picked, setPicked] = useState<{ id: string; color: 'w' | 'b' } | null>(null)
  const color = picked?.id === bot.id ? picked.color : colorFor(standing)
  const [clock, setClock] = useState<Clock>(null)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const keys = useArrows(list)
  const open = games.find((g) => g.result === '*' && inGauntlet(g.botId))

  const start = async () => {
    setStarting(true)
    const now = new Date().toISOString()
    const game: GameRecord = {
      id: crypto.randomUUID(), createdAt: now, updatedAt: now, botId: bot.id, botName: bot.name, botRating: bot.rating, playerColor: color, startFen: new Chess().fen(), moves: [], result: '*', ending: '',
      clock, timeLeft: clock && [clock.minutes * 60000, clock.minutes * 60000], assisted: false, evals: null
    }
    try {
      if (!settings.gauntlet) await setSetting('gauntlet', GAUNTLET[run.first].id)
      await api('games:save', game)
      await reloadGames()
      navigate(`/game/${game.id}`)
    } catch (e) { setError((e as Error).message); setStarting(false) }
  }
  return (
    <div className="page" style={{ maxWidth: 1240 }}>
      <PageHeader title="Gauntlet" back={{ to: '/play', label: 'Play' }} sub="Eight opponents who play like people, each stronger than the one before. Beat one with White and with Black to get to the next." />
      <How points={[
        'You start near your own level. The easier opponents are optional.',
        'Win once with White and once with Black to get to the next opponent. You can try as often as you like.',
        'Games with hints or takebacks do not count.',
        'Each opponent keeps making one kind of mistake. The page says which, with a lesson or puzzles about it.',
        'After a game you see how often that mistake came up, and whether you made use of it.'
      ]} />
      <Tip of="gauntlet" when={!games.some((g) => inGauntlet(g.botId))} />
      {open && <div className="note info row"><span className="grow">You have an unfinished game against {open.botName}.</span><Link className="btn sm" to={`/game/${open.id}`}>Resume</Link></div>}
      {run.next === null && <div className="note good" role="status"><b>You made it through</b>You have beaten everyone from {GAUNTLET[run.first].name} to {GAUNTLET.at(-1)!.name} with both colors.</div>}
      <div className="setup">
        <div ref={list} {...keys} className="card flush" role="group" aria-label="Opponent" aria-description="Use the arrow keys, and Enter to choose">
          {GAUNTLET.map((b, i) => {
            const s = run.standings[i]
            return (
              <button key={b.id} className="lesson-row" aria-pressed={i === at} onClick={() => setParams({ with: b.id }, { replace: true })}>
                <Badge bot={b} />
                <span className="grow"><b>{b.name}</b> <span className="small muted num">about {b.rating}</span><br /><span className="small muted">{b.blurb}</span></span>
                {s.past ? <span className="tag good"><Check size={13} aria-hidden /> Beaten</span>
                  : !s.open ? <span className="tag"><Lock size={12} aria-hidden /> Locked</span>
                    : s.w || s.b ? <span className="tag gold">Won with {s.w ? 'White' : 'Black'}</span>
                      : i === run.next ? <span className="tag gold">Next</span> : <span className="tag">Optional</span>}
              </button>
            )
          })}
        </div>
        <div className="card stack" style={{ gap: 16 }} data-testid="opponent">
          <div className="row" style={{ gap: 14 }}><Badge bot={bot} size="lg" /><div><h2>{bot.name}</h2><p className="muted num">Rated about {bot.rating}</p></div></div>
          <div className="stack" style={{ gap: 6 }}><h3 className="eyebrow">Habits</h3><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{bot.habits.map((h) => <li key={h}>{h}</li>)}</ul></div>
          <div className="stack" style={{ gap: 6 }}><h3 className="eyebrow">Openings when you play {color === 'w' ? 'White' : 'Black'}</h3><p className="small">{bot.own[color === 'w' ? 'b' : 'w'].map((o) => o.name).join(', ')}</p></div>
          <div className="stack" style={{ gap: 6 }}><h3 className="eyebrow">Typical mistake</h3><p className="small"><b>{bot.mistake}.</b> {bot.beat}</p><Study bot={bot} /></div>
          {standing.open ? (
            <>
              <div className="stack" style={{ gap: 8 }}><span className="eyebrow">You play</span>
                <Segmented fill label="You play" value={color} onChange={(c) => setPicked({ id: bot.id, color: c })} options={[['w', standing.w ? 'White, won' : 'White'], ['b', standing.b ? 'Black, won' : 'Black']]} />
              </div>
              <ClockPicker onChange={setClock} />
              {error && <div className="note bad" role="alert">{error}</div>}
              <button className="btn primary lg block" disabled={starting} onClick={() => void start()}>Start game</button>
            </>
          ) : <p className="note">Beat {GAUNTLET[at - 1].name} with both colors to play {bot.name}.</p>}
        </div>
      </div>
    </div>
  )
}

function Result({ id }: { id: string }) {
  const { games, settings, reloadGames } = useApp()
  const game = games.find((g) => g.id === id)
  const [report, setReport] = useState<GauntletReport | null>(null)
  const [progress, setProgress] = useState<[number, number]>([0, 1])
  const [error, setError] = useState('')
  const over = !!game && game.result !== '*'
  useEffect(() => {
    if (!over) return
    let here = true
    const off = window.chesslab.onReviewProgress((g, done, total) => { if (g === id && here) setProgress([done, total]) })
    api('engine:review', id).then(() => api('gauntlet:report', id)).then((r) => {
      if (!here) return
      if (r) setReport(r)
      else setError('This game was not part of the gauntlet.')
      void reloadGames()
    }).catch((e) => { if (here) setError((e as Error).message) })
    return () => { here = false; off() }
  }, [id, over, reloadGames])

  if (!over) return <div className="page"><Empty title={game ? 'This game is not over yet' : 'That game does not exist'}><Link className="btn" to={game ? `/game/${id}` : '/gauntlet'}>{game ? 'Back to the game' : 'Gauntlet'}</Link></Empty></div>
  const run = runOf(games, readPlacement(settings.placement), settings.gauntlet), i = GAUNTLET.findIndex((b) => b.id === game.botId), bot = GAUNTLET[i], s = run.standings[i]
  const next = run.next === null ? null : GAUNTLET[run.next]
  return (
    <div className="page">
      <div><Back to="/gauntlet" label="Gauntlet" /><h1>How you did</h1></div>
      {error && <div className="note bad" role="alert">{error}</div>}
      {bot && (
        <section className="card stack" data-testid="gauntlet-standing">
          <div className="row"><Badge bot={bot} /><h2 className="grow">{bot.name}</h2></div>
          <p>{s.past ? `You have beaten ${bot.name} with both colors.${next ? ` ${next.name} is next.` : ' That was the last one. You made it through.'}` : s.w || s.b ? `You have won with ${s.w ? 'White' : 'Black'}. Now win with ${s.w ? 'Black' : 'White'}.` : `You need a win with each color to get past ${bot.name}.`}</p>
          <div className="row wrap">
            <Link className="btn primary" to={s.past && next ? `/gauntlet?with=${next.id}` : s.past ? '/gauntlet' : `/gauntlet?with=${bot.id}`}>{s.past ? (next ? `On to ${next.name}` : 'Back to the gauntlet') : `Play ${bot.name} again`}</Link>
            <Link className="btn" to={`/review/${id}`}>Review this game</Link>
          </div>
        </section>
      )}
      {!report && !error && <div className="card stack" role="status"><p className="muted">Stockfish is checking your game.</p><Bar value={progress[0]} max={progress[1]} label="Game check progress" /></div>}
      {report && bot && (
        <section className="card stack" data-testid="gauntlet-report">
          <h2>{report.mistake}</h2>
          <div className={`note ${report.good ? 'good' : 'info'}`} role="status">{report.text}</div>
          {report.typical.length > 0 && <ul>{report.typical.map((m) => <li key={m.ply}><b className="num">{m.number} {m.san}</b> {m.what} {m.punished === null ? 'The game ended with it.' : m.punished ? 'You made use of it.' : 'You let it go.'}</li>)}</ul>}
          <p className="muted">{bot.beat}</p>
          <Study bot={bot} />
        </section>
      )}
    </div>
  )
}
