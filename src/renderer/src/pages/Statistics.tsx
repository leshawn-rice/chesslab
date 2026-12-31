import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Skill } from '@shared/insights'
import { END_KINDS, FEWEST_GAMES, FEWEST_IN_QUALITY, FEWEST_IN_SKILL, FEWEST_IN_STAGE, FEWEST_TO_COMPARE, SPANS, type Change, type Chances, type Days, type Figure, type Group, type Month, type Point, type Stats, type Versus } from '@shared/stats'
import type { WeekView } from '@shared/week'
import { api } from '../api'
import { LineChart } from '../components/LineChart'
import { Columns, Meter, UsualKey } from '../components/Meter'
import { VerdictIcon } from '../components/VerdictIcon'
import { Pattern } from '../components/Patterns'
import { Parts, Why } from '../components/Rates'
import { Bar, Empty, PageHeader, Segmented } from '../components/ui'
import { useApp } from '../state'
import { How, Tip } from '../components/Tips'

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
const RETURNED = { mistake: 'Mistakes from your games', puzzle: 'Puzzles', opening: 'Opening moves' }

/** What changed after practice, next to what was not practiced, and how well practiced things stay. */
function Practiced({ s }: { s: Stats }) {
  return (
    <section className="card stack" aria-label="Is practice helping?" data-testid="training">
      <div><h2>Is practice helping?</h2><p className="small muted">These look at everything so far, not only the days chosen above.</p></div>
      {s.training.length > 0 && <>
        <div><h3>In your games</h3><p className="small muted">How often each idea went wrong before and after your tenth answer on it, with up to 50 games on each side. A tactic only counts when it was there to find. The ranges show where the real number most likely lies. This cannot prove that practice was the reason.</p></div>
        {s.training.map((t) => (
          <div key={t.key} className="small" data-testid="practiced">
            <b>{t.label}</b><br />
            <span className="muted">Practiced {t.tried} times, {t.right} right.</span>
            <Parts c={t} />
            {t.differs.length > 0 && <span className="muted" style={{ display: 'block' }}>Something else changed too: {t.differs.join(' ')}</span>}
            {t.parts.some((p) => p.change) && (t.others
              ? <details style={{ marginTop: 6 }}><summary>Compare with ideas you hardly practiced</summary><span className="muted">{t.others.labels.join(', ')}. If these changed the same way, something other than practice may be behind it.</span><Parts c={t.others} /></details>
              : <span className="muted" style={{ display: 'block' }}>None of your other kinds of mistakes went unpracticed, so there is nothing to compare this with.</span>)}
          </div>
        ))}
      </>}
      {s.returned.length > 0 && <>
        <div><h3>What comes back</h3><p className="small muted">Things you got right, and then missed when they were asked again on a later day.</p></div>
        {s.returned.map((r) => (
          <div key={r.kind} className="small" data-testid="returned"><b>{RETURNED[r.kind]}</b><br />
            <span className="muted">Missed {r.missed} of {r.asked} asked again{r.asked >= FEWEST_TO_COMPARE ? `, or ${Math.round((100 * r.missed) / r.asked)}%.` : '. Too few to say much.'}</span></div>
        ))}
      </>}
    </section>
  )
}
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
/** One line for each month, to look back over a longer time. */
function Months({ months }: { months: Month[] }) {
  return (
    <section className="card stack" aria-label="Month by month" data-testid="months">
      <div><h2>Month by month</h2><p className="small muted">The last 12 months in which you played or practiced, whatever days are chosen above. Months with few analyzed games say little.</p></div>
      <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Table of months">
        <table className="small months">
          <thead><tr><th scope="col">Month</th><th scope="col">Games</th><th scope="col">Analyzed</th><th scope="col">Accuracy</th><th scope="col">Pawns lost per game</th><th scope="col">Tactical mistakes per game</th><th scope="col">Exercises</th></tr></thead>
          <tbody>{months.map((m) => (
            <tr key={m.month}><th scope="row">{monthName(m.month)}</th><td>{m.games}</td><td>{m.reviewed}</td><td>{m.accuracy === null ? '–' : `${Math.round(m.accuracy)}%`}</td><td>{m.lost === null ? '–' : m.lost.toFixed(1)}</td><td>{m.tactical === null ? '–' : m.tactical.toFixed(1)}</td><td>{m.answers}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  )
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

const percent = (n: number) => `${Math.round(n)}%`
const one = (n: number) => n.toFixed(1)
const SKILL: Record<Skill, { name: string; about: string }> = {
  opening: { name: 'Opening', about: 'The first ten moves.' },
  tactics: { name: 'Tactics', about: 'Moves where something could be won by force, or where your move let your opponent win something.' },
  strategy: { name: 'Strategy', about: 'The other moves of the middlegame, where a plan matters more than a trick.' },
  endgame: { name: 'Endgame', about: 'Moves with at most four pieces left on the board besides kings and pawns.' }
}
/** Whose games "usual" is about. */
function Usual({ s }: { s: Stats }) {
  if (!s.level) return <p className="small muted">Once your rating is known, a mark here will show what is usual for it. Play five rated games, take the placement, or import games that have ratings.</p>
  return <UsualKey>The mark shows what is usual for players rated about {s.level.nearest ?? Math.round(s.level.rating / 50) * 50} in games against each other.{s.level.nearest !== null && ` That is the nearest rating with numbers. Yours is ${s.level.rating}.`}</UsualKey>
}
/** Accuracy in each part of the game, now and over time. */
function Skills({ s, days }: { s: Stats; days: Days }) {
  const [shown, setShown] = useState<Skill | 'all'>('all')
  const lines: ['all' | Skill, string, Point[], number | null][] = [['all', 'All moves', s.line, null], ...s.skills.map((x): [Skill, string, Point[], number | null] => [x.skill, SKILL[x.skill].name, x.line, x.usual])]
  const drawn = lines.filter(([, , l]) => l.length > 2), [, name, line, usual] = drawn.find(([k]) => k === shown) ?? drawn[0] ?? lines[0]
  const values = line.map((x) => x.value), low = Math.max(0, Math.floor((Math.min(...values, usual ?? 100) - 5) / 10) * 10)
  return (
    <section className="card stack" style={{ gap: 18 }} aria-label="Accuracy by skill" data-testid="skills">
      <div><h2>Accuracy by skill</h2><p className="small muted">How close your moves came to the best ones, from 0 to 100. Only moves in games that were still open count, because in a won or lost game nearly every move looks accurate. A tactics move in the opening or the endgame counts there, too.</p></div>
      <div className="pairs two">
        {s.skills.map(({ skill, figure: f, moves, usual }) => (
          <Meter key={skill} label={<b>{SKILL[skill].name}</b>} name={`${SKILL[skill].name} accuracy`} value={moves < FEWEST_IN_SKILL ? null : f.now} usual={usual} show={percent}>
            <span className="small muted">{SKILL[skill].about} {moves && moves < FEWEST_IN_SKILL ? `Only ${moves} ${moves === 1 ? 'move' : 'moves'} so far, which is too few for a number.` : moves ? `${moves.toLocaleString('en-US')} ${moves === 1 ? 'move' : 'moves'} counted.` : 'None so far.'}</span>
            {moves >= FEWEST_IN_SKILL && <Trend f={f} days={days} show={percent} />}
          </Meter>
        ))}
      </div>
      <Usual s={s} />
      {drawn.length > 0 && <>
        <div className="row"><h3 className="grow">Over time</h3>{drawn.length > 1 && <Segmented label="Accuracy over time" value={drawn.some(([k]) => k === shown) ? shown : drawn[0][0]} options={drawn.map(([k, n]) => [k, n] as const)} onChange={setShown} />}</div>
        <LineChart key={name} values={values} min={low} max={100} baseline={usual ?? undefined} height={110} label={`Accuracy over time: ${name}`} describe={(i) => `${line[i].label}: ${line[i].value}% accuracy`} />
        <p className="small faint">From {low}% at the bottom to 100% at the top.{name === 'All moves' && ' This line counts every move, also in games that were won or lost already.'}{usual !== null && ` The line across is the usual ${percent(usual)}.`}</p>
      </>}
    </section>
  )
}
const WORDS = { inaccuracy: 'Inaccuracies', mistake: 'Mistakes', missed: 'Missed wins', blunder: 'Blunders' }
const COSTLY = ['inaccuracy', 'mistake', 'missed', 'blunder'] as const
function Moves({ s }: { s: Stats }) {
  const q = s.quality!, worst = Math.max(5, ...COSTLY.flatMap((v) => [q.shares[v].per100, q.shares[v].usual ?? 0]))
  const best = q.shares.best, both = (k: 'per100' | 'usual') => (best[k] === null ? null : best[k]! + q.shares.good[k]!)
  return (
    <div className="grid wide">
      <section className="card stack" aria-label="How good your moves are" data-testid="quality">
        <h3>How good your moves are</h3>
        {q.moves < FEWEST_IN_QUALITY ? <p className="small muted">Your analyzed games have {q.moves} {q.moves === 1 ? 'move' : 'moves'} so far. After {FEWEST_IN_QUALITY}, this shows how many of them are good.</p> : <>
        <p className="small muted">Of every 100 moves, {Math.round(both('per100')!)} are good{best.usual !== null && ` (usual ${Math.round(both('usual')!)})`}, and {Math.round(best.per100)} of those are the best move there is{best.usual !== null && ` (usual ${Math.round(best.usual)})`}. The rest, per 100 moves:</p>
        {COSTLY.map((v) => <Meter key={v} label={<><VerdictIcon kind={v} size={17} />{WORDS[v]}</>} name={`${WORDS[v]} per 100 moves`} value={q.shares[v].per100} usual={q.shares[v].usual} max={worst} show={one} />)}
        <p className="small faint">From {q.moves.toLocaleString('en-US')} moves. An inaccuracy gives up at least 10% of your winning chances, a mistake at least 20% and a blunder at least 30%. A missed win lets a checkmate in up to three moves go, or turns a winning position into an even one without losing a piece.</p>
        </>}
      </section>
      <section className="card stack" aria-label="When you make mistakes" data-testid="stages">
        <h3>When you make mistakes</h3>
        <p className="small muted">Moves that gave up at least 20% of your winning chances, in every 100 moves, by move number.</p>
        {s.stages.some((x) => x.moves >= FEWEST_IN_STAGE)
          ? <Columns label="Mistakes by move number" axis="Move number" columns={s.stages.filter((x) => x.moves).map((x) => ({ label: x.label, usual: x.usual, ...(x.moves < FEWEST_IN_STAGE
              ? { value: null, about: `Only ${x.moves} ${x.moves === 1 ? 'move' : 'moves'} so far, which is too few to say.` }
              : { value: x.per100, about: `${one(x.per100)} in 100 moves${x.usual === null ? '' : `, usual ${one(x.usual)}`}. ${x.count} in ${x.moves.toLocaleString('en-US')} moves.` }) }))} />
          : <p className="small muted">There are too few moves yet. A part of the game shows up once you have played {FEWEST_IN_STAGE} moves in it.</p>}
      </section>
    </div>
  )
}
const CHANCE: Record<Chances['kind'], { name: string; about: (r: Chances['rate']) => string }> = {
  punished: { name: 'Mistakes you made use of', about: (r) => `Your opponents' mistakes offered you something ${r.of} ${r.of === 1 ? 'time' : 'times'}. You made use of it ${r.count} ${r.count === 1 ? 'time' : 'times'}.` },
  won: { name: 'Winning positions you won', about: (r) => `You had a winning position in ${games(r.of)}, and won ${r.count}.` },
  saved: { name: 'Losing positions you saved', about: (r) => `You had a losing position in ${games(r.of)}, and won or drew ${r.count}.` }
}
function Used({ s }: { s: Stats }) {
  return (
    <section className="card stack" style={{ gap: 18 }} aria-label="Chances" data-testid="chances">
      <div><h2>Chances</h2><p className="small muted">What you do when the game turns. A position counts as winning or losing when one side had at least 85% winning chances for three positions in a row.</p></div>
      <div className="pairs">
        {s.chances.map(({ kind, rate: r, usual }) => (
          <Meter key={kind} label={<b>{CHANCE[kind].name}</b>} name={CHANCE[kind].name} value={(100 * r.count) / r.of} usual={usual} show={percent}>
            <span className="small muted">{CHANCE[kind].about(r)} {r.of < FEWEST_FOR_SHARE ? 'That is too few to say much.' : `The real share is most likely between ${percent(100 * r.low)} and ${percent(100 * r.high)}.`}</span>
          </Meter>
        ))}
      </div>
    </section>
  )
}
const FEWEST_FOR_SHARE = 10
const GAP: Record<Versus['gap'], string> = { stronger: 'Stronger opponents', even: 'About as strong as you', weaker: 'Weaker opponents' }
function Rivals({ rows }: { rows: Versus[] }) {
  return (
    <section className="card stack" aria-label="Stronger and weaker opponents" data-testid="versus">
      <h3>Stronger and weaker opponents</h3>
      <p className="small muted">Your score, where a draw counts half. Stronger and weaker mean by more than 100 rating points.</p>
      {rows.map((r) => (
        <Meter key={r.gap} label={GAP[r.gap]} name={`Score against ${GAP[r.gap].toLowerCase()}`} value={(100 * r.points) / r.games} usual={r.expected} usualWord="expected" show={percent}>
          <span className="small muted">{games(r.games)}: {r.wins} won, {r.draws} drawn, {r.losses} lost.{r.games < FEWEST_FOR_SHARE && ' That is too few to say much.'}</span>
        </Meter>
      ))}
      <UsualKey>The mark shows the score to expect from the two ratings.</UsualKey>
    </section>
  )
}
function Endings({ s }: { s: Stats }) {
  const known = s.ended.reduce((n, e) => n + e.wins + e.draws + e.losses, 0)
  return (
    <section className="card stack" aria-label="How your games end" data-testid="ended">
      <h3>How your games end</h3>
      <table className="plain-table">
        <thead><tr><th scope="col">Ending</th><th scope="col">Won</th><th scope="col">Drawn</th><th scope="col">Lost</th></tr></thead>
        <tbody>{s.ended.map((e) => <tr key={e.how}><th scope="row">{e.how}</th><td>{e.wins || '–'}</td><td>{e.draws || '–'}</td><td>{e.losses || '–'}</td></tr>)}</tbody>
      </table>
      {known < s.results.games && <p className="small faint">For {games(s.results.games - known)}, how it ended is not known.</p>}
    </section>
  )
}
function Puzzles({ p }: { p: NonNullable<Stats['puzzles']> }) {
  const values = p.line.map((x) => x.value)
  return (
    <section className="card stack" aria-label="Puzzles" data-testid="puzzle-stats">
      <div><h2>Puzzles</h2><p className="small muted">You solved {p.right} of {p.tried} new {p.tried === 1 ? 'puzzle' : 'puzzles'} on the first try, or {percent((100 * p.right) / p.tried)}.</p></div>
      {values.length > 2 && <LineChart values={values} min={Math.min(...values) - 20} max={Math.max(...values) + 20} height={96} label="Puzzle rating over time" describe={(i) => `${p.line[i].label}: puzzle rating ${p.line[i].value}`} />}
    </section>
  )
}
const VIEWS = [['overview', 'Overview'], ['moves', 'Your moves'], ['results', 'Results'], ['progress', 'Progress']] as const
type View = (typeof VIEWS)[number][0]

export function Statistics() {
  const [params, setParams] = useSearchParams()
  const days = SPANS.find(([d]) => String(d) === params.get('days'))?.[0] ?? (params.get('days') === 'all' ? null : 30)
  const view: View = VIEWS.find(([v]) => v === params.get('view'))?.[0] ?? 'overview'
  const set = (next: { days?: string; view?: View }) => setParams({ ...Object.fromEntries(params), ...next }, { replace: true })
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
  // The tip about a longer time only helps when there is more to see.
  const { games: all } = useApp()
  const older = all.some((g) => g.result !== '*' && !g.drill && Date.parse(g.createdAt) < Date.now() - 30 * 86400000)
  const head = (
    <PageHeader title="Statistics" section="stats" sub="Your results so far, and what to work on next.">
      <Segmented label="Time span" value={days === null ? 'all' : String(days)} options={SPANS.map(([d, label]) => [d === null ? 'all' : String(d), label] as const)} onChange={(v) => set({ days: v })} />
    </PageHeader>
  )
  if (!s) return <div className="page">{head}{error && <div className="note bad" role="alert">{error}</div>}</div>
  return (
    <div className="page">
      {head}
      <How points={[
        'Wins, draws and losses count your finished games in the time you chose. Accuracy and mistakes need games that Stockfish has analyzed. If some are missing, press “Analyze”.',
        'Accuracy says how close your moves came to the best ones. 100% is the highest.',
        'The mark on a bar shows what is usual for players with about your rating.',
        'A number appears once there are enough moves or games for it.',
        '“Your moves”, “Results” and “Progress” have the details.'
      ]} />
      <Tip of="stats" when={s.results.games > 0 && older} done={days !== 30} />
      {error && <div className="note bad" role="alert">{error}</div>}
      <Segmented label="Part of the statistics" value={view} options={VIEWS} onChange={(v) => set({ view: v })} />
      {!s.results.games && view !== 'progress' && <Empty title={days ? `No games in the last ${days} days` : 'No games yet'}><p>Play a game or import some. Then you can see here how accurate your moves are, when you make mistakes, and what to work on.</p><div className="row"><Link className="btn primary" to="/play">Play a game</Link><Link className="btn" to="/games/import">Import games</Link></div></Empty>}
      {s.results.games > 0 && (
        <>
          {view === 'overview' && <>
          <section className="card stack" aria-label="What to work on next" data-testid="advice">
            <h2>What to work on next</h2>
            <p>{s.advice.text}</p>
            <Why facts={s.advice.why} />
            {s.advice.action && <Link className="btn primary start" to={s.advice.action.to}>{s.advice.action.label}</Link>}
            {week && <p className="small muted">Your plan for this week: {week.focus.title}. <Link to="/week">See the plan</Link></p>}
          </section>
          </>}

          {(s.waiting.length > 0 || work) && (
            <div className="card stack" role="status">
              {work
                ? <><p className="muted">Stockfish is analyzing your games. {work.left} left.</p><Bar value={work.done} max={work.total} label="Analysis progress" /><button className="btn sm start" onClick={() => { go.current = false }}>Stop after this game</button></>
                : <><p className="muted">{s.waiting.length} of these {games(s.results.games)} still {s.waiting.length === 1 ? 'needs' : 'need'} analysis, so {s.waiting.length === 1 ? 'it counts' : 'they count'} only in part.</p><button className="btn sm start" onClick={() => void analyze(s.waiting)}>Analyze {games(s.waiting.length)}</button></>}
            </div>
          )}

          {view === 'overview' && <>
          {s.reviewed > 0 && <Skills s={s} days={days} />}
          <section className="card stack" aria-label="All games">
            <h2>All games</h2>
            <p className="muted">{games(s.results.games)}: {s.results.wins} won, {s.results.draws} drawn, {s.results.losses} lost.{s.imported > 0 && ` ${s.imported} of them imported. Imported games count here, but not toward your ChessLab rating or goals.`}</p>
            <div className="accuracy" style={TILES}>
              <Tile label="Accuracy" f={s.accuracy} days={days} show={percent} />
              <Tile label="Pawns lost per game" f={s.lost} days={days} show={one} />
              <Tile label="Tactical mistakes per game" f={s.mistakes.tactical} days={days} show={one} />
              <Tile label="Positional mistakes per game" f={s.mistakes.positional} days={days} show={one} />
            </div>
            <p className="small faint">Pawns lost is what Stockfish says your moves gave away. Tactical mistakes lose pieces, miss a win of material, or have to do with checkmate. Positional ones are the rest.</p>
          </section>
          </>}

          {view === 'moves' && <>
            {!s.quality && <p className="muted">This needs games that Stockfish has analyzed.</p>}
            {s.quality && <Usual s={s} />}
            {s.quality && <Moves s={s} />}
            {s.chances.length > 0 && <Used s={s} />}
            {(s.endgames.length > 0 || s.conversion.length > 0) && (
              <div className="card stack" data-testid="endgames">
                <h3>Endgames</h3>
                {s.conversion.map((c) => <p key={c.lead} className="small"><b>{c.lead === 'pawn' ? 'A pawn or two ahead' : 'A piece or more ahead'}</b><br /><span className="muted">You won {c.wins} of {c.games}. {c.games < FEWEST_GAMES ? 'Not enough games yet to compare.' : `Players on Lichess win about ${Math.round(c.typical * 10)} in 10.`}</span></p>)}
                {s.endgames.map(({ kind, figure: f }) => <div key={kind} className="small"><b>{END_KINDS[kind]}</b> <span className="muted num">{one(f.now!)}% lost per move</span><br /><Trend f={f} days={days} show={(n) => `${one(n)}%`} /></div>)}
              </div>
            )}
          <section className="card stack" style={{ gap: 18 }} aria-label="Most common patterns">
            <h2>Most common patterns</h2>
            {s.patterns.length ? s.patterns.slice(0, 5).map((d) => <Pattern key={d.key} d={d} />) : <p className="muted">Not enough examples yet. A pattern needs three examples in two games.</p>}
          </section>
          </>}

          {view === 'results' && <div className="grid wide">
            {s.versus.length > 0 && <Rivals rows={s.versus} />}
            {s.ended.length > 0 && <Endings s={s} />}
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
          </div>}
        </>
      )}

      {view === 'progress' && <>
        {s.puzzles && <Puzzles p={s.puzzles} />}
        {s.months.length > 1 && <Months months={s.months} />}
        {(s.training.length > 0 || s.returned.length > 0) && <Practiced s={s} />}
        {!s.puzzles && s.months.length < 2 && !s.training.length && !s.returned.length && <Empty title="Nothing to compare yet"><p>After some practice, and games in more than one month, you will see here how you are doing over time.</p><div className="row"><Link className="btn primary" to="/practice">Practice</Link></div></Empty>}
      </>}
    </div>
  )
}
