# Pretexter — AIO Toolkit for Mastering `@chenglou/pretext`

**Status:** approved (design) · **Date:** 2026-05-29 · **Owner:** New1Direction

## 1. Purpose

`@chenglou/pretext` is a pure JS/TS library for **multiline text measurement & layout** that
side-steps DOM reflow — it computes line breaks, heights, line counts, shrink-wrap widths, and
rich inline flow using the browser font engine as ground truth, and renders to DOM, Canvas, SVG,
and (soon) server-side. It is comprehensive (Unicode line-breaking, bidi/RTL, CJK `keep-all`,
SE-Asian scripts, soft hyphens, emoji) and performance-obsessed (a `prepare()` cold path + a
pure-arithmetic `layout()` hot path).

**Goal of this repo:** an all-in-one toolkit that makes Claude Code (and other) agents *experts*
at using pretext to produce **stunning, smooth, technically-correct typographic output** on
demand — via skills, slash commands, multi-agent workflows, a curated offline reference, and a
bundled MCP server other agents/tools can connect to.

This repo authors **agent tooling about pretext**. It does not fork or modify the pretext library.

## 2. Decisions (locked)

| Decision | Choice |
|---|---|
| Packaging | **One installable Claude Code plugin** (`pretexter`) |
| MCP server | **Bundled, phased**: Phase 1 = knowledge + recipes + linter (no browser); Phase 2 = real layout execution via headless Chromium, behind an optional flag |
| Rendering targets | **All four**: DOM/React, Canvas 2D, SVG, Server-side/Node-Bun |
| Reference | **Curated vendor** — real pretext source + best demos + upstream docs, with provenance (commit SHA + MIT license) |
| Source of truth | A single `knowledge/` layer consumed by **both** skills and the MCP server (no drift) |
| Runtime | MCP server in TypeScript, runs on **Bun and Node**, stdio transport |

## 3. Architecture

Single-source-of-truth, hub-and-spoke. The `knowledge/` layer is canonical data; `skills/`
reference it for the agent; `mcp/` serves it to connected tools; `reference/` is the vendored
ground truth everything is derived from and validated against.

```
pretexter/
├── .claude-plugin/plugin.json     # plugin manifest (name, version, mcp wiring)
├── README.md                      # what it is, install, tour, MCP connect instructions
├── AGENTS.md                      # inherited ethos: root-cause-not-symptom, holistic passes, sync docs
├── knowledge/                     # SINGLE SOURCE OF TRUTH (machine-readable + prose)
│   ├── api.md                     #   full API glossary, both exports, with signatures + semantics
│   ├── recipes/                   #   vetted task recipes (one file per task), each grounded in a real demo
│   ├── pitfalls.json + .md        #   the footgun catalog (drives pretext_lint + the hub skill)
│   └── typography.md              #   artistic-correctness techniques (the "stunning" layer)
├── reference/                     # CURATED VENDOR (offline ground truth)
│   ├── src/                       #   real pretext .ts (layout, rich-inline, analysis, line-break, bidi, measurement…)
│   ├── demos/                     #   editorial-engine, justification-comparison, rich-note, masonry, dynamic-layout, markdown-chat, bubbles
│   ├── README.md, AGENTS.md       #   upstream docs
│   └── PROVENANCE.md              #   source URL, commit SHA, MIT license text
├── skills/
│   ├── pretext/                   #   HUB — overview, API decision-tree, pitfalls; triggers broadly, routes to spokes
│   ├── pretext-measure/           #   use-case 1: no-reflow height/lineCount; virtualization, React, resize hot-path discipline
│   ├── pretext-manual-layout/     #   use-case 2: prepareWithSegments, layoutWithLines, walk/next line ranges, cursors, canvas/SVG, float-flow, shrinkwrap
│   ├── pretext-rich-inline/       #   @chenglou/pretext/rich-inline: chips, mentions, code spans, boundary whitespace collapse
│   ├── pretext-typography/        #   ★ balanced ragging, justification quality, vertical rhythm, masonry, editorial composition, typographic art
│   └── pretext-i18n/              #   RTL/bidi, CJK keep-all, SE-Asian, soft hyphens, setLocale, the script-specific gotchas
├── commands/
│   ├── pretext-new.md             #   scaffold a polished pretext component/page for a chosen target
│   ├── pretext-review.md          #   review existing pretext usage for correctness + aesthetic quality
│   ├── pretext-demo.md            #   generate a polished demo in the upstream house style
│   └── pretext-explain.md         #   "which API do I use for <layout need>?" decision helper
├── workflows/
│   ├── pretext-build.js           #   design (judge panel) → implement → multi-lens review (correctness/i18n/perf/aesthetics) → verify
│   └── pretext-audit.js           #   find all pretext usages → check each vs pitfalls/typography → adversarially verify findings
├── mcp/                           # bundled MCP server (TypeScript, Bun + Node, stdio)
│   ├── src/                       #   tools + resources, reads knowledge/ at runtime
│   ├── package.json, tsconfig.json
│   └── README.md                  #   connect instructions (Claude Code, Cursor, generic)
└── docs/superpowers/specs/        # this spec + later plan
```

## 4. Components

### 4.1 Knowledge layer (canonical)
- `api.md` — every public function/type from both exports (`.` and `./rich-inline`), with exact
  signatures, semantics, and "use this when…" notes. Derived verbatim-faithfully from the README
  glossary + real source.
