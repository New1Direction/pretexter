# Editor / textarea text with visible spaces, tabs, and hard breaks (`pre-wrap`)

**Problem:** You are measuring editor-style content — a `<textarea>` value, a code block, a chat draft — where runs of ordinary spaces, `\t` tabs, and `\n` line breaks must stay visible instead of being collapsed away. The default `white-space: normal` analysis collapses whitespace and drops hard breaks, so its height and line count would be wrong for this text.
**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun.

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'

const FONT = '500 13px "SF Mono", monospace' // canvas shorthand; must match the CSS that paints the text
const LINE_HEIGHT = 20                        // px; matches the CSS line-height of the same text

// Cold path: ONE prepare() per (text, font, options). { whiteSpace: 'pre-wrap' }
// preserves ordinary spaces, \t tabs, and \n hard breaks as visible content.
const prepared = prepare(textareaValue, FONT, { whiteSpace: 'pre-wrap' })

// Hot path: pure arithmetic over cached widths. Rerun ONLY this on resize.
const { height, lineCount } = layout(prepared, textareaWidth, LINE_HEIGHT)
```

If you also need the wrapped line strings/cursors (to repaint the lines yourself on Canvas or SVG), swap in `prepareWithSegments` + `layoutWithLines`; the option is identical:
```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const prepared = prepareWithSegments(textareaValue, FONT, { whiteSpace: 'pre-wrap' })
const { lines, height, lineCount } = layoutWithLines(prepared, textareaWidth, LINE_HEIGHT)
// each lines[i].text keeps its preserved spaces; lines forced by a \n end exactly there
```

**Why it's correct:**
- `{ whiteSpace: 'pre-wrap' }` is the second supported `whiteSpace` mode (the other is `'normal'`). In this mode the analysis preserves ordinary spaces, keeps `\t` tabs as tab segments, and keeps `\n` as a hard break — the README's textarea-like case. The only normalization applied is converting `\r\n`, lone `\r`, and `\f` to `\n`; runs of spaces are *not* collapsed and leading/trailing whitespace is *not* trimmed, unlike `'normal'`.
- Tabs follow the default browser-style `tab-size: 8`: a tab advances to the next multiple of eight space-widths. There is no option to change the tab size — it is fixed at 8, matching the CSS default.
- Hard breaks force a new line even when the text would otherwise fit, so `lineCount` (and therefore `height = lineCount * lineHeight`) counts each `\n`-terminated line plus any soft wraps within it. This is exactly what a `<textarea>` or a `white-space: pre-wrap` block renders.
- `prepare()` / `prepareWithSegments()` do horizontal-only work — segmentation, glue rules, and canvas `measureText` — and return a width-independent handle. `lineHeight` is supplied at `layout()` / `layoutWithLines()` time, never to `prepare()` (pitfall `prepare-does-horizontal-only`, `lineheight-not-synced`). On resize, rerun only `layout()`; re-preparing the same text would throw away its precomputation (pitfall `rerun-prepare-on-resize`).
- The `font` passed to `prepare()` is the canvas shorthand (`'500 13px "SF Mono", monospace'`). It must stay in sync with the CSS `font` that actually paints the textarea/code, or the cached widths — and thus the wrap points and tab stops — diverge from what the user sees (pitfall `font-not-synced-to-css`). Use a named font; `system-ui` resolves to a different optical variant in canvas than in DOM on macOS and is unsafe for accuracy (pitfall `system-ui-unsafe`). If the CSS sets `letter-spacing`, pass the matching `{ letterSpacing: n }` here too (pitfall `letterspacing-not-synced`).
- Reach for `prepare()` when you only need height + line count (sizing the element, layout-shift guard). Reach for `prepareWithSegments()` only when you actually need the per-line text/cursors to repaint; using the heavier handle for a plain height measurement is wasteful (pitfall `prepare-vs-preparewithsegments-misuse`).
- An empty textarea value yields `{ lineCount: 0, height: 0 }`. A browser still sizes an empty `<textarea>`/block to one line-height, so clamp with `Math.max(1, lineCount) * lineHeight` if you want that behavior (pitfall `empty-string-height-clamp`).
- Runtime requires `Intl.Segmenter` and Canvas 2D `measureText`; run this client-side after fonts are ready, not during SSR-without-canvas (pitfall `missing-intl-segmenter`).

**Grounded in:** `reference/demos/markdown-chat.model.ts` (`buildCodeBlock` prepares code with `prepareWithSegments(stripSingleTrailingNewline(text), '500 12px <mono>', { whiteSpace: 'pre-wrap' })` so spaces, tabs, and newlines render verbatim) and `reference/README.md` use-case 1 (the `prepare(textareaValue, '16px Inter', { whiteSpace: 'pre-wrap' })` snippet and the default `tab-size: 8` caveat).
**Related pitfalls:** `prepare-does-horizontal-only`, `lineheight-not-synced`, `rerun-prepare-on-resize`, `font-not-synced-to-css`, `system-ui-unsafe`, `letterspacing-not-synced`, `prepare-vs-preparewithsegments-misuse`, `empty-string-height-clamp`, `missing-intl-segmenter`.
