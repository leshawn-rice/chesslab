import { useCallback, useEffect, useState } from 'react'
import { FileUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ImportResult } from '@shared/imports'
import { readText } from '@shared/pgn'
import { SITES, type SiteAccount } from '@shared/sites'
import { api } from '../api'
import { useApp } from '../state'
import { SiteCard } from '../components/SiteCard'
import { WhichPlayer } from '../components/WhichPlayer'
import { Bar, PageHeader } from '../components/ui'

const games = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`

function Outcome({ result: r, onUndo }: { result: ImportResult; onUndo: () => void }) {
  const added = r.ids.length
  return (
    <div className={`note ${r.problem ? 'bad' : added ? 'good' : 'info'}`} role="status">
      <b>{added ? `${games(added)} added` : 'No new games'}</b>
      {r.problem && <p>{r.problem}</p>}
      {r.duplicateIds.length > 0 && <p>{games(r.duplicateIds.length)} {r.duplicateIds.length === 1 ? 'was' : 'were'} here already.</p>}
      {r.variants > 0 && <p>{games(r.variants)} left out, because ChessLab does not play Chess960 and other variants.</p>}
      {r.more && <p>There are more games. Get them again to continue from here.</p>}
      {r.failed.length > 0 && <details><summary>{games(r.failed.length)} could not be read</summary><ul>{r.failed.slice(0, 20).map((f, i) => <li key={i}>{f}</li>)}</ul></details>}
      {added > 0 && <div className="row wrap" style={{ marginTop: 10 }}><Link className="btn sm" to={`/review/${r.ids[0]}`}>{added === 1 ? 'Review it' : 'Review the newest'}</Link><Link className="btn sm" to="/games">See my games</Link><button className="btn sm quiet" onClick={onUndo}>Undo this import</button></div>}
    </div>
  )
}

/** Brings in games played elsewhere: from files, pasted text, or an account on a chess site. */
export function ImportGames() {
  const { reloadGames } = useApp()
  const [accounts, setAccounts] = useState<SiteAccount[] | null>(null)
  const [running, setRunning] = useState<{ done: number; total: number | null; online: boolean } | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [over, setOver] = useState(false)
  const load = useCallback(async () => { setAccounts(await api('sites:list')); await reloadGames() }, [reloadGames])
  useEffect(() => { load().catch((e) => setError((e as Error).message)) }, [load])
  useEffect(() => window.chesslab.onImportProgress((done, total) => setRunning((r) => r && { ...r, done, total })), [])

  const run = async (work: () => Promise<ImportResult | null>, online = false) => {
    setResult(null); setError('')
    setRunning({ done: 0, total: null, online })
    try {
      const r = await work()
      setResult(r)
      if (r && !online) setText('')
    } catch (e) { setError((e as Error).message) }
    // A download that failed may still have saved an account or some games.
    await load().catch((e) => setError((e as Error).message))
    setRunning(null)
  }
  const drop = (files: File[]) => run(async () => {
    const pgns = files.filter((f) => /\.(pgn|txt)$/i.test(f.name))
    if (!pgns.length) throw new Error('Drop PGN files here. They end in .pgn.')
    if (pgns.reduce((n, f) => n + f.size, 0) > 50_000_000) throw new Error('That is too much at once. Import at most 50 MB at a time.')
    return api('games:import', await Promise.all(pgns.map(async (f) => readText(new Uint8Array(await f.arrayBuffer())))))
  })
  return (
    <div className="page">
      <PageHeader title="Import games" sub="Review games you played elsewhere with the coach. They count toward what you should work on, but not toward your ChessLab rating or daily goals." back={{ to: '/games', label: 'My games' }} />
      {running && <div className="card stack" role="status">
        <div className="row"><p className="grow muted">{running.online ? 'Getting your games. ' : 'Reading games. '}{running.done > 0 && `${running.done}${running.total ? ` of ${running.total}` : ''} so far.`}</p>
          {running.online && <button className="btn sm" onClick={() => void api('sites:cancel')}>Stop</button>}</div>
        {running.total !== null && <Bar value={running.done} max={running.total} label="Import progress" />}
      </div>}
      {error && <div className="note bad" role="alert">{error}</div>}
      {result && <Outcome result={result} onUndo={() => void api('games:undoImport', result.ids).then(load).then(() => setResult(null)).catch((e) => setError((e as Error).message))} />}
      {!running && <WhichPlayer />}
      <h2>From your account</h2>
      <p className="muted">ChessLab goes online only when you press “Get my games”. It sends your username to that site, and reads public games and ratings.</p>
      {accounts && <div className="grid sites">{SITES.map((s) => <SiteCard key={s} site={s} account={accounts.find((a) => a.site === s)} busy={!!running} onFetch={(work) => run(work, true)} onChange={load} />)}</div>}
      <h2>From a file or text</h2>
      <section className={`card stack drop ${over ? 'over' : ''}`} aria-label="From a file or text"
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!running) void drop([...e.dataTransfer.files]) }}>
        <div className="row wrap"><p className="grow muted">Drop PGN files here, or choose them. One file can hold many games.</p><button className="btn" disabled={!!running} onClick={() => void run(() => api('games:import'))}><FileUp size={17} /> Choose files</button></div>
        <label className="field">Or paste a PGN<textarea rows={6} className="mono small" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button className="btn primary start" disabled={!!running || !text.trim()} onClick={() => void run(() => api('games:import', [text]))}>Import</button>
      </section>
    </div>
  )
}
