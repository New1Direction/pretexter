---
name: pretext-rich-inline
description: Use when laying out one run of mixed-font inline text — body copy plus code spans, @mentions, hashtags, status chips, or atomic pills that must not break mid-token — with browser-like white-space:normal wrapping and collapsed inter-item spaces, no DOM reflow. Covers @chenglou/pretext/rich-inline (prepareRichInline, walkRichInlineLineRanges, materializeRichInlineLineRange, measureRichInlineStats, layoutNextRichInlineLineRange), break:'never' chips, extraWidth pill chrome, gapBefore collapse.
---

# pretext-rich-inline

The narrow helper in `@chenglou/pretext/rich-inline` for **one flat run of styled inline text** under `white-space: normal`: body copy, a monospace code span, a bold link, plus atomic pills like `@maya` mentions or status chips. It owns the two things rich-inline demos kept hand-rolling: cross-item **boundary-whitespace collapse** and **atomic** (unbreakable) items with caller-owned chrome width.

Full signatures and types live in [../../knowledge/api.md](../../knowledge/api.md) (Rich inline flow). This skill routes; don't re-derive the API.

## Intentional narrowness — know what this is NOT

This is deliberately not a CSS inline-formatting engine. It models exactly:
- a **flat array** of `RichInlineItem`, not a nested markup tree;
- `white-space: normal` **only** (no `pre-wrap`, no hard breaks here — that's core `prepare` with `{ whiteSpace: 'pre-wrap' }`);
- **horizontal-only** flow — there is no `lineHeight` anywhere in this API; you derive vertical metrics in userland (pitfall `prepare-does-horizontal-only`).

If you need a single uniform font and just height/lines, use **pretext-measure**. For manual line rendering of one font, use **pretext-manual-layout**.

## RichInlineItem and the two knobs

```ts
type RichInlineItem = {
  text: string             // raw author text, INCLUDING leading/trailing collapsible spaces
  font: string             // canvas font shorthand for THIS item, e.g. '700 12px Inter'
  letterSpacing?: number   // px, must match this span's CSS letter-spacing (default 0)
  break?: 'normal' | 'never' // 'never' = atomic chip/mention/pill (default 'normal')
  extraWidth?: number      // px of caller-owned chrome (pill padding + border) (default 0)
}
```

- Each item carries **its own font** (and optional `letterSpacing`) — that's the whole point of a mixed-font run. There is no shared options object; `prepareRichInline` prepares each item internally.
- `break: 'never'` keeps the item whole: the walker places the entire pill on the current line or wraps the whole pill to the next — `@maya` never splits mid-grapheme.
- `extraWidth` is reserved horizontal space for chrome that is **not text** (pill padding + border). The walker reserves it but never draws or measures it as glyphs; you draw it in CSS/Canvas yourself.

## Decision aid — which call

- Cheap height estimate / shrink-wrap probe → `measureRichInlineStats` (no fragment strings).
- Render every line → `walkRichInlineLineRanges`, then `materializeRichInlineLineRange` per line.
- Variable-width or streaming / virtualized rows → `layoutNextRichInlineLineRange` (pass the previous line's `end` as the next `start`; omit `start` for line 0).

Always **walk/measure first, materialize only the lines you render** (pitfall `materialize-in-hot-loop`).

## Boundary whitespace and gapBefore

Author text keeps its spaces (`'Ship '`, `"'s "`); `prepareRichInline` collapses the space between two items into a single gap. Items that are only whitespace after trimming contribute **just a pending gap, no fragment**. At materialize time that gap surfaces as `fragment.gapBefore` (px) on the *following* fragment, and is dropped when a fragment lands first on a line — exactly like browser `white-space: normal`. Render it as a leading margin/inset; never re-measure a space yourself.

Each `fragment.itemIndex` maps back into your original `items` array — that's how you recover the right style (className/colour) for a fragment, even when an item wrapped into several fragments.

## Minimal verified snippet

```ts
import {
  prepareRichInline,
  walkRichInlineLineRanges,
  materializeRichInlineLineRange,
  measureRichInlineStats,
  type RichInlineItem,
} from '@chenglou/pretext/rich-inline'

// Each font is the exact canvas shorthand the matching CSS span renders with.
// Use named fonts, never system-ui.
const BODY = '500 17px Inter'
const CHIP = '700 12px Inter'
const CODE = '600 14px "SF Mono", ui-monospace, monospace'

const LINE_HEIGHT = 34 // px, must match the rendered CSS line-height
const CHIP_CHROME = 22 // px pill padding + border, both sides
const CODE_CHROME = 14 // px inline-code padding, both sides

const items: RichInlineItem[] = [
  { text: 'Ship ', font: BODY },
  { text: '@maya', font: CHIP, break: 'never', extraWidth: CHIP_CHROME }, // atomic
  { text: "'s ", font: BODY },
  { text: 'rich-note', font: CODE, extraWidth: CODE_CHROME },             // breakable, padded
  { text: ' once ', font: BODY },
  { text: 'blocked', font: CHIP, break: 'never', extraWidth: CHIP_CHROME },
  { text: ' clears.', font: BODY },
]

// Cold path: prepare ONCE per content. Re-preparing on resize defeats it.
const prepared = prepareRichInline(items)

// Hot path: re-run only this on resize. bodyWidth = container minus its padding.
function layoutNote(bodyWidth: number) {
  const { lineCount } = measureRichInlineStats(prepared, bodyWidth) // no strings
  const blockHeight = Math.max(1, lineCount) * LINE_HEIGHT          // clamp empty case

  const rows: Array<{ gap: number; text: string; itemIndex: number }[]> = []
  walkRichInlineLineRanges(prepared, bodyWidth, range => {
    const line = materializeRichInlineLineRange(prepared, range)
    rows.push(
      line.fragments.map(f => ({
        gap: f.gapBefore,        // px inset before this fragment (collapsed space)
        text: f.text,
        itemIndex: f.itemIndex,  // index back into `items` to recover this span's style
      })),
    )
  })
  return { lineCount, blockHeight, rows }
}
```

Streaming / variable-width variant:

```ts
import { layoutNextRichInlineLineRange, materializeRichInlineLineRange } from '@chenglou/pretext/rich-inline'

let cursor // omit on the first call; defaults to { itemIndex: 0, segmentIndex: 0, graphemeIndex: 0 }
while (true) {
  const range = layoutNextRichInlineLineRange(prepared, widthForThisRow(), cursor)
  if (range === null) break
  const line = materializeRichInlineLineRange(prepared, range)
  // render line.fragments at this row, advancing x by f.gapBefore + f.occupiedWidth
  cursor = range.end
}
```

`occupiedWidth` is text width **plus** that item's `extraWidth`; for Canvas/SVG, advance x by `gapBefore + occupiedWidth` per fragment and draw the pill background using `extraWidth`.

## Most relevant pitfalls

See [../../knowledge/pitfalls.md](../../knowledge/pitfalls.md):

- `prepare-does-horizontal-only` — this API has no `lineHeight`; derive vertical metrics in userland.
- `rerun-prepare-on-resize` — call `prepareRichInline` once; on resize re-run only stats/walk/materialize on the same handle.
- `materialize-in-hot-loop` — probe with `measureRichInlineStats` / walk ranges; materialize only rendered lines.
- `font-not-synced-to-css` — every item's `font` must be the exact shorthand (incl. weight) its CSS span renders with.
- `letterspacing-not-synced` — per-item `letterSpacing` must match that span's CSS `letter-spacing`.
- `system-ui-unsafe` — use named families, never `system-ui`. Also `variable-font-axis-not-in-font-string`, `missing-intl-segmenter`, `empty-string-height-clamp`.

## Recipe

- [../../knowledge/recipes/rich-chips-mentions.md](../../knowledge/recipes/rich-chips-mentions.md) — full DOM/Canvas/SVG/server walkthrough: chips as `break: 'never'` + `extraWidth`, code spans with `extraWidth`, `gapBefore` as a leading inset, `itemIndex` → className.

## Related skills

**pretext** (hub) · **pretext-measure** (uniform-font height/lines) · **pretext-manual-layout** (single-font line rendering, ranges, cursors) · **pretext-typography** (artistic correctness) · **pretext-i18n** (segmentation, RTL, CJK). Review with **/pretext-review** or **pretext-reviewer**.

## Pretext 1.x contract

Pass optional paragraph options to prepareRichInline(items, options); inline boxes use { width }. Materialized fragments use sourceStart/sourceEnd for UTF-16 offsets, and gapItemIndex identifies the font owning a collapsed space. Do not treat rich-inline cursors as raw string offsets. See the pinned upstream API for vertical metrics and padding caveats.
