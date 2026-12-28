import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { fromSite, readPlacement } from '@shared/placement'
import { ratingHistory } from '@shared/rating'
import { historyFromGames, mainRating, PERIODS, SITE_NAMES, type Site, type SiteAccount } from '@shared/sites'
import type { ImportResult } from '@shared/imports'
import { api } from '../api'
import { useApp } from '../state'
import { LineChart } from './LineChart'
import { Segmented } from './ui'

interface Props { site: Site; account: SiteAccount | undefined; /** An import is running. */ busy: boolean; onFetch: (run: () => Promise<ImportResult>) => Promise<void>; onChange: () => Promise<void> }
const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/** One account on a chess site: its ratings, and a button that fetches its games. */
export function SiteCard({ site, account, busy, onFetch, onChange }: Props) {
  const { games, settings, place } = useApp()
  const [username, setUsername] = useState(account?.username ?? '')
  const [days, setDays] = useState(90)
  const [pace, setPace] = useState<string>('')
  const [forgetting, setForgetting] = useState(false)
  const [placed, setPlaced] = useState(0)
  const name = SITE_NAMES[site]
  const histories = useMemo(() => (account?.history.length ? account.history : historyFromGames(games, site)), [account, games, site])
  const main = account && mainRating(account)
  const shown = histories.find((h) => h.pace === (pace || main?.pace)) ?? histories[0]
  const values = shown?.points.map((p) => p[1]) ?? []
  // Once rated games against bots exist, they say more than another site does.
  const level = main && ratingHistory(games).length === 1 ? fromSite(main.rating, site) : null
  const old = readPlacement(settings.placement)
  return (
    <section className="card stack" aria-label={name}>
      <div><h2>{name}</h2>{account?.checkedAt && <p className="small muted">{account.username}, last checked {day(account.checkedAt)}</p>}</div>
      {!!account?.ratings.length && <div className="row wrap" style={{ gap: 22 }} data-testid={`ratings-${site}`}>
        {account.ratings.map((r) => <div key={r.pace}><span className="small muted">{r.pace}</span><div className="value num">{r.rating}{r.rough && <span title="Still settling">?</span>}</div><span className="small faint">{r.games} {r.games === 1 ? 'game' : 'games'}{r.best ? `, best ${r.best}` : ''}</span></div>)}
      </div>}
      {account?.checkedAt && !account.ratings.length && <p className="small muted">This account has no ratings yet.</p>}
      {shown && values.length > 1 && <div className="stack" style={{ gap: 8 }}>
        {histories.length > 1 && <Segmented label={`${name} rating history`} value={shown.pace} onChange={(p) => setPace(p)} options={histories.map((h) => [h.pace, h.pace] as const)} />}
        <LineChart key={shown.pace} values={values} min={Math.min(...values) - 20} max={Math.max(...values) + 20} height={64} label={`${shown.pace} rating on ${name} over time`} describe={(i) => `${shown.pace}, ${day(shown.points[i][0])}: ${values[i]}`} />
        {!account?.history.length && <p className="small faint">From the games you imported.</p>}
      </div>}
      {level !== null && placed !== level && old?.rating !== level && <div className="note info">
        A {main!.pace.toLowerCase()} rating of {main!.rating} on {name} is roughly {level} here. The scales differ, so it is only a starting point.
        <div style={{ marginTop: 10 }}><button className="btn sm" onClick={() => void place({ known: old?.known ?? [], missed: old?.missed ?? [], ...(old?.puzzleRating ? { puzzleRating: old.puzzleRating } : {}), at: new Date().toISOString(), rating: level }).then(() => setPlaced(level))}>Start at {level}</button></div>
      </div>}
      {level !== null && placed === level && <div className="note good" role="status">Your ChessLab rating now starts at {level}.</div>}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void onFetch(() => api('sites:fetch', { site, username: username.trim(), days })) }}>
        <label className="field">{name} username<input value={username} maxLength={30} spellCheck={false} autoComplete="off" onChange={(e) => setUsername(e.target.value)} /></label>
        <Segmented fill label={`How far back on ${name}`} value={days} onChange={setDays} options={PERIODS} />
        <div className="row"><button className="btn primary grow" disabled={busy || !username.trim()}><RefreshCw size={16} /> Get my games</button>
          {account && !forgetting && <button type="button" className="btn quiet" disabled={busy} onClick={() => setForgetting(true)}>Remove account</button>}</div>
      </form>
      {forgetting && <div className="row wrap"><span className="grow small muted">Remove this username and its ratings? Your imported games stay.</span><button className="btn sm quiet" onClick={() => setForgetting(false)}>Keep</button><button className="btn sm danger" onClick={() => void api('sites:forget', site).then(onChange).then(() => { setForgetting(false); setUsername('') })}>Yes, remove</button></div>}
    </section>
  )
}
