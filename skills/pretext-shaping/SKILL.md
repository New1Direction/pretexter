---
name: pretext-shaping
description: Use when you need per-glyph or per-cluster metrics beyond pretext's line-level extents — caret hit-testing, decoration/underline rects, tight ink bounds, glyph IDs and advances for a SDF/WebGL atlas, ligature/complex-script (Arabic, Indic) shaping, vertical vert/vrt2 advances, or font-unit positions — via Canvas TextMetrics, DOM Range.getBoundingClientRect, the pretext_glyph_metrics MCP tool, or a HarfBuzz/fontkit/opentype.js shaper.
---

# pretext-shaping — per-glyph metrics & shaping

pretext (`prepareWithSegments` + `layoutWithLines` / the line/range APIs) decides
**where lines break** and gives each line's `text` and measured `width`. It does
**not** give glyph positions: its cached segment widths are canvas `measureText`
line-break widths, "not exact glyph-position data for reconstructing Arabic /
mixed-direction x-coordinates" (`../api.md`). So per-glyph and per-cluster geometry
comes from the browser's text engine or a real shaper. This skill is the three
tiers, when each is enough, and the toolkit's `pretext_glyph_metrics` MCP tool.

The toolkit positions whole **lines** ([`../../lib/place-runs.ts`](../../lib/place-runs.ts),
[`../../lib/layout-box.ts`](../../lib/layout-box.ts)) and the renderers
([`../../lib/render.ts`](../../lib/render.ts)) draw runs as text strings — the
platform shapes them. You reach for this skill only when you must paint or
measure below the line.

## Decision aid — pick the lowest tier that is enough

| You need | Tier | Source |
| --- | --- | --- |
| Whole-string advance / ink box (ascent, descent, sides) | 1 — Canvas `TextMetrics` | `ctx.measureText(text)` |
| Per-grapheme advance for monotonic Latin caret math | 2a — incremental `measureText` + `Intl.Segmenter` | **approximate** (kerning/ligatures/bidi lossy) |
| The browser's real laid-out cluster rect (post-kerning/bidi) | 2b — DOM `Range.getBoundingClientRect` | line-box rect, not ink; not 1:1 for ligated/RTL |
| All of Tier 1 + 2 from real Chromium, no page wiring | MCP | `pretext_glyph_metrics({ text, font })` |
| Glyph IDs, ligature decomposition, complex-script/font-unit positions | 3 — HarfBuzz / fontkit / opentype.js | a real shaper (raw font bytes) |

**Stop at the browser tiers** for caret math, underlines, and tight bounds on
Latin/LTR. **Go to Tier 3** only when you must paint individual glyphs (SDF/WebGL
atlas), decompose ligatures, or shape Arabic/Indic/vertical text. No browser
exposes a glyph-level shaping API.

## Tier 1 + 2 — browser metrics (verified field split)

```ts
// Tier 1: Canvas measureText → TextMetrics. Use the SAME named font shorthand you
// measured pretext with (system-ui resolves differently canvas vs DOM — unsafe).
const FONT = '500 17px Inter'
const ctx = document.createElement('canvas').getContext('2d')!
ctx.font = FONT
const m = ctx.measureText('Affinity')
// Chromium-portable (~95%): width (the pen advance pretext also sums),
// actualBoundingBoxLeft/Right/Ascent/Descent (ink box; Left/Right are from the pen
// origin), fontBoundingBoxAscent/Descent.
// Firefox/Safari ONLY — feature-detect, do NOT assume on Chromium:
//   emHeightAscent, emHeightDescent, hangingBaseline, alphabeticBaseline, ideographicBaseline
if ('emHeightAscent' in m) { /* safe to read */ }

// Tier 2a: per-grapheme advance via cumulative substrings. APPROXIMATE — a kern like
// A↔V is baked into the cumulative delta; ligatures/complex/bidi break the assumption.
const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
let prefix = '', prev = 0
for (const { segment } of seg.segment('Affinity')) {
  prefix += segment
  const cumulative = ctx.measureText(prefix).width
  const advance = cumulative - prev // this grapheme's slice
  prev = cumulative
}

// Tier 2b: real laid-out cluster rect via DOM Range. Post-kerning/bidi truth, but the
// LINE-BOX rect (no ink side-bearings) and NOT 1:1 for ligated/RTL clusters.
// el.style.whiteSpace = 'pre' (pretext already chose the breaks — never let it re-wrap).
// range.setStart/End use UTF-16 offsets; subtract el.getBoundingClientRect() for box-local.
```

