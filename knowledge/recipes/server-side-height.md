# Precompute paragraph height off the browser (SSR / Node / Bun)

**Problem:** You want a paragraph's pixel height and line count computed server-side — to avoid layout shift on first paint, size virtualization rows before hydration, or verify labels do not overflow in CI — without a real browser. Pretext is pure arithmetic at layout time, but its `prepare()` step needs two runtime capabilities that plain Node does not ship: `Intl.Segmenter` and a Canvas 2D `measureText`. This recipe is honest about what you must wire up first.
**Target(s):** Server/Node-Bun.

**Minimal correct code:**

`prepare()` segments text with `Intl.Segmenter` (present in modern Node and Bun) and measures every segment with a Canvas 2D `measureText` (NOT present in plain Node). You must supply that canvas. The two options below differ only in where the canvas — and therefore the font engine — comes from.

Option A — a Canvas 2D binding wired to the same named font (`node-canvas`):
```ts
// npm i @chenglou/pretext canvas
import { createCanvas, registerFont } from 'canvas'
import { prepare, layout } from '@chenglou/pretext'

// 1. Register the SAME named font file your CSS serves to the browser.
//    The family name here must match the canvas `font` shorthand below and your CSS.
registerFont('./fonts/Inter-Regular.ttf', { family: 'Inter' })

// 2. node-canvas installs a global CanvasRenderingContext2D with measureText,
//    which is what prepare() reaches for. Touch a context once so the binding is live.
createCanvas(1, 1).getContext('2d')

// 3. Guard the runtime: prepare() throws on a runtime without Intl.Segmenter.
if (typeof Intl === 'undefined' || typeof Intl.Segmenter === 'undefined') {
  throw new Error('pretext requires Intl.Segmenter (Node 16+/Bun)')
}

// Cold path: run ONCE per (text, font, options). Horizontal-only work.
const prepared = prepare('AGI 春天到了. بدأت الرحلة 🚀', '16px Inter')

// Hot path: pure arithmetic. Re-run per candidate width — never re-prepare.
const { height, lineCount } = layout(prepared, 320, 20) // maxWidth=320, lineHeight=20
// Empty string returns { lineCount: 0, height: 0 }; a browser sizes an empty
// block to one line, so clamp if you need that: Math.max(1, lineCount) * 20
```

Option B — headless Chromium (the real browser font engine = ground truth, the approach pretexter's own MCP Phase 2 uses):
```ts
// Run prepare()/layout() INSIDE a headless-Chromium page, where Intl.Segmenter
// and a real Canvas 2D measureText already exist and match what paints.
import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage()
// Serve the same @font-face/CSS the production page uses, then wait for the font.
await page.goto('http://localhost:3000/measure-fixture.html')
await page.evaluate(() => document.fonts.ready)

const { height, lineCount } = await page.evaluate(() => {
  // Bundle ships ESM; import the same '@chenglou/pretext' the app uses.
  const { prepare, layout } = window.pretext
  const prepared = prepare('AGI 春天到了. بدأت الرحلة 🚀', '16px Inter')
  return layout(prepared, 320, 20)
})

await browser.close()
```

**Why it's correct:**
- `prepare(text, font, options?)` does the one-time horizontal-only work — whitespace normalization, `Intl.Segmenter` segmentation, glue rules, and canvas `measureText` — and returns an opaque, width-independent `PreparedText`. None of that is vertical; `lineHeight` is not a `prepare()` option (pitfall `prepare-does-horizontal-only`).
- `layout(prepared, maxWidth, lineHeight)` is the cheap hot path: pure arithmetic over the cached widths, no DOM, no canvas, no string work. `lineHeight` enters only here, never at `prepare()` (pitfall `lineheight-not-synced`). Run `prepare()` once and `layout()` many — re-preparing per candidate width discards the precomputation (pitfall `rerun-prepare-on-resize`).
- `height` is exactly `lineCount * lineHeight`. The empty string yields `{ lineCount: 0, height: 0 }`; browsers reserve one line-height for an empty block, so clamp with `Math.max(1, lineCount) * lineHeight` when you need that (pitfall `empty-string-height-clamp`).
- The runtime requirement is the whole point of this recipe: pretext needs `Intl.Segmenter` AND a Canvas 2D `measureText`. `Intl.Segmenter` exists in modern Node and Bun, but Canvas 2D `measureText` does NOT exist in plain Node — so `prepare()` will throw out of the box. Option A supplies the missing canvas via a binding; Option B borrows a real browser's canvas. Either way, guard for `Intl.Segmenter` and ensure a usable Canvas 2D context before calling `prepare()` (pitfall `missing-intl-segmenter`).
- Accuracy hinges on the font engine matching what paints in the browser. Option A's `registerFont` family, the canvas `font` shorthand (`'16px Inter'`), and the production CSS must all name the same font (pitfall `font-not-synced-to-css`). Option B sidesteps font-matching risk entirely by measuring inside the same font engine that renders — this is why pretexter's MCP Phase 2 treats headless Chromium as ground truth. Either way, do not use `system-ui`: canvas and DOM can resolve it to different optical variants (pitfall `system-ui-unsafe`).
- A Canvas 2D binding (Option A) is not guaranteed to reproduce Chromium's metrics for every script, emoji, or letter-spacing case; pretext's emoji correction and accuracy work are validated against real browser engines, not arbitrary canvas backends. Treat Option A as good for ASCII/Latin layout-shift guards and CI overflow checks, and reach for Option B when byte-exact agreement with the deployed browser matters. `letterSpacing`, if your CSS sets it, must be passed to `prepare()` as `{ letterSpacing: n }` under both options (pitfall `letterspacing-not-synced`).
- This is the height-only fast path, so it uses `prepare()` (the opaque `PreparedText`), not `prepareWithSegments()` — there are no per-line strings or cursors to consume here (pitfall `prepare-vs-preparewithsegments-misuse`).

**Grounded in:** derived (no upstream demo) — pattern: adapts the prepare-once / layout-many height flow from `reference/demos/accordion.ts` (`prepare()` per item, `layout(prepared, contentWidth, lineHeight)` per render) and `reference/README.md` use-case 1. The server-side framing is the README's own forward-looking lines (intro: "rendering to DOM, Canvas, SVG and soon, server-side"; use-case 2: "and (eventually) server-side") plus the Caveats requirement that the runtime provide `Intl.Segmenter` and Canvas 2D `measureText`. Option B mirrors pretexter's MCP Phase 2 headless-Chromium ground-truth method.
**Related pitfalls:** `missing-intl-segmenter`, `system-ui-unsafe`, `font-not-synced-to-css`, `prepare-does-horizontal-only`, `lineheight-not-synced`, `rerun-prepare-on-resize`, `empty-string-height-clamp`, `letterspacing-not-synced`, `prepare-vs-preparewithsegments-misuse`.
