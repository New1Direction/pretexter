# @chenglou/pretext — API reference

This is the canonical, exhaustive reference for the public API. Everything else in the knowledge layer verifies against this file. Signatures, type shapes, argument order, and defaults are transcribed directly from `src/layout.ts` and `src/rich-inline.ts`; do not add to them.

Two entrypoints exist:

- `@chenglou/pretext` — the core measurement and layout API (`prepare`, `prepareWithSegments`, `layout`, `layoutWithLines`, `walkLineRanges`, `measureLineStats`, `measureNaturalWidth`, `layoutNextLine`, `layoutNextLineRange`, `materializeLineRange`, `clearCache`, `setLocale`).
- `@chenglou/pretext/rich-inline` — a narrow inline-flow helper (`prepareRichInline`, `layoutNextRichInlineLineRange`, `walkRichInlineLineRanges`, `materializeRichInlineLineRange`, `measureRichInlineStats`).

## The two-phase model

`prepare()` / `prepareWithSegments()` do the **one-time, horizontal-only** work: normalize whitespace, segment via `Intl.Segmenter`, apply glue/punctuation rules, and measure each segment with canvas `measureText`. They return an opaque handle. `layout()` / the line APIs are the **hot path**: pure arithmetic over the cached widths — no DOM reads, no canvas calls, no string work, no allocations on the hottest path.

`lineHeight` is **not** a `prepare()` input. It is supplied at layout time (`layout()`, `layoutWithLines()`) because preparation is horizontal-only. See pitfall `prepare-does-horizontal-only`.

Discipline that runs through the whole API:

- Call `prepare()` **once** per (text, font, options); call `layout()` **many** times (e.g. once per resize). Rerunning `prepare()` on resize defeats its precomputation — pitfall `rerun-prepare-on-resize`.
- `font`, `lineHeight`, and `letterSpacing` must stay in sync with the consuming CSS — pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`.
- `font` is the canvas shorthand (same string you would assign to `ctx.font`), e.g. `'16px Inter'` or `'500 17px Inter'`. Use a named font; `system-ui` is unsafe for accuracy on macOS — pitfall `system-ui-unsafe`.
- The runtime requires `Intl.Segmenter` and Canvas 2D `measureText` — pitfall `missing-intl-segmenter`.

Shared options object for both prepare functions:

```ts
type PrepareOptions = {
  whiteSpace?: 'normal' | 'pre-wrap' // default 'normal'; 'pre-wrap' keeps spaces, \t tabs, and \n hard breaks visible
  wordBreak?: 'normal' | 'keep-all'  // default 'normal'; 'keep-all' is the CSS word-break: keep-all mode
  letterSpacing?: number             // default 0; CSS letter-spacing as a px value
}

type WordBreakMode = 'normal' | 'keep-all' // re-exported alias used by PrepareOptions.wordBreak
```

(`whiteSpace` accepts `'normal' | 'pre-wrap'`. Internally it is typed via a named `WhiteSpaceMode` alias, but — unlike `WordBreakMode` — that alias is **not** re-exported from `@chenglou/pretext`, so it is not importable as a public type.)

---

## Use case 1 — measure height without DOM (`prepare` / `layout`)

The minimal path: get a paragraph's wrapped height and line count at a given width, with zero DOM reflow.

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare('AGI 春天到了. بدأت الرحلة 🚀', '16px Inter')
const { height, lineCount } = layout(prepared, 320, 20) // 320px max width, 20px line height
// On resize: rerun ONLY layout(prepared, newWidth, 20)
```

### `prepare`

```ts
function prepare(text: string, font: string, options?: PrepareOptions): PreparedText
```

One-time text analysis + canvas-measurement pass. Returns an opaque `PreparedText` handle that is width- and lineHeight-independent: the same handle can be laid out at any `maxWidth` / `lineHeight`.

**Use when:** you only need height / line count (the common occlusion, virtualization, overflow-check, layout-shift-prevention cases). This is the cheapest handle — it does not carry segment text. If you later need per-line text or cursors, use `prepareWithSegments()` instead (pitfall `prepare-vs-preparewithsegments-misuse`).

