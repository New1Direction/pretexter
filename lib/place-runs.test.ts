import { test, expect, describe } from 'bun:test'
import { placeRuns, type Line } from './place-runs.ts'

const lines: Line[] = [
  { text: 'hello world', width: 100 },
  { text: 'hi', width: 20 },
]

describe('placeRuns — horizontal', () => {
  test('left align: x=0, lines stack by lineHeight, baseline from ascent', () => {
    const { runs, blockWidth, blockHeight, lineCount } = placeRuns(lines, { width: 200, lineHeight: 20, ascent: 16 })
    expect(lineCount).toBe(2)
    expect(blockWidth).toBe(100)
    expect(blockHeight).toBe(40)
    expect(runs[0]).toMatchObject({ x: 0, y: 0, baseline: 16, lineIndex: 0, isLastLine: false })
    expect(runs[1]).toMatchObject({ x: 0, y: 20, lineIndex: 1, isLastLine: true })
  })

  test('center align centers each line within the box width', () => {
    const { runs } = placeRuns(lines, { width: 200, lineHeight: 20, align: { h: 'center' } })
    expect(runs[0].x).toBe(50) // (200-100)/2
    expect(runs[1].x).toBe(90) // (200-20)/2
  })

  test('right align pushes each line to the right edge', () => {
    const { runs } = placeRuns(lines, { width: 200, lineHeight: 20, align: { h: 'right' } })
    expect(runs[0].x).toBe(100)
    expect(runs[1].x).toBe(180)
  })

  test('vertical align middle/bottom offsets the whole block', () => {
    const mid = placeRuns(lines, { width: 200, height: 100, lineHeight: 20, align: { v: 'middle' } })
    expect(mid.runs[0].y).toBe(30) // (100-40)/2
    expect(mid.runs[1].y).toBe(50)
    const bot = placeRuns(lines, { width: 200, height: 100, lineHeight: 20, align: { v: 'bottom' } })
    expect(bot.runs[0].y).toBe(60) // 100-40
  })

  test('justify distributes slack across gaps, never on the last line', () => {
    const j: Line[] = [
      { text: 'a b c', width: 150 },
      { text: 'end', width: 30 },
    ]
    const { runs } = placeRuns(j, { width: 200, lineHeight: 20, align: { h: 'justify' } })
    expect(runs[0]).toMatchObject({ gaps: 2, slackPerGap: 25 }) // slack 50 over 2 gaps
    expect(runs[1].slackPerGap).toBe(0) // last line stays ragged
  })
})

describe('placeRuns — vertical writing mode', () => {
  test('vertical-rl places the first line as the rightmost column', () => {
    const cols: Line[] = [
      { text: 'col0', width: 40 },
      { text: 'col1', width: 30 },
    ]
    const { runs, blockWidth, blockHeight, writingMode } = placeRuns(cols, { width: 200, lineHeight: 20, writingMode: 'vertical-rl' })
    expect(writingMode).toBe('vertical-rl')
    expect(blockWidth).toBe(40) // 2 columns * 20
    expect(blockHeight).toBe(40) // widest column length
    expect(runs[0]).toMatchObject({ x: 20, vertical: true }) // first line on the right
    expect(runs[1].x).toBe(0) // second line to its left
  })

  test('vertical-lr places the first line as the leftmost column', () => {
    const cols: Line[] = [
      { text: 'col0', width: 40 },
      { text: 'col1', width: 30 },
    ]
    const { runs } = placeRuns(cols, { width: 200, lineHeight: 20, writingMode: 'vertical-lr' })
    expect(runs[0].x).toBe(0)
    expect(runs[1].x).toBe(20)
  })
})
