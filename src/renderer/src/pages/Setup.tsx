import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpDown, Eraser, Hand } from 'lucide-react'
import { Chessboard, ChessboardProvider, SparePiece } from 'react-chessboard'
import { useNavigate } from 'react-router-dom'
import { Chess } from 'chess.js'
import { fromPgn } from '@shared/pgn'
import { EMPTY_FEN, piecesOf, placementOf, possibleCastling, problemWith, readPasted, START_FEN, type Pieces } from '@shared/position'
import { withExercise } from '@shared/exercise'
import { newTree, readTree, treeToPgn } from '@shared/tree'
import { api } from '../api'
import { freshBoard, keepBoard, keptBoard, openGame } from '../analysis'
import { useApp } from '../state'
import { BOARD_COLORS } from '../components/Board'
import { useArrows } from '../components/useArrows'
import { usePieces } from '../components/pieces'
import { Coordinates, useOutside } from '../components/Coordinates'
import { useBoardKeys, useNoPieceStops } from '../components/useBoardKeys'
import { AddToNotebook } from '../components/AddToNotebook'
import { PlayHere } from '../components/PlayHere'
import { Back, Segmented } from '../components/ui'

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }
const CASTLING: Array<[string, string]> = [['K', 'White, short'], ['Q', 'White, long'], ['k', 'Black, short'], ['q', 'Black, long']]
interface Setup { pieces: Pieces; turn: 'w' | 'b'; castling: string; /** En passant square and move counters, kept only while the pieces stay as they were pasted. */ rest: string }
const read = (fen: string): Setup => { const [, turn, castling, ...rest] = fen.split(' '); return { pieces: piecesOf(fen), turn: turn as 'w' | 'b', castling, rest: rest.join(' ') } }