### `layout`

```ts
function layout(prepared: PreparedText, maxWidth: number, lineHeight: number): LayoutResult
```

Lays out the prepared text at `maxWidth` and computes height as `lineCount * lineHeight`. Pure arithmetic over cached widths — the resize hot path. Break rules match CSS `white-space: normal` + `overflow-wrap: break-word`: break before any non-space segment that would overflow; trailing whitespace hangs past the line edge without forcing a break; segments wider than `maxWidth` break at grapheme boundaries.

**Use when:** every time the width (or `lineHeight`) changes. Never re-`prepare()` here.

```ts
type LayoutResult = {
  lineCount: number // Number of wrapped lines, e.g. 3
  height: number    // Total block height, e.g. lineCount * lineHeight = 57
}
```

> Empty string: `layout()` on empty text returns `{ lineCount: 0, height: 0 }`. Browsers still size an empty block to one line-height, so clamp with `Math.max(1, lineCount) * lineHeight` if you need that behavior — pitfall `empty-string-height-clamp`.

### `PreparedText`

```ts
type PreparedText = {
  readonly [preparedTextBrand]: true // opaque brand; intentionally has no readable public fields
}
```

Opaque fast-path handle. You pass it to `layout()` and nothing else (the line/range APIs require the richer `PreparedTextWithSegments`).

---

## Use case 2 — manual line layout (`prepareWithSegments` + line/range APIs)

Swap `prepare` for `prepareWithSegments` when you want to render lines yourself (canvas, SVG, WebGL, server-side), do shrink-wrap / balanced-text width search, or route lines one row at a time at varying widths.

### `prepareWithSegments`

```ts
function prepareWithSegments(text: string, font: string, options?: PrepareOptions): PreparedTextWithSegments
```

Same analysis + measurement as `prepare()`, but returns the richer `PreparedTextWithSegments` handle carrying the segment stream needed by the range/cursor APIs and custom rendering.

**Use when:** you need line text, line widths, line counts, cursors, natural width, or any of the manual-layout helpers below. Do not use it when plain height is all you need — pitfall `prepare-vs-preparewithsegments-misuse`.

### `PreparedTextWithSegments`

```ts
type PreparedTextWithSegments = /* opaque PreparedText internals */ & {
  segments: string[] // Segment text aligned with the parallel arrays, e.g. ['hello', ' ', 'world']
}
```

`segments` is the public structural field. The handle also carries `segLevels` — simplified per-segment bidi metadata the README documents for custom bidi-aware rendering (line-breaking APIs never read it); depending on the published typings you may need a small cast to read it. The remaining parallel arrays (segment `widths`, `kinds`, …) are **internal representation** — do not depend on them; use the public `measure*` APIs instead (e.g. `measureNaturalWidth` for a single run's intrinsic advance). Note too that segment widths are canvas line-break widths, not exact glyph-position data for reconstructing Arabic / mixed-direction x-coordinates.

### `layoutWithLines`

```ts
function layoutWithLines(
  prepared: PreparedTextWithSegments,
  maxWidth: number,
  lineHeight: number,
): LayoutLinesResult
```

High-level manual-layout API at a single fixed width. Same break decisions and `height` as `layout()`, but additionally materializes every line's text and width. Carries extra per-line bookkeeping, so keep it off the resize hot path.

**Use when:** you have settled on a width and want to render every line (e.g. `ctx.fillText(lines[i].text, 0, i * lineHeight)`). Empty text returns `{ lineCount: 0, height: 0, lines: [] }`.

```ts
type LayoutLinesResult = LayoutResult & {
  lines: LayoutLine[] // Per-line text/width pairs for custom rendering
}
```

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const prepared = prepareWithSegments('AGI 春天到了. بدأت الرحلة 🚀', '18px "Helvetica Neue"')
const { lines } = layoutWithLines(prepared, 320, 26)
for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i].text, 0, i * 26)
```

### `measureLineStats`

```ts
function measureLineStats(prepared: PreparedTextWithSegments, maxWidth: number): LineStats
```

Returns only how many lines `maxWidth` produces and the widest line's width. Avoids line/string allocations.

**Use when:** you want line count and/or widest width but not the line text — e.g. cheap overflow checks or a quick stat at one width.

```ts
type LineStats = {
  lineCount: number    // Number of wrapped lines, e.g. 3
  maxLineWidth: number // Widest wrapped line, e.g. 192.5
}
```

### `walkLineRanges`

```ts
function walkLineRanges(
  prepared: PreparedTextWithSegments,
  maxWidth: number,
  onLine: (line: LayoutLineRange) => void,
): number
```

Low-level, non-materializing line pass: calls `onLine` once per line with its measured width and start/end cursors, **without** building line-text strings. Returns the line count. Returns `0` for empty prepared text.

**Use when:** speculative width/height probing — e.g. binary-search a "nice" width by repeatedly calling `walkLineRanges` and checking the resulting line count, for message-bubble shrink-wrap or balanced text. After you find a satisfying width, call `layoutWithLines()` once to get the actual line text. Do not materialize ranges inside this loop — pitfall `materialize-in-hot-loop`.

```ts
import { measureLineStats, walkLineRanges } from '@chenglou/pretext'

