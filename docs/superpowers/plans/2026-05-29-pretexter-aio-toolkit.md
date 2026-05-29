# Pretexter AIO Toolkit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Authoring-heavy tasks here are driven via the **Workflow** tool (parallel subagents that read `reference/` directly), with adversarial review at the end.

**Goal:** Build `pretexter`, an installable Claude Code plugin that makes agents experts at `@chenglou/pretext` — via hub-and-spoke skills, slash commands, multi-agent workflows, a curated offline reference, and a phased bundled MCP server.

**Architecture:** Single-source-of-truth, hub-and-spoke. A canonical `knowledge/` layer (api, recipes, pitfalls, typography) is consumed by both `skills/` (for the agent) and `mcp/` (for connected tools). `reference/` is the vendored pretext source + best demos = ground truth everything derives from and is verified against. No invented APIs; every snippet maps to a real export in `reference/src`.

**Tech Stack:** Markdown skills/commands (Claude Code plugin schema), JS workflow scripts (Workflow tool), TypeScript MCP server on `@modelcontextprotocol/sdk` (runs on Bun + Node, stdio), Playwright (Phase-2 headless layout execution).

**Grounding map (recipe → real demo, verified):**
`accordion`→measure/prepare · `bubbles-shared`→shrinkwrap(walkLineRanges) · `editorial-engine`→full manual suite · `dynamic-layout`→float-aware layoutNextLine · `justification-comparison.model`→canvas justify · `rich-note.model`→rich-inline chips · `markdown-chat.model`→virtualization+rich+measureLineStats/NaturalWidth · `variable-typographic-ascii`→canvas type art. SVG + server-side recipes are *derived* from the canvas manual-layout pattern (no upstream demo) and labeled as such.

---

## File Structure

- `.claude-plugin/plugin.json` — plugin manifest + MCP wiring
- `README.md`, `AGENTS.md` — top-level docs / inherited ethos
- `knowledge/api.md` — full API, both exports (canonical)
- `knowledge/pitfalls.json` + `knowledge/pitfalls.md` — footgun catalog (drives lint + hub skill)
- `knowledge/typography.md` — artistic-correctness techniques
- `knowledge/recipes/*.md` — one vetted recipe per task
- `reference/src/*`, `reference/demos/*`, `reference/README.md`, `reference/AGENTS.md`, `reference/PROVENANCE.md` — curated vendor
- `skills/<name>/SKILL.md` — 6 skills (hub + 5 spokes)
- `commands/*.md` — 4 slash commands
- `workflows/*.js` — 2 workflow scripts
- `mcp/src/*`, `mcp/package.json`, `mcp/tsconfig.json`, `mcp/README.md` — MCP server

---

## Task 1: Vendor the curated reference (P0)

**Files:**
- Create: `reference/src/*` (copy from cloned repo `/tmp/pretext-ref/src`, excluding test/test-data)
- Create: `reference/demos/*` (copy the grounding demos + shared deps)
- Create: `reference/README.md`, `reference/AGENTS.md` (copy upstream)
- Create: `reference/PROVENANCE.md` (source URL, commit SHA, MIT license)

- [ ] **Step 1: Capture provenance** — record upstream commit SHA and verify license is MIT.

Run: `cd /tmp/pretext-ref && git rev-parse HEAD && head -1 LICENSE`
Expected: a SHA + MIT license line.

- [ ] **Step 2: Copy real source** (exact behavior ground truth):
`layout.ts rich-inline.ts analysis.ts line-break.ts bidi.ts measurement.ts line-text.ts generated/bidi-data.ts text-modules.d.ts` → `reference/src/`. Exclude `layout.test.ts`, `test-data.ts` from the published surface but copy `layout.test.ts` → `reference/src/layout.test.ts` (verified usage examples are valuable).

- [ ] **Step 3: Copy grounding demos** → `reference/demos/`:
`accordion.ts bubbles.ts bubbles-shared.ts dynamic-layout.ts dynamic-layout-text.ts editorial-engine.ts justification-comparison.*.ts rich-note.ts rich-note.model.ts markdown-chat.ts markdown-chat.model.ts markdown-chat.data.ts masonry/index.ts variable-typographic-ascii.ts wrap-geometry.ts` + the `.html` hosts for each.

