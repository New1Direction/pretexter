# Typography: turning measurements into beautiful text

Pretext gives you exact line counts, line widths, line cursors, and block
heights without touching the DOM. None of that is typography on its own — it is
the raw material. This file is the bridge: how to spend those cheap measurements
to get output that reads as *considered* rather than *wrapped*. Balanced rags,
shrink-wrapped bubbles, even vertical rhythm, professional headline fitting,
masonry that never overlaps, editorial flow around obstacles, and variable-font
art.

The whole discipline rests on one fact: `prepare()` / `prepareWithSegments()`
measure once (the cold path), and every `layout*` / `walk*` / `measure*` call
after that is pure arithmetic over cached widths. That makes it affordable to
*probe* many candidate widths and pick the prettiest one, instead of accepting
the first wrap the container hands you. Every technique below is some version of
"measure a lot, render once."

Two rules underpin everything, and breaking either silently corrupts the
output:

- `font`, `lineHeight`, and `letterSpacing` passed to pretext must match the CSS
  (or canvas) that actually paints the text. A mismatch means the line breaks
  you compute are not the line breaks the user sees. See pitfalls
  `font-not-synced-to-css`, `lineheight-not-synced`, `letterspacing-not-synced`.
- Use a named font (`Inter`, `"Helvetica Neue"`, `Georgia`, ...). `system-ui`
  resolves to different optical variants in canvas vs DOM on macOS and quietly
  ruins accuracy. See pitfall `system-ui-unsafe`.

`prepare()` / `prepareWithSegments()` do **horizontal-only** work
(`prepare-does-horizontal-only`). `lineHeight` is never passed to `prepare()`;
it is a layout-time input to `layout()` / `layoutWithLines()`. So you can probe a
thousand widths against one prepared handle, and only fold in `lineHeight` when
you finally compute a height.

---

## Balanced ragged-right & line-count tuning

**Mechanism:** binary-search `maxWidth` while checking `lineCount` via
`walkLineRanges()` (or `measureLineStats()`), then do **one**
`layoutWithLines()` at the chosen width.
**Grounded in:** `demos/bubbles-shared.ts`, `demos/dynamic-layout.ts`.

A greedy wrap at the container's full width often leaves an ugly short last line
— a single dangling word, or a heading that is 95% full on line one and one word
on line two. Because counting lines is free, you can search the *width* axis for
a value that produces a nicer rag while keeping the same line count.

The pattern from `bubbles-shared.ts`: find the natural line count at the
allowed max width, then binary-search down for the **narrowest** width that
still produces that same line count. That narrowest width is where the rag is
tightest and most even — no wasted trailing whitespace on any line.

```ts
import { layout, layoutWithLines, walkLineRanges, prepareWithSegments, type PreparedTextWithSegments } from '@chenglou/pretext'

const LINE_HEIGHT = 20

// How many lines does this width produce, and how wide is the widest line?
function collectWrapMetrics(prepared: PreparedTextWithSegments, maxWidth: number) {
  let maxLineWidth = 0
  const lineCount = walkLineRanges(prepared, maxWidth, line => {
    if (line.width > maxLineWidth) maxLineWidth = line.width
  })
  return { lineCount, maxLineWidth }
}

// The narrowest width that keeps the line count the container width produced.
function findTightWrapMetrics(prepared: PreparedTextWithSegments, maxWidth: number) {
  const initial = collectWrapMetrics(prepared, maxWidth)
  let lo = 1
  let hi = Math.max(1, Math.ceil(maxWidth))
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    // layout() is the cheapest line counter; no string work.
    const midLineCount = layout(prepared, mid, LINE_HEIGHT).lineCount
    if (midLineCount <= initial.lineCount) hi = mid
    else lo = mid + 1
  }
  return collectWrapMetrics(prepared, lo)
}

const prepared = prepareWithSegments('A short balanced message that should not dangle.', '15px "Helvetica Neue"')
const { maxLineWidth } = findTightWrapMetrics(prepared, 320)
// Now render exactly once at the satisfying width.
const { lines } = layoutWithLines(prepared, Math.ceil(maxLineWidth), LINE_HEIGHT)
```