const { lineCount, maxLineWidth } = measureLineStats(prepared, 320)
let maxW = 0
walkLineRanges(prepared, 320, line => { if (line.width > maxW) maxW = line.width })
// maxW is the widest line — the tightest container width that still fits the text (multiline shrink-wrap)
```

### `measureNaturalWidth`

```ts
function measureNaturalWidth(prepared: PreparedTextWithSegments): number
```

Intrinsic-width helper: the widest line when container width is **not** the thing forcing wraps (it walks at `Number.POSITIVE_INFINITY`). Explicit hard breaks still count, so this returns the widest forced line.

**Use when:** you need the text's natural / intrinsic width — e.g. sizing a container to its content, or as the upper bound for a width search.

### `layoutNextLine`

```ts
function layoutNextLine(
  prepared: PreparedTextWithSegments,
  start: LayoutCursor,
  maxWidth: number,
): LayoutLine | null
```

Iterator-style: lays out the single line starting at `start`, at `maxWidth`, and materializes its text. Returns `null` when the paragraph is exhausted. Pass the returned line's `end` cursor as the next call's `start`.

**Use when:** you want to render text row-by-row where the width changes per line *and* you need the text each step (variable-width flow with immediate rendering). If you only need the range and will materialize selectively, prefer `layoutNextLineRange()` to avoid per-line string work.

### `layoutNextLineRange`

```ts
function layoutNextLineRange(
  prepared: PreparedTextWithSegments,
  start: LayoutCursor,
  maxWidth: number,
): LayoutLineRange | null
```

Same as `layoutNextLine()` but **without** allocating line-text strings — returns a `LayoutLineRange` (width + cursors) or `null` at end. Advance by passing the previous range's `end` as the next `start`.

**Use when:** variable-width manual layout, occlusion, and virtualization measurements where you measure many lines but only render some. Materialize the ones you actually draw with `materializeLineRange()`; do not materialize every range in the measuring loop — pitfall `materialize-in-hot-loop`.

```ts
import { layoutNextLineRange, materializeLineRange, prepareWithSegments, type LayoutCursor } from '@chenglou/pretext'

const prepared = prepareWithSegments(article, BODY_FONT)
let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
let y = 0

