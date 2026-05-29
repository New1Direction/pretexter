---
name: pretext-css
description: Use when syncing pretext to real CSS — reading getComputedStyle (font shorthand / resolved line-height px / letter-spacing / white-space / word-break) so measurement never desyncs from paint; preventing layout shift / CLS with zero-CLS @font-face fallbacks (size-adjust + ascent/descent/line-gap-override); uncapped text-wrap: balance and pretty (orphan control); fitting text to a fixed box and emitting clamp() fluid type; computing intrinsic min-content / max-content / fit-content widths; reserving block height before paint via CSS custom properties; or predicting where -webkit-line-clamp cuts and building a "…N more" affordance.
---

# pretext-css — the no-reflow CSS oracle

pretext predicts the **height, line count, and break positions CSS will paint**, because it measures with the *same inputs* CSS resolves: the font shorthand, line-height in px, letter-spacing, `white-space: normal | pre-wrap`, `word-break: normal | keep-all`, `overflow-wrap: break-word`, `tab-size: 8`. The loop: read CSS-resolved inputs **in** (getComputedStyle), measure once, push results **back** as reserved height / width / custom properties — no measure→reflow→adjust. Once pretext owns the breaks you can set `white-space: nowrap` so the browser never re-wraps.

Verify every pretext signature against [`../../knowledge/api.md`](../../knowledge/api.md). The toolkit helpers below live in [`../../lib`](../../lib). Hub: **pretext**. Height/lineCount only: **pretext-measure**. Per-line text & widths: **pretext-manual-layout**. Painting runs: **pretext-render**. Fonts/locale: **pretext-typography**.

## 1. Sync inputs from CSS — `fontFromElement` / `fontFromStyle`

The single highest-leverage fix against font/line-height desync. Read the element's *resolved* style and hand pretext the same numbers. `fontFromStyle` is pure (takes a `getComputedStyle`-shaped object); `fontFromElement` wraps it.

```ts
import { fontFromElement } from '../../lib/css-sync.ts'
import { prepare, layout } from '@chenglou/pretext'

const { font, lineHeight, options, warnings } = fontFromElement(el)
// font: '500 17px Inter'  lineHeight: 24  options: { letterSpacing?, whiteSpace?, wordBreak? }
const { height, lineCount } = layout(prepare(text, font, options), el.clientWidth, lineHeight)
```

Watch `warnings`: line-height `'normal'` carries no px (resolve it — defaults to 1.2× size with a warning); `system-ui` is unsafe on macOS (substitute the concrete resolved family); `white-space`/`word-break` outside the modeled surface tell you to fall back to DOM measurement. `font-feature-settings`, `font-variation-settings`, and `optical-sizing` are **not** modeled. Recipe: [`../../knowledge/recipes/css-sync.md`](../../knowledge/recipes/css-sync.md).

## 2. Zero-CLS web fonts — `computeFontOverrides` + `pretext_font_fallback`

Make a *local* fallback occupy the web font's exact box, so the swap-in causes no shift. Pure formula:

```ts
import { computeFontOverrides } from '../../lib/font-fallback.ts'
// web/fallback: { ascent, descent, lineGap?, unitsPerEm, avgAdvance } at a common probe size
const { css } = computeFontOverrides(web, fallback, {
  family: 'Inter', fallbackFamily: 'Inter Fallback', localName: 'Arial',
})
// size-adjust = web.avgAdvance / fallback.avgAdvance
// ascent/descent/line-gap-override = web.{...} / (web.unitsPerEm * size-adjust), as %
```

`css` is a ready `@font-face` block. To *measure* the metrics in real Chromium and get the CSS in one shot, call the MCP tool `pretext_font_fallback({ webFamily, webFontUrl?, fallbackFamily? })`. Support: `size-adjust` + the override descriptors are broad (Chrome 87+ / FF 89+ / Safari). Recipe: [`../../knowledge/recipes/zero-cls-fonts.md`](../../knowledge/recipes/zero-cls-fonts.md).

## 3. Uncapped balance / pretty — `balanceWidth` / `prettyWidth`

