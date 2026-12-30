// Compresses the installer and the .deb better than electron-builder does by itself. The files inside are the same.
// The networks are the largest part, and they consist of numbers with four bytes each. With lp=2, LZMA takes that into account.
const { execFileSync } = require('node:child_process')
const { rmSync, writeFileSync } = require('node:fs')
const { exec } = require('builder-util')
const { getPath7za } = require('app-builder-lib/out/toolsets/7zip')
const seven = require('app-builder-lib/out/targets/archive')

const NUMBERS = 'lc=0,lp=2,pb=2'
let used = false

/** electron-builder calls this before it makes the installers. It has no option for these settings, so its 7-Zip step is replaced. */
exports.afterPack = async ({ electronPlatformName: system }) => {
  // tar starts xz for the .deb, and xz reads this.
  if (system === 'linux') process.env.XZ_OPT = `-T0 --lzma2=preset=9e,${NUMBERS}`
  if (system !== 'win32') return
  if (typeof seven.archive !== 'function') throw new Error('electron-builder makes its archives in another way now. See scripts/compress.cjs.')
  seven.archive = async (format, file, folder, options) => {
    if (format !== '7z' || !options.installTimeDecodable || !options.withoutDir || options.storedPaths?.length) throw new Error('electron-builder asks for another kind of archive now. See scripts/compress.cjs.')
    // The installer can only unpack LZMA2 and BCJ. The times of the files are left out, as electron-builder does.
    const without = (options.excluded ?? []).map((name) => `-xr!${name}`)
    // 7-Zip would add to an archive that a stopped build left behind.
    rmSync(file, { force: true })
    await exec(await getPath7za(), ['a', '-bd', '-mx=9', `-m0=LZMA2:d=64m:${NUMBERS.replaceAll(',', ':')}`, '-mf=BCJ', '-ms=on', '-mtc=off', '-mtm=off', '-mta=off', file, '.', ...without], { cwd: folder })
    used = true
    return file
  }
}

/** Stops the build when a new version of electron-builder went another way, because the installer would just be larger. */
exports.afterAllArtifactBuild = ({ artifactPaths }) => {
  if (artifactPaths.some((f) => f.endsWith('.exe')) && !used) throw new Error('The installer was not compressed with scripts/compress.cjs.')
  for (const deb of artifactPaths.filter((f) => f.endsWith('.deb'))) {
    const data = `${deb}.data.tar.xz`
    writeFileSync(data, execFileSync('ar', ['p', deb, 'data.tar.xz'], { maxBuffer: 2 ** 30 }))
    const about = execFileSync('xz', ['-lvv', data], { encoding: 'utf8' })
    rmSync(data)
    if (!about.includes('lp=2')) throw new Error(`The .deb was not compressed with the settings in scripts/compress.cjs.\n${about}`)
  }
  return []
}
