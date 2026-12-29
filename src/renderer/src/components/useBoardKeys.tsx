import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type HTMLAttributes, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Chess, type Square } from 'chess.js'
import { NAMES } from '@shared/bots'
import { speakable } from '@shared/speech'
import { readMove } from '@shared/typed'

const sideName = (c: string) => (c === 'w' ? 'White' : 'Black')
const FIRST = /^[a-hnbrqko0]$/i
const inField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, select, textarea, [contenteditable]')

/** The move between two positions in words, or nothing when they are not one move apart. */
function moveSaid(from: string, to: string, uci?: string | null): string {
  if (from === to || !uci) return ''
  try {
    const g = new Chess(from)
    const m = g.move(uci)
    return g.fen() === to ? `${sideName(m.color)}: ${speakable(m.san).replace(/[‹›]/g, '')}.` : ''
  } catch { return '' }
}

/** Keeps draggable pieces out of the Tab order, so that a board or a tray is not dozens of stops. */
export function useNoPieceStops(box: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const strip = () => box.current?.querySelectorAll('.pieces [tabindex]').forEach((e) => { e.removeAttribute('tabindex'); e.removeAttribute('role') })
    strip()
    const watch = new MutationObserver(strip)
    watch.observe(box.current!, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [box])
}

interface Args {
  fen: string
  orientation: 'white' | 'black'
  /** The person may move now. */
  active: boolean
  empty?: boolean
  /** The board is being edited, so squares can be picked but there are no moves. */
  editing?: boolean
  /** Only squares are chosen, and nobody is to move. */
  choosing?: boolean
  lastMove?: string | null
  selected: string | null
  targets: string[]
  /** What a click on a square does. */
  click: (square: string) => void
  clear: () => void
  /** Plays a move by its squares. A promotion without a piece opens the choice. */
  play: (from: string, to: string, promotion?: string) => void
  /** Draws on the board. `key` gives words for what it did, or null when the key means nothing to it. */
  pen?: { key: (key: string, at: string) => string | null; to: (at: string) => void; stop: () => void; about: (at: string) => string }
}

/**
 * Everything needed to use a board without a mouse: a square to move around with the arrow keys, moves typed as Nf3,
 * and words for screen readers. The arrow keys only belong to the board when it was reached with the keyboard,
 * so that they still step through the moves after a click.
 */
