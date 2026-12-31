// Sets up the coach's own language model: looks at the computer, downloads, checks, tries it out and turns it on.
import { execFile } from 'node:child_process'
import { statfs } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { availableParallelism, totalmem } from 'node:os'
import { dirname } from 'node:path'
import { COACH_MODELS, DISK_SPARE, fitOf, fitsProcessor, readDevices, recommended, type CoachModel, type CoachModelStatus, type Computer } from '../shared/coach-model.ts'
import { DownloadError, type ModelDownload } from './model-download.ts'

interface Access {
  /** llama-server, which can also list the graphics cards. */
  program: string
  folder: string
  download: ModelDownload
  /** Tries the model on a few moves. Null when no comment passed the check. */
  tryOut: (file: string) => Promise<{ text: string; seconds: number } | null>
  /** Undefined until it was chosen. */
  alone: () => boolean | undefined
  setAlone: (on: boolean | undefined) => void
  turnOn: (file: string) => void
  inUse: () => string | undefined
  /** Why nothing may be downloaded now, or null. */
  forbidden: () => string | null
  turnOff: (file: string) => Promise<void>
  /** Keeps the computer awake while true. */
  busy: (on: boolean) => void
}

export class CoachModelSetup {
  private look: Promise<Computer> | null = null
  private at: CoachModel | null = null
  private phase: 'downloading' | 'checking' | 'testing' | null = null
  private problem: string | null = null
  private test: CoachModelStatus['test'] = null
  private failed = false
  constructor(private readonly my: Access, private readonly models: CoachModel[] = COACH_MODELS) {}

  private computer(): Promise<Computer> {
    return (this.look ??= new Promise((done) => {
      const c = { memory: totalmem(), threads: availableParallelism() }
      if (!existsSync(this.my.program)) return done({ ...c, cards: [] })
      // Some drivers hang or crash here. Then the computer counts as one without a graphics card.
      execFile(this.my.program, ['--list-devices'], { cwd: dirname(this.my.program), timeout: 15000, windowsHide: true }, (e, out, err) => done(e ? { ...c, cards: [], unsure: true } : { ...c, cards: readDevices(`${out}\n${err}`) }))
    }))
  }

  async status(): Promise<CoachModelStatus> {
    const { download, folder } = this.my
    const computer = await this.computer()
    let room = folder
    while (!existsSync(room) && dirname(room) !== room) room = dirname(room)
    const disk = await statfs(room).then((s) => s.bavail * s.bsize, () => null)
    // Nothing may be waited for from here on. The setup goes on in the meantime, and half of the answer would be from before.
    const model = (this.phase || this.problem ? this.at : null) ?? this.present() ?? recommended(this.models, computer)
    const has = download.has(model)
    return {
      computer, model, disk, on: has && this.my.inUse() === model.file, problem: this.problem, test: this.test, alone: !!this.my.alone(),
      tryAlone: this.failed && has && !this.my.alone() && fitsProcessor(model, computer), speed: download.speed,
      state: this.phase ?? (has ? 'ready' : download.begun(model) ? 'paused' : 'none'),
      done: has ? model.bytes : download.running ? download.done : download.begun(model)
    }
  }

  /** The model that is here, whole or in part. */
  private present = () => this.models.find(this.my.download.has) ?? this.models.find((m) => this.my.download.begun(m) > 0)
  files = (): Record<string, string> => Object.fromEntries(this.models.filter(this.my.download.has).map((m) => [m.file, this.my.download.path(m)]))

  /** Does everything from download to turning it on. Returns at once, and status() tells how it is going. */
  async start(id: string, alone?: boolean): Promise<void> {
    const model = this.models.find((m) => m.id === id)
    if (!model) throw new Error('ChessLab does not know that model.')
    if (this.phase) return
    const other = this.present()
    if (other && other !== model) throw new Error(`Delete ${other.name} first.`)
    const no = this.my.download.has(model) ? null : this.my.forbidden()
    if (no) throw new Error(no)
    this.at = model
    this.problem = null
    this.test = null
    this.failed = false
    const before = this.my.alone(), on = this.my.inUse() === model.file
    if (alone !== undefined) this.my.setAlone(alone)
    this.phase = 'downloading'
    const { disk, done, computer } = await this.status()
    if (fitOf(model, computer) === 'weak') { this.phase = null; this.problem = 'This computer does not have enough memory for this model.'; return }
    if (!this.my.download.has(model) && disk !== null && disk < model.bytes - done + DISK_SPARE) { this.phase = null; this.problem = 'There is not enough room on the disk.'; return }
    // If the driver cannot list its cards, it would fail with the model too.
    if (computer.unsure && this.my.alone() === undefined) this.my.setAlone(true)
    // Goes back to how the coach ran before when the new way fails.
    void this.run(model, () => {
      if (!on) return ' The coach does not use it.'
      this.my.setAlone(before)
      return before ? ' The coach goes on without the graphics card.' : ' The coach goes on as before.'
    })
  }
  private async run(model: CoachModel, goBack: () => string): Promise<void> {
    this.my.busy(true)
    try {
      if (!(await this.my.download.run(model, () => { this.phase = 'checking' }))) return
      this.phase = 'testing'
      try { this.test = await this.my.tryOut(model.file) } catch (e) {
        console.error('The coach could not be tried out:', e)
        // The file can be damaged after the download.
        this.phase = 'checking'
        if (!(await this.my.download.intact(model))) {
          await this.my.turnOff(model.file)
          await this.my.download.remove(model)
          this.my.setAlone(undefined)
          throw new DownloadError('The file on your disk is damaged, so it was deleted. Download it again.')
        }
        if (/took too long to answer/.test((e as Error).message)) throw new DownloadError('One answer took more than 3 minutes, which is too slow to be useful.' + goBack())
        this.failed = true
        const why = /not enough memory/.test((e as Error).message) ? 'There was not enough free memory to start the model. Close other programs before you try again.' : `The model did not start on this computer. The file itself is fine.${this.my.alone() ? '' : ' The graphics card or its driver may not be able to run it.'}`
        throw new DownloadError(why + goBack())
      }
      if (!this.test) { this.failed = true; throw new DownloadError('The model started, but nothing it said made enough sense to show you.' + goBack()) }
      this.my.turnOn(model.file)
    } catch (e) {
      if (!(e instanceof DownloadError)) console.error('Setting up the coach failed:', e)
      this.problem = (e as Error).message
    } finally { this.phase = null; this.my.busy(false) }
  }
  pause(): void { if (this.phase === 'downloading' || this.phase === 'checking') this.my.download.pause() }

  async remove(): Promise<void> {
    if (this.phase) throw new Error('Pause the download first.')
    const { model } = await this.status()
    await this.my.turnOff(model.file)
    await this.my.download.remove(model)
    this.my.setAlone(undefined)
    this.failed = false
    this.problem = null
    this.test = null
  }
}
