/**
 * balance — a text-wrap: balance / pretty engine on top of pretext, with NO line-count cap
 * (CSS caps balance at ~6 lines in Chrome / ~10 in Firefox) and a tunable objective.
 *
 * Pure search core: given a monotonic predicate over candidate widths, binary-search the
 * narrowest width that satisfies it. `balanceWidth` finds the narrowest width that preserves the
 * line count (even rag); `prettyWidth` additionally forbids a too-short last line (orphan).
 * Wire `lineCountAt` to pretext's `walkLineRanges`/`measureLineStats` (no string allocation),
 * then call `layoutWithLines` once at the chosen width.
 */

/** Narrowest integer width in [lo, hi] where `accept(w)` is true. Assumes accept is monotonic
 *  (true for wider widths). Returns null if even `hi` fails. */
export function searchNarrowestWidth(accept: (w: number) => boolean, hi: number, lo = 1): number | null {
  const top = Math.ceil(hi)
  if (!accept(top)) return null
  let a = Math.max(1, Math.floor(lo))
  let b = top
  while (a < b) {
    const mid = Math.floor((a + b) / 2)
    if (accept(mid)) b = mid
    else a = mid + 1
  }
  return a
}

/** text-wrap: balance — narrowest width keeping the line count the full width produced. */
export function balanceWidth(lineCountAt: (w: number) => number, maxWidth: number, opts: { minWidth?: number } = {}): number {
  const target = lineCountAt(maxWidth)
  return searchNarrowestWidth((w) => lineCountAt(w) <= target, maxWidth, opts.minWidth ?? 1) ?? Math.ceil(maxWidth)
}

export type LineProbe = { lineCount: number; lastLineWidth: number }

/** text-wrap: pretty (orphan avoidance) — narrowest width keeping the line count AND a last line
 *  at least `minLastLineRatio` of the line width (default 0.25), so no lonely runt word. Falls
 *  back to the balanced width if no candidate satisfies the orphan rule. */
export function prettyWidth(
  probeAt: (w: number) => LineProbe,
  maxWidth: number,
  opts: { minWidth?: number; minLastLineRatio?: number } = {},
): number {
  const ratio = opts.minLastLineRatio ?? 0.25
  const target = probeAt(maxWidth).lineCount
  const accept = (w: number) => {
    const p = probeAt(w)
    if (p.lineCount > target) return false
    if (p.lineCount <= 1) return true
    return p.lastLineWidth >= ratio * w
  }
  const found = searchNarrowestWidth(accept, maxWidth, opts.minWidth ?? 1)
  if (found != null) return found
  // No width avoids the orphan without adding a line — keep the balanced result.
  return balanceWidth((w) => probeAt(w).lineCount, maxWidth, { minWidth: opts.minWidth })
}
