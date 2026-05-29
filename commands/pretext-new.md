---
description: Scaffold a polished @chenglou/pretext component or page from a description and target
argument-hint: [describe the component] [react|canvas|svg|server]
---

Scaffold a new `@chenglou/pretext`-powered component or page.

**User request:** $ARGUMENTS
- `$1` — the component description (everything before the target word).
- `$2` — the target runtime: `react` | `canvas` | `svg` | `server`. If absent, infer it from the description (default `react`).

## 1. Load the knowledge (do this first)

- Read the hub skill **pretext** for the two use cases and the prepare-once/layout-many discipline.
- Read the canonical API before writing any code — never invent exports: [`../knowledge/api.md`](../knowledge/api.md).
- Load the matching spoke skill for the target/intent:
  - height / line count / virtualize / overflow / `pre-wrap` sizing → **pretext-measure**
  - canvas / svg / manual lines / float-flow / shrink-wrap / natural width → **pretext-manual-layout**
  - inline chips / mentions / code spans → **pretext-rich-inline**
  - balanced / justified / masonry / editorial → **pretext-typography**
  - RTL / bidi / CJK `keep-all` / soft-hyphen / locale → **pretext-i18n**
- Load the recipe that matches the request, then follow it:
  - react / measure height / virtualize / overflow → [measure-height-react](../knowledge/recipes/measure-height-react.md), [virtualize-list](../knowledge/recipes/virtualize-list.md), [overflow-guard](../knowledge/recipes/overflow-guard.md), [prewrap-textarea](../knowledge/recipes/prewrap-textarea.md)
  - canvas → [canvas-editorial](../knowledge/recipes/canvas-editorial.md), [float-aware-flow](../knowledge/recipes/float-aware-flow.md)
  - svg → [svg-typography](../knowledge/recipes/svg-typography.md)
  - shrink-wrap / bubble / balanced / masonry → [shrinkwrap-bubble](../knowledge/recipes/shrinkwrap-bubble.md), [balanced-text](../knowledge/recipes/balanced-text.md), [masonry](../knowledge/recipes/masonry.md)
  - inline chips / mentions → [rich-chips-mentions](../knowledge/recipes/rich-chips-mentions.md)
  - server / SSR / Node / Bun → [server-side-height](../knowledge/recipes/server-side-height.md)
  - RTL / CJK / soft-hyphen → [rtl-arabic](../knowledge/recipes/rtl-arabic.md), [cjk-keep-all](../knowledge/recipes/cjk-keep-all.md), [soft-hyphenation](../knowledge/recipes/soft-hyphenation.md)

## 2. Generate the code

Produce a single, copy-paste-ready file that follows the chosen recipe and obeys every rule below.

- **Imports:** `prepare` / `layout` from `@chenglou/pretext` for height + line count; `prepareWithSegments` + the line/range APIs for rendering lines yourself; `@chenglou/pretext/rich-inline` for chips/mentions. Pick the handle that matches the API (`prepare` is height-only; line/range/cursor APIs need `prepareWithSegments`).
- **Prepare once, layout many.** Run `prepare()` / `prepareWithSegments()` / `prepareRichInline()` on the cold path (once per text+font+options); re-run only `layout()` (or the line/stats calls) on resize. Never re-prepare per width.
- **Font synced to CSS, named, not `system-ui`.** Define one `FONT` constant (canvas shorthand, e.g. `'500 17px Inter'`) and apply the identical string to both pretext and the rendered CSS / `ctx.font`. Reflect any variable-font axis in the shorthand (e.g. weight).
- **`lineHeight` at layout time only**, resolved to px (e.g. `16 * 1.5`); never pass it to `prepare()`. Pass `letterSpacing` (if the CSS sets it) in `PrepareOptions` / per `RichInlineItem`, matching the CSS px value.
- **Empty-string clamp where relevant** (textarea/comment/dynamic content): height is `Math.max(1, lineCount) * lineHeight`, since `layout('')` returns `lineCount: 0`.
- **Server target:** guard for `Intl.Segmenter` + a Canvas 2D `measureText` before `prepare()` (see the server recipe); do not prepare during plain SSR.
- Keep the code minimal and recipe-faithful — no extra abstractions, no invented options.

## 3. Report

End with a short **Pitfalls avoided** list naming the specific ids the generated code defends against (drawn from [`../knowledge/pitfalls.md`](../knowledge/pitfalls.md)), e.g. `rerun-prepare-on-resize`, `font-not-synced-to-css`, `lineheight-not-synced`, `system-ui-unsafe`, `empty-string-height-clamp`, `prepare-vs-preparewithsegments-misuse`, plus any target-specific ones (`missing-intl-segmenter` for server, `materialize-in-hot-loop` for width searches).
