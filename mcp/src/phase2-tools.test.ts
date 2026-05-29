import { test, expect, describe, afterAll } from 'bun:test'
import { glyphMetrics } from './glyph-metrics.ts'
import { renderPreview } from './render-preview.ts'
import { fontFallback } from './font-fallback-tool.ts'
import { closeBrowser } from './browser.ts'

const ENABLED = process.env.PRETEXT_ENABLE_LAYOUT === '1'

afterAll(async () => {
  await closeBrowser()
})

describe('pretext_glyph_metrics', () => {
  test.skipIf(ENABLED)('disabled returns guidance', async () => {
    const r = await glyphMetrics({ text: 'fi', font: '16px sans-serif' })
    expect(r.enabled).toBe(false)
  })

  test.skipIf(!ENABLED)('Tier 1 + Tier 2 metrics from real Chromium', async () => {
    const r = await glyphMetrics({ text: 'fi a', font: '16px sans-serif' })
    expect(r.enabled).toBe(true)
    if (!r.enabled) throw new Error(r.message)
    expect(r.engine).toMatch(/chromium/i)
    expect(r.textMetrics.width).toBeGreaterThan(0)
    // 'fi a' = f, i, space, a => 4 graphemes
    expect(r.perGrapheme.length).toBe(4)
    expect(r.perGrapheme[0]!.grapheme).toBe('f')
    expect(r.perGrapheme[0]!.advance).toBeGreaterThan(0)
    // cumulative advances are non-decreasing
    for (let i = 1; i < r.perGrapheme.length; i++) {
      expect(r.perGrapheme[i]!.cumulative).toBeGreaterThanOrEqual(r.perGrapheme[i - 1]!.cumulative)
    }
    // DOM Range boxes present
    expect(r.perGrapheme[0]!.box).not.toBeNull()
    expect(r.perGrapheme[0]!.box!.height).toBeGreaterThan(0)
    // Tier 3 not requested
    expect(r.shaping.available).toBe(false)
  })
})

describe('pretext_render_preview', () => {
  test.skipIf(!ENABLED)('font_fallback emits metric-override CSS', async () => {
    const r = await fontFallback({ webFamily: 'Georgia', fallbackFamily: 'Arial' })
    expect(r.enabled).toBe(true)
    if (!r.enabled) throw new Error(r.message)
    expect(r.overrides.css).toContain('ascent-override')
    expect(r.overrides.css).toContain('size-adjust')
    expect(r.overrides.ascentOverride).toBeGreaterThan(0)
    expect(r.overrides.sizeAdjust).toBeGreaterThan(0)
    expect(r.metrics.web.ascent).toBeGreaterThan(0)
  })

  test.skipIf(!ENABLED)('renders laid-out text to a PNG', async () => {
    const r = await renderPreview({
      text: 'The quick brown fox jumps over the lazy dog repeatedly across a wide ribbon.',
      font: '16px sans-serif',
      width: 200,
      lineHeight: 20,
      align: { h: 'center' },
      background: '#ffffff',
      fill: '#111111',
    })
    expect(r.enabled).toBe(true)
    if (!r.enabled) throw new Error(r.message)
    expect(r.pngBase64.startsWith('iVBOR')).toBe(true) // PNG magic, base64
    expect(r.pngBase64.length).toBeGreaterThan(200)
    expect(r.lineCount).toBeGreaterThanOrEqual(2)
    expect(r.blockWidth).toBeGreaterThan(0)
  })
})
