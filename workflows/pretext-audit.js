/**
 * pretext-audit — find every @chenglou/pretext usage in a codebase, check each against
 * the pitfall catalog + typography guidance, and adversarially verify findings before
 * reporting (so only real issues survive).
 *
 * Run:
 *   Workflow({ scriptPath: "<plugin>/workflows/pretext-audit.js",
 *              args: { target: "/path/to/codebase/src", root: "<plugin>" } })
 * or copy into .claude/workflows/ and run Workflow({ name: "pretext-audit", args }).
 *
 * args: { target?: string (dir/glob to audit, default "."), root?: string (pretexter plugin dir, default ".") }
 */

export const meta = {
  name: 'pretext-audit',
  description: 'Discover all @chenglou/pretext usages, check each vs the pitfall catalog + typography, adversarially verify',
  phases: [
    { title: 'Discover', detail: 'grep the codebase for pretext usage sites' },
    { title: 'Check', detail: 'one reviewer per file vs pitfalls + typography' },
    { title: 'Verify', detail: 'adversarially confirm each finding (refute by default)' },
  ],
}

const target = (args && args.target) || '.'
const root = (args && args.root) || '.'

const GROUND = `Ground truth = the pretexter knowledge layer at ${root}: READ ${root}/knowledge/pitfalls.md and ${root}/knowledge/pitfalls.json (the 11 canonical footguns + their detect heuristics), ${root}/knowledge/api.md (verified API), ${root}/knowledge/typography.md, and real source ${root}/reference/src/. Verify every flagged pretext call against ${root}/reference/src/layout.ts or rich-inline.ts. If a pretext MCP server is connected, you may also use its pretext_lint tool. If ${root} is not found, first locate the pretexter plugin's knowledge/ directory.`

const SITES = {
  type: 'object', additionalProperties: false,
  required: ['files'],
  properties: {
    files: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['path', 'apis'],
        properties: { path: { type: 'string' }, apis: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
}
const FINDINGS = {
  type: 'object', additionalProperties: false,
  required: ['path', 'findings'],
  properties: {
    path: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['pitfallId', 'line', 'evidence', 'fix'],
        properties: {
          pitfallId: { type: 'string' },
          line: { type: 'number' },
          evidence: { type: 'string' },
          fix: { type: 'string' },
          severity: { type: 'string', enum: ['error', 'warning', 'info'] },
        },
      },
    },
  },
}
const VERDICT = {
  type: 'object', additionalProperties: false,
  required: ['real', 'reasoning'],
  properties: { real: { type: 'boolean' }, reasoning: { type: 'string' } },
}

phase('Discover')
const discovery = await agent(
  `${GROUND}\n\nSearch the codebase under "${target}" for all @chenglou/pretext usage. Use Grep/Glob for imports from '@chenglou/pretext' or '@chenglou/pretext/rich-inline' and the call sites (prepare, prepareWithSegments, layout, layoutWithLines, walkLineRanges, etc.). Return every file that uses pretext and which APIs it calls.`,
  { label: 'discover', phase: 'Discover', schema: SITES },
)
const files = (discovery && discovery.files) || []
if (!files.length) {
  log(`No @chenglou/pretext usage found under "${target}".`)
  return { auditedFiles: 0, confirmed: [] }
}
log(`Found ${files.length} file(s) using pretext. Checking each…`)

// Check each file, then adversarially verify every finding it produced — pipelined.
const perFile = await pipeline(
  files,
  (f) =>
    agent(
      `${GROUND}\n\nReview ${f.path} (uses: ${f.apis.join(', ')}). Check it against ALL 11 pitfalls and the typography guidance. Read the file, cite exact lines, and for each issue give the pitfall id, the offending line number, the evidence, and the fix. Only report genuine issues.`,
      { label: `check:${f.path}`, phase: 'Check', schema: FINDINGS },
    ),
  (report, f) => {
    if (!report || !report.findings || !report.findings.length) return { path: f.path, confirmed: [] }
    return parallel(
      report.findings.map((finding) => () =>
        agent(
          `${GROUND}\n\nAdversarially verify this audit finding for ${f.path}. Default to real=false unless the evidence clearly matches the pitfall's detect criteria in pitfalls.json. Re-read the cited line and the pitfall definition.\n\nFINDING:\n${JSON.stringify(finding, null, 2)}`,
          { label: `verify:${f.path}#${finding.pitfallId}`, phase: 'Verify', schema: VERDICT },
        ).then((v) => (v && v.real ? { ...finding, path: f.path, reasoning: v.reasoning } : null)),
      ),
    ).then((vs) => ({ path: f.path, confirmed: vs.filter(Boolean) }))
  },
)

const confirmed = perFile.filter(Boolean).flatMap((r) => r.confirmed)
log(`Audit complete: ${confirmed.length} confirmed issue(s) across ${files.length} file(s).`)
return { auditedFiles: files.length, confirmed }
