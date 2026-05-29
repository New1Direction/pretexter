# One call from text to positioned, aligned runs (`layoutBox`)

**Problem:** You have text, a font, a box (`width` × `height`), a `lineHeight`, and an alignment, and you want positioned runs you can hand straight to a renderer — without manually calling `prepareWithSegments`, then `layoutWithLines`, then writing your own x/y placement and alignment math. The two pretext primitives give you wrapped `{ text, width }` lines but no coordinates and no alignment; you want the whole box laid out in one call.
**Target(s):** Any renderer — SVG (`runsToSVG`), Canvas 2D (`renderRunsToCanvas`), DOM (`renderRunsToDOM`), or WebGL — since `layoutBox` returns a renderer-agnostic `PlacedLayout`.

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { runsToSVG } from '../../lib/render.ts'

// Wire the high-level API ONCE: inject the two pretext primitives it depends on.
// layoutBox itself does not import @chenglou/pretext (keeps it bundler/runtime-agnostic).
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

// One source of truth for the type — the same string feeds measurement AND rendering.
const FONT = '500 17px Inter' // canvas shorthand; a NAMED font, never system-ui

const layout = layoutBox({
  text: 'AGI 春天到了. The journey begins 🚀',
  font: FONT,
  width: 320, // box inline size (px) — the wrap budget for horizontal text
  height: 200, // box block size (px) — needed for vertical alignment
  lineHeight: 26, // px — supplied at layout time, kept in sync with CSS line-height
  align: { h: 'center', v: 'middle' }, // HAlign × VAlign
})

// layout is a PlacedLayout: { blockWidth, blockHeight, lineCount, writingMode, runs }
// Each run carries { text, x, y, width, lineIndex, baseline, isLastLine, gaps, slackPerGap, vertical }.

// Hand it to any renderer — they all consume the SAME PlacedLayout.
const svg = runsToSVG(layout, { font: FONT, fill: '#111' })
```

Switch the target without re-laying-out by passing the same `layout` to a different renderer:

```ts
import { renderRunsToCanvas, renderRunsToDOM } from '../../lib/render.ts'

