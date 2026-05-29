---
name: pretext
description: Use when measuring or laying out text without DOM reflow with @chenglou/pretext (or "pretext") — computing wrapped text height, line counts, line breaking, shrink-wrap / intrinsic widths, balanced or justified text, masonry columns, overflow checks, list virtualization, a high-level layout box with horizontal/vertical alignment, rendering text to DOM/SVG/Canvas/WebGL, vertical or CJK writing-mode, per-glyph/per-cluster metrics & glyph shaping, syncing measurements to CSS (getComputedStyle, layout-shift/CLS prevention, @font-face fallback metrics, text-wrap balance/pretty, fit-to-box, intrinsic min/max/fit-content sizing, line-clamp, CSS custom properties), float-aware flow, inline chips/mentions/code-spans, or RTL/bidi/CJK/multilingual layout. Routes to the right spoke skill, API, and recipe.
---

# pretext — hub

`@chenglou/pretext` measures and lays out text **without DOM reflow**: wrapped height, line counts, line breaks, shrink-wrap widths, and rich inline flow, rendered to DOM / Canvas / SVG. It does the segmentation + canvas `measureText` work once, then answers layout questions with pure arithmetic.

Canonical API (every signature, both entrypoints): [`../../knowledge/api.md`](../../knowledge/api.md). Never invent exports — if unsure, check there first.

## Two use cases

1. **Measure height (no DOM).** `prepare(text, font, options?)` → `layout(prepared, maxWidth, lineHeight)` → `{ lineCount, height }`. The common occlusion / virtualization / overflow / layout-shift case. Cheapest handle.
2. **Manual line layout.** `prepareWithSegments(...)` → `layoutWithLines` / `walkLineRanges` / `layoutNextLineRange` / `measureLineStats` / `measureNaturalWidth` / `materializeLineRange`. Use when you render lines yourself (canvas/SVG/server), search for a width (shrink-wrap, balanced text), or flow at varying widths.

Rich inline (chips, mentions, code spans) is a separate entrypoint, `@chenglou/pretext/rich-inline` — see **pretext-rich-inline**.

## Two rules that run through everything

- **Prepare once, layout many.** `prepare()` / `prepareWithSegments()` is the cold path (segment + canvas measure); the handle is width- and lineHeight-independent. Re-run only `layout()` on resize — pitfall `rerun-prepare-on-resize`.
- **Keep three inputs synced to the consuming CSS.** `font` (canvas shorthand, e.g. `'500 17px Inter'`, never `system-ui`), `letterSpacing` (in `PrepareOptions`), and `lineHeight` (resolved to px). `lineHeight` is supplied at `layout()` time only — preparation is horizontal-only.

```ts
import { prepare, layout } from '@chenglou/pretext'

const FONT = '500 17px Inter'        // same string as the element's CSS font
const prepared = prepare(comment, FONT) // cold path, once
const { height, lineCount } = layout(prepared, 320, 24) // hot path; relayout on resize
```

## Decision aid: need → API → recipe → spoke

