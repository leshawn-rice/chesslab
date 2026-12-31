import { useRef, type CSSProperties, type ReactNode } from 'react'
import { Archive, GraduationCap, Info, Keyboard, Microscope, Palette, ShieldCheck, Volume2, type LucideIcon } from 'lucide-react'
import { readPlacement } from '@shared/placement'
import { Link, useParams } from 'react-router-dom'
import { canUseModel } from '@shared/bots'
import { QUALITIES, qualityOf, type Quality } from '@shared/review'
import { useApp } from '../state'
import { audioSettings } from '../audio'
import { BOARD_COLORS, boardColors } from '@shared/board-colors'
import { AudioSettings } from '../components/AudioSettings'
import { UpdateSettings } from '../components/UpdateSettings'
import { BackupSettings } from '../components/BackupSettings'
import { TableSettings } from '../components/TableSettings'
import { PrivacySettings } from '../components/Privacy'
import { ReportSettings } from '../components/ReportSettings'
import { ResetSettings } from '../components/ResetSettings'
import { CoachSetup } from '../components/CoachSetup'
import { MiniBoard } from '../components/MiniBoard'
import { PIECE_SETS, type PieceSet } from '../components/piece-sets'
import { SETS } from '../components/pieces'
import { useArrows } from '../components/useArrows'
import { SectionBadge } from '../components/sections'
import { Segmented } from '../components/ui'

/** A position with every kind of piece on both colors of square. */
const PREVIEW = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5'

