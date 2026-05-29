/**
 * End-to-end smoke test: spawn the bundled server with plain `node` (no node_modules,
 * knowledge resolved relative to dist) and drive it over the real MCP protocol.
 * Run: bun run scripts/smoke.ts
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const serverPath = join(here, '../dist/server.js')

const PLANTED = `import { prepare, layout } from '@chenglou/pretext'
window.addEventListener('resize', () => { const p = prepare(t, '16px system-ui'); layout(p, w, 1.5) })`

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error('SMOKE FAIL: ' + msg)
  console.log('  ✓ ' + msg)
}

const transport = new StdioClientTransport({
  command: 'node',
  args: [serverPath],
  // Deliberately do NOT set PRETEXT_KNOWLEDGE_DIR — exercises relative resolution from dist/.
  env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PRETEXT_KNOWLEDGE_DIR')) as Record<string, string>,
})
const client = new Client({ name: 'pretexter-smoke', version: '0.0.0' })
await client.connect(transport)

const tools = await client.listTools()
const names = tools.tools.map((t) => t.name).sort()
assert(names.length === 9, `9 tools listed (got ${names.length}: ${names.join(', ')})`)
for (const t of ['pretext_api_reference', 'pretext_recipe', 'pretext_pitfalls', 'pretext_lint', 'pretext_catalog', 'pretext_layout_run', 'pretext_glyph_metrics', 'pretext_render_preview', 'pretext_font_fallback'])
  assert(names.includes(t), `tool ${t} present`)

const lintRes: any = await client.callTool({ name: 'pretext_lint', arguments: { code: PLANTED } })
const lintText = lintRes.content[0].text as string
assert(lintText.includes('rerun-prepare-on-resize'), 'lint flags rerun-prepare-on-resize')
assert(lintText.includes('system-ui-unsafe'), 'lint flags system-ui-unsafe')

const recipeRes: any = await client.callTool({ name: 'pretext_recipe', arguments: { task: 'shrinkwrap-bubble' } })
assert((recipeRes.content[0].text as string).length > 200, 'recipe shrinkwrap-bubble returned')

const badRecipe: any = await client.callTool({ name: 'pretext_recipe', arguments: { task: 'nope' } })
assert(badRecipe.isError === true, 'unknown recipe is an error')

const apiRes: any = await client.callTool({ name: 'pretext_api_reference', arguments: { query: 'layoutWithLines' } })
assert((apiRes.content[0].text as string).includes('layoutWithLines'), 'api_reference query filters to layoutWithLines')

const enabled = process.env.PRETEXT_ENABLE_LAYOUT === '1'
const catalog: any = await client.callTool({ name: 'pretext_catalog', arguments: {} })
const cat = JSON.parse(catalog.content[0].text as string)
assert(cat.recipes.length === 23, `catalog lists 23 recipes (got ${cat.recipes.length})`)
assert(cat.pitfalls.length === 11, `catalog lists 11 pitfalls (got ${cat.pitfalls.length})`)
assert(cat.layoutExecution.startsWith(enabled ? 'enabled' : 'disabled'), `layout execution ${enabled ? 'enabled' : 'disabled'}`)

if (enabled) {
  const layoutRes: any = await client.callTool({
    name: 'pretext_layout_run',
    arguments: { text: 'The quick brown fox jumps over the lazy dog, repeatedly, across a long ribbon of text.', font: '16px sans-serif', maxWidth: 200, lineHeight: 20 },
  })
  const res = JSON.parse(layoutRes.content[0].text as string)
  assert(res.enabled === true, 'Phase-2: layout_run executes real layout when enabled')
  assert(res.height === res.lineCount * 20, `Phase-2: height = lineCount * lineHeight (got ${res.height} vs ${res.lineCount}*20)`)
  assert(res.lineCount >= 2, `Phase-2: long text wraps at 200px (lineCount=${res.lineCount})`)
  assert(typeof res.engine === 'string' && /chromium/i.test(res.engine), `Phase-2: reports chromium engine (${res.engine})`)

  const prev: any = await client.callTool({
    name: 'pretext_render_preview',
    arguments: { text: 'Stunning text, laid out.', font: '20px sans-serif', width: 240, lineHeight: 26, align: { h: 'center' }, background: '#fff', fill: '#111' },
  })
  const img = prev.content.find((c: any) => c.type === 'image')
  assert(img && typeof img.data === 'string' && img.data.startsWith('iVBOR'), 'Phase-2: render_preview returns a PNG image content block')

  const gm: any = await client.callTool({ name: 'pretext_glyph_metrics', arguments: { text: 'fi a', font: '16px sans-serif' } })
  const gmRes = JSON.parse(gm.content[0].text as string)
  assert(gmRes.enabled === true && gmRes.perGrapheme.length === 4, 'Phase-2: glyph_metrics returns per-grapheme metrics')
} else {
  const layoutRes: any = await client.callTool({ name: 'pretext_layout_run', arguments: { text: 'hi', font: '16px Inter', maxWidth: 100, lineHeight: 20 } })
  assert((layoutRes.content[0].text as string).includes('PRETEXT_ENABLE_LAYOUT'), 'layout_run returns Phase-2 guidance when disabled')
}

const resources = await client.listResources()
const uris = resources.resources.map((r) => r.uri)
assert(uris.includes('pretext://api'), 'resource pretext://api listed')
assert(uris.filter((u) => u.startsWith('pretext://recipes/')).length === 23, '23 recipe resources listed')

const read: any = await client.readResource({ uri: 'pretext://api' })
assert((read.contents[0].text as string).includes('@chenglou/pretext'), 'pretext://api resource readable')

await client.close()
console.log('\n✅ SMOKE PASSED — bundled server runs under plain node with relative knowledge resolution.')
