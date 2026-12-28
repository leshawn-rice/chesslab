import { useMemo, useState } from 'react'
import { fromSite, readPlacement } from '@shared/placement'
import { ratingHistory } from '@shared/rating'
import { historyFromGames, mainRating, SITE_NAMES, type SiteAccount } from '@shared/sites'
import { api } from '../api'
import { useApp } from '../state'
import { LineChart } from './LineChart'
import { Segmented } from './ui'

interface Props { account: SiteAccount; onChange: () => Promise<void> }
const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/** One account on a chess site: its ratings and how they moved. */
export function SiteCard({ account, onChange }: Props) {
  const { games, settings, place } = useApp()
  const { site } = account
  const [pace, setPace] = useState<string>('')
  const [forgetting, setForgetting] = useState(false)
  const [placed, setPlaced] = useState(0)
  const name = SITE_NAMES[site]
  const histories = useMemo(() => (account.history.length ? account.history : historyFromGames(games, site)), [account, games, site])
  const main = mainRating(account)
  const shown = histories.find((h) => h.pace === (pace || main?.pace)) ?? histories[0]
  const values = shown?.points.map((p) => p[1]) ?? []
  // Once rated games against bots exist, they say more than another site does.
  const level = main && ratingHistory(games).length === 1 ? fromSite(main.rating, site) : null
  const old = readPlacement(settings.placement)
  return (
    <section className="card stack" aria-label={name}>
      <div className="row"><div className="grow"><h3>{name}</h3>{account.checkedAt && <p className="small muted">{account.username}, last checked {day(account.checkedAt)}</p>}</div>
        {!forgetting && <button className="btn sm quiet" onClick={() => setForgetting(true)}>Remove account</button>}</div>
      {account.ratings.length > 0 && <div className="row wrap ratings" style={{ gap: 22 }} data-testid={`ratings-${site}`}>
        {account.ratings.map((r) => <div key={r.pace}><span className="small muted">{r.pace}</span><div className="value num">{r.rating}{r.rough && <span title="Still settling">?<span className="sr"> (still settling)</span></span>}</div><span className="small faint">{r.games} {r.games === 1 ? 'game' : 'games'}{r.best ? `, best ${r.best}` : ''}</span></div>)}
      </div>}
      {!account.ratings.length && <p className="small muted">This account has no ratings yet.</p>}
      {shown && values.length > 1 && <div className="stack" style={{ gap: 8 }}>
        {histories.length > 1 && <Segmented label={`${name} rating history`} value={shown.pace} onChange={(p) => setPace(p)} options={histories.map((h) => [h.pace, h.pace] as const)} />}
        <LineChart key={shown.pace} values={values} min={Math.min(...values) - 20} max={Math.max(...values) + 20} height={64} label={`${shown.pace} rating on ${name} over time`} describe={(i) => `${shown.pace}, ${day(shown.points[i][0])}: ${values[i]}`} />
        {!account.history.length && <p className="small faint">From the games you imported.</p>}
      </div>}
      {level !== null && placed !== level && old?.rating !== level && <div className="note info">
        A {main!.pace.toLowerCase()} rating of {main!.rating} on {name} is roughly {level} here. The scales differ, so it is only a starting point.
        <div style={{ marginTop: 10 }}><button className="btn sm" onClick={() => void place({ known: old?.known ?? [], missed: old?.missed ?? [], ...(old?.puzzleRating ? { puzzleRating: old.puzzleRating } : {}), at: new Date().toISOString(), rating: level }).then(() => setPlaced(level))}>Start at {level}</button></div>
      </div>}
      {level !== null && placed === level && <div className="note good" role="status">Your ChessLab rating now starts at {level}.</div>}
      {forgetting && <div className="row wrap"><span className="grow small muted">Remove this username and its ratings? Your imported games stay.</span><button className="btn sm quiet" onClick={() => setForgetting(false)}>Keep</button><button className="btn sm danger" onClick={() => void api('sites:forget', site).then(onChange)}>Yes, remove</button></div>}
    </section>
  )
}
