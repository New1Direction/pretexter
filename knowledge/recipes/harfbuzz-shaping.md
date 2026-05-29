# TRUE per-glyph shaping with HarfBuzz (and fontkit / opentype.js)

**Problem:** You need the exact per-glyph positions of laid-out text — glyph IDs, advances, and x/y offsets after kerning, ligatures, mark attachment, and complex-script shaping (Arabic joining, Indic reordering, etc.). pretext gives you correct *line breaking* (where each line ends and its measured width), and the browser can give you approximate per-cluster advances, but neither gives you true shaped glyphs. No browser exposes a glyph-level shaping API. You drive a real shaper — HarfBuzz via `harfbuzzjs` (WASM), or `fontkit` / `opentype.js` in pure JS — and let pretext own the line breaking.
**Target(s):** Canvas 2D (manual glyph painting), WebGL/SDF (per-glyph quads), SVG (`<path>` per glyph), Server/Node-Bun (offline shaping). Needs the raw font bytes (a `.ttf`/`.otf`/`.woff` you `fetch`), not just a CSS font string.

**Minimal correct code:**
```ts
// HarfBuzz via harfbuzzjs (WASM). Install: `harfbuzzjs`.
// hbjs() wraps an instantiated WebAssembly module; load the .wasm however your bundler prefers.
import hbjs from 'harfbuzzjs/hbjs.js'

type ShapedGlyph = {
  glyphId: number   // glyph index in the font (NOT a Unicode codepoint)
  cluster: number   // UTF-16 offset into the input run this glyph maps back to
  xAdvance: number  // px, already scaled from font units
  yAdvance: number  // px (non-zero in vertical layout)
  xOffset: number   // px, mark/kern positioning offset from the pen
  yOffset: number   // px
}

async function shapeRun(
  fontBytes: Uint8Array, // raw bytes of ONE font face (.ttf/.otf/.woff)
  text: string,          // a SINGLE-DIRECTION, single-script, single-font run — see below
  fontSizePx: number,
): Promise<{ glyphs: ShapedGlyph[]; runAdvance: number }> {
  const wasm = await WebAssembly.instantiateStreaming(
    fetch(new URL('harfbuzzjs/hb.wasm', import.meta.url)),
  )
  const hb = hbjs(wasm.instance)

  const blob = hb.createBlob(fontBytes)
  const face = hb.createFace(blob, 0) // 0 = first face in the file (TrueType collections have more)
  const font = hb.createFont(face)

  const buf = hb.createBuffer()
  buf.addText(text)
  buf.guessSegmentProperties() // infers direction/script/language from the run's contents

  hb.shape(font, buf)
  const raw = buf.json() as Array<{ g: number; cl: number; ax: number; ay: number; dx: number; dy: number }>

  // HarfBuzz reports advances/offsets in FONT UNITS. Scale by fontSizePx / units-per-em.
  const scale = fontSizePx / face.upem

  let runAdvance = 0
  const glyphs: ShapedGlyph[] = raw.map((r) => {
    runAdvance += r.ax * scale
    return {
      glyphId: r.g,
      cluster: r.cl,
      xAdvance: r.ax * scale,
      yAdvance: r.ay * scale,
      xOffset: r.dx * scale,
      yOffset: r.dy * scale,
    }
  })

  // Free the HarfBuzz objects (they hold WASM memory).
  buf.destroy()
  font.destroy()
  face.destroy()
  blob.destroy()

  return { glyphs, runAdvance }
}

// Walk shaped glyphs to absolute pen positions (horizontal run):
function penPositions(glyphs: ShapedGlyph[], originX: number, baselineY: number) {
  let pen = originX
  return glyphs.map((gl) => {
    const pos = { glyphId: gl.glyphId, x: pen + gl.xOffset, y: baselineY - gl.yOffset, cluster: gl.cluster }
    pen += gl.xAdvance
    return pos
  })
}
```

