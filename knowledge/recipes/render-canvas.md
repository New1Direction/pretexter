# Render a PlacedLayout to Canvas 2D with renderRunsToCanvas

**Problem:** You already have a `PlacedLayout` (positioned runs with x/y/baseline, from `placeRuns` or the high-level `layoutBox`) and want to paint it onto a `<canvas>` in one pass — with the canvas font and baseline mode synced to the way the runs were measured and positioned, so glyphs land exactly where the layout said they would.

**Target(s):** Canvas 2D (browser, or any canvas-capable runtime exposing a 2D context).

**Minimal correct code:**
```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { renderRunsToCanvas } from '../../lib/render.ts'

// Wire the box once: it needs only these two pretext primitives.
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

const FONT = '500 17px Inter' // canvas font shorthand; the SAME string everywhere
const LINE_HEIGHT = 26        // px; block-axis step between lines

// Fonts must be active before measuring, or canvas measures (and later paints) a fallback face.
await document.fonts.ready

// One call: text + font + box + alignment -> a PlacedLayout (positioned runs).
const layout = layoutBox({
  text: 'The web renders text through a pipeline designed thirty years ago. 春天到了 🚀',
  font: FONT,
  width: 320,
  lineHeight: LINE_HEIGHT,
  align: { h: 'left' },
})

const canvas = document.querySelector('canvas') as HTMLCanvasElement
canvas.width = Math.ceil(layout.blockWidth)   // size the canvas to the laid-out block
canvas.height = Math.ceil(layout.blockHeight)
const ctx = canvas.getContext('2d')!

// renderRunsToCanvas sets ctx.font, ctx.fillStyle, ctx.textBaseline = 'alphabetic',
// then fillText(run.text, run.x, run.y + run.baseline) for every run.
renderRunsToCanvas(ctx, layout, { font: FONT, fill: '#111' })
```

**Why it's correct:**
- `renderRunsToCanvas(ctx, layout, { font, fill? })` does exactly three setup writes — `ctx.font = font`, `ctx.fillStyle = fill ?? '#000'`, `ctx.textBaseline = 'alphabetic'` — then loops the runs drawing `ctx.fillText(r.text, r.x, r.y + r.baseline)`. You pass `font` again here because the renderer must set `ctx.font` itself; keep it byte-for-byte identical to the string given to `layoutBox` / `prepareWithSegments`, since the cached widths (and therefore every `r.x`) were measured with that face (pitfall `font-not-synced-to-css`). Use a named font — `system-ui` resolves to a different optical variant on macOS and corrupts the measured widths (pitfall `system-ui-unsafe`).
- The baseline mode is the load-bearing detail. Each `PositionedRun` carries `baseline` = the top-to-alphabetic-baseline distance (defaults to `lineHeight * 0.8` in `placeRuns`), and `y` = the top of the run's box. `textBaseline: 'alphabetic'` (the canvas default) means `fillText` treats its y argument as the baseline, so drawing at `r.y + r.baseline` seats the glyphs on the line. This differs from the raw line-by-line pattern in [canvas-editorial.md](./canvas-editorial.md), which uses `textBaseline: 'top'` and `y = i * lineHeight`; do not mix the two — `'top'` with a `y + baseline` argument would push every line down by `baseline`.
- The `PlacedLayout` is renderer-agnostic. The same `layout` value feeds `renderRunsToCanvas`, `runsToSVG`, or `renderRunsToDOM` with no re-layout — alignment, justification slack, and (approximate) vertical stacking were all resolved once in `placeRuns`. Canvas is the immediate-mode target: one `fillText` per run straight to the framebuffer, no retained scene graph, no per-glyph DOM nodes, cheap to repaint every frame (e.g. on a `requestAnimationFrame` loop or scroll), and trivial to composite with other canvas drawing (backgrounds, highlights, cursors) in the same context.
- `canvas.width` / `canvas.height` come from `layout.blockWidth` / `layout.blockHeight`, the actual extent the runs occupy (block height = `lineCount * lineHeight`). Sizing the backing store to these avoids clipping the last line and avoids the CSS-vs-attribute scaling trap.
- `layoutBox` is dependency-injected via `makeLayoutBox({ prepareWithSegments, layoutWithLines })` — wire it once and reuse the returned `layoutBox`. Internally it runs `prepareWithSegments` (cold path, horizontal-only — it never sees `lineHeight`, pitfall `prepare-does-horizontal-only`) and `layoutWithLines` (the line-producing path you rerun on resize). Do not re-prepare on every paint or resize (pitfall `rerun-prepare-on-resize`); re-call `layoutBox` only when text, font, or width actually change.
- Runtime needs `Intl.Segmenter` and Canvas 2D `measureText` (pitfall `missing-intl-segmenter`). The `await document.fonts.ready` guard ensures the web font is loaded before `layoutBox` measures, so canvas never measures a fallback face it will not paint.

**Note (immediate-mode strengths):** Because the canvas keeps no retained objects, redrawing is just calling `renderRunsToCanvas` again after `ctx.clearRect(0, 0, canvas.width, canvas.height)`. There is no diffing, no node churn, and you can layer text over arbitrary canvas graphics in one pass — ideal for animation, large scrolling lists, charts, and game/HUD overlays. The cost is that nothing is selectable or accessible by default (no DOM); if you need text selection or screen-reader semantics, use `renderRunsToDOM` instead, or pair the canvas with an off-screen DOM mirror.

**Grounded in:** [../../lib/render.ts](../../lib/render.ts) (`renderRunsToCanvas` — sets `ctx.font`, `ctx.fillStyle`, `ctx.textBaseline = 'alphabetic'`, then `fillText(r.text, r.x, r.y + r.baseline)`); [../../lib/layout-box.ts](../../lib/layout-box.ts) (`makeLayoutBox` / `layoutBox` producing the `PlacedLayout`); [../../lib/place-runs.ts](../../lib/place-runs.ts) (`PositionedRun.baseline` defaults to `lineHeight * 0.8`, `y` is the run's box top); [../api.md](../api.md) (`prepareWithSegments`, `layoutWithLines`).

**Related pitfalls:** `font-not-synced-to-css`, `system-ui-unsafe`, `prepare-does-horizontal-only`, `rerun-prepare-on-resize`, `lineheight-not-synced`, `letterspacing-not-synced`, `missing-intl-segmenter`. **Sibling recipes:** [canvas-editorial.md](./canvas-editorial.md) (raw `layoutWithLines` + `fillText` line loop with `textBaseline: 'top'`, plus variable-width flow via `layoutNextLine`), [svg-typography.md](./svg-typography.md) (same `PlacedLayout` rendered as `<text>`/`<tspan>` via `runsToSVG`).
