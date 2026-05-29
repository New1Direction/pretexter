# Uncapped `text-wrap: balance` / `pretty` Engine

**Problem:** Native `text-wrap: balance` evens out a heading's ragged lines, but Chromium caps it at ~6 lines and Firefox at ~10 — past that it silently does nothing. Native `text-wrap: pretty` (orphan/runt avoidance) has no Firefox support as of 2026 and is Chromium-only. You want both behaviors with **no line cap**, working in every browser and on Canvas/SVG, with a tunable objective — and you want it as a single declarative `max-width`, not a measure→reflow→adjust loop. pretext is a no-reflow CSS oracle: it predicts the exact breaks CSS will paint from the same inputs (font shorthand, resolved line-height px, letter-spacing, white-space), so you can search the balanced width offline and hand the browser one number.

**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun.

**Minimal correct code:**
```ts
import { prepareWithSegments, walkLineRanges, layoutWithLines } from '@chenglou/pretext'
import { balanceWidth, prettyWidth, type LineProbe } from '../../lib/balance.ts'
import { fontFromElement } from '../../lib/css-sync.ts'

// Read the element's RESOLVED style so the font / line-height we measure with
// cannot desync from what CSS paints (pitfalls font-not-synced-to-css,
// lineheight-not-synced, system-ui-unsafe).
const heading = document.querySelector('h1.balanced') as HTMLElement
const { font, lineHeight, options, warnings } = fontFromElement(heading)
if (warnings.length) console.warn(warnings.join('\n'))

// Cold path: prepare ONCE per (text, font, options). Horizontal-only work.
const prepared = prepareWithSegments(heading.textContent ?? '', font, options)

const containerWidth = heading.parentElement!.clientWidth

// --- balance: narrowest width that keeps the line count CSS produced at full width ---
// walkLineRanges RETURNS the line count and fires onLine per line. The probe reads
// only the return value, so the empty callback builds no line strings.
const lineCountAt = (w: number): number => walkLineRanges(prepared, w, () => {})
const balanced = balanceWidth(lineCountAt, containerWidth)

// --- pretty: same line count, but forbid a too-short last line (orphan) ---
// Probe last-line width too; walkLineRanges hands each line's measured width.
const probeAt = (w: number): LineProbe => {
  let lineCount = 0
  let lastLineWidth = 0
  lineCount = walkLineRanges(prepared, w, (line) => { lastLineWidth = line.width })
  return { lineCount, lastLineWidth }
}
const pretty = prettyWidth(probeAt, containerWidth, { minLastLineRatio: 0.25 })

// Pick one objective. `pretty` ⊇ `balance`: it keeps the balanced line count AND
// avoids the runt, falling back to the balanced width when no width can do both.
const chosen = pretty

// --- Path A (DOM): hand CSS the number; let the browser do the final wrap. ---
heading.style.maxWidth = `${chosen}px`
// Pretext owns the break decision, so the browser must not re-wrap differently.
// It won't: same font + width ⇒ same breaks. (Optionally lock with the lines below.)

// --- Path B (own the breaks exactly): materialize ONCE at the chosen width. ---
const { lines, height } = layoutWithLines(prepared, chosen, lineHeight)
// DOM with explicit breaks: render lines + set white-space:nowrap so the browser
// never re-wraps; reserve `height` to prevent layout shift.
//   heading.style.whiteSpace = 'nowrap'
//   heading.style.height = `${height}px`
//   heading.replaceChildren(...lines.flatMap((l, i) =>
//     i === 0 ? [document.createTextNode(l.text)]
//             : [document.createElement('br'), document.createTextNode(l.text)]))
// Canvas/SVG: draw each line yourself.
for (let i = 0; i < lines.length; i++) {
  // ctx.fillText(lines[i].text, 0, i * lineHeight)
}
```

