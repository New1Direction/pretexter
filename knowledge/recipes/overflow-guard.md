# Guard That a Label Fits on One Line (or N Lines) at a Given Width

**Problem:** You want to assert at development time (in a test, a lint step, or a CI check) that button/label/nav text will not wrap past a budget — one line, or at most N lines — at a known container width, without a browser, DOM, or `getBoundingClientRect`.
**Target(s):** Server/Node-Bun (test or CI script). The same calls also work in DOM/React, Canvas 2D, and SVG runtimes, since they are pure measurement.

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'

// font and letterSpacing must match the CSS that renders this label.
const LABEL_FONT = '500 14px Inter'
const LINE_HEIGHT = 20 // matches CSS line-height: 20px

// Does the label fit within maxLines at this content width (px)?
function labelFits(text: string, contentWidth: number, maxLines: number): boolean {
  const prepared = prepare(text, LABEL_FONT) // cold path: segment + measure once
  const { lineCount } = layout(prepared, contentWidth, LINE_HEIGHT) // hot path: pure arithmetic
  return lineCount <= maxLines
}

// Example assertions in a test:
//   labelFits('Save changes', 96, 1)        // single-line button budget
//   labelFits('Add to cart', 120, 1)
//   labelFits('Manage notification settings', 160, 2) // two-line nav budget
```

If you only care about the intrinsic single-line width and never wrap (e.g. a button that must never break), compare the text's natural width against the container instead. This avoids picking a `lineHeight` at all:

```ts
import { prepareWithSegments, measureNaturalWidth } from '@chenglou/pretext'

function labelFitsOnOneLine(text: string, contentWidth: number): boolean {
  const prepared = prepareWithSegments(text, LABEL_FONT)
  return measureNaturalWidth(prepared) <= contentWidth // widest forced line vs. container
}
```

`contentWidth` is the space the text actually gets: the container's box width minus horizontal padding and any icon/affordance width. Compute it from the same numbers your CSS uses.

**Why it's correct:**
- `prepare(text, font)` does the one-time horizontal work (normalize whitespace, segment via `Intl.Segmenter`, measure each segment with canvas) and returns an opaque `PreparedText`. It is the cold path; see pitfall `prepare-does-horizontal-only`.
- `layout(prepared, maxWidth, lineHeight)` is the hot path: pure arithmetic over cached segment widths, no DOM, no canvas, no string work. It returns `{ height, lineCount }`. The guard reads `lineCount` and compares against the budget — this is exactly the README's "verify that labels on e.g. buttons don't overflow to the next line, browser-free" use case.
- `lineHeight` is supplied at `layout()` time, never to `prepare()`, because `prepare()` is horizontal-only. For a pure `lineCount` check the actual `lineHeight` value does not change the comparison (only `height` scales with it), but it must still match CSS if you also read `height`. Keep it synced; see `lineheight-not-synced`.
- The natural-width variant uses `prepareWithSegments()` so it can call `measureNaturalWidth()`, which returns the widest forced line (hard breaks still count) — the tightest width at which the text would not be forced to wrap. `measureNaturalWidth()` is not exported for the opaque `prepare()` handle, so you must use `prepareWithSegments()` here; using the wrong handle is `prepare-vs-preparewithsegments-misuse`.
- `LABEL_FONT` is the canvas `font` shorthand (`'500 14px Inter'`) and must be the exact font the label renders with, including weight; otherwise the measured width drifts from the real one (`font-not-synced-to-css`, `variable-font-axis-not-in-font-string`). Do not use `'system-ui'` — it resolves differently in canvas vs. DOM on macOS (`system-ui-unsafe`).
- If your CSS sets `letter-spacing`, pass it as `prepare(text, font, { letterSpacing: n })` (CSS px) so the guard accounts for it (`letterspacing-not-synced`).
- In a guard you typically `prepare()` once per distinct label and `layout()` once per width budget, so the prepare-once/layout-many discipline holds trivially. If you sweep many candidate widths (e.g. binary-searching the tightest container), reuse the single `prepared` handle and only re-call `layout()` / `measureLineStats()`.

**Grounded in:** derived (no upstream demo) — pattern: the `lineCount`-from-`layout()` and `measureNaturalWidth(prepareWithSegments(...))` checks adapted from `reference/demos/bubbles-shared.ts` (`findTightWrapMetrics` calling `layout(prepared, mid, LINE_HEIGHT).lineCount`) and `reference/demos/markdown-chat.model.ts` (`measureNaturalWidth(prepareWithSegments(text, ...))`), reframed for the README's development-time "labels don't overflow" use case.

**Related pitfalls:** `prepare-does-horizontal-only`, `lineheight-not-synced`, `prepare-vs-preparewithsegments-misuse`, `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`, `system-ui-unsafe`, `letterspacing-not-synced`, `rerun-prepare-on-resize`.
