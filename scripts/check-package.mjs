// Stops the installer from being built without the large files that are not kept in git.
// With --built, checks what went into the finished app instead, and lists it with checksums in release/contents.txt.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { FILES } from './fetch-voice.mjs'

/** scripts/export-maia3.py always makes this file with the versions in scripts/maia3-requirements.txt. */
const MAIA = '5d71d5d880022ef06d011017de458aea61b44ba369aea5eec2fe4253db936c2a'
const sha256 = (data) => createHash('sha256').update(data).digest('hex')

const LINUX = process.platform === 'linux', LLAMA = LINUX ? 'llama-server' : 'llama-server.exe'

if (process.argv.includes('--built')) {
  const unpacked = LINUX ? 'release/linux-unpacked' : 'release/win-unpacked'
  const root = `${unpacked}/resources/app.asar.unpacked/node_modules/onnxruntime-node/bin`
  const files = readdirSync(root, { recursive: true }).map((f) => String(f).split(/[\\/]/).at(-1))
  // The first two run networks on graphics cards. ChessLab uses the processor, and the terms of DirectML do not fit the AGPL.
  const extra = files.filter((f) => /^(directml|dxcompiler)/i.test(f) || (LINUX ? /\.dll$/i : /\.so/i).test(f)), gone = [LINUX ? 'libonnxruntime.so.1' : 'onnxruntime.dll', 'onnxruntime_binding.node'].filter((f) => !files.includes(f))
  if (extra.length || gone.length) {
    console.error(`The app is not right. ${extra.length ? `It should not contain ${extra.join(' and ')}. ` : ''}${gone.length ? `It is missing ${gone.join(' and ')}.` : ''}`)
    process.exit(1)
  }
  // Electron refuses to start when a file in the archive does not match its checksum. That happens when a file changes while it is packed.
  const asar = createRequire(import.meta.url)('@electron/asar'), resources = `${unpacked}/resources`, archive = `${resources}/app.asar`, wrong = [], stray = [], personal = [], contents = []
  // Installers can be downloaded by anyone, so nothing in them may tell whose computer built them.
  // The account name on GitHub's computers is no secret, and other projects that are built there contain it.
  const own = process.env.GITHUB_ACTIONS ? [] : [userInfo().username.toLowerCase()]
  const mail = (() => { try { return execFileSync('git', ['config', 'user.email'], { encoding: 'utf8' }).trim().toLowerCase() } catch { return '' } })()
  const here = process.cwd().replaceAll('\\', '/').toLowerCase()
  const look = (at, data, ours) => {
    contents.push(`${sha256(data)}  ${at.replaceAll('\\', '/')}`)
    if (/\.onnx$/.test(at)) return
    // Without the zeros, text with two bytes for each letter reads the same.
    const t = data.toString('latin1').replaceAll('\0', '').toLowerCase().replace(/\\+/g, '/')
    if (own.some((name) => t.includes(`/users/${name}`) || t.includes(`/home/${name}/`)) || t.includes(here) || (mail && t.includes(mail)) || (ours && /\b[a-z]:\/users\/\w/.test(t))) personal.push(at)
  }
  const walk = (folder, path) => {
    for (const [name, entry] of Object.entries(folder.files)) {
      const at = path ? join(path, name) : name
      if (entry.files) { walk(entry, at); continue }
      if (!/^(out[\\/]|node_modules[\\/]|package\.json$)/.test(at) || /^out[\\/]((?!(main|preload|renderer)[\\/])|.*\.(log|map|sqlite.*|env|gguf|pgn|txt)$)/.test(at)) stray.push(at)
      const data = entry.link ? null : entry.unpacked ? readFileSync(join(`${archive}.unpacked`, at)) : entry.size ? asar.extractFile(archive, at) : null
      if (data && entry.integrity && sha256(data) !== entry.integrity.hash) wrong.push(at)
      if (data) look(`app.asar/${at}`, data, !/^node_modules/.test(at))
    }
  }
  walk(asar.getRawHeader(archive).header, '')
  // Next to the archive: only files that are in git, the models and voices, llama.cpp and the licenses.
  const inGit = execFileSync('git', ['ls-files', 'content'], { encoding: 'utf8' }).trim().split('\n')
  const expected = new Set([...inGit, 'models/maia3-5m.onnx', 'models/MAIA2-LICENSE.txt', ...Object.keys(FILES).map((f) => `models/voice/${f.split('/')[1]}`), 'LICENSE.txt', 'THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-LICENSES.txt', `llama/${LLAMA}`])
  for (const f of readdirSync(resources, { recursive: true }).map((f) => String(f).replaceAll('\\', '/'))) {
    if (/^app\.asar/.test(f) || !statSync(join(resources, f)).isFile()) continue
    if (!expected.delete(f) && !(LINUX ? /^(llama\/([^/]+\.so[.\d]*|LICENSE[^/]*)|apparmor-profile)$/ : /^llama\/([^/]+\.dll|LICENSE[^/]*)$/).test(f)) stray.push(f)
    look(f, readFileSync(join(resources, f)), !/^llama/.test(f))
  }
  if (expected.size) { console.error(`The app is not right. It is missing ${[...expected].join(' and ')}.`); process.exit(1) }
  if (personal.length) { console.error(`The app is not right. A name, mail address or folder of this computer is in ${personal.join(' and ')}.`); process.exit(1) }
  if (wrong.length || stray.length) {
    console.error(`The app is not right, so do not use this installer. ${wrong.length ? `${wrong.length} files were changed while they were packed, starting with ${wrong[0]}. ` : ''}${stray.length ? `It should not contain ${stray.join(' and ')}.` : ''}`)
    process.exit(1)
  }
  writeFileSync('release/contents.txt', `${contents.sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)).join('\n')}\n`)
  process.exit(0)
}

const needed = [
  ...Object.keys(FILES).map((name) => [`models/voice/${name.split('/')[1]}`, 'node scripts/fetch-voice.mjs']),
  [`vendor/llama/${LLAMA}`, 'node scripts/fetch-local-ai.mjs'],
  ['models/maia3-5m.onnx', 'scripts/export-maia3.py (see the README)']
]
const missing = needed.filter(([file]) => !existsSync(file) || !statSync(file).size)
if (missing.length) {
  console.error(`The installer was not built, because these files are missing:\n${missing.map(([file, how]) => `  ${file}   get it with: ${how}`).join('\n')}`)
  process.exit(1)
}
const changed = [['models/maia3-5m.onnx', MAIA], ...Object.entries(FILES).map(([name, sum]) => [`models/voice/${name.split('/')[1]}`, sum])].filter(([file, sum]) => sha256(readFileSync(file)) !== sum)
if (changed.length) {
  console.error(`The installer was not built, because these files are not the ones ChessLab was tested with: ${changed.map(([file]) => file).join(', ')}`)
  process.exit(1)
}
