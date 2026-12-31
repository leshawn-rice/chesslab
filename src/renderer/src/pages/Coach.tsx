import { canUseModel } from '@shared/bots'
import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Link } from 'react-router-dom'
import { describePlan, ideasFor, levelFor, openingChoices, readHabits, settleSide, sideFor, STYLE_LIMIT, STYLES, withHabits, type Broad, type Habits, type Idea, type PlanDraft } from '@shared/plan'
import { setUp, type PracticeContent } from '@shared/practice'
import { api } from '../api'
import { useDrill } from '../drill'
import { useApp } from '../state'
import { Board } from '../components/Board'
import { SectionBadge } from '../components/sections'
import { Segmented } from '../components/ui'

const NO_CONTENT: PracticeContent = { openings: [], positions: [] }
const NOTHING: PlanDraft = { opening: null, position: null, color: null, style: null, level: null }

/** Sets up a game with the coach, from a request in plain words or from the lists. The board shows what will be played. */
export function CoachPage() {
  const { bots, games, settings, setSetting } = useApp()
  const { start, myRating } = useDrill()
  const [practice, setPractice] = useState<PracticeContent | null>(null), content = practice ?? NO_CONTENT
  const [draft, setDraft] = useState(() => withHabits(NOTHING, readHabits(settings.coachGame)))
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [remark, setRemark] = useState('')
  const [error, setError] = useState('')
  /** The rest of what the coach could have picked, and things to click when nothing matched. */
  const [more, setMore] = useState<Idea[]>([])
  const [offers, setOffers] = useState<Idea[]>([])
  /** The color asked for in words or clicked for this game. "Something else" keeps it. */
  const [wanted, setWanted] = useState<PlanDraft['color']>(null)
  /** What fits the person now. It stays the same while they choose. */
  const [forYou, setForYou] = useState<Idea[]>([])
  const on = canUseModel(settings)
  useEffect(() => { api('practice:content').then(setPractice).catch((e) => setError((e as Error).message)) }, [])
  const choices = useMemo(() => (practice ? openingChoices(practice) : []), [practice])
  useEffect(() => {
    if (!practice) return
    let gone = false
    const suggest = (kind: Exclude<Broad, 'weakness'>) => { if (!gone) setForYou([...new Map([ideas(kind)[0], ...ideas('any')].map((i) => [i.title, i])).values()].slice(0, 2)) }
    weakest().then(suggest, () => suggest('any'))
    return () => { gone = true }
  }, [practice]) // eslint-disable-line react-hooks/exhaustive-deps

  const usual = Math.round(Math.min(2200, Math.max(400, myRating)) / 100) * 100
  const habits = readHabits(settings.coachGame)
  const level = levelFor(draft, usual)
  const side = sideFor(draft, choices, content)
  const says = describePlan(draft, choices, content, usual)
  const change = (d: Partial<PlanDraft>) => { setDraft({ ...draft, ...d }); if ('opening' in d) { setWanted(null); setRemark(''); setMore([]); setOffers([]) } }
  /** A choice made with the controls is there again next time. */
  const choose = (h: Partial<Habits>) => { change(h); setSetting('coachGame', JSON.stringify({ ...habits, ...h })).catch((e) => setError((e as Error).message)) }
  /** A color for one opening is not a new habit. */
  const chooseColor = (color: NonNullable<PlanDraft['color']>) => { if (draft.opening) change({ color }); else choose({ color }); setWanted(color) }
  const recent = games.flatMap((g) => g.plan?.opening ?? g.drill?.id ?? [])
  const ideas = (kind: Exclude<Broad, 'weakness'>, rating = usual, color: PlanDraft['color'] = null) => ideasFor(kind, content, choices, rating, recent, color)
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
        setOffers([ideas('opening')[0], ideas('middlegame')[0], ideas('endgame')[0]])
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
      setDraft(withHabits({ ...r.draft, level, opening: first.opening, position: first.position }, habits)); setWanted(r.draft.color)
      setMore(rest)
      setRemark(without ? `${without} How about this instead?` : r.broad === 'weakness' ? (kind === 'any' ? 'I have not seen enough of your games to know your weak spots yet, so I picked something for your level.' : `Your games say ${{ opening: 'openings', middlegame: 'middlegames', endgame: 'endgames', tactics: 'sharp positions' }[kind]} need the most work.`) : 'I picked something that suits your level.')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const go = async () => {
    const coach = bots.find((b) => b.id === 'coach')!
    const p = content.positions.find((x) => x.id === draft.position)
    const at = p ? setUp(p) : { startFen: new Chess().fen(), moves: [] }
    const settled = settleSide(draft)
    const color = sideFor(settled, choices, content) === 'b' ? 'b' : 'w'
    const plan = { says: describePlan(settled, choices, content, usual), ...(draft.opening && !p ? { opening: draft.opening } : {}), ...(draft.style ? { style: draft.style } : {}) }
    try {
      await start({ startFen: at.startFen, moves: at.moves, color, bot: coach, rating: level, plan, drill: p && { id: p.id, title: p.title, goal: p.goal, area: p.kind, brief: p.brief, plan: p.plan } })
    } catch (e) { setError((e as Error).message) }
  }
  const positions = (kind: 'endgame' | 'middlegame') => content.positions.filter((p) => p.kind === kind).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.title}</option>)
  /** Where the game starts, or where its opening leads. */
  const shown = useMemo(() => {
    const p = content.positions.find((x) => x.id === draft.position), at = p && setUp(p), g = new Chess(at?.startFen)
    for (const m of at ? at.moves : choices.find((c) => c.name === draft.opening)?.start ?? []) g.move(m)
    return g.fen()
  }, [content, choices, draft.position, draft.opening])
  const pick = (picked: Pick<PlanDraft, 'opening' | 'position'>) => change({ ...picked, color: withHabits({ ...NOTHING, ...picked }, habits).color })
  const open = games.find((g) => g.botId === 'coach' && g.result === '*'), last = games.find((g) => g.botId !== 'imported' && g.result !== '*' && g.moves.length > 0)
  return (
    <div className="table">
      <Board fen={shown} orientation={side === 'b' ? 'black' : 'white'} />
      <section className="side panel" aria-label="Play the coach">
        <div className="panel-head">
          <div className="row"><SectionBadge of="coach" /><h1 className="grow">Play the coach</h1><Link className="btn sm quiet" to="/settings/coach">Coach settings</Link></div>
          <p className="small muted about">Every move gets a comment, and you can take moves back. These games are never rated.</p>
        </div>
        <div className="panel-body">
          {open && <div className="note info row"><span className="grow">You have an unfinished game with the coach.</span><Link className="btn sm" to={`/game/${open.id}`}>Resume</Link></div>}
          {on ? (
            <form className="row" onSubmit={(e) => { e.preventDefault(); void ask() }}>
              <input className="grow" style={{ minWidth: 0 }} aria-label="What do you want to practice?" placeholder="I want to practice openings" maxLength={500} value={request} onChange={(e) => setRequest(e.target.value)} />
              <button className="btn" disabled={busy || !practice || !request.trim()}>{busy ? 'Thinking…' : 'Set it up'}</button>
            </form>
          ) : <div className="row"><span className="grow small muted">With a language model you can ask for a game in your own words.</span><Link className="btn sm" to="/settings/coach">Set up the coach</Link></div>}
          <label className="field">Practice
            <select value={draft.position ? `p:${draft.position}` : draft.opening ? `o:${draft.opening}` : ''} onChange={(e) => { const v = e.target.value; pick({ opening: v.startsWith('o:') ? v.slice(2) : null, position: v.startsWith('p:') ? v.slice(2) : null }) }}>
              <option value="">A normal game</option>
              <optgroup label="Openings">{choices.map((c) => <option key={c.name} value={`o:${c.name}`}>{c.name}</option>)}</optgroup>
              <optgroup label="Middlegames">{positions('middlegame')}</optgroup>
              <optgroup label="Endgames">{positions('endgame')}</optgroup>
            </select>
          </label>
          {forYou.length > 0 && <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Suggestions for you"><span className="small muted" style={{ flexBasis: '100%' }}>For you</span>{forYou.map((i) => <button key={i.title} className={`btn sm ${i.opening === draft.opening && i.position === draft.position ? 'on' : ''}`} aria-pressed={i.opening === draft.opening && i.position === draft.position} onClick={() => pick({ opening: i.opening, position: i.position })}>{i.title}</button>)}</div>}
          {!draft.position && <div className="field">You play<Segmented fill label="You play" value={side} onChange={chooseColor} options={[['w', 'White'], ['b', 'Black'], ['random', 'Random']]} /></div>}
          <div className="plan-fields">
          <label className="field"><span className="row"><span className="grow">Coach’s level</span><b className="num">{level}</b></span>
            <input type="range" aria-label="Coach’s level" min={400} max={draft.style ? STYLE_LIMIT : 2200} step={draft.style ? 50 : 100} value={level} onChange={(e) => { const n = Number(e.target.value); choose({ level: n === usual ? null : n }) }} />
          </label>
          <label className="field">How the coach plays
            <select value={draft.style ?? ''} onChange={(e) => choose({ style: (e.target.value || null) as PlanDraft['style'] })}>
              <option value="">No special style</option>
              {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          </div>
          {draft.level !== null && level !== usual && <button className="btn sm start" onClick={() => choose({ level: null })}>Match my level, about {Math.min(usual, draft.style ? STYLE_LIMIT : usual)}</button>}
          {draft.style && <p className="small muted">With a style, the coach plays at up to {STYLE_LIMIT}.</p>}
          {last && <p className="small muted">You can also <Link to={`/review/${last.id}`}>review your last game</Link> with the coach.</p>}
        </div>
        <div className="panel-foot">
          {error && <div className="note bad" role="alert">{error}</div>}
          <div className="small" role="status">{remark && `${remark} `}{!offers.length && practice && says}
            {offers.length > 0 && <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>{offers.map((o) => <button key={o.title} className="btn sm" onClick={() => pick({ opening: o.opening, position: o.position })}>{o.title}</button>)}</div>}
            {more.length > 0 && <div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => { const [next, ...rest] = more; const picked = { opening: next.opening, position: next.position }; setDraft({ ...draft, ...picked, color: withHabits({ ...NOTHING, ...picked, color: wanted }, habits).color }); setMore(rest); setRemark('How about this instead?') }}>Something else</button></div>}
          </div>
          <button className="btn primary lg block" disabled={busy || !practice} onClick={() => void go()}>Start game</button>
        </div>
      </section>
    </div>
  )
}
