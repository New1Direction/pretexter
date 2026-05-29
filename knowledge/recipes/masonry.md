# Masonry / shortest-column packing with pretext heights

**Problem:** A masonry grid places each item into whichever column is currently shortest, so it needs every item's pixel height *before* it commits a position. Measuring those heights with the DOM (`offsetHeight` per card) forces a reflow per card and thrashes on resize. Pretext gives you each card's height as pure arithmetic, so the whole pack — including the recompute on every resize — touches no DOM during measurement.

**Target(s):** DOM/React.

**Minimal correct code:**
```ts
import { prepare, layout, type PreparedText } from '@chenglou/pretext'

// Keep these in sync with the .card CSS that actually renders the text.
const font = '15px "Helvetica Neue", Helvetica, Arial, sans-serif'
const lineHeight = 22
const cardPadding = 16
const gap = 12

type Card = { text: string; prepared: PreparedText }
type PositionedCard = { cardIndex: number; x: number; y: number; h: number }

// 1. Cold path: prepare() each card's text ONCE. Width-independent, horizontal-only.
const cards: Card[] = texts.map(text => ({ text, prepared: prepare(text, font) }))

// 2. Hot path: recompute the pack on first paint and on every resize.
//    Only layout() runs here — no prepare(), no DOM measurement.
function computeLayout(colCount: number, colWidth: number, offsetLeft: number): {
  positionedCards: PositionedCard[]
  contentHeight: number
} {
  const textWidth = colWidth - cardPadding * 2

  // Running height per column; seed with the top gap.
  const colHeights = new Float64Array(colCount)
  for (let c = 0; c < colCount; c++) colHeights[c] = gap

  const positionedCards: PositionedCard[] = []
  for (let i = 0; i < cards.length; i++) {
    // Pick the shortest column.
    let shortest = 0
    for (let c = 1; c < colCount; c++) {
      if (colHeights[c]! < colHeights[shortest]!) shortest = c
    }

    // The one measurement: pure arithmetic over cached widths.
    const { height } = layout(cards[i]!.prepared, textWidth, lineHeight)
    const totalH = height + cardPadding * 2

    positionedCards.push({
      cardIndex: i,
      x: offsetLeft + shortest * (colWidth + gap),
      y: colHeights[shortest]!,
      h: totalH,
    })
    colHeights[shortest]! += totalH + gap
  }

  let contentHeight = 0
  for (let c = 0; c < colCount; c++) {
    if (colHeights[c]! > contentHeight) contentHeight = colHeights[c]!
  }
  return { positionedCards, contentHeight }
}
```

**Why it's correct:**
- `prepare(text, font)` runs once per card up front (the `.map` is the cold path) and returns a width-independent `PreparedText`. The same handle is reused for every column width the grid ever uses, so reflowing the grid never re-segments or re-measures any glyph. Rerunning `prepare()` inside `computeLayout` would defeat its precomputation — see pitfall `rerun-prepare-on-resize`.
- `prepare()` does horizontal-only work; `lineHeight` is *not* passed to it. It is supplied at `layout()` time, `layout(prepared, textWidth, lineHeight)`, exactly where the height is needed (pitfall `prepare-does-horizontal-only`, `lineheight-not-synced`).
- `layout(prepared, maxWidth, lineHeight)` returns `{ lineCount, height }` where `height === lineCount * lineHeight`. That `height` is the entire reason masonry works without the DOM: the shortest-column greedy pack needs each card's final height before placing it, and `layout()` produces it with pure arithmetic — no canvas calls, no DOM reads, no allocations. This is the per-card "measure" the algorithm pivots on.
- The `maxWidth` handed to `layout()` is `colWidth - cardPadding * 2`, i.e. the text content box, not the card box. The padding is added back as `cardPadding * 2` to get `totalH`. Keep `font`, `lineHeight`, and `cardPadding` identical to the CSS that renders `.card`, or the measured height will not match the painted height (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`).
- Resize cost stays cheap because only `computeLayout` (i.e. only `layout()`) reruns; the prepared handles are untouched. Read the viewport width once per frame and pass the derived `colCount` / `colWidth` in, rather than measuring any card node.
- Use a named font (`"Helvetica Neue"` etc.). `system-ui` resolves to different optical variants in canvas vs. DOM on macOS and will desync heights (pitfall `system-ui-unsafe`).
- If any card text can be empty, note that `layout('')` yields `{ lineCount: 0, height: 0 }`; clamp with `Math.max(1, lineCount) * lineHeight` if you want an empty card to still occupy one line like the browser would (pitfall `empty-string-height-clamp`).

**Grounded in:** reference/demos/masonry/index.ts

**Related pitfalls:** rerun-prepare-on-resize, prepare-does-horizontal-only, lineheight-not-synced, font-not-synced-to-css, system-ui-unsafe, empty-string-height-clamp
