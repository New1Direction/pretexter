import { test, expect, describe } from 'bun:test'
import { fontFromStyle } from './css-sync.ts'
import { computeFontOverrides } from './font-fallback.ts'
import { searchNarrowestWidth, balanceWidth, prettyWidth } from './balance.ts'
import { fitFontSize, toClamp, intrinsicSizes, lineClampInfo, cssVars } from './css-bridge.ts'

describe('fontFromStyle (cssSync)', () => {
  test('assembles a canvas font shorthand from resolved style', () => {
    const r = fontFromStyle({ fontStyle: 'normal', fontWeight: '500', fontSize: '17px', fontFamily: 'Inter', lineHeight: '24px', letterSpacing: 'normal', whiteSpace: 'normal', wordBreak: 'normal' })
    expect(r.font).toBe('500 17px Inter')
    expect(r.lineHeight).toBe(24)
    expect(r.options).toEqual({})
    expect(r.warnings).toEqual([])
  })

  test('italic + drops weight 400 + resolves unitless line-height', () => {
    expect(fontFromStyle({ fontStyle: 'italic', fontWeight: '700', fontSize: '24px', fontFamily: '"Helvetica Neue"', lineHeight: 'normal' }).font).toBe('italic 700 24px "Helvetica Neue"')
    const g = fontFromStyle({ fontWeight: '400', fontSize: '16px', fontFamily: 'Georgia', lineHeight: '1.5' })
    expect(g.font).toBe('16px Georgia')
    expect(g.lineHeight).toBe(24) // 1.5 * 16
  })

  test('line-height: normal warns and falls back to factor × size', () => {
    const r = fontFromStyle({ fontSize: '20px', fontFamily: 'Inter', lineHeight: 'normal' })
    expect(r.lineHeight).toBeCloseTo(24) // 1.2 * 20
    expect(r.warnings.some((w) => /line-height/.test(w))).toBe(true)
  })

  test('maps letterSpacing / pre-wrap / keep-all into options', () => {
    const r = fontFromStyle({ fontSize: '14px', fontFamily: 'Inter', lineHeight: '20px', letterSpacing: '0.5px', whiteSpace: 'pre-wrap', wordBreak: 'keep-all' })
    expect(r.options).toEqual({ letterSpacing: 0.5, whiteSpace: 'pre-wrap', wordBreak: 'keep-all' })
  })

  test('warns on a system-ui family', () => {
    expect(fontFromStyle({ fontSize: '16px', fontFamily: 'system-ui', lineHeight: '20px' }).warnings.some((w) => /system/i.test(w))).toBe(true)
  })
})

describe('computeFontOverrides (zero-CLS)', () => {
  test('Chrome reference example (size-adjust 100%)', () => {
    const m = { ascent: 1050, descent: 350, lineGap: 100, unitsPerEm: 1000, avgAdvance: 10 }
    const r = computeFontOverrides(m, { ...m, avgAdvance: 10 }, { family: 'Web', fallbackFamily: 'Web Fallback', localName: 'Arial' })
    expect(r.sizeAdjust).toBe(100)
    expect(r.ascentOverride).toBe(105)
    expect(r.descentOverride).toBe(35)
    expect(r.lineGapOverride).toBe(10)
    expect(r.css).toContain('size-adjust: 100%')
    expect(r.css).toContain('ascent-override: 105%')
    expect(r.css).toContain("local('Arial')")
  })

  test('size-adjust scales the overrides', () => {
    const web = { ascent: 1050, descent: 350, lineGap: 0, unitsPerEm: 1000, avgAdvance: 10 }
    const fb = { ascent: 800, descent: 200, lineGap: 0, unitsPerEm: 1000, avgAdvance: 8 }
    const r = computeFontOverrides(web, fb, { family: 'W', fallbackFamily: 'W Fallback', localName: 'Arial' })
    expect(r.sizeAdjust).toBe(125) // 10/8
    expect(r.ascentOverride).toBe(84) // 1050/(1000*1.25)
  })
})

describe('balance / pretty', () => {
  test('searchNarrowestWidth finds the boundary', () => {
    expect(searchNarrowestWidth((w) => w >= 150, 320)).toBe(150)
    expect(searchNarrowestWidth((w) => w >= 500, 320)).toBeNull()
  })

  test('balanceWidth = narrowest width keeping the line count', () => {
    const lc = (w: number) => Math.max(1, Math.ceil(300 / w))
    expect(balanceWidth(lc, 320)).toBe(300) // 1 line → hug to 300
    expect(balanceWidth(lc, 160)).toBe(150) // 2 lines → narrowest still-2
  })

  test('prettyWidth widens to avoid an orphaned last line', () => {
    const probe = (w: number) => ({ lineCount: w >= 150 ? 2 : 3, lastLineWidth: w - 140 })
    // balance keeps 2 lines from 150; pretty also needs lastLine ≥ 25% of width → w ≥ 187
    expect(balanceWidth((w) => probe(w).lineCount, 200)).toBe(150)
    expect(prettyWidth(probe, 200)).toBe(187)
  })
})

describe('css-bridge', () => {
  test('fitFontSize = largest size that fits', () => {
    expect(fitFontSize((s) => s <= 18, { max: 40 })).toBe(18)
    expect(fitFontSize(() => true, { max: 32 })).toBe(32)
  })
  test('toClamp assembles fluid type', () => {
    expect(toClamp(16, 4, 28)).toBe('clamp(16px, 4vw, 28px)')
  })
  test('intrinsicSizes maps to CSS keywords', () => {
    expect(intrinsicSizes({ naturalWidth: 300, widestWord: 80, wrappedMax: 220 })).toEqual({ minContent: 80, maxContent: 300, fitContent: 220 })
  })
  test('lineClampInfo predicts the cut', () => {
    expect(lineClampInfo(5, 3)).toEqual({ clamped: true, visibleLines: 3, hiddenLines: 2 })
    expect(lineClampInfo(2, 3)).toEqual({ clamped: false, visibleLines: 2, hiddenLines: 0 })
  })
  test('cssVars publishes layout as custom properties', () => {
    expect(cssVars({ lineCount: 3, blockHeight: 72, blockWidth: 220.5 })).toEqual({ '--lines': '3', '--block-h': '72px', '--fit-size': '220.5px' })
  })
})
