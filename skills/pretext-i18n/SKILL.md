---
name: pretext-i18n
description: Use when measuring or laying out multilingual text with @chenglou/pretext — Arabic/Hebrew RTL and bidi, mixed LTR/RTL paragraphs, CJK (Chinese/Japanese/Korean) and Hangul line breaking, word-break keep-all vs character breaking, Southeast Asian scripts (Thai, Khmer, Lao, Myanmar), soft hyphens, segmentation locale via setLocale, Intl.Segmenter requirements, or per-segment bidi levels (segLevels) for custom RTL rendering.
---

Multilingual line breaking, height, and manual layout across scripts. The break engine is script-aware on its own — Case A (height / line count) needs nothing special. The work here is opting into the right break policy and knowing what the rich handle does and does not give you for custom rendering.

For the two-phase model, signatures, and types, see ../../knowledge/api.md. For artistic correctness (justification, hanging punctuation, script-appropriate measure), see ../../knowledge/typography.md.

## Decision aid

- **Just need height / line count** for any script (incl. Arabic, Hebrew, CJK, Thai)? `prepare()` + `layout()`. The engine breaks bidi and complex scripts correctly with no extra flags. → sibling `pretext-measure`.
- **CJK / Hangul, want cohesive runs** (not per-character breaking)? `prepare(text, font, { wordBreak: 'keep-all' })`. Overlong runs still fall back to grapheme breaking (`overflow-wrap: break-word`), so keep-all suppresses *ordinary* intra-CJK breaks, not the last-resort fallback.
- **Render RTL/bidi lines yourself** (canvas/SVG) and need run order? `prepareWithSegments()` exposes `segments` and `segLevels` (per-segment bidi embedding levels). → sibling `pretext-manual-layout`.
- **Long words need sanctioned breaks**? Insert U+00AD soft hyphens *before* prepare; render with `layoutWithLines()`.
- **Need a specific segmentation locale** (e.g. a CJK locale different from the runtime default)? `setLocale(locale)` before preparing. It clears caches and affects only future `prepare()` calls.

## The crucial bidi caveat

`prepareWithSegments()` carries `segLevels: Int8Array | null` — one bidi embedding level per prepared segment (even = LTR run, odd = RTL run), index-aligned with `segments`. It is `null` when the text has no RTL characters. The line-breaking APIs do **not** read it; it exists only for callers rendering lines manually.

Cached **segment widths are browser-canvas widths for line-breaking decisions — NOT exact glyph-position data**. They are correct for "where does this line wrap," but they cannot reconstruct per-glyph x-coordinates for custom Arabic shaping or mixed-direction visual placement. `segLevels` tells you run *order/direction*, not pixel offsets. For visual x-positions in custom RTL rendering, measure against the browser/canvas at paint time.

## Southeast Asian scripts (Thai / Khmer / Lao / Myanmar)

These scripts wrap at no-space word boundaries that depend on `Intl.Segmenter`. Pretext breaks them via the same `prepare()` + `layout()` path. From upstream notes (reference/AGENTS.md): explicit zero-width separators in clean source text are useful signal (Khmer); contextual ASCII quotes matter (Thai); Myanmar punctuation/medial-glue keeps survive. Trust browser `Range`-based diagnostics over span-probing when verifying these — span units can perturb line breaking. There is no SE-Asian-specific option; correctness rides on the segmenter and the locale you set.

## Pitfalls (see ../../knowledge/pitfalls.md)

- **missing-intl-segmenter** — the runtime requires `Intl.Segmenter` + Canvas 2D `measureText`; `prepare()` throws where they are absent (older browsers, SSR/Node). Feature-guard and fall back. This is the load-bearing requirement for *all* multilingual segmentation.
- **font-not-synced-to-css** — measure with the exact canvas `font` that renders the text (e.g. `'17px "Noto Naskh Arabic"'`). A different family/size silently mispredicts.
- **system-ui-unsafe** — use a named font; `system-ui` resolves differently on canvas vs DOM on macOS.
- **prepare-vs-preparewithsegments-misuse** — `segLevels`/`segments`/line APIs need `prepareWithSegments()`; `prepare()` is the opaque fast handle.
- **lineheight-not-synced** — `lineHeight` is a layout-time arg; resolve unitless CSS `line-height` to px.
- **materialize-in-hot-loop** — when probing widths over RTL/CJK ranges, use `walkLineRanges` / `measureLineStats`; materialize only the lines you draw.

## Minimal verified snippets

CJK / Hangul keep-all (height path):
```ts
import { prepare, layout } from '@chenglou/pretext'

// keep-all glue is HORIZONTAL-only work done once at prepare() time.
const prepared = prepare('한국어테스트 텍스트, 春天到了中文测试', '16px Inter', { wordBreak: 'keep-all' })
const { height, lineCount } = layout(prepared, 320, 24) // 320px width, 24px line height
// On resize, rerun ONLY layout(prepared, nextWidth, 24).
```

RTL / bidi with per-segment levels for custom rendering:
```ts
import { prepareWithSegments, walkLineRanges, materializeLineRange, type LayoutLineRange } from '@chenglou/pretext'

const prepared = prepareWithSegments('بدأت الرحلة 🚀 AGI is here', '17px "Noto Naskh Arabic"')
// segLevels is documented for custom bidi rendering; read via a cast (the public type surfaces only `segments`).
const segLevels = (prepared as unknown as { segLevels: Int8Array | null }).segLevels // even = LTR run, odd = RTL run; null if no RTL chars
const segments = prepared.segments   // string[] (public), index-aligned with segLevels

walkLineRanges(prepared, 320, (range: LayoutLineRange) => {
  const line = materializeLineRange(prepared, range) // text only for lines you render
  // For each segment index s on this line, guard with segLevels?.[s] to decide run order.
  // Levels give direction/order, NOT glyph x-coordinates — ask the canvas for those at paint time.
})
```

Soft hyphens: insert U+00AD into the source string *before* `prepareWithSegments()`; a chosen break materializes a trailing `-` in `layoutWithLines()` line text. Unbroken soft hyphens stay invisible. There is no automatic hyphenation engine.

## Recipes

- ../../knowledge/recipes/rtl-arabic.md — Arabic/Hebrew/mixed bidi: height path + custom rendering with `segLevels`, and the glyph-position caveat in full.
- ../../knowledge/recipes/cjk-keep-all.md — `{ wordBreak: 'keep-all' }` semantics, script-boundary breaks, grapheme fallback.
- ../../knowledge/recipes/soft-hyphenation.md — U+00AD placement and trailing-hyphen materialization.

## See also

`pretext` (hub), `pretext-measure` (height-only path), `pretext-manual-layout` (line/range APIs, cursors), `pretext-rich-inline` (mixed-font inline flow), `pretext-typography` (script-appropriate measure & justification). Commands: `/pretext-review`, `/pretext-explain`.
