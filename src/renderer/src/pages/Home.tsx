import { ArrowRight, ChevronRight, GraduationCap, Puzzle, Swords } from 'lucide-react'
import { Chess } from 'chess.js'
import { Link, Navigate } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import { myColor } from '@shared/insights'
import { knows, readPlacement } from '@shared/placement'
import { ratingHistory } from '@shared/rating'
import { useApp } from '../state'
import { CourseArt } from '../components/CourseArt'
import { GoalCards } from '../components/Goals'
import { LineChart } from '../components/LineChart'
import { MiniBoard } from '../components/MiniBoard'
import { Badge, Bar, PageHeader } from '../components/ui'

function position(g: GameRecord): string {
  const c = new Chess(g.startFen)
  for (const m of g.moves) c.move(m)
  return c.fen()
}

export function Home() {
  const { bots, courses, games, progress, settings } = useApp()
  const placement = readPlacement(settings.placement)
  const interactive = courses.filter((c) => c.kind === 'interactive')
  const lessons = interactive.flatMap((course) => course.lessons.map((lesson) => ({ lesson, course })))
  const undone = lessons.filter(({ lesson }) => !progress.lessons[lesson.id]?.done)
  // Placement marks what can be skipped. Without anything else left, go back to those.
  const next = undone.find(({ course, lesson }) => !knows(placement, course, lesson)) ?? undone[0]
  const done = lessons.filter(({ lesson }) => progress.lessons[lesson.id]?.done).length
  const open = games.find((g) => g.result === '*' && g.botId !== 'imported')
  const ratings = ratingHistory([...games].reverse(), placement)
  const finished = games.filter((g) => g.result !== '*' && g.moves.length > 3)
  const unreviewed = finished.find((g) => !g.evals)
  const low = Math.min(...ratings), high = Math.max(...ratings)
  const fresh = !games.length && !Object.keys(progress.lessons).length
  const courseDone = next ? next.course.lessons.filter((l) => progress.lessons[l.id]?.done).length : 0
  if (fresh && !settings.placement && !progress.puzzlesSolved) return <Navigate to="/placement" replace />
  return (
    <div className="page">
      <PageHeader title={fresh ? 'Welcome to ChessLab' : 'Welcome back'} sub={fresh ? 'Learn by moving the pieces, then try what you learned against an opponent at your level.' : undefined} />
      <section className="card hero">
        {next ? (
          <>
            <div className="stack start" style={{ width: '100%' }}>
              <span className="eyebrow">{next.course.title}</span>
              <h2 style={{ fontSize: 'var(--fs-2xl)' }}>{next.lesson.title}</h2>
              <p className="muted">{next.lesson.summary}</p>
              <div className="row" style={{ maxWidth: 380, margin: '4px 0 6px' }}>
                <div className="grow"><Bar value={courseDone} max={next.course.lessons.length} label={`${next.course.title} progress`} /></div>
                <span className="small faint num">{courseDone} of {next.course.lessons.length} lessons</span>
              </div>
              <div className="row wrap">
                <Link className="btn primary lg" to={`/lesson/${next.lesson.id}`}>{progress.lessons[next.lesson.id]?.step ? 'Continue lesson' : 'Start lesson'} <ArrowRight size={18} /></Link>
                {fresh && !placement?.rating && <Link className="btn quiet lg" to="/placement">Find my level</Link>}
              </div>
            </div>
            <CourseArt course={next.course} lesson={next.lesson} />
          </>
        ) : (
          <><div className="stack"><h2 style={{ fontSize: 'var(--fs-2xl)' }}>You have finished every lesson</h2><p className="muted">Keep going with the video courses, which reach up to about 2000.</p><Link className="btn primary lg start" to="/videos">Video courses</Link></div><MiniBoard fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" /></>
        )}
      </section>
      <div className="grid">
        <section className="card stack">
          <div className="row"><span className="badge sm green" aria-hidden><Swords size={19} /></span><h3>Play</h3></div>
          {open ? (
            <div className="row" style={{ gap: 14 }}>
              <MiniBoard fen={position(open)} orientation={open.playerColor === 'w' ? 'white' : 'black'} width={92} />
              <p className="muted">Your game against {open.botName} is waiting.</p>
            </div>
          ) : <p className="muted">Pick an opponent at your level, or add your own.</p>}
          <div className="row wrap push">{open && <Link className="btn" to={`/game/${open.id}`}>Resume</Link>}<Link className={`btn ${open ? 'quiet' : ''}`} to="/play">New game</Link></div>
        </section>
        <section className="card stack">
          <div className="row"><span className="badge sm orange" aria-hidden><Puzzle size={19} /></span><h3>Puzzles</h3></div>
          <p className="muted">{progress.puzzlesDue > 0 ? `${progress.puzzlesDue} missed ${progress.puzzlesDue === 1 ? 'puzzle is' : 'puzzles are'} ready for another try.` : 'Short positions from real games, chosen to match your rating.'}</p>
          <Link className="btn start push" to={progress.puzzlesDue > 0 ? '/puzzles?review=1' : '/puzzles'}>{progress.puzzlesDue > 0 ? 'Review' : 'Solve puzzles'}</Link>
        </section>
        <section className="card stack">
          <div className="row"><span className="badge sm gold" aria-hidden><GraduationCap size={19} /></span><h3>Coach</h3></div>
          <p className="muted">{unreviewed ? `Go through your game against ${unreviewed.botId === 'coach' ? 'the coach' : unreviewed.botName} together, or play one with comments as you go.` : 'Play a game with comments on every move. The coach also goes through your finished games with you.'}</p>
          <div className="row wrap push">{unreviewed && <Link className="btn" to={`/review/${unreviewed.id}`}>Review it</Link>}<Link className={`btn ${unreviewed ? 'quiet' : ''}`} to="/coach">Play the coach</Link></div>
        </section>
      </div>
      {!fresh && <GoalCards />}
      {!fresh && (
        <section className="section">
          <h2>Your progress</h2>
          <div className="card flush">
            <div className="stats">
              <div className="stat"><span className="small muted">Playing rating</span><span className="value">{ratings.at(-1)}</span></div>
              <div className="stat"><span className="small muted">Puzzle rating</span><span className="value">{progress.puzzleRating}</span></div>
              <div className="stat"><span className="small muted">Puzzles solved</span><span className="value">{progress.puzzlesSolved}</span></div>
              <div className="stat"><span className="small muted">Lessons finished</span><span className="value">{done}<span className="small faint"> of {lessons.length}</span></span></div>
            </div>
            <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border)' }}>
              {ratings.length > 2
                ? <LineChart values={ratings} min={low - 10} max={high + 10} height={96} label={`Rating over time, now ${ratings.at(-1)}`} describe={(i) => (i === 0 ? `Starting rating: ${ratings[0]}` : `Rating: ${ratings[i]}`)} />
                : <p className="small muted">Your playing rating moves when you finish games without hints or takebacks.</p>}
            </div>
          </div>
        </section>
      )}
      {finished.length > 0 && (
        <section className="section">
          <div className="section-head"><h2 className="grow">Recent games</h2><Link className="small" to="/games">All games</Link></div>
          <div className="card flush">
            {finished.slice(0, 3).map((g) => {
              const draw = g.result === '1/2-1/2', won = (g.result === '1-0') === (g.playerColor === 'w')
              return (
                <Link key={g.id} className="lesson-row" to={`/review/${g.id}`}>
                  <Badge size="sm" bot={bots.find((b) => b.id === g.botId) ?? { kind: 'uci' }} />
                  <span className="grow"><b>{g.botName}</b> <span className="small muted">{g.botRating ?? ''}</span><br /><span className="small muted">{g.ending || 'Imported'}</span></span>
                  {myColor(g) && g.result !== '*' && <span className={`tag ${draw ? '' : won ? 'good' : 'bad'}`}>{draw ? 'Draw' : won ? 'Won' : 'Lost'}</span>}
                  <ChevronRight size={18} className="faint" aria-hidden />
                </Link>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
