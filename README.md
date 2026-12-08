<div align="center">

<a href="https://new1direction.github.io/pretexter/demos/"><img src="docs/media/hero.gif" alt="Pretexter demos: 50,968 glyphs flying between a page, a sphere and a galaxy; words made of words; a paragraph you play Breakout against; a dancer made of prose" width="100%"></a>

# Pretexter

**Text layout without the DOM, and the toolkit that makes AI agents experts at it.**

[![CI](https://github.com/New1Direction/pretexter/actions/workflows/ci.yml/badge.svg)](https://github.com/New1Direction/pretexter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff2a14.svg)](LICENSE)
[![pretext v1.0.0](https://img.shields.io/badge/pretext-v1.0.0%20pinned-040406.svg)](reference/PROVENANCE.md)
[![Live demos](https://img.shields.io/badge/demos-live-00b4c8.svg)](https://new1direction.github.io/pretexter/demos/)

**[Live demos](https://new1direction.github.io/pretexter/demos/)** · **[What it is](https://new1direction.github.io/pretexter/pretexter-explained.html)** · **[Install](#install)** · **[MCP server](#the-mcp-server)**

</div>

Pretexter is an all-in-one Claude Code plugin for [`@chenglou/pretext`](https://github.com/chenglou/pretext), the library for fast, accurate, multilingual **text measurement and layout without DOM reflow** (line breaks, paragraph height, line counts, shrink-wrap widths, rich inline flow; rendering to DOM, Canvas, SVG and server-side).

It gives your agents the knowledge and tooling to produce typography that is correct and looks considered:

| In the box | What it does |
|---|---|
| **9 skills** | a hub plus 8 spokes that trigger on their own: measure, manual layout, rich inline, typography, i18n, render, shaping, CSS |
| **29 recipes** | vetted, runnable answers to real layout tasks |
| **A linter** | catches the 11 classic pretext footguns, with line numbers and fixes |
| **An MCP server** | 9 tools any agent can connect to; four of them drive a real browser for ground-truth numbers and PNG previews |
| **Zero invented APIs** | every snippet is checked in CI against the pinned upstream source |

## Quick start

```sh
git clone https://github.com/New1Direction/pretexter
claude --plugin-dir ./pretexter
```

Then ask for anything involving text: *"a chat bubble that shrink-wraps to its text"*, *"why does this paragraph's height jump on load?"*, or run `/pretext-new`. More ways to install are [below](#install).

> Pretexter is *tooling about* pretext. It does not fork or modify the library. The real pretext source lives, unmodified, in [`reference/`](reference/PROVENANCE.md).

## Why I made this

AI coding agents are wonderful generalists but shallow specialists. They've *heard of* most
libraries, but they don't *know* them — not the way someone who's actually lived in the docs
does. They guess at APIs, skip the gotchas, and write code that runs but isn't quite right.

So I picked one small, beautiful, focused library — [`@chenglou/pretext`](https://github.com/chenglou/pretext),
which measures and lays out text without the usual browser slowness — and asked a simple
question: **what would it take to make an agent a genuine *expert* at it?** Not "has heard of
it," but "reaches for the right API, dodges the footguns, and produces typography that actually
looks considered."

This repo is the answer I landed on. It started as a fun experiment and grew into a whole little
toolkit: skills the agent auto-uses, vetted recipes, a linter that catches the classic mistakes,
multi-agent workflows, and an MCP server that can even spin up a *real browser* to check its own
work. I tried to keep it honest the whole way — everything is verified against the real source,
with **zero invented APIs**.

So yeah — it's mostly a **fun experiment**: a study in how deep you can push an agent's expertise
in one narrow domain if you really try. But it's also genuinely useful. If you build anything
with text on the web, the recipes and tools in here are real, and they work.

If even one person ships something a little more beautiful because of this, it was worth it.
**I hope you get some use out of it. :)**

*— [New1Direction](https://github.com/New1Direction) · built with a lot of help from [Claude Code](https://claude.com/claude-code).*

## See it in action

Every demo runs live in your browser, on the unmodified pretext engine. **[Open the full portfolio](https://new1direction.github.io/pretexter/demos/)** or pick one:

<table>
<tr>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/showpieces/glyph-galaxy.html"><img src="docs/media/glyph-galaxy.jpg" alt="Glyph Galaxy"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/showpieces/glyph-galaxy.html">Glyph Galaxy</a></b><br><sub>A whole essay, 50,968 glyphs, re-typeset in milliseconds and flown on the GPU between a page, a sphere, a word, a helix and a galaxy.</sub></td>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/showpieces/words-of-words.html"><img src="docs/media/words-of-words.jpg" alt="Words of Words"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/showpieces/words-of-words.html">Words of Words</a></b><br><sub>Type anything. Prose fills every letter and the space around it, one <code>layoutNextLine()</code> call per gap.</sub></td>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/showpieces/reflow-breakout.html"><img src="docs/media/reflow-breakout.jpg" alt="Reflow Breakout"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/showpieces/reflow-breakout.html">Reflow Breakout</a></b><br><sub>Every word is a brick. Break one and the paragraph re-justifies itself with Knuth-Plass before the ball comes back.</sub></td>
</tr>
<tr>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/showpieces/unknown-prose.html"><img src="docs/media/unknown-prose.jpg" alt="Unknown Prose"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/showpieces/unknown-prose.html">Unknown Prose</a></b><br><sub>Sound as ridgelines of text. Each ridge asks for a line exactly as long as its wave.</sub></td>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/showpieces/body-text.html"><img src="docs/media/body-text.jpg" alt="Body Text"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/showpieces/body-text.html">Body Text</a></b><br><sub>A paragraph poured into a moving silhouette, re-typeset sixty times a second. Works with your camera too.</sub></td>
<td width="33%" valign="top"><a href="https://new1direction.github.io/pretexter/demos/index.html#act-0"><img src="docs/media/laser-rift.jpg" alt="Laser Rift"></a><br><b><a href="https://new1direction.github.io/pretexter/demos/index.html#act-0">Laser Rift</a></b><br><sub>Drag to carve straight through live prose. One cursor streams across every gap, with no DOM reflow.</sub></td>
</tr>
</table>

There is more in the portfolio: text inside a fluid solver, shatter-and-reform physics, prose on a morphing 3D surface, nine layout engines in one frame, and seven technical benches.

To see what pretext changes, open the **[with / without pretext showcase](https://new1direction.github.io/pretexter/demo/showcase.html)** and flip the switch: seven examples change at once. The three explainers go deeper: **[the toolkit, explained](https://new1direction.github.io/pretexter/pretexter-explained.html)** · **[render · shape · see](https://new1direction.github.io/pretexter/pretexter-capabilities.html)** · **[the complete tour](https://new1direction.github.io/pretexter/pretexter-toolkit.html)**.

Everything is static, so it also works offline: clone the repo and open [`index.html`](index.html), or serve the folder with `python3 -m http.server` for the pages in [`demos/`](demos/).

## What's inside

```
pretexter/
├── knowledge/        ← pinned API, pitfalls, typography, 29 recipes
├── reference/        ← curated, unmodified vendor of pretext src + demos + docs (offline ground truth)
├── lib/              ← pure, tested kit: placeRuns · layoutBox · render · cssSync · fontFallback · balance · cssBridge
├── skills/           ← pretext (hub) + 8 spokes: measure · manual-layout · rich-inline · typography · i18n · render · shaping · css
├── commands/         ← /pretext-new · /pretext-review · /pretext-demo · /pretext-explain
├── agents/           ← pretext-reviewer subagent
├── workflows/        ← pretext-build · pretext-audit (multi-agent orchestration)
├── mcp/              ← bundled MCP server (knowledge + recipes + linter; Phase-2 layout/glyph-metrics/preview)
└── demos/            ← the live portfolio: 5 acts, 5 showpieces, 7 technical benches (static, no build)
```

The **knowledge layer is canonical**, generated API documentation is tied to an immutable upstream tag and verified against the source snapshot. Skills and recipes are independently checked; updates are reviewable, never automatically merged. Every code snippet in the toolkit uses only real pretext exports, verified against `reference/src`.

## Install

**Dev / quickest (loads for the session):**

```sh
claude --plugin-dir /path/to/pretexter
```

Use `/reload-plugins` after edits. Validate with `claude plugin validate /path/to/pretexter`.

**Persistent (settings):** add to `~/.claude/settings.json` (or project `.claude/settings.json`):

```jsonc
{ "enabledPlugins": ["pretexter@local"],
  "extraKnownMarketplaces": { "local": { "source": { "source": "github", "repo": "you/pretexter" } } } }
```

(Or push to a Git repo and `/plugin marketplace add` + `/plugin install pretexter@…`.)

Installing the plugin auto-discovers the skills, commands, and agent, **and auto-wires the MCP server** (via `.claude-plugin/plugin.json`, using `${CLAUDE_PLUGIN_ROOT}` so it resolves in the plugin cache).

## The skills (auto-trigger)

| Skill | Use when… |
|---|---|
| **pretext** (hub) | any text measuring/wrapping/layout question — routes to the right spoke + recipe |
| **pretext-measure** | you need height / lineCount with no DOM reflow: virtualization, overflow guards, masonry heights, layout-shift prevention |
| **pretext-manual-layout** | laying out lines yourself: Canvas/SVG rendering, float-aware flow, shrink-wrap, cursors |
| **pretext-rich-inline** | mixed-font inline flow with atomic chips/mentions, code spans, boundary-whitespace collapse |
| **pretext-typography** | making it *beautiful*: balanced rag, justification, vertical rhythm, masonry, editorial composition, type art |
| **pretext-i18n** | RTL/bidi, CJK `keep-all`, SE-Asian scripts, soft hyphens, locale |
| **pretext-render** | the easy high-level layout box (text + box + alignment → positioned runs) and rendering to DOM / SVG / Canvas / WebGL, plus vertical/CJK writing-mode |
| **pretext-shaping** | per-glyph / per-cluster metrics (Canvas TextMetrics, DOM Range) and true glyph shaping (HarfBuzz / fontkit) |
| **pretext-css** | CSS synergy: sync to `getComputedStyle`, kill layout shift (CLS) with `@font-face` fallback metrics, uncapped `text-wrap: balance`/`pretty`, fit-to-box `clamp()`, intrinsic sizing, line-clamp, CSS custom properties |

## The commands

- `/pretext-new [describe component] [react\|canvas\|svg\|server]` — scaffold a correct, polished pretext component.
- `/pretext-review [file or code]` — audit existing pretext usage against the 11 pitfalls + typography.
- `/pretext-demo [effect] [react\|canvas\|svg]` — generate a polished demo in the upstream house style.
- `/pretext-explain [layout need]` — "which API/approach do I use?" with a verified sketch.

## The workflows (multi-agent)

Plugins can't auto-register workflows, so run them explicitly with the Workflow tool (or copy into `.claude/workflows/`):

```js
// design → implement → 4-lens review → verify a polished feature
Workflow({ scriptPath: "/path/to/pretexter/workflows/pretext-build.js",
           args: { task: "a chat bubble that shrink-wraps to its text", target: "react",
                   root: "/path/to/pretexter" } })

// find every pretext usage in a codebase, check vs pitfalls, adversarially verify
Workflow({ scriptPath: "/path/to/pretexter/workflows/pretext-audit.js",
           args: { target: "/path/to/your/src", root: "/path/to/pretexter" } })
```

## The MCP server

A bundled stdio MCP server that serves the canonical knowledge to any connected agent. **Phase 1 (shipping)** needs no browser and runs anywhere:

| Tool | Does |
|---|---|
| `pretext_api_reference` | the verified API (optionally filtered by query) |
| `pretext_recipe` | a vetted recipe for a task (29 available) |
| `pretext_pitfalls` | the footgun catalog (optionally filtered) |
| `pretext_lint` | static lint of pretext code for the 11 footguns — line numbers + fixes, never executes |
| `pretext_catalog` | lists tools, recipes, pitfalls, resources |
| `pretext_layout_run` | **Phase 2 (gated)**: real `{height, lineCount, lines, maxLineWidth}` via headless Chromium — ground-truth numbers |
| `pretext_glyph_metrics` | **Phase 2 (gated)**: Canvas TextMetrics + per-grapheme advances + DOM Range boxes + optional HarfBuzz glyph shaping |
| `pretext_render_preview` | **Phase 2 (gated)**: lays out + renders text in real Chromium and returns a **PNG** you can see |
| `pretext_font_fallback` | **Phase 2 (gated)**: measures a web font + fallback in real Chromium → emits font-fallback `@font-face` `size-adjust`/`ascent-override` CSS |

Resources: `pretext://api`, `pretext://pitfalls`, `pretext://typography`, `pretext://recipes/<name>`.

**Connecting:**

- **Claude Code (with the plugin):** automatic — enabling the plugin registers it.
- **Claude Code (standalone):**
  ```sh
  claude mcp add pretext -e PRETEXT_KNOWLEDGE_DIR=/path/to/pretexter/knowledge \
    -- node /path/to/pretexter/mcp/dist/server.js
  ```
- **Cursor / other stdio clients** (`mcp.json`):
  ```json
  { "mcpServers": { "pretext": {
      "command": "node",
      "args": ["/path/to/pretexter/mcp/dist/server.js"],
      "env": { "PRETEXT_KNOWLEDGE_DIR": "/path/to/pretexter/knowledge" } } } }
  ```

The server ships as a single self-contained `mcp/dist/server.js` (all deps bundled) — **zero install, plain `node`**. See [`mcp/README.md`](mcp/README.md) for Phase 2.

## Develop

```sh
node scripts/check.mjs   # repo invariants: 0 invented APIs, links resolve, hub routes, pitfalls valid
bun test lib/            # the pure layout kit (place-runs, balance, css-sync, knuth-plass, …)

cd mcp
bun install          # dev only — Phase-1 runtime needs nothing (bundle is self-contained)
bun test             # linter + Phase-2 disabled-path tests (no browser)
bun run build        # rebuild dist/pretext-browser.js + dist/server.js
bun run scripts/smoke.ts   # end-to-end MCP smoke test under plain node

# Enable Phase 2 (real headless-Chromium layout via pretext_layout_run):
bun add playwright && bunx playwright install chromium
bun run test:layout  # PRETEXT_ENABLE_LAYOUT=1 — exercises real layout in Chromium
```

When you change pretext knowledge, **edit `knowledge/` once** — skills and the MCP both read it (see [`AGENTS.md`](AGENTS.md)).

## Verified upstream lifecycle

Pretexter targets upstream **v1.0.0** (see `reference/UPSTREAM.json`). The browser engine builds from the exact vendored source, not a separate floating npm dependency. Run `node scripts/sync-upstream.mjs --check` for provenance and generated API validation; `node scripts/sync-upstream.mjs --tag v1.0.0` refreshes the curated snapshot from the official repository. Run the checks, build the bundles, and run browser parity before publishing. The scheduled release watcher opens a candidate PR; changes are never automatically merged. See `docs/verified-upstream.md`.

## Credits & license

Built on [`@chenglou/pretext`](https://github.com/chenglou/pretext) by Cheng Lou — huge thanks for
a library that's a joy to build on. The vendored reference snapshot and its provenance are in
[`reference/`](reference/PROVENANCE.md). The 3D demos use [three.js](https://threejs.org) (MIT), vendored in `demos/vendor/`.

This toolkit is **MIT-licensed** — take it, fork it, learn from it, build something with it. No
strings. If you make something cool, I'd love to hear about it.

Thanks for stopping by. Go make some beautiful text. ✦