Note the discipline: the search loop only ever calls `layout()` /
`walkLineRanges()`. You call `layoutWithLines()` (which allocates line strings)
**once**, at the chosen width. Do not materialize line text inside the search —
see pitfall `materialize-in-hot-loop`.

For a fixed line count with a *visually centered* rag (true "balanced text",
like CSS `text-wrap: balance`), the same idea applies: pick a target line count,
binary-search the narrowest width that still hits it, and you get lines of
roughly even length instead of one long-one-short.

---

## Shrink-to-fit / optical container sizing (multiline shrink-wrap)

**Mechanism:** `measureLineStats(prepared, maxWidth).maxLineWidth` gives the
widest *wrapped* line at a given cap; `measureNaturalWidth(prepared)` gives the
widest *forced* line when width is not the thing causing wraps.
**Grounded in:** `demos/bubbles-shared.ts`.

CSS `fit-content` shrink-wraps a single line but leaves dead space to the right
of multiline text: the box stays as wide as the widest line *could* have been,
not as wide as the widest line *is*. Pretext closes that gap.

- **`measureLineStats(prepared, maxWidth)`** wraps the text at `maxWidth` and
  returns `{ lineCount, maxLineWidth }` with no line/string allocation.
  `maxLineWidth` is the tightest box that still fits this wrap — the missing
  multiline shrink-wrap. Add your padding and you have a chat bubble or caption
  that hugs its text on every line.

```ts
import { measureLineStats, prepareWithSegments } from '@chenglou/pretext'

const PADDING_H = 12
const prepared = prepareWithSegments('Sounds good — see you at 6.', '15px "Helvetica Neue"')
const { maxLineWidth } = measureLineStats(prepared, 320) // 320 = max allowed bubble content width
const bubbleContentWidth = Math.ceil(maxLineWidth) + PADDING_H * 2
```

- **`measureNaturalWidth(prepared)`** answers a different question: "if width
  were unlimited, how wide is the widest line I am forced into?" Hard breaks
  (explicit `\n` under `pre-wrap`) still count, so this returns the widest forced
  line — the intrinsic width. Use it to size a box around content that should
  never wrap (a single-line label, a credit line), or to pick an upper bound for
  a width search.

```ts
import { measureNaturalWidth, prepareWithSegments } from '@chenglou/pretext'

const preparedCredit = prepareWithSegments('Leopold Aschenbrenner', '12px "Helvetica Neue"')
const creditWidth = Math.ceil(measureNaturalWidth(preparedCredit)) // the slot this name needs
```

`dynamic-layout.ts` uses the same idea for its byline: it walks a single line at a
very large width to get the credit's intrinsic width, then searches for a slot wide
enough to hold it beside the obstacle geometry. `measureNaturalWidth()` is the
dedicated public helper for that same measurement.

A subtlety worth internalizing: `measureLineStats(..., maxWidth)` and
`measureNaturalWidth(...)` are not the same number. The first respects your cap
and reports the widest *wrapped* line; the second ignores the cap and reports the
widest *unbreakable* line. For shrink-wrapping a bubble you usually want the
first. For "will this ever wrap at all?" you want the second.

---

## Justification quality, and when not to justify

**Mechanism:** `prepareWithSegments()` + `layoutNextLine()` give you each line's
`text`, natural `width`, and start/end cursors. From those you count the inter-word
spaces (in `line.text`) and treat `colWidth - line.width` as the slack to distribute.
Pretext does **not** return a `spaceCount` or per-word widths — your renderer derives
them (count spaces in `line.text`; measure a word's advance with the public
`measureNaturalWidth(prepareWithSegments(word, font))` if you need it).
**Grounded in:** `demos/justification-comparison.model.ts` (canvas).

Pretext does **not** justify text. It is a measurement engine: line breaking
matches CSS `white-space: normal` greedy wrapping. Full justification (stretching
inter-word spaces so both edges align) is a *rendering* decision you make on top
of pretext's measurements, and the justification demo is the model for it.

The demo lays out each paragraph with `layoutNextLine()`. For every line you get its
`text` and its natural `width`; count the inter-word spaces in `line.text` and
distribute the slack — `(colWidth - line.width) / spaceCount` — across them. (The
in-repo demo reads segment widths off its prepared handle directly; a public consumer
counts spaces from `line.text` and, when it needs a word's advance, measures it with
`measureNaturalWidth`.) The art is in deciding *whether* a given line should be
stretched at all:

