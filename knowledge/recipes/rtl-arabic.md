# Measure and lay out RTL & bidi (Arabic / Hebrew) text

**Problem:** You need correct line breaking, line counts, and paragraph height for Arabic, Hebrew, or mixed LTR/RTL text, and — when you render the lines yourself — you want the per-segment bidi embedding levels so you can order and place runs in visual order. Pretext measures and breaks bidi text accurately, but it does not hand you glyph x-coordinates.
**Target(s):** DOM/React (height & line count), Canvas 2D / SVG (custom RTL rendering with `segLevels`), Server/Node-Bun.

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'

// Case A — just need accurate height / line count for a bidi paragraph.
// A named font is required; 'system-ui' is unsafe for accuracy on macOS.
const ARABIC_FONT = '17px "Noto Naskh Arabic"'

const prepared = prepare('بدأت الرحلة 🚀 AGI is here', ARABIC_FONT) // cold path: run once
const { height, lineCount } = layout(prepared, 320, 26)             // hot path: rerun on resize only
```

```ts
import {
  prepareWithSegments,
  walkLineRanges,
  materializeLineRange,
  type LayoutLineRange,
} from '@chenglou/pretext'

// Case B — render the lines yourself and reorder runs by bidi level.
// prepareWithSegments() additionally exposes `segments` and `segLevels`.
const prepared = prepareWithSegments('بدأت الرحلة 🚀 AGI is here', '17px "Noto Naskh Arabic"')

// `segLevels` is documented (README) for custom bidi-aware rendering, but the published
// type surfaces only `segments`, so read it through a small cast — as upstream's own tests do.
const segLevels = (prepared as unknown as { segLevels: Int8Array | null }).segLevels // one level per segment, or null if no RTL chars
const segments = prepared.segments   // string[] (public), index-aligned with segLevels

walkLineRanges(prepared, 320, (range: LayoutLineRange) => {
  const line = materializeLineRange(prepared, range)
  // `range.start` / `range.end` are segment/grapheme cursors into `segments`.
  // For each segment index s on this line, segLevels?.[s] tells you its bidi
  // embedding level: even = LTR run, odd = RTL run. Use it to decide run order.
  // You still ask the browser/canvas for exact glyph x-positions when painting.
})
```

**Why it's correct:**
- `prepare('…', ARABIC_FONT)` does the one-time horizontal work (normalize, segment, glue, canvas-measure) and returns an opaque handle; `layout(prepared, 320, 26)` is pure arithmetic, so on resize you rerun only `layout()` — never `prepare()` (`rerun-prepare-on-resize`, `prepare-does-horizontal-only`).
- `lineHeight` (`26`) is supplied at `layout()` time, not to `prepare()`; keep it synced with your CSS `line-height` (`lineheight-not-synced`). The font string `'17px "Noto Naskh Arabic"'` must match the CSS that actually renders the text (`font-not-synced-to-css`), and it is a named font because `system-ui` resolves differently on canvas vs DOM on macOS (`system-ui-unsafe`).
- Line breaking is fully bidi-aware on its own: the line-breaking engine does **not** read `segLevels`. Levels exist only for callers who render lines manually. So Case A needs nothing extra to get correct Arabic/Hebrew line counts and height.
- In Case B, `prepareWithSegments()` returns the richer handle whose `segments: string[]` and `segLevels: Int8Array | null` are index-aligned per prepared segment. `segLevels` is `null` when the text has no R/AL/AN characters (pure LTR), so always guard with `segLevels?.[s]`. Even levels are LTR runs, odd levels are RTL runs (standard UBA embedding levels).
- `walkLineRanges()` gives you each line's `start`/`end` cursors and width without allocating strings; `materializeLineRange()` turns one range into a `LayoutLine` with `text` only when you need it. Do not call `materializeLineRange()` inside a tight measurement-only loop (`materialize-in-hot-loop`).
- **Critical caveat:** the cached segment widths are browser-canvas widths used for *line breaking decisions*, not exact glyph-position data. They are correct for "where does this line wrap" but they are **not** sufficient to reconstruct per-glyph x-coordinates for custom Arabic shaping or mixed-direction visual placement. For visual x-positions in custom RTL rendering you still measure against the browser/canvas at paint time; `segLevels` only tells you run *order/direction*, not pixel offsets.
- Use `prepareWithSegments()` (not `prepare()`) precisely because you need `segments`/`segLevels`; `prepare()` is the opaque fast handle and deliberately does not carry bidi metadata (`prepare-vs-preparewithsegments-misuse`).
- Runtime requires `Intl.Segmenter` and Canvas 2D `measureText`; a runtime without `Intl.Segmenter` is unsupported (`missing-intl-segmenter`).

**Grounded in:** derived (no upstream demo) — pattern: adapts the `prepareWithSegments` + `walkLineRanges` / `materializeLineRange` manual-layout pattern from README "Use-case 2" and `reference/src/bidi.ts` (`computeSegmentLevels` -> per-segment `segLevels`), plus the README bidi caveats (segment widths are for line breaking, not glyph-position reconstruction; `segLevels` lives only on the rich handle and line breaking does not read it).

**Related pitfalls:** `prepare-vs-preparewithsegments-misuse`, `system-ui-unsafe`, `font-not-synced-to-css`, `lineheight-not-synced`, `rerun-prepare-on-resize`, `prepare-does-horizontal-only`, `materialize-in-hot-loop`, `missing-intl-segmenter`.
