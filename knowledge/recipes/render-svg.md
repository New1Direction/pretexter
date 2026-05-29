# Render a PlacedLayout to SVG with `runsToSVG`

**Problem:** You already have a `PlacedLayout` (positioned runs from `placeRuns` / `layoutBox`) and want a self-contained `<svg>` string — for a server-rendered card, an exportable graphic, or a snapshot test — without touching the DOM. SVG `<text>` does not wrap and there is no `<textwrap>`, so the breaks and x/y must be decided ahead of time. `runsToSVG` does exactly that: it consumes the same `PlacedLayout` every other renderer consumes and emits a pure string, so it runs identically in Node, Bun, a Worker, or the browser.

**Target(s):** SVG (server/Node-Bun string emit, or browser — the output is a plain string either way).

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { runsToSVG } from '../../lib/render.ts'

// Wire the toolkit's layout box to pretext's two line primitives ONCE.
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

// One source of truth for the type. The `font` here is the canvas shorthand
// pretext measures with; runsToSVG re-parses it for the SVG font-* attributes,
// so the SVG paints in the exact font that drove the wrap.
const FONT = '500 17px Inter' // named font, never system-ui

// layoutBox does prepareWithSegments + layoutWithLines + placeRuns in one call,
// returning a PlacedLayout: { blockWidth, blockHeight, lineCount, writingMode, runs }.
const layout = layoutBox({
  text: 'AGI 春天到了. The journey begins 🚀',
  font: FONT,
  width: 320,      // wrap budget (px)
  height: 200,     // needed only for vertical alignment
  lineHeight: 26,  // px — block-axis step, kept in sync with any consuming CSS
  align: { h: 'center', v: 'top' },
})

// Pure: returns a complete <svg> string. fill defaults to '#000'.
const svg = runsToSVG(layout, { font: FONT, fill: '#111' })
// -> '<svg ... viewBox="0 0 <blockWidth> <blockHeight>" ...><text>\n
//      <tspan x=".." y=".."> ... </tspan>\n ... </text></svg>'
```

If you are positioning runs yourself (custom widths, your own line breaker), skip `layoutBox` and feed `placeRuns(lines, opts)` directly — `runsToSVG` only needs the resulting `PlacedLayout`:

```ts
import { placeRuns } from '../../lib/place-runs.ts'
import { runsToSVG } from '../../lib/render.ts'