**Why it's correct:**
- `balanceWidth(lineCountAt, maxWidth)` first calls `lineCountAt(maxWidth)` to record the line count CSS produces at full width, then `searchNarrowestWidth` binary-searches the narrowest integer width where `lineCountAt(w) <= target`. The narrowest width that still holds the original line count packs words as tightly as possible without spilling an extra line — that is exactly what makes the rag look balanced. There is **no line-count cap**: the search is pure arithmetic over pretext widths, so it works at 3 lines or 30, unlike native `text-wrap: balance` (~6 Chrome / ~10 Firefox).
- `lineCountAt` is `walkLineRanges(prepared, w, () => {})`: `walkLineRanges` **returns** the line count directly, and the no-op `onLine` builds no line-text strings (it is the non-materializing pass). Each probe is cheap enough to call O(log width) times. This is the README's "binary-search a nice width by repeatedly checking the line count" pattern.
- `prettyWidth(probeAt, maxWidth, { minLastLineRatio })` adds orphan control: it accepts a width only if the line count is unchanged **and** the last line is at least `minLastLineRatio` of the line width (default 0.25), so no lonely runt word. `probeAt` reads `line.width` from the same `walkLineRanges` callback; the last assignment in the walk is the last line's measured width. If no width avoids the orphan without adding a line, `prettyWidth` falls back to the balanced width — it never makes the wrap worse. This gives `text-wrap: pretty`-style behavior everywhere, including Firefox, which has no native `pretty`.
- `balanceWidth`/`prettyWidth` are width-only searches — `searchNarrowestWidth` assumes the predicate is monotonic (wider always keeps ≤ the line count), which holds for pretext's `white-space: normal` break model. `lineHeight` is never passed into the search; it is a layout-time input only, supplied once to `layoutWithLines()` at the end (pitfall `prepare-does-horizontal-only`).
- **Path A is declarative:** set `max-width: ${chosen}px` and stop. Because pretext shares `layout()`'s exact break semantics and you fed it the element's resolved `font`/`options`, the browser re-wrapping at that same width reproduces pretext's chosen breaks — one CSS property, zero reflow loop, and CSS still owns alignment/justification. **Path B owns the breaks byte-for-byte:** materialize `lines` once with `layoutWithLines()`, render them with explicit `<br>`s, then set `white-space: nowrap` so the browser can never re-wrap, and reserve `height` to kill layout shift. Materializing happens exactly once, after the search settles — never inside the probe loop (pitfall `materialize-in-hot-loop`).
- `fontFromElement(heading)` derives the canvas `font` shorthand, resolved `lineHeight` (in px), and `options` (`whiteSpace`/`wordBreak`/`letterSpacing`) straight from `getComputedStyle`, so the inputs cannot desync from the painted CSS (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`). Heed its `warnings`: a `'normal'` line-height with no px value is resolved by a factor, and a `system-ui` family is flagged as unsafe to measure on macOS (pitfall `system-ui-unsafe`). Note `font-feature-settings` / `font-variation-settings` / optical-sizing are not modeled, so variable-font axes only count when reflected in the font string (e.g. the weight).

**Grounded in:** [../../lib/balance.ts](../../lib/balance.ts) (`balanceWidth`, `prettyWidth`, `searchNarrowestWidth`, `LineProbe`), [../../lib/css-sync.ts](../../lib/css-sync.ts) (`fontFromElement`), [../api.md](../api.md) (`prepareWithSegments`, `walkLineRanges` — "binary search a nice width value by repeatedly calling walkLineRanges and checking the line count… You can have text messages shrinkwrap and balanced text layout this way. After walkLineRanges calls, you'd call layoutWithLines once", and `layoutWithLines`).

**Related:** [./balanced-text.md](./balanced-text.md) (the inline binary-search version of balance), [./shrinkwrap-bubble.md](./shrinkwrap-bubble.md) (same width-search pattern for multiline shrink-wrap), [./overflow-guard.md](./overflow-guard.md) (predicting overflow / clamp lines). Related pitfalls: rerun-prepare-on-resize, materialize-in-hot-loop, prepare-does-horizontal-only, font-not-synced-to-css, lineheight-not-synced, letterspacing-not-synced, system-ui-unsafe.
