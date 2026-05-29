---
name: pretext-manual-layout
description: Use when rendering wrapped text yourself with @chenglou/pretext — drawing paragraph lines to Canvas with fillText, emitting SVG <text> per line, server-side/WebGL line layout, flowing text around a floated image at variable per-line widths, shrink-wrapping a chat bubble or tag to its tightest width, or balancing a heading. Covers prepareWithSegments plus the line/range/cursor APIs (layoutWithLines, walkLineRanges, measureLineStats, measureNaturalWidth, layoutNextLine, layoutNextLineRange, materializeLineRange, LayoutCursor).
---

This skill is use case 2: you own the rendering. `prepareWithSegments()` gives you the segment-bearing handle that the line/range/cursor APIs read, so you can get each line's text, width, and cursors and draw them however you like (Canvas, SVG, WebGL, server string emit). For plain height/line-count without rendering, use **pretext-measure** instead. For styled inline runs (chips, mentions, code spans), use **pretext-rich-inline**.

Verify everything against `../../knowledge/api.md` (the API spine). The two-phase discipline holds: `prepareWithSegments()` once per `(text, font, options)`; the line APIs many times. `lineHeight` is never a prepare input — it enters at layout time only.

## Decision aid — which API

- **Fixed width, render every line** → `layoutWithLines(prepared, maxWidth, lineHeight)` → iterate `result.lines[i].text`. Keep off the resize hot path; it materializes every line.
- **Variable width per line** (float-aware flow, drop cap, moving obstacle) → seed a `LayoutCursor`, loop `layoutNextLineRange(prepared, cursor, widthForThisRow)`, materialize the lines you draw, advance `cursor = range.end`, stop on `null`. Use `layoutNextLine()` instead when you need the text for every line anyway.
- **Just the count / widest width at one width** → `measureLineStats(prepared, maxWidth)` → `{ lineCount, maxLineWidth }`. No string allocation.
- **Speculative width search** (shrink-wrap, balanced text) → probe with `measureLineStats` / `walkLineRanges` (non-materializing), then call `layoutWithLines()` **once** at the chosen width.
- **Intrinsic width** (size a container to its content; upper bound for a search) → `measureNaturalWidth(prepared)` (widest forced line at infinite width).
- `walkLineRanges(prepared, maxWidth, onLine)` calls `onLine` once per line with `{ width, start, end }` and returns the line count — no strings built.
- `materializeLineRange(prepared, range)` turns one range (from a walk/iterator) into a full `LayoutLine` with `text`. Call it per drawn line, never inside a probe loop.

`LayoutCursor` is `{ segmentIndex, graphemeIndex }` into the prepared segment stream — not a raw string offset. Paragraph start is `{ segmentIndex: 0, graphemeIndex: 0 }`; thread one line's exclusive `end` into the next line's `start`.

## Pitfalls (see ../../knowledge/pitfalls.md)

- **prepare-vs-preparewithsegments-misuse** — the line/range/cursor APIs require `prepareWithSegments()`; the opaque `prepare()` handle carries no segments and won't type-check here. Use `prepare()` only for plain `layout()`.
- **materialize-in-hot-loop** — probing/stats loops must use the non-materializing APIs (`measureLineStats`, `walkLineRanges`, `layoutNextLineRange`). Materialize only the lines you actually draw, once.
- **lineheight-not-synced** — `lineHeight` is a layout-time multiplier; resolve a unitless CSS `line-height` (e.g. `1.5`) to px first and mirror your draw step (canvas `y += lineHeight`, SVG baseline advance) to it.
- **font-not-synced-to-css** / **system-ui-unsafe** — the canvas/SVG draw `font` must equal the string passed to `prepareWithSegments()`; use a named font (Inter, Helvetica), never `system-ui`.
- **prepare-does-horizontal-only** — preparation is width measurement only; vertical rhythm is all yours via `lineHeight`.

## Canvas — fillText per line (fixed width)

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const FONT = '18px "Iowan Old Style", Palatino, serif'
const LINE_HEIGHT = 30 // px; must match the y-step below and your vertical metric

await document.fonts.ready // load fonts before measuring, or canvas measures a fallback

const prepared = prepareWithSegments('The web renders text through a pipeline. 春天到了 🚀', FONT)
const { lines, height } = layoutWithLines(prepared, 320, LINE_HEIGHT)

const ctx = (document.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!
ctx.font = FONT          // identical to the prepareWithSegments() string
ctx.textBaseline = 'top' // so y = i * LINE_HEIGHT is each line box's top
for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i].text, 0, i * LINE_HEIGHT)
// `height` (= lineCount * LINE_HEIGHT) sizes the canvas. On resize: re-run layoutWithLines only.
```

For SVG, swap `fillText` for one `<text>` per line at baseline `y = i * LINE_HEIGHT + Math.round(FONT_SIZE * 0.8)`, with the SVG's `font-family`/`font-size` equal to the prepared font (`<text>` does not wrap, so you place each line). See `../../knowledge/recipes/svg-typography.md`.

## Variable-width flow (around a float) + materialize only what you draw

```ts
import {
  prepareWithSegments,
  layoutNextLineRange,
  materializeLineRange,
  type LayoutCursor,
} from '@chenglou/pretext'

const prepared = prepareWithSegments(article, '16px Inter') // cold path, once
const LINE_HEIGHT = 24
const image = { width: 120, bottom: 96 } // floats top-left, same y space

let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
let y = 0
while (true) {
  const maxWidth = y < image.bottom ? 320 - image.width : 320 // narrower beside the float
  const x = y < image.bottom ? image.width : 0
  const range = layoutNextLineRange(prepared, cursor, maxWidth) // no string built yet
  if (range === null) break
  const line = materializeLineRange(prepared, range) // materialize the drawn line only
  ctx.fillText(line.text, x, y)
  cursor = range.end
  y += LINE_HEIGHT
}
```

## Shrink-wrap / balanced text (probe, then materialize once)

`measureLineStats(prepared, maxWidth).maxLineWidth` is the widest line at the current wrap. To find the *tightest* box that keeps the same line count, binary-search width with `measureLineStats` (or `walkLineRanges` returning the count), then read the widest line via `walkLineRanges`, and finally `layoutWithLines()` once at the chosen width. Full code: `../../knowledge/recipes/shrinkwrap-bubble.md` and `../../knowledge/recipes/balanced-text.md`.

## Recipes

- `../../knowledge/recipes/canvas-editorial.md` — Canvas `fillText` per line; escalation to per-line variable width.
- `../../knowledge/recipes/svg-typography.md` — one `<text>` per line, baseline placement, browser or server emit.
- `../../knowledge/recipes/float-aware-flow.md` — per-line `maxWidth` flow around a floated image with cursors.
- `../../knowledge/recipes/shrinkwrap-bubble.md` — tightest bubble/tag width via stats + width search.
- `../../knowledge/recipes/balanced-text.md` — even-length heading/quote lines (`text-wrap: balance` at measure time).

For server-side rendering specifics see `../../knowledge/recipes/server-side-height.md`; for locale/segmentation concerns, **pretext-i18n**; for kerning/orphan/measure-vs-paint judgment, **pretext-typography**. The hub is **pretext**.