const layout = placeRuns(
  [{ text: 'a & b', width: 80 }, { text: 'hi', width: 20 }],
  { width: 200, lineHeight: 20, ascent: 16, align: { h: 'center' } },
)
const svg = runsToSVG(layout, { font: '16px Inter' })
```

**Why it's correct:**

- `runsToSVG(layout, { font, fill? })` walks `layout.runs` and emits **one `<tspan>` per run** (per line), wrapped in a single `<text>`. Each `PositionedRun` already carries an absolute `x`, a top-edge `y`, and a per-run `baseline` (top→alphabetic-baseline offset). The renderer writes `x = r.x` and `y = r.y + r.baseline` so each `<tspan>` sits on its baseline — SVG `<text>`/`<tspan>` are positioned by their alphabetic baseline by default, and `placeRuns` reports `baseline` as `ascent` (default `lineHeight * 0.8`). Because each `<tspan>` carries its own absolute `x` *and* `y`, lines do not rely on inherited flow; the file does not emit `dx`/`dy` deltas.
- Alignment is already baked into `r.x` by `placeRuns`, so the recipe does **not** also set SVG `text-anchor`. `text-anchor` defaults to `start` and the run's `x` is its left edge, which is exactly what centered/right placement computed (e.g. a centered line gets `x=(boxWidth − lineWidth)/2`). If you instead want SVG itself to do the horizontal anchoring, lay out left-aligned (`align.h: 'left'`) and add `text-anchor="middle"`/`"end"` with the anchor x — but do not do both, or you double-offset. `justify` is *not* expanded into glyph spacing here: `runsToSVG` paints each line at its measured width and exposes `gaps`/`slackPerGap` on each run for a caller that wants to distribute slack manually.
- The `<svg>` `viewBox`, `width`, and `height` are taken from `layout.blockWidth` / `layout.blockHeight` (the laid-out block extent, formatted to 2 decimals), so the viewport tightly contains every line.
- The `font` you pass is re-split by `parseFont` into `font-family`, `font-size`, `font-weight`, and `font-style` attributes on the root `<svg>`. This is why the same `FONT` string must drive both `prepareWithSegments` (the measurement that chose the breaks) and `runsToSVG` (the paint): if the SVG resolved a different family/weight/size, the glyph advances would differ and the wrap pretext chose would no longer match what paints (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`). Encode any variable-font axis in the font string itself (e.g. `'500 17px Inter'`); axes outside the canvas shorthand are not modeled (pitfall `variable-font-axis-not-in-font-string`). Never use `system-ui` (pitfall `system-ui-unsafe`).
- All run text is XML-escaped (`&`, `<`, `>`, `"`, `'`), so arbitrary content — including `a & b` → `a &amp; b` — is safe inside the `<tspan>`.
- Vertical writing modes round-trip: when `layout.writingMode` is `vertical-rl`/`vertical-lr`, `runsToSVG` adds a `writing-mode="..."` attribute on the `<text>`. Note that `placeRuns` only **approximates** vertical layout (each line becomes a column, column length proxied from the horizontal advance); exact vertical metrics need a shaper's `vert`/`vrt2` advances (see `vertical-cjk` notes and the `placeRuns` source comment).
- Purity / server-safety: `runsToSVG` touches no DOM and no canvas — it is just string building, so the SVG emit step runs anywhere. The *measurement* upstream (`prepareWithSegments` inside `layoutBox`, or whatever produced your line widths) still needs `Intl.Segmenter` + Canvas 2D `measureText`; on a server, wire those up first (pitfall `missing-intl-segmenter`; see recipe `server-side-height`).
- Empty paragraph: `layoutWithLines` returns `{ lineCount: 0, height: 0, lines: [] }`, so `placeRuns` yields zero runs and a zero-height SVG. If you want the graphic to still reserve one line, clamp upstream with `Math.max(1, lineCount) * lineHeight` before sizing (pitfall `empty-string-height-clamp`).

**Text on a path:** `runsToSVG` emits straight, line-stacked `<tspan>`s. For text that follows a curve, SVG's own `<textPath href="#someCurve">` is the right primitive, but it is a different geometry model: the browser flows glyphs along the path's arc-length and pretext's per-line x/y placement does not apply. Pretext gives you line-level extents only (no per-glyph positions), so a `<textPath>` either (a) lets the browser lay the run out along the path itself, or (b) requires true per-glyph positions from a shaper (HarfBuzz/fontkit) to place each glyph at a path offset. Treat `<textPath>` as out of scope for `runsToSVG`; reach for a shaper if you need per-glyph placement on a curve.

**Grounded in:** `../../lib/render.ts` (`runsToSVG`, `parseFont`, `TextStyle`, XML escaping), `../../lib/place-runs.ts` (`PlacedLayout` / `PositionedRun` shape: `x`, top-edge `y`, `baseline`, `gaps`, `slackPerGap`, `writingMode`; vertical-mode approximation comment), `../../lib/layout-box.ts` (`makeLayoutBox` wiring of `prepareWithSegments` + `layoutWithLines`), and `../api.md` (`prepareWithSegments`, `layoutWithLines`). README forward note: "Allows rendering to DOM, Canvas, SVG and soon, server-side."

**Related:** pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `variable-font-axis-not-in-font-string`, `system-ui-unsafe`, `empty-string-height-clamp`, `missing-intl-segmenter`. Sibling recipes: `svg-typography` (raw `layoutWithLines` → one `<text>` per line without the toolkit renderer), `server-side-height` (wiring `Intl.Segmenter` + Canvas 2D off the browser), and the canvas/DOM renderers `renderRunsToCanvas` / `renderRunsToDOM` in `../../lib/render.ts` that consume the same `PlacedLayout`.
