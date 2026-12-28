import { Chess } from 'chess.js'

/** One position of an analysis, reached by a move. Number 0 is the start and has no move. */
export interface TreeNode { id: number; parent: number; uci: string; san: string; fen: string; /** The first one continues the main line. */ children: number[]; note?: string; /** Numbers for signs such as "!" (see SIGNS). */ nags?: number[]; /** Arrows and squares drawn on the board: a color letter, then one or two squares, such as Ge2e4 or Rd5. */ marks?: string[] }

/** The signs that PGN writes as numbers and people read as symbols. The first six are about a move, the others about the position. */
export const SIGNS: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 10: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+' }
export const signsOf = (n: TreeNode) => (n.nags ?? []).map((x) => SIGNS[x]).filter(Boolean).join(' ')
const MARK = /^[GRYB][a-h][1-8]([a-h][1-8])?$/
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

/** Everything from one position on, as an analysis of its own that starts there. */
export function treeFrom(tree: Tree, id: number): Tree {
  const nodes: Tree['nodes'] = {}
  const copy = (from: number, to: number, parent: number) => {
    const n = tree.nodes[from]
    nodes[to] = { ...n, id: to, parent, children: n.children }
    for (const c of n.children) copy(c, c, to)
  }
  copy(id, 0, -1)
  // The start has no move, and so no sign about one.
  nodes[0] = { ...nodes[0], uci: '', san: '', nags: undefined }
  return { nodes, next: tree.next }
}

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

/** Changes what is written about a position. An empty note, or no signs or marks, removes them. */
export function annotate(tree: Tree, id: number, change: Partial<Pick<TreeNode, 'note' | 'nags' | 'marks'>>): Tree {
  const { note, nags, marks, ...bare } = { ...tree.nodes[id], ...change }
  return { ...tree, nodes: { ...tree.nodes, [id]: { ...bare, ...(note ? { note } : {}), ...(nags?.length ? { nags } : {}), ...(marks?.length ? { marks } : {}) } } }
}
/** Text as it can stand in a PGN comment, where brackets and line breaks do not survive. */
export const cleanNote = (text: string) => text.replace(/[{}]/g, '').replace(/\[%[^[\]]*\]/g, '').replace(/\s+/g, ' ').trim()
/** The comment for a position: what is drawn on the board, the way Lichess and ChessBase write it, and then the text. */
function comment({ note, marks = [] }: TreeNode): string {
  const drawn = (kind: string, length: number) => { const list = marks.filter((m) => m.length === length); return list.length ? `[%${kind} ${list.join(',')}]` : '' }
  const text = [drawn('csl', 3) + drawn('cal', 5), (note ?? '').replace(/[{}]/g, '')].filter(Boolean).join(' ')
  return text && `{${text}}`
}

/** The whole analysis as a PGN, with variations in brackets. */
/** One header. chess.js cannot read escaped quotes. */
export const headerLine = (key: string, value: string): string => `[${key} "${value.replace(/[\r\n]+/g, ' ').replace(/["\\]/g, "'")}"]`
export function treeToPgn(tree: Tree, headers: Record<string, string> = {}): string {
  const line = (first: number): string => {
    const out: string[] = []
    let fresh = true
    for (let id: number | undefined = first; id !== undefined; id = tree.nodes[id].children[0]) {
      const node = tree.nodes[id]
      const number = moveNumber(tree, id)
      out.push(fresh || !number.endsWith('...') ? `${number} ${node.san}` : node.san)
      const [main, ...others] = tree.nodes[node.parent].children
      out.push(...(node.nags ?? []).map((n) => `$${n}`))
      const said = comment(node)
      if (said) out.push(said)
      fresh = main === id && others.length > 0
      if (fresh) out.push(...others.map((o) => `(${line(o)})`))
      fresh ||= !!said
    }
    return out.join(' ')
  }
  const start = tree.nodes[0].fen
  const all = { Event: 'ChessLab analysis', Site: '?', Date: '????.??.??', Round: '-', White: '?', Black: '?', Result: '*', ...headers, ...(start === new Chess().fen() ? {} : { SetUp: '1', FEN: start }) }
  const first = tree.nodes[0].children[0], intro = comment(tree.nodes[0])
  return `${Object.entries(all).map(([k, v]) => headerLine(k, v)).join('\n')}\n\n${intro && `${intro} `}${first === undefined ? '' : `${line(first)} `}${all.Result}\n`
}

