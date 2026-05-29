# Render a wrapped paragraph to Canvas 2D, line by line

**Problem:** You want to draw a multi-line paragraph onto a `<canvas>` with `fillText`, breaking it at a fixed width and stacking each line at the right vertical offset — without a hidden DOM element to measure against.
**Target(s):** Canvas 2D.

**Minimal correct code:**
```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const FONT = '18px "Iowan Old Style", Palatino, serif'
const LINE_HEIGHT = 30 // px; must match how you space the baselines below
const MAX_WIDTH = 320  // px

// Fonts must be loaded before measuring, or canvas falls back to a different face.
await document.fonts.ready

// Cold path: run ONCE per (text, font, options). Horizontal-only work.
const prepared = prepareWithSegments(
  'The web renders text through a pipeline designed thirty years ago. 春天到了 🚀',
  FONT,
)

// Hot path: line height is supplied here, never to prepareWithSegments().
const { lines, lineCount, height } = layoutWithLines(prepared, MAX_WIDTH, LINE_HEIGHT)

const canvas = document.querySelector('canvas') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
ctx.font = FONT           // identical to the string passed to prepareWithSegments()
ctx.textBaseline = 'top'  // so y = i * LINE_HEIGHT is the top of each line box

for (let i = 0; i < lines.length; i++) {
  ctx.fillText(lines[i].text, 0, i * LINE_HEIGHT)
}
// `height` (= lineCount * LINE_HEIGHT) is the total block height for sizing the canvas.
```

**Why it's correct:**
- `prepareWithSegments(text, font, options?)` is the use-case-2 sibling of `prepare()`: same one-time segmentation + canvas measurement, but it returns the richer `PreparedTextWithSegments` handle that the line-materializing APIs require. `layoutWithLines()` only accepts that richer handle, so the plain `prepare()` handle would not type-check here (see pitfall `prepare-vs-preparewithsegments-misuse`).
- `prepareWithSegments()` does horizontal-only work — it never sees a line height (pitfall `prepare-does-horizontal-only`). The `LINE_HEIGHT` lives at `layoutWithLines(prepared, maxWidth, lineHeight)` time, and `height` is computed as `lineCount * lineHeight`, so you control vertical rhythm entirely from the layout call.
- `layoutWithLines()` returns `{ lineCount, height, lines }`, where each `lines[i]` is a `LayoutLine` carrying the already-wrapped `text` and its measured `width`. Drawing line `i` at `y = i * LINE_HEIGHT` reproduces the README's canvas pattern exactly; with `textBaseline: 'top'` that offset is the top of each line's box.
- `ctx.font` is set to the exact same string given to `prepareWithSegments()`. The widths cached during prepare were measured with that font via canvas `measureText`, so the breaks only stay accurate if the painting context uses the identical face and size (pitfall `font-not-synced-to-css`). Use a named font — `system-ui` resolves to a different optical variant on macOS and breaks accuracy (pitfall `system-ui-unsafe`).
- This is the discipline that makes it cheap: `prepareWithSegments()` runs once (cold path); `layoutWithLines()` is the line-producing path you rerun when `MAX_WIDTH` changes (e.g. canvas resize). Do not re-prepare on resize (pitfall `rerun-prepare-on-resize`).
- Runtime needs `Intl.Segmenter` and Canvas 2D `measureText` to exist (pitfall `missing-intl-segmenter`). The `await document.fonts.ready` guard ensures the web font is active before any measurement, so canvas does not measure a fallback face it will not paint.

**Escalation — when each line needs a different width:** `layoutWithLines()` assumes one fixed `maxWidth` for every line. If lines must vary (text flowing around a drop cap, a floated image, or a moving obstacle), step the paragraph one line at a time instead. Seed a `LayoutCursor`, call `layoutNextLine(prepared, cursor, widthForThisRow)` per row, draw `line.text`, then advance `cursor = line.end`; stop when it returns `null`:
```ts
import { layoutNextLine, type LayoutCursor } from '@chenglou/pretext'

let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
let y = 0
while (true) {
  const width = y < imageBottom ? MAX_WIDTH - imageWidth : MAX_WIDTH
  const line = layoutNextLine(prepared, cursor, width)
  if (line === null) break
  ctx.fillText(line.text, 0, y)
  cursor = line.end
  y += LINE_HEIGHT
}
```
If you only need geometry (line count, widths, cursors) for a measurement or shrink-wrap pass and not the strings yet — for example to binary-search a width — use `walkLineRanges(prepared, maxWidth, onLine)` first, then call `layoutWithLines()` once at the chosen width. Avoid materializing strings every frame inside a hot loop (pitfall `materialize-in-hot-loop`).

If you also pass `{ letterSpacing: n }` to `prepareWithSegments()`, mirror it with `ctx.letterSpacing` on the canvas (pitfall `letterspacing-not-synced`), and keep `LINE_HEIGHT` consistent with whatever vertical metric you use elsewhere (pitfall `lineheight-not-synced`).

**Grounded in:** reference/demos/editorial-engine.ts (uses `prepareWithSegments` + `layoutWithLines` for the headline and pull quotes, and `layoutNextLine` with a carried `LayoutCursor` for the variable-width column flow) and README use-case 2 (the `for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i].text, 0, i * 26)` canvas pattern).

**Related pitfalls:** `prepare-vs-preparewithsegments-misuse`, `prepare-does-horizontal-only`, `font-not-synced-to-css`, `system-ui-unsafe`, `rerun-prepare-on-resize`, `lineheight-not-synced`, `letterspacing-not-synced`, `missing-intl-segmenter`, `materialize-in-hot-loop`.
