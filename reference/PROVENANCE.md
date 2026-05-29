# Reference Provenance

This directory is an **unmodified vendored snapshot** of the upstream `@chenglou/pretext`
repository, kept here as offline ground truth for the `pretexter` toolkit. Agents read this
to verify exact API behavior, study real demos, and avoid guessing.

| | |
|---|---|
| Source | https://github.com/chenglou/pretext |
| Commit | `796b4691ca782ec44df9eb5d470abeca4d25732f` |
| Retrieved | 2026-05-29 |
| License | MIT (see `LICENSE`) — Copyright (c) 2026 Pretext contributors |
| Package | `@chenglou/pretext` (npm) |

## What's here

- `src/` — the real library TypeScript (the public exports live in `layout.ts` and `rich-inline.ts`;
  `analysis.ts`, `line-break.ts`, `bidi.ts`, `measurement.ts`, `line-text.ts` are internals).
  `layout.test.ts` + `test-data.ts` are kept because the tests are verified usage examples.
- `demos/` — the upstream demo set (DOM + Canvas). High-signal patterns: `bubbles-shared` (shrinkwrap),
  `editorial-engine` (full manual suite), `dynamic-layout` (float-aware variable-width flow),
  `justification-comparison.model` (canvas justify), `rich-note.model` (rich-inline chips),
  `markdown-chat.model` (virtualization + rich), `variable-typographic-ascii` (canvas type art).
- `README.md` — the public **source of truth for API semantics** and caveats.
- `AGENTS.md` — upstream engineering ethos (root-cause-not-symptom, holistic passes, sync docs).
- `DEVELOPMENT.md`, `RESEARCH.md`, `CHANGELOG.md` — dev surface, architecture rationale, history.

## Rules

- **Do not edit anything in `reference/`.** It is a snapshot. To change behavior, change upstream
  and re-vendor (update the commit SHA above).
- Treat `reference/README.md` as authoritative for API signatures and supported CSS surface.
- The `pretexter` toolkit's own canonical layer is `../knowledge/`, which is *derived from and
  verified against* this reference.
