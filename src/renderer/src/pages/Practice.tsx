import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Scale, Crosshair, Eye, Flag, Grid3x3, ShieldAlert, Swords, Timer } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PracticeReport } from '@shared/api'
import { recommendLessons } from '@shared/content'
import { knows, readPlacement } from '@shared/placement'
import type { Memory } from '@shared/scheduler'
import { Patterns } from '../components/Patterns'
import { myGameRating } from '@shared/game-rating'
import { AREAS, type Area, type AreaReport } from '@shared/insights'
import { SectionBadge } from '../components/sections'
import { api } from '../api'
import { useApp } from '../state'
import { WhichPlayer } from '../components/WhichPlayer'
import { LineChart } from '../components/LineChart'
import { Bar, Empty, PageHeader, THEMES } from '../components/ui'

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

  if (!report) return <div className="page">{error ? <div className="note bad" role="alert">{error}</div> : <p className="faint">Loading…</p>}</div>
  const { insights } = report
  const { first } = report
  // An area that comes first keeps its themes and lessons. A pattern has a card of its own.
  const main = first && insights.areas.find((a) => `area:${a.area}` === first.key)
  const focus = insights.areas.filter((a) => a !== main && a.evidence.length && a.need > 0.5).slice(0, first ? 2 : 3)
  const enough = !!first || insights.gamesStudied > 0 || insights.answers >= 4
  const played = games.filter((g) => !g.assisted && !g.drill && g.result !== '*').flatMap((g) => { const value = myGameRating(g, games, settings.placement); return value === null ? [] : [{ value, label: g.botName, at: g.createdAt }] }).sort((a, b) => a.at.localeCompare(b.at)).slice(-50)
  const worst = Math.max(...insights.phases.map((p) => p.lossPerMove), 0.1)
  return (
    <div className="page">
      <PageHeader title="Practice" section="practice" sub="Built from your own games, puzzles and lessons.">
        {report.streak > 1 && <span className="tag gold">{report.streak} days in a row</span>}
      </PageHeader>
      {error && <div className="note bad" role="alert">{error}</div>}
      <section className="card row" style={{ padding: 24, gap: 20 }}>
        <div className="grow">
          <h2>Today's practice</h2>
          <p className="muted">Ten positions: your own mistakes, puzzles you missed, and your weak spots.{report.today > 0 ? ` ${report.today} answered today.` : ''}</p>
          </div>
        <Link className="btn primary lg" to="/practice/session?mode=daily">Start</Link>
      </section>
      <div className="grid">
        <div className="card stack">
          <div className="row"><span className="badge sm red" aria-hidden><Crosshair size={19} /></span><h3>Fix your mistakes</h3></div>
          <p className="muted">{report.mistakesDue ? `${report.mistakesDue} ${report.mistakesDue === 1 ? 'position' : 'positions'} from your games where you had a much better move.` : 'Nothing is due. Big mistakes from your games appear here, and come back until you know them.'}</p>
          {report.mistakesDue > 0 && <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/session?mode=mistakes">Try them again</Link>}
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm green" aria-hidden><Scale size={19} /></span><h3>Think it through</h3></div>
          <p className="muted">Compare a few moves, find your opponent's best answer to each, and then choose. It starts short and grows with you.</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/think">Compare moves</Link>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm blue" aria-hidden><Flag size={19} /></span><h3>Play out a position</h3></div>
          <p className="muted">Endgames to win or hold against Stockfish, middlegames against a bot near your level, and positions of your own.</p>
          <div className="row wrap" style={{ marginTop: 'auto' }}><Link className="btn" to="/practice/positions?kind=endgame">Endgames</Link><Link className="btn" to="/practice/positions?kind=middlegame">Middlegames</Link><Link className="btn" to="/practice/positions?kind=mine">My own</Link></div>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm green" aria-hidden><BookOpen size={19} /></span><h3>Opening trainer</h3></div>
          <p className="muted">{report.openingsDue.length ? `${report.openingsDue.length} ${report.openingsDue.length === 1 ? 'line is' : 'lines are'} due for another try.` : 'Learn your first moves with either color, and why they are played.'}</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/openings">Choose an opening</Link>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm orange" aria-hidden><Timer size={19} /></span><h3>Timed puzzles</h3></div>
          <p className="muted">Solve as many as you can before the clock or three misses stop you.</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/timed">Race the clock</Link>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm pink" aria-hidden><Grid3x3 size={19} /></span><h3>Know the board</h3></div>
          <p className="muted">Find e4 or g7 at a glance, and the quickest way for a knight or a bishop.</p>
          <div className="row wrap" style={{ marginTop: 'auto' }}><Link className="btn" to="/practice/squares">Find squares</Link><Link className="btn" to="/practice/knight">Knight routes</Link><Link className="btn" to="/practice/bishop">Bishop routes</Link></div>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm red" aria-hidden><ShieldAlert size={19} /></span><h3>Spot the threat</h3></div>
          <p className="muted">Notice what your opponent is up to, and which of your pieces needs help.</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/threats">Find threats</Link>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm blue" aria-hidden><Eye size={19} /></span><h3>See ahead</h3></div>
          <p className="muted">Follow written moves in your head, see what a piece attacks, and rebuild a position from memory.</p>
          <div className="row wrap" style={{ marginTop: 'auto' }}><Link className="btn" to="/practice/visualize">Picture moves</Link><Link className="btn" to="/practice/attacks">Attacked squares</Link><Link className="btn" to="/practice/rebuild">Rebuild a position</Link></div>
        </div>
        <div className="card stack">
          <div className="row"><SectionBadge of="coach" /><h3>Practice with the coach</h3></div>
          <p className="muted">Pick an opening or an endgame, and play it with comments on every move.</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/coach">Set up a game</Link>
        </div>
        <div className="card stack">
          <div className="row"><span className="badge sm red" aria-hidden><Swords size={19} /></span><h3>Sparring</h3></div>
          <p className="muted">Play on from just before one of your own mistakes, against a bot near your level.</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to="/practice/spar">Spar</Link>
        </div>
      </div>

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

      <h2>What to work on</h2>
      {!enough && <Empty title="Nothing to show yet"><p>Finish a game or solve a few puzzles, and your weak spots will show up here.</p><Link className="btn" to="/play">Play a game</Link></Empty>}
      {first && (main ? <Focus report={main} says={first.text} due={report.dueByArea[main.area] ?? 0} rating={progress.puzzleRating} /> : <div className="card stack" data-testid="focus"><h3>{first.title}</h3><p>{first.text}</p>{first.action && <Link className="btn sm primary start" to={first.action.to}>Practice this</Link>}</div>)}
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
              <p className="small muted">A rough estimate for each reviewed game. Look at the direction, not at single games.</p>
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

function Focus({ report, says, due, rating }: { report: AreaReport; /** Said instead of the evidence. */ says?: string; due: number; rating: number }) {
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
      {weak.length > 0 && <p className="small muted">Weakest: {weak.map((t) => `${THEMES[t.theme]} (${t.right} of ${t.tried})`).join(', ')}.</p>}
      <p className="small muted">{info.about}</p>
      <div className="row wrap">
        {info.themes.length > 0 && <Link className="btn sm primary" aria-describedby={`focus-${area}`} to={`/practice/session?mode=weak&area=${area}`}>Practice this</Link>}
        {area === 'opening' && <Link className="btn sm" to="/practice/openings">Opening trainer</Link>}
        {(area === 'middlegame' || area === 'endgame') && <Link className="btn sm" to={`/practice/positions?kind=${area}`}>Play out positions</Link>}
        {due > 0 && <Link className="btn sm" aria-describedby={`focus-${area}`} to={`/practice/session?mode=mistakes&area=${area}`}>Fix your mistakes</Link>}
        {lesson && <Link className="btn sm" to={`/lesson/${lesson.id}`}>Lesson: {lesson.title}</Link>}
      </div>
    </div>
  )
}
