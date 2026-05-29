/**
 * layoutBox — the easy, high-level entry point.
 *
 * One call: text + font + a box + alignment → positioned runs ready for any renderer
 * (runsToSVG / renderRunsToCanvas / renderRunsToDOM, or WebGL). It wraps the two pretext
 * primitives (prepareWithSegments + layoutWithLines) and the pure placeRuns positioner.
 *
 * Dependency-free by design: instead of importing @chenglou/pretext directly (which would tie
 * this file to a node_modules location and break browser bundling), it takes those two functions
 * via `makeLayoutBox(pretext)`. Wire it once:
 *
 *   import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
 *   import { makeLayoutBox } from './layout-box'
 *   const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })
 *
 * Runtime: pretext needs Intl.Segmenter + Canvas 2D (a browser or canvas-capable runtime).
 */

import { placeRuns, type HAlign, type VAlign, type WritingMode, type PlacedLayout } from './place-runs.ts'

export type PretextLineApi = {
  prepareWithSegments: (text: string, font: string, options?: unknown) => unknown
  layoutWithLines: (prepared: unknown, maxWidth: number, lineHeight: number) => { lines: { text: string; width: number }[] }
}

export type LayoutBoxOptions = {
  text: string
  /** Canvas font shorthand, e.g. '500 17px Inter'. Use a named font (not system-ui), synced to your CSS. */
  font: string
  /** Box width in px (inline run-length budget for horizontal text). */
  width: number
  /** Box height in px. Needed for vertical alignment; the column-length budget for vertical writing modes. */
  height?: number
  /** Line height in px (block-axis step). Keep synced with CSS line-height. */
  lineHeight: number
  align?: { h?: HAlign; v?: VAlign }
  writingMode?: WritingMode
  /** Passed to prepareWithSegments: { whiteSpace, wordBreak, letterSpacing }. */
  prepare?: { whiteSpace?: 'normal' | 'pre-wrap'; wordBreak?: 'normal' | 'keep-all'; letterSpacing?: number }
  /** Top→baseline distance in px; defaults to lineHeight * 0.8. */
  ascent?: number
}

export function makeLayoutBox(pt: PretextLineApi) {
  return function layoutBox(o: LayoutBoxOptions): PlacedLayout {
    const vertical = !!o.writingMode && o.writingMode !== 'horizontal-tb'
    // The wrap budget (line-length cap) is the inline axis: width for horizontal, height for vertical.
    const wrapBudget = vertical ? o.height ?? o.width : o.width
    const prepared = pt.prepareWithSegments(o.text, o.font, o.prepare)
    const { lines } = pt.layoutWithLines(prepared, wrapBudget, o.lineHeight)
    return placeRuns(
      lines.map((l) => ({ text: l.text, width: l.width })),
      {
        width: wrapBudget,
        height: vertical ? o.width : o.height,
        lineHeight: o.lineHeight,
        align: o.align,
        writingMode: o.writingMode,
        ascent: o.ascent,
      },
    )
  }
}
