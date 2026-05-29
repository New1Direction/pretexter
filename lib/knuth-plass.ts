/**
 * knuth-plass — optimal line breaking by minimum raggedness (a focused Knuth–Plass).
 *
 * Greedy wrapping (what pretext / CSS white-space:normal do) fills each line as far as it can;
 * that can leave a ragged tail. This computes the break set that minimizes total badness
 * (sum of squared leftover slack per line) via dynamic programming — the optimal "balance".
 *
 * Pure: feed it per-word advance widths (measure them with pretext's measureNaturalWidth per word,
 * or a shaper) and a target width; get back the lines as arrays of word indices.
 */

export type KPOptions = {
  maxWidth: number
  spaceWidth: number
  /** Don't penalize the last line's slack (the usual choice — last lines are meant to be short). */
  lastLineFree?: boolean
}

/** Returns the optimal grouping of word indices into lines. */
export function optimalBreaks(wordWidths: number[], opts: KPOptions): number[][] {
  const n = wordWidths.length
  if (n === 0) return []
  const { maxWidth, spaceWidth } = opts
  const lastLineFree = opts.lastLineFree ?? true

  // prefix[i] = sum of widths of words [0, i)
  const prefix: number[] = [0]
  for (let k = 0; k < n; k++) prefix.push(prefix[k]! + wordWidths[k]!)

  // natural width of a line containing words [i, j)
  const lineWidth = (i: number, j: number) => prefix[j]! - prefix[i]! + (j - i - 1) * spaceWidth

  const lineCost = (i: number, j: number): number => {
    const w = lineWidth(i, j)
    if (w > maxWidth) {
      // A single word wider than the line still has to be placed (it will overflow / break inside).
      if (j === i + 1) return (w - maxWidth) * (w - maxWidth) * 1000 + 1e6
      return Infinity
    }
    if (lastLineFree && j === n) return 0
    const slack = maxWidth - w
    return slack * slack
  }

  // dp[i] = min total cost to lay out words [i, n); next[i] = chosen end of the first line.
  const dp = new Array<number>(n + 1).fill(Infinity)
  const next = new Array<number>(n + 1).fill(-1)
  dp[n] = 0
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j <= n; j++) {
      const c = lineCost(i, j)
      if (c === Infinity) {
        if (j > i + 1) break // wider j only overflows more
        else continue
      }
      const total = c + dp[j]!
      if (total < dp[i]!) {
        dp[i] = total
        next[i] = j
      }
    }
  }

  const lines: number[][] = []
  let i = 0
  while (i < n && next[i]! !== -1) {
    const j = next[i]!
    const line: number[] = []
    for (let k = i; k < j; k++) line.push(k)
    lines.push(line)
    i = j
  }
  return lines
}

/** Total badness of a break set (sum of squared slack), for comparing strategies. */
export function badness(lines: number[][], wordWidths: number[], opts: KPOptions): number {
  const { maxWidth, spaceWidth } = opts
  const lastLineFree = opts.lastLineFree ?? true
  let total = 0
  lines.forEach((line, idx) => {
    const w = line.reduce((s, k) => s + wordWidths[k]!, 0) + (line.length - 1) * spaceWidth
    if (lastLineFree && idx === lines.length - 1) return
    const slack = maxWidth - w
    total += slack > 0 ? slack * slack : 0
  })
  return total
}
