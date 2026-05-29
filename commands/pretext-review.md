---
description: Audit existing @chenglou/pretext usage against all 11 pitfalls and the API
argument-hint: [file path or pasted code]
---

Review the following pretext usage for correctness, then report problems and fixes.

Target (a file path or pasted code):

$ARGUMENTS

If `$ARGUMENTS` is a path, read that file (and any modules it imports that touch
`@chenglou/pretext`). If it is pasted code, review it directly. If empty, ask the
user for the code or path before continuing.

## Load the ground truth first

- `../knowledge/api.md` — the exhaustive API reference. Verify EVERY pretext call
  against it: real exports only (`prepare`, `prepareWithSegments`, `layout`,
  `layoutWithLines`, `walkLineRanges`, `measureLineStats`, `measureNaturalWidth`,
  `layoutNextLine`, `layoutNextLineRange`, `materializeLineRange`, `clearCache`,
  `setLocale`; and from `@chenglou/pretext/rich-inline`: `prepareRichInline`,
  `layoutNextRichInlineLineRange`, `walkRichInlineLineRanges`,
  `materializeRichInlineLineRange`, `measureRichInlineStats`). Check argument
  order, argument count, and the handle type each function expects. Flag any
  symbol, option key, or signature not in `api.md` as invented.
- `../knowledge/pitfalls.md` — the 11 canonical footguns. Check the code against
  every one.
- `../knowledge/typography.md` — flag output that will read as "wrapped" rather
  than "considered" where the code clearly intends polished text (unbalanced
  rags, no shrink-wrap, broken vertical rhythm).

## Check all 11 pitfalls

Walk each id explicitly; do not skip any:

1. `rerun-prepare-on-resize` — is `prepare()`/`prepareWithSegments()` called once
   and `layout*` called per resize, or is prepare on the hot/resize path?
2. `system-ui-unsafe` — any `system-ui` in a font string? Require a named family.
3. `font-not-synced-to-css` — does the font shorthand match the CSS that paints
   the same text (size, weight, family)?
4. `lineheight-not-synced` — is the `lineHeight` passed to `layout*` the px value
   matching computed `line-height` (unitless CSS resolved to px)?
5. `letterspacing-not-synced` — is CSS `letter-spacing` passed via the
   `prepare()` options (`{ letterSpacing }`), never handed to `layout()`?
6. `missing-intl-segmenter` — is there an `Intl.Segmenter` / Canvas 2D guard
   before preparing (SSR / old-browser paths)?
7. `empty-string-height-clamp` — is empty-string height clamped with
   `Math.max(1, lineCount) * lineHeight` where browser-like sizing is needed?
8. `prepare-vs-preparewithsegments-misuse` — does the handle match the API? Line/
   range/cursor/stats APIs need `prepareWithSegments`; `layout()` height-only
   wants the cheaper `prepare`.
9. `materialize-in-hot-loop` — is `materializeLineRange` / `layoutWithLines` /
   `layoutNextLine` called inside a width-probing or stats loop instead of the
   non-materializing range/stats APIs?
10. `variable-font-axis-not-in-font-string` — is a width-changing axis (e.g.
    weight) reflected in the canvas font shorthand, not only in CSS
    `font-variation-settings`?
11. `prepare-does-horizontal-only` — is `lineHeight` wrongly passed to / cached on
    `prepare()`, or the handle keyed by lineHeight or width?

## Output format

For each issue found, output a pair tagged with the pitfall id:

> ❌ Problem (`<pitfall-id>`): one line on what is wrong and where (line/snippet).
> ✅ Fix: the corrected code, with `font` / `lineHeight` / `letterSpacing` synced
> to CSS, prepare-once / layout-many preserved, and a named font.

Group API-correctness errors (wrong signature, invented export, wrong handle)
the same way, citing the relevant `api.md` section instead of a pitfall id.
If the code is clean, say so plainly and note anything worth tightening.

For a thorough pass — large files, mixed core + rich-inline, or subtle
prepare/layout boundary bugs — dispatch the `pretext-reviewer` subagent and fold
its findings into the same ❌/✅ report.

Keep it concise: problems and fixes, no manual recap.
