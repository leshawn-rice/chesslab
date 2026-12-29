import { useEffect, useState } from 'react'
import { api } from '../api'

const WORDS = { games: ['game', 'games'], custom_bots: ['of your bots', 'of your bots'], sites: ['linked account', 'linked accounts'], rivals: ['copied player', 'copied players'], reports: ['report', 'reports'] }

/** Says how many saved things of a kind are damaged. Looks again when `after` changes. */
export function Unreadable({ kind, after }: { kind: keyof typeof WORDS; after?: unknown }) {
  const [n, setN] = useState(0)
  useEffect(() => { void api('data:unreadable').then((all) => setN(all[kind])).catch(() => {}) }, [kind, after])
  if (!n) return null
  return <div className="note bad" role="status">{n === 1 ? `One ${WORDS[kind][0]} could not be read, because its record is damaged. It is not shown here, but it was not deleted.` : `${n} ${WORDS[kind][1]} could not be read, because their records are damaged. They are not shown here, but they were not deleted.`}</div>
}
