// The only bridge between the sandboxed window and the main process.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type Bridge } from '@shared/api'
import type { Analysis } from '@shared/review'

const allowed = new Set<string>(CHANNELS)
const bridge: Bridge = {
  invoke: ((channel: string, ...args: unknown[]) =>
    allowed.has(channel) ? ipcRenderer.invoke(channel, ...args) : Promise.reject(new Error(`Blocked channel: ${channel}`))) as Bridge['invoke'],
  onReviewProgress(cb) {
    const listener = (_e: IpcRendererEvent, id: string, done: number, total: number) => cb(id, done, total)
    ipcRenderer.on('review-progress', listener)
    return () => ipcRenderer.removeListener('review-progress', listener)
  },
  onImportProgress(cb) {
    const listener = (_e: IpcRendererEvent, done: number, total: number | null) => cb(done, total)
    ipcRenderer.on('import-progress', listener)
    return () => ipcRenderer.removeListener('import-progress', listener)
  },
  onAnalysis(cb) {
    const listener = (_e: IpcRendererEvent, id: number, analysis: Analysis) => cb(id, analysis)
    ipcRenderer.on('analysis', listener)
    return () => ipcRenderer.removeListener('analysis', listener)
  }
}
contextBridge.exposeInMainWorld('chesslab', bridge)
