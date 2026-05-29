# Pretexter MCP server

A stdio [MCP](https://modelcontextprotocol.io) server that serves the canonical
`@chenglou/pretext` knowledge layer — and a static pretext linter — to any connected
agent (Claude Code, Cursor, generic clients). It reads `../knowledge/` at runtime, so it
is always in sync with the rest of the plugin (single source of truth).

## Phase 1 (shipping) — no browser, runs anywhere

**Tools**

| Tool | Input | Returns |
|---|---|---|
| `pretext_api_reference` | `{ query? }` | the verified API reference, optionally filtered to matching sections |
| `pretext_recipe` | `{ task }` | a vetted, copy-paste-correct recipe (15 tasks) |
| `pretext_pitfalls` | `{ topic? }` | the footgun catalog, optionally filtered |
| `pretext_lint` | `{ code }` | findings (id, line, severity, fix) for known footguns — **never executes the code** |
| `pretext_catalog` | `{}` | lists recipes, pitfall ids, resource URIs |
| `pretext_layout_run` | `{ text, font, maxWidth, lineHeight, options? }` | **Phase 2**, gated — see below |

**Resources:** `pretext://api`, `pretext://pitfalls`, `pretext://typography`, `pretext://recipes/<name>`.

The linter (`src/lint.ts`) implements the `detect` heuristics from `knowledge/pitfalls.json`
as string- and brace-aware scans (it skips string/comment contents). It catches:
rerunning `prepare()` on resize, `system-ui` fonts, `lineHeight` handed to `prepare()`,
options passed to `layout()`, `prepare()` handles fed to segment-only APIs, materializing
inside a probe walk, suspicious unitless `lineHeight`, unmodeled variable-font axes, and
missing `Intl.Segmenter` guards in SSR code. `font-not-synced-to-css` and
`empty-string-height-clamp` are surfaced as manual-review reminders (not reliably static).

## Run

```sh
# dev (TypeScript, no build):
bun run src/server.ts

# production (self-contained bundle, plain node, zero node_modules):
bun run build         # -> dist/server.js
node dist/server.js
```

The knowledge directory is resolved from `PRETEXT_KNOWLEDGE_DIR` (set by the plugin manifest
to `${CLAUDE_PLUGIN_ROOT}/knowledge`), falling back to `../knowledge` relative to the server.

## Connect

- **Claude Code (plugin):** automatic — enabling the `pretexter` plugin registers this server.
- **Claude Code (standalone):**
  ```sh
  claude mcp add pretext -e PRETEXT_KNOWLEDGE_DIR=<plugin>/knowledge -- node <plugin>/mcp/dist/server.js
  ```
- **Cursor / generic** (`mcp.json`):
  ```json
  { "mcpServers": { "pretext": {
      "command": "node",
      "args": ["<plugin>/mcp/dist/server.js"],
      "env": { "PRETEXT_KNOWLEDGE_DIR": "<plugin>/knowledge" } } } }
  ```

## Phase 2 — real layout execution (implemented, gated)

`pretext_layout_run` returns **ground-truth** `{ enabled, engine, height, lineCount, maxLineWidth,
lines, fontAvailable }` by running the actual `@chenglou/pretext` build inside **headless Chromium
(Playwright)** — it injects the real engine and calls `prepareWithSegments` + `layoutWithLines` +
`measureLineStats` via `page.evaluate`. This mirrors upstream's own accuracy methodology (the real
browser font engine is the source of truth), so the numbers are real, not modeled. The browser and
page are created lazily and **reused across calls**.

Input: `{ text, font, maxWidth, lineHeight, options?, fontFaceCss? }`. Pass `fontFaceCss` (e.g. an
`@font-face` rule) to load a web font before measuring; the result's `fontAvailable` reports whether
the browser actually resolved the requested `font` (vs a fallback).

It is **off by default** and **degrades gracefully**: when disabled — or when `playwright`/Chromium
are not installed — the tool returns a clear message instead of failing, so Phase 1 keeps working
with zero browser dependency. To enable:

1. Set `PRETEXT_ENABLE_LAYOUT=1`.
2. `bun add playwright && bunx playwright install chromium` (or the npm equivalent), next to the server.

No separate `@chenglou/pretext` install is needed at runtime: the real engine ships pre-bundled for
the page as `dist/pretext-browser.js` (built from the published package by `bun run build:browser`).
The Node server bundle stays self-contained — `playwright` is an optional, dynamically-imported
**external** dependency, never loaded unless this tool is both enabled and called.

```sh
bun run test:layout   # PRETEXT_ENABLE_LAYOUT=1 bun test src/layout-run.test.ts (launches Chromium)
```

## Layout

```
src/
├── server.ts          MCP wiring (low-level SDK Server + JSON-Schema tools, stdio)
├── knowledge.ts       loads ../knowledge (api, pitfalls, typography, recipes) — single source of truth
├── lint.ts            static linter (pure; implements pitfalls.json detect heuristics)
├── lint.test.ts       linter unit tests
├── layout-run.ts      Phase-2 executor (lazy, reused headless-Chromium browser)
└── layout-run.test.ts Phase-2 integration test (skips unless PRETEXT_ENABLE_LAYOUT=1)
browser/pretext-entry.ts   browser entry: exposes @chenglou/pretext on window.pretext
scripts/smoke.ts           end-to-end MCP smoke test (spawns the bundle under plain node)
dist/server.js             self-contained Node bundle (committed; `bun run build`)
dist/pretext-browser.js    committed browser bundle of @chenglou/pretext, injected into the page
```
