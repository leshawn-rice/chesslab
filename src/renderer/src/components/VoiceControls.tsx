import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Square, Volume2 } from 'lucide-react'
import { pauseSpeaking, stopSpeaking, useSpeaking } from '../audio'

const bare = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '')

/** Finds words on the screen by their letters and numbers alone, whatever elements and signs are in between. */
function findWords(box: Element, words: string): Range | null {
  const want = bare(words)
  if (!want) return null
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, (n) => (n.parentElement!.closest('.voice, .sr') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT))
  let all = ''
  const where: [Node, number][] = []
  while (walk.nextNode()) for (const m of walk.currentNode.nodeValue!.matchAll(/[\p{L}\p{N}]/gu)) { all += m[0]; for (let k = 0; k < m[0].length; k++) where.push([walk.currentNode, m.index + k]) }
  const at = all.indexOf(want)
  if (at < 0) return null
  const range = new Range()
  range.setStart(...where[at])
  const [node, offset] = where[at + want.length - 1]
  range.setEnd(node, offset + 1)
  return range
}

/** Listen, and then Pause and Stop. The words being read are marked where they stand, or written below when they are nowhere on the screen. */
export function VoiceControls({ mine, onListen, label = 'Listen' }: { mine: boolean; onListen(): void; label?: string }) {
  const speaking = useSpeaking()
  const box = useRef<HTMLDivElement>(null)
  const [below, setBelow] = useState('')
  const state = mine ? speaking?.state : undefined
  const caption = mine ? speaking?.caption : undefined
  useEffect(() => {
    if (!caption) { setBelow(''); return }
    const range = findWords(box.current!.closest('.coach, .panel-body, .card') ?? document.querySelector('main')!, caption)
    if (range) CSS.highlights.set('spoken', new Highlight(range))
    setBelow(range ? '' : caption)
    return () => { CSS.highlights.delete('spoken') }
  }, [caption])
  return (
    <div className="voice" ref={box}>
      <button className="btn sm quiet" onClick={() => (!state ? onListen() : state === 'loading' ? stopSpeaking() : pauseSpeaking())}>
        {state === 'playing' ? <Pause size={14} aria-hidden /> : state === 'paused' ? <Play size={14} aria-hidden /> : <Volume2 size={15} aria-hidden />} {state ? { loading: 'Starting…', playing: 'Pause', paused: 'Resume' }[state] : label}
      </button>
      {state && <button className="btn sm quiet" onClick={stopSpeaking}><Square size={14} aria-hidden /> Stop</button>}
      {below && <p className="caption small muted" aria-hidden>{below}</p>}
    </div>
  )
}