- [ ] **Step 4: Copy upstream docs** `README.md` and `AGENTS.md` → `reference/`.

- [ ] **Step 5: Write `reference/PROVENANCE.md`** — source `https://github.com/chenglou/pretext`, the captured SHA, retrieval date 2026-05-29, MIT license, and a one-line "this is an unmodified vendored snapshot; do not edit — edit upstream" note.

- [ ] **Step 6: Verify + commit.** Run: `ls reference/src reference/demos && git add -A && git commit -m "vendor curated pretext reference with provenance"`. Expected: source + demos present.

---

## Task 2: Author the canonical knowledge layer (P1 — gates everything)

This is the single source of truth. Authored by a **Workflow** fan-out where each agent reads `reference/` directly and returns one file's content; the main loop writes the files and reviews. Verification: every signature in `api.md` and every snippet in recipes must match `reference/src` exactly (no invented exports).

**Files:** `knowledge/api.md`, `knowledge/pitfalls.json`, `knowledge/pitfalls.md`, `knowledge/typography.md`, `knowledge/recipes/*.md`

- [ ] **Step 1: `knowledge/api.md`** — both exports (`.` and `./rich-inline`). For each public function: exact signature (verbatim from `reference/src/layout.ts` and `rich-inline.ts`), one-line semantics, and a "use when" note. Include all exported types. Mirror the README glossary's tone (it is the public source of truth) but verify each line against source.

- [ ] **Step 2: `knowledge/pitfalls.json`** — array of `{id, title, detect, why, fix, refs}`. Seed IDs (each MUST be traceable to README "Caveats" or upstream AGENTS.md):
  `rerun-prepare-on-resize`, `system-ui-unsafe`, `font-not-synced-to-css`, `lineheight-not-synced`,
  `letterspacing-not-synced`, `missing-intl-segmenter`, `empty-string-height-clamp`,
  `prepare-vs-preparewithsegments-misuse`, `materialize-in-hot-loop`,
  `variable-font-axis-not-in-font-string`, `prepare-does-horizontal-only`.
  `detect` = a heuristic a static linter can apply (e.g. regex/AST hint). `refs` = pointer into `reference/`.

- [ ] **Step 2b: `knowledge/pitfalls.md`** — human-readable rendering of the same catalog (prose, with bad→good code pairs). MUST stay in sync with the JSON (same IDs/titles).

- [ ] **Step 3: `knowledge/typography.md`** — the "stunning/clean" techniques, each with a concrete pretext mechanism:
  ragged-right balance & widow/orphan control (binary-search width via `walkLineRanges` + line-count check), shrink-to-fit / optical container sizing (`measureLineStats.maxLineWidth`, `measureNaturalWidth`), justification quality + when NOT to justify (canvas, per `justification-comparison.model`), vertical rhythm / `lineHeight` discipline, masonry packing (per `masonry`), multi-column editorial composition + float-aware flow (per `editorial-engine`/`dynamic-layout`), variable-font typographic art (per `variable-typographic-ascii`).

- [ ] **Step 4: `knowledge/recipes/*.md`** — one file each, structure: `Problem / Target(s) / Minimal correct code / Why it's correct / Grounded in / Related pitfalls`. Recipe set:
  `measure-height-react.md`, `virtualize-list.md`, `overflow-guard.md`, `shrinkwrap-bubble.md`,
  `balanced-text.md`, `masonry.md`, `canvas-editorial.md`, `float-aware-flow.md`,
  `svg-typography.md` (derived), `rich-chips-mentions.md`, `rtl-arabic.md`, `cjk-keep-all.md`,
  `soft-hyphenation.md`, `server-side-height.md` (derived), `prewrap-textarea.md`.
  Each snippet's imports/signatures verified against `reference/src`.

- [ ] **Step 5: Verify no invented APIs.** Run a check that every `import { ... } from '@chenglou/pretext'` / `/rich-inline` name in `knowledge/` exists as an `export` in `reference/src/layout.ts` or `reference/src/rich-inline.ts`. Expected: zero unknown names.

