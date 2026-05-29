# Zero-CLS Web Fonts via @font-face Metric Overrides

**Problem:** A web font loads after first paint. Until it arrives the browser renders a local fallback (Arial, etc.) whose glyphs are a different size, so the text block is a different height. When the web font swaps in, the block reflows — a font-swap layout shift (CLS). You want the fallback to occupy the *exact same box* as the web font, so the swap is invisible and CLS is zero.

**Target(s):** DOM/React (any browser shipping `@font-face` descriptor overrides: Chrome 87+, Firefox 89+, Safari 16.4+). The technique is pure CSS — no JS at runtime, no FOUT mitigation hacks.

**Minimal correct code:**

```ts
import { computeFontOverrides, type FontMetrics } from '../../lib/font-fallback.ts'

// Metrics for both faces, on a COMMON unitsPerEm basis and a common probe size.
// Read these from the font tables (hhea/OS-2 ascent/descent, head.unitsPerEm) or
// from Canvas TextMetrics measured at `unitsPerEm` px (fontBoundingBoxAscent/Descent).
// `avgAdvance` is the mean glyph advance over ONE representative string, measured for
// BOTH fonts at the SAME font size (the probe size cancels out in the ratio).
const web: FontMetrics = {
  ascent: 1947,      // font units (or px), same unit basis as unitsPerEm
  descent: 494,      // positive magnitude
  lineGap: 0,
  unitsPerEm: 2048,
  avgAdvance: 56.3,  // mean advance over the sample string, at the common probe size (px)
}
const fallback: FontMetrics = {
  ascent: 1854,
  descent: 434,
  lineGap: 67,
  unitsPerEm: 2048,
  avgAdvance: 52.4,  // same sample string, same probe size, measured in Arial
}

const overrides = computeFontOverrides(web, fallback, {
  family: 'Inter',                 // the real web family, for the usage comment
  fallbackFamily: 'Inter Fallback', // the name you give the override @font-face
  localName: 'Arial',              // the local() face the override reshapes
})

console.log(overrides.css)
// @font-face {
//   font-family: 'Inter Fallback';
//   src: local('Arial');
//   size-adjust: 107.4%;
//   ascent-override: 88.5%;
//   descent-override: 22.5%;
//   line-gap-override: 0%;
// }
// /* then: font-family: 'Inter', 'Inter Fallback', sans-serif; */

// overrides also exposes the raw numbers if you emit the CSS yourself:
// { sizeAdjust, ascentOverride, descentOverride, lineGapOverride, css }
```

