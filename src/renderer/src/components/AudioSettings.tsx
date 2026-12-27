import { Play, Square } from 'lucide-react'
import { VOICES } from '@shared/speech'
import { audioSettings, playSound, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { useApp } from '../state'

const SAMPLE = (name: string) => `Hi, I'm ${name}. Bring your knight to f3, castle early, and look for checks, captures and threats. Nxe5 wins a pawn.`

export function AudioSettings() {
  const { settings, setSetting } = useApp()
  const a = audioSettings(settings)
  const speaking = useSpeaking()
  const error = useSpeechError()
  const toggle = (on: boolean, label: string, change: (v: 'on' | 'off') => void) => (
    <div className="seg" role="group" aria-label={label}>
      {(['on', 'off'] as const).map((v) => <button key={v} className={`btn ${on === (v === 'on') ? 'on' : ''}`} aria-pressed={on === (v === 'on')} onClick={() => change(v)}>{v === 'on' ? 'On' : 'Off'}</button>)}
    </div>
  )
  return (
    <>
      <div className="card stack">
        <h3>Sounds</h3>
        <div className="row"><span className="grow">Moves, results, and answers</span>{toggle(a.sound, 'Sounds', (v) => void setSetting('sound', v).then(() => playSound('move')))}</div>
        {a.sound && <label className="field">Sound volume
          <input type="range" min={0} max={100} step={5} value={a.soundVolume} onChange={(e) => void setSetting('soundVolume', e.target.value)} onPointerUp={() => playSound('capture')} onKeyUp={() => playSound('capture')} />
        </label>}
      </div>
      <div className="card stack">
        <h3>Coach voice</h3>
        <p className="muted">Reads lessons, answers, and coach comments aloud. The voice runs on this computer and works offline.</p>
        <div className="row"><span className="grow">Voice</span>{toggle(a.voiceOn, 'Voice', (v) => void setSetting('voiceOn', v))}</div>
        {a.voiceOn && <>
          <div className="stack" role="group" aria-label="Choose a voice">
            {VOICES.map((v) => {
              const text = SAMPLE(v.name)
              const playing = speaking?.text === text
              return (
                <div className="row" key={v.id}>
                  <button className={`btn grow ${a.voice === v.id ? 'on' : ''}`} aria-pressed={a.voice === v.id} onClick={() => void setSetting('voice', v.id)}>{v.name} <span className="small faint">{v.about}</span></button>
                  <button className="btn quiet" aria-label={playing ? `Stop ${v.name}` : `Hear ${v.name}`} onClick={() => (playing ? stopSpeaking() : void say(text, { voice: v.id }))}>{playing ? <Square size={14} aria-hidden /> : <Play size={14} aria-hidden />}</button>
                </div>
              )
            })}
          </div>
          {error && <div className="note bad" role="status">{error.message}</div>}
          <label className="field">Voice volume
            <input type="range" min={0} max={100} step={5} value={a.voiceVolume} onChange={(e) => void setSetting('voiceVolume', e.target.value)} />
          </label>
          <label className="field">Speaking speed
            <select value={String(a.voiceSpeed)} onChange={(e) => void setSetting('voiceSpeed', e.target.value)}>
              {[['0.8', 'Slower'], ['0.9', 'A little slower'], ['1', 'Normal'], ['1.1', 'A little faster'], ['1.25', 'Faster']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <div className="row"><span className="grow">Read aloud automatically</span>{toggle(a.voiceAuto, 'Read aloud automatically', (v) => void setSetting('voiceAuto', v))}</div>
        </>}
      </div>
    </>
  )
}