| You need | API | Recipe | Spoke |
| --- | --- | --- | --- |
| Wrapped height / line count | `prepare` → `layout` | [measure-height-react](../../knowledge/recipes/measure-height-react.md), [server-side-height](../../knowledge/recipes/server-side-height.md) | **pretext-measure** |
| "Does it overflow / clamp to N lines?" | `prepare` → `layout` or `measureLineStats` | [overflow-guard](../../knowledge/recipes/overflow-guard.md) | **pretext-measure** |
| Virtualized list row heights | `prepare` → `layout` (per item) | [virtualize-list](../../knowledge/recipes/virtualize-list.md) | **pretext-measure** |
| Render each line yourself (canvas/SVG) | `prepareWithSegments` → `layoutWithLines` | [canvas-editorial](../../knowledge/recipes/canvas-editorial.md), [svg-typography](../../knowledge/recipes/svg-typography.md) | **pretext-manual-layout** |
| Variable per-line width / float-around | `layoutNextLineRange` + `materializeLineRange` | [float-aware-flow](../../knowledge/recipes/float-aware-flow.md) | **pretext-manual-layout** |
| Shrink-wrap a bubble / search a width | `walkLineRanges` / `measureLineStats`, `measureNaturalWidth` | [shrinkwrap-bubble](../../knowledge/recipes/shrinkwrap-bubble.md) | **pretext-manual-layout** |
| Balanced / justified columns, masonry | `walkLineRanges` / `measureLineStats` width search | [balanced-text](../../knowledge/recipes/balanced-text.md), [masonry](../../knowledge/recipes/masonry.md) | **pretext-typography** |
| Inline chips / mentions / code spans | `prepareRichInline` + rich-inline line APIs | [rich-chips-mentions](../../knowledge/recipes/rich-chips-mentions.md) | **pretext-rich-inline** |
| RTL / bidi, CJK `keep-all`, soft hyphen, locale | `setLocale`, `{ wordBreak }`, soft-hyphen input | [rtl-arabic](../../knowledge/recipes/rtl-arabic.md), [cjk-keep-all](../../knowledge/recipes/cjk-keep-all.md), [soft-hyphenation](../../knowledge/recipes/soft-hyphenation.md) | **pretext-i18n** |
| `pre-wrap` textarea / editor sizing | `prepare` with `{ whiteSpace: 'pre-wrap' }` | [prewrap-textarea](../../knowledge/recipes/prewrap-textarea.md) | **pretext-measure** |
| Easy "text + box + alignment → positioned runs" | `makeLayoutBox` / `placeRuns` | [layout-box](../../knowledge/recipes/layout-box.md) | **pretext-render** |
| Draw runs to DOM / SVG / Canvas / WebGL | `renderRunsToDOM/SVG/Canvas`, SDF atlas | [render-dom](../../knowledge/recipes/render-dom.md), [render-svg](../../knowledge/recipes/render-svg.md), [render-canvas](../../knowledge/recipes/render-canvas.md), [webgl-sdf-text](../../knowledge/recipes/webgl-sdf-text.md) | **pretext-render** |
| Vertical / CJK writing-mode | `placeRuns` `writingMode: 'vertical-rl'` | [vertical-cjk](../../knowledge/recipes/vertical-cjk.md) | **pretext-render** |
| Per-glyph / per-cluster metrics, true shaping | Canvas TextMetrics, DOM Range, HarfBuzz/fontkit | [per-glyph-metrics](../../knowledge/recipes/per-glyph-metrics.md), [harfbuzz-shaping](../../knowledge/recipes/harfbuzz-shaping.md) | **pretext-shaping** |
| Sync to CSS · kill CLS · balance/pretty · fit-to-box · intrinsic sizes | `fontFromElement`, `computeFontOverrides`, `balanceWidth`, `fitFontSize`, `intrinsicSizes` | [css-sync](../../knowledge/recipes/css-sync.md), [zero-cls-fonts](../../knowledge/recipes/zero-cls-fonts.md), [balance-pretty](../../knowledge/recipes/balance-pretty.md), [intrinsic-sizes](../../knowledge/recipes/intrinsic-sizes.md) | **pretext-css** |

## Top 5 pitfalls

Full list with bad/good code in [`../../knowledge/pitfalls.md`](../../knowledge/pitfalls.md).

- `rerun-prepare-on-resize` — re-`prepare()` per resize pulls canvas work onto the hot path; relayout only.
- `font-not-synced-to-css` — the canvas `font` must mirror the element's resolved CSS `font` exactly.
- `lineheight-not-synced` — resolve unitless CSS `line-height` to px; it's a pure `layout()`-time multiplier.
- `prepare-vs-preparewithsegments-misuse` — line/range/cursor APIs need `prepareWithSegments`; `prepare` is height-only.
- `system-ui-unsafe` — `system-ui` resolves differently in canvas vs DOM on macOS; use a named family.

## Routing

- height / lineCount / virtualize / overflow / `pre-wrap` sizing → **pretext-measure**
- manual lines / canvas / SVG / float-flow / shrink-wrap / natural width → **pretext-manual-layout**
- inline chips / mentions / code-spans (rich-inline entrypoint) → **pretext-rich-inline**
- beautiful / balanced / justified / masonry / editorial / type-art → **pretext-typography**
- RTL / bidi / CJK / `keep-all` / soft-hyphen / locale → **pretext-i18n**
- easy high-level layout box, alignment (H/V), rendering to DOM/SVG/Canvas/WebGL, vertical/CJK writing-mode → **pretext-render**
- per-glyph / per-cluster metrics, TextMetrics, true glyph shaping (HarfBuzz/fontkit) → **pretext-shaping**
- CSS synergy: sync to `getComputedStyle`, prevent layout shift (CLS), `@font-face` fallback metrics, `text-wrap: balance`/`pretty`, fit-to-box, intrinsic min/max/fit-content, line-clamp, CSS custom properties → **pretext-css**

