---
name: pretext-render
description: Use when you have text + a font + a box and want it laid out and PAINTED — the high-level layoutBox API (one call to positioned, aligned runs), H + V alignment (left/center/right/justify/start/end × top/middle/bottom), rendering to SVG (runsToSVG), Canvas 2D (renderRunsToCanvas), DOM (renderRunsToDOM), or WebGL via an SDF/MSDF glyph atlas, plus vertical writing-mode (vertical-rl/vertical-lr CJK columns). For height-only sizing see pretext-measure; for per-glyph shaping pretext-shaping.
---

# pretext-render — text into a box, then onto pixels

This is the **easy render path**: one call, `layoutBox(...)`, turns `text + font + box + align` into a renderer-agnostic `PlacedLayout`, which every renderer here consumes unchanged. You pick the target (SVG / Canvas / DOM / WebGL) **without re-laying-out**. The layout core lives in [../../lib](../../lib): `placeRuns` (pure positioning), `makeLayoutBox` (wraps pretext's two line primitives), and `runsToSVG` / `renderRunsToCanvas` / `renderRunsToDOM` / `parseFont` in `render.ts`.

`layoutBox` wraps exactly two pretext exports — `prepareWithSegments` + `layoutWithLines` — injected once via `makeLayoutBox(...)` so the lib never imports `@chenglou/pretext` directly. Verify those signatures in [../../knowledge/api.md](../../knowledge/api.md). pretext does **horizontal line-breaking only**; alignment, vertical stacking, and pixels are all this toolkit.

## Decision aid — target → renderer → recipe

| Render target | Function (in `lib/render.ts`) | Recipe |
| --- | --- | --- |
| Server / export / snapshot test — a pure string, no DOM | `runsToSVG(layout, { font, fill? })` | [render-svg](../../knowledge/recipes/render-svg.md) |
| Canvas 2D bitmap (charts, thumbnails, OffscreenCanvas) | `renderRunsToCanvas(ctx, layout, { font, fill? })` | [render-canvas](../../knowledge/recipes/render-canvas.md) |
| Live DOM (selectable, accessible text nodes) | `renderRunsToDOM(document, parent, layout, { font, fill? })` | [render-dom](../../knowledge/recipes/render-dom.md) |
| GPU / WebGL (no `fillText`) | textured quads from an SDF/MSDF glyph atlas | [webgl-sdf-text](../../knowledge/recipes/webgl-sdf-text.md) |

| Need | How | Recipe |
| --- | --- | --- |
| One call from text to aligned runs | `makeLayoutBox({ prepareWithSegments, layoutWithLines })` → `layoutBox(...)` | [layout-box](../../knowledge/recipes/layout-box.md) |
| Horizontal align | `align.h`: `left｜center｜right｜justify｜start｜end` (default `left`) | [layout-box](../../knowledge/recipes/layout-box.md) |
| Vertical align in the box | `align.v`: `top｜middle｜bottom` (default `top`; needs `height`) | [layout-box](../../knowledge/recipes/layout-box.md) |
| CJK / vertical writing | `writingMode`: `vertical-rl｜vertical-lr` (lines → columns) | [vertical-cjk](../../knowledge/recipes/vertical-cjk.md) |
| True per-glyph positions (kerning/ligatures/complex) | HarfBuzz/fontkit — pretext gives line-level extents only | sibling **pretext-shaping** |

## What `layoutBox` returns

A `PlacedLayout`: `{ blockWidth, blockHeight, lineCount, writingMode, runs }`. Each run is `{ text, x, y, width, lineIndex, baseline, isLastLine, gaps, slackPerGap, vertical }`. `x`/`y` are the run box's top-left; the alphabetic baseline sits at `y + baseline` (renderers draw there). For `justify`, every non-last run carries `gaps` + `slackPerGap` so a renderer can distribute inter-word slack — `layoutBox`/`placeRuns` do **not** pre-split words.

## Verified snippet — one layout, any renderer

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { runsToSVG, renderRunsToCanvas, renderRunsToDOM } from '../../lib/render.ts'

// Wire the high-level API ONCE: inject pretext's two line primitives.
// layoutBox itself never imports @chenglou/pretext (stays bundler/runtime-agnostic).
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

// One source of truth for the type — the SAME string measures AND paints.
const FONT = '500 17px Inter' // canvas shorthand; a NAMED font, never system-ui

const layout = layoutBox({
  text: 'AGI 春天到了. The journey begins 🚀',
  font: FONT,
  width: 320,                          // box inline size (px) = wrap budget for horizontal text
  height: 200,                         // box block size (px) — needed for vertical alignment
  lineHeight: 26,                      // px, supplied at layout time; keep in sync with CSS line-height
  align: { h: 'center', v: 'middle' }, // HAlign × VAlign
})

// Pick a target WITHOUT re-laying-out — all three consume the same PlacedLayout.
const svg = runsToSVG(layout, { font: FONT, fill: '#111' }) // pure string (Node/Bun/Worker/browser)

const ctx = (document.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!
renderRunsToCanvas(ctx, layout, { font: FONT, fill: '#111' }) // sets ctx.font + textBaseline:'alphabetic'

renderRunsToDOM(document, document.getElementById('stage')!, layout, { font: FONT, fill: '#111' })
```

## Vertical writing-mode (approximate)

`writingMode: 'vertical-rl'` (CJK; columns advance right→left) or `'vertical-lr'` stacks each wrapped line as a column; `lineHeight` becomes the column thickness, and `width`/`height` swap roles (`height` is the column-run budget). `runsToSVG` emits the matching `writing-mode` attribute. This is an **approximation**: column length uses pretext's horizontal advance as a proxy — exact vertical metrics need a shaper's `vert`/`vrt2` advances. See [vertical-cjk](../../knowledge/recipes/vertical-cjk.md).

## Eyeball it — `pretext_render_preview`

When `PRETEXT_ENABLE_LAYOUT=1` (Phase 2, headless Chromium), the MCP tool `pretext_render_preview({ text, font, width, height?, lineHeight, align?, writingMode? })` returns a **PNG** of the laid-out text — a fast visual check that your alignment, wrap budget, and `lineHeight` look right before wiring a renderer. (For per-grapheme/HarfBuzz geometry use `pretext_glyph_metrics` — see **pretext-shaping**.)

## Gotchas

- **font-not-synced** — the `font` you pass to `layoutBox` must equal the renderer's `font` and the consuming CSS `font` (size, weight, family). One shared constant. `system-ui` is unsafe; use a named family.
- **lineheight-not-synced** — resolve unitless CSS `line-height` to px (`16 * 1.5 = 24`) and pass that; DOM output sets `line-height: 1` per run so pretext's spacing wins.
- **don't re-wrap** — `renderRunsToDOM` sets `white-space: nowrap` per run on purpose; pretext already chose the breaks. Never let the browser re-flow.
- **justify** is opt-in arithmetic — read `gaps`/`slackPerGap` and distribute slack yourself; runs are not pre-split.

## See also

Sibling skills: **pretext** (hub) · **pretext-measure** (height/lineCount only, no paint) · **pretext-manual-layout** (per-line text/cursors/shrink-wrap) · **pretext-rich-inline** (chips/mentions) · **pretext-typography** (balance/rhythm/justification quality) · **pretext-i18n** (RTL/CJK/locale) · **pretext-shaping** (true per-glyph HarfBuzz/fontkit, glyph atlases for WebGL).
