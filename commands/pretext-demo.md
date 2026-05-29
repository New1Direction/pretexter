---
description: Generate a polished, self-contained @chenglou/pretext demo in the upstream house style
argument-hint: [effect or topic] [react|canvas|svg|server]
---

Build a small, beautiful, self-contained demo of `@chenglou/pretext` for: **$ARGUMENTS**.

Parse the arguments:
- `$1` = the effect or topic (e.g. "shrink-wrap chat bubbles", "float text around a logo", "balanced headline", "virtualized comment list").
- `$2` = the render target: `react`, `canvas`, `svg`, or `server`. If absent, infer from the effect (DOM/React for app UI; canvas for editorial/print-quality flow, justification, or type-art; svg for exportable graphics/cards; server for headless height). State your choice.

## 1. Ground yourself before writing

- Read the canonical API once: [`../knowledge/api.md`](../knowledge/api.md). Use **only** these exports — `prepare`, `prepareWithSegments`, `layout`, `layoutWithLines`, `walkLineRanges`, `measureLineStats`, `measureNaturalWidth`, `layoutNextLine`, `layoutNextLineRange`, `materializeLineRange`, `clearCache`, `setLocale` from `@chenglou/pretext`; `prepareRichInline`, `layoutNextRichInlineLineRange`, `walkRichInlineLineRanges`, `materializeRichInlineLineRange`, `measureRichInlineStats` from `@chenglou/pretext/rich-inline`. Never invent an export or a field; if unsure, grep `../reference/src`.
- Read the matching recipe (relative paths into the installed plugin):
  - height / line count / virtualize / overflow → [`../knowledge/recipes/measure-height-react.md`](../knowledge/recipes/measure-height-react.md), [`../knowledge/recipes/virtualize-list.md`](../knowledge/recipes/virtualize-list.md), [`../knowledge/recipes/overflow-guard.md`](../knowledge/recipes/overflow-guard.md)
  - shrink-wrap / balanced / masonry → [`../knowledge/recipes/shrinkwrap-bubble.md`](../knowledge/recipes/shrinkwrap-bubble.md), [`../knowledge/recipes/balanced-text.md`](../knowledge/recipes/balanced-text.md), [`../knowledge/recipes/masonry.md`](../knowledge/recipes/masonry.md)
  - canvas / float-flow → [`../knowledge/recipes/canvas-editorial.md`](../knowledge/recipes/canvas-editorial.md), [`../knowledge/recipes/float-aware-flow.md`](../knowledge/recipes/float-aware-flow.md)
  - svg → [`../knowledge/recipes/svg-typography.md`](../knowledge/recipes/svg-typography.md)
  - server / headless → [`../knowledge/recipes/server-side-height.md`](../knowledge/recipes/server-side-height.md)
  - rich inline (chips / mentions / code spans) → [`../knowledge/recipes/rich-chips-mentions.md`](../knowledge/recipes/rich-chips-mentions.md)
  - RTL / CJK / soft-hyphen / `pre-wrap` → [`../knowledge/recipes/rtl-arabic.md`](../knowledge/recipes/rtl-arabic.md), [`../knowledge/recipes/cjk-keep-all.md`](../knowledge/recipes/cjk-keep-all.md), [`../knowledge/recipes/soft-hyphenation.md`](../knowledge/recipes/soft-hyphenation.md), [`../knowledge/recipes/prewrap-textarea.md`](../knowledge/recipes/prewrap-textarea.md)
