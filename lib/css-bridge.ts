/**
 * css-bridge — small helpers that turn pretext measurements into CSS the browser consumes
 * declaratively (one layout, no measure→reflow→adjust loop).
 *
 * - fitFontSize: largest font-size that fits a box (binary search a "fits?" predicate).
 * - toClamp: assemble a fluid-type CSS clamp() string.
 * - intrinsicSizes: map pretext widths to CSS min/max/fit-content semantics.
 * - lineClampInfo / cssVars: drive line-clamp UIs and custom properties from measurements.
 *
 * All pure — wire the predicates/widths to pretext (layout / walkLineRanges / measureNaturalWidth).
 */

/** Largest integer size in [min, max] where `fits(size)` is true (assumes smaller always fits). */
export function fitFontSize(fits: (size: number) => boolean, opts: { min?: number; max: number }): number {
  let lo = Math.max(1, Math.floor(opts.min ?? 1))
  let hi = Math.floor(opts.max)
  let best = lo
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (fits(mid)) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

/** Fluid-type clamp(): preferred is a vw value; min/max are px bounds. */
export function toClamp(minPx: number, preferredVw: number, maxPx: number): string {
  return `clamp(${minPx}px, ${preferredVw}vw, ${maxPx}px)`
}

/** pretext widths → CSS intrinsic-size keywords. `naturalWidth` = measureNaturalWidth (≈max-content),
 *  `widestWord` = the longest unbreakable run (≈min-content), `wrappedMax` = measureLineStats(cap).maxLineWidth (≈fit-content). */
export function intrinsicSizes(opts: { naturalWidth: number; widestWord: number; wrappedMax: number }): {
  minContent: number
  maxContent: number
  fitContent: number
} {
  return { minContent: opts.widestWord, maxContent: opts.naturalWidth, fitContent: opts.wrappedMax }
}

/** Where -webkit-line-clamp will cut, and how much is hidden. `total` = full line count; `clamp` = the limit. */
export function lineClampInfo(total: number, clamp: number): { clamped: boolean; visibleLines: number; hiddenLines: number } {
  const visibleLines = Math.min(total, clamp)
  return { clamped: total > clamp, visibleLines, hiddenLines: Math.max(0, total - clamp) }
}

/** Custom properties to publish from a layout so CSS sizes things in one pass (no reflow). */
export function cssVars(layout: { lineCount: number; blockHeight: number; blockWidth: number }): Record<string, string> {
  return {
    '--lines': String(layout.lineCount),
    '--block-h': `${Math.round(layout.blockHeight * 100) / 100}px`,
    '--fit-size': `${Math.round(layout.blockWidth * 100) / 100}px`,
  }
}
