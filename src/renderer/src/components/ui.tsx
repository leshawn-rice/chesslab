import { SectionBadge, type Section } from './sections'
import { Fragment, useRef, type ReactNode } from 'react'
import { ChevronLeft, Cpu, Fish, GraduationCap, MessageSquareText, VenetianMask, Waves } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { GameRecord } from '@shared/api'
import type { Bot } from '@shared/bots'
import { PIECES } from './pieces'
import { useArrows } from './useArrows'

/** Bold and italics in a line of lesson text. Builds elements, never raw HTML. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) =>
    part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('*') && part.length > 2 ? <em key={i}>{part.slice(1, -1)}</em> : <Fragment key={i}>{part}</Fragment>
  )
}
export function Prose({ md }: { md: string }) {
  return (
    <div className="prose">
      {md.trim().split(/\n\s*\n/).map((block, i) =>
        block.startsWith('- ') ? <ul key={i}>{block.split(/\n- /).map((li, j) => <li key={j}>{inline(li.replace(/^- /, ''))}</li>)}</ul>
          : /^1\. .*\n2\. /.test(block) ? <ol key={i}>{block.split(/\n\d+\. /).map((li, j) => <li key={j}>{inline(li.replace(/^1\. /, ''))}</li>)}</ol> : <p key={i}>{inline(block)}</p>
      )}
    </div>
  )
}
const PORTRAITS: Record<string, [piece: string, hue: string]> = {
  pip: ['wP', 'green'], greta: ['wN', 'orange'], milo: ['wB', 'blue'], nadia: ['wR', 'pink'], otto: ['wQ', 'gold'], maia: ['wK', 'red'],
  tilda: ['bQ', 'pink'], hugo: ['bN', 'green'], vera: ['bR', 'blue'], soren: ['bB', 'gold'], iris: ['bK', 'orange'],
  rosa: ['bP', 'red'], felix: ['wP', 'blue'], dana: ['wR', 'green']
}
/** An opponent's portrait. */
export function Badge({ bot, size = '' }: { bot: Pick<Bot, 'kind'> & { id?: string }; size?: '' | 'sm' | 'lg' }) {
  const [piece, hue] = PORTRAITS[bot.id ?? ''] ?? []
  const px = size === 'lg' ? 40 : size === 'sm' ? 19 : 26
  const Icon = bot.id === 'stockfish-full' ? Waves : bot.kind === 'coach' ? GraduationCap : bot.kind === 'double' ? VenetianMask : bot.kind === 'stockfish' ? Fish : bot.kind === 'llm' ? MessageSquareText : Cpu
  return (
    <span className={`badge ${size} ${piece?.startsWith('b') ? 'bright' : ''} ${hue ?? (bot.kind === 'coach' ? 'gold' : bot.kind === 'double' ? 'pink' : bot.kind === 'stockfish' ? 'blue' : bot.kind === 'llm' ? 'pink' : '')}`} aria-hidden>
      {piece ? PIECES[piece]({ svgStyle: { width: '84%', height: '84%' } }) : <Icon size={px} />}
    </span>
  )
}

export const Bar = ({ value, max, label, loss }: { value: number; max: number; label: string; /** More is worse. */ loss?: boolean }) => (
  <div className={`bar ${loss ? 'loss' : max > 0 && value >= max ? 'done' : ''}`} role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={max}><i style={{ width: `${max ? (100 * value) / max : 0}%` }} /></div>
)

export function PageHeader({ title, section, sub, back, children }: { title: string; /** Shows the section's icon beside the title. */ section?: Section; sub?: ReactNode; back?: { to: string; label: string }; children?: ReactNode }) {
  return (
    <header className="page-head">
      {section && <SectionBadge of={section} size="md" />}
      <div className="grow">
        {back && <Back {...back} />}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children}
    </header>
  )
}
export const Back = ({ to, label }: { to: string; label: string }) => <Link className="back" to={to}><ChevronLeft size={16} aria-hidden />{label}</Link>

/** What a game is called at the top of its screen. */
export const gameTitle = (g: Pick<GameRecord, 'botId' | 'botName' | 'drill'>) => g.drill?.title ?? `Game with ${g.botId === 'coach' ? 'the coach' : g.botId === 'double' ? 'your double' : g.botName}`

/** One choice out of a few, always visible. */
export function Segmented<T extends string | number>({ label, value, options, onChange, fill }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; fill?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const keys = useArrows(box)
  return (
    <div ref={box} {...keys} className={`seg ${fill ? 'fill' : ''}`} role="group" aria-label={label}>
      {options.map(([v, l]) => <button type="button" key={v} className={`btn ${v === value ? 'on' : ''}`} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

/** Says why a place is empty and what to do about it. */
export function Empty({ title, children, piece = 'bN' }: { title: string; children?: ReactNode; piece?: string }) {
  return <div className="card empty"><span className="art" aria-hidden>{PIECES[piece]()}</span><h2>{title}</h2>{children}</div>
}
/** Puzzle themes by group, for menus. */
export const THEME_GROUPS: Record<string, Record<string, string>> = {
  Tactics: {
    hangingPiece: 'Hanging pieces', fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discoveredAttack: 'Discovered attacks', discoveredCheck: 'Discovered checks', doubleCheck: 'Double checks', trappedPiece: 'Trapped pieces',
    capturingDefender: 'Removing the defender', deflection: 'Deflection', attraction: 'Attraction', sacrifice: 'Sacrifices', intermezzo: 'In-between moves', clearance: 'Clearing the way',
    interference: 'Interference', xRayAttack: 'X-rays', quietMove: 'Quiet moves', attackingF2F7: 'Attacks on f2 and f7', enPassant: 'En passant'
  },
  Defense: { keepSafe: 'Protect your pieces', defensiveMove: 'Defend with one move', equality: 'Save the game' },
  Checkmates: {
    mateIn1: 'Mate in one', mateIn2: 'Mate in two', mateIn3: 'Mate in three', mateIn4: 'Mate in four', backRankMate: 'Back-rank mates', smotheredMate: 'Smothered mates',
    operaMate: 'Opera mate', anastasiaMate: "Anastasia's mate", arabianMate: 'Arabian mate', bodenMate: "Boden's mate", blindSwineMate: 'Rooks on the seventh', dovetailMate: 'Dovetail mate',
    swallowstailMate: "Swallow's tail mate", epauletteMate: 'Epaulette mate', hookMate: 'Hook mate', morphysMate: "Morphy's mate", pillsburysMate: "Pillsbury's mate", doubleBishopMate: 'Two-bishop mate',
    cornerMate: 'Corner mate', vukovicMate: "Vukovic's mate", killBoxMate: 'Kill box mate', triangleMate: 'Triangle mate', balestraMate: 'Balestra mate'
  },
  Endgames: {
    endgame: 'Endgames', pawnEndgame: 'Pawn endgames', rookEndgame: 'Rook endgames', bishopEndgame: 'Bishop endgames', knightEndgame: 'Knight endgames', queenEndgame: 'Queen endgames',
    queenRookEndgame: 'Queen and rook endgames', promotion: 'Promotion', underPromotion: 'Underpromotion', zugzwang: 'Zugzwang'
  }
}
export const THEMES: Record<string, string> = Object.assign({}, ...Object.values(THEME_GROUPS))
