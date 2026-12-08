# Verified upstream lifecycle

Pretexter is a specialist layer over a pinned library, not a fork. The only release authority is the official chenglou/pretext stable release tag. The generated reference inventory records upstream Git blob identities, including upstream license notices. MCP browser code builds from those exact sources. The generated API is a copy of the pinned README, not an AI paraphrase.

## Local verification

1. `node scripts/sync-upstream.mjs --check` — inventory, blob identities, version, API reference.
2. `node scripts/check.mjs` — existing consistency checks.
3. `bun test lib/`.
4. From mcp/: `bun install --frozen-lockfile`, `bun run verify:examples`, `bun test`, `bunx tsc --noEmit`, `bun run build`, `bun run scripts/smoke.ts`.
5. Install the Playwright browsers (`bunx playwright install --with-deps chromium firefox webkit`). Run `PRETEXT_ENABLE_LAYOUT=1 bun test src/phase2-tools.test.ts src/layout-run.test.ts` and `PRETEXT_BROWSER=chromium bun run test:parity` (also firefox and webkit).

The complete API contract fixture and direct-import snippet type checks verify actual signatures. Illustrative snippets with missing app context are not full-app compilation; intentional incorrect examples and the generated API glossary are excluded. DOM parity uses actual measured element heights as the independent oracle, not only engine output. This is a small deterministic regression corpus, not exhaustive browser or typography conformance.

## New releases

The scheduled release watcher checks the latest stable release and creates a versioned draft candidate PR containing a new reference and generated API. It never auto-merges. Review all handwritten recipes, skills, lint rules, custom algorithms, docs and demo code for migration needs; run the verification gates and rebuild the tracked MCP bundles before marking ready. A failed gate is a no-go, not permission to relax the gate. Ensure the repository allows GitHub Actions to create pull requests; otherwise the branch remains available for manual review. Do not publish until reviewed and verified.

## Next measurement

Evaluate an agent with and without the toolkit on identical held-out tasks using the same model, budget, fonts and browser oracle. Report compile/pass rate, visual acceptance and total latency/cost. No capability improvement or performance claim is proven until this experiment runs.
