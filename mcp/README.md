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

## Phase 2 — real layout execution (designed, gated)

`pretext_layout_run` returns **ground-truth** `{ height, lineCount, lines, maxLineWidth }` by
running the actual pretext build inside **headless Chromium (Playwright)**. This mirrors
upstream's own accuracy methodology — the real browser font engine is the source of truth —
so the numbers are real, not modeled. Static knowledge can describe the API; only a real
font engine returns real measurements.

It is **off by default**. When disabled, the tool returns guidance to use `pretext_recipe` +
`pretext_lint` instead. To enable:

1. Set `PRETEXT_ENABLE_LAYOUT=1`.
2. Install `playwright` (`bun add playwright && bunx playwright install chromium`).
3. Provide a built `@chenglou/pretext` (the `dist/` ESM) for the page to import.

The executor (boot a page that imports pretext and `page.evaluate`s `prepare()` + the layout
APIs over the inputs) is contract-stubbed in `src/layout-run.ts` and lands in a follow-up; the
input/return shape and the guard ship now so callers can code against a stable contract.

## Layout

```
src/
├── server.ts      MCP wiring (low-level SDK Server + JSON-Schema tools, stdio)
├── knowledge.ts   loads ../knowledge (api, pitfalls, typography, recipes) — single source of truth
├── lint.ts        the static linter (pure; implements pitfalls.json detect heuristics)
├── lint.test.ts   linter unit tests (bun test)
└── layout-run.ts  Phase-2 contract + guard
scripts/smoke.ts   end-to-end MCP smoke test (spawns the bundle under plain node)
dist/server.js     self-contained bundle (committed; built via `bun run build`)
```
