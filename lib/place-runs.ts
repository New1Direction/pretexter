/**
 * placeRuns — the pure positioning core of the high-level layout-box API.
 *
 * @chenglou/pretext gives you wrapped lines with measured widths but no x/y placement
 * and no alignment. placeRuns turns `{ text, width }[]` lines into positioned runs
 * `{ x, y, text, width, lineIndex, baseline }` for a box, with horizontal + vertical
 * alignment and (approximate) vertical writing-mode support. It is intentionally PURE —
 * no DOM, no canvas, no pretext import — so it is trivially testable and reusable across
 * the DOM / SVG / Canvas / WebGL renderers.
 *
 * Feed it the output of pretext's layoutWithLines(...).lines (each has .text and .width),
 * or any { text, width } pairs you measured yourself.
 */

export type Line = { text: string; width: number }

export type HAlign = 'left' | 'center' | 'right' | 'justify' | 'start' | 'end'
export type VAlign = 'top' | 'middle' | 'bottom'
export type WritingMode = 'horizontal-tb' | 'vertical-rl' | 'vertical-lr'

export type PlaceOptions = {
  /** Box inline size (px). For horizontal-tb this is the width; for vertical it is the height the columns run down. */
  width: number
  /** Box block size (px). Optional; needed for vertical alignment within the box. */
  height?: number
  /** Line height in px (the block-axis step between lines). Sync with your CSS line-height. */
  lineHeight: number
  align?: { h?: HAlign; v?: VAlign }
  /** Distance from the line's top to the alphabetic baseline, px. Defaults to lineHeight * 0.8. */
  ascent?: number
  /** Default 'horizontal-tb'. 'vertical-rl'/'vertical-lr' place each line as a column (approximate — see notes). */
  writingMode?: WritingMode
}

export type PositionedRun = {
  text: string
  /** Top-left x of the run's box, px (viewport/box-local). */
  x: number
  /** Top y of the run's box, px. */
  y: number
  /** The run's measured advance length, px (horizontal width, or column length in vertical mode). */
  width: number
  lineIndex: number
  /** Alphabetic-baseline offset from the run's top (horizontal mode); for canvas use textBaseline:'alphabetic' at y + baseline. */
  baseline: number
  /** True for the paragraph's last line — never full-justify this one. */
  isLastLine: boolean
  /** Justification helpers (only meaningful when align.h === 'justify' and not last line). */
  gaps: number
  slackPerGap: number
  vertical: boolean
}

export type PlacedLayout = {
  blockWidth: number
  blockHeight: number
  lineCount: number
  writingMode: WritingMode
  runs: PositionedRun[]
}

function countGaps(text: string): number {
  // inter-word break opportunities ~= runs of whitespace between non-space content
  const m = text.trim().match(/\s+/g)
  return m ? m.length : 0
}

export function placeRuns(lines: Line[], opts: PlaceOptions): PlacedLayout {
  const lineHeight = opts.lineHeight
  const ascent = opts.ascent ?? lineHeight * 0.8
  const h: HAlign = opts.align?.h ?? 'left'
  const v: VAlign = opts.align?.v ?? 'top'
  const mode: WritingMode = opts.writingMode ?? 'horizontal-tb'
  const n = lines.length
  const vertical = mode !== 'horizontal-tb'

  // Block axis = number of lines * lineHeight; inline axis = the widest line.
  const blockAxis = n * lineHeight
  const maxWidth = lines.reduce((m, l) => (l.width > m ? l.width : m), 0)

  // For horizontal-tb: blockWidth = inline (max line width), blockHeight = block axis.
  // For vertical:      blockWidth = block axis (columns), blockHeight = inline (max column length).
  const blockWidth = vertical ? blockAxis : maxWidth
  const blockHeight = vertical ? maxWidth : blockAxis

  // Offset of the whole block within the box along each axis.
  const inlineBox = opts.width // horizontal: box width; vertical: box height (column run length)
  const blockBox = opts.height // the cross/stacking extent of the box

  const vOffset =
    blockBox == null ? 0 : v === 'middle' ? (blockBox - blockAxis) / 2 : v === 'bottom' ? blockBox - blockAxis : 0

  const inlineOffset = (lineWidth: number): number => {
    if (h === 'right' || h === 'end') return inlineBox - lineWidth
    if (h === 'center') return (inlineBox - lineWidth) / 2
    return 0 // left / start / justify
  }

  const runs: PositionedRun[] = lines.map((line, i): PositionedRun => {
    const isLastLine = i === n - 1
    const gaps = countGaps(line.text)
    const slack = inlineBox - line.width
    const slackPerGap = h === 'justify' && !isLastLine && gaps > 0 ? slack / gaps : 0

    if (!vertical) {
      const y = vOffset + i * lineHeight
      const x = inlineOffset(line.width)
      return { text: line.text, x, y, width: line.width, lineIndex: i, baseline: ascent, isLastLine, gaps, slackPerGap, vertical }
    }

    // Vertical writing modes: each line becomes a column. lineHeight is the column thickness.
    // vertical-rl: first column on the RIGHT, columns advance leftward. vertical-lr: left → right.
    // NOTE: column length uses pretext's horizontal advance as a proxy; exact vertical metrics
    // (vert/vrt2 advances) require a shaper — see recipe vertical-cjk.md.
    const columnFromLeft = mode === 'vertical-rl' ? n - 1 - i : i
    const x = columnFromLeft * lineHeight
    const colInlineOffset = h === 'right' || h === 'end' ? inlineBox - line.width : h === 'center' ? (inlineBox - line.width) / 2 : 0
    const y = colInlineOffset // run flows downward from here
    return { text: line.text, x, y, width: line.width, lineIndex: i, baseline: ascent, isLastLine, gaps, slackPerGap, vertical }
  })

  return { blockWidth, blockHeight, lineCount: n, writingMode: mode, runs }
}
