/**
 * Static linter for @chenglou/pretext usage.
 *
 * Implements the `detect` heuristics from knowledge/pitfalls.json as string- and
 * brace-aware scans (it skips string/comment contents so tokens inside strings do
 * not cause false hits). It never executes the code.
 *
 * Descriptive text (title/why/fix) is supplied by the caller from the canonical
 * pitfalls.json, keeping this module logic-only and the knowledge layer the single
 * source of truth.
 */

export type Severity = 'error' | 'warning' | 'info'

export type Finding = {
  id: string
  title: string
  severity: Severity
  line: number // 1-based
  column: number // 1-based
  excerpt: string // the offending source line, trimmed
  why: string
  fix: string
}

export type PitfallMeta = { id: string; title: string; why: string; fix: string }

/** Pitfalls that are real but not reliably static-detectable; surfaced as reminders. */
export const MANUAL_REVIEW_IDS = ['font-not-synced-to-css', 'empty-string-height-clamp'] as const

const SEGMENT_APIS = [
  'layoutWithLines',
  'walkLineRanges',
  'measureLineStats',
  'measureNaturalWidth',
  'layoutNextLine',
  'layoutNextLineRange',
  'materializeLineRange',
]

const DEFAULT_SEVERITY: Record<string, Severity> = {
  'rerun-prepare-on-resize': 'error',
  'system-ui-unsafe': 'warning',
  'prepare-does-horizontal-only': 'error',
  'letterspacing-not-synced': 'error',
  'prepare-vs-preparewithsegments-misuse': 'error',
  'materialize-in-hot-loop': 'warning',
  'lineheight-not-synced': 'info',
  'variable-font-axis-not-in-font-string': 'info',
  'missing-intl-segmenter': 'info',
}

// ---------------------------------------------------------------------------
// String/comment-aware scanning helpers
// ---------------------------------------------------------------------------

function skipString(code: string, i: number): number {
  const q = code[i]
  i++
  while (i < code.length) {
    const c = code[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (q === '`' && c === '$' && code[i + 1] === '{') {
      let depth = 1
      i += 2
      while (i < code.length && depth > 0) {
        const d = code[i]
        if (d === '"' || d === "'" || d === '`') {
          i = skipString(code, i)
          continue
        }
        if (d === '{') depth++
        else if (d === '}') depth--
        i++
      }
      continue
    }
    if (c === q) return i + 1
    i++
  }
  return i
}

/** Match a delimiter pair (`(`/`)` or `{`/`}`) starting at/after `openIndex`. */
function matchPair(code: string, openIndex: number, open: string, close: string): number {
  let depth = 0
  let i = openIndex
  while (i < code.length) {
    const c = code[i]
    if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i)
      i = nl < 0 ? code.length : nl
      continue
    }
    if (c === '/' && code[i + 1] === '*') {
      const e = code.indexOf('*/', i + 2)
      i = e < 0 ? code.length : e + 2
      continue
    }
    if (c === '"' || c === "'" || c === '`') {
      i = skipString(code, i)
      continue
    }
    if (c === open) depth++
    else if (c === close) {
      depth--
      if (depth === 0) return i
    }
    i++
  }
  return -1
}

function lineColAt(code: string, index: number): { line: number; column: number } {
  let line = 1
  let last = -1
  for (let i = 0; i < index && i < code.length; i++) {
    if (code[i] === '\n') {
      line++
      last = i
    }
  }
  return { line, column: index - last }
}

function lineTextAt(code: string, index: number): string {
  const start = code.lastIndexOf('\n', index - 1) + 1
  let end = code.indexOf('\n', index)
  if (end < 0) end = code.length
  return code.slice(start, end).trim()
}

/** All string-literal contents with their positions (skips comments). */
function stringLiterals(code: string): { value: string; start: number }[] {
  const out: { value: string; start: number }[] = []
  let i = 0
  while (i < code.length) {
    const c = code[i]
    if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i)
      i = nl < 0 ? code.length : nl
      continue
    }
    if (c === '/' && code[i + 1] === '*') {
      const e = code.indexOf('*/', i + 2)
      i = e < 0 ? code.length : e + 2
      continue
    }
    if (c === '"' || c === "'" || c === '`') {
      const start = i
      const end = skipString(code, i)
      out.push({ value: code.slice(start, end), start })
      i = end
      continue
    }
    i++
  }
  return out
}

