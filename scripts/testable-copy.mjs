// Makes a copy of a finished ChessLab that the app tests can drive:
//   node scripts/testable-copy.mjs "C:\...\ChessLab.exe" <new folder>     (on Linux: /opt/ChessLab/chesslab)
// The real one refuses --inspect, which Playwright needs. The copy differs in that one switch and is never published.
import { cpSync, existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { flipFuses, FuseV1Options, FuseVersion, getCurrentFuseWire } from '@electron/fuses'

const [exe, to] = process.argv.slice(2)
if (!exe || !to || !existsSync(exe) || existsSync(to)) throw new Error('Give the path of the ChessLab program, and a folder that does not exist yet.')
const ON = 49
const wire = await getCurrentFuseWire(exe)
const want = { RunAsNode: false, EnableNodeOptionsEnvironmentVariable: false, EnableNodeCliInspectArguments: false, EnableEmbeddedAsarIntegrityValidation: true, OnlyLoadAppFromAsar: true, GrantFileProtocolExtraPrivileges: false }
for (const [name, on] of Object.entries(want)) if ((wire[FuseV1Options[name]] === ON) !== on) throw new Error(`${name} should be ${on ? 'on' : 'off'} in ${basename(exe)}.`)
cpSync(dirname(exe), to, { recursive: true })
const copy = resolve(join(to, basename(exe)))
await flipFuses(copy, { version: FuseVersion.V1, [FuseV1Options.EnableNodeCliInspectArguments]: true })
console.log(copy)