function Choices({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  return <div ref={box} {...useArrows(box)} className="swatches" role="group" aria-label={label}>{children}</div>
}

function Appearance() {
  const { settings, setSetting } = useApp()
  const board = settings.board ?? 'green'
  const pieces = settings.pieces ?? 'rounded'
  const colors = boardColors(board)
  return (
    <>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Display</h2>
        <div className="setting">
          <div><b>Theme</b><p className="small muted">Changes the whole app.</p></div>
          <Segmented label="Theme" value={settings.theme ?? 'dark'} onChange={(v) => void setSetting('theme', v)} options={[['dark', 'Dark'], ['light', 'Light'], ['contrast', 'High contrast']]} />
        </div>
        <div className="setting">
          <div><b>Text size</b><p className="small muted">Makes everything in ChessLab larger, not only the text.</p></div>
          <Segmented label="Text size" value={settings.textSize ?? 'normal'} onChange={(v) => void setSetting('textSize', v)} options={[['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']]} />
        </div>
        <div className="setting">
          <div><b>Motion</b><p className="small muted">Less motion turns off sliding pieces and other animations.</p></div>
          <Segmented label="Motion" value={settings.motion ?? 'system'} onChange={(v) => void setSetting('motion', v)} options={[['system', 'Same as system'], ['less', 'Less']]} />
        </div>
      </section>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Board</h2>
        <div className="setting looks">
          <div className="stack" style={{ gap: 18 }}>
            <div><b>Colors</b><p className="small muted">Used in lessons, games and puzzles.</p></div>
            <Choices label="Board">{Object.entries(BOARD_COLORS).map(([k, b]) => (
              <button key={k} className={`swatch ${board === k ? 'on' : ''}`} aria-pressed={board === k} onClick={() => setSetting('board', k)}>
                <i aria-hidden>{[b.light, b.dark, b.dark, b.light].map((c, n) => <span key={n} style={{ background: c }} />)}</i>{b.name}
              </button>
            ))}</Choices>
            <b>Pieces</b>
            <Choices label="Pieces">{Object.entries(PIECE_SETS).map(([k, name]) => (
              <button key={k} className={`swatch wide ${pieces === k ? 'on' : ''}`} aria-pressed={pieces === k} onClick={() => setSetting('pieces', k)}>
                <i aria-hidden>{(['wN', 'bQ'] as const).map((p, n) => <span key={p} style={{ background: n ? colors.light : colors.dark }}>{SETS[k as PieceSet][p]()}</span>)}</i>{name}
              </button>
            ))}</Choices>
          </div>
          <figure>
            <MiniBoard fen={PREVIEW} labels />
            <figcaption className="small faint">Preview</figcaption>
          </figure>
        </div>
        <div className="setting">
          <div><b>Coordinates</b><p className="small muted">Where the letters and numbers of the squares go.</p></div>
          <Segmented label="Coordinates" value={settings.coordinates ?? 'inside'} onChange={(v) => void setSetting('coordinates', v)} options={[['inside', 'On the board'], ['outside', 'Outside']]} />
        </div>
      </section>
    </>
  )
}

function Coach() {
  const { settings, setSetting } = useApp()
  const { voiceOn } = audioSettings(settings)
  const speak = async (v: string) => { if (v === 'on' && !voiceOn) await setSetting('voiceOn', 'on'); await setSetting('coachVoice', v) }
  return (
    <>
      <section className="card stack" style={{ gap: 14 }}>
        <div className="row"><h2 className="grow">Language model</h2><span className={`tag ${canUseModel(settings) ? 'good' : ''}`}>{canUseModel(settings) ? 'On' : 'Off'}</span></div>
        <CoachSetup />
      </section>
      <section className="card stack" style={{ gap: 4 }}>
        <h2>When the coach talks</h2>
        <p className="small muted">The coach talks about your moves in its own games, in reviews, when you play on from a review, and when you practice a line. It stays silent in your games against other bots.</p>
        <div className="setting"><div><b>Speak comments aloud</b><p className="small muted">{voiceOn ? 'You can also mute the coach during a game.' : <>The voice is off under <Link to="/settings/sound">Sound and voice</Link>. This turns it on again.</>}</p></div>
          <Segmented label="Speak comments aloud" value={voiceOn && settings.coachVoice !== 'off' ? 'on' : 'off'} onChange={(v) => void speak(v)} options={[['on', 'On'], ['off', 'Off']]} /></div>
      </section>
      <ReportSettings />
    </>
  )
}

function Analysis() {
  const { settings, setSetting } = useApp()
  const quality = qualityOf(settings.analysis)
  return (
    <>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Game reviews</h2>
        <div className="setting">
          <div><b>How closely to look</b><p className="small muted">{{ fast: 'A quick look at each move. Best for an older computer.', normal: 'Usually a few seconds for a game. Finds nearly every mistake.', deep: 'Often a minute or more for a game. Best for close and complicated games.' }[quality]} Games that are already reviewed stay as they are.</p></div>
          <Segmented label="Analysis of game reviews" value={quality} onChange={(v) => void setSetting('analysis', v)} options={(Object.keys(QUALITIES) as Quality[]).map((q) => [q, QUALITIES[q].label] as const)} />
        </div>
      </section>
      <TableSettings />
    </>
  )
}

function Data() {
  const { settings } = useApp()
  const rating = readPlacement(settings.placement)?.rating
  return (
    <>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Your level</h2>
        <div className="setting">
          <div><b>Placement</b><p className="small muted">{rating ? `Last time it gave you ${rating}. ` : ''}Taking it sets your playing and puzzle ratings again. Your games and lessons stay.</p></div>
          <Link className="btn" to="/placement">{rating ? 'Take it again' : 'Find my level'}</Link>
        </div>
      </section>
      <BackupSettings />
      <ResetSettings />
    </>
  )
}

const Keys = () => (
  <section className="card">
    <dl className="keys">
      <dt><kbd>N</kbd><kbd>f</kbd><kbd>3</kbd></dt><dd>Type any move on your turn, then press Enter</dd>
      <dt><kbd>Tab</kbd></dt><dd>Go to the board, then use the arrow keys to pick a square and Enter to move</dd>
      <dt><kbd>F6</kbd></dt><dd>Go between the menu and the page</dd>
      <dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Step through the moves of a game, or go between the choices in a group</dd>
      <dt><kbd>↑</kbd><kbd>↓</kbd></dt><dd>Go through a list of moves or opponents, then press Enter to pick one</dd>
      <dt><kbd>Home</kbd><kbd>End</kbd></dt><dd>Go to the first or latest position</dd>
      <dt><kbd>M</kbd></dt><dd>Start and end an arrow on a playbook board. R, Y, B and G change its color</dd>
      <dt><kbd>Esc</kbd></dt><dd>Put a piece down, or close what is open</dd>
    </dl>
  </section>
)

const About = () => (
  <>
    <UpdateSettings />
    <section className="card stack" style={{ gap: 10 }}>
      <h2>About ChessLab</h2>
      <p className="small muted">ChessLab is free software under the GNU AGPL, version 3 or later. Its source is at github.com/leshawn-rice/chesslab. It includes Stockfish, llama.cpp, the Maia-3 network and puzzles from the Lichess open database, and endgame tables made with Ronald de Man's generator. Your games and progress are stored on this computer. If you pick an online model, the positions, moves and questions it needs are sent to that service.</p>
    </section>
  </>
)

/** The sections, in the order of their list. The key is the end of the address, so `/settings/coach` opens the coach's. */
const PARTS: Record<string, { name: string; icon: LucideIcon; hue: string; show: () => ReactNode }> = {
  appearance: { name: 'Appearance', icon: Palette, hue: 'bots', show: Appearance },
  sound: { name: 'Sound and voice', icon: Volume2, hue: 'home', show: AudioSettings },
  coach: { name: 'Coach', icon: GraduationCap, hue: 'coach', show: Coach },
  analysis: { name: 'Analysis', icon: Microscope, hue: 'analysis', show: Analysis },
  privacy: { name: 'Privacy', icon: ShieldCheck, hue: 'play', show: PrivacySettings },
  data: { name: 'Progress and backup', icon: Archive, hue: 'games', show: Data },
  keyboard: { name: 'Keyboard', icon: Keyboard, hue: 'practice', show: Keys },
  about: { name: 'Updates and about', icon: Info, hue: 'lessons', show: About }
}

export function SettingsPage() {
  const { part = '' } = useParams()
  const at = Object.hasOwn(PARTS, part) ? part : 'appearance'
  const { name, show: Show } = PARTS[at]
  const list = useRef<HTMLElement>(null)
  const keys = useArrows(list, { buttons: 'a' })
  return (
    <div className="page parts">
      <div className="parts-side">
        <div className="parts-title"><SectionBadge of="settings" /><span>Settings</span></div>
        <nav ref={list} {...keys} aria-label="Settings sections">
          {Object.entries(PARTS).map(([id, { name, icon: Icon, hue }]) => (
            <Link key={id} to={`/settings/${id}`} className={`part ${id === at ? 'on' : ''}`} aria-current={id === at ? 'true' : undefined}>
              <Icon size={18} className="sec-icon" style={{ '--hue': `var(--sec-${hue})` } as CSSProperties} aria-hidden />{name}
            </Link>
          ))}
        </nav>
      </div>
      <div className="parts-main">
        <h1><span className="sr">Settings: </span>{name}</h1>
        <Show />
      </div>
    </div>
  )
}
