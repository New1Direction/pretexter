# Vertical / CJK writing-mode layout (`vertical-rl` / `vertical-lr`)

**Problem:** You want CJK (or any) text laid out in vertical lines — columns that stack right-to-left (`vertical-rl`, the traditional Japanese/Chinese default) or left-to-right (`vertical-lr`) — and you want the wrapped lines positioned for a renderer, not just a height number. pretext breaks text **horizontally only**; it has no concept of vertical glyph metrics. The toolkit's `placeRuns` adds an approximate vertical writing mode by reusing each line's measured horizontal advance as the *column length*, which is correct enough for placement but is not a substitute for real vertical (`vert`/`vrt2`) shaping.
**Target(s):** DOM (CSS `writing-mode`, the accurate path), Canvas 2D (manual per-column placement via `placeRuns`), SVG (`runsToSVG` emits `writing-mode`). Server/Node-Bun for the pure parts.

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { runsToSVG } from '../../lib/render.ts'

// Wire the high-level box once with the two pretext primitives it needs.
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

const FONT = '20px "Noto Sans JP"' // a NAMED font, never system-ui
const LINE_HEIGHT = 30             // px — here, the COLUMN THICKNESS (advance between columns)
const COLUMN_RUN = 360             // px — how far each column runs down the page

// Vertical-RL: pretext wraps the text into lines using COLUMN_RUN as the inline
// (line-length) budget, then placeRuns turns each line into a column. With
// 'vertical-rl' the first column sits on the RIGHT and columns advance leftward.
const layout = layoutBox({
  text: '春は あけぼの。やうやう白くなりゆく山ぎは、すこしあかりて',
  font: FONT,
  width: COLUMN_RUN,        // for vertical modes, `width` is the column run-length budget
  height: 300,              // the cross-axis extent the columns stack within (optional)
  lineHeight: LINE_HEIGHT,  // column thickness
  align: { h: 'left', v: 'top' },
  writingMode: 'vertical-rl', // or 'vertical-lr' for left-to-right columns
})

// layout.writingMode is carried through; runs are positioned columns:
//   layout.blockWidth  = lineCount * LINE_HEIGHT   (block axis = the stack of columns)
//   layout.blockHeight = widest column's run-length (inline axis)
// Each run: { text, x, y, width, lineIndex, baseline, vertical: true, ... }
//   x = column position (vertical-rl: rightmost column first), y = column start.

// SVG path: runsToSVG emits writing-mode="vertical-rl" so the browser stacks glyphs.
const svg = runsToSVG(layout, { font: FONT, fill: '#111' })
```

If you only need correct *vertical breaking + display* in a browser, prefer plain CSS and let the browser shape vertically — pretext gives you the line breaks, CSS gives you the true vertical metrics:

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { renderRunsToDOM } from '../../lib/render.ts'
import { makeLayoutBox } from '../../lib/layout-box.ts'

const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })
const layout = layoutBox({
  text: '縦書きのテキスト レイアウト',
  font: '20px "Noto Sans JP"',
  width: 360,
  lineHeight: 30,
  writingMode: 'vertical-rl',
})

// Or skip placeRuns entirely for display: feed only pretext's line breaks into a
// CSS writing-mode container and let the browser do real vertical glyph metrics.
const el = document.createElement('div')
el.style.writingMode = 'vertical-rl'   // 'vertical-lr' for the other direction
el.style.textOrientation = 'mixed'     // mixed (default) | upright | sideways
el.style.font = '20px "Noto Sans JP"'
el.style.height = '360px'              // the column run-length; columns wrap leftward
el.textContent = '縦書きのテキスト レイアウト'
document.body.appendChild(el)
```

Manual Canvas placement consumes the same `PlacedLayout` (the runs are pre-positioned columns; canvas has no vertical text mode, so you draw each column line at its computed `x`/`y`):

```ts
import { renderRunsToCanvas } from '../../lib/render.ts'
// renderRunsToCanvas(ctx, layout, { font: FONT, fill: '#111' })
// NOTE: this draws each line's text horizontally at the column's (x, y); it does
// NOT rotate glyphs. True vertical glyph orientation on canvas needs per-glyph
// transforms from a shaper — see ../recipes/harfbuzz-shaping.md.
```

**Why it's correct:**

