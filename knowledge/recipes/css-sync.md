# Derive pretext inputs from CSS so font / line-height / letter-spacing never desync

**Problem:** You are hand-assembling the canvas `font` shorthand, the `lineHeight` px, and the `PrepareOptions` for `prepare()` / `layout()` from scattered values, and they drift from what the browser actually paints. A wrong weight, a `line-height` left as `'normal'`, or a missed `letter-spacing` silently moves every break — the measured height/line-count no longer matches the rendered element. These are the `font-not-synced-to-css` and `lineheight-not-synced` footguns.
**Target(s):** DOM/React (browser, where `getComputedStyle` exists). The pure `fontFromStyle` half also runs in Node/tests against a plain computed-style object.

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'
import { fontFromElement } from '../../lib/css-sync.ts'

// One call reads the element's RESOLVED style and returns every pretext input,
// already in the shapes prepare() / layout() expect.
const { font, lineHeight, options, warnings } = fontFromElement(paragraphEl)
// font      -> '500 17px Inter'              (canvas shorthand for prepare)
// lineHeight-> 24                            (px number for layout)
// options   -> { letterSpacing: 0.4 }        (only keys that differ from defaults)
// warnings  -> []                            (accuracy notes; see below)

// options carries only whiteSpace / wordBreak / letterSpacing that are NON-default,
// so it spreads straight into prepare() with no extra plumbing.
const prepared = prepare(paragraphEl.textContent ?? '', font, options)

const width = paragraphEl.getBoundingClientRect().width // measure width only — never height
const { height, lineCount } = layout(prepared, width, lineHeight)
```

Handle the two accuracy warnings before trusting the result. `warnings` is non-fatal, but each one flags a known inaccuracy you can fix at the source:

```ts
import { fontFromElement, type PretextInputs } from '../../lib/css-sync.ts'

function syncedInputs(el: Element): PretextInputs {
  const inputs = fontFromElement(el)

  for (const w of inputs.warnings) {
    if (/system font/.test(w)) {
      // system-ui-unsafe: family resolved to a system stack (system-ui, -apple-system…).
      // Canvas and DOM can pick DIFFERENT physical fonts on macOS. Re-measure with the
      // concrete family the page actually ships, then rebuild the font string.
      const concrete = inputs.font.replace(/system-ui|-apple-system|BlinkMacSystemFont/gi, 'Inter')
      return { ...inputs, font: concrete, warnings: [] }
    }
    if (/line-height resolved/.test(w)) {
      // lineheight-not-synced: line-height was 'normal' (no px), so css-sync fell back to
      // 1.2 × font-size. Prefer pinning a numeric/px line-height in CSS; or pass the factor:
      //   fontFromElement(el, { normalLineHeightFactor: 1.5 })
      // The fallback keeps you running, but only a resolved px value is exact.
    }
  }
  return inputs
}
```

`fontFromStyle` is the pure core — feed it a plain computed-style-shaped object in a test, no DOM required:

```ts
import { fontFromStyle } from '../../lib/css-sync.ts'

const { font, lineHeight, options, warnings } = fontFromStyle({
  fontStyle: 'normal',
  fontWeight: '500',
  fontSize: '17px',
  fontFamily: 'Inter, sans-serif',
  lineHeight: '24px',
  letterSpacing: '0.4px',
  whiteSpace: 'normal',
  wordBreak: 'normal',
})
// font: '500 17px Inter, sans-serif', lineHeight: 24, options: { letterSpacing: 0.4 }, warnings: []
```

**Why it's correct:**
- `fontFromElement(el)` is a thin wrapper over `getComputedStyle(el)` and delegates to the pure `fontFromStyle(cs)`. Reading the element's *resolved* (used) values means the `font`, `lineHeight`, and `letterSpacing` you measure with are by construction the same numbers CSS uses to paint — the desync simply cannot happen (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`).
- The returned `font` is the canvas `font` shorthand (`'500 17px Inter'`): italic prefix only when `font-style` is italic/oblique, weight prefix only when it is non-`400`/`normal`, then `font-size` and `font-family`. That is exactly the string `prepare()` wants — do not reassemble it yourself.
- `lineHeight` is returned as a px **number** for `layout()` / `layoutWithLines()`, never passed to `prepare()`, because preparation is horizontal-only and line height is a layout-time input (pitfall `prepare-does-horizontal-only`). A px `line-height` is parsed directly; a unitless multiplier is multiplied by the resolved font-size; only an unresolved `'normal'` falls back to `1.2 × font-size` and pushes a warning.
- `options` contains only the keys that differ from pretext defaults — `whiteSpace: 'pre-wrap'`, `wordBreak: 'keep-all'`, and a non-zero `letterSpacing`. Defaults are omitted, so spreading it into `prepare(text, font, options)` is always valid and matches `PrepareOptions` (`whiteSpace?: 'normal' | 'pre-wrap'`, `wordBreak?: 'normal' | 'keep-all'`, `letterSpacing?: number`).
- The `warnings` array surfaces the two accuracy traps without throwing. The `system-ui` warning fires because canvas and DOM can resolve a system stack to different physical fonts on macOS — substitute the concrete shipped family before measuring (pitfall `system-ui-unsafe`). The `line-height: 'normal'` warning tells you the px fallback is an estimate; pin a numeric/px value in CSS for exactness (pitfall `lineheight-not-synced`).
- A `white-space` or `word-break` value outside pretext's modeled surface (anything other than `normal`/`pre-wrap` and `normal`/`keep-all`) also produces a warning rather than a silently-wrong option — fall back to DOM measurement for that element when you see it.
- This reads `width` from `getBoundingClientRect()` but never reads height/offsetHeight: `layout()` derives `height = lineCount × lineHeight` by pure arithmetic, so there is no reflow. Once pretext owns the breaks you can set `white-space: nowrap` on the painted element so the browser never re-wraps.
- Caveat: `getComputedStyle` does not expose `font-feature-settings`, `font-variation-settings`, or `font-optical-sizing` in the canvas shorthand, and pretext does not model them. A variable-font axis only helps when it shows up in the font string (e.g. weight in `'500 17px Inter'`) — pitfall `variable-font-axis-not-in-font-string`.

**Grounded in:** `../../lib/css-sync.ts` (`fontFromElement` / `fontFromStyle`, the `PretextInputs` shape `{ font, lineHeight, options, warnings }`, the `'normal'` line-height fallback, and the `system-ui` / unmodeled-`white-space` / unmodeled-`word-break` warnings) and `../api.md` "Keep these synced with CSS" (the three inputs `font` ↔ resolved `font`, `lineHeight` ↔ `line-height` px, `letterSpacing` ↔ `letter-spacing` px) plus its `system-ui` and horizontal-only caveats.

**Related:** `./measure-height-react.md` (consume `font` + `lineHeight` in a `useMemo` height hook), `./overflow-guard.md` (assert fit at a width using the synced inputs), `./prewrap-textarea.md` (the `whiteSpace: 'pre-wrap'` option path), `./cjk-keep-all.md` (the `wordBreak: 'keep-all'` option path), and pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`, `system-ui-unsafe`, `prepare-does-horizontal-only`, `variable-font-axis-not-in-font-string`.
