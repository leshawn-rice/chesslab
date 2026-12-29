// Draws ChessLab's own piece sets.
// Writes src/renderer/src/components/pieces.json, as { rounded: { wK: "<svg markup>", ... }, ... }.
// Nothing may be drawn above y = 5, so that no piece touches the top of its square.
import { writeFileSync } from 'node:fs'

const base = ['M27 80 H73 C77 80 79 83 79 87 V89 C79 91.500 77.500 93 75 93 H25 C22.500 93 21 91.500 21 89 V87 C21 83 23 80 27 80 Z', 'M33 73 H67 C70 73 71 75 71 77 C71 79 70 81 67 81 H33 C30 81 29 79 29 77 C29 75 30 73 33 73 Z']
const ball = (x, y, r) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`
const bar = (x, y, w, h, r) => `M${x + r} ${y} h${w - 2 * r} a${r} ${r} 0 0 1 ${r} ${r} v${h - 2 * r} a${r} ${r} 0 0 1 ${-r} ${r} h${-(w - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${-r} v${-(h - 2 * r)} a${r} ${r} 0 0 1 ${r} ${-r} Z`

/** Shapes from back to front, then loose detail lines and dots. */
const ROUNDED = {
  P: { shapes: ['M43 50 C43 61 35 65 33 75 H67 C65 65 57 61 57 50 Z', ...base, ball(50, 34, 14.5), bar(37, 47, 26, 7, 3.5)] },
  R: { shapes: ['M36 38 H64 L67 75 H33 Z', ...base, 'M27 17 H37.500 V24 H45 V17 H55 V24 H62.500 V17 H73 V33 C73 38 70 41 66 41 H34 C30 41 27 38 27 33 Z'] },
  B: { shapes: ['M44 62 C44 69 36 70 33 75 H67 C64 70 56 69 56 62 Z', ...base, ball(50, 13, 5.5), 'M50 18 C61 26 68 36 67 46 C66.500 54 61 58 57 61 H43 C39 58 33.500 54 33 46 C32 36 39 26 50 18 Z', bar(37, 58, 26, 7, 3.5)], lines: ['M58 28 L49 42'] },
  Q: { shapes: ['M31 58 H69 L66 75 H34 Z', ...base, ball(17, 29, 4.8), ball(33.5, 19.5, 4.8), ball(50, 16, 4.8), ball(66.5, 19.5, 4.8), ball(83, 29, 4.8), 'M17.500 33 L29 45 L34 24 L43 42 L50 21 L57 42 L66 24 L71 45 L82.500 33 L71 63 C58 59 42 59 29 63 Z'] },
  K: { shapes: ['M32 60 H68 L66 75 H34 Z', ...base, 'M46.500 6 H53.500 V12 H59.500 V19 H53.500 V30 H46.500 V19 H40.500 V12 H46.500 Z', 'M50 37 C45 28 33 25 25 31 C17 38 20 50 30 64 C43 60 57 60 70 64 C80 50 83 38 75 31 C67 25 55 28 50 37 Z'] },
  N: { shapes: ['M33 76 C33 62 47 58 48 46 C43 50 38 50 34 54 C31 58 26 59 22 55 C18 51 19 47 22 43 C26 37 27 32 31 27 C34 23 37 21 40 19 L41 9 L51 17 C68 20 77 37 75 57 C74 65 71 70 70 76 Z', ...base], lines: ['M57 25 C66 33 69 45 66 60'], dots: [[38.5, 31, 2.6], [25.5, 49, 1.6]] }
}

const plinth = ['M24 93 V88 C24 84 27 82 30 82 H70 C73 82 76 84 76 88 V93 Z', 'M31 82 C31 77 34 74 37 74 H63 C66 74 69 77 69 82 Z']
const collar = (y) => `M33 ${y} C33 ${y - 5} 67 ${y - 5} 67 ${y} C67 ${y + 5} 33 ${y + 5} 33 ${y} Z`
/** Slimmer pieces with a flat foot, like those in printed diagrams. */
const CLASSIC = {
  P: { shapes: ['M42 54 C43 63 37 68 35 75 H65 C63 68 57 63 58 54 Z', ...plinth, ball(50, 38, 12.5), collar(53)] },
  R: { shapes: ['M38 40 L34 75 H66 L62 40 Z', ...plinth, 'M28 20 H36 V27 H45 V20 H55 V27 H64 V20 H72 V36 L66 43 H34 L28 36 Z'], lines: ['M37 50 H63'] },
  B: { shapes: ['M42 62 C42 68 37 70 35 75 H65 C63 70 58 68 58 62 Z', ...plinth, ball(50, 14.5, 4.6), 'M50 18 C61 29 66 38 65 46 C64 53 59 56 57 58 H43 C41 56 36 53 35 46 C34 38 39 29 50 18 Z', collar(60)], lines: ['M50 32 V47', 'M43 39 H57'] },
  Q: { shapes: ['M34 60 C37 67 35 71 33 75 H67 C65 71 63 67 66 60 Z', ...plinth, 'M20 32 L33 62 C43 58 57 58 67 62 L80 32 L66 46 L64 25 L55 43 L50 21 L45 43 L36 25 L34 46 Z', ball(20, 29, 4), ball(36, 21, 4), ball(50, 16.500, 4), ball(64, 21, 4), ball(80, 29, 4)] },
  K: { shapes: ['M34 60 C37 67 35 71 33 75 H67 C65 71 63 67 66 60 Z', ...plinth, 'M47 7 H53 V12.500 H58.500 V18.500 H53 V28 H47 V18.500 H41.500 V12.500 H47 Z', 'M34 37 C38 24 62 24 66 37 Z', 'M27 37 C40 33 60 33 73 37 L66 62 C57 58 43 58 34 62 Z'], lines: ['M34 45 C44 42 56 42 66 45'] },
  N: { shapes: ['M34 75 C33 62 48 58 49 47 C43 52 38 51 33 56 C29 60 24 57 22 52 C21 47 25 43 28 37 C30 31 33 25 40 22 L41 11 L50 18 C67 20 76 37 74 56 C73 64 69 69 68 75 Z', ...plinth], lines: ['M55 25 C65 32 69 45 67 61', 'M50 33 C56 38 59 47 58 57'], dots: [[38, 33, 2.4]] }
}
const foot = bar(26, 82, 48, 11, 4)
/** One plain shape each. */
const SIMPLE = {
  P: { shapes: [foot, 'M37 78 C38 70 43 64 43 57 A14.500 14.500 0 1 1 57 57 C57 64 62 70 63 78 Z'] },
  R: { shapes: [foot, 'M29 24 H40 V33 H45.500 V24 H54.500 V33 H60 V24 H71 V47 H64 V78 H36 V47 H29 Z'] },
  B: { shapes: [foot, 'M50 13 C65 28 71 44 65 58 C61 66 63 72 65 78 H35 C37 72 39 66 35 58 C29 44 35 28 50 13 Z'], lines: ['M50 29 V48'] },
  Q: { shapes: [foot, 'M20 26 L36 46 L50 14 L64 46 L80 26 L68 78 H32 Z'] },
  K: { shapes: [foot, 'M45 9 H55 V17 H63 V27 H55 V39 H75 L66 78 H34 L25 39 H45 V27 H37 V17 H45 Z'] },
  N: { shapes: [foot, 'M34 78 C34 62 48 57 50 46 L37 54 C30 58 22 53 23 45 L38 25 L41 12 L52 19 C69 24 76 44 69 78 Z'], dots: [[41, 32, 2.8]] }
}

const SETS = {
  rounded: { shapes: ROUNDED, w: { light: '#ffffff', shade: '#d9d6d0', line: '#55514d', detail: '#8b8680' }, b: { light: '#6a6562', shade: '#4a4643', line: '#211f1e', detail: '#24211f' }, stroke: 2.6 },
  classic: { shapes: CLASSIC, w: { light: '#ffffff', shade: '#ffffff', line: '#1f1f1f', detail: '#1f1f1f' }, b: { light: '#33312f', shade: '#33312f', line: '#0d0d0d', detail: '#f1eee8' }, stroke: 3 },
  wood: { shapes: CLASSIC, w: { light: '#f7e3bd', shade: '#dcb981', line: '#6b4520', detail: '#8f6231' }, b: { light: '#8a4f2c', shade: '#5f3219', line: '#2c1509', detail: '#d29a68' }, stroke: 2.4 },
  simple: { shapes: SIMPLE, w: { light: '#ffffff', shade: '#ffffff', line: '#4a4a4a', detail: '#4a4a4a' }, b: { light: '#26282c', shade: '#26282c', line: '#0c0d0f', detail: '#f4f4f4' }, stroke: 2.2 }
}

const out = {}
for (const [set, { shapes: PIECES, stroke, ...colors }] of Object.entries(SETS)) {
  out[set] = {}
  for (const [color, c] of Object.entries(colors))
    for (const [name, p] of Object.entries(PIECES)) {
      const id = set + color + name
      const shapes = p.shapes.map((d, i) => {
        const line = `<path d="${d}" fill="none" stroke="${c.line}" stroke-width="${stroke}" stroke-linejoin="round"/>`
        if (c.light === c.shade) return `<path d="${d}" fill="${c.light}"/>${line}`
        // Shade first, then the same shape nudged up and left in the light color, then the outline.
        return `<clipPath id="${id}${i}"><path d="${d}"/></clipPath><path d="${d}" fill="${c.shade}"/><g clip-path="url(#${id}${i})"><path d="${d}" transform="translate(-5 -2)" fill="${c.light}"/></g>${line}`
      })
      const plain = set === 'rounded' && name !== 'N' ? c.line : c.detail
      const lines = (p.lines ?? []).map((d) => `<path d="${d}" fill="none" stroke="${plain}" stroke-width="3" stroke-linecap="round"/>`)
      const dots = (p.dots ?? []).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${set === 'rounded' ? c.line : c.detail}"/>`)
      out[set][color + name] = [...shapes, ...lines, ...dots].join('')
    }
}
writeFileSync('src/renderer/src/components/pieces.json', JSON.stringify(out, null, 1) + '\n')
