# Balanced (Even-Length) Lines for Headings & Quotes

**Problem:** A heading or pull-quote wrapped at the full container width often leaves a short, lonely last line ("orphan/runt"). You want the *same number of lines*, but distributed across a narrower width so the lines come out more evenly. This is `text-wrap: balance` done at measurement time, with no DOM reflow.

**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun.

**Minimal correct code:**
```ts
import {
  prepareWithSegments,
  walkLineRanges,
  layoutWithLines,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

// Cold path: prepare ONCE per text + font + options. Horizontal-only work.
const prepared = prepareWithSegments(
  'The quick brown fox jumps over the lazy dog',
  '600 28px Inter', // keep in sync with the heading's CSS font shorthand
)

const LINE_HEIGHT = 36 // keep in sync with the heading's CSS line-height (px)

// Count lines at a given max width WITHOUT building any line strings.
// walkLineRanges returns the line count; onLine fires once per line.
function countLines(p: PreparedTextWithSegments, maxWidth: number): number {
  return walkLineRanges(p, maxWidth, () => {})
}

// Find the narrowest integer width that still wraps to the SAME line count
// as the full container width. Pure arithmetic — safe to run many times.
function balancedWidth(p: PreparedTextWithSegments, containerWidth: number): number {
  const targetLineCount = countLines(p, containerWidth)
  let lo = 1
  let hi = Math.max(1, Math.ceil(containerWidth))
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (countLines(p, mid) <= targetLineCount) {
      hi = mid // mid still fits in targetLineCount lines — try narrower
    } else {
      lo = mid + 1 // mid forces an extra line — widen
    }
  }
  return lo
}

// Hot path on resize: re-measure at the container width, derive the balance width.
const containerWidth = 640
const width = balancedWidth(prepared, containerWidth)

// Materialize the chosen layout ONCE, after the search has settled.
const { lines, lineCount, height } = layoutWithLines(prepared, width, LINE_HEIGHT)

// `width` is the box you size the heading to; `lines`/`height` describe its flow.
// DOM: set the heading's max-width to `width` and let CSS wrap identically.
// Canvas/SVG: render each line yourself.
for (let i = 0; i < lines.length; i++) {
  // ctx.fillText(lines[i].text, 0, i * LINE_HEIGHT)
}
```

**Why it's correct:**
- `prepareWithSegments()` runs the one-time horizontal pass (normalize, segment, measure via canvas) and returns the rich `PreparedTextWithSegments` handle that the range/line APIs need. It is the cold path: call it once per `(text, font, options)` and reuse it across every width probe and every resize (see pitfall `rerun-prepare-on-resize`).
- `walkLineRanges(prepared, maxWidth, onLine)` returns the line count directly and fires `onLine` per line. The search ignores the per-line ranges and reads only the return value, so the empty `() => {}` callback allocates and builds nothing — no line text strings, no extra arrays. This makes each probe cheap enough to call O(log width) times per balance.
- The binary search shrinks `maxWidth` while the line count stays `<= targetLineCount`. Because `walkLineRanges` shares `layout()`'s exact break semantics, the narrowest width that holds the original line count packs the words as tightly as possible without spilling onto an extra line — which is what makes the lines look balanced. This is the "binary search a nice width by repeatedly checking the line count" pattern the README calls out for both shrinkwrap and balanced text.
- `lineHeight` is supplied only to `layoutWithLines()` at the end, never to `prepareWithSegments()` — `prepare`-time work is horizontal-only (pitfall `prepare-does-horizontal-only`). The search uses pure width comparisons and does not need a line height at all.
- `layoutWithLines()` is called exactly once, after the width has settled, to materialize the actual `lines`/`height`. Materializing inside the search loop would build line strings on every probe for nothing (pitfall `materialize-in-hot-loop`); the search uses the non-materializing `walkLineRanges` instead.
- The `font` passed to `prepareWithSegments()` and the `LINE_HEIGHT` passed to `layoutWithLines()` must match the heading's CSS exactly, or the chosen width will not reproduce the same wrap in the browser (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`). Use a named font, not `system-ui` (pitfall `system-ui-unsafe`).

**Grounded in:** reference/demos/bubbles-shared.ts (the `findTightWrapMetrics` binary-search-on-width-by-line-count pattern, reused here for balance instead of shrinkwrap) and reference/README.md (the `walkLineRanges` note: "binary search a nice width value by repeatedly calling walkLineRanges and checking the line count... You can have text messages shrinkwrap and balanced text layout this way. After walkLineRanges calls, you'd call layoutWithLines once").

**Related pitfalls:** rerun-prepare-on-resize, materialize-in-hot-loop, prepare-does-horizontal-only, font-not-synced-to-css, lineheight-not-synced, system-ui-unsafe.
