# Compute CSS Intrinsic Sizes and Reserve Height Without the DOM

**Problem:** You want `min-content` / `max-content` / `fit-content` widths and a reserved block height for a paragraph so CSS can size it in one pass — no `getBoundingClientRect()`, no measure→reflow→adjust loop, no cumulative layout shift (CLS). The browser's intrinsic-sizing keywords (`min-content`, `max-content`, `fit-content`) only resolve during layout and can't be read back without forcing reflow; you want the same three numbers ahead of time, plus an exact `min-height` to reserve.

**Target(s):** DOM/React (publish the values as custom properties + `min-height`). The measurement calls are pure, so they run identically in Server/Node-Bun, Canvas 2D, and SVG runtimes.

**Minimal correct code:**
```ts
import { prepareWithSegments, measureNaturalWidth, measureLineStats, layout } from '@chenglou/pretext'
import { intrinsicSizes, cssVars } from '../../lib/css-bridge.ts'

// font / lineHeight / letterSpacing must mirror the consuming CSS exactly.
const BODY_FONT = '16px Inter'
const LINE_HEIGHT = 24 // matches CSS line-height: 24px
const CAP_WIDTH = 320  // the container width you will actually paint at, in CSS px

// One cold-path prepare; everything below is cheap arithmetic over its cached widths.
const prepared = prepareWithSegments(text, BODY_FONT)

// 1. max-content ≈ natural width: widest forced line, container width NOT forcing wraps.
const naturalWidth = measureNaturalWidth(prepared)

// 2. fit-content ≈ the widest wrapped line at the cap width.
const { lineCount, maxLineWidth } = measureLineStats(prepared, CAP_WIDTH)

// 3. min-content ≈ the longest unbreakable run: the tightest width the text can survive.
//    Measure it as the widest line when wrapping is forced as hard as possible (maxWidth = 1).
const widestWord = measureLineStats(prepared, 1).maxLineWidth

// Map pretext widths onto CSS intrinsic-size semantics.
const { minContent, maxContent, fitContent } = intrinsicSizes({
  naturalWidth,         // → maxContent
  widestWord,           // → minContent
  wrappedMax: maxLineWidth, // → fitContent
})

// Reserve the exact painted height as min-height to prevent CLS.
const { height } = layout(prepared, CAP_WIDTH, LINE_HEIGHT)
const reservedHeight = Math.max(1, lineCount) * LINE_HEIGHT // clamp empty text to one line

// Publish for one-pass CSS: --lines, --block-h, --fit-size.
const vars = cssVars({ lineCount, blockHeight: reservedHeight, blockWidth: fitContent })
// vars === { '--lines': '…', '--block-h': '…px', '--fit-size': '…px' }
```

Apply the values declaratively — the browser sizes the block in a single layout, with no shift as text streams in:
```ts
// In React: spread the vars and pin min-height so the box never grows after first paint.
<p
  style={{
    ...vars,                       // --lines / --block-h / --fit-size
    minHeight: 'var(--block-h)',   // reserved height ⇒ no CLS
    width: 'var(--fit-size)',      // shrink-to-fit at the cap width
  }}
>
  {text}
</p>
```
```css
/* The same numbers drive whatever the layout needs, in one pass. */
.card { width: var(--fit-size); }
.card .body {
  min-height: var(--block-h);                 /* reserve exact painted height */
  -webkit-line-clamp: min(var(--lines), 3);   /* clamp using the known line count */
}
```

Keep `font` / `lineHeight` / `letterSpacing` honest by reading them from the element that paints the text (or from the same design tokens your CSS uses):
```ts
const s = getComputedStyle(el)
const font = s.font                                // canvas shorthand
const lineHeight = Number.parseFloat(s.lineHeight) // px (resolve 'normal' first — see below)
```

**Why it's correct:**
- The three CSS intrinsic-size keywords map cleanly onto pretext measurements, which `intrinsicSizes({ naturalWidth, widestWord, wrappedMax })` formalizes by returning `{ minContent: widestWord, maxContent: naturalWidth, fitContent: wrappedMax }`:
  - **`max-content` ≈ `measureNaturalWidth(prepared)`**: the widest line when container width is *not* forcing wraps (pretext walks at `Number.POSITIVE_INFINITY`). Explicit hard breaks still count, so this is the widest *forced* line — exactly `max-content` semantics.
  - **`fit-content` ≈ `measureLineStats(cap).maxLineWidth`**: the widest line once the text is actually wrapped at your container width, i.e. shrink-to-fit at that cap.
  - **`min-content` ≈ the longest unbreakable run**. Under `overflow-wrap: break-word` pretext breaks overlong runs at grapheme boundaries, so at `maxWidth = 1` every breakable gap is taken and `maxLineWidth` collapses to the widest run that *cannot* break further — the min-content width. (If your CSS sets `word-break: keep-all`, prepare with `{ wordBreak: 'keep-all' }` so the unbreakable runs match.)
