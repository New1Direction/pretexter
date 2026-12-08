/**
 * pretext-build — design → implement → adversarially review → verify a polished
 * @chenglou/pretext feature.
 *
 * Plugins can't auto-register workflows, so run this explicitly:
 *   Workflow({ scriptPath: "<plugin>/workflows/pretext-build.js",
 *              args: { task: "a chat bubble that shrink-wraps", target: "react", root: "<plugin>" } })
 * or copy it into .claude/workflows/ and run Workflow({ name: "pretext-build", args }).
 *
 * args: { task: string, target?: 'react'|'canvas'|'svg'|'server', root?: string }
 *   root = the pretexter plugin directory containing knowledge/ and reference/ (default ".").
 */

export const meta = {
  name: 'pretext-build',
  description: 'Design (judge panel) → implement → multi-lens review → verify a polished @chenglou/pretext feature',
  phases: [
    { title: 'Design', detail: '3 candidate designs from different angles, then synthesize' },
    { title: 'Implement', detail: 'build the chosen design' },
    { title: 'Review', detail: 'parallel correctness / i18n / performance / typography lenses' },
    { title: 'Verify', detail: 'synthesize corrected artifact + go/no-go' },
  ],
}

const task = (args && args.task) || 'Build a polished text-layout feature with @chenglou/pretext'
const target = (args && args.target) || 'react'
const root = (args && args.root) || '.'

const GROUND = `Ground truth = the pretexter knowledge layer. READ before writing: ${root}/knowledge/api.md (verified API), ${root}/knowledge/pitfalls.md (footguns), ${root}/knowledge/typography.md, ${root}/knowledge/recipes/*.md, and real source ${root}/reference/src/. NEVER invent an API — verify every pretext call against ${root}/reference/src/layout.ts or rich-inline.ts. Honor: prepare() once / layout() many; font, lineHeight, letterSpacing synced to CSS; a named font (never system-ui); lineHeight only at layout() time; Intl.Segmenter + Canvas 2D required. If ${root} is not found, first locate the pretexter plugin's knowledge/ directory (search the workspace).`

const DESIGN = {
  type: 'object', additionalProperties: false,
  required: ['approach', 'apis', 'recipe', 'skeleton', 'tradeoffs'],
  properties: {
    approach: { type: 'string' },
    apis: { type: 'array', items: { type: 'string' } },
    recipe: { type: 'string', description: 'the closest knowledge/recipes/* file' },
    skeleton: { type: 'string', description: 'the key code skeleton' },
    tradeoffs: { type: 'string' },
  },
}
const IMPL = {
  type: 'object', additionalProperties: false,
  required: ['files', 'code', 'pitfallsAvoided'],
  properties: {
    files: { type: 'array', items: { type: 'string' } },
    code: { type: 'string' },
    pitfallsAvoided: { type: 'array', items: { type: 'string' } },
  },
}
const REVIEW = {
  type: 'object', additionalProperties: false,
  required: ['lens', 'verdict', 'findings'],
  properties: {
    lens: { type: 'string' },
    verdict: { type: 'string', enum: ['pass', 'pass-with-fixes', 'fail'] },
    findings: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['issue', 'fix'],
        properties: { issue: { type: 'string' }, fix: { type: 'string' }, pitfallId: { type: 'string' } },
      },
    },
  },
}
const FINAL = {
  type: 'object', additionalProperties: false,
  required: ['code', 'pitfallsAvoided', 'decision'],
  properties: {
    code: { type: 'string' },
    pitfallsAvoided: { type: 'array', items: { type: 'string' } },
    decision: { type: 'string', enum: ['go', 'no-go'] },
    notes: { type: 'string' },
  },
}

phase('Design')
const ANGLES = ['simplest correct (MVP)', 'most polished typographically', 'most performant on the resize hot path']
const candidates = (
  await parallel(
    ANGLES.map((angle, i) => () =>
      agent(
        `${GROUND}\n\nDesign approach #${i + 1}, optimizing for: ${angle}.\nTASK: ${task}\nTARGET: ${target}\nGive a concrete design: which pretext APIs + the closest recipe, the component shape, and the key code skeleton.`,
        { label: `design:${angle}`, phase: 'Design', schema: DESIGN },
      ),
    ),
  )
).filter(Boolean)

const chosen = await agent(
  `${GROUND}\n\nThree candidate designs for "${task}" (${target}):\n${candidates
    .map((c, i) => `## Candidate ${i + 1}\n${JSON.stringify(c, null, 2)}`)
    .join('\n\n')}\n\nPick the strongest base and graft the best ideas from the others into ONE design to implement.`,
  { label: 'synthesize-design', phase: 'Design', schema: DESIGN },
)

phase('Implement')
const impl = await agent(
  `${GROUND}\n\nImplement this design for "${task}" (target: ${target}):\n${JSON.stringify(chosen, null, 2)}\n\nWrite complete, copy-paste-correct code following the matching recipe. List the file path(s) and the pitfalls you actively avoided (by id).`,
  { label: 'implement', phase: 'Implement', schema: IMPL },
)

phase('Review')
const LENSES = [
  { key: 'correctness', prompt: 'Verify every pretext API call + signature against reference/src and api.md. Flag invented APIs, wrong arity, prepare/prepareWithSegments misuse, wrong return-shape use.' },
  { key: 'i18n-bidi', prompt: 'Check RTL/bidi, CJK keep-all, SE-Asian, and soft-hyphen handling, plus the "segment widths are for line breaking, not glyph coordinates; resolve visual bidi order separately" caveat.' },
  { key: 'performance', prompt: 'Check the hot path: prepare() once / layout() many, no re-prepare on resize, no materialize* inside probe walks, no needless allocations on resize.' },
  { key: 'typography', prompt: 'Assess typographic quality: line balance, vertical rhythm, shrink-wrap opportunities, justification choices, widow/orphan control. Propose concrete improvements.' },
]
const reviews = (
  await parallel(
    LENSES.map((l) => () =>
      agent(
        `${GROUND}\n\nReview this implementation through the ${l.key} lens.\n${l.prompt}\n\nIMPLEMENTATION:\n${JSON.stringify(impl, null, 2)}\n\nReturn concrete findings (issue → fix, with pitfall id where relevant) and a verdict.`,
        { label: `review:${l.key}`, phase: 'Review', schema: { ...REVIEW, properties: { ...REVIEW.properties } } },
      ).then((r) => (r ? { ...r, lens: l.key } : null)),
    ),
  )
).filter(Boolean)

phase('Verify')
const final = await agent(
  `${GROUND}\n\nGiven the implementation and the four lens reviews, produce: (1) a FINAL corrected version of the code addressing every confirmed finding, (2) the list of pitfall ids provably avoided, (3) a go/no-go decision.\n\nIMPLEMENTATION:\n${JSON.stringify(impl, null, 2)}\n\nREVIEWS:\n${JSON.stringify(reviews, null, 2)}`,
  { label: 'verify', phase: 'Verify', schema: FINAL },
)

return { task, target, chosenDesign: chosen, reviews, final }
