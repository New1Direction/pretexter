# Largest Font-Size That Fits a Fixed Box

**Problem:** You have a fixed box (`width` × `height`) and a string, and you want the *largest* `font-size` at which the text still fits — wraps to at most the lines the box can hold AND never breaks inside a word. CSS has no "fit text to box" primitive; the usual workaround is a measure → shrink → re-measure loop against `getBoundingClientRect`, which reflows on every step. Here the search is pure arithmetic over pretext, and the result is a single exact `px` value (or a fluid `clamp()`).

**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun. The search is pure measurement; only the final emit (set `font-size` / `ctx.font`) is renderer-specific.

**Minimal correct code:**
```ts
import { prepareWithSegments, layout, measureNaturalWidth } from '@chenglou/pretext'
import { fitFontSize, toClamp } from '../../lib/css-bridge.ts'

// One source of truth for the font FAMILY + weight. Only the px size varies per probe,
// so we rebuild the canvas shorthand from this each time.
const FAMILY = '600 {SIZE}px Inter' // a NAMED font, never system-ui
const fontAt = (size: number) => FAMILY.replace('{SIZE}', String(size))

// The box we must fit into (content box, px) and how line-height tracks size.
const BOX_W = 320
const BOX_H = 96
const LINE_HEIGHT_RATIO = 1.25 // CSS line-height: 1.25 → lineHeightPx = size * 1.25

const TEXT = 'Pretexter fits this headline to the box'

// fits(size): re-prepare AT THIS SIZE (the font shorthand changed), then check
//   (1) it wraps to lines the box can hold:  lineCount * lineHeightPx <= BOX_H
//   (2) no mid-word break:  the longest unbreakable run still fits in BOX_W.
// Smaller sizes always satisfy both, so fits is monotonic — fitFontSize can binary-search it.
function fits(size: number): boolean {
  const font = fontAt(size)
  const prepared = prepareWithSegments(TEXT, font) // re-prepare: size is a prepare-time input
  const lineHeightPx = size * LINE_HEIGHT_RATIO

  // (1) vertical fit — pretext predicts the exact line count the browser will paint.
  const { lineCount } = layout(prepared, BOX_W, lineHeightPx)
  if (lineCount * lineHeightPx > BOX_H) return false

  // (2) no break inside a word. measureNaturalWidth walks at infinite width, so its only
  // wraps are hard breaks — for single-paragraph text it is the widest unbreakable run
  // (≈ CSS min-content). If that run exceeds BOX_W, CSS would break_word mid-grapheme.
  if (measureNaturalWidth(prepared) > BOX_W) return false

  return true
}

// Binary-search the largest integer size in [min, max] where fits(size) is true.
const best = fitFontSize(fits, { min: 8, max: 72 }) // e.g. 34

// Emit A: an exact px value. Set it on the element / canvas and lock the wraps:
//   el.style.fontSize = `${best}px`
//   el.style.whiteSpace = 'nowrap'  // pretext already owns the breaks — stop the browser re-wrapping
// (Canvas/SVG: ctx.font = fontAt(best), or font-size={best} on <text>.)

// Emit B: a fluid clamp() so the size also scales with the viewport between two boxes.
// Compute `best` at the smallest box and at the largest box, then bridge them with a vw slope.
const minPx = fitFontSize(fits, { min: 8, max: 72 }) // size at the smallest viewport box
const maxPx = 48 // cap so it never grows past the design ceiling
const preferredVw = 4 // chosen so (vw * 100vw) lands near the per-width fit between min and max
const fluid = toClamp(minPx, preferredVw, maxPx) // 'clamp(34px, 4vw, 48px)'
//   el.style.fontSize = fluid
```

`measureNaturalWidth` only exists on the segment-bearing handle, so this recipe uses `prepareWithSegments` (not `prepare`). If you do not need the mid-word-break guard — e.g. the box is wide enough that words never overflow — `prepare` + `layout` alone is enough and slightly cheaper.

