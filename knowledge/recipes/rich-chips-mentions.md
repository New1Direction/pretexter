# Flow rich inline text with atomic chips, mentions, and code spans

**Problem:** You have a single run of inline text that mixes fonts — body copy, a monospace code span, a bold link — and atomic pills like `@maya` mentions or status chips that must never break across a line. You want browser-like `white-space: normal` wrapping, including collapsing the whitespace at the boundary between two items, without ever reflowing the DOM and without hand-rolling cross-item space measurement.
**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun.

**Minimal correct code:**

```ts
import {
  prepareRichInline,
  walkRichInlineLineRanges,
  materializeRichInlineLineRange,
  measureRichInlineStats,
  type RichInlineItem,
} from '@chenglou/pretext/rich-inline'

// Fonts are canvas font shorthands; keep each in sync with the CSS that renders
// that span. Use named fonts, never `system-ui`.
const BODY_FONT = '500 17px "Helvetica Neue", Helvetica, Arial, sans-serif'
const LINK_FONT = '600 17px "Helvetica Neue", Helvetica, Arial, sans-serif'
const CODE_FONT = '600 14px "SF Mono", ui-monospace, Menlo, Monaco, monospace'
const CHIP_FONT = '700 12px "Helvetica Neue", Helvetica, Arial, sans-serif'

// Vertical metrics live entirely in userland — the rich-inline helper is
// horizontal-only and never sees lineHeight.
const LINE_HEIGHT = 34 // px, must match the rendered CSS line-height
const LAST_LINE_BLOCK_HEIGHT = 24 // px the final line occupies in the block box
const CHIP_CHROME_WIDTH = 22 // px of pill padding + border, both sides, per chip
const CODE_CHROME_WIDTH = 14 // px of code-span padding, both sides

// One className per source item, so each materialized fragment can find its
// style by `fragment.itemIndex`.
const classNames = [
  'frag frag--body',
  'frag chip chip--mention',
  'frag frag--body',
  'frag frag--code',
  'frag frag--body',
  'frag chip chip--status',
  'frag frag--body',
]

// Author text keeps its boundary spaces; the compiler owns the collapse. Chips
// carry no surrounding spaces and are marked atomic with break: 'never'.
const items: RichInlineItem[] = [
  { text: 'Ship ', font: BODY_FONT },
  { text: '@maya', font: CHIP_FONT, break: 'never', extraWidth: CHIP_CHROME_WIDTH },
  { text: "'s ", font: BODY_FONT },
  { text: 'rich-note', font: CODE_FONT, extraWidth: CODE_CHROME_WIDTH },
  { text: ' card once it lands. Status ', font: BODY_FONT },
  { text: 'blocked', font: CHIP_FONT, break: 'never', extraWidth: CHIP_CHROME_WIDTH },
  { text: ' is cleared.', font: BODY_FONT },
]

// Cold path: prepare ONCE per content. The compiler trims/collapses boundary
// whitespace, measures each item's natural width, and caches it.
const prepared = prepareRichInline(items)

// Hot path: re-run only this on resize. `bodyWidth` is the text box width,
// i.e. the container width minus its own horizontal padding.
function layoutNote(bodyWidth: number) {
  // (a) Cheap stats first — no fragment strings allocated. Useful for a height
  //     estimate or a shrinkwrap probe before you commit to rendering.
  const { lineCount } = measureRichInlineStats(prepared, bodyWidth)
  const blockHeight =
    lineCount === 0
      ? LAST_LINE_BLOCK_HEIGHT
      : (lineCount - 1) * LINE_HEIGHT + LAST_LINE_BLOCK_HEIGHT

  // (b) Walk ranges, then materialize only the lines you will actually render.
  const lines: Array<{ className: string; leadingGap: number; text: string }[]> = []
  walkRichInlineLineRanges(prepared, bodyWidth, range => {
    const line = materializeRichInlineLineRange(prepared, range)
    lines.push(
      line.fragments.map(fragment => ({
        className: classNames[fragment.itemIndex]!,
        leadingGap: fragment.gapBefore, // px of collapsed space to inset before this fragment
        text: fragment.text,
      })),
    )
  })

  return { lineCount, blockHeight, lines }
}

const { lines, blockHeight } = layoutNote(516)
// DOM/React: render each line as a row; each fragment is a <span class={className}>
//   with marginLeft: leadingGap. Chips/code spans style their own padding/border
//   in CSS — that visual chrome is exactly the extraWidth you reserved above.
// Canvas/SVG: x advances by fragment.gapBefore + fragment.occupiedWidth per fragment;
//   draw the pill background using extraWidth, then fillText the label inset by half of it.
```

**Why it's correct:**

