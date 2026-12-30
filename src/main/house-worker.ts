import { parentPort } from 'node:worker_threads'
import type { HouseBot } from '@shared/bots'
import { chooseMove, type HouseLevel } from '@shared/engine'
import { houseMove } from '@shared/house'

/** A character's next move, or a move by our engine for another kind of bot. */
export type HouseTask = { bot: Pick<HouseBot, 'name' | 'rating' | 'openings' | 'level'>; moves: string[]; startFen: string } | { fen: string; level: HouseLevel; seen: string[] }

parentPort!.on('message', ({ id, task }: { id: number; task: HouseTask }) =>
  parentPort!.postMessage({ id, uci: 'bot' in task ? houseMove(task.bot, task.moves, Math.random, task.startFen) : chooseMove(task.fen, task.level, Math.random, task.seen) }))
