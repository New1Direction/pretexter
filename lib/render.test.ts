import { test, expect, describe } from 'bun:test'
import { runsToSVG, parseFont } from './render.ts'
import { placeRuns } from './place-runs.ts'

describe('parseFont', () => {
  test('splits a canvas font shorthand', () => {
    expect(parseFont('500 17px Inter')).toEqual({ weight: '500', style: 'normal', size: '17px', family: 'Inter' })
    expect(parseFont('italic 700 24px "Helvetica Neue"')).toEqual({ weight: '700', style: 'italic', size: '24px', family: '"Helvetica Neue"' })
    expect(parseFont('16px Georgia, serif')).toEqual({ weight: 'normal', style: 'normal', size: '16px', family: 'Georgia, serif' })
  })
})

describe('runsToSVG', () => {
  const layout = placeRuns(
    [
      { text: 'a & b', width: 80 },
      { text: 'hi', width: 20 },
    ],
    { width: 200, lineHeight: 20, ascent: 16, align: { h: 'center' } },
  )
  const svg = runsToSVG(layout, { font: '16px Inter', fill: '#111' })

  test('one tspan per run, with viewBox and font attributes', () => {
    expect((svg.match(/<tspan /g) || []).length).toBe(2)
    expect(svg).toContain('viewBox="0 0 80.00 40.00"')
    expect(svg).toContain('font-family="Inter"')
    expect(svg).toContain('font-size="16px"')
    expect(svg).toContain('fill="#111"')
  })

  test('escapes XML special characters in text', () => {
    expect(svg).toContain('a &amp; b')
    expect(svg).not.toContain('a & b')
  })

  test('baseline-correct y and centered x', () => {
    // line 0 centered: x=(200-80)/2=60 ; y = 0 + ascent 16
    expect(svg).toContain('x="60.00" y="16.00"')
    // line 1 centered: x=(200-20)/2=90 ; y = 20 + 16 = 36
    expect(svg).toContain('x="90.00" y="36.00"')
  })

  test('vertical writing-mode sets the attribute', () => {
    const v = runsToSVG(placeRuns([{ text: 'x', width: 30 }], { width: 100, lineHeight: 20, writingMode: 'vertical-rl' }), { font: '16px Inter' })
    expect(v).toContain('writing-mode="vertical-rl"')
  })
})
