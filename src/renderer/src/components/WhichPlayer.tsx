import { useMemo } from 'react'
import { unclaimedNames } from '@shared/imports'
import { api } from '../api'
import { useApp } from '../state'

/** Asks who the person is in imported games, until every game has an answer or they stop. Shows nothing when all is known. */
export function WhichPlayer({ onDone, inside }: { onDone?: () => void; /** It sits in a card already. */ inside?: boolean }) {
  const { games, reload } = useApp()
  const names = useMemo(() => unclaimedNames(games), [games])
  if (!names.length) return null
  const open = games.filter((g) => g.botId === 'imported' && !g.side).length
  return (
    <section className={inside ? 'note stack' : 'card stack'} aria-label="Which player are you?">
      <div><h3>Which player are you?</h3><p className="small muted">{open === 1 ? 'One imported game does' : `${open} imported games do`} not say which side was yours. Pick your name, and ChessLab will remember it.</p></div>
      <div className="row wrap">{names.map((n) => <button key={n} className="btn" onClick={() => void api('games:me', n).then(reload).then(onDone)}>{n}</button>)}</div>
    </section>
  )
}
