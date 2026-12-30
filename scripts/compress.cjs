// Compresses the installer and the .deb better than electron-builder does by itself. The files inside are the same.
// The networks are the largest part, and they consist of numbers with four bytes each. With lp=2, LZMA takes that into account.
const { execFileSync } = require('node:child_process')
const { rmSync } = require('node:fs')
const { resolve } = require('node:path')
const { exec } = require('builder-util')
const { getPath7za } = require('app-builder-lib/out/toolsets/7zip')
const seven = require('app-builder-lib/out/targets/archive')

const NUMBERS = 'lc=0,lp=2,pb=2'
let used = false

/** electron-builder calls this before it makes the installers. It has no option for these settings, so its 7-Zip step is replaced. */
exports.afterPack = async ({ electronPlatformName: system }) => {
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

/** electron-builder calls this at the end. */
exports.afterAllArtifactBuild = ({ artifactPaths }) => {
  // A new version of electron-builder could go another way, and then the installer would just be larger.
  if (artifactPaths.some((f) => f.endsWith('.exe')) && !used) throw new Error('The installer was not compressed with scripts/compress.cjs.')
  // A .deb is an ar archive of three files. The one with the app is compressed again, because the tool that makes it only knows the levels of xz.
  for (const deb of artifactPaths.filter((f) => f.endsWith('.deb'))) execFileSync('bash', ['-euo', 'pipefail', '-c', `
    dir=$(mktemp -d)
    cd "$dir"
    cp "$1" new.deb
    ar p new.deb data.tar.xz | xz -dc | tee >(sha256sum > before) | xz -T0 --lzma2=preset=9e,${NUMBERS} > data.tar.xz
    ar r new.deb data.tar.xz
    test "$(ar t new.deb)" = "$(ar t "$1")"
    ar p new.deb data.tar.xz | xz -dc | sha256sum | cmp - before
    mv new.deb "$1"
    cd /
    rm -r "$dir"`, 'compress', resolve(deb)], { stdio: 'inherit' })
  return []
}
