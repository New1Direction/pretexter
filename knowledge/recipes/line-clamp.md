# Predict Where `-webkit-line-clamp` Cuts and Build a Correct "…N more" Affordance

**Problem:** You truncate multi-line text with `-webkit-line-clamp: N`, but you need to know — before paint, without reading the DOM — *whether* a given block actually overflows N lines, and *how many* lines are hidden, so you can render a real "…N more" / "Show more" affordance (and skip it entirely when the text already fits). Measuring this after paint means a reflow per block and a flash of the wrong toggle state.

**Target(s):** DOM/React (drive a CSS `-webkit-line-clamp` element + a toggle). The pure measurement calls also run in Server/Node-Bun (SSR the toggle, build a clamp report in CI) and in Canvas/SVG renderers that emulate clamping themselves.

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'
import { lineClampInfo } from '../../lib/css-bridge.ts'

// font + lineHeight + letterSpacing must mirror the CSS that paints this block.
const BODY_FONT = '16px Inter'   // canvas shorthand; matches the element's resolved font
const LINE_HEIGHT = 24           // matches CSS line-height: 24px
const CLAMP = 3                  // matches -webkit-line-clamp: 3

// contentWidth = the box width the text actually gets (content-box width minus
// horizontal padding); the SAME width CSS wraps at.
function clampReport(text: string, contentWidth: number) {
  const prepared = prepare(text, BODY_FONT)            // cold path: segment + measure once
  const { lineCount } = layout(prepared, contentWidth, LINE_HEIGHT) // hot path: pure arithmetic
  // total = the full wrapped line count CSS would produce at this width.
  const { clamped, visibleLines, hiddenLines } = lineClampInfo(lineCount, CLAMP)
  return {
    clamped,                      // true → text exceeds CLAMP lines → CSS will cut it
    visibleLines,                 // min(total, CLAMP): lines that stay visible
    hiddenLines,                  // max(0, total - CLAMP): lines the clamp hides
    label: clamped ? `…${hiddenLines} more` : null, // null → render no affordance
  }
}
```

Drive the CSS declaratively from that report — the browser still does the actual ellipsis, you only decide whether to clamp and what the toggle says:
```tsx
function ClampedText({ text, width }: { text: string; width: number }) {
  const { clamped, label } = clampReport(text, width)
  return (
    <div className={clamped ? 'clamp' : undefined}>
      {text}
      {label && <button type="button">{label}</button>}
    </div>
  )
}
// .clamp {
//   display: -webkit-box;
//   -webkit-box-orient: vertical;
//   -webkit-line-clamp: 3;   /* same N as CLAMP */
//   overflow: hidden;
// }
```

Read the wrap inputs straight off the rendered element so they can never desync from the painting CSS (see [`../../lib/css-sync.ts`](../../lib/css-sync.ts), `fontFromElement`):
```ts
import { fontFromElement } from '../../lib/css-sync.ts'

const { font, lineHeight, options } = fontFromElement(blockEl)
const width = blockEl.getBoundingClientRect().width // content-box width; measure width, never height
const prepared = prepare(text, font, options)
const { lineCount } = layout(prepared, width, lineHeight)
```

If you also render the lines yourself (Canvas/SVG clamp emulation), swap `prepare`/`layout` for `prepareWithSegments` + `measureLineStats` to get the same `lineCount` plus the widest line in one cheap call:
```ts
import { prepareWithSegments, measureLineStats } from '@chenglou/pretext'
import { lineClampInfo } from '../../lib/css-bridge.ts'

