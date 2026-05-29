#!/usr/bin/env node
/**
 * Repo consistency check — run from the repo root: `node scripts/check.mjs`.
 *
 * Enforces the invariants the toolkit promises:
 *  - No invented pretext APIs anywhere in knowledge/ or skills/commands/agents/
 *    (every imported name must be a real export in reference/src).
 *  - pitfalls.json parses and carries all 11 canonical ids with full shape.
 *  - Every ../knowledge/... and ../lib/... relative link in recipes/skills resolves.
 *  - The hub skill routes to every spoke skill.
 * Exits non-zero on any failure (used by CI).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fails = []
const oks = []
const ok = (m) => oks.push(m)
const fail = (m) => fails.push(m)

const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = join(dir, e.name)
        return e.isDirectory() ? walk(p) : [p]
      })
    : []

// --- real exports ---
const allowed = new Set()
for (const f of ['layout.ts', 'rich-inline.ts']) {
  const src = readFileSync(join(ROOT, 'reference/src', f), 'utf8')
  const re = /^export\s+(?:async\s+)?(?:function|const|let|type|interface|class|enum)\s+([A-Za-z0-9_]+)/gm
  let m
  while ((m = re.exec(src))) allowed.add(m[1])
}

// --- invented-API + link checks across knowledge + skills/commands/agents ---
const importRe = /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]@chenglou\/pretext(?:\/rich-inline)?['"]/gms
const kLinkRe = /(\.\.?\/)+knowledge\/[A-Za-z0-9._\/-]+/g
const libLinkRe = /(\.\.\/)+lib\/[A-Za-z0-9._\/-]+/g

const docFiles = [
  ...walk(join(ROOT, 'knowledge')),
  ...walk(join(ROOT, 'skills')),
  ...walk(join(ROOT, 'commands')),
  ...walk(join(ROOT, 'agents')),
].filter((f) => f.endsWith('.md') || f.endsWith('.json'))

const invented = new Set()
const broken = new Set()
for (const file of docFiles) {
  const txt = readFileSync(file, 'utf8')
  const rel = file.replace(ROOT + '/', '')
  let m
  while ((m = importRe.exec(txt))) {
    for (let raw of m[1].split(',')) {
      raw = raw.trim().replace(/^type\s+/, '')
      if (!raw) continue
      const name = raw.split(/\s+as\s+/)[0].trim()
      if (name && !allowed.has(name)) invented.add(`${rel}: ${name}`)
    }
  }
  for (const re of [kLinkRe, libLinkRe]) {
    let l
    while ((l = re.exec(txt))) {
      const link = l[0].replace(/[).,`'"]+$/, '')
      if (!existsSync(resolve(dirname(file), link))) broken.add(`${rel} -> ${link}`)
    }
  }
}
invented.size ? fail(`invented APIs:\n    ${[...invented].join('\n    ')}`) : ok(`no invented APIs (${docFiles.length} docs, ${allowed.size} real exports)`)
broken.size ? fail(`broken links:\n    ${[...broken].join('\n    ')}`) : ok('all ../knowledge/ and ../lib/ links resolve')

// --- pitfalls.json ---
const EXPECTED = 'rerun-prepare-on-resize,system-ui-unsafe,font-not-synced-to-css,lineheight-not-synced,letterspacing-not-synced,missing-intl-segmenter,empty-string-height-clamp,prepare-vs-preparewithsegments-misuse,materialize-in-hot-loop,variable-font-axis-not-in-font-string,prepare-does-horizontal-only'.split(',')
try {
  const pj = JSON.parse(readFileSync(join(ROOT, 'knowledge/pitfalls.json'), 'utf8'))
  const ids = pj.map((p) => p.id)
  const missing = EXPECTED.filter((id) => !ids.includes(id))
  const badShape = pj.filter((p) => !p.id || !p.title || !p.detect || !p.why || !p.fix)
  if (missing.length) fail(`pitfalls.json missing ids: ${missing.join(', ')}`)
  else if (badShape.length) fail(`pitfalls.json entries missing fields: ${badShape.length}`)
  else ok(`pitfalls.json valid (${pj.length} entries, all canonical ids)`)
} catch (e) {
  fail(`pitfalls.json: ${e.message}`)
}

// --- hub routes to every spoke ---
const hub = readFileSync(join(ROOT, 'skills/pretext/SKILL.md'), 'utf8')
const spokes = readdirSync(join(ROOT, 'skills')).filter((s) => s.startsWith('pretext-'))
const missingRoutes = spokes.filter((s) => !hub.includes(s))
missingRoutes.length ? fail(`hub missing routes: ${missingRoutes.join(', ')}`) : ok(`hub routes to all ${spokes.length} spokes`)

// --- report ---
for (const m of oks) console.log('✅ ' + m)
for (const m of fails) console.log('❌ ' + m)
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL CHECKS PASSED')
process.exit(fails.length ? 1 : 0)