- `makeLayoutBox({ prepareWithSegments, layoutWithLines })` wires the high-level box to the only two pretext exports it depends on, then `layoutBox({ … })` runs `prepareWithSegments` once and `layoutWithLines` once and returns a `PlacedLayout`. This is the exact dependency-injection contract in `lib/layout-box.ts` — pretext is never imported there directly.
- For vertical writing modes, the **inline (line-length) budget is the height of the column**, not the page width. `layout-box.ts` computes `wrapBudget = vertical ? (height ?? width) : width` and passes it as `placeRuns`'s `width`. That is why we set `width: COLUMN_RUN` to size how far each column runs down — it is what pretext wraps against. `placeRuns`'s own `width` field is documented as "for vertical it is the height the columns run down."
- The column-stacking model (from `lib/place-runs.ts`): each wrapped line becomes one column. Columns step along the block axis by `lineHeight` (the column thickness). For `vertical-rl` the code places the first line at `columnFromLeft = n - 1 - i` so column 0 is the **rightmost** and columns advance leftward; for `vertical-lr` it uses `columnFromLeft = i`, so columns advance rightward. The returned extents are swapped vs. horizontal: `blockWidth = lineCount * lineHeight` (the stack of columns) and `blockHeight = widest line width` (the inline run-length).
- `text-orientation` (`mixed` | `upright` | `sideways`) is a **CSS** concern handled by the browser in the DOM path, not by pretext: `mixed` keeps CJK upright and rotates Latin sideways (the usual default), `upright` forces every glyph upright, `sideways` rotates the whole line 90°. pretext/`placeRuns` only position lines; they never rotate or reorient glyphs, so orientation must come from CSS (DOM/SVG) or from a shaper (canvas/WebGL).
- `runsToSVG` reads `layout.writingMode` and emits `writing-mode="vertical-rl"` / `vertical-lr` on the `<text>` element (see `lib/render.ts`), so the browser performs the actual vertical glyph layout while pretext supplied the line breaks. `renderRunsToCanvas` has no vertical mode — it draws each column line horizontally at its `(x, y)`; use it only when that is acceptable, otherwise use the CSS/SVG path or a shaper.
- **Honest approximation — the load-bearing caveat:** pretext measures each line with horizontal canvas `measureText`, so the "column length" (`run.width`) is the line's **horizontal advance used as a proxy** for its vertical extent. For monospaced full-width CJK this proxy is close, but it is *not* the true vertical advance. Exact vertical metrics — the `vert`/`vrt2` GSUB/GPOS advances, upright vs. rotated per-glyph orientation, and CJK vertical alternates — require a real shaper. Get them from HarfBuzz: see ../recipes/harfbuzz-shaping.md (HarfBuzz exposes per-glyph `yAdvance`/`yOffset` in font units; scale by `fontSizePx / face.upem`). pretext does horizontal breaking only and `place-runs.ts` says so in its own source comment.
- Keep `font` and `lineHeight` synced with whatever renders the text (CSS `font` / `line-height`, or the SVG `font-*` attributes `runsToSVG` writes). A vertical mismatch is just as wrong as a horizontal one. Use a named font; `system-ui` resolves differently on canvas vs. DOM on macOS.
- Runtime requires `Intl.Segmenter` + Canvas 2D `measureText` for the `prepareWithSegments` pass. For CJK segmentation accuracy you may want `setLocale('ja')` (or the relevant locale) before preparing; it clears caches and applies to future prepares only.

**Grounded in:** `lib/place-runs.ts` (the `WritingMode` type, `vertical-rl`/`vertical-lr` column-stacking math, and the in-source note that column length uses horizontal advance as a proxy), `lib/layout-box.ts` (`makeLayoutBox` wiring and the `wrapBudget = vertical ? height ?? width : width` rule), `lib/render.ts` (`runsToSVG` emitting `writing-mode`, `renderRunsToCanvas`/`renderRunsToDOM`), and ../api.md (`prepareWithSegments` + `layoutWithLines` do horizontal-only work; `setLocale` for CJK segmentation). True vertical metrics deferred to ../recipes/harfbuzz-shaping.md.

**Related pitfalls:** `prepare-does-horizontal-only`, `prepare-vs-preparewithsegments-misuse`, `font-not-synced-to-css`, `lineheight-not-synced`, `system-ui-unsafe`, `rerun-prepare-on-resize`, `missing-intl-segmenter`. **Sibling recipes:** ../recipes/cjk-keep-all.md (CJK line-breaking with `word-break: keep-all`), ../recipes/harfbuzz-shaping.md (true per-glyph vertical metrics via HarfBuzz), ../recipes/svg-typography.md (per-line SVG `<text>` emit), ../recipes/webgl-sdf-text.md (SDF/MSDF glyph atlas, needs per-glyph positions).