- `prepareRichInline(items)` takes a single array of `RichInlineItem`. Each item carries its own `font` (canvas shorthand) plus optional `letterSpacing`, `break`, and `extraWidth` — there is no shared font; optional paragraph options control whitespace and word breaking, because the whole point is mixing fonts within one inline run. It is called *once* (cold path): the compiler trims leading/trailing collapsible whitespace, measures each surviving item's natural width via canvas, and caches it. Every width below reuses this handle; re-preparing the same items on resize would defeat the precomputation (pitfall `rerun-prepare-on-resize`).
- Boundary whitespace collapse is owned by the compiler, not by you. The author text keeps its spaces (`'Ship '`, `"'s "`, `' card once it lands. Status '`), and `prepareRichInline` turns the space between two items into a single collapsed gap. At materialize time that gap surfaces as `fragment.gapBefore` (px) on the *following* fragment, and the helper drops it when a fragment lands first on a line — exactly like browser `white-space: normal`. You render that gap as a leading margin/inset; you never re-measure a space yourself.
- Chips and mentions use `break: 'never'`, which keeps the item atomic: the walker places the whole pill on the current line or wraps the entire pill to the next, never splitting `@maya` mid-grapheme. Their visual padding and border are *not* text, so they are declared as `extraWidth: CHIP_CHROME_WIDTH` — caller-owned horizontal chrome the walker reserves but never tries to draw or measure as glyphs. The code span uses the same `extraWidth` mechanism for its inline-code padding while staying breakable (`break` defaults to `'normal'`).
- `measureRichInlineStats(prepared, bodyWidth)` returns `{ lineCount, maxLineWidth }` without allocating any fragment strings — the cheap path for a height estimate or a shrinkwrap probe. `lineHeight` is never passed here (or anywhere in this API): the rich-inline helper is horizontal-only, so you derive vertical metrics in userland (pitfall `prepare-does-horizontal-only`). The block height follows as `(lineCount - 1) * LINE_HEIGHT + LAST_LINE_BLOCK_HEIGHT`, clamping the empty case to one block (pitfall `empty-string-height-clamp`).
- `walkRichInlineLineRanges(prepared, bodyWidth, onLine)` streams one `RichInlineLineRange` per line — fragment *ownership and cursors only*, no text strings — and `materializeRichInlineLineRange(prepared, range)` turns one range back into a `RichInlineLine` whose `fragments[]` carry the actual `text`, `gapBefore`, `occupiedWidth`, and UTF-16 source offsets (`sourceStart`, `sourceEnd`). Splitting "walk" from "materialize" lets you probe widths or virtualize first and only pay for strings on lines you render; calling `materializeRichInlineLineRange` for every line in a hot resize loop when you only needed the count is the waste to avoid (pitfall `materialize-in-hot-loop`).
- Each fragment's `itemIndex` maps back into the original `items` array, which is how `classNames[fragment.itemIndex]` recovers the right style for a fragment — including for items that wrapped across multiple lines and therefore appear as multiple fragments.
- Every `font` must be the exact canvas shorthand the corresponding CSS span renders with, including weight (e.g. `'700 12px …'`), or the wrap and widths drift from what the browser paints (pitfall `font-not-synced-to-css`); for variable fonts the active axis must be reflected in that string (pitfall `variable-font-axis-not-in-font-string`). Use named fonts, never `system-ui` (pitfall `system-ui-unsafe`). `LINE_HEIGHT` must match the rendered CSS `line-height` (pitfall `lineheight-not-synced`), and any per-item `letterSpacing` must match its CSS `letter-spacing` (pitfall `letterspacing-not-synced`). On resize, re-run only `layoutNote` (the stats/walk/materialize calls) on the same `prepared`.
- Runtime requires `Intl.Segmenter` and Canvas 2D `measureText`; on a runtime missing `Intl.Segmenter` this will not work (pitfall `missing-intl-segmenter`).

**Grounded in:** `reference/demos/rich-note.model.ts` (`prepareRichInlineNote` → `prepareRichInline` with chips as `break: 'never'` + `extraWidth: CHIP_CHROME_WIDTH` and code spans with `extraWidth`; `layoutRichInlineItems` → `walkRichInlineLineRanges` + `materializeRichInlineLineRange`, mapping `fragment.itemIndex` to a className and `fragment.gapBefore` to a leading gap; `layoutRichNote` → `(lineCount - 1) * LINE_HEIGHT + LAST_LINE_BLOCK_HEIGHT`). README `@chenglou/pretext/rich-inline` example for the same prepare/walk/materialize shape; `measureRichInlineStats` semantics from `reference/src/rich-inline.ts`.

**Related pitfalls:** `prepare-does-horizontal-only`, `materialize-in-hot-loop`, `rerun-prepare-on-resize`, `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`, `letterspacing-not-synced`, `lineheight-not-synced`, `system-ui-unsafe`, `empty-string-height-clamp`, `missing-intl-segmenter`.

### Version 1.x additions

Use `{ width }` for a non-text inline box. The `gapItemIndex` identifies which item owns the collapsed gap; render it with that item's style. Do not read line cursors as raw offsets. Block height depends on the tallest item on each line; fixed line heights require controlling item metrics. See the upstream README for rich-inline padding and bidi limitations.
