import { useEffect, useId, useState } from 'react'
import { Bookmark } from 'lucide-react'
import type { Puzzle } from '@shared/api'
import { explain, PUZZLE_OPENINGS, type Collection, type CollectionChange } from '@shared/puzzles'
import { api } from '../api'
import { draftOfPuzzle } from '@shared/notebook'
import { AddToNotebook } from './AddToNotebook'
import { Speak } from './Speak'
import { THEMES } from './ui'

/** What is told once a puzzle is over: why the solution works, what it was about, and a way to keep it. */
export function PuzzleNotes({ puzzle }: { puzzle: Puzzle }) {
  const why = explain(puzzle)
  return (
    <>
      <div className="note" data-testid="why"><b>Why it works</b>{why}</div>
      <Speak text={why} auto={false} />
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="tag num">Rated {puzzle.rating}</span>
        {puzzle.opening && <span className="tag">{PUZZLE_OPENINGS[puzzle.opening]?.[0]}</span>}
        {puzzle.themes.map((t) => THEMES[t]).filter(Boolean).map((t) => <span key={t} className="tag">{t}</span>)}
      </div>
      <Keep key={puzzle.id} puzzle={puzzle.id} />
      <AddToNotebook key={`n${puzzle.id}`} plain make={() => draftOfPuzzle(puzzle, `Puzzle: ${puzzle.themes.map((t) => THEMES[t]).find(Boolean) ?? 'Tactics'}`)} />
    </>
  )
}

/** Puts a puzzle into the person's own collections. */
function Keep({ puzzle }: { puzzle: string }) {
  const [open, setOpen] = useState(false)
  const [mine, setMine] = useState<Collection[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const id = useId()
  useEffect(() => { if (open) api('collections:list').then(setMine).catch((e) => setError(e.message)) }, [open])
  const change = async (c: CollectionChange) => {
    setError('')
    try { setMine(await api('collections:change', c)); return true } catch (e) { setError((e as Error).message); return false }
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      <button className="btn sm start" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><Bookmark size={15} aria-hidden /> Save to a collection</button>
      {open && mine && <div id={id} className="stack" style={{ gap: 8 }}>
        {mine.map((c) => (
          <label key={c.id} className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={c.puzzles.includes(puzzle)} onChange={(e) => void change({ do: e.target.checked ? 'add' : 'remove', id: c.id, puzzle })} />
            <span className="grow">{c.name}</span><span className="small muted num">{c.puzzles.length}</span>
          </label>
        ))}
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void change({ do: 'create', id: crypto.randomUUID(), name, puzzle }).then((ok) => { if (ok) setName('') }) }}>
          <input className="grow" aria-label="Name of a new collection" placeholder="New collection" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn sm" disabled={!name.trim()}>Add</button>
        </form>
      </div>}
      {error && <div className="note bad" role="alert">{error}</div>}
    </div>
  )
}