// Flow text around a floated image: lines beside the image are narrower
while (true) {
  const width = y < image.bottom ? columnWidth - image.width : columnWidth
  const range = layoutNextLineRange(prepared, cursor, width)
  if (range === null) break

  const line = materializeLineRange(prepared, range)
  ctx.fillText(line.text, 0, y)
  cursor = range.end
  y += 26
}
```

### `materializeLineRange`

```ts
function materializeLineRange(prepared: PreparedTextWithSegments, line: LayoutLineRange): LayoutLine
```

Turns one `LayoutLineRange` (from `layoutNextLineRange()` or `walkLineRanges()`) back into a full `LayoutLine` with text. If a soft hyphen won the break, the materialized text includes the visible trailing `-`.

**Use when:** you have ranges from a cheap pass and now need the text only for the lines you will render. Call it per rendered line, not inside the probing/measuring loop — pitfall `materialize-in-hot-loop`.

### Shared types for manual layout

```ts
type LayoutLine = {
  text: string       // Full text content of this line, e.g. 'hello world'
  width: number      // Measured width of this line, e.g. 87.5
  start: LayoutCursor // Inclusive start cursor in prepared segments/graphemes
  end: LayoutCursor   // Exclusive end cursor in prepared segments/graphemes
}

type LayoutLineRange = {
  width: number      // Measured width of this line, e.g. 87.5
  start: LayoutCursor // Inclusive start cursor in prepared segments/graphemes
  end: LayoutCursor   // Exclusive end cursor in prepared segments/graphemes
}

type LayoutCursor = {
  segmentIndex: number  // Segment index in the prepared segment stream
  graphemeIndex: number // Grapheme index within that segment; 0 at segment boundaries
}
```

A `LayoutCursor` is a segment/grapheme position, **not** a raw string offset. The start cursor for a paragraph is `{ segmentIndex: 0, graphemeIndex: 0 }`.

> Hyphenation: insert soft hyphens (`­`) into the text *before* `prepare()` / `prepareWithSegments()`. Unchosen soft hyphens stay invisible; a chosen break materializes as a trailing `-`. Automatic hyphenation is not built in.

---

## Rich inline flow (`@chenglou/pretext/rich-inline`)

A small helper for rich-text inline flow under `white-space: normal`: code spans, mentions, chips, atomic pills, and browser-like boundary-whitespace collapse across item boundaries. It is intentionally narrow — raw inline text in (including boundary spaces), caller-owned `extraWidth` for pill chrome, `break: 'never'` for atomic items, `white-space: normal` only. It is **not** a nested markup tree and **not** a general CSS inline formatting engine.

```ts
import { materializeRichInlineLineRange, prepareRichInline, walkRichInlineLineRanges } from '@chenglou/pretext/rich-inline'

const prepared = prepareRichInline([
  { text: 'Ship ', font: '500 17px Inter' },
  { text: '@maya', font: '700 12px Inter', break: 'never', extraWidth: 22 },
  { text: "'s rich-note", font: '500 17px Inter' },
])

