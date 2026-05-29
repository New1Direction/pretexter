# Virtualize a long list by precomputing item heights

**Problem:** A long feed or chat needs accurate per-item heights to compute scroll offsets and slice the visible window, but DOM measurement of thousands of off-screen items forces layout reflow and is too slow to do up front. Each item's height is variable because it depends on how its text wraps at the current column width.
**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun (the offset table is plain arithmetic and never touches the DOM).

**Minimal correct code:**
```ts
import { prepare, layout, measureLineStats, type PreparedText } from '@chenglou/pretext'

const BODY_FONT = '16px Inter' // must match the CSS `font` of the item text
const LINE_HEIGHT = 22 // must match the CSS `line-height` (px) of the item text
const ITEM_VERTICAL_PADDING = 16 // top + bottom padding/border around the text, in px
const ITEM_GAP = 8 // gap between items, in px

type Item = { id: string; text: string }

// Cold path: prepare() ONCE per item when its text first appears. Horizontal-only
// work (segmentation + canvas measurement). The handle is width-independent.
type PreparedItem = { id: string; prepared: PreparedText }

function prepareItems(items: readonly Item[]): PreparedItem[] {
  return items.map(item => ({ id: item.id, prepared: prepare(item.text, BODY_FONT) }))
}

// Hot path: rebuild the offset table on first layout AND on every width change.
// Pure arithmetic over the cached widths — no DOM, no canvas, no string work.
type OffsetTable = { tops: number[]; bottoms: number[]; totalHeight: number }

function buildOffsetTable(prepared: readonly PreparedItem[], contentWidth: number): OffsetTable {
  const tops = new Array<number>(prepared.length)
  const bottoms = new Array<number>(prepared.length)
  let y = 0
  for (let i = 0; i < prepared.length; i++) {
    const { lineCount } = layout(prepared[i]!.prepared, contentWidth, LINE_HEIGHT)
    // Empty/blank text returns lineCount 0; browsers still size a block to one
    // line, so clamp to keep at least one line's worth of height.
    const itemHeight = Math.max(1, lineCount) * LINE_HEIGHT + ITEM_VERTICAL_PADDING
    tops[i] = y
    bottoms[i] = y + itemHeight
    y += itemHeight + ITEM_GAP
  }
  return { tops, bottoms, totalHeight: prepared.length === 0 ? 0 : y - ITEM_GAP }
}

// Binary-search the visible window. `bottoms`/`tops` are monotonically increasing,
// so two bisections give [start, end) without scanning every item.
function findVisibleRange(
  table: OffsetTable,
  scrollTop: number,
  viewportHeight: number,
): { start: number; end: number } {
  const count = table.tops.length
  if (count === 0) return { start: 0, end: 0 }
  const minY = Math.max(0, scrollTop)
  const maxY = scrollTop + viewportHeight

  // First item whose bottom is past the top edge.
  let low = 0
  let high = count
  while (low < high) {
    const mid = (low + high) >> 1
    if (table.bottoms[mid]! > minY) high = mid
    else low = mid + 1
  }
  const start = low

  // First item whose top is at/below the bottom edge → exclusive end.
  low = start
  high = count
  while (low < high) {
    const mid = (low + high) >> 1
    if (table.tops[mid]! >= maxY) high = mid
    else low = mid + 1
  }
  return { start, end: low }
}

// If you only need the widest line (e.g. to shrink-wrap an item bubble rather
// than fill the column), measureLineStats() gives lineCount + maxLineWidth in
// one pass without allocating line strings. It needs prepareWithSegments().
//   const { lineCount, maxLineWidth } = measureLineStats(preparedWithSegments, contentWidth)

// --- Usage: prepare once, then on every scroll/resize ---
const preparedItems = prepareItems(items)
let table = buildOffsetTable(preparedItems, contentWidth)

// On scroll (table unchanged): slice and render only the visible window.
function onScroll(scrollTop: number, viewportHeight: number) {
  const { start, end } = findVisibleRange(table, scrollTop, viewportHeight)
  const spacerHeight = table.totalHeight
  for (let i = start; i < end; i++) {
    renderItemAt(preparedItems[i]!.id, table.tops[i]!) // absolute-position at top[i]
  }
  setSpacerHeight(spacerHeight) // keep the scrollbar correct
}

// On resize (width changed): rerun layout() only — never prepare() — then re-slice.
function onResize(contentWidth: number, scrollTop: number, viewportHeight: number) {
  table = buildOffsetTable(preparedItems, contentWidth)
  onScroll(scrollTop, viewportHeight)
}
```

**Why it's correct:**
- `prepare(item.text, BODY_FONT)` runs once per item on the cold path. It does the segmentation + canvas-measurement work and returns a width-independent `PreparedText` handle. The same handle is reused at every width, so widths are never re-measured (pitfall `rerun-prepare-on-resize`). `prepare()` is horizontal-only (pitfall `prepare-does-horizontal-only`).
- `layout(prepared, contentWidth, LINE_HEIGHT)` is the hot path: pure arithmetic over the cached segment widths — no DOM reads, no canvas calls, no string work — so rebuilding the entire offset table on resize is cheap. `lineHeight` is supplied here, at layout time, never to `prepare()`.
- `height = lineCount * lineHeight`, exactly what `layout()` returns. We add the item's own padding/border (`ITEM_VERTICAL_PADDING`) and stack with `ITEM_GAP` in our own arithmetic, since those are layout concerns outside the text box.
- `Math.max(1, lineCount) * LINE_HEIGHT` handles empty/blank items: `layout()` returns `lineCount: 0` for an empty string, but a real DOM block is still one line tall, so we clamp (pitfall `empty-string-height-clamp`).
- The offset table stores cumulative `tops`/`bottoms`, which are monotonic, so two bisections find `[start, end)` in O(log n) — no per-item scan and no measurement DOM nodes. This is the same offset-table + binary-search shape the markdown-chat demo uses in `buildConversationFrame` and `findVisibleRange`.
- `BODY_FONT` and `LINE_HEIGHT` are single constants shared with the CSS that renders the items. If the CSS `font`, `line-height`, or any `letter-spacing` drifts from these values, the predicted heights stop matching what the browser paints (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`). Use a named font, not `system-ui`, for accurate widths on macOS (pitfall `system-ui-unsafe`).
- `measureLineStats()` is the right tool only when you also want the widest line (`maxLineWidth`, e.g. to shrink-wrap a bubble); it requires `prepareWithSegments()`. For plain height-only virtualization, `prepare()` + `layout()` is enough and avoids the richer handle (pitfall `prepare-vs-preparewithsegments-misuse`).

**Grounded in:** reference/demos/markdown-chat.model.ts (`buildConversationFrame` builds a per-message offset table by accumulating `top`/`bottom`, `findVisibleRange` binary-searches the visible window, and `layoutBlockFrame` derives height as `lineCount * lineHeight` from `measureLineStats`/`measureRichInlineStats`); also reference/README.md "proper virtualization/occlusion without guesstimates" and the empty-string clamp note.

**Related pitfalls:** rerun-prepare-on-resize, empty-string-height-clamp, font-not-synced-to-css, lineheight-not-synced, letterspacing-not-synced, system-ui-unsafe, prepare-vs-preparewithsegments-misuse, prepare-does-horizontal-only
