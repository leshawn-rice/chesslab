import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Crosshair, Eye, Flag, GraduationCap, Grid3x3, Scale, ShieldAlert, Swords, Timer, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PracticeReport } from '@shared/api'
import { recommendLessons } from '@shared/content'
import { knows, readPlacement } from '@shared/placement'
import type { Memory } from '@shared/scheduler'
import { Patterns } from '../components/Patterns'
import { myGameRating } from '@shared/game-rating'
import { AREAS, type Area, type AreaReport } from '@shared/insights'
import { api } from '../api'
import { useApp } from '../state'
import { WhichPlayer } from '../components/WhichPlayer'
import { LineChart } from '../components/LineChart'
import { Why } from '../components/Rates'
import { Bar, Empty, PageHeader, THEMES } from '../components/ui'
import { How, Tip } from '../components/Tips'

const PHASES = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' }
const COURSE_AREA: Partial<Record<Area, 'openings' | 'middlegame' | 'endgames'>> = { opening: 'openings', middlegame: 'middlegame', endgame: 'endgames' }

/** Puzzles, own mistakes and opening lines that were missed or came back, by the latest answer. */
const MEMORY: [Memory, string, string][] = [['missed', 'Not yet', 'Missed last time'], ['recognized', 'Recognized', 'Right idea, but with help or not to the end'], ['recalled', 'Recalled', 'Solved alone'], ['retained', 'Retained', 'Solved alone after three weeks or more']]

