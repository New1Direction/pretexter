# Shrink-wrap a chat bubble (or tag) to its tightest width

**Problem:** A chat bubble or tag is constrained to some `max-width`, but its text wraps before reaching that width, leaving dead horizontal space to the right of the shortest visual line. You want the bubble to size down to the tightest width that still produces the *same wrapped lines* — no extra reflow, no DOM probing.
**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun.

**Minimal correct code:**

```ts
import {
  prepareWithSegments,
  walkLineRanges,
  measureLineStats,
  layout,
} from '@chenglou/pretext'

const FONT = '15px "Helvetica Neue", Helvetica, Arial, sans-serif'
const LINE_HEIGHT = 20 // px — must match the bubble's CSS line-height
const PADDING_H = 12 // px of horizontal padding on EACH side of the bubble

// Cold path: once per message, when it first appears.
const prepared = prepareWithSegments('Sounds good — see you at the cafe at 3?', FONT)

// `contentMaxWidth` is the bubble's max-width MINUS its left+right padding,
// i.e. the width actually available to the text box.
function shrinkWrapBubbleWidth(contentMaxWidth: number): number {
  // 1. How many lines does CSS produce at the real max width, and how wide is
  //    the widest of those lines? That widest line is already the tightest
  //    width that keeps the CURRENT wrap — but only if no shorter line could
  //    have absorbed a word at a narrower width.
  const { lineCount, maxLineWidth } = measureLineStats(prepared, contentMaxWidth)

  // Single-line bubbles can't get tighter than their one line.
  if (lineCount <= 1) {
    return Math.ceil(maxLineWidth) + PADDING_H * 2
  }

  // 2. Binary-search the smallest width that still wraps into `lineCount` lines.
  //    layout() is pure arithmetic, so this loop is cheap — no DOM, no canvas.
  let lo = 1
  let hi = Math.max(1, Math.ceil(contentMaxWidth))
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midLineCount = layout(prepared, mid, LINE_HEIGHT).lineCount
    if (midLineCount <= lineCount) {
      hi = mid
    } else {
      lo = mid + 1
    }
  }

  // 3. At that tightest width `lo`, read the widest actual line. THAT width is
  //    the shrink-wrap content width. (walkLineRanges builds no strings.)
  let tightMaxLineWidth = 0
  walkLineRanges(prepared, lo, line => {
    if (line.width > tightMaxLineWidth) tightMaxLineWidth = line.width
  })

  return Math.ceil(tightMaxLineWidth) + PADDING_H * 2
}

const bubbleCssWidth = shrinkWrapBubbleWidth(280) // e.g. 0.8 * chat column - padding
// DOM/React:   <div style={{ width: bubbleCssWidth, padding: '8px 12px' }}>…</div>
// Canvas/SVG:  draw a rounded rect of width `bubbleCssWidth`, text inset by PADDING_H.
```

**Why it's correct:**

- `prepareWithSegments(text, FONT)` runs the one-time horizontal-only measurement pass (segment, glue, canvas `measureText`, cache) and returns the richer handle that the stats/range walkers require. It is called *once* per message (cold path); every width probe below reuses it. `prepare()` would not work here because `walkLineRanges()` / `measureLineStats()` need the segment-bearing handle — see pitfall `prepare-vs-preparewithsegments-misuse`.
- `measureLineStats(prepared, contentMaxWidth)` returns `{ lineCount, maxLineWidth }` for the bubble's real constraint without allocating any line strings. `maxLineWidth` is "the widest wrapped line", which is exactly the intrinsic shrink-wrap width *for the wrap that already exists*. This is the cheapest way to read both the line count and the widest line in one pass.
- The binary search drives `layout(prepared, mid, LINE_HEIGHT)` — pure arithmetic over cached widths, no DOM and no canvas — to find the smallest `maxWidth` that still yields `lineCount` lines. Without this step, simply trimming to `maxLineWidth` can leave slack: a narrower box may let a word from a long line slip onto a short line below, keeping the same line count but a tighter envelope. Searching down to `lo` finds that tightest box.
- `walkLineRanges(prepared, lo, line => …)` re-walks the lines at the found width and reports each line's measured `width` (and cursors) without building strings, so we can take the true widest line at the tight width. `walkLineRanges` is the rich-path batch range API and is the supported way to do shrinkwrap/aggregate work — it shares `layout()`'s break semantics, so its widths agree with what the resize hot path would compute.
- `LINE_HEIGHT` is supplied at `layout()` time, never to `prepareWithSegments()`, because preparation is horizontal-only (pitfall `prepare-does-horizontal-only`). The height of the bubble follows separately as `lineCount * LINE_HEIGHT` (clamp empty text with `Math.max(1, lineCount)` if you size empty bubbles to one line — pitfall `empty-string-height-clamp`).
- `FONT` and `LINE_HEIGHT` must be the exact font shorthand and `line-height` the bubble renders with, or the wrap and the widths drift from what the browser paints (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`). Use a named font, not `system-ui` (pitfall `system-ui-unsafe`). On resize, re-run only the width probes (`measureLineStats` / `layout` / `walkLineRanges`) on the same `prepared`; never re-`prepareWithSegments()` the same text (pitfall `rerun-prepare-on-resize`).
- `Math.ceil(...) + PADDING_H * 2` converts the text-box content width into the bubble's outer CSS width, accounting for both horizontal paddings. Keep `PADDING_H` in sync with the bubble's actual CSS padding.

**Grounded in:** `reference/demos/bubbles-shared.ts` (`collectWrapMetrics` → `walkLineRanges`, `findTightWrapMetrics` → binary search over `layout().lineCount`, `computeBubbleRender` → padding/CSS-width assembly). README "shrink wrap" example also drives `walkLineRanges` to take the widest line.

**Related pitfalls:** `prepare-vs-preparewithsegments-misuse`, `prepare-does-horizontal-only`, `lineheight-not-synced`, `font-not-synced-to-css`, `system-ui-unsafe`, `rerun-prepare-on-resize`, `empty-string-height-clamp`.
