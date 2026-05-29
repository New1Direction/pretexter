import { test, expect, describe } from 'bun:test'
import { optimalBreaks, badness } from './knuth-plass.ts'

describe('optimalBreaks (minimum raggedness)', () => {
  test('packs two words then one, beating three single lines', () => {
    // widths 50/50/50, line 120, space 10: [50,50]=110 (slack 10) then [50] last (free)
    const lines = optimalBreaks([50, 50, 50], { maxWidth: 120, spaceWidth: 10 })
    expect(lines).toEqual([[0, 1], [2]])
  })

  test('places an over-wide single word on its own line', () => {
    expect(optimalBreaks([100], { maxWidth: 80, spaceWidth: 4 })).toEqual([[0]])
    expect(optimalBreaks([30, 200, 30], { maxWidth: 80, spaceWidth: 4 })).toEqual([[0], [1], [2]])
  })

  test('even two-and-two beats three-and-one for four equal words', () => {
    // 30/30/30/30, line 70, space 5: [30,30]=65 fits; two lines of two.
    const lines = optimalBreaks([30, 30, 30, 30], { maxWidth: 70, spaceWidth: 5 })
    expect(lines).toEqual([[0, 1], [2, 3]])
  })

  test('the optimal break set is no worse than greedy on badness', () => {
    const widths = [40, 35, 45, 30, 50, 25, 38]
    const opts = { maxWidth: 110, spaceWidth: 6 }
    // greedy fill
    const greedy: number[][] = []
    let cur: number[] = []
    let w = 0
    widths.forEach((ww, k) => {
      const add = (cur.length ? 6 : 0) + ww
      if (w + add > opts.maxWidth && cur.length) {
        greedy.push(cur)
        cur = [k]
        w = ww
      } else {
        cur.push(k)
        w += add
      }
    })
    if (cur.length) greedy.push(cur)
    const optimal = optimalBreaks(widths, opts)
    expect(badness(optimal, widths, opts)).toBeLessThanOrEqual(badness(greedy, widths, opts))
  })

  test('empty input', () => {
    expect(optimalBreaks([], { maxWidth: 100, spaceWidth: 4 })).toEqual([])
  })
})