walkRichInlineLineRanges(prepared, 320, range => {
  const line = materializeRichInlineLineRange(prepared, range)
  // each fragment keeps its source item index, text slice, gapBefore, occupiedWidth, and cursors
})
```

Note: each item carries its own `font` (and optional `letterSpacing`); there is no separate `prepareWithSegments()` call — `prepareRichInline()` prepares each item internally.

### `prepareRichInline`

```ts
function prepareRichInline(items: RichInlineItem[]): PreparedRichInline
```

Compiles raw inline items, owning cross-item collapsed boundary whitespace and caching each item's natural width. Returns an opaque `PreparedRichInline`. Items whose text is empty after trimming boundary whitespace contribute only a pending collapsed gap, not a fragment.

**Use when:** you have a flat sequence of styled inline runs (text spans + atomic chips) and want browser-like inline wrapping with collapsed inter-item spaces.

### `layoutNextRichInlineLineRange`

```ts
function layoutNextRichInlineLineRange(
  prepared: PreparedRichInline,
  maxWidth: number,
  start?: RichInlineCursor, // defaults to { itemIndex: 0, segmentIndex: 0, graphemeIndex: 0 }
): RichInlineLineRange | null
```

Streams one line of inline flow at a time **without** building fragment text. Returns `null` when the flow is exhausted. Pass the previous line's `end` cursor as the next `start`; omit `start` for the first line.

**Use when:** variable-width or streaming rich-inline layout, or virtualization where you measure lines and only render some.

### `walkRichInlineLineRanges`

```ts
function walkRichInlineLineRanges(
  prepared: PreparedRichInline,
  maxWidth: number,
  onLine: (line: RichInlineLineRange) => void,
): number
```

Non-materializing line walker for the inline flow: calls `onLine` once per line range and returns the line count. Built on `layoutNextRichInlineLineRange()`.

**Use when:** rich-inline shrink-wrap / stats work where you want every line range cheaply. Materialize only the lines you render — pitfall `materialize-in-hot-loop`.

### `measureRichInlineStats`

```ts
function measureRichInlineStats(prepared: PreparedRichInline, maxWidth: number): RichInlineStats
```

Returns only the line count and widest line width for the inline flow. Avoids fragment-text allocations.

**Use when:** you need inline-flow line count / widest width but not the fragments.

### `materializeRichInlineLineRange`

```ts
function materializeRichInlineLineRange(
  prepared: PreparedRichInline,
  line: RichInlineLineRange,
): RichInlineLine
```

Turns one previously computed `RichInlineLineRange` back into a `RichInlineLine` with full fragment text. Throws `Error('Missing rich-text inline item for fragment')` if a fragment references an item not present in the prepared flow.

**Use when:** after a cheap range/stats pass, to get text only for the lines you render.

### Rich inline types

```ts
type RichInlineItem = {
  text: string                  // Raw author text, including leading/trailing collapsible spaces
  font: string                  // Canvas font shorthand used to prepare and measure this item
  letterSpacing?: number        // Extra horizontal spacing between graphemes, in CSS px (default 0)
  break?: 'normal' | 'never'    // 'never' keeps the item atomic, like a pill or mention chip (default 'normal')
  extraWidth?: number           // Caller-owned horizontal chrome, e.g. padding + border width (default 0)
}

type PreparedRichInline = {
  readonly [preparedRichInlineBrand]: true // opaque brand; no readable public fields
}

type RichInlineCursor = {
  itemIndex: number     // Which source RichInlineItem this cursor is currently in
  segmentIndex: number  // Segment index within that item's prepared text
  graphemeIndex: number // Grapheme index within that segment; 0 at segment boundaries
}

type RichInlineFragment = {
  itemIndex: number    // Index into the original RichInlineItem array
  text: string         // Text slice for this fragment
  gapBefore: number    // Collapsed inter-item gap paid before this fragment on this line
  occupiedWidth: number // Text width plus the item's extraWidth contribution
  start: LayoutCursor  // Start cursor within the item's prepared text
  end: LayoutCursor    // End cursor within the item's prepared text
}

type RichInlineFragmentRange = {
  itemIndex: number    // Index into the original RichInlineItem array
  gapBefore: number    // Collapsed inter-item gap paid before this fragment on this line
  occupiedWidth: number // Text width plus the item's extraWidth contribution
  start: LayoutCursor  // Start cursor within the item's prepared text
  end: LayoutCursor    // End cursor within the item's prepared text
}

type RichInlineLine = {
  fragments: RichInlineFragment[] // Materialized fragments on this line
  width: number                   // Measured width of this line, including gapBefore/extraWidth
  end: RichInlineCursor           // Exclusive end cursor for continuing the next line
}

type RichInlineLineRange = {
  fragments: RichInlineFragmentRange[] // Non-materialized fragment ranges on this line
  width: number                        // Measured width of this line, including gapBefore/extraWidth
  end: RichInlineCursor                // Exclusive end cursor for continuing the next line
}

