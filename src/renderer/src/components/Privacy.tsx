import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { isLocal } from '@shared/bots'
import type { ShareStatus } from '@shared/share'
import { api } from '../api'
import { useApp } from '../state'
import { Segmented } from './ui'

/** What a model on another computer gets to see. The prompts are made in coach.ts, answers.ts, talk.ts, plan.ts and bots.ts of src/shared. */
const SENT = {
  coach: ['For a comment: facts about that one move, such as what it attacks and which move was better.', 'For a question: your question, and the facts ChessLab found to answer it. Simple questions are answered here, and then nothing is sent.', 'When ChessLab cannot tell which move a question is about, it asks the model first. It sends your question, up to three earlier questions with their answers, up to 12 of the last moves, whose turn it is, and the legal moves with what they take, attack or pin.', 'When you ask for a practice game: what you typed, and the names of the openings and positions in ChessLab.', 'Notes, titles and exercises in your notebooks are never sent, unless you type them into a question or request yourself. A chapter’s moves can be, when you play a game from it.'],
  bot: ['On each of its turns: the moves of that game, the position and the legal moves.']
}
const NEVER = 'ChessLab does not add your name, usernames, ratings or other games.'

/** Shown where someone picks a model that runs somewhere else. */
export function WhatIsSent({ url, use }: { url: string; use: keyof typeof SENT }) {
  let host = ''
  try { host = new URL(url).host } catch { return null }
  if (!host || isLocal(url)) return null
  return (
    <div className="note info" data-testid="what-is-sent">
      <b>What is sent to {host}</b>
      <ul style={{ margin: '4px 0', paddingLeft: 20 }}>{SENT[use].map((s) => <li key={s}>{s}</li>)}</ul>
      Your API key, if you saved one, goes with each request, and the service sees your internet address. {NEVER} What the service keeps is up to its own rules, and it may charge you for each answer.
    </div>
  )
}

export function PrivacySettings() {
  const { settings, setSetting } = useApp()
  const off = settings.offline === 'on'
  const [share, setShare] = useState<ShareStatus | null>(null)
  useEffect(() => { api('share:status').then(setShare, () => undefined) }, [])
  return (
    <section className="card">
      <h2 style={{ marginBottom: 4 }}>Privacy</h2>
      <div className="setting">
        <div><b>Internet</b><p className="small muted">{off ? `ChessLab uses nothing outside this computer: no online models, videos, downloads or game imports.${share?.on ? ' Games you share wait until it is back on.' : ''} A chess engine you added is a program of its own, and this does not stop it.` : `Used only for ${share?.on ? 'the games you share, ' : ''}online models, videos, importing your games from a chess site, downloading endgame tables or the coach’s model, and checking for updates. Turn it off to keep everything on this computer.`}</p></div>
        <Segmented label="Internet" value={off ? 'off' : 'on'} onChange={(v) => void setSetting('offline', v === 'off' ? 'on' : 'off')} options={[['on', 'Allowed'], ['off', 'Off']]} />
      </div>
      <details className="more">
        <summary>What ChessLab sends, and when</summary>
        <div className="stack small" style={{ gap: 10, paddingTop: 10 }}>
          <p>ChessLab has no accounts and collects no usage statistics.</p>
          {share?.server && <p><b>Sharing games with the developers</b> is {share.on ? 'on' : 'off, and stays off unless you turn it on'}. <Link to="/settings/share">{share.on ? 'What is sent, and how to turn it off' : 'What it would send'}</Link></p>}
          <div><b>An online model as your coach</b><ul>{SENT.coach.map((s) => <li key={s}>{s}</li>)}</ul></div>
          <div><b>An online model as a bot</b><ul>{SENT.bot.map((s) => <li key={s}>{s}</li>)}</ul></div>
          <p>Your API key goes with each request to its own service and nowhere else. {NEVER}</p>
          <p><b>Importing your games:</b> the username you typed goes to Chess.com or Lichess. The same goes for another player’s username when you copy them.</p>
          <p><b>Videos:</b> the player comes from YouTube when you open a video lesson, and YouTube can see that you watch.</p>
          <p><b>The coach’s own model:</b> the file is fetched from huggingface.co when you choose Set up the coach. Once it is here, the coach works on this computer and sends nothing.</p>
          <p><b>Updates:</b> ChessLab asks GitHub for the list of versions when you press Check for updates, and never by itself. GitHub sees your internet address, like any website.</p>
          <p><b>Endgame tables:</b> the files are fetched from Lichess when you choose Download.</p>
        </div>
      </details>
      <details className="more">
        <summary>How your games and keys are kept</summary>
        <div className="stack small" style={{ gap: 10, paddingTop: 10 }}>
          <p><b>Games, progress and settings</b> are in a file in your user folder. It is not encrypted. Other people with their own standard account cannot open it, but an administrator can, and so can any program you run. If your computer could be lost or stolen, turn on disk encryption in your system's settings. In Windows it is called device encryption or BitLocker.</p>
          <p><b>API keys</b> are encrypted by your system for your account. Programs you run could still ask it to decrypt them.</p>
          <p><b>Backups</b> never have your API keys. You can protect a backup with a password. The copies ChessLab makes before a restore or reset have no password.</p>
          <p><b>On another computer,</b> make a new key at the service instead of copying the old one. Then you can cancel either key without losing the other.</p>
        </div>
      </details>
    </section>
  )
}