Commands: `/pretext-new` (scaffold), `/pretext-review` (audit usage), `/pretext-demo` (run a reference demo), `/pretext-explain` (explain a concept). The `pretext-reviewer` subagent audits code for these pitfalls. The bundled MCP server also offers `pretext_layout_run`, `pretext_glyph_metrics`, `pretext_render_preview`, and `pretext_font_fallback` (gated Phase-2 tools that run real headless Chromium for ground-truth numbers / a PNG preview / zero-CLS `@font-face` CSS).

## Recipe catalog (29)

- [measure-height-react](../../knowledge/recipes/measure-height-react.md) — React hook for wrapped height with prepare-once/relayout.
- [virtualize-list](../../knowledge/recipes/virtualize-list.md) — per-item heights for a virtualized list without rendering.
- [overflow-guard](../../knowledge/recipes/overflow-guard.md) — detect overflow / clamp to N lines cheaply.
- [shrinkwrap-bubble](../../knowledge/recipes/shrinkwrap-bubble.md) — tightest container width for a chat bubble.
- [balanced-text](../../knowledge/recipes/balanced-text.md) — even line lengths via width search.
- [masonry](../../knowledge/recipes/masonry.md) — column packing by predicted item heights.
- [canvas-editorial](../../knowledge/recipes/canvas-editorial.md) — render wrapped lines to Canvas 2D.
- [float-aware-flow](../../knowledge/recipes/float-aware-flow.md) — flow text around a floated image at varying widths.
- [svg-typography](../../knowledge/recipes/svg-typography.md) — emit `<text>`/`<tspan>` lines for SVG.
- [rich-chips-mentions](../../knowledge/recipes/rich-chips-mentions.md) — inline flow of text + atomic chips/mentions.
- [rtl-arabic](../../knowledge/recipes/rtl-arabic.md) — Arabic / mixed-direction measurement caveats.
- [cjk-keep-all](../../knowledge/recipes/cjk-keep-all.md) — CJK/Hangul wrapping with `wordBreak: 'keep-all'`.
- [soft-hyphenation](../../knowledge/recipes/soft-hyphenation.md) — soft hyphens that materialize as trailing `-`.
- [server-side-height](../../knowledge/recipes/server-side-height.md) — guard `Intl.Segmenter`/canvas and measure off the main path.
- [prewrap-textarea](../../knowledge/recipes/prewrap-textarea.md) — `pre-wrap` sizing for textareas/editors.
- [layout-box](../../knowledge/recipes/layout-box.md) — one-call high-level API: text + box + alignment → positioned runs.
- [render-dom](../../knowledge/recipes/render-dom.md) — paint positioned runs to absolutely-placed DOM elements.
- [render-svg](../../knowledge/recipes/render-svg.md) — `runsToSVG` → one `<tspan>` per line (pure, server-safe).
- [render-canvas](../../knowledge/recipes/render-canvas.md) — paint runs to Canvas 2D with baseline-correct `fillText`.
- [webgl-sdf-text](../../knowledge/recipes/webgl-sdf-text.md) — WebGL text via an SDF glyph atlas (advanced).
- [vertical-cjk](../../knowledge/recipes/vertical-cjk.md) — vertical / CJK writing-mode layout on top of pretext.
- [per-glyph-metrics](../../knowledge/recipes/per-glyph-metrics.md) — Canvas TextMetrics + per-grapheme advances + DOM Range boxes.
- [harfbuzz-shaping](../../knowledge/recipes/harfbuzz-shaping.md) — true per-glyph shaping with HarfBuzz/fontkit.
- [css-sync](../../knowledge/recipes/css-sync.md) — derive exact pretext inputs from `getComputedStyle` so CSS can't desync.
- [zero-cls-fonts](../../knowledge/recipes/zero-cls-fonts.md) — emit `@font-face` metric overrides to eliminate font-swap CLS.
- [balance-pretty](../../knowledge/recipes/balance-pretty.md) — uncapped `text-wrap: balance`/`pretty` on any renderer.
- [fit-to-box](../../knowledge/recipes/fit-to-box.md) — largest font-size that fits a box → exact px or a CSS `clamp()`.
- [line-clamp](../../knowledge/recipes/line-clamp.md) — predict where `-webkit-line-clamp` cuts + the "…N more" affordance.
- [intrinsic-sizes](../../knowledge/recipes/intrinsic-sizes.md) — min/max/fit-content + reserved height + CSS custom properties (no reflow).