const prepared = prepareWithSegments(text, BODY_FONT)
const { lineCount } = measureLineStats(prepared, contentWidth) // no per-line strings allocated
const { clamped, visibleLines, hiddenLines } = lineClampInfo(lineCount, CLAMP)
// Draw lines 0..visibleLines-1, append "…" to the last visible line when clamped.
```

**Why it's correct:**
- pretext is a no-reflow CSS oracle: fed the same inputs CSS resolves (the canvas `font` shorthand, `line-height` in px, `letter-spacing`, `white-space`, `word-break`), `layout(prepared, contentWidth, lineHeight)` returns the exact `lineCount` the browser will wrap to at that width. So `lineCount` is the true *total* line count an unclamped block would paint — the only number `lineClampInfo` needs.
- `lineClampInfo(total, clamp)` is pure arithmetic: `visibleLines = min(total, clamp)`, `hiddenLines = max(0, total - clamp)`, `clamped = total > clamp` (see [`../../lib/css-bridge.ts`](../../lib/css-bridge.ts)). It decides clamp state from the predicted total — never from a post-paint `scrollHeight > clientHeight` read — so there is no reflow and no first-paint flash of the wrong toggle.
- The affordance only appears when `clamped` is true. When the text already fits within N lines, `hiddenLines` is `0` and `label` is `null`, so you do not render a dangling "…0 more" — the common bug when the toggle is wired to markup instead of to a measurement.
- Only `-webkit-line-clamp` ships in browsers; the standard `line-clamp` / `max-lines` shorthand is not implemented as of 2026. Let the unprefixed CSS (`display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: N; overflow: hidden`) draw the visual ellipsis — pretext does not move the cut, it *predicts* it so your surrounding UI (the toggle, the reserved height, the "N more" count) is correct before paint. Keep CSS `-webkit-line-clamp` and the `CLAMP` constant the same number.
- `contentWidth` must be the width the text actually wraps at: the content-box width minus horizontal padding (and any inset). Use the same number CSS uses; reading it via `getBoundingClientRect().width` measures width only and never forces the height reflow you are trying to avoid.
- `BODY_FONT` is the canvas `font` shorthand and must match the element's resolved font including weight, or the wrap point — and thus `lineCount` — drifts from what paints (pitfall `font-not-synced-to-css`, `variable-font-axis-not-in-font-string`). Do not use `system-ui`; it resolves to a different variant in canvas vs. DOM on macOS (pitfall `system-ui-unsafe`). Deriving inputs with `fontFromElement` is the safest way to keep them synced; it also surfaces a warning when `line-height` resolves to `normal` (no px) so you resolve it before measuring (pitfalls `lineheight-not-synced`, `letterspacing-not-synced`).
- `lineHeight` is supplied to `layout()`, never to `prepare()`, because `prepare()` is horizontal-only (pitfall `prepare-does-horizontal-only`). For the clamp decision the `lineHeight` value does not change `lineCount`, but it must match CSS if you also reserve height from it.
- This uses `prepare()` — the opaque fast-path handle — because the clamp decision needs only `lineCount`, not per-line text or cursors (pitfall `prepare-vs-preparewithsegments-misuse`). Reach for `prepareWithSegments()` + `measureLineStats()` only in the Canvas/SVG variant, where you also draw the lines. `measureLineStats` avoids line-string allocations, so it stays cheap to call per block.
- Empty text returns `{ lineCount: 0 }`, so `clamped` is false and no affordance renders — correct. If you also reserve a min height for an empty block, clamp it to one line-height yourself (`Math.max(1, lineCount)`), since the browser sizes an empty block to one line (pitfall `empty-string-height-clamp`).
- `prepare()` runs once per (text, font, options); re-run `layout()` / `measureLineStats()` per width on resize — do not re-`prepare()` on resize (pitfalls `rerun-prepare-on-resize`, `prepare-does-horizontal-only`). The runtime needs `Intl.Segmenter` + Canvas 2D `measureText`, so in React do the measurement client-side after hydration (pitfall `missing-intl-segmenter`).

**Grounded in:** derived (no upstream demo) — `lineClampInfo` from [`../../lib/css-bridge.ts`](../../lib/css-bridge.ts) driven by `lineCount` from `layout()` / `measureLineStats()` ([`../api.md`](../api.md), use cases 1–2), with the `getComputedStyle`-synced wrap inputs from [`../../lib/css-sync.ts`](../../lib/css-sync.ts) (`fontFromElement`). The `lineCount`-from-`layout()` pattern and the `font`/`lineHeight`-from-computed-style discipline mirror `reference/demos/accordion.ts`; the cheap `measureLineStats` line-count pass mirrors `reference/demos/markdown-chat.model.ts`. Browser fact: only the `-webkit-` prefixed `line-clamp` ships as of 2026.

**Related:** [`./overflow-guard.md`](./overflow-guard.md) (assert text fits N lines at a width), [`./measure-height-react.md`](./measure-height-react.md) (reserve exact height from the same `layout()` call), [`./virtualize-list.md`](./virtualize-list.md) (line counts feeding an occlusion/offset table). Pitfalls: `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`, `system-ui-unsafe`, `prepare-does-horizontal-only`, `prepare-vs-preparewithsegments-misuse`, `rerun-prepare-on-resize`, `empty-string-height-clamp`, `variable-font-axis-not-in-font-string`, `missing-intl-segmenter`.
