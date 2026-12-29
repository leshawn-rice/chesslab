// Collects the license texts of everything that ships with ChessLab into build/THIRD-PARTY-LICENSES.txt, for the installer.
import { createHash } from 'node:crypto'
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
// What electron-builder puts into an AppImage: the program that opens it, and a few libraries of Ubuntu 18.04.
const APPIMAGE = {
  'AppImage type2-runtime 20251108': ['https://raw.githubusercontent.com/AppImage/type2-runtime/20251108/LICENSE', 'aa154fc9070614bbe7921f89db11efd1dba7a1f3a41685958110e2230f9c0ca1'],
  'libfuse 3.15.0 (its library, under the LGPL-2.1)': ['https://raw.githubusercontent.com/libfuse/libfuse/fuse-3.15.0/LICENSE', 'b8832d9caaa075bbbd2aef24efa09f8b7ab66a832812d88c602da0c7b4397fad'],
  'squashfuse 0.5.2': ['https://raw.githubusercontent.com/vasi/squashfuse/0.5.2/LICENSE', '9e909cc8a8ba27b1a649c964cf9eda37de911f3138c2b64e6d2f01703904ac13'],
  'musl 1.2.5': ['https://raw.githubusercontent.com/kraj/musl/v1.2.5/COPYRIGHT', 'f9bc4423732350eb0b3f7ed7e91d530298476f8fec0c6c427a1c04ade22655af'],
  'zstd 1.5.6': ['https://raw.githubusercontent.com/facebook/zstd/v1.5.6/LICENSE', '7055266497633c9025b777c78eb7235af13922117480ed5c674677adc381c9d8'],
  'zlib 1.3.1': ['https://raw.githubusercontent.com/madler/zlib/v1.3.1/LICENSE', '845efc77857d485d91fb3e0b884aaa929368c717ae8186b66fe1ed2495753243'],
  'mimalloc 2.1.7': ['https://raw.githubusercontent.com/microsoft/mimalloc/v2.1.7/LICENSE', '19c99805e7a44a34b297a75d1edea9985e300066dfc024d5c99d4236d4573b5d'],
  'libXtst 1.2.3': ['https://gitlab.freedesktop.org/xorg/lib/libxtst/-/raw/libXtst-1.2.3/COPYING', '940190489c7a0e5ae3d83fc4fcbd79e0cd1b765bf1a4efd408293c1ee0332ceb'],
  'libXss 1.2.2': ['https://gitlab.freedesktop.org/xorg/lib/libxscrnsaver/-/raw/libXScrnSaver-1.2.2/COPYING', '5cf3e16f5dd753a4c0853e8227134ab65f5562d9ef89b1a2d7681f5c8ac9feb5']
}
if (process.platform === 'linux') {
  for (const [name, [url, sum]] of Object.entries(APPIMAGE)) {
    let text = null
    for (let i = 0; !text; i++) {
      try {
        const answer = await fetch(url, { signal: AbortSignal.timeout(20000) })
        if (!answer.ok) throw new Error(`${url} answered ${answer.status}.`)
        text = Buffer.from(await answer.arrayBuffer())
      } catch (e) {
        if (i === 4) throw e
        await new Promise((r) => setTimeout(r, 3000 * 2 ** i))
      }
    }
    if (createHash('sha256').update(text).digest('hex') !== sum) throw new Error(`The license text at ${url} is not the expected one.`)
    parts.push(`${name}, only in the AppImage\n\n${text.toString('utf8').trim()}`)
  }
  // For libnotify, GConf, libappindicator, libindicator and libfuse. Debian and Ubuntu keep these texts on every computer.
  for (const f of ['LGPL-2', 'LGPL-2.1', 'LGPL-3', 'GPL-3']) parts.push(`${f}, for libraries that are only in the AppImage\n\n${readFileSync(`/usr/share/common-licenses/${f}`, 'utf8').trim()}`)
}
writeFileSync('build/THIRD-PARTY-LICENSES.txt', parts.join(`\n\n${'='.repeat(80)}\n\n`) + '\n')
console.log(`Wrote the license texts of ${names.size} packages.`)
