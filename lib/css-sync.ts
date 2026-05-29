/**
 * cssSync — derive exact pretext inputs from a CSS computed style, so the font / line-height /
 * letter-spacing you measure with can never desync from what the browser paints. This is the
 * single highest-leverage fix for the font-not-synced / lineheight-not-synced footguns: read the
 * element's RESOLVED style (used values) and hand pretext the same numbers CSS will use.
 *
 * `fontFromStyle` is PURE (takes a CSSStyleDeclaration-shaped object) so it is fully testable;
 * `fontFromElement` is the thin browser wrapper over getComputedStyle.
 */

export type ComputedFontish = {
  fontStyle?: string
  fontWeight?: string
  fontSize: string // resolved, e.g. '16px'
  fontFamily: string
  lineHeight?: string // 'normal' or e.g. '24px'
  letterSpacing?: string // 'normal' or e.g. '0.4px'
  whiteSpace?: string
  wordBreak?: string
}

export type PretextInputs = {
  /** Canvas font shorthand for prepare(), e.g. '500 17px Inter'. */
  font: string
  /** Resolved line-height in px for layout(). */
  lineHeight: number
  /** Options for prepare(): only set when they differ from defaults. */
  options: { whiteSpace?: 'normal' | 'pre-wrap'; wordBreak?: 'normal' | 'keep-all'; letterSpacing?: number }
  /** Non-fatal accuracy warnings (system-ui, unresolved line-height, unsupported CSS surface). */
  warnings: string[]
}

const SYSTEM_FONT = /\b(system-ui|-apple-system|BlinkMacSystemFont|ui-(sans-serif|serif|monospace|rounded))\b/i

export function fontFromStyle(cs: ComputedFontish, opts: { normalLineHeightFactor?: number } = {}): PretextInputs {
  const warnings: string[] = []
  const sizePx = parseFloat(cs.fontSize) || 16

  const style = /italic|oblique/i.test(cs.fontStyle ?? '') ? 'italic ' : ''
  const wRaw = (cs.fontWeight ?? '').trim()
  const weight = wRaw && wRaw !== '400' && wRaw !== 'normal' ? `${wRaw} ` : ''
  const family = (cs.fontFamily ?? 'sans-serif').trim()
  if (SYSTEM_FONT.test(family)) {
    warnings.push('font-family resolves to a system font (e.g. system-ui), which is unsafe for measurement on macOS — substitute the concrete resolved family name before measuring (pitfall system-ui-unsafe).')
  }
  const font = `${style}${weight}${cs.fontSize} ${family}`.replace(/\s+/g, ' ').trim()

  // line-height
  let lineHeight: number
  const lhRaw = (cs.lineHeight ?? '').trim()
  if (lhRaw && /px$/.test(lhRaw)) {
    lineHeight = parseFloat(lhRaw)
  } else if (lhRaw && /^\d*\.?\d+$/.test(lhRaw)) {
    lineHeight = parseFloat(lhRaw) * sizePx // unitless multiplier
  } else {
    const factor = opts.normalLineHeightFactor ?? 1.2
    lineHeight = sizePx * factor
    warnings.push(`line-height resolved to '${lhRaw || 'normal'}' (no px) — using ${factor} × font-size = ${lineHeight}px. Pin a numeric/px line-height in CSS, or pass the measured value, for exact results (pitfall lineheight-not-synced).`)
  }

  const options: PretextInputs['options'] = {}
  const ls = parseFloat(cs.letterSpacing ?? '')
  if (!Number.isNaN(ls) && ls !== 0) options.letterSpacing = ls

  const ws = (cs.whiteSpace ?? 'normal').trim()
  if (ws === 'pre-wrap') options.whiteSpace = 'pre-wrap'
  else if (ws && ws !== 'normal') warnings.push(`white-space: ${ws} is outside pretext's modeled surface (normal | pre-wrap) — fall back to DOM measurement for this element.`)

  const wb = (cs.wordBreak ?? 'normal').trim()
  if (wb === 'keep-all') options.wordBreak = 'keep-all'
  else if (wb && wb !== 'normal') warnings.push(`word-break: ${wb} is outside pretext's modeled surface (normal | keep-all) — results may drift.`)

  return { font, lineHeight, options, warnings }
}

/** Browser: derive pretext inputs straight from a live element's computed style. */
export function fontFromElement(el: Element, opts?: { normalLineHeightFactor?: number }): PretextInputs {
  const cs = (globalThis as unknown as { getComputedStyle: (e: Element) => ComputedFontish }).getComputedStyle(el)
  return fontFromStyle(cs, opts)
}
