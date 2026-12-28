import { useEffect, useState } from 'react'
import { NotebookPen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { LONGEST_NAME, type Draft, type NotebookHead } from '@shared/notebook'
import { api } from '../api'

/** The notebook used last, which is most likely the next one too. */
let usual = ''
const NEW = 'new'

/** Puts what is on the screen into a study notebook, as a new chapter. */
export function AddToNotebook({ make, plain, label = 'Add to a notebook', onAdded }: { make: () => Draft; /** An ordinary button, for beside others that are. */ plain?: boolean; label?: string; /** Called with the way to the new chapter. */ onAdded?: (to: string) => void }) {
  const [books, setBooks] = useState<NotebookHead[] | null>(null)
  const [open, setOpen] = useState(false)
  const [book, setBook] = useState('')
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [result, setResult] = useState<{ ok: boolean; text: string; to?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    let gone = false
    api('notebooks:list').then((all) => {
      if (gone) return
      setBooks(all)
      setBook(all.find((b) => b.id === usual)?.id ?? all[0]?.id ?? NEW)
      setName(all.length ? '' : 'My notebook')
    }).catch((e) => { if (!gone) { setResult({ ok: false, text: e.message }); setOpen(false) } })
    return () => { gone = true }
  }, [open])
  const start = () => {
    setResult(null)
    try { setTitle(make().title); setOpen(true) } catch (e) { setResult({ ok: false, text: (e as Error).message }) }
  }
  const save = async () => {
    setBusy(true)
    setResult(null)
    try {
      const id = crypto.randomUUID(), draft = { ...make(), title }
      const to = book === NEW ? crypto.randomUUID() : book
      if (book === NEW) {
        await api('notebooks:change', { do: 'create', id: to, name })
        // If adding fails now, trying again uses this notebook.
        setBooks((all) => [...(all ?? []), { id: to, name, chapters: 0, changedAt: '' }]); setBook(to)
      }
      await api('notebooks:change', { do: 'add', notebook: to, id, draft: { title: draft.title, pgn: draft.pgn, flipped: draft.flipped, ...(draft.link?.match(/^\/(review|lesson)\//) ? { link: draft.link } : {}) } })
      usual = to
      setResult({ ok: true, text: `Added to ${book === NEW ? name : books?.find((b) => b.id === to)?.name}.`, to: `/notebooks/${to}/${id}` })
      setOpen(false)
      onAdded?.(`/notebooks/${to}/${id}`)
    } catch (e) { setResult({ ok: false, text: (e as Error).message }) } finally { setBusy(false) }
  }
  return (
    <>
      {!open && <button className={`btn sm ${plain ? 'start' : 'quiet'}`} onClick={start}><NotebookPen size={15} aria-hidden /> {label}</button>}
      {open && books && <form className="stack" style={{ gap: 10 }} aria-label={label} onSubmit={(e) => { e.preventDefault(); void save() }}>
        {books.length > 0 && <label className="field">Notebook<select value={book} onChange={(e) => setBook(e.target.value)}>{books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value={NEW}>New notebook…</option></select></label>}
        {book === NEW && <label className="field">Name of the new notebook<input maxLength={LONGEST_NAME} value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <label className="field">Chapter title<input maxLength={LONGEST_NAME} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="row"><button type="button" className="btn quiet" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary grow" disabled={busy || !title.trim() || (book === NEW && !name.trim())}>Add chapter</button></div>
      </form>}
      {result && <p className="small" role={result.ok ? 'status' : 'alert'}>{result.text} {result.to && <Link to={result.to}>Open it</Link>}</p>}
    </>
  )
}
