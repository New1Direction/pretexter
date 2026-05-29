import { test, expect, describe } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lint, type PitfallMeta } from './lint.ts'

const here = dirname(fileURLToPath(import.meta.url))
const pitfalls = JSON.parse(
  readFileSync(join(here, '../../knowledge/pitfalls.json'), 'utf8'),
) as PitfallMeta[]

const run = (code: string) => lint(code, pitfalls)
const ids = (code: string) => new Set(run(code).map((f) => f.id))

// A fixture deliberately seeded with multiple real pretext footguns.
const PLANTED = `
import { prepare, layout, walkLineRanges, materializeLineRange } from '@chenglou/pretext'

function setup(text) {
  // rerun prepare() on every resize + system-ui font + lineHeight handed to prepare()
  window.addEventListener('resize', () => {
    const prepared = prepare(text, '16px system-ui', { lineHeight: 24 })
    const { height } = layout(prepared, window.innerWidth, 1.5, { letterSpacing: 2 })
    return height
  })

  // a fast prepare() handle fed to a segments-only API, and materialize inside a probe walk
  const fast = prepare(text, '16px Inter')
  walkLineRanges(fast, 320, (line) => {
    const l = materializeLineRange(fast, line)
    return l
  })
}
`

// A fixture that uses pretext entirely correctly.
const CLEAN = `
import { useMemo } from 'react'
import { prepare, layout, prepareWithSegments, layoutWithLines } from '@chenglou/pretext'

const FONT = '16px Inter'
const LINE_HEIGHT = 24

export function useParagraphHeight(text, width) {
  const prepared = useMemo(() => prepare(text, FONT), [text])
  return useMemo(() => {
    const { height, lineCount } = layout(prepared, width, LINE_HEIGHT)
    return Math.max(1, lineCount) * LINE_HEIGHT
  }, [prepared, width])
}

export function drawLines(ctx, text, maxWidth) {
  const prepared = prepareWithSegments(text, FONT)
  const { lines } = layoutWithLines(prepared, maxWidth, LINE_HEIGHT)
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i].text, 0, i * LINE_HEIGHT)
}
`

describe('pretext lint', () => {
  test('flags the seeded footguns in the planted fixture', () => {
    const got = ids(PLANTED)
    for (const expected of [
      'rerun-prepare-on-resize',
      'system-ui-unsafe',
      'prepare-does-horizontal-only',
      'letterspacing-not-synced',
      'prepare-vs-preparewithsegments-misuse',
      'materialize-in-hot-loop',
    ]) {
      expect(got).toContain(expected)
    }
  })

  test('every finding carries enriched metadata from pitfalls.json', () => {
    for (const f of run(PLANTED)) {
      expect(f.title.length).toBeGreaterThan(0)
      expect(f.fix.length).toBeGreaterThan(0)
      expect(f.line).toBeGreaterThan(0)
      expect(['error', 'warning', 'info']).toContain(f.severity)
    }
  })

  test('system-ui inside a prepare() argument is an error', () => {
    const f = run(PLANTED).find((x) => x.id === 'system-ui-unsafe')
    expect(f?.severity).toBe('error')
  })

  test('detects rerun-prepare across ResizeObserver / useEffect / RAF / arrow handlers', () => {
    const ro = `import { prepare } from '@chenglou/pretext'
      const obs = new ResizeObserver(() => { const p = prepare(t, '16px Inter') })`
    expect(ids(ro)).toContain('rerun-prepare-on-resize')

    const effect = `import { prepare } from '@chenglou/pretext'
      useEffect(() => { const p = prepare(t, '16px Inter') }, [containerWidth])`
    expect(ids(effect)).toContain('rerun-prepare-on-resize')

    const raf = `import { prepare } from '@chenglou/pretext'
      requestAnimationFrame(() => { const p = prepare(t, '16px Inter') })`
    expect(ids(raf)).toContain('rerun-prepare-on-resize')

    const arrow = `import { prepare } from '@chenglou/pretext'
      const onResize = () => { const p = prepare(t, '16px Inter') }`
    expect(ids(arrow)).toContain('rerun-prepare-on-resize')
  })

  test('stays silent on correct code', () => {
    expect(run(CLEAN)).toEqual([])
  })

  test('does not flag prepare() memoized only on [text] (correct re-prepare)', () => {
    const code = `
      import { prepare } from '@chenglou/pretext'
      const p = useMemo(() => prepare(text, '16px Inter'), [text, font])
    `
    expect(run(code)).toEqual([])
  })
})