Run: `cd /path/to/pretexter && comm -23 <(grep -rhoE "\b(prepare|prepareWithSegments|layout|layoutWithLines|walkLineRanges|measureLineStats|measureNaturalWidth|layoutNextLine|layoutNextLineRange|materializeLineRange|clearCache|setLocale|prepareRichInline|layoutNextRichInlineLineRange|walkRichInlineLineRanges|materializeRichInlineLineRange|measureRichInlineStats)\b" knowledge | sort -u) <(grep -hoE "^export function (\w+)" reference/src/layout.ts reference/src/rich-inline.ts | sed -E 's/export function //' | sort -u)`
Expected: empty output (every used API is a real export).

- [ ] **Step 6: Commit.** `git add knowledge && git commit -m "author canonical pretext knowledge layer (api, pitfalls, typography, recipes)"`

---

## Task 3: Author the 6 skills (P2)

Hub-and-spoke. Built with `skill-creator`/`writing-skills` conventions (`SKILL.md` frontmatter: `name`, `description` with strong trigger phrasing). Each spoke cites `knowledge/` + `reference/`. Authored via Workflow fan-out (one agent per skill, reading `knowledge/` + `reference/`), reviewed by main loop.

**Files:** `skills/pretext/SKILL.md` (hub), `skills/pretext-measure/SKILL.md`, `skills/pretext-manual-layout/SKILL.md`, `skills/pretext-rich-inline/SKILL.md`, `skills/pretext-typography/SKILL.md`, `skills/pretext-i18n/SKILL.md`

- [ ] **Step 1: Hub `pretext`** — broad trigger ("measuring/laying out/wrapping text, text height without DOM, line breaking, shrinkwrap, justify, RTL/CJK text…"). Contents: what pretext is + the 2 use cases, the API decision-tree (which function for which need), the prepare-once/layout-many rule, the top pitfalls inline, and explicit "for X, see skill pretext-Y" routing.
- [ ] **Step 2: `pretext-measure`** — use-case 1 (`prepare`/`layout`): no-reflow height/lineCount, React hook pattern, virtualization, overflow guard, resize hot-path discipline (never rerun `prepare`).
- [ ] **Step 3: `pretext-manual-layout`** — use-case 2: `prepareWithSegments`, `layoutWithLines`, `walkLineRanges`, `measureLineStats`, `measureNaturalWidth`, `layoutNextLine(Range)`, `materializeLineRange`, cursors; rendering to canvas + SVG; float-aware variable-width flow.
- [ ] **Step 4: `pretext-rich-inline`** — `@chenglou/pretext/rich-inline`: chips/mentions/code spans, `break:'never'`, `extraWidth`, boundary whitespace collapse; the intentional narrowness (inline-only, normal-whitespace-only).
- [ ] **Step 5: `pretext-typography`** ★ — composes the mechanical APIs into beautiful output: balanced rag, shrinkwrap, justification quality, vertical rhythm, widow/orphan, masonry, editorial composition, type art. Points at `knowledge/typography.md`.
- [ ] **Step 6: `pretext-i18n`** — RTL/bidi (`segLevels`), CJK `keep-all`, SE-Asian scripts, soft hyphens, `setLocale`/`clearCache`, `Intl.Segmenter` requirement, the script-specific gotchas from upstream AGENTS.md.
- [ ] **Step 7: Verify triggers + cross-links.** Each `SKILL.md` has valid frontmatter; hub links to all 5 spokes by exact name; no spoke invents an API (reuse Task 2 Step 5 check across `skills/`).
- [ ] **Step 8: Commit.** `git add skills && git commit -m "author 6 hub-and-spoke pretext skills"`

---

## Task 4: Author the 4 slash commands (P2)

**Files:** `commands/pretext-new.md`, `commands/pretext-review.md`, `commands/pretext-demo.md`, `commands/pretext-explain.md`

