// The only bridge between the sandboxed window and the main process.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type Bridge } from '@shared/api'

const allowed = new Set<string>(CHANNELS)
const bridge: Bridge = {
  invoke: ((channel: string, ...args: unknown[]) =>
    allowed.has(channel) ? ipcRenderer.invoke(channel, ...args) : Promise.reject(new Error(`Blocked channel: ${channel}`))) as Bridge['invoke'],
  onReviewProgress(cb) {
    const listener = (_e: IpcRendererEvent, id: string, done: number, total: number) => cb(id, done, total)
    ipcRenderer.on('review-progress', listener)
    return () => ipcRenderer.removeListener('review-progress', listener)
  }
}
contextBridge.exposeInMainWorld('chesslab', bridge)