```ts
import { layoutNextLine, prepareWithSegments, type LayoutCursor } from '@chenglou/pretext'

const prepared = prepareWithSegments(paragraph, '15px Georgia')
let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
const colWidth = 360

while (true) {
  const line = layoutNextLine(prepared, cursor, colWidth)
  if (line === null) break // text exhausted; the line before this was the last line
  const spaceCount = (line.text.match(/ /g) ?? []).length   // count inter-word spaces yourself
  const slack = colWidth - line.width                        // line.width is the natural (un-stretched) width
  const extraPerSpace = spaceCount > 0 ? slack / spaceCount : 0
  // Justify only when the rules below allow it; otherwise paint line.text ragged.
  cursor = line.end
}
```

When **not** to justify — the rules the demo's badness model encodes:

- **Never justify the last line of a paragraph.** Stretching it produces a sparse,
  unnatural final line. Detect it: the line whose `end` cursor reaches the end of
  the text is a paragraph end; render it ragged.
- **Never justify very short lines.** The demo treats a line whose natural width
  is below ~60% of the column as ragged — stretching it opens gaping holes.
- **Reject "rivers."** When the per-space stretch exceeds ~1.5× the normal space
  width, vertically aligned gaps form rivers down the column. The demo penalizes
  these heavily and, past a threshold, refuses the break. The practical rule:
  if `(colWidth - line.width) / spaceCount` is much larger than a normal space,
  prefer a different break or leave the line ragged.
- **Reject over-tight lines.** Squeezing spaces below ~65% of normal looks
  cramped; the demo penalizes that too.

The deeper lesson: greedy wrapping plus naive justification is what produces bad
justified text on the web. The demo shows the upgrade path — feed per-line and
per-word measurements (the line widths pretext gives you, plus word advances you
measure with `measureNaturalWidth` or the canvas) into an optimal (Knuth–Plass-style)
line breaker that minimizes total badness across the whole paragraph, optionally with
soft-hyphen break candidates. Pretext supplies exact line widths; the per-word widths,
the badness function, and the DP are yours. For app text and short UI strings, ragged-right is almost always
the right default; justify only narrow editorial columns where you can afford the
quality machinery.

For hyphenation as a justification aid, insert soft hyphens (`­`) into the
text *before* `prepareWithSegments()`. Pretext treats them as optional break
points: unchosen ones stay invisible, and a chosen one materializes as a trailing
`-` in `layoutWithLines()` / `materializeLineRange()` output. Prefer conservative,
locale-aware insertion; pretext has no built-in automatic hyphenation.

---

## Vertical rhythm: lineHeight discipline

**Mechanism:** `layout()` / `layoutWithLines()` return `height = lineCount *
lineHeight`, with `lineHeight` supplied by you at layout time.

Vertical rhythm — every line of body text landing on a consistent baseline grid
— is purely a matter of keeping one `lineHeight` value and using it everywhere:
as the third argument to `layout()`, as the `y` step when you position lines, and
as the CSS `line-height` of the painted element. Because `prepare()` does no
vertical work, this number lives entirely in your layout code and is trivial to
keep consistent across a column.

```ts
import { layoutWithLines, prepareWithSegments } from '@chenglou/pretext'

const BODY_LINE_HEIGHT = 30 // also set element.style.lineHeight = '30px'
const prepared = prepareWithSegments(body, '18px Georgia')
const { lines, height } = layoutWithLines(prepared, columnWidth, BODY_LINE_HEIGHT)
for (let i = 0; i < lines.length; i++) {
  // y advances by exactly one rhythm unit per line
  place(lines[i].text, x, i * BODY_LINE_HEIGHT)
}
```

The trap is `lineheight-not-synced`: if you pass `30` to `layout()` but the CSS
renders at `line-height: 1.4` on an 18px font (≈25px), every height you computed
is wrong and the rhythm drifts. Pin `line-height` to a px value in CSS and pass
that same number to pretext. The editorial demos do this rigorously — body,
headline, pullquote, and credit each carry an explicit px `lineHeight` used both
for measurement and for the DOM `style.lineHeight`.

