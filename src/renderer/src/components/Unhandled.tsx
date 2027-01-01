import { useEffect, useState } from 'react'
import { Failed } from '../api'

/** Says so when something could not be saved, deleted or loaded and the screen itself does not show it. */
export function Unhandled() {
  const [text, setText] = useState('')
  useEffect(() => {
    const show = (e: PromiseRejectionEvent) => { if (e.reason instanceof Failed) setText(e.reason.message) }
    window.addEventListener('unhandledrejection', show)
    return () => window.removeEventListener('unhandledrejection', show)
  }, [])
  if (!text) return null
  return <div className="note bad unhandled" role="alert"><span><b>That did not work</b>{text}</span><button className="btn sm quiet" onClick={() => setText('')}>Close</button></div>
}
