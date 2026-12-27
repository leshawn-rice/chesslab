import type { ApiMap, Bridge, Channel } from '@shared/api'

declare global { interface Window { chesslab: Bridge } }

/** Calls the main process. Errors lose Electron's technical prefix. */
export async function api<C extends Channel>(channel: C, ...args: ApiMap[C][0]): Promise<ApiMap[C][1]> {
  try {
    return await window.chesslab.invoke(channel, ...args)
  } catch (e) {
    throw new Error((e as Error).message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''))
  }
}
