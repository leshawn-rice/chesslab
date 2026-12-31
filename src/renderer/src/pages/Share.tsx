import { useEffect, useState } from 'react'
import { PUBLISHED, SHARE_WAIT, SHARE_WORD, type ShareStatus } from '@shared/share'
import { api } from '../api'
import { PageHeader } from '../components/ui'

const day = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** The text as it is sent, only broken over lines. */
const Exact = ({ text }: { text: string }) => <pre className="small" data-testid="share-text" tabIndex={0} aria-label="Exactly what is sent" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0, userSelect: 'text' }}>{text}</pre>

/** Turning on sharing. Nothing in ChessLab suggests it: the list of what ChessLab sends, under Privacy in Settings, is the only place that leads here. */
export function SharePage() {
  const [s, setS] = useState<ShareStatus | null>(null)
  const [word, setWord] = useState('')
  const [error, setError] = useState('')
  const run = (work: Promise<ShareStatus>) => { setError(''); work.then((x) => { setS(x); setWord('') }).catch((e) => setError((e as Error).message)) }
  useEffect(() => { run(api('share:status')) }, [])
  const head = <PageHeader title="Share games with the developers" back={{ to: '/settings/privacy', label: 'Privacy' }} />
  if (!s) return <div className="page narrow">{head}{error && <div className="note bad" role="alert">{error}</div>}</div>
  if (!s.server) return <div className="page narrow">{head}<section className="card"><p>This version of ChessLab cannot share games.</p></section></div>
  const { host, months } = s.server
  return (
    <div className="page narrow" data-testid="share">
      {head}
      {s.asksAgain && <div className="note info">What is shared, where it goes or how long it is kept has changed, so ChessLab stopped sharing your games. Read this page again before you turn it back on.</div>}
      <section className="card stack">
        <div className="row"><h2 className="grow">{s.on ? 'Sharing is on' : 'Sharing is off'}</h2>{s.on && <button className="btn" onClick={() => run(api('share:stop'))}>Turn off</button>}</div>
        {s.on
          ? <p className="small muted" role="status">{s.sent === 0 ? 'No games have been sent since you turned it on.' : `${s.sent} ${s.sent === 1 ? 'game has' : 'games have'} been sent since you turned it on.`} Turning it off also forgets the games that are waiting below.</p>
          : <p className="small muted">ChessLab works the same either way. Unless you turn this on, no game leaves your computer this way.</p>}
        {s.problem && <div className="note bad">{s.problem}</div>}
      </section>
      <section className="card stack">
        <h2>What is sent</h2>
        <p>Finished games against the built-in bots that you play after turning this on, from ten moves each. Not sent: games where you took a hint or a move back, practice positions, imported games, games with a custom clock, because a rare one could point to you, and games with the coach, with a copy of a player or with a bot you added.</p>
        <div><b>For each game</b>
          <ul>
            <li>the bot and its level, your color, all moves, the result and how the game ended</li>
            <li>the clock you picked, but not how long you thought</li>
            <li>your ChessLab rating to the nearest 100, if you have one</li>
            <li>if you linked Lichess or Chess.com, one rating from there to the nearest 100, and which site and time control it is for</li>
            <li>the version of ChessLab, and that it comes from the app</li>
          </ul>
        </div>
        <p><b>Never sent:</b> your name or usernames, when you played, anything about your computer, reviews, or what you wrote to the coach. There is also no number that stands for you, so no game says that it comes from the same person as another. With few people sharing, similar ratings could still hint at it.</p>
        <p><b>It can still be recognized</b> if you post the same game somewhere else, because the moves are the same.</p>
      </section>
      <section className="card stack">
        <h2>Where it goes, and for how long</h2>
        <p>To <b>{host}</b>, a server run by the developers of ChessLab. It stores the games on Microsoft Azure in the United States. Like any server, it sees your internet address when games arrive. It uses the address only to limit how much one sender can send, and keeps a scrambled copy in memory for up to a day. The address is not saved with the games or written to a log. Microsoft, as the host, may keep its own technical records. Once a month the server mixes the new games into one file. After that, nothing shows on which day a game arrived or which games came together.</p>
        <p>Every game is deleted within {months} months of arriving. If few games arrive, they can wait up to three months to be put into a file, and may be deleted without being used. After a file is deleted, only totals for each bot are left, such as how many games it won. {PUBLISHED} Because nothing says which games are yours, a game that was sent cannot be found and deleted earlier.</p>
        <p className="small muted">The privacy policy at freechesslab.com/privacy covers this too, and says how to reach the developers.</p>
      </section>
      <section className="card stack">
        <h2>Why</h2>
        <p>The bots' ratings come mostly from games between bots. Games with people show whether a bot is really as strong as ChessLab says, and where it plays in a way no person would. The developers use them to correct the ratings and improve the bots.</p>
      </section>
      {!s.on && (
        <section className="card stack">
          <h2>An example</h2>
          <p className="small muted">{s.example.own ? 'This is what would be sent about your latest game that qualifies. That game itself is not sent, because you played it before turning this on.' : 'A made-up game, because you have not finished one that qualifies yet.'}</p>
          <Exact text={s.example.text} />
        </section>
      )}
      {s.on ? (
        <section className="card stack">
          <h2>Waiting to be sent</h2>
          <p className="small muted">Each game waits at least {SHARE_WAIT} hours. Until then you can look at exactly what is sent, and take the game out.</p>
          {!s.waiting.length && <p>No games are waiting.</p>}
          {s.waiting.map((w) => (
            <div key={w.id} className="stack" data-testid="share-waiting" style={{ gap: 8 }}>
              <div className="setting">
                <div><b>Game with {w.bot}</b><p className="small muted">Played {day(w.at)}. Sent after {day(w.sends)}.</p></div>
                <button className="btn sm" aria-label={`Do not send the game with ${w.bot} from ${day(w.at)}`} onClick={() => run(api('share:skip', w.id))}>Do not send</button>
              </div>
              <details className="more"><summary>Show what is sent</summary><div style={{ paddingTop: 10 }}><Exact text={w.text} /></div></details>
            </div>
          ))}
        </section>
      ) : (
        <section className="card">
          <form className="stack" onSubmit={(e) => { e.preventDefault(); run(api('share:start', word)) }}>
            <h2>Turn it on</h2>
            <label className="field">To share your games as described here, type {SHARE_WORD}<input value={word} maxLength={20} autoComplete="off" spellCheck={false} onChange={(e) => setWord(e.target.value)} /></label>
            <div><button className="btn" disabled={word.trim().toUpperCase() !== SHARE_WORD}>Share my games</button></div>
          </form>
        </section>
      )}
      {error && <div className="note bad" role="alert">{error}</div>}
    </div>
  )
}
