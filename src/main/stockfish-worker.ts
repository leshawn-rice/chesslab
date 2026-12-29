// Runs Stockfish in its own process. One message is one line of UCI, in both directions.
import { createRequire } from 'node:module'

const script = process.argv[2]
// Stockfish's script would take them for commands.
process.argv.length = 2
// Stockfish ends with an error when it is given a position it cannot handle. The app then starts a new one.
for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, () => process.exit(1))

const engine = (createRequire(script)(script) as () => { listener: (line: string) => void; processCommand: (line: string) => void })()
engine.listener = (line) => process.parentPort.postMessage(line)
process.parentPort.on('message', ({ data }: { data: string }) => engine.processCommand(data))
