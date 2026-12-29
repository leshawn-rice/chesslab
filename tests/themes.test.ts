// The colors of every theme have enough contrast. The limits are those of WCAG 2: 4.5 for text and 3 for edges, and 7 in the high-contrast theme.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/renderer/src/styles/tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const tokens = (theme: string): Record<string, string> => {
  const at = css.indexOf(`[data-theme='${theme}']`)
  return Object.fromEntries([...css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
type Rgb = [number, number, number]
/** A color over a background. */
function color(value: string, under: Rgb = [0, 0, 0]): Rgb {
  if (value.startsWith('#')) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb
  const [r, g, b, a] = value.match(/[\d.]+/g)!.map(Number)
  return [r, g, b].map((c, i) => c * a + under[i] * (1 - a)) as Rgb
}
const light = (c: Rgb) => { const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

describe.each([['dark', 4.5, 3], ['light', 4.5, 3], ['contrast', 7, 7]] as const)('the %s theme', (name, text, edge) => {
  const t = tokens(name)
  it('has readable text on every surface', () => {
    for (const on of ['bg', 'bg-elev', 'surface', 'surface-2']) for (const c of ['text', 'text-2', 'text-3']) expect(contrast(color(t[c]), color(t[on])), `${c} on ${on}`).toBeGreaterThanOrEqual(text)
    expect(contrast(color(t['accent-ink']), color(t.accent)), 'accent').toBeGreaterThanOrEqual(text)
  })
  it('has readable colors on their own tints', () => {
    for (const hue of ['teal', 'blue', 'pink', 'green', 'red', 'orange', 'accent']) {
      const under = color(t[`${hue}-soft`], color(t.surface))
      expect(contrast(color(t[hue === 'accent' ? 'accent-text' : hue]), under), hue).toBeGreaterThanOrEqual(text)
      expect(contrast(color(t.text), under), `text on ${hue}`).toBeGreaterThanOrEqual(text)
    }
  })
  it('has visible edges and icons', () => {
    for (const on of ['bg', 'surface', 'surface-2']) expect(contrast(color(t['border-strong']), color(t[on])), `edge on ${on}`).toBeGreaterThanOrEqual(edge)
    for (const [k, v] of Object.entries(t)) if (k.startsWith('sec-')) expect(contrast(color(v), color(t['bg-elev'])), k).toBeGreaterThanOrEqual(edge)
  })
  it('sets every color that the dark theme sets', () => { expect(Object.keys(t).sort()).toEqual(Object.keys(tokens('dark')).sort()) })
})
