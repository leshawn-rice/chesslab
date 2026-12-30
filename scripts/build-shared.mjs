// Makes @chesslab/shared, the package that ChessLab's website installs: the characters and how they play, the board's keyboard play and colors,
// the pieces, sounds, opening names, design tokens and font. src/package has one file for each part.
//   npm run shared            writes release/chesslab-shared-<version>.tgz and tries it with scripts/try-shared.mjs
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { build } from 'vite'

const root = resolve(import.meta.dirname, '..'), out = join(root, 'dist/shared')
const { version, dependencies, devDependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const range = (name) => dependencies[name] ?? devDependencies[name]

/** What other people made and the package contains. Building stops when another such file gets in. */
const OTHERS = {
  'src/shared/opening-names.json': 'Opening names, built from https://github.com/lichess-org/chess-openings. CC0 1.0.',
  'src/shared/opening-book.json': 'How often each opening move is played, counted in the games of https://database.lichess.org. CC0 1.0.',
  'src/shared/pieces-recorded.json': 'Recorded piece sounds, trimmed: "chess_move_on_alabaster" by mh2o, https://freesound.org/s/351518, and "Chess Pieces Drop" by IENBA, https://freesound.org/s/755250. CC0 1.0.'
}
/** Data that ChessLab's own license covers. */
const OURS = ['src/renderer/src/components/pieces.json']

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const names = readdirSync(join(root, 'src/package')).map((f) => basename(f, '.ts'))
const { output } = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  resolve: { alias: { '@shared': join(root, 'src/shared') } },
  build: {
    outDir: out,
    minify: false,
    lib: { entry: Object.fromEntries(names.map((n) => [n, join(root, 'src/package', `${n}.ts`)])), formats: ['es'] },
    rollupOptions: { external: ['chess.js', 'react', 'react/jsx-runtime'], output: { entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' } }
  }
}).then((r) => (Array.isArray(r) ? r[0] : r))

// Every file in it has to be ours alone or be listed above. REUSE.toml names the files with other holders one by one.
const reuse = readFileSync(join(root, 'REUSE.toml'), 'utf8')
const files = new Set(output.flatMap((o) => (o.type === 'chunk' ? Object.keys(o.modules) : [])).filter((m) => !m.startsWith('\0')).map((m) => m.replaceAll('\\', '/').replace(`${root.replaceAll('\\', '/')}/`, '')))
const unknown = [...files].filter((f) => !(f in OTHERS) && !OURS.includes(f) && (!/^src\/.*\.tsx?$/.test(f) || reuse.includes(`"${f}"`)))
const gone = Object.keys(OTHERS).filter((f) => !files.has(f))
if (unknown.length || gone.length) throw new Error(`Check the licenses in scripts/build-shared.mjs. ${unknown.length ? `Not listed there: ${unknown.join(', ')}. ` : ''}${gone.length ? `No longer used: ${gone.join(', ')}.` : ''}`)

const config = join(root, 'dist/shared-tsconfig.json')
writeFileSync(config, JSON.stringify({
  extends: '../tsconfig.json',
  compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, rootDir: '../src', outDir: 'shared/types', paths: { '@shared/*': ['../src/shared/*'] } },
  include: [],
  files: names.map((n) => `../src/package/${n}.ts`)
}))
execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', config], { stdio: 'inherit' })
// The declarations must not use the short names of folders here, which nobody else knows.
for (const f of readdirSync(join(out, 'types'), { recursive: true }).map(String).filter((f) => f.endsWith('.d.ts'))) {
  const path = join(out, 'types', f), up = '../'.repeat(f.replaceAll('\\', '/').split('/').length - 1) || './'
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll(/(['"])@shared\//g, `$1${up}shared/`))
}

const styles = join(root, 'src/renderer/src/styles')
cpSync(join(styles, 'tokens.css'), join(out, 'tokens.css'))
cpSync(join(styles, 'fonts'), join(out, 'fonts'), { recursive: true })
cpSync(join(root, 'build/icon.png'), join(out, 'icon.png'))
cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'))
cpSync(join(root, 'LICENSES/CC0-1.0.txt'), join(out, 'LICENSES/CC0-1.0.txt'))
writeFileSync(join(out, 'THIRD-PARTY-NOTICES.md'), `# What others made

ChessLab's own code and artwork in this package are under the GNU Affero General Public License, version 3 or later. See LICENSE. These parts keep their own licenses:

${Object.values(OTHERS).map((o) => `- ${o}`).join('\n')}
- The font Figtree, from https://github.com/erikdkennedy/figtree. SIL Open Font License 1.1, in fonts/OFL-Figtree.txt.

The text of CC0 1.0 is in LICENSES/CC0-1.0.txt.
`)
writeFileSync(join(out, 'README.md'), `# @chesslab/shared

Parts of the chess app ChessLab that its website uses too. It is made by \`scripts/build-shared.mjs\` in https://github.com/leshawn-rice/chesslab and comes with each release there. This one is from version ${version}.

It is made for that website, so anything in it may change with a new version. \`tokens.css\` names the font Figtree but does not load it. For that, write an \`@font-face\` rule with the file in \`fonts\`.
`)
writeFileSync(join(out, 'package.json'), JSON.stringify({
  name: '@chesslab/shared',
  version,
  // Keeps it from being published to npm by accident.
  private: true,
  description: 'Parts of ChessLab that its website uses too',
  author: 'Leshawn Rice',
  repository: 'github:leshawn-rice/chesslab',
  license: 'AGPL-3.0-or-later',
  type: 'module',
  sideEffects: ['*.css'],
  exports: {
    ...Object.fromEntries(names.map((n) => [`./${n}`, { types: `./types/package/${n}.d.ts`, default: `./${n}.js` }])),
    './tokens.css': './tokens.css', './fonts/*': './fonts/*', './icon.png': './icon.png', './package.json': './package.json'
  },
  peerDependencies: { 'chess.js': range('chess.js'), react: range('react') }
}, null, 2) + '\n')

mkdirSync(join(root, 'release'), { recursive: true })
// npm is a script on Windows, which only a shell can start. Nothing in this line comes from outside.
execFileSync(`npm pack --silent --pack-destination "${join(root, 'release')}"`, { cwd: out, shell: true, stdio: 'inherit' })
console.log(`Made release/chesslab-shared-${version}.tgz with ${names.join(', ')}.`)