- [ ] **Step 1: `/pretext-new`** — args: a component/page description + target (react|canvas|svg|server). Loads hub + relevant spoke + recipe; scaffolds correct setup (font synced to CSS, prepare/layout split, resize discipline).
- [ ] **Step 2: `/pretext-review`** — reviews selected/changed code for pitfalls (`knowledge/pitfalls`) + typographic quality; reports bad→good fixes.
- [ ] **Step 3: `/pretext-demo`** — generates a polished demo in the upstream house style for a chosen target.
- [ ] **Step 4: `/pretext-explain`** — "which API for <layout need>?" — walks the decision tree, cites recipe.
- [ ] **Step 5: Commit.** `git add commands && git commit -m "author 4 pretext slash commands"`

---

## Task 5: Author the 2 workflows (P2)

**Files:** `workflows/pretext-build.js`, `workflows/pretext-audit.js` (valid Workflow scripts: `export const meta` literal + body).

- [ ] **Step 1: `pretext-build.js`** — phases: Design (judge panel of N candidate layouts, scored) → Implement (winner, grafting best of runners-up) → Review (parallel lenses: correctness-vs-reference, i18n/bidi, performance/hot-path, typographic quality) → Verify. Returns the implemented artifact + review verdicts.
- [ ] **Step 2: `pretext-audit.js`** — Discover (find all `@chenglou/pretext` usages) → Check each vs `knowledge/pitfalls` + typography → adversarially Verify each finding (refute by default) → report confirmed only.
- [ ] **Step 3: Syntax-check** each script parses (meta literal present; uses `agent`/`pipeline`/`parallel`/`phase`).
- [ ] **Step 4: Commit.** `git add workflows && git commit -m "author pretext-build and pretext-audit workflows"`

---

## Task 6: Build the MCP server — Phase 1 (P3, TDD)

**Files:** `mcp/package.json`, `mcp/tsconfig.json`, `mcp/src/server.ts`, `mcp/src/knowledge.ts` (loads `../knowledge`), `mcp/src/lint.ts`, `mcp/src/lint.test.ts`, `mcp/README.md`

Tools: `pretext_api_reference`, `pretext_recipe`, `pretext_pitfalls`, `pretext_lint`. Resources: `api.md`, each recipe, `pitfalls.md`, `typography.md`. The server reads `knowledge/` at runtime (single source of truth) — it does not hardcode a second copy.

- [ ] **Step 1: Scaffold** `mcp/package.json` (`@modelcontextprotocol/sdk`, type module, bin), `tsconfig.json`. Run `cd mcp && bun install` (or `npm install`). Expected: deps resolve.

- [ ] **Step 2: Write failing lint test** `mcp/src/lint.test.ts` — a planted-bug fixture string (reruns `prepare` inside a resize handler, uses `system-ui`, font literal not matching a CSS var) must yield findings for `rerun-prepare-on-resize`, `system-ui-unsafe`; a clean fixture must yield `[]`.

Run: `cd mcp && bun test` → Expected: FAIL (lint not implemented).

- [ ] **Step 3: Implement `mcp/src/lint.ts`** — `lint(code: string): Finding[]` driven by `knowledge/pitfalls.json` `detect` heuristics (regex/string heuristics; no execution). Each finding `{id, title, line, why, fix}`.

Run: `cd mcp && bun test` → Expected: PASS. Also run under Node: `cd mcp && node --test` (or tsx) → Expected: PASS.

- [ ] **Step 4: Implement `mcp/src/knowledge.ts`** — read+cache `knowledge/api.md`, `recipes/*`, `pitfalls.json/.md`, `typography.md` from disk relative to the package.

- [ ] **Step 5: Implement `mcp/src/server.ts`** — register the 4 tools + resources over stdio using the SDK. Tool input schemas validate (e.g. `pretext_recipe` enumerates known recipe ids).

- [ ] **Step 6: Smoke test the server** on Bun and Node — start, list tools, call `pretext_lint` on the planted fixture via a tiny client harness (or `package-smoke`-style script). Expected: 4 tools listed; lint returns the seeded findings.

- [ ] **Step 7: `mcp/README.md`** — connect instructions for Claude Code (`claude mcp add`), Cursor (mcp.json), and generic stdio clients; note Phase-2 flag.