/** Reads one game with its variations and comments. A variation is cut short at a move that is not legal; a bad move in the game itself throws. */
export function readTree(pgn: string): Tree {
  const header = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/
  let fen = new Chess().fen()
  const body = pgn.split(/\r?\n/).filter((l) => {
    const h = header.exec(l)
    if (h?.[1].toUpperCase() === 'FEN') fen = new Chess(h[2]).fen()
    return !h && !l.startsWith('%')
  }).join('\n')
  let tree = newTree(fen)
  let at = 0
  /** Where each open variation goes back to, and whether the rest of it is being skipped. */
  const open: Array<{ at: number; skip: boolean }> = []
  let skip = false
  /** What a variation says before its first move, which is about that move. Null when a move has been read. */
  let lead: TreeNode | null = null
  const tell = (to: TreeNode, text: string, marks: string[]): TreeNode => ({
    ...to, ...(text ? { note: to.note && to.note !== text ? `${to.note} ${text}` : text } : {}), ...(marks.length ? { marks: [...new Set([...(to.marks ?? []), ...marks])] } : {})
  })
  const change = (n: TreeNode) => { tree = { ...tree, nodes: { ...tree.nodes, [n.id]: n } } }
  for (const [token] of body.matchAll(/\{[^}]*\}?|;[^\n]*|[()]|\$\d+|[^\s(){};]+/g)) {
    if (token === '(') { open.push({ at, skip }); skip ||= at === 0; at = Math.max(0, tree.nodes[at].parent); lead = { ...tree.nodes[at], note: undefined, marks: undefined }; continue }
    if (token === ')') { const back = open.pop(); if (back) ({ at, skip } = back); lead = null; continue }
    if (skip) continue
    if (token[0] === '{' || token[0] === ';') {
      const text = token.replace(/^[{;]|\}$/g, '').replace(/\[%[^[\]]*\]/g, '').replace(/\s+/g, ' ').trim()
      const marks = [...token.matchAll(/\[%c[as]l\s+([^\]]*)\]/g)].flatMap((m) => m[1].split(',').map((x) => x.trim())).filter((x) => MARK.test(x))
      if (!text && !marks.length) continue
      if (lead) lead = tell(lead, text, marks)
      else change(tell(tree.nodes[at], text, marks))
      continue
    }
    const sign = token[0] === '$' ? Number(token.slice(1)) : Number(Object.keys(SIGNS).find((k) => Number(k) <= 6 && SIGNS[Number(k)] === /[!?]+$/.exec(token)?.[0]) ?? 0)
    const signed = () => { const n = tree.nodes[at]; if (sign && at && !n.nags?.includes(sign)) change({ ...n, nags: [...(n.nags ?? []), sign] }) }
    if (token[0] === '$') { if (!lead) signed(); continue }
    const san = token.replace(/^\d+\.*/, '').replace(/[!?]+$/, '').replace(/^\.+/, '')
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue
    try { ({ tree, id: at } = addMove(tree, at, san.replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O'))) } catch (e) {
      if (!open.length) throw e
      skip = true
      continue
    }
    if (lead?.note || lead?.marks) change(tell(tree.nodes[at], lead.note ?? '', lead.marks ?? []))
    lead = null
    signed()
  }
  return tree
}

/** Every line from the start to an end, the main line first. */
export function allLines(tree: Tree): number[][] {
  const ends: number[] = []
  const walk = (id: number) => { const { children } = tree.nodes[id]; if (children.length) children.forEach(walk); else if (id) ends.push(id) }
  walk(0)
  return ends.map((id) => pathTo(tree, id).slice(1))
}
