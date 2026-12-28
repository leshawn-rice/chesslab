import { useEffect } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { audioSettings, isSpeaking, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { useApp } from '../state'

/**
 * A button that reads text aloud. When "Read aloud automatically" is on, it also reads new text as it appears.
 * Takes any lesson or coach text, with its Markdown and chess notation. Pass auto={false} to wait for a click, or always to read it whatever that setting says.
 */
export function Speak({ text, label = 'Listen', auto = true, always = false }: { text: string; label?: string; auto?: boolean; always?: boolean }) {
  const { settings } = useApp()
  const { voiceOn, voiceAuto } = audioSettings(settings)
  const speaking = useSpeaking()
  const error = useSpeechError()
  const mine = speaking?.text === text
  useEffect(() => {
    if (!voiceOn || !text) return
    if (auto && (voiceAuto || always)) void say(text)
    return () => { if (isSpeaking(text)) stopSpeaking() }
  }, [text, voiceOn, voiceAuto, auto, always])
  if (!voiceOn || !text) return null
  return (
    <>
      <button className="btn sm quiet" style={{ alignSelf: 'start' }} aria-pressed={mine} onClick={() => (mine ? stopSpeaking() : void say(text))}>
        {mine ? <Square size={14} aria-hidden /> : <Volume2 size={15} aria-hidden />} {mine ? (speaking.state === 'loading' ? 'Starting…' : 'Stop') : label}
      </button>
      {error?.text === text && <div className="note bad" role="status">{error.message}</div>}
    </>
  )
}
