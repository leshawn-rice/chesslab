import { parentPort } from 'node:worker_threads'
import { chooseMove, type HouseLevel } from '@shared/engine'

parentPort!.on('message', ({ id, fen, level }: { id: number; fen: string; level: HouseLevel }) => parentPort!.postMessage({ id, uci: chooseMove(fen, level) }))