One more rhythm detail, `empty-string-height-clamp`: `layout('', w, lh)` returns
`{ lineCount: 0, height: 0 }`, but a browser still gives an empty block one line
of height. If you need that behavior (e.g. an empty input row that should not
collapse), clamp with `Math.max(1, lineCount) * lineHeight`.

---

## Widow & orphan avoidance via small width nudges

**Mechanism:** `walkLineRanges()` to inspect the last line, then nudge `maxWidth`
by a few pixels and re-check — all free, all arithmetic.
**Grounded in:** `demos/bubbles-shared.ts` (the same line-count-preserving search).

A *widow* is a lone last word on its own line; an *orphan* is a short fragment
stranded at a column top. Because re-wrapping at a new width costs nothing, you
can detect a one-word last line and search for a slightly narrower width that
pulls a companion word down with it — without adding a line.

```ts
import { walkLineRanges, type LayoutLineRange, type PreparedTextWithSegments } from '@chenglou/pretext'

// Returns the final LayoutLineRange so you can inspect its start/end span.
function lastLine(prepared: PreparedTextWithSegments, maxWidth: number): LayoutLineRange | null {
  let last: LayoutLineRange | null = null
  walkLineRanges(prepared, maxWidth, line => { last = line })
  return last
}
```

The practical loop: get the line count and the last line at your container width;
if the last line holds too little (e.g. its `start`/`end` span only one segment),
step `maxWidth` down by a pixel or two and re-`walkLineRanges()`. Accept the first
narrower width whose line count is unchanged *and* whose last line is no longer a
widow. This is the same narrowest-width-same-line-count search as balanced rag,
just with an extra "is the last line healthy?" predicate. Keep all probing on
`walkLineRanges()` / `measureLineStats()`; materialize only the final chosen wrap.

---

## Masonry packing using measured heights

**Mechanism:** `prepare()` once per card, then `layout(prepared, textWidth,
lineHeight).height` per card to pack columns by shortest-first.
**Grounded in:** `demos/masonry/index.ts`.

Masonry needs the exact pixel height of every card *before* placing it, so it can
drop each card into the currently-shortest column. DOM measurement makes this
quadratic and reflow-bound; pretext makes it pure arithmetic. The masonry demo
prepares every card's text once at startup, then on every resize recomputes
column widths and re-lays out — calling only `layout()`.

```ts
import { prepare, layout, type PreparedText } from '@chenglou/pretext'

const font = '15px "Helvetica Neue"'
const lineHeight = 22
const cardPadding = 16

// Cold path: prepare every card exactly once.
const cards: Array<{ text: string, prepared: PreparedText }> =
  texts.map(text => ({ text, prepared: prepare(text, font) }))

// Hot path: on resize, recompute widths and re-layout. No re-prepare.
function packColumns(colCount: number, colWidth: number) {
  const textWidth = colWidth - cardPadding * 2
  const colHeights = new Float64Array(colCount)
  const placed: Array<{ x: number, y: number, h: number }> = []

  for (const card of cards) {
    let shortest = 0
    for (let c = 1; c < colCount; c++) {
      if (colHeights[c]! < colHeights[shortest]!) shortest = c
    }
    const { height } = layout(card.prepared, textWidth, lineHeight)
    const totalH = height + cardPadding * 2
    placed.push({ x: shortest * (colWidth + 12), y: colHeights[shortest]!, h: totalH })
    colHeights[shortest]! += totalH + 12
  }
  return placed
}
```

The two pitfalls this demo guards against: `rerun-prepare-on-resize` (prepare is
done once at startup, never inside the resize handler) and
`prepare-vs-preparewithsegments-misuse` (masonry needs only heights, so it uses
the lean `prepare()` + `layout()` pair, not the richer segment-carrying handle).
Pick `prepare()` whenever you need height/line-count only.

---

## Multi-column editorial composition + float-aware variable-width flow

**Mechanism:** `layoutNextLine()` (or `layoutNextLineRange()` +
`materializeLineRange()`) streams one line at a time, each at whatever width that
band allows; the returned `end` cursor carries the exact position forward into
the next column or the next line.
**Grounded in:** `demos/editorial-engine.ts`, `demos/dynamic-layout.ts`.

