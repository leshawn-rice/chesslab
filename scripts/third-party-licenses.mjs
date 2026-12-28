// Collects the license texts of everything that ships with ChessLab into build/THIRD-PARTY-LICENSES.txt, for the installer.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
/** Built into the window, although package.json lists them as tools for development. */
const BUNDLED = ['react', 'react-dom', 'react-router-dom', 'lucide-react']
const names = new Set()
const add = (name) => {
  if (names.has(name) || !packages[`node_modules/${name}`]) return
  names.add(name)
  Object.keys(packages[`node_modules/${name}`].dependencies ?? {}).forEach(add)
}
Object.keys(packages[''].dependencies).forEach(add)
BUNDLED.forEach(add)

const parts = ['License texts of the work of others in ChessLab. THIRD-PARTY-NOTICES.md says what each part is and where its source is.']
const without = []
for (const name of [...names].sort()) {
  const dir = `node_modules/${name}`, { version, license } = packages[dir]
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f))
  if (!files.length) without.push(`${name} ${version}: ${license}`)
  for (const f of files) parts.push(`${name} ${version} (${license})\n\n${readFileSync(`${dir}/${f}`, 'utf8').trim()}`)
}
parts.push(`These packages come without a license file. Copyright (c) Microsoft Corporation and contributors.\n\n${without.join('\n')}`)
if (without.some((w) => !w.startsWith('onnxruntime-'))) throw new Error(`Say who holds the copyright for these packages: ${without.join(', ')}`)
// The texts for files that are part of the source, such as the font, and for the voice model.
if (!existsSync('LICENSES')) throw new Error('The LICENSES folder is missing.')
for (const f of readdirSync('LICENSES')) if (!f.startsWith('AGPL')) parts.push(`${f.replace('.txt', '')}\n\n${readFileSync(`LICENSES/${f}`, 'utf8').trim()}`)
writeFileSync('build/THIRD-PARTY-LICENSES.txt', parts.join(`\n\n${'='.repeat(80)}\n\n`) + '\n')
console.log(`Wrote the license texts of ${names.size} packages.`)
