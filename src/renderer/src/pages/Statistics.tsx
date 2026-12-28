import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { END_KINDS, FEWEST_GAMES, PHASE_NAMES, SPANS, type Change, type Days, type Figure, type Group, type Stats } from '@shared/stats'
import type { WeekView } from '@shared/week'
import { api } from '../api'
import { LineChart } from '../components/LineChart'
import { Pattern } from '../components/Patterns'
import { Bar, Empty, PageHeader, Segmented } from '../components/ui'

const games = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`
const CHANGE: Record<Exclude<Change, null>, [string, string]> = { better: ['Better', 'good'], worse: ['Worse', 'bad'], steady: ['No clear change', ''] }

const WRAP = { whiteSpace: 'normal' } as const

/** What the comparison with the days before says, or why there is none. */
function Trend({ f, days, show }: { f: Figure; days: Days; show: (n: number) => string }) {
  if (!days) return <span className="small faint" style={WRAP}>{games(f.games)}</span>
  if (!f.change) return <span className="small faint" style={WRAP}>{games(f.games)}. {f.games >= FEWEST_GAMES ? `The ${days} days before have ${f.gamesBefore ? `only ${games(f.gamesBefore)}` : 'no games'}, which is too few to compare with.` : 'Not enough games yet for a trend.'}</span>
  const [label, tone] = CHANGE[f.change]
  return <span className="small faint" style={WRAP}><span className={`tag ${tone}`}>{label}</span> {show(f.before!)} in the {days} days before ({games(f.gamesBefore)}), now {games(f.games)}</span>
}
function Tile({ label, f, days, show }: { label: string; f: Figure; days: Days; show: (n: number) => string }) {
  return <div data-testid="figure"><span className="small muted">{label}</span><div className="value num">{f.now === null ? '–' : show(f.now)}</div><Trend f={f} days={days} show={show} /></div>
}
const TILES = { gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }

function Table({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <div className="card stack"><h3>{title}</h3>
      {rows.map((r) => (
        <div key={r.label} className="small">
          <b>{r.label}</b><br />
          <span className="muted">{games(r.games)}: {r.wins} won, {r.draws} drawn, {r.losses} lost.{r.accuracy !== null && ` Accuracy ${r.accuracy}% in ${games(r.reviewed)}.`}</span>
        </div>
      ))}
    </div>
  )
}

export function Statistics() {
  const [params, setParams] = useSearchParams()
  const days = SPANS.find(([d]) => String(d) === params.get('days'))?.[0] ?? (params.get('days') === 'all' ? null : 30)
  const [stats, setStats] = useState<Stats | null>(null)
  const [week, setWeek] = useState<WeekView | null>(null)
  const [error, setError] = useState('')
  const [work, setWork] = useState<{ left: number; done: number; total: number } | null>(null)
  const go = useRef(false)
  const shown = useRef(days)
  shown.current = days

  const load = useCallback(async (d: Days) => {
    try { const s = await api('stats:get', d); if (shown.current === d) setStats(s); setWeek(await api('week:get')) } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void load(days) }, [days, load])
  useEffect(() => () => { go.current = false }, [])

  /** Has Stockfish look at the games one at a time, newest first, until done or stopped. */
  const analyze = async (ids: string[]) => {
    go.current = true
    setError('')
    let failed = ''
    for (const [i, id] of ids.entries()) {
      if (!go.current) break
      const left = ids.length - i
      setWork({ left, done: 0, total: 1 })
      const off = window.chesslab.onReviewProgress((game, done, total) => { if (game === id && go.current) setWork({ left, done, total }) })
      // One game that cannot be checked must not hold up the rest.
      try { await api('engine:review', id); await api('engine:lines', id) } catch (e) { failed = (e as Error).message } finally { off() }
      if (go.current) await load(shown.current)
    }
    if (failed && go.current) setError(`Some games could not be analyzed. ${failed}`)
    go.current = false
    setWork(null)
    await load(shown.current)
  }

  const s = stats
  const head = (
    <PageHeader title="Statistics" section="stats" sub="How you play, what is changing, and what to work on next.">
      <Segmented label="Time span" value={days === null ? 'all' : String(days)} options={SPANS.map(([d, label]) => [d === null ? 'all' : String(d), label] as const)} onChange={(v) => setParams({ days: v }, { replace: true })} />
    </PageHeader>
  )
  if (!s) return <div className="page">{head}{error && <div className="note bad" role="alert">{error}</div>}</div>
  const percent = (n: number) => `${Math.round(n)}%`
  const one = (n: number) => n.toFixed(1)
  const worst = Math.max(...s.phases.map((p) => p.figure.now ?? 0), 0.1)
  return (
    <div className="page">
      {head}
      {error && <div className="note bad" role="alert">{error}</div>}
      {!s.results.games && <Empty title={days ? `No games in the last ${days} days` : 'No games yet'}><p>Play or import some games, and your numbers will show up here.</p><div className="row"><Link className="btn primary" to="/play">Play a game</Link><Link className="btn" to="/games/import">Import games</Link></div></Empty>}
      {s.results.games > 0 && (
        <>
          <section className="card stack" aria-label="What to work on next" data-testid="advice">
            <h2>What to work on next</h2>
            <p>{s.advice.text}</p>
            {s.advice.action && <Link className="btn primary start" to={s.advice.action.to}>{s.advice.action.label}</Link>}
            {week && <p className="small muted">Your plan for this week: {week.focus.title}. <Link to="/week">See the plan</Link></p>}
          </section>

          {(s.waiting.length > 0 || work) && (
            <div className="card stack" role="status">
              {work
                ? <><p className="muted">Stockfish is analyzing your games. {work.left} left.</p><Bar value={work.done} max={work.total} label="Analysis progress" /><button className="btn sm start" onClick={() => { go.current = false }}>Stop after this game</button></>
                : <><p className="muted">{s.waiting.length} of these {games(s.results.games)} still {s.waiting.length === 1 ? 'needs' : 'need'} analysis, so {s.waiting.length === 1 ? 'it counts' : 'they count'} only in part.</p><button className="btn sm start" onClick={() => void analyze(s.waiting)}>Analyze {games(s.waiting.length)}</button></>}
            </div>
          )}

          <section className="card stack" aria-label="Overview">
            <h2>Overview</h2>
            <p className="muted">{games(s.results.games)}: {s.results.wins} won, {s.results.draws} drawn, {s.results.losses} lost.{s.imported > 0 && ` ${s.imported} of them imported. Imported games count here, but not toward your ChessLab rating or goals.`}</p>
            <div className="accuracy" style={TILES}>
              <Tile label="Accuracy" f={s.accuracy} days={days} show={percent} />
              <Tile label="Pawns lost per game" f={s.lost} days={days} show={one} />
              <Tile label="Tactical mistakes per game" f={s.mistakes.tactical} days={days} show={one} />
              <Tile label="Positional mistakes per game" f={s.mistakes.positional} days={days} show={one} />
            </div>
            <p className="small faint">Pawns lost is what Stockfish says your moves gave away. Tactical mistakes lose pieces, miss a win of material, or have to do with checkmate. Positional ones are the rest.</p>
            {s.line.length > 2 && <LineChart values={s.line.map((x) => x.value)} min={0} max={100} height={110} label="Accuracy over time" describe={(i) => `${s.line[i].label}: ${s.line[i].value}% accuracy`} />}
          </section>

          <div className="grid">
            <div className="card stack">
              <h3>By phase</h3>
              <p className="small muted">Winning chances lost per move. Less is better.</p>
              {s.phases.map(({ phase, figure: f }) => (
                <div key={phase} className="stack" style={{ gap: 4 }}>
                  <span className="row small"><span className="grow">{PHASE_NAMES[phase]}</span><span className="muted num">{f.now === null ? 'No games yet' : `${one(f.now)}%`}</span></span>
                  <Bar value={Math.round((f.now ?? 0) * 10)} max={Math.round(worst * 10)} label={`${PHASE_NAMES[phase]} loss per move`} loss />
                  {f.now !== null && <Trend f={f} days={days} show={(n) => `${one(n)}%`} />}
                </div>
              ))}
            </div>
            {(s.endgames.length > 0 || s.conversion.length > 0) && (
              <div className="card stack" data-testid="endgames">
                <h3>Endgames</h3>
                {s.conversion.map((c) => <p key={c.lead} className="small"><b>{c.lead === 'pawn' ? 'A pawn or two ahead' : 'A piece or more ahead'}</b><br /><span className="muted">You won {c.wins} of {c.games}. {c.games < FEWEST_GAMES ? 'Not enough games yet to compare.' : `Players on Lichess win about ${Math.round(c.typical * 10)} in 10.`}</span></p>)}
                {s.endgames.map(({ kind, figure: f }) => <div key={kind} className="small"><b>{END_KINDS[kind]}</b> <span className="muted num">{one(f.now!)}% lost per move</span><br /><Trend f={f} days={days} show={(n) => `${one(n)}%`} /></div>)}
              </div>
            )}
            <Table title="By color" rows={s.color} />
            <Table title="By time control" rows={s.pace} />
            {s.openings.length > 0 && (
              <div className="card stack">
                <h3>By opening</h3>
                {s.openings.slice(0, 8).map((o) => (
                  <div key={o.name + o.color} className="small">
                    <b>{o.name}</b> as {o.color === 'w' ? 'White' : 'Black'}<br />
                    <span className="muted">{games(o.games)}: {o.wins} won, {o.draws} drawn, {o.losses} lost.{o.chance !== null && ` ${Math.round(o.chance)}% winning chances after ten moves, in ${games(o.reviewed)}.`}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <section className="card stack" style={{ gap: 18 }} aria-label="Most common patterns">
            <h2>Most common patterns</h2>
            {s.patterns.length ? s.patterns.slice(0, 5).map((d) => <Pattern key={d.key} d={d} />) : <p className="muted">Not enough examples yet. A pattern needs three examples in two games.</p>}
          </section>
        </>
      )}

      {s.training.length > 0 && (
        <section className="card stack" aria-label="Did practice help?" data-testid="training">
          <div><h2>Did practice help?</h2><p className="small muted">All your analyzed games before and after your tenth puzzle on each idea. This cannot prove that the puzzles made the difference.</p></div>
          {s.training.map((t) => (
            <div key={t.motif} className="small">
              <b>{t.label}</b> {t.change && <span className={`tag ${CHANGE[t.change][1]}`}>{CHANGE[t.change][0]}</span>}<br />
              <span className="muted">{t.right} of {t.tried} puzzles right on the first try. Mistakes with it in your games: {t.before.examples} in {games(t.before.games)} before, {t.after.examples} in {games(t.after.games)} after.{!t.change && ' Not enough games yet to say.'}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