This is where pretext's measurements become genuine print-quality layout — text
flowing around drop caps, pull quotes, logos, and animated obstacles, then
handing off seamlessly between columns. Two capabilities combine:

**Variable-width flow (text wrap / CSS Shapes, but better).** For each line, you
compute which horizontal intervals are blocked by obstacles in that line's
vertical band, subtract them from the column to get the available slot width, and
pass that width to `layoutNextLine()`. The engine returns exactly the text that
fits that slot; you advance the cursor and the `y` by `lineHeight`. Unlike CSS
Shapes, obstacles can be any shape, on both sides, and can animate — because the
recompute is sub-millisecond.

```ts
import { layoutNextLine, type LayoutCursor, type PreparedTextWithSegments } from '@chenglou/pretext'

function layoutColumn(
  prepared: PreparedTextWithSegments,
  startCursor: LayoutCursor,
  regionX: number, regionY: number, regionW: number, regionH: number,
  lineHeight: number,
  slotWidthForBand: (top: number, bottom: number) => number, // your obstacle math
) {
  let cursor = startCursor
  let lineTop = regionY
  const lines: Array<{ x: number, y: number, text: string }> = []

  while (lineTop + lineHeight <= regionY + regionH) {
    const width = slotWidthForBand(lineTop, lineTop + lineHeight)
    const line = layoutNextLine(prepared, cursor, width)
    if (line === null) break // text exhausted
    lines.push({ x: regionX, y: lineTop, text: line.text })
    cursor = line.end
    lineTop += lineHeight
  }
  return { lines, cursor } // cursor is the handoff point
}
```

**Column handoff.** Run that loop for the left column until it returns (region
full or text exhausted), then start the right column's loop with the **returned
cursor** as its `startCursor`. The cursor carries the precise segment/grapheme
position, so the second column continues with no duplication and no gap — exactly
how `dynamic-layout.ts` flows one continuous article across two obstacle-routed
columns, and how `editorial-engine.ts` flows body text across up to three
columns around a drop cap and two pull quotes.

If you only need line geometry (widths/positions) for occlusion, virtualization,
or speculative slot-fitting and not yet the strings, use `layoutNextLineRange()`
and call `materializeLineRange()` only on the lines you actually paint. That keeps
string allocation off the speculative path (`materialize-in-hot-loop`).

For rich inline runs *within* such flow — mentions, code spans, chips that must
stay atomic, with browser-correct boundary-space collapse — reach for the
inline-only helper at `@chenglou/pretext/rich-inline`
(`prepareRichInline`, `walkRichInlineLineRanges`, `materializeRichInlineLineRange`,
`layoutNextRichInlineLineRange`, `measureRichInlineStats`). It is `white-space:
normal`-only and inline-only on purpose; it is not a nested markup engine.

```ts
import { prepareRichInline, walkRichInlineLineRanges, materializeRichInlineLineRange } from '@chenglou/pretext/rich-inline'

const prepared = prepareRichInline([
  { text: 'Ship ', font: '500 17px Inter' },
  { text: '@maya', font: '700 12px Inter', break: 'never', extraWidth: 22 }, // atomic chip + its padding/border
  { text: "'s rich-note", font: '500 17px Inter' },
])
walkRichInlineLineRanges(prepared, 320, range => {
  const line = materializeRichInlineLineRange(prepared, range)
  // each fragment carries its source itemIndex, text slice, gapBefore, and cursors
})
```

---

## Adaptive headline fitting

**Mechanism:** binary-search font size; at each candidate size, re-`prepare` the
headline at the candidate font and `walkLineRanges()` to check both line count
and whether any line breaks *inside a word* (`line.end.graphemeIndex !== 0`).
**Grounded in:** `demos/dynamic-layout.ts`, `demos/editorial-engine.ts`.

Professional headlines are as large as possible without breaking a word across
lines and without overflowing their height budget. Both editorial demos do this
with a size binary search. The key signal: a line whose `end` cursor sits
mid-word (`end.graphemeIndex !== 0`) means a word was split — disqualify that
size.

