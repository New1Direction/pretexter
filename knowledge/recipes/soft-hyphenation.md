# Opt-in soft hyphenation in manual layout

**Problem:** You want long words to break at specific, sanctioned points (and show a trailing hyphen on the broken line) without pretext fragmenting them arbitrarily. Pretext has no automatic hyphenation engine, but it honors soft hyphens (U+00AD) you insert yourself before preparing the text.

**Target(s):** Canvas 2D, SVG, Server/Node-Bun (any manual-layout target that renders `LayoutLine.text` itself).

**Minimal correct code:**
```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const SHY = '­' // U+00AD SOFT HYPHEN

// Insert soft hyphens at sanctioned break points BEFORE preparing.
// Conservative, hand-placed points beat aggressive pattern hyphenation.
const text = `un${SHY}for${SHY}tu${SHY}nate${SHY}ly the supercalifragilistic word wraps`

const BODY_FONT = '16px Inter' // keep in sync with the CSS used to render
const prepared = prepareWithSegments(text, BODY_FONT)

// layoutWithLines materializes line.text, so a chosen soft-hyphen break
// shows up as a real trailing '-'.
const { lines } = layoutWithLines(prepared, 120, 22) // 120px max width, 22px line height
for (let i = 0; i < lines.length; i++) {
  ctx.fillText(lines[i].text, 0, i * 22) // e.g. "unfor-" on a broken line
}
```

**Why it's correct:**
- The `­` characters are inserted into the source string *before* `prepareWithSegments()`. Pretext's analysis classifies each U+00AD as a `soft-hyphen` segment with zero measured width, so an unbroken soft hyphen stays invisible and contributes nothing to the line. It only becomes a candidate break point.
- When the breaker chooses a soft-hyphen break, it pays `discretionaryHyphenWidth` (the measured width of `-` in the prepared font, plus any letter-spacing) for that line — so the line-fit math already accounts for the visible hyphen, not just the invisible U+00AD.
- `layoutWithLines()` (not `layout()`) is used because it materializes `line.text`. When a line ends on a chosen soft-hyphen break, the materialized text appends a literal `-`; the invisible U+00AD itself is never emitted into `line.text`. `layout()` only returns `{ height, lineCount }` and would never expose the trailing hyphen.
- `prepareWithSegments()` is required (not `prepare()`) because line materialization needs the segment stream; the opaque `prepare()` handle cannot be fed to `layoutWithLines()`. See pitfall `prepare-vs-preparewithsegments-misuse`.
- Discipline: `prepareWithSegments()` runs once (cold path); insert the soft hyphens before that one call. On resize, rerun only `layoutWithLines()` with the new width — never re-prepare (`rerun-prepare-on-resize`). The font passed to `prepareWithSegments()` is the same string driving the rendered glyphs, so it must match the CSS / canvas font exactly (`font-not-synced-to-css`), and `lineHeight` is supplied at layout time, never to prepare (`prepare-does-horizontal-only`).
- Automatic, dictionary-based hyphenation is not built in. For mixed-language or user-generated text, prefer conservative, locale-aware soft-hyphen insertion over aggressive pattern hyphenation, which can place breaks that are wrong for the actual language run.

**Grounded in:** derived (no upstream demo) — pattern: adapts the README "hyphenation in manual layout" note and the `layoutWithLines()` materialization example (README use-case 2), confirmed against `reference/src/analysis.ts` (U+00AD -> `soft-hyphen`), `reference/src/layout.ts` (`discretionaryHyphenWidth`), and `reference/src/line-text.ts` (trailing `-` materialization).

**Related pitfalls:** prepare-vs-preparewithsegments-misuse, rerun-prepare-on-resize, font-not-synced-to-css, lineheight-not-synced, prepare-does-horizontal-only, system-ui-unsafe
