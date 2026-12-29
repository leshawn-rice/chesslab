import { useEffect, useRef, type ReactNode } from 'react'
import { useArrows } from './useArrows'
import { moveNumber, signsOf, type Tree } from '@shared/tree'

/** The moves of an analysis, with each variation set in below the move it replaces. */
export function MoveTree({ tree, at, onSelect, mark }: { tree: Tree; at: number; onSelect: (id: number) => void; /** Shown right after a move. */ mark?: (id: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const keys = useArrows(box, { upDown: true })
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('.on')
    if (on && box.current) box.current.scrollTop = on.offsetTop - box.current.clientHeight / 2
  }, [at, tree])
  const line = (first: number): ReactNode[] => {
    const out: ReactNode[] = []
    let fresh = true
    for (let id: number | undefined = first; id !== undefined; id = tree.nodes[id].children[0]) {
      const node = tree.nodes[id]
      const target = id
      const number = moveNumber(tree, id)
      const [main, ...others] = tree.nodes[node.parent].children
      out.push(
        <span key={id} className="tree-move">
          {(fresh || !number.endsWith('...')) && <span className="faint num">{number}</span>}
          <button className={at === id ? 'on' : ''} aria-current={at === id} onClick={() => onSelect(target)}>{node.san}</button>{node.nags && <b className="tree-sign">{signsOf(node)}</b>}{mark?.(target)}
        </span>
      )
      if (node.note) out.push(<span key={`n${id}`} className="tree-note">{node.note} </span>)
      const split = main === id && others.length > 0
      fresh = split || !!node.note
      if (split) out.push(<div key={`v${id}`} className="variations">{others.map((o) => <div key={o}>{line(o)}</div>)}</div>)
    }
    return out
  }
  const first = tree.nodes[0].children[0]
  const intro = tree.nodes[0].note
  if (first === undefined && intro) return <p className="tree tree-note" data-testid="tree">{intro}</p>
  if (first === undefined) return <p className="small faint grow">Move the pieces for either side. Every move you try is kept here.</p>
  return <div className="tree" ref={box} {...keys} role="group" aria-label="Moves" data-testid="tree">{intro && <p className="tree-note">{intro}</p>}{line(first)}</div>
}