- This is a `prepareWithSegments()` recipe, not `prepare()`: `measureNaturalWidth` and `measureLineStats` require the richer handle that carries the segment stream. Using the opaque `prepare()` handle here is pitfall `prepare-vs-preparewithsegments-misuse`.
- `prepareWithSegments()` is the cold path — segment via `Intl.Segmenter`, apply glue rules, measure each segment with canvas `measureText` — run once per `(text, font, options)`. Every `measure*` / `layout` call after it is pure arithmetic over cached widths: no DOM read, no canvas call, so none of this forces reflow. Re-preparing on resize is pitfall `rerun-prepare-on-resize` / `prepare-does-horizontal-only`.
- **Reserved height prevents CLS.** `layout(prepared, CAP_WIDTH, LINE_HEIGHT)` returns `height === lineCount * LINE_HEIGHT`, computed with the same inputs CSS paints with, so pinning it as `min-height` reserves the exact box the browser will fill — the element never grows after first paint. Empty text yields `{ lineCount: 0, height: 0 }`, but a browser still sizes an empty block to one line-height, so clamp with `Math.max(1, lineCount) * LINE_HEIGHT` (pitfall `empty-string-height-clamp`).
- `cssVars({ lineCount, blockHeight, blockWidth })` emits `{ '--lines': String(lineCount), '--block-h': '<height>px', '--fit-size': '<width>px' }` (rounded to 2 decimals). Publishing them lets CSS size width, reserve height, and clamp lines from the *same* measured numbers in one declarative pass — no JS-driven adjust loop. Feed `fitContent` as `blockWidth` so `--fit-size` is the shrink-to-fit width; feed the clamped `reservedHeight` as `blockHeight`.
- `BODY_FONT` is the canvas `font` shorthand and must be the exact font the text paints with, including weight, or the widths drift (pitfall `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`). Do not use `system-ui` — canvas and DOM resolve it differently on macOS (pitfall `system-ui-unsafe`). If CSS sets `letter-spacing`, pass it as `prepareWithSegments(text, font, { letterSpacing: n })` (pitfall `letterspacing-not-synced`).
- `lineHeight` is supplied to `layout()`, never to `prepareWithSegments()` (preparation is horizontal-only — pitfall `prepare-does-horizontal-only`), and must match the CSS `line-height` in px. When `getComputedStyle` reports `line-height: normal` there is no px value to read — resolve it to a concrete number first (e.g. measure it once, or use your design token) before passing it in (pitfall `lineheight-not-synced`).
- Runtime requires `Intl.Segmenter` and Canvas 2D `measureText`, so in React run this client-side after hydration, not during SSR (pitfall `missing-intl-segmenter`).

**Grounded in:** [`lib/css-bridge.ts`](../../lib/css-bridge.ts) (`intrinsicSizes({ naturalWidth, widestWord, wrappedMax })` → `{ minContent, maxContent, fitContent }`; `cssVars({ lineCount, blockHeight, blockWidth })` → `--lines` / `--block-h` / `--fit-size`, rounded to 2 decimals) and [`../api.md`](../api.md) (`measureNaturalWidth` = widest forced line at infinite width ≈ max-content; `measureLineStats(maxWidth).maxLineWidth` = widest wrapped line ≈ fit-content; `overflow-wrap: break-word` grapheme-boundary breaking that makes `maxWidth = 1` expose the longest unbreakable run ≈ min-content; `layout().height = lineCount * lineHeight`; empty-string clamp; two-phase prepare/layout model and the font/lineHeight/letterSpacing sync rules).

**Related:**

- Sibling recipes: [`overflow-guard.md`](./overflow-guard.md) (assert a label fits N lines / its natural width vs. a container), [`shrinkwrap-bubble.md`](./shrinkwrap-bubble.md) and [`balanced-text.md`](./balanced-text.md) (choose a *width* before reserving height, via a `walkLineRanges` search), [`measure-height-react.md`](./measure-height-react.md) (when you only need height + line count, use the lighter `prepare`/`layout` handle), [`layout-box.md`](./layout-box.md) (turn a chosen width into positioned runs for Canvas/SVG/DOM), [`cjk-keep-all.md`](./cjk-keep-all.md) (`word-break: keep-all` so the min-content runs match CJK/Hangul breaking).
- Related pitfalls: `prepare-vs-preparewithsegments-misuse`, `prepare-does-horizontal-only`, `rerun-prepare-on-resize`, `empty-string-height-clamp`, `lineheight-not-synced`, `font-not-synced-to-css`, `letterspacing-not-synced`, `system-ui-unsafe`, `variable-font-axis-not-in-font-string`, `missing-intl-segmenter`.
