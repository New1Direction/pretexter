# Lay out a wrapped paragraph into crisp SVG `<text>` lines

**Problem:** You want a wrapped paragraph rendered as real SVG `<text>` elements (one per line) — for an exportable graphic, a server-rendered card, or a chart label — without measuring anything in the DOM. SVG `<textwrap>` does not exist and `<text>` does not wrap, so you must break the paragraph into lines yourself and place one `<text>` per line.
**Target(s):** SVG (browser DOM-SVG or server/Node-Bun string emit).

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

// The single source of truth for the type. Every byte here must match what the
// SVG <text> actually renders with (see "Why it's correct").
const FONT_SIZE = 18 // px
const FONT_FAMILY = 'Inter' // a NAMED font, not system-ui
const FONT = `${FONT_SIZE}px ${FONT_FAMILY}` // canvas shorthand, e.g. '18px Inter'
const LINE_HEIGHT = 26 // px — supplied at layout time, never to prepare
const MAX_WIDTH = 320 // px content box width the text wraps inside
const PAD_X = 0 // left inset for each line's x

// Cold path: once per paragraph.
const prepared = prepareWithSegments('AGI 春天到了. The journey begins 🚀', FONT)

// Hot path: re-run on resize / width change. Pure arithmetic over cached widths.
const { lines, height } = layoutWithLines(prepared, MAX_WIDTH, LINE_HEIGHT)

// Emit one <text> per line. `y` is the BASELINE; offset from the line's top edge.
// A baseline ~0.8 of the font size down from the line box top reads well.
const baselineFromTop = Math.round(FONT_SIZE * 0.8)

function escapeXml(s: string): string {
  return s.replace(/[&<>]/g, c => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'))
}

const textEls = lines
  .map((line, i) => {
    const y = i * LINE_HEIGHT + baselineFromTop
    return `<text x="${PAD_X}" y="${y}">${escapeXml(line.text)}</text>`
  })
  .join('')

// font-family / font-size on the SVG MUST equal FONT_FAMILY / FONT_SIZE above.
const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${MAX_WIDTH}" height="${height}" ` +
  `font-family="${FONT_FAMILY}" font-size="${FONT_SIZE}px">` +
  textEls +
  `</svg>`
```

In a browser you can build the same nodes with `document.createElementNS('http://www.w3.org/2000/svg', 'text')`, setting `textContent = line.text` and `setAttribute('y', String(i * LINE_HEIGHT + baselineFromTop))`; the line data and discipline are identical.

**Why it's correct:**

- `prepareWithSegments(text, FONT)` runs the one-time, horizontal-only measurement pass (normalize whitespace, segment via `Intl.Segmenter`, glue, canvas `measureText`, cache) and returns the richer handle that `layoutWithLines()` requires. It is called *once* per paragraph (cold path). `prepare()` would not work here: the line-materializing APIs need the segment-bearing handle (pitfall `prepare-vs-preparewithsegments-misuse`).
- `layoutWithLines(prepared, MAX_WIDTH, LINE_HEIGHT)` returns `{ lineCount, height, lines }`, where each `LayoutLine` carries `text` (the exact wrapped line string), `width`, and `start`/`end` cursors. We use `line.text` directly as the `<text>` content — Pretext already decided the line breaks, so SVG never needs to wrap. This mirrors the README's canvas pattern `for (…) ctx.fillText(lines[i].text, 0, i * lineHeight)`, swapping `fillText` for a `<text y>` per line.
- `LINE_HEIGHT` is supplied at `layoutWithLines()` time, never to `prepareWithSegments()`, because preparation is horizontal-only (pitfall `prepare-does-horizontal-only`). `height` comes back as `lineCount * LINE_HEIGHT`, which is exactly the SVG viewport height needed to contain every line.
- Each line's `y` is a *baseline*, not a top edge — SVG `<text>` is positioned by its baseline. We place line `i` at `i * LINE_HEIGHT + baselineFromTop` so successive baselines are one `LINE_HEIGHT` apart, matching the height Pretext computed. (Alternatively set `dominant-baseline="hanging"` and use `i * LINE_HEIGHT`; either way the per-line advance stays `LINE_HEIGHT`.)
- The SVG's `font-family`/`font-size` MUST resolve to the same font as the `FONT` string passed to `prepareWithSegments`. Pretext measured `'18px Inter'`; if the `<text>` renders in a different family, weight, or size the glyph advances differ and the wrap Pretext chose no longer matches what the SVG paints (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`). Keep them derived from one constant, as above. If you use a weighted or variable font, encode the axis in the `FONT` string and the SVG (e.g. `'500 18px Inter'` with `font-weight="500"`) — axes not in the font string are not modeled (pitfall `variable-font-axis-not-in-font-string`).
- Use a named font, never `system-ui`: canvas and the renderer can resolve different optical variants on macOS, so `layout()` widths drift from what is drawn (pitfall `system-ui-unsafe`).
- On resize or a new `MAX_WIDTH`, re-run only `layoutWithLines(prepared, newWidth, LINE_HEIGHT)` on the same `prepared` and re-emit the `<text>` elements. Never re-`prepareWithSegments()` the same text (pitfall `rerun-prepare-on-resize`). For an empty paragraph `lineCount`/`height` are `0`; if you want the empty graphic to still reserve one line, clamp with `Math.max(1, lineCount) * LINE_HEIGHT` (pitfall `empty-string-height-clamp`).
- Runtime note: this still needs `Intl.Segmenter` + Canvas 2D `measureText` available where `prepareWithSegments` runs (pitfall `missing-intl-segmenter`). On a server, ensure both are present (e.g. a Canvas polyfill in Node) — the SVG string emit itself is pure, but the measurement pass is not.

**Grounded in:** derived (no upstream SVG demo) — pattern: adapts the canvas manual-layout loop from the README use-case-2 example (`layoutWithLines` → iterate `lines[i].text` at `i * lineHeight`) and `reference/demos/dynamic-layout.ts` (per-line emit driven by `prepareWithSegments` + the rich line APIs, advancing `lineTop` by `lineHeight`), replacing `ctx.fillText` with one `<text y>` per line.

**Related pitfalls:** `prepare-vs-preparewithsegments-misuse`, `prepare-does-horizontal-only`, `font-not-synced-to-css`, `lineheight-not-synced`, `variable-font-axis-not-in-font-string`, `system-ui-unsafe`, `rerun-prepare-on-resize`, `empty-string-height-clamp`, `missing-intl-segmenter`.
