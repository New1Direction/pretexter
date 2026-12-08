# Pretexter — Operating Guide for Agents

**Pretexter** is an AIO toolkit that makes you an expert at `@chenglou/pretext` — a library for
**multiline text measurement & layout without DOM reflow** (line breaks, paragraph height, line
counts, shrink-wrap widths, rich inline flow; renders to DOM, Canvas, SVG, and soon server-side).
This repo authors *tooling about* pretext (skills, commands, workflows, an MCP server, a vendored
reference). It does **not** fork or modify the library.

## The one rule that prevents drift

**`knowledge/` is the single source of truth.** Edit it once; everything else follows.
- `skills/` cite `knowledge/`. The MCP server (`mcp/`) reads `knowledge/` at runtime.
- `reference/` is a **read-only vendored snapshot** of upstream pretext (see `reference/PROVENANCE.md`).
  Never edit it. It is the ground truth that `knowledge/` is *derived from and verified against*.
- If you change a recipe, a pitfall, or an API note, change it in `knowledge/` — do not patch a copy
  in a skill or in the MCP server.

## Inherited ethos (from upstream `reference/AGENTS.md`)

- **Root cause, never monkey-patch.** If you catch yourself fixing a symptom, stop and fix the real
  cause. (Upstream yells **I SOLVED THE ROOT CAUSE NOT THE SYMPTOM** — keep that bar.)
- **Holistic simplification pass.** After a feature lands, re-read the touched files and simplify if
  you genuinely can. (Upstream yells **I DID A HOLISTIC PASS AND FOUND SIMPLIFICATIONS**.)
- **Keep docs in sync.** Here that means: `knowledge/` and any skill/MCP text that mirrors it stay
  consistent. `reference/README.md` is the authoritative tone/semantics source for the API.

## Hard rules for pretext content

1. **No invented APIs.** Every snippet must use a real export and the pinned signature. Pretext 1.x takes width before cursor, and no longer exposes bidi levels. Verify against
   `reference/src/layout.ts` (the `@chenglou/pretext` export) and `reference/src/rich-inline.ts`
   (the `@chenglou/pretext/rich-inline` export). When unsure an export/option/type exists, grep
   `reference/src` before using it.
2. **prepare once, layout many.** `prepare()` / `prepareWithSegments()` is the cold path
   (segment + measure). `layout()` is the hot path — pure arithmetic, no DOM, no canvas, no string
   work. On resize, rerun only `layout()`.
3. **Sync with CSS.** `font` (canvas shorthand, e.g. `'16px Inter'`), `lineHeight`, and
   `letterSpacing` must match the consuming CSS. `prepare()` is horizontal-only; `lineHeight` is a
   `layout()`-time input.
4. **Narrow CSS surface, on purpose.** `white-space: normal | pre-wrap`,
   `word-break: normal | keep-all`, `overflow-wrap: break-word`, `line-break: auto`. Don't imply more.
5. **`system-ui` is unsafe** for accuracy on macOS — use a named font. Runtime needs Canvas 2D measurement and Unicode property escapes; Intl.Segmenter is required for certain Southeast Asian scripts.

## Where things live

| Path | Purpose |
|---|---|
| `knowledge/` | canonical: `api.md`, `pitfalls.json`/`.md`, `typography.md`, `recipes/*` |
| `reference/` | read-only vendored pretext source + demos + docs (ground truth) |
| `lib/` | pure, tested kit: `place-runs`, `layout-box`, `render`, `css-sync`, `font-fallback`, `balance`, `css-bridge` (no deps) |
| `skills/` | hub `pretext` + spokes (`-measure`, `-manual-layout`, `-rich-inline`, `-typography`, `-i18n`, `-render`, `-shaping`, `-css`) |
| `commands/` | `/pretext-new`, `/pretext-review`, `/pretext-demo`, `/pretext-explain` |
| `workflows/` | `pretext-build`, `pretext-audit` |
| `mcp/` | bundled MCP server (knowledge + recipes + lint, plus gated headless-Chromium layout/glyph-metrics/preview) |
| `docs/superpowers/` | the design spec and implementation plan |
