import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { EXAMPLE_NAME, EXAMPLE_PGN } from '@shared/example-notebook'
import { IDEAS, LONGEST_NAME, type Notebook, type NotebookChange, type NotebookHead } from '@shared/notebook'
import { readText } from '@shared/pgn'
import { START_FEN } from '@shared/position'
import { newTree, treeToPgn } from '@shared/tree'
import { api } from '../api'
import { How } from '../components/Tips'
import { Empty, PageHeader, Segmented } from '../components/ui'

const count = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`

export function Notebooks() {
  const navigate = useNavigate()
  const [all, setAll] = useState<NotebookHead[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api('notebooks:list').then(setAll).catch((e) => setError(e.message)) }, [])
  const create = async (called: string) => {
    const id = crypto.randomUUID()
    try { await api('notebooks:change', { do: 'create', id, name: called }); navigate(`/notebooks/${id}`) } catch (e) { setError((e as Error).message) }
  }
  const [adding, setAdding] = useState(false)
  const example = async () => {
    const id = crypto.randomUUID()
    setAdding(true); setError('')
    try {
      await api('notebooks:change', { do: 'create', id, name: EXAMPLE_NAME })
      // Without its lines, the playbook would only be in the way.
      try { await api('notebooks:import', { notebook: id, pgn: EXAMPLE_PGN, title: '' }) } catch (e) { await api('notebooks:change', { do: 'delete', id }); throw e }
      navigate(`/notebooks/${id}`)
    } catch (e) { setError((e as Error).message); setAdding(false) }
  }
  const ideas = IDEAS.filter((i) => !all?.some((b) => b.name.toLowerCase() === i.toLowerCase()))
  return (
    <div className="page">
      <PageHeader title="Playbooks" section="notebooks" sub="Keep games, openings and positions together, with your own notes, variations and arrows." />
      {all && <How points={[
        'A playbook holds lines. Each line is a board with moves, variations and your notes.',
        'Play moves on the board to add them. Everything is saved as you go.',
        'Drag with the right mouse button to draw an arrow, or right-click a square to mark it.',
        'To learn a line by heart, choose “Practice this line”. The coach plays the other side.',
        'You can also choose “Add to a playbook” in a game review, a lesson, after a puzzle, in your repertoire or on the analysis board.'
      ]}>{all.length > 0 && !all.some((b) => b.name === EXAMPLE_NAME) && <button className="btn sm start" disabled={adding} onClick={() => void example()}>Add an example</button>}</How>}
      {error && <div className="note bad" role="alert">{error}</div>}
      {all && all.length > 0 && <div className="grid">
        {all.map((b) => (
          <Link key={b.id} to={`/notebooks/${b.id}`} className="card stack" data-testid="notebook">
            <h2 className="h3">{b.name}</h2>
            <p className="small muted">{count(b.chapters)} · changed {new Date(b.changedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
          </Link>
        ))}
      </div>}
      {all && <section className="card stack">
        <h2>{all.length ? 'New playbook' : 'No playbooks yet'}</h2>
        {!all.length && <p>A playbook holds lines, and each line is a board with moves and your notes. Use one for an opening you are learning, or for games you want to look at again.</p>}
        <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(name) }}>
          <input className="grow" aria-label="Name of the playbook" placeholder="What is it about?" maxLength={LONGEST_NAME} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary" disabled={!name.trim()}><Plus size={16} /> Create</button>
        </form>
        {ideas.length > 0 && <div className="row wrap" style={{ gap: 6 }}><span className="small muted">Or start with</span>{ideas.map((i) => <button key={i} className="btn sm" onClick={() => void create(i)}>{i}</button>)}</div>}
        {!all.length && <div className="row wrap small"><span className="muted">Not sure what to put in one?</span><button className="btn sm" disabled={adding} onClick={() => void example()}>Add an example</button></div>}
      </section>}
    </div>
  )
}

export function NotebookPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [book, setBook] = useState<Notebook | null | undefined>(undefined)
  const [name, setName] = useState<string | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  /** The form for a new chapter, which is open from the start in an empty notebook. */
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [from, setFrom] = useState<'board' | 'pgn'>('board')
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null)
  const [text, setText] = useState('')
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: string; text: string } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const load = () => api('notebooks:get', id).then(setBook)
  const fail = (e: unknown) => setMessage({ kind: 'bad', text: (e as Error).message })
  useEffect(() => { load().catch(fail) }, [id])
  const change = async (c: NotebookChange) => {
    setMessage(null)
    try { await api('notebooks:change', c); await load(); return true } catch (e) { fail(e); return false }
  }
  const blank = async () => {
    const chapter = crypto.randomUUID()
    if (await change({ do: 'add', notebook: id, id: chapter, draft: { title: title.trim() || `Line ${book!.chapters.length + 1}`, pgn: treeToPgn(newTree(START_FEN), { Event: '?' }), flipped: false } })) navigate(`/notebooks/${id}/${chapter}`)
  }
  const read = async (pgn: string) => {
    setBusy(true)
    setMessage(null)
    try {
      const { added, skipped, first } = await api('notebooks:import', { notebook: id, pgn, title })
      if (added === 1 && !skipped) return navigate(`/notebooks/${id}/${first}`)
      await load()
      setText(''); setTitle(''); setAdding(false)
      setMessage({ kind: 'good', text: `Added ${count(added)}.${skipped ? ` ChessLab could not read ${skipped === 1 ? '1 game' : `${skipped} games`}, and left ${skipped === 1 ? 'it' : 'them'} out.` : ''}` })
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const save = async () => {
    setMessage(null)
    try { const saved = await api('notebooks:export', { notebook: id }); if (saved) setMessage({ kind: 'good', text: `Exported as ${saved}. Other chess programs can open it.` }) } catch (e) { fail(e) }
  }
  if (book === null) return <div className="page"><Empty title="That playbook does not exist"><Link className="btn" to="/notebooks">All playbooks</Link></Empty></div>
  if (!book) return <div className="page">{message ? <div className="note bad" role="alert">{message.text}</div> : <p className="faint">Loading…</p>}</div>
  const shown = book.chapters.filter((c) => c.title.toLowerCase().includes(find.trim().toLowerCase()))
  const whole = shown.length === book.chapters.length
  const empty = !book.chapters.length, open = adding || empty
  const create = () => void (from === 'board' ? blank() : read(text))
  const add = (
    <form className="card stack" aria-label="New line" onSubmit={(e) => { e.preventDefault(); create() }}>
      <h2>{empty ? 'Add the first line' : 'New line'}</h2>
      <label className="field">Title<input autoFocus maxLength={LONGEST_NAME} value={title} placeholder={`Line ${book.chapters.length + 1}`} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Start with</span><Segmented label="Start with" value={from} onChange={setFrom} options={[['board', 'An empty board'], ['pgn', 'A PGN']]} /></div>
      <input ref={file} type="file" accept=".pgn,.txt" hidden data-testid="notebook-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 20_000_000) return setMessage({ kind: 'bad', text: 'That file is too large for a playbook.' }); void f.arrayBuffer().then((b) => read(readText(new Uint8Array(b)))) }} />
      {from === 'board' ? <p className="small muted">You add the moves on the board, and write notes beside them.</p> : <>
        <label className="field">Paste a PGN<textarea rows={5} className="mono small" spellCheck={false} value={text} placeholder="1. e4 e5 {A comment} 2. Nf3 (2. f4) 2... Nc6" onChange={(e) => setText(e.target.value)} /></label>
        <p className="small muted">Variations, comments and arrows come along. If it has several games, each becomes a line with its own name.</p>
      </>}
      <div className="row wrap">
        <button className="btn primary" disabled={busy || (from === 'pgn' && !text.trim())}><Plus size={16} /> {busy ? 'Reading…' : 'Create line'}</button>
        {from === 'pgn' && <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>Open a file</button>}
        {!empty && <button type="button" className="btn quiet" onClick={() => setAdding(false)}>Cancel</button>}
      </div>
    </form>
  )
  return (
    <div className="page narrow">
      <PageHeader title={book.name} back={{ to: '/notebooks', label: 'Playbooks' }} sub={count(book.chapters.length)}>{!open && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16} /> New line</button>}</PageHeader>
      {message && <div className={`note ${message.kind}`} role="status">{message.text}</div>}
      {book.name === EXAMPLE_NAME && <p className="note">This playbook is an example. You can change it, or delete it at the bottom of this page.</p>}
      {open && add}
      {!empty && <section className="card stack">
        {book.chapters.length > 8 && <input type="search" aria-label="Find a line" placeholder="Find a line" value={find} onChange={(e) => setFind(e.target.value)} />}
        <ol className="chapters">
          {shown.map((c, i) => (
            <li key={c.id} data-testid="chapter">
              {asking === c.id
                ? <><span className="grow">Delete “{c.title}”? This cannot be undone.</span><button className="btn sm danger" onClick={() => void change({ do: 'remove', id: c.id }).then(() => setAsking(null))}>Delete</button><button className="btn sm" onClick={() => setAsking(null)}>Keep it</button></>
                : renaming?.id === c.id
                ? <form className="row grow" onSubmit={(e) => { e.preventDefault(); if (renaming.title.trim()) void change({ do: 'save', id: c.id, title: renaming.title }).then((ok) => { if (ok) setRenaming(null) }) }}><input className="grow" autoFocus aria-label="New title" maxLength={LONGEST_NAME} value={renaming.title} onChange={(e) => setRenaming({ id: c.id, title: e.target.value })} /><button className="btn sm primary" disabled={!renaming.title.trim()}>Rename</button><button type="button" className="btn sm quiet" onClick={() => setRenaming(null)}>Cancel</button></form>
                : <>
                  <Link to={`/notebooks/${id}/${c.id}`}>{c.title}</Link>
                  <button className="btn sm quiet" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => setRenaming({ id: c.id, title: c.title })}><Pencil size={15} /></button>
                  {whole && <><button className="btn sm quiet" aria-label={`Move ${c.title} up`} disabled={i === 0} onClick={() => void change({ do: 'move', id: c.id, by: -1 })}><ArrowUp size={15} /></button>
                  <button className="btn sm quiet" aria-label={`Move ${c.title} down`} disabled={i === shown.length - 1} onClick={() => void change({ do: 'move', id: c.id, by: 1 })}><ArrowDown size={15} /></button></>}
                  <button className="btn sm quiet" aria-label={`Delete ${c.title}`} onClick={() => setAsking(c.id)}><Trash2 size={15} /></button>
                </>}
            </li>
          ))}
        </ol>
        {!shown.length && find && <p className="muted">No line has that in its title.</p>}
      </section>}
      <section className="card stack">
        {name !== null
          ? <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void change({ do: 'rename', id, name }).then((ok) => { if (ok) setName(null) }) }}><input className="grow" autoFocus aria-label="New name" maxLength={LONGEST_NAME} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim()}>Rename</button><button type="button" className="btn quiet" onClick={() => setName(null)}>Cancel</button></form>
          : asking === 'book'
            ? <div className="note bad" role="alertdialog" aria-label="Delete this playbook?"><b>Delete this playbook?</b>{book.chapters.length ? `Its ${count(book.chapters.length)} and your notes go with it. This cannot be undone.` : 'It is empty.'}<div className="row wrap" style={{ marginTop: 10 }}><button className="btn sm danger" onClick={() => void api('notebooks:change', { do: 'delete', id }).then(() => navigate('/notebooks')).catch(fail)}>Delete it</button><button className="btn sm" onClick={() => setAsking(null)}>Keep it</button></div></div>
            : <div className="row wrap">
              <button className="btn" disabled={!book.chapters.length} onClick={() => void save()}><Download size={16} /> Export PGN</button>
              <button className="btn quiet" onClick={() => setName(book.name)}><Pencil size={15} /> Rename playbook</button>
              <button className="btn quiet" onClick={() => setAsking('book')}><Trash2 size={15} /> Delete playbook</button>
            </div>}
      </section>
    </div>
  )
}