**Why it's correct:**
- `fitFontSize(fits, { min, max })` (`lib/css-bridge.ts`) binary-searches `[min, max]` for the largest integer size where `fits(size)` is true, *assuming smaller sizes always fit*. Both predicates are monotonic in size — a smaller font wraps to fewer-or-equal lines (shorter, shorter line-height) and has a narrower longest run — so the assumption holds and the search is valid. It returns `best` (the largest passing size), defaulting `min` to `1`.
- **Re-preparing inside `fits` is correct, not a pitfall.** `font` (including its `px` size) is a `prepare()` / `prepareWithSegments()` input, and each probe uses a *different* size, so it is genuinely different prepared text. The `rerun-prepare-on-resize` pitfall is about re-preparing when only the *width* changed — there `layout()` alone suffices and `prepare()` must be reused. Here the size itself changed, so a fresh `prepareWithSegments` per size is required. `layout()` is horizontal-only-aware: `lineHeight` is passed at layout time, never to prepare (pitfall `prepare-does-horizontal-only`).
- The vertical check `lineCount * lineHeightPx <= BOX_H` uses pretext as a no-reflow CSS oracle: `layout(prepared, BOX_W, lineHeightPx)` returns the exact `lineCount` the browser will paint for the same font shorthand, resolved line-height, and `BOX_W`, because pretext shares CSS's `white-space: normal` + `overflow-wrap: break-word` break rules. `lineHeightPx = size * ratio` because line-height scales with the font size you are searching.
- The mid-word-break check uses `measureNaturalWidth(prepared)`, which walks at `Number.POSITIVE_INFINITY` and so only ever breaks on *hard* breaks; for a single line/paragraph it is the widest unbreakable run (≈ CSS `min-content`). If that run is wider than `BOX_W`, CSS would be forced to break inside the word at grapheme boundaries — exactly the "mid-word break" we reject. Comparing it to `BOX_W` is therefore the no-mid-word-break guard. (If your text contains hard `\n` breaks under `pre-wrap`, `measureNaturalWidth` returns the widest *forced* line, not a single word; in that case compare each word's natural width instead.)
- Emit A returns an **exact `px`**. After applying it, set `white-space: nowrap` so the browser never re-wraps: pretext already chose the breaks against `BOX_W`, and locking the size to that one width means the layout is fixed.
- Emit B uses `toClamp(minPx, preferredVw, maxPx)` (`lib/css-bridge.ts`), which assembles `clamp(${minPx}px, ${preferredVw}vw, ${maxPx}px)` verbatim — a fluid-type value where the preferred term is a `vw` slope and the bounds are `px`. Use it when the box itself is responsive: pick `minPx` as the fit at the smallest box, `maxPx` as a design cap, and a `vw` slope that interpolates between them. The `px` bounds keep the size from collapsing or exploding past the box at the extremes.
- `FAMILY` must be the exact family + weight the element renders with, and the renderer must use `fontAt(best)` — same family/weight, the chosen size — or the measured wraps drift from the painted ones (pitfalls `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`). Use a named font; `system-ui` resolves differently in canvas vs DOM on macOS (pitfall `system-ui-unsafe`). If the CSS sets `letter-spacing`, pass it as `prepareWithSegments(TEXT, font, { letterSpacing: n })` so each probe accounts for it (pitfall `letterspacing-not-synced`).
- Empty text makes `layout()` return `{ lineCount: 0, height: 0 }`, so every size "fits" and the search returns `max`. If an empty box should still reserve one line, clamp with `Math.max(1, lineCount) * lineHeightPx` inside `fits` (pitfall `empty-string-height-clamp`). Runtime requirement: `Intl.Segmenter` + Canvas 2D `measureText` wherever the search runs (pitfall `missing-intl-segmenter`).

**Grounded in:** [`../../lib/css-bridge.ts`](../../lib/css-bridge.ts) (`fitFontSize` — the binary search over a monotonic `fits` predicate; `toClamp` — the fluid `clamp()` assembler) and [`../api.md`](../api.md) (`prepareWithSegments` + `layout` two-phase model and sync rules; `measureNaturalWidth` returns the widest forced line / longest unbreakable run; `font` and `letterSpacing` as prepare-time inputs, `lineHeight` as a layout-time input).

**Related:**
- Pitfalls: `rerun-prepare-on-resize` (why re-preparing per *size* is fine but re-preparing per *width* is not), `prepare-does-horizontal-only`, `prepare-vs-preparewithsegments-misuse`, `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`, `variable-font-axis-not-in-font-string`, `system-ui-unsafe`, `empty-string-height-clamp`, `missing-intl-segmenter`.
- Sibling recipes: [`overflow-guard.md`](./overflow-guard.md) (fix the size, assert it fits, instead of searching for the largest), [`balanced-text.md`](./balanced-text.md) and [`shrinkwrap-bubble.md`](./shrinkwrap-bubble.md) (search a *width* instead of a *size*, same binary-search-over-pretext shape), [`measure-height-react.md`](./measure-height-react.md) (reserve height from one fixed size), [`layout-box.md`](./layout-box.md) (once `best` is chosen, lay out and position the lines).