export function SetupPage() {
  const { settings, reloadGames } = useApp()
  const navigate = useNavigate()
  const [setup, setSetup] = useState<Setup>(() => { const b = keptBoard(); return read(b ? b.tree.nodes[b.at].fen : START_FEN) })
  const art = usePieces()
  const [tool, setToolOnly] = useState('move')
  /** The square of a piece that was clicked, waiting for the square to put it on. */
  const [held, setHeld] = useState<string | null>(null)
  const setTool = (t: string) => { setHeld(null); setToolOnly(t) }
  const [flipped, setFlipped] = useState(false)
  const [text, setText] = useState('')
  const [pasted, setPasted] = useState<string[]>([])
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const [playing, setPlaying] = useState(false)

  const change = (p: Partial<Setup>) => { setPlaying(false); setHeld(null); setMessage(null); setSetup((s) => ({ ...s, rest: '- 0 1', ...p })) }
  const put = (square: string, piece: string | null, from?: string) => {
    const pieces = { ...setup.pieces }
    if (from) delete pieces[from]
    if (piece) pieces[square] = piece
    else delete pieces[square]
    change({ pieces })
  }
  const can = possibleCastling(setup.pieces)
  const castling = [...can].filter((c) => setup.castling.includes(c)).join('')
  const placement = placementOf(setup.pieces)
  const fen = `${placement} ${setup.turn} ${castling || '-'} ${setup.rest}`
  const problem = useMemo(() => problemWith(fen), [fen])
  const over = useMemo(() => !problem && new Chess(fen).isGameOver(), [fen, problem])
  const colors = BOARD_COLORS[settings.board ?? 'green'] ?? BOARD_COLORS.green

  const load = () => {
    setPlaying(false)
    setHeld(null)
    setPasted([])
    try {
      const got = readPasted(text)
      if (got.kind === 'position') { setSetup(read(got.fen)); setMessage({ kind: 'good', text: 'The position is on the board.' }) }
      else { setPasted(got.pgns); setMessage({ kind: 'good', text: `Found ${got.pgns.length === 1 ? 'a game' : `${got.pgns.length} games`}.${got.skipped ? ` Skipped ${got.skipped} that ChessLab could not read.` : ''}` }) }
      setText('')
    } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }
  const analyzeGame = () => {
    const g = fromPgn(pasted[0], { id: '', stamp: new Date().toISOString() })
    const [White, Black] = g.botName.split(' vs. ')
    openGame({ startFen: g.startFen, moves: g.moves, tree: readTree(pasted[0]), title: g.botName === '? vs. ?' ? 'Pasted game' : g.botName, headers: { White, Black, Result: g.result } })
    navigate('/analysis')
  }
  const saveGames = async () => {
    try {
      await api('games:import', pasted)
      await reloadGames()
      navigate('/games')
    } catch (e) { setMessage({ kind: 'bad', text: (e as Error).message }) }
  }

  const click = (square: string) => {
    if (tool !== 'move') put(square, tool === 'erase' || setup.pieces[square] === tool ? null : tool)
    else if (held && held !== square) put(square, setup.pieces[held], held)
    else setHeld(held || !setup.pieces[square] ? null : square)
  }
  const box = useRef<HTMLDivElement>(null)
  const palette = useRef<HTMLDivElement>(null)
  const choices = useArrows(palette)
  useNoPieceStops(box)
  const outside = useOutside()
  const keys = useBoardKeys({ fen, orientation: flipped ? 'black' : 'white', active: false, editing: true, selected: held, targets: [], click, clear: () => setHeld(null), play: () => undefined })

  return (
    <ChessboardProvider options={{
      id: 'setup', position: placement, pieces: art, boardOrientation: flipped ? 'black' : 'white', allowDrawingArrows: false, animationDurationInMs: 0, showNotation: !outside,
      lightSquareStyle: { backgroundColor: colors.light }, darkSquareStyle: { backgroundColor: colors.dark },
      lightSquareNotationStyle: { color: colors.dark, fontWeight: 700 }, darkSquareNotationStyle: { color: colors.light, fontWeight: 700 },
      squareStyles: held ? { [held]: { background: 'rgba(214, 178, 26, 0.7)' } } : {},
      onPieceDrop: ({ piece, sourceSquare, targetSquare }) => {
        if (piece.isSparePiece) { if (targetSquare) put(targetSquare, piece.pieceType) }
        else if (!targetSquare) put(sourceSquare, null)
        else if (targetSquare !== sourceSquare) put(targetSquare, piece.pieceType, sourceSquare)
        return !!targetSquare
      },
      onSquareClick: ({ square }) => click(square)
    }}>
      <div className="table" ref={box}>
        <Coordinates orientation={flipped ? 'black' : 'white'}><div className={`board-wrap setup-board ${tool}`} data-testid="board" data-fen={fen} {...keys.wrap}><div className="pieces" aria-hidden><Chessboard /></div>{keys.extras}</div></Coordinates>
        <aside className="side panel">
          <div className="panel-head"><div><Back to="/analysis" label="Analysis" /><h1>Set up a position</h1><p className="small muted">Drag a piece, or click it and then its square. Drag it off the board to remove it.</p></div></div>
          <div className="panel-body">
            <div ref={palette} {...choices} className="palette pieces" role="group" aria-label="Pieces" style={{ '--square': colors.light } as CSSProperties}>
              {['w', 'b'].flatMap((c) => Object.keys(NAMES).map((p) => c + p)).map((p) => (
                <button key={p} className={`btn ${tool === p ? 'on' : ''}`} aria-pressed={tool === p} aria-label={`${p[0] === 'w' ? 'White' : 'Black'} ${NAMES[p[1]]}`} onClick={() => setTool(tool === p ? 'move' : p)}><SparePiece pieceType={p} /></button>
              ))}
            </div>
            <div className="row wrap">
              <button className={`btn sm ${tool === 'move' ? 'on' : ''}`} aria-pressed={tool === 'move'} onClick={() => setTool('move')}><Hand size={15} /> Move</button>
              <button className={`btn sm ${tool === 'erase' ? 'on' : ''}`} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}><Eraser size={15} /> Erase</button>
              <button className="btn sm icon" aria-label="Flip the board" title="Flip the board" onClick={() => setFlipped(!flipped)}><ArrowUpDown size={15} /></button>
            </div>
            <div className="row wrap">
              <button className="btn sm" onClick={() => { setHeld(null); setSetup(read(START_FEN)) }}>Starting position</button>
              <button className="btn sm" onClick={() => change({ pieces: {}, castling: '-', turn: 'w' })}>Clear</button>
            </div>
            <div className="stack" style={{ gap: 6 }}><span className="eyebrow">To move</span><Segmented fill label="To move" value={setup.turn} onChange={(turn) => change({ turn })} options={[['w', 'White'], ['b', 'Black']]} /></div>
            <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Castling still allowed</span>
              <div className="castling">{CASTLING.map(([c, name]) => (
                <label key={c} className={can.includes(c) ? '' : 'faint'}><input type="checkbox" disabled={!can.includes(c)} checked={castling.includes(c)} onChange={(e) => change({ castling: e.target.checked ? setup.castling + c : setup.castling.replaceAll(c, '') })} />{name}</label>
              ))}</div>
            </div>
            <label className="field">Or paste a FEN or PGN
              <textarea rows={3} className="mono small" spellCheck={false} value={text} placeholder={EMPTY_FEN} onChange={(e) => setText(e.target.value)} />
            </label>
            <button className="btn sm start" disabled={!text.trim()} onClick={load}>Load it</button>
            {message && <div className={`note ${message.kind}`} role="status">{message.text}
              {pasted.length > 0 && <div className="row wrap" style={{ marginTop: 10 }}>
                <button className="btn sm primary" onClick={analyzeGame}>{pasted.length === 1 ? 'Analyze it' : 'Analyze the first'}</button>
                <button className="btn sm" onClick={() => void saveGames()}>Add to My games</button>
              </div>}
            </div>}
          </div>
          <div className="panel-foot">
            {(problem || over) && <p className="small" role="status">{problem ?? 'The game is already over in this position.'}</p>}
            {!playing && !problem && !over && <AddToNotebook plain label="Save as an exercise" onAdded={(to) => navigate(to)} make={() => ({ title: 'My position', pgn: treeToPgn(newTree(new Chess(fen).fen()), withExercise({}, { goal: 'play', side: setup.turn === 'w' ? 'white' : 'black', task: '', hints: [] })), flipped: setup.turn === 'b' })} />}
            {playing ? <PlayHere startFen={fen} onCancel={() => setPlaying(false)} onStart={() => keepBoard(freshBoard(fen))} /> : (
              <div className="row">
                <button className="btn primary grow" disabled={!!problem} onClick={() => { keepBoard({ ...freshBoard(fen), flipped }); navigate('/analysis') }}>Analyze</button>
                <button className="btn grow" disabled={!!problem || over} onClick={() => setPlaying(true)}>Play a bot</button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </ChessboardProvider>
  )
}