## MCP tool — `pretext_glyph_metrics` (Phase 2)

Returns Tier 1 + Tier 2 from a real headless Chromium in one call, and — when you
pass `fontUrl` — the HarfBuzz shaped glyphs too. Gated by `PRETEXT_ENABLE_LAYOUT=1`
(it launches a browser).

```ts
pretext_glyph_metrics({ text, font, fontFaceCss?, fontUrl? })
// → Canvas TextMetrics
//   + per-grapheme { advance, cumulative, box }
//   + (only when fontUrl is given) HarfBuzz glyphs
//       { glyphId, cluster, xAdvance, yAdvance, xOffset, yOffset }   ← already px-scaled
// fontFaceCss registers a web font; fontUrl additionally yields TRUE shaped glyphs.
```

The sibling `pretext_render_preview({ text, font, width, height?, lineHeight, align?, writingMode? })`
returns a PNG of the laid-out box if you want to eyeball placement.

## Tier 3 — true shaping (HarfBuzz / fontkit / opentype.js)

You need the **raw font bytes** (a `.ttf`/`.otf`/`.woff` you `fetch`), not a CSS
string. The shaper and pretext do disjoint jobs: **pretext breaks**, the **shaper
shapes**; you own **bidi** and **reorder**.

```ts
import hbjs from 'harfbuzzjs/hbjs.js'
const hb = hbjs(wasmInstance)            // wasmInstance from WebAssembly.instantiate(hb.wasm)
const blob = hb.createBlob(fontUint8)
const face = hb.createFace(blob, 0)      // 0 = first face (TTC collections have more)
const font = hb.createFont(face)
const buf = hb.createBuffer()
buf.addText(text)                        // a SINGLE-direction, single-script, single-font run
buf.guessSegmentProperties()             // HarfBuzz does NOT run Unicode bidi — itemize first (UAX #9)
hb.shape(font, buf)
const glyphs = buf.json()                // [{ g: glyphId, cl: cluster, ax, ay, dx, dy }]
// ax/ay/dx/dy are in FONT UNITS — scale by fontSizePx / face.upem (read upem per-face; not 1000/2048).
// cl = cluster maps back to UTF-16; ligated/reordered glyphs share/skip clusters — not 1 glyph per char.
// Place at pen + dx*scale (baseline y - dy*scale), then advance pen by ax*scale. Free every create*() handle.
```

- **fontkit** (pure JS, no WASM): `font.layout(text)` → `GlyphRun { glyphs, positions:[{ xAdvance, yAdvance, xOffset, yOffset }] }`, also font units (scale by `font.unitsPerEm`). Broad coverage, not HarfBuzz-identical.
- **opentype.js**: lightest; cmap + advances + basic ligatures only, **no real complex shaping** — plain LTR Latin only.
- **Vertical writing-mode**: exact column advance needs the shaper's `vert`/`vrt2` (`yAdvance`); `placeRuns` only approximates columns using the horizontal advance as a proxy ([`../../lib/place-runs.ts`](../../lib/place-runs.ts)).

To wire glyphs back to toolkit line geometry: keep `makeLayoutBox` /`placeRuns` for
line positions, then for each `PositionedRun` shape `run.text` and paint at
`run.x + xOffset`, baseline `run.y + run.baseline - yOffset`.

## Recipes

- [per-glyph-metrics](../../knowledge/recipes/per-glyph-metrics.md) — Tier 1/2a/2b in full, plus the `pretext_glyph_metrics` path.
- [harfbuzz-shaping](../../knowledge/recipes/harfbuzz-shaping.md) — Tier 3 end to end: the bidi → itemize → shape → break → reorder → render pipeline and where pretext sits.

## Related skills

- **pretext** — the hub skill that routes among these.
- **pretext-measure** — height / line count via `prepare` + `layout`, no per-glyph work.
- **pretext-manual-layout** — line/cursor/range APIs that feed the line text you then shape.
- **pretext-rich-inline** — styled inline runs (`@chenglou/pretext/rich-inline`); shape each fragment yourself.
- **pretext-typography** — balanced rag, shrink-wrap, justification at the line level.
- **pretext-render** — line-level DOM / Canvas / SVG renderers ([`../../lib/render.ts`](../../lib/render.ts)) when you do *not* need per-glyph control.

Pretext 1.x does not expose bidi embedding levels. Use a separate bidi resolver before glyph shaping; never derive visual x-coordinates from segment widths.
