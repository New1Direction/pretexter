/**
 * font-fallback — compute @font-face metric-override CSS so a LOCAL fallback font occupies the
 * same box as a web font, eliminating the layout shift (CLS) when the web font swaps in.
 *
 * Pure formula (verified against Chrome's font-fallbacks article). Measuring the inputs
 * (ascent/descent/lineGap/unitsPerEm + an average advance) is the browser/HarfBuzz half — done by
 * the pretext_font_fallback MCP tool, which feeds the numbers here.
 *
 * size-adjust      = avgAdvance(web) / avgAdvance(fallback)        (both at the same probe size)
 * ascent-override  = web.ascent  / (web.unitsPerEm * size-adjust)  (as %)
 * descent-override = web.descent / (web.unitsPerEm * size-adjust)  (as %)
 * line-gap-override= web.lineGap / (web.unitsPerEm * size-adjust)  (as %)
 */

export type FontMetrics = {
  ascent: number // font units (or px); same unit basis as unitsPerEm
  descent: number // positive magnitude
  lineGap?: number
  unitsPerEm: number
  /** average advance width over a representative string, at a common probe size (px). */
  avgAdvance: number
}

export type FontOverrides = {
  sizeAdjust: number // percent, e.g. 107.4
  ascentOverride: number // percent
  descentOverride: number // percent
  lineGapOverride: number // percent
  css: string
}

const pct = (n: number) => Math.round(n * 1000) / 10 // 1 decimal place, as a percentage number

export function computeFontOverrides(
  web: FontMetrics,
  fallback: FontMetrics,
  o: { family: string; fallbackFamily: string; localName: string },
): FontOverrides {
  const sizeAdjustRatio = web.avgAdvance / fallback.avgAdvance
  const upm = web.unitsPerEm
  const ascent = (web.ascent / (upm * sizeAdjustRatio)) * 100
  const descent = (Math.abs(web.descent) / (upm * sizeAdjustRatio)) * 100
  const lineGap = ((web.lineGap ?? 0) / (upm * sizeAdjustRatio)) * 100
  const sizeAdjust = sizeAdjustRatio * 100

  const css =
    `@font-face {\n` +
    `  font-family: '${o.fallbackFamily}';\n` +
    `  src: local('${o.localName}');\n` +
    `  size-adjust: ${pct(sizeAdjust / 100)}%;\n` +
    `  ascent-override: ${pct(ascent / 100)}%;\n` +
    `  descent-override: ${pct(descent / 100)}%;\n` +
    `  line-gap-override: ${pct(lineGap / 100)}%;\n` +
    `}\n` +
    `/* then: font-family: '${o.family}', '${o.fallbackFamily}', sans-serif; */`

  return {
    sizeAdjust: pct(sizeAdjustRatio),
    ascentOverride: pct(ascent / 100),
    descentOverride: pct(descent / 100),
    lineGapOverride: pct(lineGap / 100),
    css,
  }
}