- `recipes/` — one file per task. Each: problem → minimal correct code → why → which demo it's
  grounded in. Initial set covers all four targets: measure-height-react, virtualize-list,
  overflow-guard, shrinkwrap-bubble, balanced-text, masonry, canvas-editorial, float-aware-flow,
  svg-typography, rich-chips-mentions, rtl-arabic, cjk-keep-all, soft-hyphenation,
  server-side-height, prewrap-textarea.
- `pitfalls.json` — structured footgun catalog: `{id, title, detect, why, fix, refs}`. Drives
  `pretext_lint` and the hub skill. Seed entries: rerun-prepare-on-resize, system-ui-unsafe,
  font-not-synced-to-css, lineheight-not-synced, letterspacing-not-synced, missing-intl-segmenter,
  empty-string-height-clamp, prepare-vs-preparewithsegments-misuse, materialize-in-hot-loop,
  variable-font-axis-not-in-font-string. (Implementation added an 11th during the build,
  `prepare-does-horizontal-only`, for 11 total.)
- `typography.md` — the aesthetic layer: ragged-right balance, shrink-to-fit via `walkLineRanges`
  binary search, justification trade-offs, vertical rhythm/`lineHeight`, widow/orphan control,
  optical container sizing, masonry packing, editorial multi-column composition.

### 4.2 Skills (6)
Hub-and-spoke. The hub (`pretext`) has a broad trigger and a decision-tree that routes to spokes;
each spoke is focused and cites `reference/` + `knowledge/`. The `pretext-typography` spoke is the
heart of the "stunning/smooth/clean" requirement. Authored with `skill-creator`/`writing-skills`.

### 4.3 Commands (4)
`/pretext-new`, `/pretext-review`, `/pretext-demo`, `/pretext-explain` — thin entry points that
load the right skills/recipes and produce or audit code.

### 4.4 Workflows (2)
- `pretext-build` — judge-panel design → implement → parallel multi-lens review
  (correctness vs real source/tests · i18n/bidi · performance/hot-path · typographic quality) →
  verify. For building a polished pretext feature.
- `pretext-audit` — discover all pretext usages → check each against pitfalls + typography →
  adversarially verify findings before reporting.

### 4.5 MCP server (phased)
**Phase 1 (build now), no browser, runs anywhere:**
- `pretext_api_reference(query?)` — full or filtered API.
- `pretext_recipe(task)` — returns the vetted recipe.
- `pretext_pitfalls(topic?)` — relevant footguns.
- `pretext_lint(code)` — static checks against `pitfalls.json` (rerun-prepare-on-resize,
  system-ui, unsynced font/lineHeight/letterSpacing, missing Intl.Segmenter guard,
  empty-string height, prepare/prepareWithSegments misuse, materialize-in-hot-loop).
- Resources: `api.md`, each recipe, `pitfalls.md`, `typography.md`.

**Phase 2 (IMPLEMENTED, gated by `PRETEXT_ENABLE_LAYOUT`):**
- `pretext_layout_run(text, font, maxWidth, lineHeight, options?, fontFaceCss?)` → real `{height,
  lineCount, lines, maxLineWidth, fontAvailable, engine}` by executing the actual pretext build in
  **headless Chromium** (Playwright; lazy, reused page). This mirrors upstream's accuracy methodology
  (real browser font engine = truth), so the numbers agents get are real, not modeled. `playwright`
  is an optional, dynamically-imported external dep; the engine ships pre-bundled for the page as
  `mcp/dist/pretext-browser.js`. Degrades gracefully when disabled or when the browser is absent.

Single source of truth: the server reads `knowledge/` at runtime; it never hardcodes a second copy.

## 5. Engineering ethos (inherited from upstream `AGENTS.md`)
- Root-cause, never monkey-patch.
- Holistic simplification pass after a feature lands.
- Keep docs in sync — here, that means: **edit `knowledge/` once**; skills and MCP follow.
- README/glossary tone is the public source of truth for API semantics.

## 6. Success criteria
1. `plugin.json` validates against current Claude Code plugin schema; plugin loads.
2. All 6 skills trigger appropriately and route correctly; each cites ground truth.
3. MCP server starts on both Bun and Node; Phase-1 tools return correct data; `pretext_lint`
   flags every seed pitfall on a planted-bug fixture and stays quiet on a clean fixture.
4. Recipes compile conceptually against the real API (signatures match `reference/src`).
5. README lets a new user install the plugin and connect the MCP from Claude Code and Cursor.
6. No invented APIs — every snippet maps to a real export verified against `reference/src`.

## 7. Out of scope (YAGNI)
- Modifying/forking pretext itself.
- Automatic hyphenation (upstream doesn't ship it).
- A general CSS inline formatting engine (rich-inline stays intentionally narrow).
- Publishing the plugin/MCP to any public registry (local install only, unless asked later).

## 8. Phasing
- **P0** vendor reference + provenance; plugin scaffold; spec/plan.
- **P1** author `knowledge/` (canonical) — this gates everything else.
- **P2** author skills (×6), commands (×4), workflows (×2) — parallelizable, all cite P1.
- **P3** build MCP Phase 1 (tools + resources + lint) reading P1; smoke-test on Bun + Node.
- **P4** wire `plugin.json` + README; design Phase-2 execution (stub + docs).
- **P5** adversarial review + verification against success criteria.