export function Practice() {
  const { progress, games, settings, reloadGames } = useApp()
  const [report, setReport] = useState<PracticeReport | null>(null)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState<{ left: number; done: number; total: number } | null>(null)
  const here = useRef(true)

  /** Loads the report, then has Stockfish look at any games it has not seen, one at a time. */
  const load = useCallback(async () => {
    try {
      let r = await api('practice:report')
      const tried = new Set<string>()
      let failed = ''
      for (;;) {
        if (!here.current) return
        setReport(r)
        const waiting = [...r.unstudied, ...r.unlined].filter((x) => !tried.has(x))
        const id = waiting[0]
        if (!id) break
        const left = waiting.length
        tried.add(id)
        setChecking({ left, done: 0, total: 1 })
        const off = window.chesslab.onReviewProgress((game, done, total) => { if (game === id) setChecking({ left, done, total }) })
        // One game that cannot be checked must not hold up the rest.
        try { await (r.unstudied.includes(id) ? api('engine:review', id, { background: true }) : api('engine:lines', id)) } catch (e) { failed = (e as Error).message } finally { off() }
        r = await api('practice:report')
      }
      if (failed && here.current) setError(`Some games could not be checked. ${failed}`)
      if (tried.size) await reloadGames()
    } catch (e) { if (here.current) setError((e as Error).message) }
    if (here.current) setChecking(null)
  }, [reloadGames])
  useEffect(() => { here.current = true; void load(); return () => { here.current = false } }, [load])

  // Each of these needs the rating before that game, so it is worked out only when the games change.
  const played = useMemo(() => games.filter((g) => !g.assisted && !g.drill && g.result !== '*').flatMap((g) => { const value = myGameRating(g, games, settings.placement); return value === null ? [] : [{ value, label: g.botName, at: g.createdAt }] }).sort((a, b) => a.at.localeCompare(b.at)).slice(-50), [games, settings.placement])

  if (!report) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const { insights } = report
  const { first } = report
  // An area that comes first keeps its themes and lessons. A pattern has a card of its own.
  const main = first && insights.areas.find((a) => `area:${a.area}` === first.key)
  const focus = insights.areas.filter((a) => a !== main && a.evidence.length && a.need > 0.5).slice(0, first ? 2 : 3)
  const enough = !!first || insights.gamesStudied > 0 || insights.answers >= 4
  const worst = Math.max(...insights.phases.map((p) => p.lossPerMove), 0.1)
  return (
    <div className="page">
      <PageHeader title="Practice" section="practice" sub="Built from your own games, puzzles and lessons.">
        {report.streak > 1 && <span className="tag gold">{report.streak}-day streak</span>}
      </PageHeader>
      <How points={[
        'ChessLab looks at your games, puzzles and lessons, and puts what you need most under “Work on this first”.',
        'Today’s practice mixes ten positions. It is a good choice when you have only a few minutes.',
        'A position you miss comes back another day, until you know it.',
        'The other exercises are for whenever you like, in any order.'
      ]} />
      <Tip of="practice" when={!!first} done={report.today > 0 || Object.values(report.memory).some(Boolean)} />
      {error && <div className="note bad" role="alert">{error}</div>}
      {first && (
        <section className="section" aria-labelledby="work-first">
          <h2 id="work-first">Work on this first</h2>
          {main ? <Focus main report={main} says={first.text} why={first.why} due={report.dueByArea[main.area] ?? 0} rating={progress.puzzleRating} /> : <div className="card stack" data-testid="focus"><h3>{first.title}</h3><p>{first.text}</p><Why facts={first.why} />{first.action && <Link className="btn sm primary start" to={first.action.to}>Practice this</Link>}</div>}
        </section>
      )}
      <section className="card row wrap" style={{ gap: 20 }}>
        <div className="grow">
          <h2>Today's practice</h2>
          <p className="muted">Ten positions: your own mistakes, puzzles you missed, and your weak spots.{report.today > 0 ? ` ${report.today} answered today.` : ''}</p>
        </div>
        <Link className={`btn lg ${first ? '' : 'primary'}`} to="/practice/session?mode=daily">Start</Link>
      </section>
      <Goal title="Stop repeating your mistakes" about="Positions from your own games">
        <Card title="Fix your mistakes" icon={Crosshair} color="red" links={report.mistakesDue ? [['Try them again', '/practice/session?mode=mistakes']] : []}
          text={report.mistakesDue ? `${report.mistakesDue} ${report.mistakesDue === 1 ? 'position' : 'positions'} from your games where you had a much better move.` : 'Nothing is due. Big mistakes from your games appear here, and come back until you know them.'} />
        <Card title="Sparring" icon={Swords} color="red" links={[['Spar', '/practice/spar']]} text="Play on from just before one of your own mistakes, against a bot near your level." />
      </Goal>
      <Goal title="Choose better moves" about="Tactics and careful thinking">
        <Card title="Think it through" icon={Scale} color="green" links={[['Compare moves', '/practice/think']]} text="Compare a few moves, find your opponent's best answer to each, and then choose. It starts short and grows with you." />
        <Card title="Spot the threat" icon={ShieldAlert} color="green" links={[['Find threats', '/practice/threats'], ['Pins and discovered attacks', '/practice/pins']]} text="See what your opponent threatens, which of your pieces is unprotected, and what hides behind another piece." />
        <Card title="Timed puzzles" icon={Timer} color="green" links={[['Race the clock', '/practice/timed']]} text="Solve as many as you can before the clock or three misses stop you." />
      </Goal>
      <Goal title="Picture the board" about="Short exercises for your eyes and memory">
        <Card title="Know the board" icon={Grid3x3} color="blue" links={[['Find squares', '/practice/squares'], ['Knight routes', '/practice/knight'], ['Bishop routes', '/practice/bishop']]} text="Find e4 or g7 at a glance, and the quickest way for a knight or a bishop." />
        <Card title="See ahead" icon={Eye} color="blue" links={[['Picture moves', '/practice/visualize'], ['Attacked squares', '/practice/attacks'], ['Rebuild a position', '/practice/rebuild']]} text="Follow written moves in your head, see what a piece attacks, and rebuild a position from memory." />
      </Goal>
      <Goal title="Learn openings and endgames" about="Play them until you know the ideas">
        <Card title="Opening trainer" icon={BookOpen} color="orange" links={[['Choose an opening', '/practice/openings']]} text={report.openingsDue.length ? `${report.openingsDue.length} ${report.openingsDue.length === 1 ? 'opening line is' : 'opening lines are'} due.` : 'Learn your first moves with either color, and why they are played.'} />
        <Card title="Play out a position" icon={Flag} color="orange" links={[['Endgames', '/practice/positions?kind=endgame'], ['Middlegames', '/practice/positions?kind=middlegame'], ['My own', '/practice/positions?kind=mine']]} text="Endgames to win or hold against Stockfish, middlegames against a bot near your level, and positions of your own." />
        <Card title="Practice with the coach" icon={GraduationCap} color="orange" links={[['Set up a game', '/coach']]} text="Pick an opening or an endgame, and play it with comments on every move." />
      </Goal>

      {Object.values(report.memory).some(Boolean) && (
        <div className="card stack" data-testid="memory">
          <h2>What you remember</h2>
          <div className="accuracy" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {MEMORY.map(([k, label, about]) => <div key={k}><span className="small muted">{label}</span><div className="value num">{report.memory[k]}</div><span className="small faint" style={{ whiteSpace: 'normal' }}>{about}</span></div>)}
          </div>
        </div>
      )}
      {checking && <div className="card stack" role="status"><p className="muted">Stockfish is checking your games. {checking.left} left. You can start practicing now.</p><Bar value={checking.done} max={checking.total} label="Game check progress" /></div>}
      {report.names.length > 0 && <WhichPlayer onDone={load} />}

      <h2>{first ? 'Also worth working on' : 'What to work on'}</h2>
      {!enough && checking && <p className="muted">Your weak spots will show up here once your games are checked.</p>}
      {!enough && !checking && <Empty title="Nothing to show yet"><p>Finish a game or solve a few puzzles, and your weak spots will show up here.</p><Link className="btn" to="/play">Play a game</Link></Empty>}
      {enough && !first && !focus.length && <div className="card"><p className="muted">No clear weak spot yet. Keep playing, and check back after a few more games.</p></div>}
      {focus.map((a) => <Focus key={a.area} report={a} due={report.dueByArea[a.area] ?? 0} rating={progress.puzzleRating} />)}
      <Patterns insights={insights} due={report.giftsDue} />
      {insights.habits.map((h) => <div key={h} className="note info">{h}</div>)}

      {insights.gamesStudied > 0 && (
        <div className="grid">
          <div className="card stack">
            <h3>Where you lose ground</h3>
            <p className="small muted">Average winning chances lost per move, over {insights.gamesStudied} {insights.gamesStudied === 1 ? 'game' : 'games'}.</p>
            {insights.phases.map((p) => (
              <div key={p.phase} className="stack" style={{ gap: 4 }}>
                <span className="row small"><span className="grow">{PHASES[p.phase]}</span><span className="muted">{p.moves ? `${p.lossPerMove.toFixed(1)}%` : 'No moves yet'}</span></span>
                <Bar value={Math.round(p.lossPerMove * 10)} max={Math.round(worst * 10)} label={`${PHASES[p.phase]} loss per move`} loss />
              </div>
            ))}
            {[insights.splits.color, insights.splits.pace].filter((rows) => rows.length > 1).map((rows) => <p key={rows[0].label} className="small muted">{rows.map((r) => `${r.label}: ${r.lossPerMove.toFixed(1)}% in ${r.games} ${r.games === 1 ? 'game' : 'games'}`).join(' · ')}</p>)}
          </div>
          {insights.accuracy.length > 2 && (
            <div className="card stack">
              <h3>Accuracy</h3>
              <LineChart values={insights.accuracy.map((x) => x.value)} min={0} max={100} height={90} label="Accuracy in recent games" describe={(i) => `Against ${insights.accuracy[i].label}: ${insights.accuracy[i].value}%`} />
            </div>
          )}
          {played.length > 2 && (
            <div className="card stack" data-testid="game-ratings">
              <h3>How strong you played</h3>
              <p className="small muted">A rough estimate for each reviewed game. Single games can be far off, so go by the trend.</p>
              <LineChart values={played.map((x) => x.value)} min={Math.min(...played.map((x) => x.value)) - 100} max={Math.max(...played.map((x) => x.value)) + 100} height={90} label="Estimated rating in recent games" describe={(i) => `Against ${played[i].label}: like about ${played[i].value}`} />
            </div>
          )}
          {insights.openings.length > 0 && (
            <div className="card stack">
              <h3>Your openings</h3>
              {insights.openings.slice(0, 5).map((o) => (
                <div key={o.name + o.color} className="small">
                  <b>{o.name}</b> as {o.color === 'w' ? 'White' : 'Black'}<br />
                  <span className="muted">{o.points} of {o.games} {o.games === 1 ? 'point' : 'points'}{o.chance !== null && `, ${Math.round(o.chance)}% winning chances after ten moves`}</span>
                </div>
              ))}
              <Link className="btn sm start" to="/practice/openings/results">All openings</Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** The practice cards that serve one goal. */
const Goal = ({ title, about, children }: { title: string; about: string; children: ReactNode }) => (
  <section className="section"><div className="section-head"><h2>{title}</h2><span className="small faint">{about}</span></div><div className="grid">{children}</div></section>
)

function Card({ title, icon: Icon, color, text, links }: { title: string; icon: LucideIcon; color: string; text: string; links: [string, string][] }) {
  return (
    <div className="card stack">
      <div className="row"><span className={`badge sm ${color}`} aria-hidden><Icon size={19} /></span><h3>{title}</h3></div>
      <p className="muted">{text}</p>
      {links.length > 0 && <div className="row wrap" style={{ marginTop: 'auto' }}>{links.map(([label, to]) => <Link key={to} className="btn" to={to}>{label}</Link>)}</div>}
    </div>
  )
}

function Focus({ main, report, says, why = [], due, rating }: { /** The one to work on first. */ main?: boolean; report: AreaReport; /** Said instead of the evidence. */ says?: string; why?: string[]; due: number; rating: number }) {
  const { courses, progress, settings } = useApp()
  const placement = readPlacement(settings.placement)
  const { area } = report
  const info = AREAS[area]
  const weak = report.themes.filter((t) => t.tried >= 3 && t.right < t.expected).slice(0, 2)
  const done = (id: string) => !!progress.lessons[id]?.done
  const courseArea = COURSE_AREA[area]
  const lessons = courseArea
    ? recommendLessons(courses, { area: courseArea, rating }, done)
    : [...weak.map((t) => t.theme), ...info.themes, ...(info.lessons ?? [])].flatMap((theme) => recommendLessons(courses, { theme, rating }, done))
  const lesson = (lessons.find((l) => !done(l.lesson.id) && !knows(placement, l.course, l.lesson)) ?? lessons.find((l) => !done(l.lesson.id)))?.lesson ?? lessons[0]?.lesson
  return (
    <div className="card stack" data-testid="focus">
      <h3 id={`focus-${area}`}>{info.label}</h3>
      <p>{says ?? report.evidence.join(' ')}</p>
      <Why facts={why} />
      {weak.length > 0 && <p className="small muted">Weakest: {weak.map((t) => `${THEMES[t.theme]} (${t.right} of ${t.tried})`).join(', ')}.</p>}
      <p className="small muted">{info.about}</p>
      <div className="row wrap">
        {info.themes.length > 0 && <Link className={`btn sm ${main ? 'primary' : ''}`} aria-describedby={`focus-${area}`} to={`/practice/session?mode=weak&area=${area}`}>Practice this</Link>}
        {area === 'opening' && <Link className="btn sm" to="/practice/openings">Opening trainer</Link>}
        {(area === 'middlegame' || area === 'endgame') && <Link className="btn sm" to={`/practice/positions?kind=${area}`}>Play out positions</Link>}
        {due > 0 && <Link className="btn sm" aria-describedby={`focus-${area}`} to={`/practice/session?mode=mistakes&area=${area}`}>Fix your mistakes</Link>}
        {lesson && <Link className="btn sm" to={`/lesson/${lesson.id}`}>Lesson: {lesson.title}</Link>}
      </div>
    </div>
  )
}
