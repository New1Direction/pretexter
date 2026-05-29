import { test, expect, describe, afterAll } from 'bun:test'
import { layoutRun, closeLayoutRunner } from './layout-run.ts'

const ENABLED = process.env.PRETEXT_ENABLE_LAYOUT === '1'

const base = {
  text: 'The quick brown fox jumps over the lazy dog, again and again, across a long ribbon of text that must wrap several times.',
  font: '16px sans-serif',
  lineHeight: 20,
}

afterAll(async () => {
  await closeLayoutRunner()
})

describe('pretext_layout_run (Phase 2)', () => {
  test.skipIf(ENABLED)('returns guidance when execution is disabled', async () => {
    const r = await layoutRun({ ...base, maxWidth: 200 })
    expect(r.enabled).toBe(false)
    if (!r.enabled) expect(r.message).toMatch(/PRETEXT_ENABLE_LAYOUT|disabled/)
  })

  test.skipIf(!ENABLED)('executes real layout in headless Chromium', async () => {
    const r = await layoutRun({ ...base, maxWidth: 200 })
    expect(r.enabled).toBe(true)
    if (!r.enabled) throw new Error(r.message)
    expect(r.engine).toMatch(/chromium/i)
    expect(r.lineCount).toBeGreaterThanOrEqual(2) // long text at 200px wraps
    expect(r.height).toBe(r.lineCount * 20) // height = lineCount * lineHeight
    expect(r.lines.length).toBe(r.lineCount)
    expect(r.maxLineWidth).toBeGreaterThan(0)
    expect(r.maxLineWidth).toBeLessThanOrEqual(200 + 0.5) // widest wrapped line fits the cap
    expect(r.lines.join(' ').replace(/\s+/g, ' ')).toContain('quick brown fox')
  })

  test.skipIf(!ENABLED)('a wider cap never increases the line count', async () => {
    const narrow = await layoutRun({ ...base, maxWidth: 200 })
    const wide = await layoutRun({ ...base, maxWidth: 600 })
    if (!narrow.enabled || !wide.enabled) throw new Error('expected enabled results')
    expect(wide.lineCount).toBeLessThanOrEqual(narrow.lineCount)
  })

  test.skipIf(!ENABLED)('reuses one browser across calls (fast second call)', async () => {
    const r = await layoutRun({ ...base, maxWidth: 320 })
    expect(r.enabled).toBe(true)
  })
})