// Canvas 2D — sets ctx.font, ctx.textBaseline = 'alphabetic', draws at (x, y + baseline).
const ctx = (document.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!
renderRunsToCanvas(ctx, layout, { font: FONT, fill: '#111' })

// DOM — one absolutely-positioned, white-space:nowrap element per run at (x, y).
const parent = document.getElementById('stage')!
renderRunsToDOM(document, parent, layout, { font: FONT, fill: '#111' })
```

`align.h` accepts `left | center | right | justify | start | end`; `align.v` accepts `top | middle | bottom`. Both default to `left` / `top` when omitted. For `justify`, each non-last run carries `gaps` and `slackPerGap` so a renderer can distribute slack across inter-word gaps (`layoutBox`/`placeRuns` do not pre-split words for you).

**Why it's correct:**

- `makeLayoutBox({ prepareWithSegments, layoutWithLines })` injects the two pretext primitives instead of importing `@chenglou/pretext` inside the lib, so the lib stays free of a `node_modules` path and bundles cleanly for the browser. Wire it once at module scope and reuse the returned `layoutBox` — do not call `makeLayoutBox` per render.
- Internally `layoutBox` runs `prepareWithSegments(text, font, prepare?)` once, then `layoutWithLines(prepared, wrapBudget, lineHeight)` to get pretext's wrapped `{ text, width }` lines, then feeds them to the pure `placeRuns` positioner for coordinates and alignment. `prepareWithSegments` (not `prepare`) is required because the line-materializing path needs the segment-bearing handle (pitfall `prepare-vs-preparewithsegments-misuse`).
- `lineHeight` is a layout-time input, never a `prepare` input — pretext preparation is horizontal-only (pitfall `prepare-does-horizontal-only`). `layoutBox` passes it straight through to both `layoutWithLines` and `placeRuns`, where it is the block-axis step between lines. Keep it equal to the consuming CSS `line-height` in px (pitfall `lineheight-not-synced`).
- **Horizontal alignment** (`align.h`) shifts each line within the box's inline size. `placeRuns` computes `inlineOffset(lineWidth)`: `right`/`end` → `width − lineWidth`, `center` → `(width − lineWidth) / 2`, and `left`/`start`/`justify` → `0`. `justify` keeps `x` at the line start and instead reports `gaps` (inter-word break count) and `slackPerGap = (width − lineWidth) / gaps` for the renderer to apply — and never on the last line (`isLastLine` is set so you never full-justify it).
- **Vertical alignment** (`align.v`) shifts the whole block within the box's block size. It needs `height`: `placeRuns` adds a `vOffset` of `0` for `top`, `(height − blockAxis) / 2` for `middle`, and `height − blockAxis` for `bottom`, where `blockAxis = lineCount * lineHeight`. Omit `height` and `vOffset` is `0` (top-anchored) regardless of `align.v`, so supply `height` whenever you align vertically.
- Each run's `baseline` is the alphabetic-baseline offset from the run's top (defaults to `lineHeight * 0.8`; override via `ascent`). Renderers consume it consistently: canvas draws at `y + baseline` with `textBaseline = 'alphabetic'`, SVG places the `<tspan>` baseline at `y + baseline`. So the same `PlacedLayout` lands identically across targets — that is why you can swap renderers without re-laying-out.
- The renderer's `font` MUST be the same string you passed to `layoutBox`. pretext measured the wraps against that font; if the renderer paints a different family/weight/size the advances drift and the chosen breaks no longer match (pitfalls `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`). Derive both from one `FONT` constant, and use a named font — `system-ui` resolves differently on canvas vs DOM on macOS (pitfall `system-ui-unsafe`).
- Empty text flows through as `lineCount: 0` (pretext returns `{ lineCount: 0, height: 0, lines: [] }`), so `blockHeight` is `0` and there are no runs. If you want an empty box to still reserve one line, clamp at the call site with `Math.max(1, layout.lineCount) * lineHeight` (pitfall `empty-string-height-clamp`).
- For vertical writing modes, pass `writingMode: 'vertical-rl'` or `'vertical-lr'`: `layoutBox` swaps the axes (the wrap budget becomes `height`, the cross extent becomes `width`) and `placeRuns` stacks each line as a column. This is approximate — column length uses pretext's horizontal advance as a proxy, since exact vertical (`vert`/`vrt2`) advances need a shaper. Re-running on resize is just another `layoutBox(...)` call on the same wired function; pretext caches the prepared handle internally, so you are not paying for a fresh analysis each time, but avoid rebuilding the input text needlessly (pitfall `rerun-prepare-on-resize`).
- Runtime requirement: `prepareWithSegments` needs `Intl.Segmenter` + Canvas 2D `measureText` wherever `layoutBox` runs (pitfall `missing-intl-segmenter`). `placeRuns`, `runsToSVG`, and `parseFont` are pure and DOM-free; `renderRunsToCanvas` / `renderRunsToDOM` are browser-only.

**Grounded in:** [`lib/layout-box.ts`](../../lib/layout-box.ts) (`makeLayoutBox` injects `{ prepareWithSegments, layoutWithLines }`; axis swap and `wrapBudget` selection for vertical modes), [`lib/place-runs.ts`](../../lib/place-runs.ts) (the pure positioner: `inlineOffset` for `align.h`, `vOffset` for `align.v`, `baseline`/`ascent`, `gaps`/`slackPerGap`, vertical-column approximation), [`lib/render.ts`](../../lib/render.ts) (`runsToSVG` / `renderRunsToCanvas` / `renderRunsToDOM` / `parseFont` all consume one `PlacedLayout`), and [`../api.md`](../api.md) (`prepareWithSegments` + `layoutWithLines` signatures, two-phase model, sync rules).

**Related:**
- Pitfalls: `prepare-vs-preparewithsegments-misuse`, `prepare-does-horizontal-only`, `lineheight-not-synced`, `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`, `system-ui-unsafe`, `empty-string-height-clamp`, `rerun-prepare-on-resize`, `missing-intl-segmenter`.
- Sibling recipes: [`svg-typography.md`](./svg-typography.md) (hand-rolled per-line SVG `<text>` if you want full control instead of `runsToSVG`), [`canvas-editorial.md`](./canvas-editorial.md) (canvas line rendering), [`balanced-text.md`](./balanced-text.md) and [`shrinkwrap-bubble.md`](./shrinkwrap-bubble.md) (choose `width` before calling `layoutBox`), [`measure-height-react.md`](./measure-height-react.md) (when you only need height, use `prepare`/`layout` — not `layoutBox`), [`cjk-keep-all.md`](./cjk-keep-all.md) (CJK breaking that pairs with vertical writing modes).
