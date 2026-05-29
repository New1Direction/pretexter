# CJK / Hangul line breaking with `word-break: keep-all`

**Problem:** By default Pretext breaks CJK text per character (matching CSS `word-break: normal`), which scatters Chinese/Japanese/Korean runs across lines mid-word. You want CSS-like `word-break: keep-all`, where CJK/Hangul runs stay cohesive and only break at real boundaries, while overlong runs still fall back to grapheme breaking.
**Target(s):** DOM/React, Canvas 2D, SVG, Server/Node-Bun (all share the same `prepare()` + `layout()` model).

**Minimal correct code:**
```ts
import { prepare, layout } from '@chenglou/pretext'

// Opt into keep-all at prepare() time. This is HORIZONTAL-only work:
// segment, apply CJK/Hangul keep-all glue rules, measure with canvas.
const prepared = prepare(
  '한국어테스트 텍스트 레이아웃, 春天到了中文测试',
  '16px Inter',
  { wordBreak: 'keep-all' },
)

// layout() is the hot path: pure arithmetic. lineHeight is a layout-time input.
const { height, lineCount } = layout(prepared, 320, 24)

// On resize, rerun ONLY layout() — never prepare().
function onResize(nextWidth: number) {
  return layout(prepared, nextWidth, 24)
}
```

If you need the actual lines for manual rendering (Canvas/SVG/server), swap in `prepareWithSegments()` and keep the same option:
```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const prepared = prepareWithSegments(
  '中文，测试。日本語foo-bar',
  '16px Inter',
  { wordBreak: 'keep-all' },
)
const { lines } = layoutWithLines(prepared, 320, 24) // 320px max width, 24px line height
for (let i = 0; i < lines.length; i++) {
  // ctx.fillText(lines[i].text, 0, i * 24)
}
```

**Why it's correct:**
- `{ wordBreak: 'keep-all' }` is the only place this policy belongs: it is a real `prepare()` / `prepareWithSegments()` option (`PrepareOptions.wordBreak?: 'normal' | 'keep-all'`). All keep-all glue work happens during the one-time prepare pass, so `layout()` stays pure arithmetic — no DOM, no canvas, no string work.
- Under keep-all, contiguous CJK/Hangul runs are merged so they do not break per character. `prepareWithSegments('한국어테스트', ...).segments` is `['한국어테스트']` (one cohesive run); `'中文，测试。'` segments to `['中文，', '测试。']`, keeping the ideographic comma and full stop attached to their neighbors via kinsoku rules.
- Keep-all still lets runs break through a true script boundary. `'日本語foo-bar'` at a width that only fits `日本語f` yields a first line of `日本語f` under keep-all (versus `日本語` under normal), because the Latin sub-run remains breakable at the script transition.
- The `overflow-wrap: break-word` fallback is unchanged: a single run wider than the container still breaks at grapheme boundaries at very narrow widths. Keep-all suppresses *ordinary* intra-CJK breaks, not the last-resort fallback.
- `lineHeight` (here `24`) is passed to `layout()` / `layoutWithLines()`, never to `prepare()`. `prepare()` does horizontal-only work (see pitfall `prepare-does-horizontal-only`).
- Use a named font like `Inter`, not `system-ui`: canvas and DOM can resolve different fonts on macOS, so `system-ui` is unsafe for layout accuracy.
- Keep `font` and `lineHeight` (and `letterSpacing`, if any) in sync with the CSS that renders this same text, or measured line counts and heights will drift from what the browser paints.

**Grounded in:** derived (no upstream demo) — pattern: adapts the README "measure a paragraph's height without touching DOM" `prepare()` + `layout()` flow, with keep-all semantics confirmed against `reference/src/layout.test.ts` (`'한국어테스트'`, `'中文，测试。'`, `'日本語foo-bar'` cases) and `reference/src/analysis.ts` keep-all glue/kinsoku rules.

**Related pitfalls:** `rerun-prepare-on-resize`, `prepare-does-horizontal-only`, `lineheight-not-synced`, `font-not-synced-to-css`, `system-ui-unsafe`, `prepare-vs-preparewithsegments-misuse`, `missing-intl-segmenter`.