- Study the **closest reference demo** for both code shape and house style, then mirror it (don't copy):
  - bubbles / shrink-wrap → `../reference/demos/bubbles.ts`, `../reference/demos/bubbles-shared.ts`
  - editorial / float-flow / two-column / headline fit → `../reference/demos/dynamic-layout.ts`, `../reference/demos/editorial-engine.ts`
  - justification (canvas) → `../reference/demos/justification-comparison.model.ts`
  - rich inline → `../reference/demos/rich-note.ts`
  - virtualization / chat → `../reference/demos/markdown-chat.ts`
  - masonry → `../reference/demos/masonry/`
  - type-art / variable font → `../reference/demos/variable-typographic-ascii.ts`
- Make it typographically considered, not merely wrapped. Apply [`../knowledge/typography.md`](../knowledge/typography.md): measure many candidate widths cheaply, render once at the prettiest; balanced rags, true vertical rhythm (one px `lineHeight` used everywhere), shrink-wrap with `measureLineStats`, headline fit by binary search.

## 2. Build it (one self-contained file unless the target needs HTML + TS)

The non-negotiables (verify each against `../knowledge/api.md`):

- **Prepare once, layout many.** `prepare()` / `prepareWithSegments()` is the cold path; on resize/slider/animation re-run only `layout*` / `walk*` / `measure*`. Never re-`prepare()` in the hot loop (`rerun-prepare-on-resize`).
- **Pick the right handle.** Height / line count only → `prepare` + `layout`. Line text, cursors, shrink-wrap, per-line rendering → `prepareWithSegments` + the line/range APIs (`prepare-vs-preparewithsegments-misuse`).
- **Named font, synced to the paint surface.** Use a real family (`Inter`, `"Helvetica Neue"`, `Georgia`), never `system-ui` (`system-ui-unsafe`). The canvas `font` shorthand passed to pretext must equal the element's resolved CSS `font` / `ctx.font` (`font-not-synced-to-css`); `letterSpacing` must match CSS `letter-spacing` in px (`letterspacing-not-synced`).
- **`lineHeight` is a layout-time px number**, never a `prepare()` input, and it must equal the painted `line-height` in px (`lineheight-not-synced`, `prepare-does-horizontal-only`). Use the same value for `layout()`, the `y` step between lines, and the CSS/canvas.
- **Materialize once.** Search widths/sizes with `layout` / `walkLineRanges` / `measureLineStats` / `layoutNextLineRange`; call `layoutWithLines` / `layoutNextLine` / `materializeLineRange` only at the chosen config — never inside the probe loop (`materialize-in-hot-loop`).
- **Guards where they matter.** Await `document.fonts.ready` before measuring in the browser; clamp empty text with `Math.max(1, lineCount) * lineHeight` if a blank block should still occupy a line (`empty-string-height-clamp`); on the server/headless target, check `Intl.Segmenter` + canvas `measureText` exist (`missing-intl-segmenter`); for variable fonts, fold the axis into the font string, e.g. `'500 17px Inter'` (`variable-font-axis-not-in-font-string`). Rich inline is `white-space: normal`-only; for `pre-wrap`/`keep-all`/locale pass `{ whiteSpace }` / `{ wordBreak }` / `setLocale()`.

Per-target shape:
- **react** — a small component; cold path in a memo keyed on (text, font, options), relayout in a `ResizeObserver`/effect; mirror [`../knowledge/recipes/measure-height-react.md`](../knowledge/recipes/measure-height-react.md).
- **canvas** — `ctx.font` identical to the prepared `font`, `ctx.textBaseline = 'top'`, draw each line at `i * LINE_HEIGHT`; mirror [`../knowledge/recipes/canvas-editorial.md`](../knowledge/recipes/canvas-editorial.md).
- **svg** — one `<text>` per line at `y = i * LINE_HEIGHT + baseline`, with XML-escaped text; mirror [`../knowledge/recipes/svg-typography.md`](../knowledge/recipes/svg-typography.md).
- **server** — measure off the main path, no DOM reads, feature-guarded; mirror [`../knowledge/recipes/server-side-height.md`](../knowledge/recipes/server-side-height.md).

Match the upstream demo aesthetic (the warm paper palette, restrained type, calm copy of `../reference/demos/index.html`). Add brief comments only where they teach the prepare-once / layout-many discipline.

## 3. Deliver

Write the demo to the path the user names (or propose one), then in 3–5 lines: name the effect and target, the handle/APIs chosen and why, the `font`/`lineHeight`/`letterSpacing` that must stay synced, and how to run it. If anything was ambiguous in `$ARGUMENTS`, say what you assumed.

For a from-scratch component skeleton use **/pretext-new**; to audit existing pretext usage use **/pretext-review** (or the **pretext-reviewer** subagent); to explain a concept use **/pretext-explain**.
