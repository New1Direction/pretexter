# Flow text around a floated image (per-line variable width)

**Problem:** A floated image occupies the top-left of a column, so lines that sit beside it must wrap at a narrower width than lines below it. CSS does this with `float`, but you want to compute the flow yourself — to a canvas, SVG, or off the main thread — without a DOM reflow per line.

**Target(s):** Canvas 2D, SVG, DOM/React, Server/Node-Bun.

**Minimal correct code:**
```ts
import {
  prepareWithSegments,
  layoutNextLineRange,
  materializeLineRange,
  type LayoutCursor,
} from '@chenglou/pretext'

const BODY_FONT = '16px Inter'
const LINE_HEIGHT = 24 // caller-owned: keep in sync with your CSS line-height
const COLUMN_WIDTH = 320

// The floated image, in the same coordinate space as `y`.
const image = { width: 120, bottom: 96 } // occupies the top-left, 96px tall

// Cold path: prepare ONCE per (text, font, options).
const prepared = prepareWithSegments(article, BODY_FONT)

// Hot path: route one line at a time. Each line may get a DIFFERENT maxWidth.
function flow(ctx: CanvasRenderingContext2D): void {
  let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
  let y = 0

  while (true) {
    // Lines whose baseline band overlaps the image are narrower by image.width.
    const maxWidth = y < image.bottom ? COLUMN_WIDTH - image.width : COLUMN_WIDTH
    const x = y < image.bottom ? image.width : 0 // image floats left; text starts past it

    const range = layoutNextLineRange(prepared, cursor, maxWidth)
    if (range === null) break // paragraph exhausted

    const line = materializeLineRange(prepared, range)
    ctx.fillText(line.text, x, y)

    cursor = range.end // exclusive end cursor becomes the next line's start
    y += LINE_HEIGHT
  }
}
```

If every line needs its text string anyway, `layoutNextLine()` folds the two calls into one and returns a `LayoutLine` directly:
```ts
import { layoutNextLine } from '@chenglou/pretext'

const line = layoutNextLine(prepared, cursor, maxWidth) // LayoutLine | null
if (line === null) return
ctx.fillText(line.text, x, y)
cursor = line.end
```

**Why it's correct:**
- `prepareWithSegments(article, BODY_FONT)` runs ONCE (cold path). It does the horizontal-only work — segmentation and canvas `measureText` of each segment — and returns a width-independent handle. The float loop never re-prepares; only the iterator runs per line. Re-running `prepare`/`prepareWithSegments` on every line or resize would defeat the precomputation (pitfall `rerun-prepare-on-resize`).
- The iterator APIs (`layoutNextLineRange`, `layoutNextLine`) take `maxWidth` per call, so a different width per line is the intended use — that is exactly how the README "flow text around a floated image" example and the `layoutColumn` routine in the dynamic-layout demo achieve variable-width flow. No special float option exists or is needed; you vary `maxWidth` yourself.
- `lineHeight` is NOT an argument to the iterator APIs. The caller owns vertical advance: you track `y` and add `LINE_HEIGHT` per line. That keeps `prepare` horizontal-only and leaves `LINE_HEIGHT` a single value you sync to your CSS `line-height` (pitfall `lineheight-not-synced`).
- The branch `y < image.bottom` decides per line whether that line's band overlaps the float. Lines above `image.bottom` wrap at `COLUMN_WIDTH - image.width` and start at `x = image.width`; lines below get the full `COLUMN_WIDTH` at `x = 0`. This is a simple y-threshold; for a tilted or contoured obstacle you would compute the blocked horizontal interval per band, as the demo's `layoutColumn` does.
- `cursor = range.end` threads the exclusive end cursor of one line into the `start` of the next, so the stream resumes precisely where it left off — across the width change, no segment is dropped or repeated. `LayoutCursor` is a `{ segmentIndex, graphemeIndex }` pair into the prepared segment stream, not a raw string offset; start it at `{ segmentIndex: 0, graphemeIndex: 0 }`.
- `layoutNextLineRange(...) === null` (or `layoutNextLine(...) === null`) is the terminal condition — it signals the paragraph is exhausted. Use it as the loop's only exit, not a guessed line count.
- `materializeLineRange(prepared, range)` is what turns a non-materializing range into a `LayoutLine` carrying `text` and `width`. Calling it per line is correct here because every line is actually drawn. When you only need geometry (counts, widths, occlusion, a speculative width search), stay on `layoutNextLineRange` and skip materialization to avoid building line strings you discard (pitfall `materialize-in-hot-loop`).
- `BODY_FONT` is the canvas `font` shorthand (`'16px Inter'`) and must match the CSS `font` of the element you eventually paint to; a named font is required because `system-ui` resolves to different optical variants on macOS canvas vs DOM (pitfalls `font-not-synced-to-css`, `system-ui-unsafe`).

**Grounded in:** reference/README.md use-case-2 "Flow text around a floated image" example, and reference/demos/dynamic-layout.ts (`layoutColumn`, which calls `layoutNextLine` with a per-line `width` computed from obstacle intervals).

**Related pitfalls:** `rerun-prepare-on-resize`, `lineheight-not-synced`, `font-not-synced-to-css`, `system-ui-unsafe`, `materialize-in-hot-loop`, `prepare-does-horizontal-only`, `missing-intl-segmenter`.
