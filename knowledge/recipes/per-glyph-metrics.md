# Get detailed per-cluster metrics in the browser

**Problem:** You have a string and a font, and you need more than line-level extents — you want per-grapheme advances and bounding boxes (for caret hit-testing, decoration underlines, tight ink bounds, a glyph atlas, or debugging). Pretext deliberately gives you *line-level* widths and break cursors only: its cached segment widths are canvas line-break widths, not exact glyph-position data (README caveat, `prepareWithSegments` notes). So per-cluster geometry has to come from the browser's own text engine. There are two browser tiers, both with real approximation limits, plus the toolkit's `pretext_glyph_metrics` MCP tool that returns all of it from real Chromium. For *true* per-glyph shaping (ligatures, complex scripts, font units), you need a shaper — see `harfbuzz-shaping.md`.

**Target(s):** Canvas 2D (`measureText` / `TextMetrics`), DOM (`Range.getBoundingClientRect`), the `pretext_glyph_metrics` MCP tool (headless Chromium). Pretext supplies the line text + breaks; per-cluster geometry is measured against the browser.

**Minimal correct code:**

```ts
// ── Tier 1: Canvas measureText → TextMetrics (whole string or one cluster) ──
// Fields below are the ~95% portable set in Chromium. Use a NAMED font that
// matches the canvas font shorthand you measured pretext with (system-ui is unsafe).
const FONT = '500 17px Inter'

const canvas = document.createElement('canvas')
const ctx = canvas.getContext('2d')!
ctx.font = FONT

const m: TextMetrics = ctx.measureText('Affinity')
const portable = {
  width: m.width, // advance width (pen advance), the value pretext also sums
  actualBoundingBoxLeft: m.actualBoundingBoxLeft, // ink box, left of the pen origin
  actualBoundingBoxRight: m.actualBoundingBoxRight, // ink box, right of the pen origin
  actualBoundingBoxAscent: m.actualBoundingBoxAscent, // ink rise above the baseline
  actualBoundingBoxDescent: m.actualBoundingBoxDescent, // ink drop below the baseline
  fontBoundingBoxAscent: m.fontBoundingBoxAscent, // font's line-box ascent (Chromium ✓)
  fontBoundingBoxDescent: m.fontBoundingBoxDescent, // font's line-box descent (Chromium ✓)
}
// NOT in Chromium (Firefox/Safari only): emHeightAscent, emHeightDescent,
// hangingBaseline, alphabeticBaseline, ideographicBaseline. Do not depend on them
// if Chromium is your target — feature-detect before reading.

// ── Tier 2a: per-grapheme advances via incremental measureText + Intl.Segmenter ──
// APPROXIMATE: built from cumulative-substring widths, so kerning, ligatures, complex
// scripts and bidi can make a single grapheme's "advance" wrong. Fine for Latin caret math.
const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
function clusterAdvances(text: string): { grapheme: string; advance: number; cumulative: number }[] {
  ctx.font = FONT
  const out: { grapheme: string; advance: number; cumulative: number }[] = []
  let prefix = ''
  let prevWidth = 0
  for (const { segment } of seg.segment(text)) {
    prefix += segment
    const cumulative = ctx.measureText(prefix).width
    out.push({ grapheme: segment, advance: cumulative - prevWidth, cumulative })
    prevWidth = cumulative
  }
  return out
}

// ── Tier 2b: per-grapheme boxes via DOM Range.getBoundingClientRect ──
// Returns the browser's ACTUAL laid-out advance/line-box rect (post-kerning, post-bidi),
// but NOT ink side-bearings, and NOT 1:1 for ligated / RTL clusters (one rect can span
// several graphemes, or a logical grapheme can split visually).
function clusterBoxes(text: string, fontCss: string): DOMRect[] {
  const el = document.createElement('span')
  el.style.font = fontCss // same font as FONT
  el.style.whiteSpace = 'pre' // no re-wrap; pretext already chose the breaks
  el.style.position = 'absolute'
  el.style.visibility = 'hidden'
  el.textContent = text
  document.body.appendChild(el)

  const node = el.firstChild! // the Text node
  const rects: DOMRect[] = []
  let offset = 0
  for (const { segment } of seg.segment(text)) {
    const range = document.createRange()
    range.setStart(node, offset)
    range.setEnd(node, offset + segment.length) // JS string units (UTF-16)
    rects.push(range.getBoundingClientRect()) // box relative to the viewport
    offset += segment.length
  }
  document.body.removeChild(el)
  return rects // subtract el's own getBoundingClientRect() to get box-local coords
}
```

```ts
// ── Toolkit path: get all of the above from real Chromium without wiring a page ──
// MCP tool (Phase 2, gated by PRETEXT_ENABLE_LAYOUT=1; runs headless Chromium).
//   pretext_glyph_metrics({ text, font, fontFaceCss?, fontUrl? })
// Returns: Canvas TextMetrics + per-grapheme { advance, cumulative, box }, and — when you
// pass fontUrl — HarfBuzz glyphs { glyphId, cluster, xAdvance, yAdvance, xOffset, yOffset }.
// Use fontFaceCss to register a web font; pass fontUrl to additionally get TRUE shaped glyphs.
```

**Why it's correct:**