```ts
// Pure-JS alternative: fontkit. No WASM, slower, broad-but-not-HarfBuzz-complete shaping.
// Install: `fontkit`.
import fontkit from 'fontkit'

function shapeWithFontkit(fontBytes: Buffer | Uint8Array, text: string, fontSizePx: number) {
  const font = fontkit.create(fontBytes as Buffer) // returns a Font (or FontCollection)
  const run = font.layout(text)                    // GlyphRun: { glyphs, positions, ... }
  const scale = fontSizePx / font.unitsPerEm        // fontkit also reports font units
  let pen = 0
  return run.glyphs.map((glyph, i) => {
    const p = run.positions[i] // { xAdvance, yAdvance, xOffset, yOffset } in font units
    const placed = {
      glyphId: glyph.id,
      x: pen + p.xOffset * scale,
      yOffset: p.yOffset * scale,
      xAdvance: p.xAdvance * scale,
      path: glyph.path, // SVG/Canvas-drawable outline; glyph.path.toSVG() / glyph.path.toFunction()
    }
    pen += p.xAdvance * scale
    return placed
  })
}
// opentype.js is the lightest option (cmap + advances + basic GSUB ligatures) but has NO real
// complex shaping — fine for simple Latin, wrong for Arabic/Indic. Reach for it only when you
// need a tiny dependency and your text is plain LTR Latin.
```