```ts
import { walkLineRanges, layoutWithLines, prepareWithSegments } from '@chenglou/pretext'

const FAMILY = 'Georgia, serif'
const TEXT = 'THE FUTURE OF TEXT LAYOUT'

function fitHeadline(maxWidth: number, maxHeight: number, maxSize = 92) {
  let lo = 20, hi = maxSize, best = lo
  let bestLines: { text: string, width: number }[] = []

  while (lo <= hi) {
    const size = Math.floor((lo + hi) / 2)
    const font = `700 ${size}px ${FAMILY}`
    const lineHeight = Math.round(size * 0.93)
    const prepared = prepareWithSegments(TEXT, font)

    let breaksWord = false
    let lineCount = 0
    walkLineRanges(prepared, maxWidth, line => {
      lineCount++
      if (line.end.graphemeIndex !== 0) breaksWord = true // split a word — reject
    })

    if (!breaksWord && lineCount * lineHeight <= maxHeight) {
      best = size
      bestLines = layoutWithLines(prepared, maxWidth, lineHeight).lines // materialize only on accept
      lo = size + 1
    } else {
      hi = size - 1
    }
  }
  return { fontSize: best, lines: bestLines }
}
```

Two disciplines hide here. First, font size lives in the `font` string passed to
`prepare`, so each candidate size genuinely needs its own `prepareWithSegments()`
call — that is correct, not a violation of "prepare once": the *text* is the same
but the *measurement config* (font size) changed, so the cached widths must be
recomputed. Second, `layoutWithLines()` (string allocation) runs only on accepted
sizes, never on rejected probes.

---

## Variable-font typographic art

**Mechanism:** vary the canvas `font` string per glyph (weight, style, size) and
measure each variant's advance with the public
`measureNaturalWidth(prepareWithSegments(ch, font))`; pretext sees the axis only
through the font string.
**Grounded in:** `demos/variable-typographic-ascii.ts`.

The ASCII-art demo builds a brightness-sorted palette of glyphs across weights
(`300/500/800`) and styles (`normal/italic`), measuring each glyph's advance
width so it can pack proportional rows to a target width. Each variant is a
distinct `font` string, and pretext measures it accordingly:

```ts
import { measureNaturalWidth, prepareWithSegments } from '@chenglou/pretext'

function measureWidth(ch: string, font: string): number {
  // measureNaturalWidth returns the widest forced line; for a single glyph that is its advance.
  return measureNaturalWidth(prepareWithSegments(ch, font))
}

const FAMILY = 'Georgia, serif'
for (const style of ['normal', 'italic'] as const) {
  for (const weight of [300, 500, 800] as const) {
    const font = `${style === 'italic' ? 'italic ' : ''}${weight} 14px ${FAMILY}`
    const w = measureWidth('a', font) // advance for 'a' at this weight/style
    // ...build palette entry...
  }
}
```

The load-bearing rule is `variable-font-axis-not-in-font-string`: pretext only
accounts for a variable-font axis when that axis is expressed in the canvas
`font` shorthand — most reliably the *weight*. Standalone CSS features outside the
shorthand (`font-variation-settings`, `font-feature-settings`,
`font-optical-sizing`) are not modeled, so a width you measured at one axis value
will not match a glyph painted at a different value. Keep weight (and any other
axis you can fold into the font string) identical between the `font` you measure
with and the CSS that paints. `measureNaturalWidth()` gives a single glyph's
intrinsic advance through the public API, so you never reach into the prepared
handle's internal arrays; it takes the richer handle, which is why you pass it a
`prepareWithSegments()` result rather than the opaque `prepare()`.

---

## The shape of every technique

1. **Prepare once** (`prepare` for heights/counts, `prepareWithSegments` for
   lines/cursors and the `measure*` widths). Re-prepare only when the text or the
   measurement config (font, whiteSpace, wordBreak, letterSpacing) actually
   changes — including a font-size sweep, where the font string itself changes.
2. **Probe cheaply** with `layout`, `walkLineRanges`, `measureLineStats`,
   `measureNaturalWidth`, `layoutNextLineRange` — pure arithmetic, so search
   widths, sizes, and break points freely.
3. **Materialize once** with `layoutWithLines`, `layoutNextLine`, or
   `materializeLineRange`, only at the chosen configuration. Never build line
   strings inside a search loop.
4. **Keep `font`, `lineHeight`, `letterSpacing` synced to the CSS/canvas** that
   paints, and use a named font, or every measurement above describes text the
   user never sees.
