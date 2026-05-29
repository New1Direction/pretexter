/**
 * Loads the canonical knowledge layer (../../knowledge) at runtime.
 *
 * The knowledge directory is resolved from PRETEXT_KNOWLEDGE_DIR (set by the plugin
 * manifest to ${CLAUDE_PLUGIN_ROOT}/knowledge), falling back to a path relative to
 * this module — which works both in dev (mcp/src) and bundled (mcp/dist), because the
 * whole plugin (knowledge/ included) is copied together.
 *
 * This is the single source of truth: the server never hardcodes a second copy.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function resolveKnowledgeDir(): string {
  const env = process.env.PRETEXT_KNOWLEDGE_DIR
  if (env && existsSync(env)) return env
  const here = dirname(fileURLToPath(import.meta.url))
  return resolve(here, '../../knowledge')
}

export const KNOWLEDGE_DIR = resolveKnowledgeDir()

const cache = new Map<string, string>()
function read(rel: string): string {
  const cached = cache.get(rel)
  if (cached !== undefined) return cached
  const txt = readFileSync(join(KNOWLEDGE_DIR, rel), 'utf8')
  cache.set(rel, txt)
  return txt
}

export type Pitfall = {
  id: string
  title: string
  detect: string
  why: string
  fix: string
  refs?: string
}

export function loadPitfalls(): Pitfall[] {
  return JSON.parse(read('pitfalls.json')) as Pitfall[]
}

export function apiReference(): string {
  return read('api.md')
}

export function pitfallsMarkdown(): string {
  return read('pitfalls.md')
}

export function typography(): string {
  return read('typography.md')
}

export function listRecipes(): string[] {
  return readdirSync(join(KNOWLEDGE_DIR, 'recipes'))
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.replace(/\.md$/, ''))
    .sort()
}

export function recipe(name: string): string | null {
  const safe = name.replace(/[^a-z0-9-]/gi, '')
  const p = join(KNOWLEDGE_DIR, 'recipes', safe + '.md')
  return existsSync(p) ? readFileSync(p, 'utf8') : null
}

/** Pull a single `## ...` section out of api.md whose heading matches `query`. */
export function apiSection(query: string): string | null {
  const api = apiReference()
  const lines = api.split('\n')
  const q = query.toLowerCase()
  const blocks: string[] = []
  let current: string[] | null = null
  for (const line of lines) {
    if (/^#{1,4}\s/.test(line)) {
      if (current && current.join('\n').toLowerCase().includes(q)) blocks.push(current.join('\n'))
      current = [line]
    } else if (current) {
      current.push(line)
    }
  }
  if (current && current.join('\n').toLowerCase().includes(q)) blocks.push(current.join('\n'))
  return blocks.length ? blocks.join('\n\n') : null
}