- Tier 1 reads `TextMetrics` from `ctx.measureText` after setting `ctx.font` to the *same* canvas shorthand pretext measured with. `width` is the pen advance — the same quantity pretext sums per segment to get line widths — so a whole-line `measureText().width` reconciles with pretext's `LayoutLine.width`. The `actualBoundingBox*` four give the ink box (note `…Left`/`…Right` are distances from the pen origin, so ink that overhangs the origin makes `…Left` positive). `fontBoundingBoxAscent`/`Descent` are present in Chromium; the `emHeight*` and `hangingBaseline`/`alphabeticBaseline`/`ideographicBaseline` fields are **Firefox/Safari only** — feature-detect (`'emHeightAscent' in m`) rather than assuming them on Chromium.
- Tier 2a derives a grapheme's advance as the difference of two cumulative-substring widths, segmenting with `Intl.Segmenter` (the same segmenter pretext uses for break analysis), so cluster boundaries match. This is **approximate by construction**: `measureText('AV')` already includes the A↔V kern, so attributing a slice of that to a single grapheme is lossy; ligatures (`fi`, `ffi`), complex scripts (Arabic shaping, Indic reordering), and bidi reordering break the "advance = cumulative delta" assumption. It is accurate enough for monotonic Latin caret math, not for shaping.
- Tier 2b asks the DOM for the truth the browser actually laid out: `Range.getBoundingClientRect()` over each grapheme's UTF-16 offsets returns the real advance/line-box rectangle *after* kerning and bidi. `white-space: pre` stops the browser from re-wrapping (pretext already decided the breaks — same discipline as `renderRunsToDOM`). Two honest limits: the rect is the line-box rect, **not** the ink box (no side-bearings), and it is **not 1:1** for ligated or RTL clusters — a ligature yields one rect for several graphemes, and an RTL run lays clusters right-to-left so rects are not left-to-right in logical order. Subtract the container's own `getBoundingClientRect()` to convert viewport coords to box-local.
- The MCP tool returns Tier 1 + Tier 2 in one call from a real headless Chromium engine, so you get Chromium-accurate `TextMetrics` and per-grapheme `{ advance, cumulative, box }` without standing up a page — and, when you pass `fontUrl`, the HarfBuzz shaped glyphs alongside them (`{ glyphId, cluster, xAdvance, yAdvance, xOffset, yOffset }`). It is gated by `PRETEXT_ENABLE_LAYOUT=1` because it launches a browser.
- Font discipline is the same constraint that governs all pretext work: measure and render with the **same named font** string. `system-ui` resolves to different optical variants on canvas vs DOM on macOS, so the two tiers would disagree (pitfall `system-ui-unsafe`); a variable-font axis only counts if it is in the font string (pitfall `variable-font-axis-not-in-font-string`).
- None of these is true per-glyph shaping. The browser exposes cluster geometry but **not** glyph IDs, font-unit advances, or GSUB/GPOS results. For that — ligature decomposition, complex-script positioning, font-unit values scaled by `fontSizePx / face.upem` — use HarfBuzz→WASM (`harfbuzzjs`); see `harfbuzz-shaping.md`. The MCP tool's `fontUrl` path is exactly this HarfBuzz output surfaced for you.

**Grounded in:** the toolkit's `pretext_glyph_metrics` MCP tool (Canvas `TextMetrics` + per-grapheme `{ advance, cumulative, box }` + HarfBuzz glyphs when `fontUrl` is given); pretext's `prepareWithSegments`/`layoutWithLines` provide the line text + breaks but explicitly **not** glyph x-coordinates (`reference/README.md` and `knowledge/api.md` — segment widths are canvas line-break widths, "not exact glyph-position data for reconstructing Arabic / mixed-direction x-coordinates"); `reference/src/measurement.ts` (the canvas `measureText` runtime pretext itself measures with). The Chromium `TextMetrics` field split and the two approximate per-cluster methods (incremental `measureText` + `Intl.Segmenter`; `Range.getBoundingClientRect` per grapheme) are verified browser behavior.

**Related:**

- For TRUE per-glyph shaping (glyph IDs, ligatures, complex scripts, font-unit advances via `harfbuzzjs` / `fontkit` / `opentype.js`): see `harfbuzz-shaping.md`.
- For turning per-glyph positions into a WebGL/SDF text atlas (you supply positions from a shaper or per-glyph measurement — pretext gives line-level extents only): see `webgl-sdf-text.md`.
- For vertical writing-mode advances (exact `vert`/`vrt2` metrics need a shaper; `placeRuns` only approximates by stacking lines as columns, see `../../lib/place-runs.ts`): see `vertical-cjk.md`.
- For ordering RTL/bidi runs you laid out yourself with `segLevels` (run direction, not pixel offsets): see `rtl-arabic.md`.
- For placing whole lines into a box and rendering them, the line-level path is `makeLayoutBox` (`../../lib/layout-box.ts`) feeding `runsToSVG` / `renderRunsToCanvas` / `renderRunsToDOM` (`../../lib/render.ts`); full API in `../api.md`.
- Pitfalls: `system-ui-unsafe`, `variable-font-axis-not-in-font-string`, `font-not-synced-to-css`, `letterspacing-not-synced`, `missing-intl-segmenter`.
