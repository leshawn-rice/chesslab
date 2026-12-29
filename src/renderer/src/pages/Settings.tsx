import { useRef, type ReactNode } from 'react'
import { readPlacement } from '@shared/placement'
import { Link } from 'react-router-dom'
import { canUseModel } from '@shared/bots'
import { QUALITIES, qualityOf, type Quality } from '@shared/review'
import { useApp } from '../state'
import { BOARD_COLORS } from '../components/Board'
import { AudioSettings } from '../components/AudioSettings'
import { BackupSettings } from '../components/BackupSettings'
import { TableSettings } from '../components/TableSettings'
import { PrivacySettings } from '../components/Privacy'
import { ReportSettings } from '../components/ReportSettings'
import { ResetSettings } from '../components/ResetSettings'
import { CoachSetup } from '../components/CoachSetup'
import { MiniBoard } from '../components/MiniBoard'
import { PIECE_SETS, SETS, type PieceSet } from '../components/pieces'
import { useArrows } from '../components/useArrows'
import { PageHeader, Segmented } from '../components/ui'

/** A position with every kind of piece on both colors of square. */
const PREVIEW = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5'

function Choices({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  return <div ref={box} {...useArrows(box)} className="swatches" role="group" aria-label={label}>{children}</div>
}

export function SettingsPage() {
  const { settings, setSetting } = useApp()
  const theme = settings.theme ?? 'dark'
  const board = settings.board ?? 'green'
  const pieces = settings.pieces ?? 'rounded'
  const quality = qualityOf(settings.analysis)
  const colors = BOARD_COLORS[board] ?? BOARD_COLORS.green
  return (
    <div className="page narrow">
      <PageHeader title="Settings" section="settings" />
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Appearance</h2>
        <div className="setting">
          <div><b>Theme</b><p className="small muted">Changes the whole app.</p></div>
          <Segmented label="Theme" value={theme} onChange={(v) => void setSetting('theme', v)} options={[['dark', 'Dark'], ['light', 'Light']]} />
        </div>
        <div className="setting looks">
          <div className="stack" style={{ gap: 18 }}>
            <div><b>Board</b><p className="small muted">Used in lessons, games and puzzles.</p></div>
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
        <div className="setting">
          <div><b>Text size</b><p className="small muted">Makes everything in ChessLab larger, not only the text.</p></div>
          <Segmented label="Text size" value={settings.textSize ?? 'normal'} onChange={(v) => void setSetting('textSize', v)} options={[['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']]} />
        </div>
        <div className="setting">
          <div><b>Motion</b><p className="small muted">Less motion turns off sliding pieces and other animations.</p></div>
          <Segmented label="Motion" value={settings.motion ?? 'system'} onChange={(v) => void setSetting('motion', v)} options={[['system', 'Same as Windows'], ['less', 'Less']]} />
        </div>
      </section>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Your level</h2>
        <div className="setting">
          <div><b>Placement</b><p className="small muted">{readPlacement(settings.placement)?.rating ? `Last time it gave you ${readPlacement(settings.placement)!.rating}. ` : ''}Taking it sets your playing and puzzle ratings again. Your games and lessons stay.</p></div>
          <Link className="btn" to="/placement">{readPlacement(settings.placement)?.rating ? 'Take it again' : 'Find my level'}</Link>
        </div>
      </section>
      <AudioSettings />
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Analysis</h2>
        <div className="setting">
          <div><b>Game reviews</b><p className="small muted">{{ fast: 'A quick look at each move. Best for an older computer.', normal: 'Usually a few seconds for a game. Finds nearly every mistake.', deep: 'Often a minute or more for a game. Best for close and complicated games.' }[quality]} Games that are already reviewed stay as they are.</p></div>
          <Segmented label="Analysis of game reviews" value={quality} onChange={(v) => void setSetting('analysis', v)} options={(Object.keys(QUALITIES) as Quality[]).map((q) => [q, QUALITIES[q].label] as const)} />
        </div>
      </section>
      <section className="card stack" style={{ gap: 14 }}>
        <div className="row"><h2 className="grow">Coach</h2><span className={`tag ${canUseModel(settings) ? 'good' : ''}`}>{canUseModel(settings) ? 'On' : 'Off'}</span></div>
        <p className="muted">A language model lets the coach talk in its own words and answer questions. Stockfish still does the analysis. Models sometimes explain things wrongly.</p>
        <CoachSetup />
      </section>
      <ReportSettings />
      <PrivacySettings />
      <TableSettings />
      <BackupSettings />
      <ResetSettings />
      <section className="card">
        <h2>Keyboard</h2>
        <dl className="keys">
          <dt><kbd>N</kbd><kbd>f</kbd><kbd>3</kbd></dt><dd>Type any move on your turn, then press Enter</dd>
          <dt><kbd>Tab</kbd></dt><dd>Go to the board, then use the arrow keys to pick a square and Enter to move</dd>
          <dt><kbd>F6</kbd></dt><dd>Go between the menu and the page</dd>
          <dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Step through the moves of a game, or go between the choices in a group</dd>
          <dt><kbd>↑</kbd><kbd>↓</kbd></dt><dd>Go through a list of moves or opponents, then press Enter to pick one</dd>
          <dt><kbd>Home</kbd><kbd>End</kbd></dt><dd>Go to the first or latest position</dd>
          <dt><kbd>M</kbd></dt><dd>Start and end an arrow on a notebook board. R, Y, B and G change its color</dd>
          <dt><kbd>Esc</kbd></dt><dd>Put a piece down, or close what is open</dd>
        </dl>
      </section>
      <p className="small faint">ChessLab is free software under the GNU AGPL, version 3 or later. Its source is at github.com/leshawn-rice/chesslab. It includes Stockfish, llama.cpp, the Maia-3 network and puzzles from the Lichess open database, and endgame tables made with Ronald de Man's generator. Your games and progress are stored on this computer. If you pick an online model, the positions, moves and questions it needs are sent to that service.</p>
    </div>
  )
}
