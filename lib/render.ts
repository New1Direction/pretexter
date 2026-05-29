/**
 * Renderers: turn a PlacedLayout (from placeRuns) into pixels on each target.
 *
 * - runsToSVG()      — pure: returns an <svg> string (DOM-free, server-safe, testable).
 * - renderRunsToCanvas() — draws to a Canvas 2D context (browser).
 * - renderRunsToDOM()    — appends absolutely-positioned line elements (browser).
 *
 * WebGL/SDF rendering is large and lives as a recipe (knowledge/recipes/webgl-sdf-text.md).
 * All renderers consume the SAME PlacedLayout, so you pick the target without re-laying-out.
 */

import type { PlacedLayout, PositionedRun } from './place-runs.ts'

export type TextStyle = {
  /** Canvas font shorthand used for measurement, e.g. '500 17px Inter'. Keep it identical to what you measured with. */
  font: string
  fill?: string
}

const XML_ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => XML_ESCAPE[c]!)
}

/** Split a canvas font shorthand into the bits SVG/DOM want. Best-effort; weight + size + family. */
export function parseFont(font: string): { weight: string; style: string; size: string; family: string } {
  const style = /\bitalic\b/.test(font) ? 'italic' : 'normal'
  const weight = (font.match(/\b([1-9]00|bold|lighter|bolder)\b/) || [, 'normal'])[1] as string
  const size = (font.match(/(\d*\.?\d+)px/) || [, '16'])[1] + 'px'
  // family = everything after the size token
  const family = font.slice(font.search(/\d*\.?\d+px/)).replace(/^\S+px\s*/, '').trim() || 'sans-serif'
  return { weight, style, size, family }
}

/** Pure: render a PlacedLayout to an SVG string. */
export function runsToSVG(layout: PlacedLayout, style: TextStyle): string {
  const f = parseFont(style.font)
  const fill = style.fill ?? '#000'
  const vertical = layout.writingMode !== 'horizontal-tb'
  const wm = layout.writingMode === 'vertical-lr' ? 'vertical-lr' : layout.writingMode === 'vertical-rl' ? 'vertical-rl' : ''
  const tspans = layout.runs
    .map((r: PositionedRun) => {
      // horizontal: baseline at y + baseline; vertical: place at column x, run start y.
      const x = vertical ? r.x : r.x
      const y = vertical ? r.y : r.y + r.baseline
      return `    <tspan x="${x.toFixed(2)}" y="${y.toFixed(2)}">${esc(r.text)}</tspan>`
    })
    .join('\n')
  const wmAttr = wm ? ` writing-mode="${wm}"` : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.blockWidth.toFixed(2)} ${layout.blockHeight.toFixed(2)}" ` +
    `width="${layout.blockWidth.toFixed(2)}" height="${layout.blockHeight.toFixed(2)}" font-family="${esc(f.family)}" ` +
    `font-size="${f.size}" font-weight="${f.weight}" font-style="${f.style}" fill="${esc(fill)}">\n` +
    `  <text${wmAttr}>\n${tspans}\n  </text>\n</svg>`
  )
}

type CanvasLike = {
  font: string
  fillStyle: string
  textBaseline: string
  fillText: (t: string, x: number, y: number) => void
}

/** Browser: draw a PlacedLayout to a Canvas 2D context. Sets ctx.font to style.font. */
export function renderRunsToCanvas(ctx: CanvasLike, layout: PlacedLayout, style: TextStyle): void {
  ctx.font = style.font
  ctx.fillStyle = style.fill ?? '#000'
  ctx.textBaseline = 'alphabetic'
  for (const r of layout.runs) {
    // baseline-aligned draw: pass the baseline y so glyphs sit on the line.
    ctx.fillText(r.text, r.x, r.y + r.baseline)
  }
}

type ElementLike = {
  style: Record<string, string>
  textContent: string
  appendChild: (c: ElementLike) => void
}
type DocLike = { createElement: (tag: string) => ElementLike }

/** Browser: append one absolutely-positioned, no-wrap element per run. */
export function renderRunsToDOM(doc: DocLike, parent: ElementLike, layout: PlacedLayout, style: TextStyle): void {
  const f = parseFont(style.font)
  for (const r of layout.runs) {
    const el = doc.createElement('div')
    Object.assign(el.style, {
      position: 'absolute',
      left: r.x + 'px',
      top: r.y + 'px',
      whiteSpace: 'nowrap', // pretext already chose the breaks — never let the browser re-wrap
      font: style.font,
      fontFamily: f.family,
      color: style.fill ?? '#000',
      lineHeight: '1',
    })
    el.textContent = r.text
    parent.appendChild(el)
  }
}
