import { Chess } from 'chess.js'

/** One position of an analysis, reached by a move. Number 0 is the start and has no move. */
export interface TreeNode { id: number; parent: number; uci: string; san: string; fen: string; /** The first one continues the main line. */ children: number[] }
export interface Tree { nodes: Record<number, TreeNode>; next: number }

export const newTree = (startFen: string): Tree => ({ nodes: { 0: { id: 0, parent: -1, uci: '', san: '', fen: startFen, children: [] } }, next: 1 })

/** Plays a move from a position. A move that is there already is reused. */
export function addMove(tree: Tree, at: number, uci: string): { tree: Tree; id: number } {
  const from = tree.nodes[at]
  const game = new Chess(from.fen)
  const move = game.move(uci)
  const known = from.children.find((c) => tree.nodes[c].uci === move.lan)
  if (known !== undefined) return { tree, id: known }
  const id = tree.next
  return {
    id,
    tree: { next: id + 1, nodes: { ...tree.nodes, [at]: { ...from, children: [...from.children, id] }, [id]: { id, parent: at, uci: move.lan, san: move.san, fen: game.fen(), children: [] } } }
  }
}

export function treeOf(startFen: string, moves: string[]): Tree {
  const tree = newTree(startFen)
  const game = new Chess(startFen)
  moves.forEach((m, i) => {
    const move = game.move(m)
    tree.nodes[i].children.push(i + 1)
    tree.nodes[i + 1] = { id: i + 1, parent: i, uci: move.lan, san: move.san, fen: game.fen(), children: [] }
  })
  tree.next = moves.length + 1
  return tree
}

/** From the start to a position. */
export function pathTo(tree: Tree, id: number): number[] {
  const out: number[] = []
  for (let n = id; n >= 0; n = tree.nodes[n].parent) out.unshift(n)
  return out
}
/** From the start through a position, and on to the end of its line. */
export function lineThrough(tree: Tree, id: number): number[] {
  const out = pathTo(tree, id)
  for (let n = tree.nodes[id].children[0]; n !== undefined; n = tree.nodes[n].children[0]) out.push(n)
  return out
}
export const movesTo = (tree: Tree, id: number) => pathTo(tree, id).slice(1).map((n) => tree.nodes[n].uci)
export const inMainLine = (tree: Tree, id: number) => pathTo(tree, id).slice(1).every((n) => tree.nodes[tree.nodes[n].parent].children[0] === n)

/** Makes the line through a position the main line. */
export function promote(tree: Tree, id: number): Tree {
  const nodes = { ...tree.nodes }
  for (const n of pathTo(tree, id).slice(1)) {
    const p = nodes[nodes[n].parent]
    nodes[p.id] = { ...p, children: [n, ...p.children.filter((c) => c !== n)] }
  }
  return { ...tree, nodes }
}
/** Deletes a move and all that follows it. */
export function removeMove(tree: Tree, id: number): Tree {
  if (id === 0) return tree
  const nodes = { ...tree.nodes }
  const p = nodes[nodes[id].parent]
  nodes[p.id] = { ...p, children: p.children.filter((c) => c !== id) }
  const gone = [id]
  for (const n of gone) { gone.push(...nodes[n].children); delete nodes[n] }
  return { ...tree, nodes }
}

/** The number written before a move, such as "12." or "12...". */
export function moveNumber(tree: Tree, id: number): string {
  const [, turn, , , , n] = tree.nodes[tree.nodes[id].parent].fen.split(' ')
  return `${n}${turn === 'w' ? '.' : '...'}`
}

/** The whole analysis as a PGN, with variations in brackets. */
export function treeToPgn(tree: Tree, headers: Record<string, string> = {}): string {
  const line = (first: number): string => {
    const out: string[] = []
    let fresh = true
    for (let id: number | undefined = first; id !== undefined; id = tree.nodes[id].children[0]) {
      const node = tree.nodes[id]
      const number = moveNumber(tree, id)
      out.push(fresh || !number.endsWith('...') ? `${number} ${node.san}` : node.san)
      const [main, ...others] = tree.nodes[node.parent].children
      fresh = main === id && others.length > 0
      if (fresh) out.push(...others.map((o) => `(${line(o)})`))
    }
    return out.join(' ')
  }
  const start = tree.nodes[0].fen
  const all = { Event: 'ChessLab analysis', Site: '?', Date: '????.??.??', Round: '-', White: '?', Black: '?', Result: '*', ...headers, ...(start === new Chess().fen() ? {} : { SetUp: '1', FEN: start }) }
  const first = tree.nodes[0].children[0]
  return `${Object.entries(all).map(([k, v]) => `[${k} "${v.replace(/["\\]/g, "'")}"]`).join('\n')}\n\n${first === undefined ? '' : `${line(first)} `}${all.Result}\n`
}
