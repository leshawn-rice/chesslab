import { Link } from 'react-router-dom'
import { ratingHistory } from '@shared/rating'
import { useApp } from '../state'
import { LineChart } from '../components/LineChart'

export function Home() {
  const { courses, games, progress } = useApp()
  const lessons = courses.filter((c) => c.kind === 'interactive').flatMap((c) => c.lessons.map((l) => ({ ...l, course: c.title })))
  const next = lessons.find((l) => !progress.lessons[l.id]?.done)
  const open = games.find((g) => g.result === '*' && g.botId !== 'imported')
  const ratings = ratingHistory([...games].reverse())
  const unreviewed = games.find((g) => g.result !== '*' && !g.evals && g.moves.length > 3)
  const low = Math.min(...ratings), high = Math.max(...ratings)
  return (
    <div className="page">
      <h1>{games.length || Object.keys(progress.lessons).length ? 'Welcome back' : 'Welcome to ChessLab'}</h1>
      <div className="card stack" style={{ padding: 24 }}>
        {next ? (
          <>
            <span className="small muted">{next.course}</span>
            <h2>{next.title}</h2>
            <p className="muted">{next.summary}</p>
            <Link className="btn primary" style={{ alignSelf: 'start' }} to={`/lesson/${next.id}`}>{progress.lessons[next.id]?.step ? 'Continue lesson' : 'Start lesson'}</Link>
          </>
        ) : (
          <><h2>You have finished every lesson</h2><p className="muted">Keep going with the video courses, which reach up to about 2000.</p><Link className="btn primary" style={{ alignSelf: 'start' }} to="/videos">Video courses</Link></>
        )}
      </div>
      <div className="grid">
        <div className="card stack">
          <h3>Play</h3>
          <p className="muted">{open ? `Your game against ${open.botName} is waiting.` : 'Pick an opponent at your level, or add your own.'}</p>
          <div className="row wrap" style={{ marginTop: 'auto' }}>{open && <Link className="btn" to={`/game/${open.id}`}>Resume</Link>}<Link className="btn" to="/play">New game</Link></div>
        </div>
        <div className="card stack">
          <h3>Puzzles</h3>
          <p className="muted">{progress.puzzlesDue > 0 ? `${progress.puzzlesDue} missed ${progress.puzzlesDue === 1 ? 'puzzle is' : 'puzzles are'} ready for another try.` : `You have solved ${progress.puzzlesSolved}. Your puzzle rating is ${progress.puzzleRating}.`}</p>
          <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to={progress.puzzlesDue > 0 ? '/puzzles?review=1' : '/puzzles'}>{progress.puzzlesDue > 0 ? 'Review' : 'Solve puzzles'}</Link>
        </div>
        <div className="card stack">
          <h3>Playing rating</h3>
          {ratings.length > 2
            ? <LineChart values={ratings} min={low - 10} max={high + 10} height={64} label={`Rating over ${ratings.length - 1} games, now ${ratings.at(-1)}`} describe={(i) => (i === 0 ? `Start: ${ratings[0]}` : `After game ${i}: ${ratings[i]}`)} />
            : <p className="muted">{ratings.at(-1)}. It moves when you finish games without hints or takebacks.</p>}
          {unreviewed && <Link className="btn" style={{ alignSelf: 'start', marginTop: 'auto' }} to={`/review/${unreviewed.id}`}>Review your last game</Link>}
        </div>
      </div>
    </div>
  )
}
