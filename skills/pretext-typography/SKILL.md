---
name: pretext-typography
description: Use when text should look considered, not merely wrapped — balanced ragged-right headlines and pull-quotes (text-wrap: balance), shrink-to-fit chat bubbles / captions hugging their text, optical container sizing, justification quality and when NOT to justify, vertical rhythm and baseline grids, widow/orphan nudging, masonry packing by measured height, multi-column editorial flow around drop caps and floats, variable-font type art — via @chenglou/pretext measure-many / render-once.
---

# pretext-typography — making measurements beautiful

Pretext hands you exact line counts, line widths, cursors, and block heights for
free. Those are raw material, not typography. This skill is how you *spend* those
cheap measurements to get output that reads as considered: balanced rags,
shrink-wrapped bubbles, even vertical rhythm, headlines fit to the inch, masonry
that never overlaps, editorial flow around obstacles, variable-font art.

The whole discipline rests on one fact: `prepare()` / `prepareWithSegments()`
measure once (cold), and every `layout*` / `walk*` / `measure*` call after is
pure arithmetic over cached widths. So you can **probe many candidate widths and
render the prettiest one** — *measure a lot, materialize once.*

Full treatment, with mechanisms grounded in the demos:
[../../knowledge/typography.md](../../knowledge/typography.md).
API spine: [../../knowledge/api.md](../../knowledge/api.md).

## Decision aid

| Want | Mechanism | Recipe |
| --- | --- | --- |
| Even ragged-right rag / `text-wrap: balance` | binary-search narrowest `maxWidth` keeping the same `lineCount` (via `layout`/`walkLineRanges`), then one `layoutWithLines` | [balanced-text](../../knowledge/recipes/balanced-text.md) |
| Bubble/caption hugging its text on every line | `measureLineStats(prepared, maxWidth).maxLineWidth` + padding | [shrinkwrap-bubble](../../knowledge/recipes/shrinkwrap-bubble.md) |
| Intrinsic width of never-wrap content | `measureNaturalWidth(prepared)` | [shrinkwrap-bubble](../../knowledge/recipes/shrinkwrap-bubble.md) |
| Headline as large as fits, no split words | binary-search font size; reject `line.end.graphemeIndex !== 0` | typography.md · *Adaptive headline fitting* |
| Shortest-column packing | `layout(prepared, w, lh).height` per card | [masonry](../../knowledge/recipes/masonry.md) |
| Columns flowing around drop caps / quotes / floats | `layoutNextLine` / `layoutNextLineRange` per band, carry the `end` cursor | [canvas-editorial](../../knowledge/recipes/canvas-editorial.md), [float-aware-flow](../../knowledge/recipes/float-aware-flow.md) |
| Justified column | pretext gives each line's `text` + `width`; you count spaces in `line.text` and measure words (`measureNaturalWidth`) to distribute slack | typography.md · *Justification quality* |
| Variable-font / per-glyph type art | weight/style in the `font` string; measure each glyph via `measureNaturalWidth(prepareWithSegments(ch, font))` | typography.md · *Variable-font typographic art* |

**Justify only narrow editorial columns** where you can afford the quality
machinery. For app text and short UI strings, ragged-right is the right default.
Never justify a paragraph's last line, very short lines, or lines that would open
rivers — see typography.md · *when not to justify*.

## Pitfalls that wreck artistic output

Detail in [../../knowledge/pitfalls.md](../../knowledge/pitfalls.md).

- **`materialize-in-hot-loop`** — never call `layoutWithLines` / `materialize*`
  inside a width or size search. Probe with `layout`, `walkLineRanges`,
  `measureLineStats`; materialize once at the chosen value.
- **`lineheight-not-synced`** — vertical rhythm *is* one `lineHeight` used as the
  `layout()` arg, the `y` step, and the CSS `line-height` (in px). A unitless CSS
  `line-height` must be resolved to px first or the grid drifts.
- **`font-not-synced-to-css`** / **`system-ui-unsafe`** — measure with the exact
  canvas `font` shorthand the CSS paints, and use a named family (`Inter`,
  `"Helvetica Neue"`, `Georgia`); `system-ui` resolves differently in canvas vs DOM.
- **`variable-font-axis-not-in-font-string`** — an axis only counts when it is in
  the `font` shorthand (most reliably weight, e.g. `'700 24px Inter'`).
  `font-variation-settings` / `font-optical-sizing` are not modeled.
- **`prepare-does-horizontal-only`** — `lineHeight` is never a `prepare()` input;
  it enters at `layout()` time. Probe widths against one handle, fold in
  `lineHeight` only when computing height.
- **`empty-string-height-clamp`** — `layout('', w, lh)` is `{ lineCount: 0,
  height: 0 }`; clamp with `Math.max(1, lineCount) * lineHeight` if an empty block
  should still occupy one line.

## Balanced rag — search width, render once

```ts
import { layout, layoutWithLines, walkLineRanges, prepareWithSegments } from '@chenglou/pretext'

const LINE_HEIGHT = 20 // also the element's CSS line-height: 20px
const prepared = prepareWithSegments('A short balanced message that should not dangle.', '15px "Helvetica Neue"')

// Natural line count at the container's max width.
const target = walkLineRanges(prepared, 320, () => {})

// Narrowest width that still produces that same count — tightest, most even rag.
let lo = 1, hi = 320
while (lo < hi) {
  const mid = Math.floor((lo + hi) / 2)
  if (layout(prepared, mid, LINE_HEIGHT).lineCount <= target) hi = mid // probe is pure arithmetic
  else lo = mid + 1
}

const { lines } = layoutWithLines(prepared, lo, LINE_HEIGHT) // materialize exactly once
```

## Shrink-to-fit bubble — tightest box per wrap

```ts
import { measureLineStats, prepareWithSegments } from '@chenglou/pretext'

const PADDING_H = 12
const prepared = prepareWithSegments('Sounds good — see you at 6.', '15px "Helvetica Neue"')
const { maxLineWidth } = measureLineStats(prepared, 320) // 320 = max allowed content width
const bubbleContentWidth = Math.ceil(maxLineWidth) + PADDING_H * 2 // hugs the widest wrapped line
```

`measureLineStats(..., maxWidth)` reports the widest *wrapped* line under your cap;
`measureNaturalWidth(...)` reports the widest *unbreakable* line (cap ignored).
Use the first to shrink-wrap, the second to ask "will this ever wrap?".

## Related skills

- **pretext-measure** — height / line-count via `prepare` + `layout` (the cheap handle behind masonry).
- **pretext-manual-layout** — line/cursor/range APIs that power balanced rag, headline fitting, and editorial flow.
- **pretext-rich-inline** — mentions, chips, and code spans inside editorial flow (`@chenglou/pretext/rich-inline`).
- **pretext-i18n** — RTL, CJK `keep-all`, and `setLocale` segmentation for typography across scripts.
- **pretext** — the hub skill that routes among these.

Run `/pretext-review` (subagent `pretext-reviewer`) to audit layout code against these pitfalls.