The formula `computeFontOverrides` applies (verified against Chrome's font-fallbacks guidance):

```
size-adjust       = avgAdvance(web) / avgAdvance(fallback)              (as %)
ascent-override   = web.ascent  / (web.unitsPerEm * size-adjust-ratio)  (as %)
descent-override  = |web.descent| / (web.unitsPerEm * size-adjust-ratio) (as %)
line-gap-override = (web.lineGap ?? 0) / (web.unitsPerEm * size-adjust-ratio) (as %)
```

**The easy path (no manual measuring):** the MCP tool `pretext_font_fallback` measures both faces in real Chromium and returns the same CSS:

```ts
// MCP tool call — measures `webFamily` and `fallbackFamily` in headless Chromium,
// then runs computeFontOverrides for you.
const result = await pretext_font_fallback({
  webFamily: 'Inter',
  webFontUrl: 'https://example.com/fonts/Inter.woff2', // optional: loaded as `webFamily`
  fallbackFamily: 'Arial',                              // optional, defaults to 'Arial'
})
// result.overrides.css is the ready-to-paste @font-face block (font-family: 'Inter Fallback').
// result.metrics.{web,fallback} are the FontMetrics it measured; result.webAvailable tells
// you whether the web face actually loaded (false → the size-adjust ratio is meaningless).
```

Paste the emitted `@font-face` and set `font-family: 'Inter', 'Inter Fallback', sans-serif;` on the text. Before the web font loads the browser uses `'Inter Fallback'` (local Arial, reshaped to Inter's box); after it loads it switches to `'Inter'` — same height, no shift.

**Why it's correct:**

- `size-adjust` rescales the fallback's em so its average advance matches the web font's, equalizing horizontal extent (and thus line-break points and wrapped height). The ratio is `avgAdvance(web) / avgAdvance(fallback)`; the probe size cancels because both advances are measured at the same size, so any common probe works.
- `ascent-override` / `descent-override` / `line-gap-override` pin the fallback's vertical metrics to the web font's, computed *after* `size-adjust` is applied — that is why each is divided by `unitsPerEm * size-adjust-ratio`. This makes one line of the fallback exactly as tall as one line of the web font, so block height matches even when `line-height: normal` derives from font metrics.
- All four are CSS `@font-face` descriptors resolved by the browser at zero runtime cost; nothing runs on the main thread when the swap happens, so there is no JS-induced jank either.
- `computeFontOverrides` is a pure formula. Its only inputs are the two `FontMetrics`. Whoever supplies accurate `ascent/descent/unitsPerEm/avgAdvance` (font tables, Canvas `TextMetrics`, or the `pretext_font_fallback` tool) gets correct overrides; the tool does the Chromium-side measurement so you do not hand-read tables.
- `pretext_font_fallback` measures `fontBoundingBoxAscent/Descent` at `unitsPerEm = 1000` px and `avgAdvance` over a letter-frequency sample at 100px, then names the override face `` `${webFamily} Fallback` `` and emits `src: local(<fallbackFamily>)`. `TextMetrics` exposes no line-gap, so the tool reports `lineGap: 0` (→ `line-gap-override: 0%`); if your web font has a non-zero `hhea`/`OS-2` line gap, supply `web.lineGap` from the font tables to `computeFontOverrides` directly for an exact gap override.
- This is the same no-reflow discipline pretext uses elsewhere: feed CSS-resolved inputs in, push the result back into CSS. Here the "result" is the override `@font-face` that makes two faces share one box. (For a separate concern — keeping pretext's own measurement font in sync with what the browser paints — use `fontFromElement(el)` / `fontFromStyle(cs)` to read the resolved `font` shorthand; `system-ui` is unsafe to measure on macOS, pitfall `system-ui-unsafe`.)

**Grounded in:** [`../../lib/font-fallback.ts`](../../lib/font-fallback.ts) (`computeFontOverrides(web, fallback, { family, fallbackFamily, localName })` → `{ sizeAdjust, ascentOverride, descentOverride, lineGapOverride, css }`; `FontMetrics = { ascent, descent, lineGap?, unitsPerEm, avgAdvance }`; the size-adjust / ascent-override / descent-override / line-gap-override formula in the file header). The MCP tool is `pretext_font_fallback({ webFamily, webFontUrl?, fontFaceCss?, fallbackFamily?, localName?, sample? })` from `mcp/src/font-fallback-tool.ts`, which measures both faces in real Chromium (Canvas `TextMetrics` on a UPM=1000 basis, average advance at 100px) and feeds the pure formula. CSS descriptor support: `size-adjust` + `ascent-override` / `descent-override` / `line-gap-override` ship in Chrome 87+, Firefox 89+, Safari 16.4+. The font-not-synced family of pitfalls and `fontFromStyle`/`fontFromElement` live in [`../../lib/css-sync.ts`](../../lib/css-sync.ts); the pretext measurement surface is [`../api.md`](../api.md).

**Related:**

- Pitfalls: `font-not-synced-to-css` (the override only helps if your *content* CSS lists `'Inter', 'Inter Fallback', sans-serif` in that order), `system-ui-unsafe` (never derive metrics from an unnamed `system-ui` face — substitute the concrete resolved family first). Out of scope: `font-feature-settings`, `font-variation-settings`, and `font-optical-sizing` are not modeled, so optical-size or feature-driven advance changes are not captured by `avgAdvance`.
- Sibling recipes: [`measure-height-react.md`](measure-height-react.md) (reserve the block height pretext predicts — pairs with metric overrides to kill the *other* CLS source), [`overflow-guard.md`](overflow-guard.md) (predicting clamp/overflow once breaks are stable), [`render-dom.md`](render-dom.md) (re-run `layoutBox` on `document.fonts.ready`, since the fallback and web faces still differ at the sub-pixel level even with overrides).
