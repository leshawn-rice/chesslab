import { useRef } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useApp } from './state'
import { Trouble } from './components/Trouble'
import { PIECES } from './components/pieces'
import { SectionIcon, SECTIONS, type Section } from './components/sections'
import { focusScreen, useScreenFocus } from './components/useScreenFocus'
import { Home } from './pages/Home'
import { Learn, CoursePage } from './pages/Learn'
import { LessonPage } from './pages/Lesson'
import { Play } from './pages/Play'
import { GamePage } from './pages/Game'
import { Gauntlet } from './pages/Gauntlet'
import { Puzzles } from './pages/Puzzles'
import { Practice } from './pages/Practice'
import { PracticeSession } from './pages/PracticeSession'
import { Squares } from './pages/Squares'
import { TimedPuzzles } from './pages/TimedPuzzles'
import { Positions } from './pages/Positions'
import { Spar } from './pages/Spar'
import { OpeningPage, Openings } from './pages/OpeningTrainer'
import { OpeningIdeas } from './pages/OpeningIdeas'
import { CopyPlayer } from './pages/CopyPlayer'
import { DoublePage } from './pages/Double'
import { OpeningResultsPage } from './pages/OpeningResults'
import { RepertoirePage } from './pages/Repertoire'
import { RepertoireCheck } from './pages/RepertoireCheck'
import { Unhandled } from './components/Unhandled'
import { RepertoirePractice } from './pages/RepertoirePractice'
import { PlacementPage } from './pages/Placement'
import { ImportGames } from './pages/ImportGames'
import { Calculate } from './pages/Calculate'
import { Collections } from './pages/Collections'
import { Drill } from './pages/Drill'
import { Routes as PieceRoutes } from './pages/Routes'
import { Attacks } from './pages/Attacks'
import { Rebuild } from './pages/Rebuild'
import { Games } from './pages/Games'
import { ReviewPage } from './pages/Review'
import { AnalysisPage } from './pages/Analysis'
import { ChapterPractice } from './pages/ChapterPractice'
import { ChapterPage } from './pages/Chapter'
import { NotebookPage, Notebooks } from './pages/Notebooks'
import { SetupPage } from './pages/Setup'
import { Bots } from './pages/Bots'
import { CoachPage } from './pages/Coach'
import { WeekPage } from './pages/Week'
import { Statistics } from './pages/Statistics'
import { SettingsPage } from './pages/Settings'
import { SharePage } from './pages/Share'

/** The sidebar. A new screen needs a section in sections.tsx, its name here and a route below. */
const NAV: Array<{ label: string; items: Section[] }> = [
  { label: '', items: ['home'] },
  { label: 'Games', items: ['play', 'coach', 'games', 'analysis', 'bots'] },
  { label: 'Learn', items: ['lessons', 'videos', 'notebooks'] },
  { label: 'Train', items: ['practice', 'puzzles', 'stats'] }
]
function NavItem({ of, count = 0 }: { of: Section; count?: number }) {
  const { to, name } = SECTIONS[of]
  return (
    <NavLink to={to} end={to === '/'} className="nav-item" title={name}>
      <SectionIcon of={of} /><span>{name}</span>
      {count > 0 && <span className="tag gold count" title="Missed puzzles due for review">{count}<span className="sr"> missed puzzles due</span></span>}
    </NavLink>
  )
}

export function App() {
  const { progress } = useApp()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useScreenFocus(main, pathname)
  return (
    <div className="app">
      <button className="btn skip" onClick={() => focusScreen(main.current)}>Jump to the page</button>
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><span className="brand-mark" aria-hidden>{PIECES.wN()}</span><span>ChessLab</span></div>
        {NAV.map(({ label, items }) => (
          <div key={label} className="nav-group">
            {label && <span className="nav-label">{label}</span>}
            {items.map((i) => <NavItem key={i} of={i} count={i === 'puzzles' ? progress.puzzlesDue : 0} />)}
          </div>
        ))}
        <div className="nav-foot"><NavItem of="settings" /></div>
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
          <Route path="/gauntlet" element={<Gauntlet />} />
          <Route path="/double" element={<DoublePage key="double" />} />
          <Route path="/double/new" element={<CopyPlayer />} />
          <Route path="/double/:id" element={<DoublePage />} />
          <Route path="/game/:id" element={<GamePage />} />
          <Route path="/puzzles" element={<Puzzles />} />
          <Route path="/puzzles/collections" element={<Collections />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/practice/positions" element={<Positions />} />
          <Route path="/practice/spar" element={<Spar />} />
          <Route path="/practice/openings" element={<Openings />} />
          <Route path="/practice/openings/:id" element={<OpeningPage />} />
          <Route path="/practice/repertoire" element={<RepertoirePage />} />
          <Route path="/practice/repertoire/check" element={<RepertoireCheck />} />
          <Route path="/practice/repertoire/practice" element={<RepertoirePractice />} />
          <Route path="/practice/openings/results" element={<OpeningResultsPage />} />
          <Route path="/practice/openings/:id/ideas" element={<OpeningIdeas />} />
          <Route path="/practice/timed" element={<TimedPuzzles />} />
          <Route path="/practice/squares" element={<Squares />} />
          <Route path="/practice/knight" element={<PieceRoutes key="n" mode="knight" />} />
          <Route path="/practice/bishop" element={<PieceRoutes key="b" mode="bishop" />} />
          <Route path="/practice/attacks" element={<Attacks />} />
          <Route path="/practice/rebuild" element={<Rebuild />} />
          <Route path="/practice/threats" element={<Drill key="t" kind="threats" />} />
          <Route path="/practice/pins" element={<Drill key="p" kind="pins" />} />
          <Route path="/practice/visualize" element={<Drill key="v" kind="visualize" />} />
          <Route path="/practice/think" element={<Calculate />} />
          <Route path="/practice/session" element={<PracticeSession />} />
          <Route path="/placement" element={<PlacementPage />} />
          <Route path="/games" element={<Games />} />
          <Route path="/games/import" element={<ImportGames />} />
          <Route path="/review/:id" element={<ReviewPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/analysis/setup" element={<SetupPage />} />
          <Route path="/notebooks" element={<Notebooks />} />
          <Route path="/notebooks/:id" element={<NotebookPage />} />
          <Route path="/notebooks/:id/:chapter" element={<ChapterPage />} />
          <Route path="/notebooks/:id/:chapter/practice" element={<ChapterPractice />} />
          <Route path="/bots" element={<Bots />} />
          <Route path="/coach" element={<CoachPage />} />
          <Route path="/week" element={<WeekPage />} />
          <Route path="/stats" element={<Statistics />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/:part" element={<SettingsPage />} />
          <Route path="/settings/share" element={<SharePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes></Trouble>
        <Unhandled key={`failed ${pathname}`} />
      </main>
    </div>
  )
}
