import { BookOpen, Bot, ChartNoAxesColumn, GraduationCap, Home, Library, Microscope, NotebookPen, Puzzle, Settings, Swords, Target, Video, type LucideIcon } from 'lucide-react'

/** The parts of the app. Each has one icon and one color (--sec-… in tokens.css), used in the sidebar, on its page and on Home. */
export const SECTIONS = {
  home: { to: '/', name: 'Home', icon: Home },
  play: { to: '/play', name: 'Play', icon: Swords },
  coach: { to: '/coach', name: 'Coach', icon: GraduationCap },
  games: { to: '/games', name: 'My games', icon: Library },
  analysis: { to: '/analysis', name: 'Analysis', icon: Microscope },
  bots: { to: '/bots', name: 'My bots', icon: Bot },
  lessons: { to: '/learn', name: 'Lessons', icon: BookOpen },
  videos: { to: '/videos', name: 'Video courses', icon: Video },
  notebooks: { to: '/notebooks', name: 'Playbooks', icon: NotebookPen },
  practice: { to: '/practice', name: 'Practice', icon: Target },
  puzzles: { to: '/puzzles', name: 'Puzzles', icon: Puzzle },
  stats: { to: '/stats', name: 'Statistics', icon: ChartNoAxesColumn },
  settings: { to: '/settings', name: 'Settings', icon: Settings }
} satisfies Record<string, { to: string; name: string; icon: LucideIcon }>
export type Section = keyof typeof SECTIONS

const hue = (of: Section) => ({ '--hue': `var(--sec-${of})` }) as React.CSSProperties

/** A section's icon: outlined in its color and lightly filled with it. */
export function SectionIcon({ of, size = 20 }: { of: Section; size?: number }) {
  const Icon = SECTIONS[of].icon
  return <Icon size={size} className="sec-icon" style={hue(of)} aria-hidden />
}
/** The same icon on a tile, for headings and cards. */
export function SectionBadge({ of, size = 'sm' }: { of: Section; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`badge section ${size === 'md' ? '' : size}`} style={hue(of)} aria-hidden><SectionIcon of={of} size={{ sm: 20, md: 26, lg: 38 }[size]} /></span>
}
