import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Check, Copy, CornerLeftUp, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CHECKMATE, formatEval, winChance } from '@shared/review'
import { addMove, inMainLine, lineThrough, movesTo, pathTo, promote, removeMove, treeToPgn } from '@shared/tree'
import { freshBoard, keepBoard, keptBoard, useEngine, type Board as Kept } from '../analysis'
import { Board, type Arrow } from '../components/Board'
import { BoardNav } from '../components/BoardNav'
import { ExactResult } from '../components/ExactResult'
import { OpeningLine } from '../components/OpeningLine'
import { Turn } from '../components/Turn'
import { MoveTree } from '../components/MoveTree'
import { SaveLine } from '../components/SaveLine'
import { PlayHere } from '../components/PlayHere'
import { Back } from '../components/ui'

/** A line in ordinary notation, with move numbers. */
function readLine(fen: string, moves: string[]): string {
  const g = new Chess(fen)
  const out: string[] = []
  for (const m of moves.slice(0, 10)) {
    const [, turn, , , , n] = g.fen().split(' ')
    try { out.push(`${turn === 'w' ? `${n}. ` : out.length ? '' : `${n}... `}${g.move(m).san}`) } catch { break }
  }
  return out.join(' ')
}

export function AnalysisPage() {
  const [board, setBoard] = useState<Kept>(() => keptBoard() ?? freshBoard())
  const [engine, setEngine] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [pointed, setPointed] = useState(0)
  const [copied, setCopied] = useState('')
  const [copyError, setCopyError] = useState('')
  useEffect(() => keepBoard(board), [board])
  const { tree, at, tip, flipped } = board
  const node = tree.nodes[at]
  const line = useMemo(() => lineThrough(tree, tip), [tree, tip])
  const here = useMemo(() => new Chess(node.fen), [node.fen])
  const over = here.isGameOver()
  const { analysis, done, error } = useEngine(engine && !over ? node.fen : null)
  const lines = analysis?.lines ?? []
  useEffect(() => setPointed(0), [node.fen])

  const patch = (p: Partial<Kept>) => setBoard((b) => ({ ...b, ...p }))
  const select = (id: number) => { setPlaying(false); patch({ at: id, ...(line.includes(id) ? {} : { tip: id }) }) }
  const play = (uci: string) => { const next = addMove(tree, at, uci); setPlaying(false); patch({ tree: next.tree, at: next.id, ...(line.includes(next.id) ? {} : { tip: next.id }) }) }
  const copy = async (what: string, text: string) => {
    setCopyError('')
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1500) } catch { setCopyError('Windows did not let ChessLab copy that.') }
  }

  const verdict = over ? (here.isCheckmate() ? { cp: here.turn() === 'b' ? CHECKMATE : -CHECKMATE, best: null } : { cp: 0, best: null }) : lines[0] ? { ...lines[0], best: null } : null
  const chance = verdict ? winChance(verdict) : 50
  const view = flipped ? 'black' : 'white'
  const shownMove = lines[pointed]?.moves[0]
  const arrows: Arrow[] = shownMove ? [{ from: shownMove.slice(0, 2), to: shownMove.slice(2, 4), color: '#3f8f4c' }] : []
  return (
    <div className="table review">
      <div className="with-eval">
        <div className={`eval ${flipped ? 'flip' : ''}`} role="img" aria-label={verdict ? `White's chances ${Math.round(chance)}%` : 'Not evaluated yet'}><i style={{ height: `${chance}%` }} /></div>
        <Board fen={node.fen} orientation={view} movable={here.turn()} onMove={play} lastMove={node.uci || null} arrows={arrows} />
      </div>
      <aside className="side panel">
        <div className="panel-head">
          <div>{board.back && <Back {...board.back} />}<h2>{board.title}</h2>{!over && <Turn side={here.turn()} small>{here.turn() === 'w' ? 'White' : 'Black'} to move</Turn>}</div>
        </div>
        <div className="panel-body">
          <section className="lines" aria-label="Engine lines">
            <div className="row">
              <b className="num lines-score" data-testid="score">{verdict ? formatEval(verdict) : engine ? '…' : '–'}</b>
              <span className="grow small faint num">{over ? '' : !engine ? 'Engine off' : analysis ? `Depth ${analysis.depth}${done ? '' : ', still looking'}` : 'Looking…'}</span>
              <button className={`btn sm ${engine ? 'on' : ''}`} aria-pressed={engine} onClick={() => setEngine(!engine)}>Engine</button>
            </div>
            {over && <p className="small muted">{here.isCheckmate() ? 'Checkmate.' : here.isStalemate() ? 'Stalemate.' : 'This position is a draw.'}</p>}
            {error && <div className="note bad" role="alert"><b>The engine stopped</b>{error}</div>}
            {lines.map((l, i) => (
              <button key={i} className="engine-line" data-testid="engine-line" title="Play the first move of this line" onClick={() => play(l.moves[0])} onMouseEnter={() => setPointed(i)} onMouseLeave={() => setPointed(0)}>
                <b className={`num chip ${winChance({ ...l, best: null }) < 50 ? 'dark' : ''}`}>{formatEval({ ...l, best: null })}</b><span>{readLine(node.fen, l.moves)}</span>
              </button>
            ))}
          </section>
          <ExactResult fen={node.fen} onPlay={play} />
          <OpeningLine startFen={tree.nodes[0].fen} moves={movesTo(tree, at)} />
          <MoveTree tree={tree} at={at} onSelect={select} />
          {at !== 0 && <div className="row">
            {!inMainLine(tree, at) && <button className="btn sm" onClick={() => patch({ tree: promote(tree, at) })}><CornerLeftUp size={14} /> Make this the main line</button>}
            <button className="btn sm quiet" aria-label="Delete from here" title="Delete this move and what follows" onClick={() => patch({ tree: removeMove(tree, at), at: node.parent, tip: node.parent })}><Trash2 size={14} />{inMainLine(tree, at) && ' Delete from here'}</button>
          </div>}
        </div>
        <div className="panel-foot">
          <BoardNav ply={Math.max(0, line.indexOf(at))} total={line.length - 1} onPly={(p) => select(line[p])} onFlip={() => patch({ flipped: !flipped })} />
          {playing ? <PlayHere startFen={tree.nodes[0].fen} moves={movesTo(tree, at)} onCancel={() => setPlaying(false)} /> : <>
            <div className="row">
              <button className="btn grow" disabled={over} onClick={() => setPlaying(true)}>Play from here</button>
              <button className="btn grow" onClick={() => setBoard(freshBoard())}>New board</button>
            </div>
            <Link className="btn block" to="/analysis/setup">Set up a position or paste a game</Link>
            <SaveLine startFen={tree.nodes[0].fen} moves={pathTo(tree, at).slice(1).map((n) => tree.nodes[n])} side={flipped ? 'black' : 'white'} />
            <div className="row">
              <button className="btn sm quiet grow" onClick={() => void copy('pgn', treeToPgn(tree, board.headers))}>{copied === 'pgn' ? <Check size={14} /> : <Copy size={14} />} Copy PGN</button>
              <button className="btn sm quiet grow" onClick={() => void copy('fen', node.fen)}>{copied === 'fen' ? <Check size={14} /> : <Copy size={14} />} Copy FEN</button>
            </div>
            {copyError && <p className="small" role="alert">{copyError}</p>}
          </>}
        </div>
      </aside>
    </div>
  )
}