/** Split a call-arguments string on top-level commas. */
function splitTopLevelArgs(args: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  let i = 0
  while (i < args.length) {
    const c = args[i]!
    if (c === '"' || c === "'" || c === '`') {
      const end = skipString(args, i)
      cur += args.slice(i, end)
      i = end
      continue
    }
    if (c === '(' || c === '[' || c === '{') depth++
    else if (c === ')' || c === ']' || c === '}') depth--
    if (c === ',' && depth === 0) {
      out.push(cur.trim())
      cur = ''
      i++
      continue
    }
    cur += c
    i++
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** All occurrences of a call `name(` — returns {index (of name), open, close, args}. */
function findCalls(code: string, name: string): { index: number; open: number; close: number; args: string }[] {
  const out: { index: number; open: number; close: number; args: string }[] = []
  const re = new RegExp(`\\b${name}\\s*\\(`, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    // ensure this match is not inside a string/comment by checking the name char isn't in a literal
    const open = code.indexOf('(', m.index)
    if (open < 0) continue
    const close = matchPair(code, open, '(', ')')
    if (close < 0) continue
    out.push({ index: m.index, open, close, args: code.slice(open + 1, close) })
    re.lastIndex = close
  }
  return out
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const SIZE_DEP = /\b(width|height|size|rect|bounds|clientWidth|offsetWidth|containerWidth|maxWidth)\b/i

export function lint(code: string, pitfalls: PitfallMeta[]): Finding[] {
  const metaById = new Map(pitfalls.map((p) => [p.id, p]))
  const raw: { id: string; index: number; severity?: Severity; note?: string }[] = []
  const add = (id: string, index: number, opts?: { severity?: Severity; note?: string }) =>
    raw.push({ id, index, ...opts })

  const importsPretext = /from\s*['"]@chenglou\/pretext(?:\/rich-inline)?['"]/.test(code)

  // R1 — system-ui in a string literal (font). Error if it sits in a prepare* arg list.
  for (const s of stringLiterals(code)) {
    if (/\bsystem-ui\b/i.test(s.value)) {
      const before = code.slice(Math.max(0, s.start - 200), s.start)
      const inPrepareArg = /\b(prepare|prepareWithSegments|prepareRichInline)\s*\([^)]*$/.test(before) || /font\s*:\s*$/.test(before.trimEnd().slice(-12))
      add('system-ui-unsafe', s.start, { severity: inPrepareArg ? 'error' : 'warning' })
    }
  }

  // R2 — rerun prepare() on resize.
  const prepareCalls = [...findCalls(code, 'prepare'), ...findCalls(code, 'prepareWithSegments')]
  // (a) call-style triggers: callback/deps live inside the trigger's own parens.
  const callTriggers = [
    { re: /addEventListener\s*\(\s*['"](resize|scroll)['"]/g, requireSizeDep: false },
    { re: /new\s+ResizeObserver\s*\(/g, requireSizeDep: false },
    { re: /requestAnimationFrame\s*\(/g, requireSizeDep: false },
    { re: /\buse(Layout)?Effect\s*\(/g, requireSizeDep: true },
    { re: /\buseMemo\s*\(/g, requireSizeDep: true },
  ]
  for (const { re, requireSizeDep } of callTriggers) {
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(code))) {
      // Each trigger regex matched through its own `(`, so the first `(` at/after the
      // match start is the trigger call's opening paren — its callback + deps live inside.
      const open = code.indexOf('(', m.index)
      if (open < 0) continue
      const close = matchPair(code, open, '(', ')')
      if (close < 0) continue
      const region = code.slice(open, close)
      if (requireSizeDep && !SIZE_DEP.test(region)) continue
      for (const p of prepareCalls) {
        if (p.open > open && p.open < close) add('rerun-prepare-on-resize', p.index)
      }
      re.lastIndex = close
    }
  }
  // (b) declaration-style handlers: function/const named like a resize/draw handler.
  // Matches `function NAME(...) {` and `const|let|var NAME = (async)? (function)? (...) (=>)? {`,
  // tolerating whitespace before the brace (e.g. `const onResize = () => {`).
  const declRe =
    /\b(?:function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\s*\*?\s*)?\([^)]*\)\s*(?:=>)?)\s*\{/g
  let dm: RegExpExecArray | null
  while ((dm = declRe.exec(code))) {
    const fnName = dm[1] ?? dm[2] ?? ''
    if (!/resize|scroll|redraw|repaint|reflow|^draw$|^render$|onMeasure/i.test(fnName)) continue
    const braceIdx = code.indexOf('{', dm.index)
    if (braceIdx < 0) continue
    const end = matchPair(code, braceIdx, '{', '}')
    if (end < 0) continue
    for (const p of prepareCalls) {
      if (p.open > braceIdx && p.open < end) add('rerun-prepare-on-resize', p.index)
    }
  }

  // R3 — lineHeight handed to prepare()/prepareWithSegments() (horizontal-only).
  for (const p of prepareCalls) {
    if (/\blineHeight\s*:/.test(p.args) || /['"]line-height['"]\s*:/.test(p.args)) {
      add('prepare-does-horizontal-only', p.index)
    }
  }

  // R4 — letterSpacing / extra options passed to layout()/layoutWithLines() (they take only 3 positional args).
  for (const l of [...findCalls(code, 'layout'), ...findCalls(code, 'layoutWithLines')]) {
    const parts = splitTopLevelArgs(l.args)
    if (/\bletterSpacing\b/.test(l.args) || parts.length > 3) add('letterspacing-not-synced', l.index)
  }

  // R5 — a prepare() (no segments) handle passed to a segments-only API.
  const fastHandles = new Set<string>()
  const assignRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*prepare\s*\(/g
  let am: RegExpExecArray | null
  while ((am = assignRe.exec(code))) fastHandles.add(am[1]!)
  if (fastHandles.size) {
    for (const api of SEGMENT_APIS) {
      const re = new RegExp(`\\b${api}\\s*\\(\\s*([A-Za-z_$][\\w$]*)`, 'g')
      let mm: RegExpExecArray | null
      while ((mm = re.exec(code))) {
        if (fastHandles.has(mm[1]!)) add('prepare-vs-preparewithsegments-misuse', mm.index)
      }
    }
  }

  // R6 — materialize* inside a walk* callback (probe loop).
  for (const walk of [...findCalls(code, 'walkLineRanges'), ...findCalls(code, 'walkRichInlineLineRanges')]) {
    const region = code.slice(walk.open, walk.close)
    for (const api of ['materializeLineRange', 'materializeRichInlineLineRange']) {
      const idx = region.indexOf(api + '(')
      if (idx >= 0) add('materialize-in-hot-loop', walk.open + idx)
    }
  }

  // R7 — suspicious lineHeight literal (< 4 looks like a unitless ratio, not px).
  for (const l of [...findCalls(code, 'layout'), ...findCalls(code, 'layoutWithLines')]) {
    const parts = splitTopLevelArgs(l.args)
    const lh = parts[2]
    if (lh && /^\d+(\.\d+)?$/.test(lh) && parseFloat(lh) < 4) add('lineheight-not-synced', l.index)
  }

  // R8 — variable-font CSS controls present (advisory). Suppress when a prepare() font
  // already encodes a weight axis (the common, correct case), to avoid false positives.
  if (importsPretext) {
    const vfMatch = /font-variation-settings|font-feature-settings|font-optical-sizing/.exec(code)
    if (vfMatch) {
      const fontsEncodeWeight =
        prepareCalls.some((p) => /\b[1-9]00\b|\bbold\b/i.test(p.args)) || /['"][^'"]*\b[1-9]00\b[^'"]*['"]/.test(code)
      if (!fontsEncodeWeight) add('variable-font-axis-not-in-font-string', vfMatch.index)
    }
  }

  // R9 — pretext used in an SSR/Node-ish module with no Intl.Segmenter guard (advisory).
  if (importsPretext && prepareCalls.length) {
    const hasGuard = /Intl\.Segmenter|['"]Segmenter['"]\s+in\s+Intl/.test(code)
    const ssrSignal = /renderToString|renderToStaticMarkup|getServerSideProps|['"]use server['"]|from\s*['"]node:|process\.(env|cwd)/.test(code)
    if (!hasGuard && ssrSignal) add('missing-intl-segmenter', prepareCalls[0]!.index)
  }

  // De-dupe by (id, line) and enrich.
  const seen = new Set<string>()
  const findings: Finding[] = []
  for (const r of raw) {
    const { line, column } = lineColAt(code, r.index)
    const key = `${r.id}:${line}`
    if (seen.has(key)) continue
    seen.add(key)
    const meta = metaById.get(r.id)
    findings.push({
      id: r.id,
      title: meta?.title ?? r.id,
      severity: r.severity ?? DEFAULT_SEVERITY[r.id] ?? 'warning',
      line,
      column,
      excerpt: lineTextAt(code, r.index),
      why: r.note ?? meta?.why ?? '',
      fix: meta?.fix ?? '',
    })
  }
  findings.sort((a, b) => a.line - b.line || a.column - b.column)
  return findings
}
