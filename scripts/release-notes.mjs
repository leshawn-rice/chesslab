// Prints what CHANGELOG.md says about a version, for its page on GitHub:
//   node scripts/release-notes.mjs v0.8.0
// Fails if the tag does not match package.json, or if the changelog says nothing about it.
import { readFileSync } from 'node:fs'

const tag = process.argv[2] ?? '', { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const stop = (why) => { console.error(why); process.exit(1) }
if (!/^v\d+\.\d+\.\d+$/.test(tag)) stop(`"${tag}" is not a version tag such as v1.2.3.`)
if (tag !== `v${version}`) stop(`The tag is ${tag}, but package.json has version ${version}.`)
const part = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n').split(/^## /m).find((p) => p.split('\n')[0].trim() === version)
const notes = part?.split('\n').slice(1).join('\n').trim()
if (!notes) stop(`CHANGELOG.md says nothing about ${version}.`)
console.log(notes)
