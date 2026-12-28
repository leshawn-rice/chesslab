import { useEffect, useRef } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { BookOpen, Bot as BotIcon, GraduationCap, Home as HomeIcon, Library, Microscope, Puzzle, Settings as SettingsIcon, Swords, Target, Video, type LucideIcon } from 'lucide-react'
import { useApp } from './state'
import { Trouble } from './components/Trouble'
import { PIECES } from './components/pieces'
import { Home } from './pages/Home'
import { Learn, CoursePage } from './pages/Learn'
import { LessonPage } from './pages/Lesson'
import { Play } from './pages/Play'
import { GamePage } from './pages/Game'
import { Puzzles } from './pages/Puzzles'
import { Practice } from './pages/Practice'
import { PracticeSession } from './pages/PracticeSession'
import { Squares } from './pages/Squares'
import { TimedPuzzles } from './pages/TimedPuzzles'
import { Positions } from './pages/Positions'
import { OpeningPage, Openings } from './pages/OpeningTrainer'
import { PlacementPage } from './pages/Placement'
import { ImportGames } from './pages/ImportGames'
import { Drill } from './pages/Drill'
import { KnightRoutes } from './pages/KnightRoutes'
import { Games } from './pages/Games'
import { ReviewPage } from './pages/Review'
import { AnalysisPage } from './pages/Analysis'
import { SetupPage } from './pages/Setup'
import { Bots } from './pages/Bots'
import { CoachPage } from './pages/Coach'
import { SettingsPage } from './pages/Settings'

interface Item { to: string; name: string; icon: LucideIcon }
/** The sidebar. A new screen needs one line here and a route below. */
const NAV: Array<{ label: string; items: Item[] }> = [
  { label: '', items: [{ to: '/', name: 'Home', icon: HomeIcon }] },
  { label: 'Games', items: [{ to: '/play', name: 'Play', icon: Swords }, { to: '/coach', name: 'Coach', icon: GraduationCap }, { to: '/games', name: 'My games', icon: Library }, { to: '/analysis', name: 'Analysis', icon: Microscope }, { to: '/bots', name: 'My bots', icon: BotIcon }] },
  { label: 'Learn', items: [{ to: '/learn', name: 'Lessons', icon: BookOpen }, { to: '/videos', name: 'Video courses', icon: Video }] },
  { label: 'Train', items: [{ to: '/practice', name: 'Practice', icon: Target }, { to: '/puzzles', name: 'Puzzles', icon: Puzzle }] }
]
function NavItem({ to, name, icon: Icon, count = 0 }: Item & { count?: number }) {
  return (
    <NavLink to={to} end={to === '/'} className="nav-item" title={name}>
      <Icon size={19} aria-hidden /><span>{name}</span>
      {count > 0 && <span className="tag gold count" title="Missed puzzles due for review">{count}</span>}
    </NavLink>
  )
}

export function App() {
  const { progress } = useApp()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    main.current?.scrollTo(0, 0)
    // The Tab key goes on from the new screen, not from the menu.
    if (!first.current && !main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true })
    first.current = false
  }, [pathname])
  return (
    <div className="app">
      <button className="btn skip" onClick={() => main.current?.focus()}>Jump to the page</button>
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><span className="brand-mark" aria-hidden>{PIECES.wN()}</span><span>ChessLab</span></div>
        {NAV.map(({ label, items }) => (
          <div key={label} className="nav-group">
            {label && <span className="nav-label">{label}</span>}
            {items.map((i) => <NavItem key={i.to} {...i} count={i.to === '/puzzles' ? progress.puzzlesDue : 0} />)}
          </div>
        ))}
        <div className="nav-foot"><NavItem to="/settings" name="Settings" icon={SettingsIcon} /></div>
      </nav>
      <div className="titlebar" />
      <main ref={main} tabIndex={-1}>
        <Trouble key={pathname}><Routes>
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
          <Route path="/practice/timed" element={<TimedPuzzles />} />
          <Route path="/practice/squares" element={<Squares />} />
          <Route path="/practice/knight" element={<KnightRoutes />} />
          <Route path="/practice/threats" element={<Drill key="t" kind="threats" />} />
          <Route path="/practice/visualize" element={<Drill key="v" kind="visualize" />} />
          <Route path="/practice/session" element={<PracticeSession />} />
          <Route path="/placement" element={<PlacementPage />} />
          <Route path="/games" element={<Games />} />
          <Route path="/games/import" element={<ImportGames />} />
          <Route path="/review/:id" element={<ReviewPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/analysis/setup" element={<SetupPage />} />
          <Route path="/bots" element={<Bots />} />
          <Route path="/coach" element={<CoachPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes></Trouble>
      </main>
    </div>
  )
}
