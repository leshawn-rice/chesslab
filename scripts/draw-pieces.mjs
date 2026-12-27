// Draws ChessLab's own piece set: rounded, lightly shaded, thin outlines.
// Writes src/renderer/src/components/pieces.json, as { wK: "<svg markup>", ... }.
import { writeFileSync } from 'node:fs'

const COLORS = {
  w: { light: '#ffffff', shade: '#d9d6d0', line: '#55514d', detail: '#8b8680' },
  b: { light: '#6a6562', shade: '#4a4643', line: '#211f1e', detail: '#24211f' }
}
const base = ['M27 80 H73 C77 80 79 83 79 87 V89 C79 91.500 77.500 93 75 93 H25 C22.500 93 21 91.500 21 89 V87 C21 83 23 80 27 80 Z', 'M33 73 H67 C70 73 71 75 71 77 C71 79 70 81 67 81 H33 C30 81 29 79 29 77 C29 75 30 73 33 73 Z']
const ball = (x, y, r) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`
const bar = (x, y, w, h, r) => `M${x + r} ${y} h${w - 2 * r} a${r} ${r} 0 0 1 ${r} ${r} v${h - 2 * r} a${r} ${r} 0 0 1 ${-r} ${r} h${-(w - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${-r} v${-(h - 2 * r)} a${r} ${r} 0 0 1 ${r} ${-r} Z`

/** Shapes from back to front, then loose detail lines and dots. */
const PIECES = {
  P: { shapes: ['M43 50 C43 61 35 65 33 75 H67 C65 65 57 61 57 50 Z', ...base, ball(50, 34, 14.5), bar(37, 47, 26, 7, 3.5)] },
  R: { shapes: ['M36 38 H64 L67 75 H33 Z', ...base, 'M27 17 H37.500 V24 H45 V17 H55 V24 H62.500 V17 H73 V33 C73 38 70 41 66 41 H34 C30 41 27 38 27 33 Z'] },
  B: { shapes: ['M44 62 C44 69 36 70 33 75 H67 C64 70 56 69 56 62 Z', ...base, ball(50, 13, 5.5), 'M50 18 C61 26 68 36 67 46 C66.500 54 61 58 57 61 H43 C39 58 33.500 54 33 46 C32 36 39 26 50 18 Z', bar(37, 58, 26, 7, 3.5)], lines: ['M58 28 L49 42'] },
  Q: { shapes: ['M31 58 H69 L66 75 H34 Z', ...base, ball(17, 29, 4.8), ball(33.5, 19.5, 4.8), ball(50, 16, 4.8), ball(66.5, 19.5, 4.8), ball(83, 29, 4.8), 'M17.500 33 L29 45 L34 24 L43 42 L50 21 L57 42 L66 24 L71 45 L82.500 33 L71 63 C58 59 42 59 29 63 Z'] },
  K: { shapes: ['M32 60 H68 L66 75 H34 Z', ...base, 'M46.500 6 H53.500 V12 H59.500 V19 H53.500 V30 H46.500 V19 H40.500 V12 H46.500 Z', 'M50 37 C45 28 33 25 25 31 C17 38 20 50 30 64 C43 60 57 60 70 64 C80 50 83 38 75 31 C67 25 55 28 50 37 Z'] },
  N: { shapes: ['M33 76 C33 62 47 58 48 46 C43 50 38 50 34 54 C31 58 26 59 22 55 C18 51 19 47 22 43 C26 37 27 32 31 27 C34 23 37 21 40 19 L41 9 L51 17 C68 20 77 37 75 57 C74 65 71 70 70 76 Z', ...base], lines: ['M57 25 C66 33 69 45 66 60'], dots: [[38.5, 31, 2.6], [25.5, 49, 1.6]] }
}

const out = {}
for (const [color, c] of Object.entries(COLORS))
  for (const [name, p] of Object.entries(PIECES)) {
    const id = color + name
    const shapes = p.shapes.map((d, i) =>
      // Shade first, then the same shape nudged up and left in the light color, then the outline.
      `<clipPath id="${id}${i}"><path d="${d}"/></clipPath><path d="${d}" fill="${c.shade}"/><g clip-path="url(#${id}${i})"><path d="${d}" transform="translate(-5 -2)" fill="${c.light}"/></g><path d="${d}" fill="none" stroke="${c.line}" stroke-width="2.6" stroke-linejoin="round"/>`)
    const lines = (p.lines ?? []).map((d) => `<path d="${d}" fill="none" stroke="${name === 'N' ? c.detail : c.line}" stroke-width="3" stroke-linecap="round"/>`)
    const dots = (p.dots ?? []).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.line}"/>`)
    out[id] = [...shapes, ...lines, ...dots].join('')
  }
writeFileSync('src/renderer/src/components/pieces.json', JSON.stringify(out, null, 1) + '\n')
