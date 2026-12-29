import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { FileUp } from 'lucide-react'
import { readText } from '@shared/pgn'
import type { ImportResult } from '@shared/imports'
import { PERIODS, SITE_NAMES, SITES, type Site, type SiteAccount } from '@shared/sites'
import { api } from '../api'
import { useApp } from '../state'
import { ImportOutcome } from '../components/ImportOutcome'
import { SiteCard } from '../components/SiteCard'
import { WhichPlayer } from '../components/WhichPlayer'
import { Unreadable } from '../components/Unreadable'
import { Bar, PageHeader, Segmented } from '../components/ui'

type Source = Site | 'file'
const MOST_BYTES = 50_000_000

/** Brings in games played elsewhere: pick where they are, get them, then see what was added. */
export function ImportGames() {
  const { reloadGames } = useApp()
  const [accounts, setAccounts] = useState<SiteAccount[] | null>(null)
  const [source, setSource] = useState<Source>('chesscom')
  const [names, setNames] = useState<Record<Site, string>>({ chesscom: '', lichess: '' })
  const [days, setDays] = useState(90)
  const [text, setText] = useState('')
  const [running, setRunning] = useState<{ done: number; total: number | null; online: boolean } | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const [undone, setUndone] = useState(false)
  const [over, setOver] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const again = useRef<(() => void) | null>(null)

  const load = useCallback(async () => {
    const found = await api('sites:list')
    setAccounts(found)
    await reloadGames()
    return found
  }, [reloadGames])
  useEffect(() => {
    load().then((found) => {
      setNames({ chesscom: '', lichess: '', ...Object.fromEntries(found.map((a) => [a.site, a.username])) })
      if (found[0]) setSource(found[0].site)
    }).catch((e) => setError((e as Error).message))
  }, [load])
  useEffect(() => window.chesslab.onImportProgress((done, total) => setRunning((r) => r && { ...r, done, total })), [])

  const run = async (work: () => Promise<ImportResult | null>, online = false) => {
    setResult(null); setError(''); setUndone(false)
    setRunning({ done: 0, total: null, online })
    let r: ImportResult | null = null
    try { r = await work() } catch (e) { setError((e as Error).message) }
    // A download that failed may still have saved an account or some games.
    await load().catch((e) => setError((e as Error).message))
    if (r && !online) setText('')
    setResult(r)
    setRunning(null)
  }
  const fetchGames = (site: Site) => {
    const work = () => void run(() => api('sites:fetch', { site, username: names[site].trim(), days }), true)
    again.current = work
    work()
  }
  // After a failed try, typing goes on where it stopped.
  useEffect(() => { if (error && !running) form.current?.querySelector<HTMLElement>('input, textarea')?.focus() }, [error, running])
  const drop = (files: File[]) => run(async () => {
    const pgns = files.filter((f) => /\.(pgn|txt)$/i.test(f.name))
    if (!pgns.length) throw new Error('ChessLab reads PGN files. Their names end in .pgn.')
    if (pgns.reduce((n, f) => n + f.size, 0) > MOST_BYTES) throw new Error('That is too much at once. Import at most 50 MB at a time.')
    return api('games:import', await Promise.all(pgns.map(async (f) => readText(new Uint8Array(await f.arrayBuffer())))))
  })
  const undo = async () => {
    try {
      await api('games:undoImport', result!.ids)
      await load()
      setResult(null); setUndone(true)
    } catch (e) { setError((e as Error).message) }
  }

  // A file can be dropped anywhere in the window.
  const dropped = useRef(drop)
  dropped.current = drop
  const busy = !!running
  useEffect(() => {
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const drag = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(!busy) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const put = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); setOver(false); if (!busy) { setSource('file'); void dropped.current([...e.dataTransfer!.files]) } }
    addEventListener('dragover', drag); addEventListener('dragleave', leave); addEventListener('drop', put)
    return () => { removeEventListener('dragover', drag); removeEventListener('dragleave', leave); removeEventListener('drop', put) }
  }, [busy])

  const submit = (e: FormEvent) => { e.preventDefault(); if (source === 'file') void run(() => api('games:import', [text])); else fetchGames(source) }
  const problem = error && <p id="import-error" className="note bad" role="alert">{error}</p>
  const known = accounts?.filter((a) => a.checkedAt) ?? []
  return (
    <div className="page narrow">
      <PageHeader title="Import games" section="games" sub="Bring in games you played elsewhere, and review them with the coach." back={{ to: '/games', label: 'My games' }} />
      <Unreadable kind="sites" after={accounts} />
      {running ? (
        <section className="card stack" role="status" aria-label="Importing">
          <div className="row"><h2 className="grow">{running.online ? 'Getting your games' : 'Reading games'}</h2>{running.online && <button className="btn sm" onClick={() => void api('sites:cancel')}>Stop</button>}</div>
          {running.total ? <Bar value={running.done} max={running.total} label="Import progress" /> : <div className="bar busy" />}
          <p className="small muted num">{running.done ? `${running.done.toLocaleString('en-US')}${running.total ? ` of ${running.total.toLocaleString('en-US')}` : ''} so far` : 'Starting…'}</p>
        </section>
      ) : result ? (
        <>
          {problem}
          <ImportOutcome result={result} onMore={() => { setResult(null); setError('') }} onUndo={() => void undo()} onContinue={source === 'file' ? undefined : () => again.current?.()} />
        </>
      ) : (
        <>
          {undone && <div className="note info" role="status">The import was undone.</div>}
          <form ref={form} className="card stack" style={{ gap: 18 }} onSubmit={submit}>
            <Segmented fill label="Where are your games?" value={source} onChange={(s) => { setSource(s); setError('') }} options={[...SITES.map((s) => [s, SITE_NAMES[s]] as const), ['file', 'File or text']]} />
            {source === 'file' ? (
              <>
                <div className="dropzone"><FileUp size={26} aria-hidden /><p><b>Drop PGN files here</b><br /><span className="small muted">One file can hold many games.</span></p><button type="button" className="btn" onClick={() => void run(() => api('games:import'))}>Choose files</button></div>
                <label className="field">Or paste a PGN<textarea rows={5} className="mono small" spellCheck={false} value={text} aria-describedby={error ? 'import-error' : undefined} onChange={(e) => setText(e.target.value)} /></label>
                {problem}
                <button className="btn primary start" disabled={!text.trim()}>Import</button>
              </>
            ) : (
              <>
                <label className="field">{SITE_NAMES[source]} username<input key={source} value={names[source]} maxLength={30} spellCheck={false} autoComplete="off" aria-invalid={!!error} aria-describedby={error ? 'import-error' : undefined} onChange={(e) => { setNames({ ...names, [source]: e.target.value }); setError('') }} /></label>
                {problem}
                <div className="field"><span aria-hidden>How far back</span><Segmented fill label="How far back" value={days} onChange={setDays} options={PERIODS} /></div>
                <button className="btn primary start" disabled={!names[source].trim()}>{error ? 'Try again' : 'Get my games'}</button>
                <p className="small faint">ChessLab goes online for games only when you ask. It sends your username to {SITE_NAMES[source]} and reads your public games and ratings.</p>
              </>
            )}
          </form>
          <WhichPlayer />
        </>
      )}
      {!running && known.length > 0 && <section className="section"><h2>Your accounts</h2><div className="stack">{known.map((a) => <SiteCard key={a.site} account={a} onChange={async () => { await load(); setNames((n) => ({ ...n, [a.site]: '' })) }} />)}</div></section>}
      {!running && <p className="small faint">Imported games help choose what you practice. They do not change your ChessLab rating or daily goals.</p>}
      {over && <div className="drop-cover" aria-hidden><FileUp size={34} />Drop to import</div>}
    </div>
  )
}
