import { Play, Square } from 'lucide-react'
import { VOICES } from '@shared/speech'
import { audioSettings, playSound, say, stopSpeaking, useSpeaking, useSpeechError } from '../audio'
import { useApp } from '../state'
import { Segmented } from './ui'

const SAMPLE = (name: string) => `Hi, I'm ${name}. Bring your knight to f3, castle early, and look for checks, captures and threats. Nxe5 wins a pawn.`

export function AudioSettings() {
  const { settings, setSetting } = useApp()
  const a = audioSettings(settings)
  const speaking = useSpeaking()
  const error = useSpeechError()
  const toggle = (on: boolean, label: string, change: (v: 'on' | 'off') => void) => <Segmented label={label} value={on ? 'on' : 'off'} onChange={change} options={[['on', 'On'], ['off', 'Off']]} />
  return (
    <>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Sounds</h2>
        <div className="setting"><div><b>Board sounds</b><p className="small muted">Moves, results, and answers.</p></div>{toggle(a.sound, 'Sounds', (v) => void setSetting('sound', v).then(() => playSound('move')))}</div>
        {a.sound && <label className="setting"><b>Sound volume</b>
          <input type="range" min={0} max={100} step={5} value={a.soundVolume} onChange={(e) => void setSetting('soundVolume', e.target.value)} onPointerUp={() => playSound('capture')} onKeyUp={() => playSound('capture')} />
        </label>}
      </section>
      <section className="card">
        <h2 style={{ marginBottom: 4 }}>Coach voice</h2>
        <p className="muted">Reads lessons, answers, and coach comments aloud. The voice runs on this computer and works offline.</p>
        <div className="setting"><b>Voice</b>{toggle(a.voiceOn, 'Voice', (v) => void setSetting('voiceOn', v))}</div>
        {a.voiceOn && <>
          <div className="voices" role="group" aria-label="Choose a voice">
            {VOICES.map((v) => {
              const text = SAMPLE(v.name)
              const playing = speaking?.text === text
              return (
                <div className="row" key={v.id}>
                  <button className={`btn grow option ${a.voice === v.id ? 'on' : ''}`} aria-pressed={a.voice === v.id} onClick={() => void setSetting('voice', v.id)}>{v.name} <span className="small faint">{v.about}</span></button>
                  <button className="btn quiet icon" aria-label={playing ? `Stop ${v.name}` : `Hear ${v.name}`} onClick={() => (playing ? stopSpeaking() : void say(text, { voice: v.id }))}>{playing ? <Square size={14} aria-hidden /> : <Play size={14} aria-hidden />}</button>
                </div>
              )
            })}
          </div>
          {error && <div className="note bad" role="status">{error.message}</div>}
          <label className="setting"><b>Voice volume</b>
            <input type="range" min={0} max={100} step={5} value={a.voiceVolume} onChange={(e) => void setSetting('voiceVolume', e.target.value)} />
          </label>
          <label className="setting"><b>Speaking speed</b>
            <select value={String(a.voiceSpeed)} onChange={(e) => void setSetting('voiceSpeed', e.target.value)}>
              {[['0.8', 'Slower'], ['0.9', 'A little slower'], ['1', 'Normal'], ['1.1', 'A little faster'], ['1.25', 'Faster']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <div className="setting"><b>Read aloud automatically</b>{toggle(a.voiceAuto, 'Read aloud automatically', (v) => void setSetting('voiceAuto', v))}</div>
        </>}
      </section>
    </>
  )
}
