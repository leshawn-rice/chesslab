import { canUseModel } from '@shared/bots'
import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { describePlan, ideasFor, levelFor, openingChoices, readHabits, settleSide, sideFor, STYLE_LIMIT, STYLES, withHabits, type Broad, type Habits, type Idea, type PlanDraft } from '@shared/plan'
import { setUp, type PracticeContent } from '@shared/practice'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Segmented } from './ui'

const NOTHING: PlanDraft = { opening: null, position: null, color: null, style: null, level: null }

/** Sets up a game with the coach, from a request in plain words or from the lists. */
export function PlanGame() {
  const { bots, games, settings, setSetting } = useApp()
  const { start, myRating } = useDrill()
  const [practice, setPractice] = useState<PracticeContent | null>(null)
  const [draft, setDraft] = useState(() => withHabits(NOTHING, readHabits(settings.coachGame)))
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [remark, setRemark] = useState('')
  const [error, setError] = useState('')
  /** The rest of what the coach could have picked, and things to click when nothing matched. */
  const [more, setMore] = useState<Idea[]>([])
  const [offers, setOffers] = useState<Idea[]>([])
  const on = canUseModel(settings)
  useEffect(() => { api('practice:content').then(setPractice).catch((e) => setError((e as Error).message)) }, [])
  const choices = useMemo(() => (practice ? openingChoices(practice) : []), [practice])
  if (!practice) return error ? <div className="note bad" role="alert">{error}</div> : null

  const usual = Math.round(Math.min(2200, Math.max(400, myRating)) / 100) * 100
  const habits = readHabits(settings.coachGame)
  const level = levelFor(draft, usual)
  const side = sideFor(draft, choices, practice)
  const says = describePlan(draft, choices, practice, usual)
  const change = (d: Partial<PlanDraft>) => { setDraft({ ...draft, ...d }); if ('opening' in d) { setRemark(''); setMore([]); setOffers([]) } }
  /** A choice made with the controls is there again next time. */
  const choose = (h: Partial<Habits>) => { change(h); setSetting('coachGame', JSON.stringify({ ...habits, ...h })).catch((e) => setError((e as Error).message)) }
  const recent = games.flatMap((g) => g.plan?.opening ?? g.drill?.id ?? [])
  const ideas = (kind: Exclude<Broad, 'weakness'>, rating = usual, color = draft.color) => ideasFor(kind, practice, choices, rating, recent, color)
  /** What the player loses the most by, as a kind of game. */
  const weakest = async (): Promise<Exclude<Broad, 'weakness'>> => {
    const area = (await api('practice:report')).insights.areas.find((a) => a.evidence.length && a.need > 0.5)?.area
    return !area ? 'any' : area === 'opening' || area === 'middlegame' || area === 'endgame' ? area : 'tactics'
  }

  const ask = async () => {
    if (!request.trim() || busy) return
    setBusy(true); setError(''); setRemark(''); setMore([]); setOffers([])
    try {
      const r = await api('coach:plan', request.trim())
      const matched = r && (r.broad || r.draft.opening || r.draft.position || r.draft.style || r.draft.level || r.draft.color || r.harder)
      const without = r?.missing && `I do not have the ${r.missing.replace(/\b[a-z]/g, (c) => c.toUpperCase())}.`
      if (!matched) {
        setDraft(withHabits(NOTHING, habits))
        setOffers([ideas('opening', usual, null)[0], ideas('middlegame', usual, null)[0], ideas('endgame', usual, null)[0]])
        setRemark('I could not tell what to practice from that. Would one of these do?')
        return
      }
      const level = r.draft.level ?? (r.harder ? Math.min(2200, Math.max(400, (habits.level ?? usual) + r.harder * 300)) : null)
      if (!r.broad) {
        setDraft(withHabits({ ...r.draft, level }, habits))
        setRemark(without ? `${without} This is the closest I can do.` : r.exact ? '' : 'I do not have exactly that. This is the closest I can do.')
        return
      }
      const kind = r.broad === 'weakness' ? await weakest() : r.broad
      const [first, ...rest] = ideas(kind, level ?? usual, r.draft.color)
      setDraft(withHabits({ ...r.draft, level, opening: first.opening, position: first.position }, habits))
      setMore(rest)
      setRemark(without ? `${without} How about this instead?` : r.broad === 'weakness' ? (kind === 'any' ? 'I have not seen enough of your games to know your weak spots yet, so I picked something for your level.' : `Your games say ${{ opening: 'openings', middlegame: 'middlegames', endgame: 'endgames', tactics: 'sharp positions' }[kind]} need the most work.`) : 'I picked something that suits your level.')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const go = async () => {
    const coach = bots.find((b) => b.id === 'coach')!
    const p = practice.positions.find((x) => x.id === draft.position)
    const at = p ? setUp(p) : { startFen: new Chess().fen(), moves: [] }
    const settled = settleSide(draft)
    const color = sideFor(settled, choices, practice) === 'b' ? 'b' : 'w'
    const plan = { says: describePlan(settled, choices, practice, usual), ...(draft.opening && !p ? { opening: draft.opening } : {}), ...(draft.style ? { style: draft.style } : {}) }
    try {
      await start({ startFen: at.startFen, moves: at.moves, color, bot: coach, rating: level, plan, drill: p && { id: p.id, title: p.title, goal: p.goal, area: p.kind, brief: p.brief, plan: p.plan } })
    } catch (e) { setError((e as Error).message) }
  }
  const positions = (kind: 'endgame' | 'middlegame') => practice.positions.filter((p) => p.kind === kind).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.title}</option>)
  return (
    <section className="card stack" style={{ gap: 14 }} aria-label="Play the coach">
      <div className="row" style={{ gap: 14 }}><div><h2>Play the coach</h2><p className="muted">Every move gets a comment, and you can take moves back. These games are never rated.</p></div></div>
      {on && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void ask() }}>
          <input className="grow" aria-label="What do you want to practice?" placeholder="I want to practice openings" maxLength={500} value={request} onChange={(e) => setRequest(e.target.value)} />
          <button className="btn" disabled={busy || !request.trim()}>{busy ? 'Thinking…' : 'Set it up'}</button>
        </form>
      )}
      <div className="plan-fields">
        <label className="field">Practice
          <select value={draft.position ? `p:${draft.position}` : draft.opening ? `o:${draft.opening}` : ''} onChange={(e) => { const v = e.target.value; const picked = { opening: v.startsWith('o:') ? v.slice(2) : null, position: v.startsWith('p:') ? v.slice(2) : null }; change({ ...picked, color: withHabits({ ...NOTHING, ...picked }, habits).color }) }}>
            <option value="">A normal game</option>
            <optgroup label="Openings">{choices.map((c) => <option key={c.name} value={`o:${c.name}`}>{c.name}</option>)}</optgroup>
            <optgroup label="Middlegames">{positions('middlegame')}</optgroup>
            <optgroup label="Endgames">{positions('endgame')}</optgroup>
          </select>
        </label>
        <label className="field">How the coach plays
          <select value={draft.style ?? ''} onChange={(e) => choose({ style: (e.target.value || null) as PlanDraft['style'] })}>
            <option value="">No special style</option>
            {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field"><span className="row"><span className="grow">Coach’s level</span><b className="num">{level}</b></span>
          <input type="range" aria-label="Coach’s level" min={400} max={draft.style ? STYLE_LIMIT : 2200} step={draft.style ? 50 : 100} value={level} onChange={(e) => { const n = Number(e.target.value); choose({ level: n === usual ? null : n }) }} />
        </label>
        {!draft.position && <div className="field">You play<Segmented fill label="You play" value={side} onChange={(c) => choose({ color: c })} options={[['w', 'White'], ['b', 'Black'], ['random', 'Random']]} /></div>}
      </div>
      {draft.style && <p className="small faint">With a style, the coach plays at up to {STYLE_LIMIT}.</p>}
      {error && <div className="note bad" role="alert">{error}</div>}
      <div className="note info" role="status"><b>Coach</b>{remark && `${remark} `}{!offers.length && says}
        {offers.length > 0 && <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>{offers.map((o) => <button key={o.title} className="btn sm" onClick={() => change({ opening: o.opening, position: o.position })}>{o.title}</button>)}</div>}
        {more.length > 0 && <div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => { const [next, ...rest] = more; setDraft({ ...draft, opening: next.opening, position: next.position }); setMore(rest); setRemark('How about this instead?') }}>Something else</button></div>}
      </div>
      <button className="btn primary lg" style={{ alignSelf: 'start' }} disabled={busy} onClick={() => void go()}>Start game</button>
    </section>
  )
}
