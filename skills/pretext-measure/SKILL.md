---
name: pretext-measure
description: Use when you need a paragraph's rendered height, line count, or "does this fit" answer at a given width WITHOUT touching the DOM — sizing accordion/card/comment containers, preventing layout shift before paint, virtualizing a long feed or chat with cumulative offsets, packing a masonry grid by shortest column, asserting in tests/CI that a button or nav label fits on one line (or N lines), measuring a pre-wrap textarea/code block, or computing height server-side. Covers @chenglou/pretext prepare()/layout() (height + lineCount only); for line text/cursors see pretext-manual-layout.
---

This skill covers **use case 1**: `prepare()` once, `layout()` many — zero-reflow paragraph **height** and **lineCount** at a given width. If you need per-line text, line widths, cursors, shrink-wrap, or canvas/SVG rendering, that is `prepareWithSegments()` + the line/range APIs — see sibling skill **pretext-manual-layout**. Styled inline runs (chips/mentions) → **pretext-rich-inline**. RTL/CJK/locale → **pretext-i18n**. The full hub is **pretext**.

Verify every signature against [../../knowledge/api.md](../../knowledge/api.md) (use case 1). Footguns live in [../../knowledge/pitfalls.md](../../knowledge/pitfalls.md).

## Mental model

`prepare(text, font, options?)` is the **cold path**: it normalizes whitespace, segments with `Intl.Segmenter`, applies glue rules, and measures each segment with canvas `measureText`, returning an opaque width-independent `PreparedText`. `layout(prepared, maxWidth, lineHeight)` is the **hot path**: pure arithmetic over cached widths → `{ height, lineCount }`, where `height === lineCount * lineHeight`. No DOM reads, no canvas calls. Re-run `layout()` on every resize; never re-`prepare()`.

`prepare()` is horizontal-only — `lineHeight` is a `layout()` argument, never a `prepare()` option.

## Decision aid

- Just need height / lineCount, or "does it fit"? → this skill (`prepare` + `layout`).
- Width changes but text/font don't? → keep the same `prepared`, call `layout()` again.
- Need the widest line too (shrink-wrap a bubble/card)? → that's `prepareWithSegments` + `measureLineStats`/`measureNaturalWidth` → **pretext-manual-layout**.
- Need each line's text to repaint yourself? → `layoutWithLines` → **pretext-manual-layout**.
- One-line/N-line guard with no `lineHeight` to pick? → `measureNaturalWidth(prepareWithSegments(...)) <= width` (see overflow-guard recipe).

## Pitfalls (read before shipping)

- **rerun-prepare-on-resize** — `prepare()` once per (text, font, options); on resize re-run **only** `layout()`. Re-preparing pulls canvas work back onto the hot path.
- **font-not-synced-to-css** — the `font` shorthand must equal the element's resolved `font` (size, weight, family). One shared constant, or read `getComputedStyle(el).font`.
- **lineheight-not-synced** — `lineHeight` is a px multiplier; resolve unitless CSS `line-height` to px first (`16 * 1.5 = 24`), and pass it to `layout()` (not `prepare()`).
- **letterspacing-not-synced** — CSS `letter-spacing` changes advance and is measured at prepare time → pass `{ letterSpacing: n }` to `prepare()` (`layout()` has no options).
- **system-ui-unsafe** — never `'system-ui'`; canvas and DOM resolve different optical variants on macOS. Use a named family (Inter, Helvetica…).
- **empty-string-height-clamp** — empty text returns `{ lineCount: 0, height: 0 }`; browsers reserve one line, so clamp `Math.max(1, lineCount) * lineHeight`.
- **missing-intl-segmenter** — needs `Intl.Segmenter` + Canvas 2D `measureText`; guard SSR/old runtimes or `prepare()` throws (see server-side-height recipe).
- **prepare-does-horizontal-only** — cache the handle by (text, font, options), never by `lineHeight` or `width`.

## Minimal verified snippet — prepare once, layout per resize

```ts
import { prepare, layout, type PrepareOptions } from '@chenglou/pretext'

const FONT = '500 17px Inter' // canvas shorthand; also the element's CSS `font`
const lineHeight = 24         // CSS line-height resolved to px; matches the rendered text

// Cold path: once per (text, font, options).
const prepared = prepare(comment, FONT)

// Hot path: re-run on every width / lineHeight change. No DOM, no canvas.
function heightAt(width: number) {
  const { lineCount } = layout(prepared, width, lineHeight)
  return Math.max(1, lineCount) * lineHeight // empty-string clamp
}
```

React hook shape (memoize the cold and hot paths separately) is in the measure-height-react recipe.

## Minimal verified snippet — cumulative offset table for virtualization / masonry

```ts
import { prepare, layout, type PreparedText } from '@chenglou/pretext'

const BODY_FONT = '16px Inter' // matches the item CSS `font`
const LINE_HEIGHT = 22         // matches the item CSS `line-height` (px)

// Cold path: prepare each item once; the handle is width-independent.
const prepared: PreparedText[] = items.map(it => prepare(it.text, BODY_FONT))

// Hot path: rebuild on first layout AND every width change — pure arithmetic.
function buildOffsets(contentWidth: number) {
  const tops: number[] = []
  let y = 0
  for (const p of prepared) {
    const { lineCount } = layout(p, contentWidth, LINE_HEIGHT)
    tops.push(y)
    y += Math.max(1, lineCount) * LINE_HEIGHT // + your own padding/gap
  }
  return { tops, totalHeight: y }
}
```

`tops`/`bottoms` are monotonic, so a binary search finds the visible window in O(log n) — full slicing logic in the virtualize-list recipe; shortest-column packing in masonry.

## Recipes

- [../../knowledge/recipes/measure-height-react.md](../../knowledge/recipes/measure-height-react.md) — the prepare-once/layout-many React hook.
- [../../knowledge/recipes/virtualize-list.md](../../knowledge/recipes/virtualize-list.md) — long feed/chat via cumulative heights + binary search.
- [../../knowledge/recipes/masonry.md](../../knowledge/recipes/masonry.md) — shortest-column packing from precomputed heights.
- [../../knowledge/recipes/overflow-guard.md](../../knowledge/recipes/overflow-guard.md) — dev/CI assertion that a label fits in N lines (or one, via natural width).
- [../../knowledge/recipes/server-side-height.md](../../knowledge/recipes/server-side-height.md) — SSR/Node/Bun caveat: wiring `Intl.Segmenter` + a Canvas 2D `measureText`.
- [../../knowledge/recipes/prewrap-textarea.md](../../knowledge/recipes/prewrap-textarea.md) — editor/textarea content with `{ whiteSpace: 'pre-wrap' }` (visible spaces, tabs, hard breaks).

## See also

Sibling skills: **pretext** (hub), **pretext-manual-layout** (lines/cursors/shrink-wrap), **pretext-rich-inline** (chips/mentions), **pretext-typography**, **pretext-i18n**. Commands: `/pretext-new`, `/pretext-review`, `/pretext-demo`, `/pretext-explain`. Audit existing code with the **pretext-reviewer** subagent.
