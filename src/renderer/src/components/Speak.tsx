import { useEffect } from 'react'
import { audioSettings, isSpeaking, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { useApp } from '../state'
import { VoiceControls } from './VoiceControls'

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
      <VoiceControls mine={mine} onListen={() => void say(text)} label={label} />
      {error?.text === text && <div className="note bad" role="status">{error.message}</div>}
    </>
  )
}
