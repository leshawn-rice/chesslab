import { useEffect, useRef } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { BookOpen, Bot as BotIcon, Home as HomeIcon, Library, Puzzle, Settings as SettingsIcon, Swords, Target, Video } from 'lucide-react'
import { useApp } from './state'
import { Home } from './pages/Home'
import { Learn, CoursePage } from './pages/Learn'
import { LessonPage } from './pages/Lesson'
import { Play } from './pages/Play'
import { GamePage } from './pages/Game'
import { Puzzles } from './pages/Puzzles'
import { Practice } from './pages/Practice'
import { PracticeSession } from './pages/PracticeSession'
import { Positions } from './pages/Positions'
import { OpeningPage, Openings } from './pages/OpeningTrainer'
import { Games } from './pages/Games'
import { ReviewPage } from './pages/Review'
import { Bots } from './pages/Bots'
import { SettingsPage } from './pages/Settings'

export function App() {
  const { progress } = useApp()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => { main.current?.scrollTo(0, 0) }, [pathname])
  const items = [
    ['/', 'Home', HomeIcon], ['/learn', 'Lessons', BookOpen], ['/videos', 'Video courses', Video], ['/play', 'Play', Swords],
    ['/puzzles', 'Puzzles', Puzzle], ['/practice', 'Practice', Target], ['/games', 'My games', Library], ['/bots', 'My bots', BotIcon], ['/settings', 'Settings', SettingsIcon]
  ] as const
  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><span aria-hidden>♞</span><span>ChessLab</span></div>
        {items.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className="nav-item" title={label}>
            <Icon size={18} aria-hidden /><span>{label}</span>
            {to === '/puzzles' && progress.puzzlesDue > 0 && <span className="tag count" title="Missed puzzles due for review">{progress.puzzlesDue}</span>}
          </NavLink>
        ))}
      </nav>
      <main ref={main}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/learn" element={<Learn key="i" kind="interactive" />} />
          <Route path="/videos" element={<Learn key="v" kind="video" />} />
          <Route path="/course/:id" element={<CoursePage />} />
          <Route path="/lesson/:id" element={<LessonPage />} />
          <Route path="/play" element={<Play />} />
          <Route path="/game/:id" element={<GamePage />} />
          <Route path="/puzzles" element={<Puzzles />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/practice/positions" element={<Positions />} />
          <Route path="/practice/openings" element={<Openings />} />
          <Route path="/practice/openings/:id" element={<OpeningPage />} />
          <Route path="/practice/session" element={<PracticeSession />} />
          <Route path="/games" element={<Games />} />
          <Route path="/review/:id" element={<ReviewPage />} />
          <Route path="/bots" element={<Bots />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