CSS `text-wrap: balance` is capped (~6 lines Chrome, ~10 Firefox); `text-wrap: pretty` is narrow (no Firefox as of 2026). These have **no cap** and work on any surface with a tunable objective. Wire the probe to `walkLineRanges` / `measureLineStats` (no string allocation), then `layoutWithLines` once at the chosen width.

```ts
import { balanceWidth, prettyWidth } from '../../lib/balance.ts'
const balanced = balanceWidth((w) => measureLineStats(prepared, w).lineCount, maxWidth)
const pretty   = prettyWidth(
  (w) => { const s = measureLineStats(prepared, w); return { lineCount: s.lineCount, lastLineWidth: s.lastLineWidth } },
  maxWidth, { minLastLineRatio: 0.25 }, // forbid a runt last line (orphan)
)
```

`searchNarrowestWidth(accept, hi, lo?)` is the shared monotonic binary search. Recipes: [`../../knowledge/recipes/balanced-text.md`](../../knowledge/recipes/balanced-text.md), [`../../knowledge/recipes/balance-pretty.md`](../../knowledge/recipes/balance-pretty.md).

## 4. Fit text to a box → `clamp()` fluid type — `fitFontSize` / `toClamp`

```ts
import { fitFontSize, toClamp } from '../../lib/css-bridge.ts'
const size = fitFontSize(
  (px) => layout(prepare(text, `${px}px ${family}`), boxW, px * 1.2).height <= boxH,
  { min: 12, max: 48 },
)
el.style.fontSize = toClamp(size, 4, 48) // clamp(<size>px, 4vw, 48px)
```

`fitFontSize` binary-searches the largest size whose `fits` predicate holds. Recipe: [`../../knowledge/recipes/fit-to-box.md`](../../knowledge/recipes/fit-to-box.md).

## 5. Intrinsic sizes + height reservation — `intrinsicSizes` / `cssVars` / `lineClampInfo`

Map pretext widths to CSS keywords: `measureNaturalWidth` ≈ **max-content**; the longest unbreakable run ≈ **min-content**; `measureLineStats(cap).maxLineWidth` ≈ **fit-content**.

```ts
import { intrinsicSizes, cssVars, lineClampInfo } from '../../lib/css-bridge.ts'
const { minContent, maxContent, fitContent } = intrinsicSizes({ naturalWidth, widestWord, wrappedMax })

// Reserve block height before paint (one pass, no CLS):
const vars = cssVars({ lineCount, blockHeight, blockWidth })
// { '--lines', '--block-h': '<px>', '--fit-size': '<px>' }  → set on the element, size with var(--block-h)
for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
```

Recipes: [`../../knowledge/recipes/intrinsic-sizes.md`](../../knowledge/recipes/intrinsic-sizes.md), [`../../knowledge/recipes/server-side-height.md`](../../knowledge/recipes/server-side-height.md).

## 6. Predict `-webkit-line-clamp` — `lineClampInfo`

Only `-webkit-line-clamp` ships (standard `line-clamp` is unshipped). Predict the cut line and the hidden count:

```ts
const { lineCount } = layout(prepared, w, lineHeight)
const { clamped, visibleLines, hiddenLines } = lineClampInfo(lineCount, 3)
// clamped → render "…{hiddenLines} more"; reserve visibleLines * lineHeight
```

Recipe: [`../../knowledge/recipes/line-clamp.md`](../../knowledge/recipes/line-clamp.md).

## Modern-CSS support note (2026)

- `@font-face` `size-adjust` + `ascent/descent/line-gap-override`: **broad** (Chrome 87+ / FF 89+ / Safari) — the zero-CLS technique above.
- `text-wrap: balance`: broad but **capped** (~6 lines Chrome / ~10 FF). `text-wrap: pretty`: **narrow** (no Firefox). Use `balanceWidth` / `prettyWidth` — uncapped, every browser, Canvas/SVG too.
- `-webkit-line-clamp` only; standard `line-clamp` unshipped → predict with `lineClampInfo`.
- Houdini CSS **Layout API** (`registerLayout`): flag-only Chromium, and worklets have **no canvas / no Intl.Segmenter**, so a pretext LayoutWorklet is **not viable** — run pretext on the **main thread** instead. (Paint API is Chromium-stable only.)
