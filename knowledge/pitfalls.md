# Pretext Pitfalls

Common mistakes when using `@chenglou/pretext` and `@chenglou/pretext/rich-inline`, each with a detection heuristic and a corrected approach. Ids and order match `pitfalls.json`.

The recurring discipline behind most of these: call `prepare()` / `prepareWithSegments()` **once** (the cold path that touches canvas), then call `layout()` **many** times (the hot path, pure arithmetic). Keep `font`, `lineHeight`, and `letterSpacing` in sync with the CSS that renders the same text.

---

## rerun-prepare-on-resize — Rerunning prepare() on resize instead of only layout()

`prepare()` does the expensive one-time work (normalize whitespace, segment, glue rules, canvas measurement). The prepared handle is width-independent, so re-preparing per resize only re-measures identical data and pulls canvas work back onto the hot path.

❌ Bad — re-prepares on every width change:

```ts
import { prepare, layout } from '@chenglou/pretext'

function onResize(text: string, width: number) {
  const prepared = prepare(text, '16px Inter') // re-measures on every resize!
  return layout(prepared, width, 20).height
}
```

✅ Good — prepare once, relayout on resize:

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(text, '16px Inter') // cold path, once

function onResize(width: number) {
  return layout(prepared, width, 20).height // hot path, pure arithmetic
}
```

---

## system-ui-unsafe — Using 'system-ui' in the font string

On macOS the canvas font engine and the DOM can resolve `system-ui` to different optical variants, so measured widths drift from what the browser paints.

❌ Bad:

```ts
import { prepare } from '@chenglou/pretext'

const prepared = prepare(label, '16px system-ui') // canvas != DOM on macOS
```

✅ Good — a concrete named family that matches the CSS:

```ts
import { prepare } from '@chenglou/pretext'

const prepared = prepare(label, '16px Inter') // named font, accurate
```

---

## font-not-synced-to-css — Font string out of sync with the consuming CSS

`prepare()` measures with the exact canvas `font` shorthand you pass. If the rendered element uses a different size/family/weight, the cached widths are wrong and `layout()` mispredicts.

❌ Bad — measurement font differs from the CSS that renders the text:

```css
.comment { font: 500 17px Inter; }
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(comment, '16px Arial') // wrong size, weight, family
const { height } = layout(prepared, 320, 24)
```

✅ Good — one source of truth shared by canvas and CSS:

```css
.comment { font: 500 17px Inter; }
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const FONT = '500 17px Inter' // also applied as the element's CSS font
const prepared = prepare(comment, FONT)
const { height } = layout(prepared, 320, 24)
```

---

## lineheight-not-synced — lineHeight argument out of sync with CSS line-height

Height is `lineCount * lineHeight`. `lineHeight` is a pure layout-time multiplier and is never measured for you, so a mismatch yields a wrong block height. A unitless CSS `line-height` must be resolved to px first.

❌ Bad — unitless CSS line-height passed straight through:

```css
.body { font: 16px Inter; line-height: 1.5; } /* resolves to 24px */
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(text, '16px Inter')
const { height } = layout(prepared, 320, 1.5) // 1.5px line height — wrong
```

✅ Good — resolve to px to match computed line-height:

```ts
import { prepare, layout } from '@chenglou/pretext'

const fontSize = 16
const lineHeight = fontSize * 1.5 // 24px, matches CSS
const prepared = prepare(text, `${fontSize}px Inter`)
const { height } = layout(prepared, 320, lineHeight)
```

---

## letterspacing-not-synced — letterSpacing not synced (or supplied at the wrong call)

`letterSpacing` changes horizontal advance and is measured at `prepare()` time. If CSS adds letter-spacing the engine was not told about — or the value is handed to `layout()` (which takes no options) — line breaks and height are off.

❌ Bad — CSS letter-spacing missing from prepare() (and `layout()` has no such argument):

```css
.tag { font: 14px Inter; letter-spacing: 0.5px; }
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(tag, '14px Inter') // letter-spacing ignored
const { height } = layout(prepared, 200, 18)
```

✅ Good — pass it in prepare() options, matching the CSS px value:

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(tag, '14px Inter', { letterSpacing: 0.5 })
const { height } = layout(prepared, 200, 18) // layout() never takes spacing
```

---

## missing-intl-segmenter — No Intl.Segmenter / Canvas 2D feature guard for unsupported runtimes

Canvas 2D measurement and Unicode property escapes are required. Intl.Segmenter is required for Southeast Asian scripts without spaces. A conservative feature guard is useful when supporting older runtimes.

❌ Bad — prepares unconditionally, including during SSR:

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(text, '16px Inter') // throws where Intl.Segmenter is absent
const { height } = layout(prepared, 320, 20)
```

✅ Good — guard for support, fall back otherwise:

```ts
import { prepare, layout } from '@chenglou/pretext'

const supported =
  typeof Intl !== 'undefined' &&
  typeof Intl.Segmenter !== 'undefined' &&
  typeof document !== 'undefined' &&
  !!document.createElement('canvas').getContext('2d')

