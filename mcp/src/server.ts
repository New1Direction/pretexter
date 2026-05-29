#!/usr/bin/env node
/**
 * Pretexter MCP server.
 *
 * Serves the canonical @chenglou/pretext knowledge layer (API reference, vetted recipes,
 * the pitfall catalog) and a static pretext linter to any connected agent (Claude Code,
 * Cursor, generic stdio clients). Reads knowledge/ at runtime — single source of truth.
 *
 * Phase 1 (this build): pretext_api_reference, pretext_recipe, pretext_pitfalls,
 * pretext_lint, pretext_catalog + resources. Phase 2 (gated): pretext_layout_run.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import {
  apiReference,
  apiSection,
  loadPitfalls,
  pitfallsMarkdown,
  typography,
  listRecipes,
  recipe,
} from './knowledge.ts'
import { lint, MANUAL_REVIEW_IDS } from './lint.ts'
import { layoutRun, layoutRunEnabled, closeLayoutRunner, type LayoutRunInput } from './layout-run.ts'
import { glyphMetrics, type GlyphMetricsInput } from './glyph-metrics.ts'
import { renderPreview, type RenderPreviewInput } from './render-preview.ts'
import { fontFallback, type FontFallbackInput } from './font-fallback-tool.ts'

const recipes = listRecipes()
const pitfalls = loadPitfalls()
const pitfallIds = pitfalls.map((p) => p.id)

const text = (s: string, isError = false) => ({ content: [{ type: 'text' as const, text: s }], isError })

const TOOLS = [
  {
    name: 'pretext_api_reference',
    description:
      'The canonical, verified @chenglou/pretext API reference (both exports). Pass `query` to return only matching ' +
      'sections (e.g. "layoutWithLines", "rich-inline", "caveats"); omit it for the full reference.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'optional term to filter to matching API sections' } },
    },
  },
  {
    name: 'pretext_recipe',
    description:
      'Return a vetted, copy-paste-correct recipe for a text-layout task, grounded in the real library/demos. ' +
      `Available tasks: ${recipes.join(', ')}.`,
    inputSchema: {
      type: 'object',
      properties: { task: { type: 'string', enum: recipes, description: 'one of the available recipe tasks' } },
      required: ['task'],
    },
  },
  {
    name: 'pretext_pitfalls',
    description:
      'The @chenglou/pretext footgun catalog (the same set the linter enforces). Pass `topic` to filter ' +
      `(matches id/title/why), or omit for all. Ids: ${pitfallIds.join(', ')}.`,
    inputSchema: {
      type: 'object',
      properties: { topic: { type: 'string', description: 'optional substring to filter pitfalls' } },
    },
  },
  {
    name: 'pretext_lint',
    description:
      'Statically lint a snippet of code that uses @chenglou/pretext for known footguns (rerunning prepare() on ' +
      'resize, system-ui fonts, lineHeight handed to prepare(), options passed to layout(), prepare()/prepareWithSegments() ' +
      'misuse, materializing inside a probe walk, and more). Returns findings with line numbers, fixes, and pitfall ids. ' +
      'Never executes the code.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', description: 'the source code to lint' } },
      required: ['code'],
    },
  },
  {
    name: 'pretext_catalog',
    description: 'List everything this server offers: recipe tasks, pitfall ids, and resource URIs.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pretext_layout_run',
    description:
      'Phase 2 (gated by PRETEXT_ENABLE_LAYOUT): return GROUND-TRUTH { height, lineCount, lines, maxLineWidth } by ' +
      'running the real pretext engine in headless Chromium. When disabled, returns guidance to use recipes + lint instead.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        font: { type: 'string', description: "canvas font shorthand, e.g. '16px Inter'" },
        maxWidth: { type: 'number' },
        lineHeight: { type: 'number' },
        options: {
          type: 'object',
          properties: {
            whiteSpace: { type: 'string', enum: ['normal', 'pre-wrap'] },
            wordBreak: { type: 'string', enum: ['normal', 'keep-all'] },
            letterSpacing: { type: 'number' },
          },
        },
        fontFaceCss: {
          type: 'string',
          description: 'optional CSS (e.g. @font-face rules) injected before measuring so a web font loads',
        },
      },
      required: ['text', 'font', 'maxWidth', 'lineHeight'],
    },
  },
  {
    name: 'pretext_glyph_metrics',
    description:
      'Phase 2 (gated): detailed per-cluster / per-glyph metrics from real Chromium. Returns Canvas TextMetrics for the ' +
      'string, per-grapheme advances + DOM Range boxes (the browser’s actual geometry), and — if `fontUrl` is given — ' +
      'TRUE HarfBuzz shaping (glyph ids, clusters, x/y advances + offsets). Honest about approximation limits.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        font: { type: 'string', description: "canvas font shorthand, e.g. '16px Inter'" },
        fontFaceCss: { type: 'string', description: 'optional @font-face CSS to load a web font first' },
        fontUrl: { type: 'string', description: 'optional .ttf/.otf/.woff URL to enable HarfBuzz shaping (Tier 3)' },
        harfbuzzJsUrl: { type: 'string' },
        harfbuzzWasmUrl: { type: 'string' },
      },
      required: ['text', 'font'],
    },
  },
  {
    name: 'pretext_render_preview',
    description:
      'Phase 2 (gated): lay out text into a box with alignment and RENDER it in real Chromium, returning a PNG so you can ' +
      'SEE the result (ground-truth pixels). Great for verifying a layout visually before shipping.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        font: { type: 'string', description: "canvas font shorthand, e.g. '500 17px Inter'" },
        width: { type: 'number' },
        height: { type: 'number' },
        lineHeight: { type: 'number' },
        align: {
          type: 'object',
          properties: {
            h: { type: 'string', enum: ['left', 'center', 'right', 'justify', 'start', 'end'] },
            v: { type: 'string', enum: ['top', 'middle', 'bottom'] },
          },
        },
        writingMode: { type: 'string', enum: ['horizontal-tb', 'vertical-rl', 'vertical-lr'] },
        prepare: {
          type: 'object',
          properties: {
            whiteSpace: { type: 'string', enum: ['normal', 'pre-wrap'] },
            wordBreak: { type: 'string', enum: ['normal', 'keep-all'] },
            letterSpacing: { type: 'number' },
          },
        },
        background: { type: 'string' },
        fill: { type: 'string' },
        scale: { type: 'number' },
        fontFaceCss: { type: 'string' },
      },
      required: ['text', 'font', 'width', 'lineHeight'],
    },
  },
  {
    name: 'pretext_font_fallback',
    description:
      'Phase 2 (gated): generate zero-CLS @font-face metric-override CSS. Measures a web font + a local fallback in real ' +
      'Chromium and emits size-adjust + ascent/descent/line-gap-override so the fallback occupies the same box as the web ' +
      'font — eliminating the layout shift when the web font swaps in.',
    inputSchema: {
      type: 'object',
      properties: {
        webFamily: { type: 'string', description: 'the web font-family to match (loaded via webFontUrl/fontFaceCss, or a system family)' },
        webFontUrl: { type: 'string', description: 'optional URL to load the web font under webFamily' },
        fontFaceCss: { type: 'string', description: 'optional @font-face CSS to inject instead of webFontUrl' },
        fallbackFamily: { type: 'string', description: "local fallback family, default 'Arial'" },
        localName: { type: 'string' },
        sample: { type: 'string' },
      },
      required: ['webFamily'],
    },
  },
] as const

const server = new Server(
  { name: 'pretext', version: '0.1.0' },
  { capabilities: { tools: {}, resources: {} } },
)

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const name = req.params.name
  const args = (req.params.arguments ?? {}) as Record<string, unknown>
  try {
    switch (name) {
      case 'pretext_api_reference': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (query) {
          const section = apiSection(query)
          return text(section ?? `No API section matched "${query}". Call with no query for the full reference.`)
        }
        return text(apiReference())
      }
      case 'pretext_recipe': {
        const task = String(args.task ?? '')
        const r = recipe(task)
        if (!r) return text(`Unknown recipe "${task}". Available: ${recipes.join(', ')}.`, true)
        return text(r)
      }
      case 'pretext_pitfalls': {
        const topic = typeof args.topic === 'string' ? args.topic.toLowerCase().trim() : ''
        if (!topic) return text(pitfallsMarkdown())
        const hits = pitfalls.filter((p) =>
          [p.id, p.title, p.why, p.detect].join(' ').toLowerCase().includes(topic),
        )
        if (!hits.length) return text(`No pitfall matched "${topic}". Ids: ${pitfallIds.join(', ')}.`)
        return text(
          hits
            .map((p) => `## ${p.id} — ${p.title}\n\n**Why:** ${p.why}\n\n**Fix:** ${p.fix}\n\n**Detect:** ${p.detect}`)
            .join('\n\n---\n\n'),
        )
      }
      case 'pretext_lint': {
        const code = String(args.code ?? '')
        if (!code.trim()) return text('Provide `code` to lint.', true)
        const findings = lint(code, pitfalls)
        const header =
          findings.length === 0
            ? '✅ No pretext footguns detected by static analysis.'
            : `Found ${findings.length} issue(s):`
        const body = findings
          .map(
            (f) =>
              `- [${f.severity}] line ${f.line}: ${f.title} (${f.id})\n    ${f.excerpt}\n    fix: ${f.fix}`,
          )
          .join('\n')
        const manual =
          `\n\nAlso manually verify (not statically detectable): ${MANUAL_REVIEW_IDS.join(', ')} — ` +
          'use pretext_pitfalls for details.'
        const json = '\n\n```json\n' + JSON.stringify(findings, null, 2) + '\n```'
        return text(`${header}\n${body}${manual}${json}`, false)
      }
      case 'pretext_catalog': {
        return text(
          JSON.stringify(
            {
              recipes,
              pitfalls: pitfallIds,
              tools: TOOLS.map((t) => t.name),
              resources: [
                'pretext://api',
                'pretext://pitfalls',
                'pretext://typography',
                ...recipes.map((r) => `pretext://recipes/${r}`),
              ],
              layoutExecution: layoutRunEnabled() ? 'enabled' : 'disabled (Phase 2)',
            },
            null,
            2,
          ),
        )
      }
      case 'pretext_layout_run': {
        const input = args as unknown as LayoutRunInput
        // layoutRun() throws only on a real failure (enabled but executor missing); that is
        // caught below and flagged isError. The disabled-guidance response is a normal result.
        const result = await layoutRun(input)
        return text(JSON.stringify(result, null, 2))
      }
      case 'pretext_glyph_metrics': {
        const result = await glyphMetrics(args as unknown as GlyphMetricsInput)
        return text(JSON.stringify(result, null, 2))
      }
      case 'pretext_font_fallback': {
        const result = await fontFallback(args as unknown as FontFallbackInput)
        if (!result.enabled) return text(result.message)
        return text(
          result.overrides.css +
            '\n\n```json\n' +
            JSON.stringify({ overrides: result.overrides, metrics: result.metrics, webAvailable: result.webAvailable, engine: result.engine }, null, 2) +
            '\n```',
        )
      }
      case 'pretext_render_preview': {
        const result = await renderPreview(args as unknown as RenderPreviewInput)
        if (!result.enabled) return text(result.message)
        return {
          content: [
            { type: 'image' as const, data: result.pngBase64, mimeType: 'image/png' },
            {
              type: 'text' as const,
              text: `${result.lineCount} line(s) · block ${Math.round(result.blockWidth)}×${Math.round(result.blockHeight)} · image ${result.width}×${result.height}px · ${result.engine}`,
            },
          ],
          isError: false,
        }
      }
      default:
        return text(`Unknown tool: ${name}`, true)
    }
  } catch (err) {
    return text(`Error in ${name}: ${err instanceof Error ? err.message : String(err)}`, true)
  }
})

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    { uri: 'pretext://api', name: 'API reference', mimeType: 'text/markdown' },
    { uri: 'pretext://pitfalls', name: 'Pitfall catalog', mimeType: 'text/markdown' },
    { uri: 'pretext://typography', name: 'Typography techniques', mimeType: 'text/markdown' },
    ...recipes.map((r) => ({ uri: `pretext://recipes/${r}`, name: `Recipe: ${r}`, mimeType: 'text/markdown' })),
  ],
}))

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  const uri = req.params.uri
  const md = (t: string) => ({ contents: [{ uri, mimeType: 'text/markdown', text: t }] })
  if (uri === 'pretext://api') return md(apiReference())
  if (uri === 'pretext://pitfalls') return md(pitfallsMarkdown())
  if (uri === 'pretext://typography') return md(typography())
  const m = /^pretext:\/\/recipes\/(.+)$/.exec(uri)
  if (m) {
    const r = recipe(m[1]!)
    if (r) return md(r)
  }
  throw new Error(`Unknown resource: ${uri}`)
})

const transport = new StdioServerTransport()
await server.connect(transport)
// Stay alive on stdio; the SDK handles the protocol loop.
process.stderr.write('[pretext-mcp] ready\n')

// Tidy the Phase-2 headless browser (if any) on shutdown.
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void closeLayoutRunner().finally(() => process.exit(0))
  })
}
