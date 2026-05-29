---
description: Which @chenglou/pretext API/approach fits a layout need — names the exact API, recipe, and spoke
argument-hint: [describe the layout need] [react|canvas|svg|server]
---

The user wants to know which `@chenglou/pretext` API and approach fit this layout need:

> $ARGUMENTS

Treat `$1` as the core need and any trailing `react|canvas|svg|server` (`$2`) as the render target. Do not write a feature — route the user to the exact API(s), recipe, and spoke skill, then show a short correct sketch. Be concise and directive.

## Steps

1. **Load the API spine.** Read [`../knowledge/api.md`](../knowledge/api.md) and confirm every export you name exists there. Never invent one. The real exports are: from `@chenglou/pretext` — `prepare`, `prepareWithSegments`, `layout`, `layoutWithLines`, `walkLineRanges`, `measureLineStats`, `measureNaturalWidth`, `layoutNextLine`, `layoutNextLineRange`, `materializeLineRange`, `clearCache`, `setLocale`; from `@chenglou/pretext/rich-inline` — `prepareRichInline`, `layoutNextRichInlineLineRange`, `walkRichInlineLineRanges`, `materializeRichInlineLineRange`, `measureRichInlineStats`.

2. **Walk the decision tree** and pick the row that matches the need:

   | If the need is… | API | Recipe | Spoke |
   | --- | --- | --- | --- |
   | Wrapped height / line count | `prepare` → `layout` | [measure-height-react](../knowledge/recipes/measure-height-react.md), [server-side-height](../knowledge/recipes/server-side-height.md) | **pretext-measure** |
   | Overflow check / clamp to N lines | `prepare` → `layout` or `measureLineStats` | [overflow-guard](../knowledge/recipes/overflow-guard.md) | **pretext-measure** |
   | Virtualized list row heights | `prepare` → `layout` per item | [virtualize-list](../knowledge/recipes/virtualize-list.md) | **pretext-measure** |
   | `pre-wrap` textarea / editor sizing | `prepare` with `{ whiteSpace: 'pre-wrap' }` | [prewrap-textarea](../knowledge/recipes/prewrap-textarea.md) | **pretext-measure** |
   | Render each line yourself (canvas/SVG/server) | `prepareWithSegments` → `layoutWithLines` | [canvas-editorial](../knowledge/recipes/canvas-editorial.md), [svg-typography](../knowledge/recipes/svg-typography.md) | **pretext-manual-layout** |
   | Variable per-line width / flow around a float | `layoutNextLineRange` + `materializeLineRange` | [float-aware-flow](../knowledge/recipes/float-aware-flow.md) | **pretext-manual-layout** |
   | Shrink-wrap a bubble / search a width | `walkLineRanges` / `measureLineStats`, `measureNaturalWidth` | [shrinkwrap-bubble](../knowledge/recipes/shrinkwrap-bubble.md) | **pretext-manual-layout** |
   | Balanced / justified text, masonry columns | `walkLineRanges` / `measureLineStats` width search | [balanced-text](../knowledge/recipes/balanced-text.md), [masonry](../knowledge/recipes/masonry.md) | **pretext-typography** |
   | Inline chips / mentions / code spans | `prepareRichInline` + rich-inline line APIs | [rich-chips-mentions](../knowledge/recipes/rich-chips-mentions.md) | **pretext-rich-inline** |
   | RTL / bidi, CJK `keep-all`, soft hyphen, locale | `setLocale`, `{ wordBreak }`, soft-hyphen input | [rtl-arabic](../knowledge/recipes/rtl-arabic.md), [cjk-keep-all](../knowledge/recipes/cjk-keep-all.md), [soft-hyphenation](../knowledge/recipes/soft-hyphenation.md) | **pretext-i18n** |

   If two rows apply, name both and say which is primary. If `$2` is `canvas`/`svg`/`server`, prefer the manual-layout row and the matching recipe.

3. **Read the chosen recipe** before answering so the sketch matches it.

4. **Answer in this shape:**
   - **API:** the exact export(s), the right handle (`prepare` is height-only; line/range/cursor APIs need `prepareWithSegments` — pitfall `prepare-vs-preparewithsegments-misuse`), and why.
   - **Recipe + spoke:** the recipe path above and the spoke skill name for deeper work.
   - **Pitfalls that bite this need:** the relevant ones from [`../knowledge/pitfalls.md`](../knowledge/pitfalls.md) (almost always `rerun-prepare-on-resize`, `font-not-synced-to-css`, `lineheight-not-synced`; add `system-ui-unsafe`, `letterspacing-not-synced`, `prepare-does-horizontal-only`, `empty-string-height-clamp`, `materialize-in-hot-loop`, `missing-intl-segmenter`, `variable-font-axis-not-in-font-string` as they apply).
   - **5-line sketch** (prepare-once / layout-many, font synced to CSS, named font not `system-ui`, `lineHeight` only at `layout()` time):

     ```ts
     import { prepare, layout } from '@chenglou/pretext'
     const FONT = '500 17px Inter'              // same string as the element's CSS font
     const prepared = prepare(text, FONT)       // cold path, once
     const lineHeight = 17 * 1.5                // resolve CSS line-height to px (≈26)
     const { height, lineCount } = layout(prepared, 320, lineHeight) // hot path; relayout on resize
     ```

     Swap in the chosen API for the need (e.g. `prepareWithSegments` + `layoutWithLines` for per-line rendering, `walkLineRanges`/`measureLineStats` for a width search, `prepareRichInline` for chips). Keep it to ~5 lines.

Keep the whole reply short — name the API, recipe, and spoke, list the pitfalls, show the sketch. Stop there.
