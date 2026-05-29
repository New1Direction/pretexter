# Render a `PlacedLayout` to the DOM with `renderRunsToDOM`

**Problem:** You have a `PlacedLayout` (from `layoutBox` / `placeRuns`) and want it as real, selectable, accessible DOM text — not a canvas bitmap or an SVG string. The catch: the browser must paint Pretext's chosen line breaks *exactly* and never re-wrap them. The fix is one absolutely-positioned element per run with `white-space: nowrap`, so each line sits at its computed `(x, y)` and the browser only paints — it never re-flows.

**Target(s):** DOM (browser). Each run becomes one positioned `<div>` inside a `position: relative` (or `absolute`) parent.

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { renderRunsToDOM } from '../../lib/render.ts'

// Wire the high-level box once: pass Pretext's two primitives in.
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

// One source of truth for the type. `font` is the canvas shorthand; it MUST
// resolve to the same family/weight/size the DOM paints with (see below).
const FONT = '500 17px Inter' // named font, NOT system-ui
const LINE_HEIGHT = 24 // px — supplied at layout time, mirrors CSS line-height
const WIDTH = 320 // px content-box width the text wraps inside

// Cold path: prepare once, then place. Re-run only layoutBox(...) on resize.
const layout = layoutBox({
  text: 'AGI 春天到了. The journey begins 🚀',
  font: FONT,
  width: WIDTH,
  lineHeight: LINE_HEIGHT,
  align: { h: 'left' },
})

// The parent must establish a positioning context and be sized to the block.
const parent = document.createElement('div')
Object.assign(parent.style, {
  position: 'relative',
  width: layout.blockWidth + 'px',
  height: layout.blockHeight + 'px',
})
document.body.appendChild(parent)

// Append one absolutely-positioned, no-wrap element per run.
renderRunsToDOM(document, parent, layout, { font: FONT, fill: '#111' })
```

`renderRunsToDOM(doc, parent, layout, style)` walks `layout.runs` and, for each run, creates a `<div>` with `position: absolute`, `left: r.x + 'px'`, `top: r.y + 'px'`, `white-space: nowrap`, the full `font` shorthand, `font-family` (parsed out of the shorthand via `parseFont`), `color: style.fill ?? '#000'`, and `line-height: 1`, then sets `textContent = r.text` and appends it. You pass the same `document` you are rendering into, so it also works under jsdom / a custom DOM.

**Why it's correct:**

- One element per **run** (= one wrapped line) placed at its own `left`/`top`. The line breaks were already decided by Pretext's `layoutWithLines` inside `layoutBox`; the DOM is told only *where* each finished line goes, so it has no wrapping decision left to make.
- `white-space: nowrap` is the load-bearing rule: it forbids the browser from re-breaking a line whose box happens to be narrower than its text (sub-pixel rounding, a slightly different resolved font, a `:lang` rule, etc.). Without it the browser could insert its own break and Pretext's layout would no longer match what is painted. The renderer sets it on every run for exactly this reason.
- `r.x` / `r.y` are box-local top-left coordinates in px (`PositionedRun`), and DOM `left`/`top` are also top-left — so they map 1:1. No baseline math is needed here: unlike canvas (`y + baseline`) and SVG (`<text y>` is a baseline), an absolutely-positioned block is placed by its top edge, which is precisely `r.y`. `line-height: 1` keeps each single-line block's box from adding extra leading on top of `r.y`.
- The parent is `position: relative` and sized to `layout.blockWidth` × `layout.blockHeight` (the laid-out block extents from `placeRuns`), so the absolute children resolve against it and the container reserves the right space. For vertical writing modes `blockWidth`/`blockHeight` already swap axes, so this sizing still holds.
- The `font` you pass to `renderRunsToDOM` MUST equal the `FONT` used to lay out (`'500 17px Inter'` here). `parseFont` splits that shorthand to also set `font-family`, but if the painted family/weight/size differs from what Pretext measured, glyph advances drift and a line can overflow its `nowrap` box (clipping or, worst case, a layout mismatch). Keep both derived from one constant (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`). Encode any variable-font axis in the shorthand (e.g. the `500` weight), since axes outside the font string are not modeled (pitfall `variable-font-axis-not-in-font-string`).
- Use a **named** font, never `system-ui`: canvas measurement and DOM painting can resolve different optical variants on macOS, so the measured widths drift from what is drawn (pitfall `system-ui-unsafe`).
- On resize or a new `WIDTH`, re-run only `layoutBox(...)` (which re-runs `layoutWithLines` over the cached `prepareWithSegments` handle internally) and re-render; never re-prepare the same text on the hot path (pitfall `rerun-prepare-on-resize`). Clear and re-append the run elements, or diff them, when you re-render.

**Why DOM (vs. canvas / SVG):**

- **Selection & copy:** the text is real `textContent`, so click-drag selection, Find-in-page, and copy/paste work. Canvas text is pixels with none of this; SVG `<text>` is selectable but more awkward to style/lay out.
- **Accessibility:** screen readers read the DOM text nodes directly, and you can add `role`/`aria-*`/`lang` on the parent or runs. Canvas needs a parallel fallback DOM; SVG needs explicit `<title>`/`role="img"` plumbing.
- **Fallback & styling:** standard CSS cascade applies (color, text-shadow, `::selection`, transitions). If a custom font is still loading, the browser shows a fallback face rather than a blank bitmap — but that fallback has *different* advances, so re-run `layoutBox` after the font loads (`document.fonts.ready`) to re-place against the now-correct metrics, otherwise the painted lines can mismatch the `nowrap` boxes.

**Grounded in:** [`../../lib/render.ts`](../../lib/render.ts) (`renderRunsToDOM(doc, parent, layout, style)` — the per-run absolute `<div>` with `white-space: nowrap`, `font`, parsed `font-family`, `color`, `line-height: 1`, and `parseFont`), [`../../lib/layout-box.ts`](../../lib/layout-box.ts) (`makeLayoutBox({ prepareWithSegments, layoutWithLines })` → `layoutBox`), and [`../../lib/place-runs.ts`](../../lib/place-runs.ts) (`PlacedLayout` / `PositionedRun`: `x`/`y` top-left, `blockWidth`/`blockHeight`). API surface: [`../api.md`](../api.md) (`prepareWithSegments`, `layoutWithLines`).

**Related:**

- Pitfalls: `font-not-synced-to-css`, `lineheight-not-synced`, `system-ui-unsafe`, `variable-font-axis-not-in-font-string`, `rerun-prepare-on-resize`, `prepare-vs-preparewithsegments-misuse`, `missing-intl-segmenter`.
- Sibling recipes: [`svg-typography.md`](svg-typography.md) (same `PlacedLayout`/line data → SVG `<text>` via `runsToSVG`), [`canvas-editorial.md`](canvas-editorial.md) (the canvas target via `renderRunsToCanvas`, baseline-aligned at `y + baseline`).
