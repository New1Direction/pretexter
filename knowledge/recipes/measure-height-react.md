# Measure a paragraph's height and line count in React with zero reflow

**Problem:** You need a paragraph's rendered pixel height and line count to size a container (accordion panel, virtualized row, layout-shift guard) but reading `offsetHeight`/`getBoundingClientRect()` per paragraph forces synchronous reflow. You also want resize to be cheap.
**Target(s):** DOM/React.

**Minimal correct code:**
```ts
import { useMemo } from 'react'
import { prepare, layout, type PrepareOptions } from '@chenglou/pretext'

// prepare() is the cold path: re-run ONLY when text, font, or options change.
// layout() is the hot path: re-run on every width / lineHeight change.
export function useParagraphHeight(
  text: string,
  font: string, // canvas shorthand kept in sync with CSS, e.g. '16px Inter'
  width: number, // content-box width in CSS px
  lineHeight: number, // matches the CSS line-height of the same text, in px
  options?: PrepareOptions, // { whiteSpace?, wordBreak?, letterSpacing? }
): { height: number; lineCount: number } {
  // Cold path. Segmenting + canvas measurement happen here, once per (text, font, options).
  const prepared = useMemo(
    () => prepare(text, font, options),
    [text, font, options?.whiteSpace, options?.wordBreak, options?.letterSpacing],
  )

  // Hot path. Pure arithmetic over cached widths — no DOM, no canvas, no string work.
  return useMemo(() => {
    const { height, lineCount } = layout(prepared, width, lineHeight)
    // Empty string yields { lineCount: 0, height: 0 }; a browser still sizes an
    // empty block to one line-height, so clamp to one line if you need that.
    return { height: Math.max(1, lineCount) * lineHeight, lineCount }
  }, [prepared, width, lineHeight])
}
```

Reading `font` and `lineHeight` straight from the rendered element keeps them honest with the CSS that actually paints the text (mirrors the `getComputedStyle` reads in `reference/demos/accordion.ts`):
```ts
const styles = getComputedStyle(paragraphEl)
const font = styles.font // canvas shorthand; falls back to building it from fontWeight/fontSize/fontFamily if empty
const lineHeight = Number.parseFloat(styles.lineHeight) // px
const width = paragraphEl.getBoundingClientRect().width // measure width once; do not measure height
```

**Why it's correct:**
- `prepare(text, font, options)` does the one-time horizontal-only work (whitespace normalization, `Intl.Segmenter` segmentation, glue rules, canvas `measureText`) and returns an opaque, width-independent `PreparedText`. Gating it behind `useMemo([text, font, options...])` keeps it on the cold path — re-preparing the same text on resize would defeat its precomputation (pitfall `rerun-prepare-on-resize`, `prepare-does-horizontal-only`).
- `layout(prepared, width, lineHeight)` returns `{ height, lineCount }` by pure arithmetic over the cached widths — no DOM read, no canvas call — so it never triggers reflow and is safe to run on every width change. `lineHeight` is supplied here, never to `prepare()`, because line height is a layout-time input (pitfall `lineheight-not-synced`).
- `height` is exactly `lineCount * lineHeight`. For an empty string `layout()` returns `{ lineCount: 0, height: 0 }`; browsers still reserve one line-height for an empty block, so `Math.max(1, lineCount) * lineHeight` reproduces that (pitfall `empty-string-height-clamp`).
- The `font` passed to `prepare()` is the canvas shorthand (`'16px Inter'`, `'500 17px Inter'`) and must match the consuming CSS; otherwise the measured widths diverge from what paints (pitfall `font-not-synced-to-css`). `letterSpacing`, if any, must likewise match CSS `letter-spacing` and is given to `prepare()` (pitfall `letterspacing-not-synced`).
- Use a named font in that shorthand. `system-ui` resolves to a different optical variant in canvas than in DOM on macOS, so it is unsafe for `layout()` accuracy (pitfall `system-ui-unsafe`).
- This is `prepare()` (the opaque fast-path handle), not `prepareWithSegments()`: height + line count never need per-line text or cursors, so the lighter handle is the right one (pitfall `prepare-vs-preparewithsegments-misuse`).
- Runtime requires `Intl.Segmenter` and Canvas 2D `measureText`, so this runs client-side after hydration, not during SSR (pitfall `missing-intl-segmenter`).

**Grounded in:** `reference/demos/accordion.ts` (prepare-once via `refreshPrepared`, `layout()` per item on every render/resize, `font` + `lineHeight` read from `getComputedStyle`) and `reference/README.md` use-case 1, including the empty-string clamp note.
**Related pitfalls:** `rerun-prepare-on-resize`, `prepare-does-horizontal-only`, `lineheight-not-synced`, `empty-string-height-clamp`, `font-not-synced-to-css`, `letterspacing-not-synced`, `system-ui-unsafe`, `prepare-vs-preparewithsegments-misuse`, `missing-intl-segmenter`.