type RichInlineStats = {
  lineCount: number    // Number of wrapped lines, e.g. 3
  maxLineWidth: number // Widest wrapped line, e.g. 192.5
}
```

`RichInlineFragment.start` / `.end` (and the range variants) are `LayoutCursor`s relative to *that item's* prepared text; the enclosing `itemIndex` indexes back into the original `RichInlineItem[]`.

---

## Helpers (`clearCache`, `setLocale`)

### `clearCache`

```ts
function clearCache(): void
```

Clears Pretext's shared internal caches used by `prepare()` / `prepareWithSegments()` (analysis caches, the hoisted grapheme segmenter, line-text caches, and the per-font segment-metrics cache).

**Use when:** your app cycles through many different fonts or text variants and you want to release accumulated cache memory. It does **not** invalidate handles you already hold; existing `PreparedText` / `PreparedTextWithSegments` values keep working.

### `setLocale`

```ts
function setLocale(locale?: string): void
```

Sets the `Intl.Segmenter` locale for **future** `prepare()` / `prepareWithSegments()` calls (omit `locale` to use the runtime default). Internally calls `clearCache()`. It does not mutate handles created before the call.

**Use when:** the app needs a specific segmentation locale (e.g. a CJK locale) different from the runtime default. Call it before preparing the new text.

---

## Supported CSS surface & caveats

Pretext deliberately targets the common app-text setup and nothing more. Do not assume CSS features beyond this list are modeled.

Supported:

- `white-space: normal` (default) and `pre-wrap` (via `{ whiteSpace: 'pre-wrap' }`; keeps ordinary spaces, `\t` tabs, and `\n` hard breaks). Treat `pre-wrap` as editor/input-oriented, not the whole CSS `pre-wrap` surface.
- `word-break: normal` (default) and `keep-all` (via `{ wordBreak: 'keep-all' }`; behaves as expected for CJK/Hangul and no-space mixed Latin/numeric/CJK runs, with the same `overflow-wrap: break-word` fallback for overlong runs).
- `overflow-wrap: break-word`. Very narrow widths can still break inside words, but only at grapheme boundaries.
- `line-break: auto`.
- `letter-spacing` as a numeric pixel value passed via `{ letterSpacing: n }` to `prepare()` / `prepareWithSegments()`. Keep it synced with the CSS — pitfall `letterspacing-not-synced`.
- Tabs follow the default browser `tab-size: 8`.

Caveats:

- **`system-ui` is unsafe** for `layout()` accuracy on macOS — canvas and DOM can resolve different fonts. Use a named font (Helvetica, Inter, etc.). Pitfall `system-ui-unsafe`.
- **Runtime requirement:** `Intl.Segmenter` and Canvas 2D `measureText`. Runtimes without `Intl.Segmenter` are unsupported. Pitfall `missing-intl-segmenter`.
- **CSS text features outside the canvas `font` shorthand are not modeled separately** — `font-optical-sizing`, `font-feature-settings`, and standalone `font-variation-settings`. Variable-font axes only help when the active axis is reflected in the canvas font string (for example via weight, `'500 17px Inter'`). Pitfall `variable-font-axis-not-in-font-string`.
- **`prepare()` / `prepareWithSegments()` do horizontal-only work**; `lineHeight` stays a layout-time input to `layout()` / `layoutWithLines()`. Pitfall `prepare-does-horizontal-only`.
- **Empty string:** `layout()` returns `{ lineCount: 0, height: 0 }`. Browsers size an empty block to one line-height, so clamp with `Math.max(1, lineCount) * lineHeight` if needed. Pitfall `empty-string-height-clamp`.
- **Soft hyphens** that win a break materialize as a visible trailing `-` in line text.
- **`measureNaturalWidth()`** returns the widest *forced* line; explicit hard breaks still count.
- Segment widths are browser-canvas widths for line breaking, not exact glyph-position data for reconstructing Arabic / mixed-direction x-coordinates. The richer handle's `segLevels` bidi metadata is for custom rendering only; the line-breaking APIs do not read it.

### Keep these synced with CSS

When the prepared/laid-out result must match what the browser renders, three inputs must mirror the consuming CSS exactly:

- `font` (the canvas shorthand) ↔ the element's resolved `font` — pitfall `font-not-synced-to-css`.
- `lineHeight` (passed to `layout()` / `layoutWithLines()`) ↔ the element's `line-height` in px — pitfall `lineheight-not-synced`.
- `letterSpacing` (in `PrepareOptions`) ↔ the element's `letter-spacing` in px — pitfall `letterspacing-not-synced`.