export function useBoardKeys({ fen, orientation, active, empty, editing, choosing, lastMove, selected, targets, click, clear, play, pen }: Args): { wrap: HTMLAttributes<HTMLDivElement>; extras: ReactNode } {
  const [at, setAt] = useState<string | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const [ring, setRing] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [said, setSaid] = useState('')
  const keyboard = useRef(false)
  const last = useRef('e2')
  const box = useRef<HTMLElement | null>(null)
  const before = useRef(fen)
  // A board that is being set up may not be a legal position yet.
  const game = new Chess(fen, { skipValidation: true })

  useEffect(() => {
    const words = moveSaid(before.current, fen, lastMove)
    before.current = fen
    if (words) setSaid(words)
    else if ((editing || choosing) && at) setSaid(describe(at))
  }, [fen, lastMove])

  // A letter that can start a move opens the box, wherever the focus is. It listens from the moment the board is there.
  useLayoutEffect(() => {
    if (!active) { setTyped(null); return }
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !FIRST.test(e.key) || inField(e.target) || document.querySelector('[role=dialog]')) return
      e.preventDefault()
      setWrong(false); setTyped(e.key)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [active])

  const describe = (square: string) => {
    const p = empty ? null : game.get(square as Square)
    return `${square}, ${p ? `${sideName(p.color).toLowerCase()} ${NAMES[p.type]}` : 'empty'}${square === selected ? ', picked up' : ''}${targets.includes(square) ? ', can move here' : ''}${pen?.about(square) ?? ''}`
  }
  const step = (dx: number, dy: number) => {
    const turn = orientation === 'white' ? 1 : -1
    const from = at ?? last.current
    const file = from.charCodeAt(0) - 97 + dx * turn, rank = Number(from[1]) + dy * turn
    if (file < 0 || file > 7 || rank < 1 || rank > 8) return
    const to = String.fromCharCode(97 + file) + rank
    last.current = to
    setAt(to); setSaid(describe(to)); pen?.to(to)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !keyboard.current) return
    const drawn = at && !e.ctrlKey && !e.metaKey && !e.altKey ? pen?.key(e.key, at) : null
    if (drawn) { setSaid(drawn); e.preventDefault(); e.stopPropagation(); return }
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    if (move) step(move[0], move[1])
    else if ((e.key === 'Enter' || e.key === ' ') && at) {
      const p = empty ? null : game.get(at as Square)
      const lifts = active && p?.color === game.turn() && at !== selected && !targets.includes(at)
      click(at)
      if (lifts) { const n = game.moves({ square: at as Square }).length; setSaid(`${NAMES[p!.type]} on ${at} picked up, ${n} ${n === 1 ? 'move' : 'moves'}`) }
    } else if (e.key === 'Escape' && selected) { clear(); setSaid('Put down') } else return
    e.preventDefault(); e.stopPropagation()
  }
  const close = () => { setTyped(null); box.current?.focus({ preventScroll: true }) }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const found = readMove(fen, typed ?? '')
    if (!found) return setWrong(true)
    close()
    play(found.move.from, found.move.to, found.pick ? undefined : found.move.promotion)
  }

  const place = (square: string): CSSProperties => {
    const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1
    return { left: `${(orientation === 'white' ? file : 7 - file) * 12.5}%`, top: `${(orientation === 'white' ? 7 - rank : rank) * 12.5}%` }
  }
  const pieces = (c: 'w' | 'b') => game.board().flat().filter((p) => p?.color === c).map((p) => `${NAMES[p!.type]} ${p!.square}`).join(', ')
  return {
    wrap: {
      tabIndex: 0,
      role: 'application',
      'aria-roledescription': 'chess board',
      'aria-label': editing ? 'Position being set up. Use the arrow keys, and Enter to change a square.' : choosing ? 'Board. Use the arrow keys, and Enter to choose a square.' : empty ? 'Empty board' : `${sideName(game.turn())} to move${game.isCheck() ? ', in check' : ''}. ${active ? 'Use the arrow keys and Enter, or type a move.' : 'Use the arrow keys to look around.'}${pen ? ' Press M to draw.' : ''}`,
      onKeyDown,
      onPointerDown: () => { keyboard.current = false; setRing(false); setAt(null) },
      onFocus: (e) => {
        box.current = e.currentTarget
        if (e.target !== e.currentTarget || !e.currentTarget.matches(':focus-visible')) return
        keyboard.current = true
        setRing(true)
        setAt(last.current)
      },
      onBlur: (e) => { if (e.target === e.currentTarget) { setAt(null); setRing(false); pen?.stop() } },
      ...{ 'data-ring': ring }
    },
    extras: <>
      {at && <i className="cursor" aria-hidden style={place(at)} />}
      <span className="sr" aria-live="polite" data-testid="board-says">{said}</span>
      {!empty && <span className="sr">White has {pieces('w')}. Black has {pieces('b')}.</span>}
      {typed !== null && (
        <form className="typed" onSubmit={submit}>
          <label>Your move<input autoFocus value={typed} maxLength={9} spellCheck={false} autoComplete="off" aria-invalid={wrong} aria-describedby="typed-help"
            onChange={(e) => { setTyped(e.target.value); setWrong(false) }} onBlur={() => setTyped(null)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }} /></label>
          <span id="typed-help" role={wrong ? 'alert' : undefined} className={wrong ? 'wrong' : ''}>{wrong ? 'That is not a move you can play here.' : 'Press Enter to play it'}</span>
        </form>
      )}
    </>
  }
}