- [ ] **Step 8: Commit.** `git add mcp && git commit -m "build pretext MCP server phase 1 (knowledge + recipes + lint)"`

---

## Task 7: Design MCP Phase 2 — real layout execution (P4, stub + docs)

**Files:** `mcp/src/layout-run.ts` (stub guarded by `PRETEXT_ENABLE_LAYOUT`), `mcp/README.md` (section)

- [ ] **Step 1: Document the approach** in `mcp/README.md`: `pretext_layout_run(text, font, maxWidth, lineHeight, options)` runs the real pretext build inside **headless Chromium (Playwright)** — mirroring upstream's accuracy methodology (real browser font engine = truth) — and returns real `{height, lineCount, lines, maxLineWidth}`. Requires `playwright` + the built `@chenglou/pretext` dist; gated by `PRETEXT_ENABLE_LAYOUT=1`.
- [ ] **Step 2: Implement the guard stub** — when the flag/dep is absent, `pretext_layout_run` returns a clear "execution disabled; enable with PRETEXT_ENABLE_LAYOUT and install playwright" message instead of failing. When enabled, it boots a page that imports pretext and evaluates the layout. (Full enablement can land in a follow-up; the contract + guard ship now.)
- [ ] **Step 3: Commit.** `git add mcp && git commit -m "design+stub MCP phase 2 headless-chromium layout execution"`

---

## Task 8: Wire the plugin + top-level docs (P4)

**Files:** `.claude-plugin/plugin.json`, `README.md`, `AGENTS.md`

- [ ] **Step 1: `.claude-plugin/plugin.json`** — validate against the **current** Claude Code plugin schema (verify via claude-code-guide / docs before writing): `name: pretexter`, version, description, author, and MCP server wiring so installing the plugin exposes the MCP server. Confirm skills/commands auto-discover from `skills/`+`commands/`.
- [ ] **Step 2: `README.md`** — what it is, install (as plugin / marketplace), the skill+command catalog, MCP connect, and a 60-second "make stunning text" quickstart.
- [ ] **Step 3: `AGENTS.md`** — inherit upstream ethos (root-cause-not-symptom, holistic passes) + the local rule: edit `knowledge/` once; skills and MCP follow.
- [ ] **Step 4: Commit.** `git add -A && git commit -m "wire plugin manifest + top-level README/AGENTS"`

---

## Task 9: Adversarial review + verification (P5)

Driven by Workflow (review lenses) + main-loop verification against §6 success criteria.

- [ ] **Step 1: Correctness lens** — an agent verifies every `knowledge/` + `skills/` snippet's APIs/signatures against `reference/src` (no invented exports, correct arity). Reuse the Task 2 Step 5 check across the whole repo.
- [ ] **Step 2: Completeness lens** — all 6 skills, 4 commands, 2 workflows, 15 recipes, MCP tools present; hub routes to every spoke; success criteria §6 each have evidence.
- [ ] **Step 3: Lint efficacy** — `pretext_lint` flags every seed pitfall on a planted fixture and stays quiet on a clean one (already in Task 6; re-confirm end-to-end).
- [ ] **Step 4: Plugin loads** — `plugin.json` validates; skills/commands discovered; MCP starts on Bun + Node.
- [ ] **Step 5: Fix findings inline, final commit.** `git add -A && git commit -m "review pass: verify pretexter against success criteria"`

---

## Self-Review (against spec §3–§6)

- **Coverage:** every spec component (knowledge, reference, 6 skills, 4 commands, 2 workflows, MCP P1+P2, plugin, docs) has a task — ✓.
- **No invented APIs:** Task 2 Step 5 + Task 9 Step 1 enforce signature-match against `reference/src` — ✓.
- **Single source of truth:** MCP reads `knowledge/` at runtime (Task 6 Step 4); pitfalls.json drives both lint and hub skill — ✓.
- **Success criteria §6:** mapped to Task 9 steps 1–4 — ✓.
- **Type consistency:** recipe/skill API names constrained to the same export set throughout — ✓.