const height = supported
  ? layout(prepare(text, '16px Inter'), 320, 20).height
  : fallbackMeasure(text) // your own estimate, or skip the precompute
```

---

## empty-string-height-clamp — Not clamping empty-string height to one line

`layout()` with an empty string returns `{ lineCount: 0, height: 0 }`. Browsers still size an empty block to one line-height, so the raw `0` collapses the element and causes layout shift.

❌ Bad — empty input collapses to zero height:

```ts
import { prepare, layout } from '@chenglou/pretext'

const lineHeight = 20
const { lineCount } = layout(prepare(inputValue, '16px Inter'), 320, lineHeight)
const boxHeight = lineCount * lineHeight // 0 when inputValue is ''
```

✅ Good — clamp to at least one line for browser-like sizing:

```ts
import { prepare, layout } from '@chenglou/pretext'

const lineHeight = 20
const { lineCount } = layout(prepare(inputValue, '16px Inter'), 320, lineHeight)
const boxHeight = Math.max(1, lineCount) * lineHeight
```

---

## prepare-vs-preparewithsegments-misuse — Mixing up prepare() and prepareWithSegments()

Pretext 1.x accepts the opaque handle from `prepare()` for layout, range walking, natural width and stats. Only line-text materialization requires `prepareWithSegments()`. Iterators take width before the optional cursor.

❌ Bad — fast-path handle fed to a manual-layout API:

```ts
import { prepare, layoutWithLines } from '@chenglou/pretext'

const prepared = prepare(text, '18px Inter')
const { lines } = layoutWithLines(prepared, 320, 26) // wrong handle: no segments
```

✅ Good — use the handle that matches the API you call:

```ts
import { prepare, layout } from '@chenglou/pretext'
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

// Height only:
const fast = prepare(text, '18px Inter')
const { height } = layout(fast, 320, 26)

// Lines / ranges / cursors / stats:
const rich = prepareWithSegments(text, '18px Inter')
const { lines } = layoutWithLines(rich, 320, 26)
```

---

## materialize-in-hot-loop — Materializing line text inside a measurement/probe hot loop

Materializing builds line/fragment text strings. Doing it inside speculative width probing or aggregate stats loops wastes work the non-materializing range APIs avoid.

❌ Bad — building full lines just to count them while binary-searching a width:

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const prepared = prepareWithSegments(text, '16px Inter')
function lineCountAt(width: number) {
  return layoutWithLines(prepared, width, 20).lines.length // allocates text we discard
}
```

✅ Good — probe with the non-materializing API, materialize once at the end:

```ts
import {
  prepareWithSegments,
  measureLineStats,
  layoutWithLines,
} from '@chenglou/pretext'

const prepared = prepareWithSegments(text, '16px Inter')
function lineCountAt(width: number) {
  return measureLineStats(prepared, width).lineCount // no string allocation
}
const chosenWidth = pickNiceWidth(lineCountAt)
const { lines } = layoutWithLines(prepared, chosenWidth, 20) // materialize once
```

---

## variable-font-axis-not-in-font-string — Variable-font axis not reflected in the canvas font string

Pretext models only the canvas `font` shorthand. CSS controls like `font-variation-settings`, `font-optical-sizing`, and `font-feature-settings` are not modeled separately, so a width-changing axis the shorthand cannot express is invisible to measurement.

❌ Bad — weight applied via CSS variation settings, omitted from the font string:

```css
.headline { font-size: 24px; font-family: Inter; font-variation-settings: 'wght' 700; }
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(headline, '24px Inter') // measures as default weight
const { height } = layout(prepared, 480, 30)
```

✅ Good — encode the active axis in the canvas font string (e.g. weight):

```css
.headline { font: 700 24px Inter; }
```

```ts
import { prepare, layout } from '@chenglou/pretext'

const prepared = prepare(headline, '700 24px Inter') // axis reflected in the shorthand
const { height } = layout(prepared, 480, 30)
```

---

## prepare-does-horizontal-only — Expecting prepare() to handle vertical/line-height work

`prepare()` and `prepareWithSegments()` do horizontal-only work (segmentation + width measurement). They have no lineHeight option and produce no vertical sizing; lineHeight only enters at `layout()`.

❌ Bad — trying to give prepare() a line height and caching by it:

```ts
import { prepare, layout } from '@chenglou/pretext'

// prepare() has no lineHeight option — this object key is ignored / meaningless.
const prepared = prepare(text, '16px Inter', { lineHeight: 24 } as any)
const cache = new Map<number, typeof prepared>()
cache.set(24, prepared) // keying the handle by lineHeight is wrong
const { height } = layout(prepared, 320, 24)
```

✅ Good — prepare horizontal-only, supply lineHeight at layout() time:

```ts
import { prepare, layout } from '@chenglou/pretext'

// Cache by (text, font, prepare-options) — never by lineHeight or width.
const prepared = prepare(text, '16px Inter')
const { height: h24 } = layout(prepared, 320, 24) // lineHeight is a layout-time input
const { height: h30 } = layout(prepared, 320, 30) // same handle, different lineHeight
```