**Why it's correct:**
- The shaper and pretext do **disjoint** jobs. pretext (`prepare`/`prepareWithSegments` + `layout`/`layoutWithLines`) decides *where lines break* using canvas `measureText` widths; it explicitly does **not** return glyph-position data ("Segment widths are browser-canvas widths for line breaking, not exact glyph-position data" — `reference/README.md`). HarfBuzz/fontkit return the *glyph stream and positions* for a run but know nothing about your container width. You compose them: break with pretext, shape each resulting line (or run within a line) with the shaper, then paint.
- **Font units, not pixels.** `buf.json()` fields `ax/ay/dx/dy` (and fontkit `positions`) are in the font's design units. You must multiply by `fontSizePx / face.upem` (`fontSizePx / font.unitsPerEm` for fontkit). Skipping this paints glyphs ~1000–2048× too far apart. `face.upem` is per-face — read it, don't hardcode 1000 or 2048.
- **`buf.json()` shape is `{ g, cl, ax, ay, dx, dy }`** per glyph: `g` = glyph id, `cl` = cluster (UTF-16 index back into the run, so ligated/reordered glyphs can share a cluster or skip indices — do not assume one glyph per character), `ax`/`ay` = advance, `dx`/`dy` = positioning offset. Add `xAdvance` to the pen *after* placing each glyph at `pen + xOffset`; the offset positions the glyph relative to the pen without consuming advance (this is how marks stack on a base).
- **HarfBuzz does NOT run Unicode bidi.** It shapes one direction at a time. `guessSegmentProperties()` picks a single direction for the whole buffer from its contents — feed it a single-direction, single-script run, never a mixed LTR/RTL paragraph. The correct order is: run the bidi algorithm (UAX #9) first to split the paragraph into directional runs and get the visual order, then shape each run. pretext already carries simplified per-segment bidi levels on the rich handle (`segLevels`, even = LTR / odd = RTL — see `rtl-arabic.md`); use those to itemize before shaping, or run a full UBA (e.g. pdf.js / `bidi-js`) when you need exact reordering.
- **`guessSegmentProperties()` is a convenience, not a planner.** For production set direction/script/language explicitly per itemized run (`buf.setDirection`, `buf.setScript`, `buf.setLanguage`) so a run of digits inside RTL, or a script the heuristic misclassifies, shapes correctly.
- **Free WASM handles.** Every `create*` returns an object backed by WASM linear memory; call `.destroy()` on buffer/font/face/blob (and reuse `face`/`font` across many runs of the same font rather than recreating them per line) or you leak.
- **fontkit / opentype.js are pure JS.** No `.wasm` to load, easier in restricted bundlers/SSR. fontkit does real GSUB/GPOS for many scripts (close to HarfBuzz for common cases, not identical); opentype.js does cmap + advances + simple ligatures only and is wrong for complex scripts. Pick HarfBuzz when correctness across scripts matters, fontkit when you want pure-JS with broad coverage, opentype.js only for tiny + plain-Latin.

**The full pipeline (where pretext sits):**
```
text
  → bidi      (UAX #9: split paragraph into directional runs, compute visual order)  ← NOT pretext, NOT HarfBuzz
  → itemize   (split runs further by script + font + style)                          ← your code (pretext segLevels help)
  → shape     (HarfBuzz / fontkit per run → glyphs + advances in font units)          ← shaper
  → measure   (sum advances → run/segment widths)                                     ← shaper, or pretext's canvas widths
  → break     (greedy line breaking at the container width)                           ← pretext (prepareWithSegments + layoutWithLines / walkLineRanges)
  → reorder   (re-apply visual order per line after breaking)                         ← your code (UAX #9 L2, using levels)
  → render    (paint glyph quads / paths at pen positions)                            ← Canvas / WebGL-SDF / SVG
```
pretext owns **break** (and gives you a fast, accurate canvas-based **measure** for break decisions). HarfBuzz/fontkit own **shape**. You own **bidi**, **itemize**, and **reorder**. If you only need pixel-accurate line breaking and height, you do not need a shaper at all — use pretext alone. You add a shaper only when you must paint individual glyphs (e.g. a WebGL/SDF atlas needs per-glyph positions; pretext deliberately gives line-level extents only).

**Wiring back to the toolkit:** pretext + `placeRuns` position whole lines, not glyphs, so the toolkit renderers in [`../../lib/render.ts`](../../lib/render.ts) (`renderRunsToCanvas`, `runsToSVG`, `renderRunsToDOM`) draw runs as text strings and let the platform shape them. When you need glyph-level control you bypass those: keep using [`../../lib/layout-box.ts`](../../lib/layout-box.ts) (`makeLayoutBox`) / [`../../lib/place-runs.ts`](../../lib/place-runs.ts) for line geometry, then for each `PositionedRun` shape `run.text` with the code above and paint glyphs at `run.x + xOffset`, baseline `run.y + run.baseline - yOffset`. The MCP tool `pretext_glyph_metrics` (with a `fontUrl`) returns exactly these HarfBuzz `{ glyphId, cluster, xAdvance, yAdvance, xOffset, yOffset }` values (already scaled), so it is the fastest way to sanity-check your scaling without wiring WASM yourself.

**Grounded in:** derived (no upstream demo). Shaper APIs: `harfbuzzjs` hbjs (`createBlob`/`createFace`/`createFont`/`createBuffer`/`addText`/`guessSegmentProperties`/`shape`/`buffer.json` → `{g,cl,ax,ay,dx,dy}` in font units, scale by `fontSizePx / face.upem`; HarfBuzz runs no bidi); `fontkit` `font.layout(text)` → `GlyphRun { glyphs, positions }`; `opentype.js` (cmap + advances + basic ligatures only). Toolkit boundary from [`../../lib/place-runs.ts`](../../lib/place-runs.ts) and [`../../lib/render.ts`](../../lib/render.ts); pretext line-vs-glyph boundary and `segLevels` bidi metadata from [`../api.md`](../api.md) and `reference/README.md` ("segment widths are browser-canvas widths for line breaking, not exact glyph-position data") + `reference/AGENTS.md` (`src/bidi.ts` per-segment levels on the rich path).

**Related:**
- Pitfalls: `prepare-vs-preparewithsegments-misuse` (use `prepareWithSegments` to reach `segLevels` for itemizing), `font-not-synced-to-css` (the bytes you shape must be the same face the CSS resolves, or positions drift), `system-ui-unsafe` (you cannot fetch the bytes of an unnamed `system-ui` font), `missing-intl-segmenter` (pretext's break step still needs `Intl.Segmenter`).
- Sibling recipes: `rtl-arabic.md` (get `segLevels` for the bidi/itemize steps before shaping), `webgl-sdf-text.md` (consume per-glyph positions to build a SDF/MSDF atlas and draw quads), `vertical-cjk.md` (vertical writing modes need the shaper's `yAdvance` / `vert`/`vrt2` advances — `placeRuns` only approximates columns using horizontal advance), `svg-typography.md` (string-level SVG `<tspan>` rendering when you do *not* need per-glyph paths).
