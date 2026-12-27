import { parentPort } from 'node:worker_threads'
import { chooseMove, type HouseLevel } from '@shared/engine'

parentPort!.on('message', ({ id, fen, level, seen }: { id: number; fen: string; level: HouseLevel; seen: string[] }) => parentPort!.postMessage({ id, uci: chooseMove(fen, level, Math.random, seen) }))
