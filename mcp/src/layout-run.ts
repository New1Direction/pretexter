/**
 * Phase 2: real layout execution via headless Chromium.
 *
 * `pretext_layout_run` returns GROUND-TRUTH { height, lineCount, lines, maxLineWidth } by
 * running the actual @chenglou/pretext build inside a headless Chromium page (Playwright) —
 * mirroring upstream's accuracy methodology, where the real browser font engine is the source
 * of truth. Static knowledge can describe the API; only a real font engine returns real numbers.
 *
 * Gated by PRETEXT_ENABLE_LAYOUT. `playwright` is an OPTIONAL, dynamically-imported (external)
 * dependency, so the Phase-1 server bundle stays self-contained and never loads it unless this
 * tool is both enabled and invoked. The browser + page are created lazily and reused across calls.
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type LayoutRunInput = {
  text: string
  font: string
  maxWidth: number
  lineHeight: number
  options?: {
    whiteSpace?: 'normal' | 'pre-wrap'
    wordBreak?: 'normal' | 'keep-all'
    letterSpacing?: number
  }
  /** Optional CSS (e.g. @font-face rules) injected before measuring, so a web font loads. */
  fontFaceCss?: string
}

export type LayoutRunResult =
  | { enabled: false; message: string }
  | {
      enabled: true
      engine: string
      height: number
      lineCount: number
      maxLineWidth: number
      lines: string[]
      fontAvailable: boolean
    }

export function layoutRunEnabled(): boolean {
  const v = process.env.PRETEXT_ENABLE_LAYOUT
  return v === '1' || v === 'true'
}

// Lazy, reused across calls within a server process.
type PwBrowser = { newPage: () => Promise<PwPage>; close: () => Promise<void>; version: () => string }
type PwPage = {
  setContent: (html: string) => Promise<void>
  addScriptTag: (o: { content: string }) => Promise<unknown>
  addStyleTag: (o: { content: string }) => Promise<unknown>
  evaluate: <R, A>(fn: (a: A) => R, arg: A) => Promise<R>
}
let browserPromise: Promise<PwBrowser> | undefined
let pagePromise: Promise<PwPage> | undefined

function resolveBrowserBundle(): string | null {
  const env = process.env.PRETEXT_BROWSER_BUNDLE
  if (env && existsSync(env)) return env
  const dir = dirname(fileURLToPath(import.meta.url))
  for (const c of [
    join(dir, 'pretext-browser.js'), // bundled: sibling of dist/server.js
    resolve(dir, '../dist/pretext-browser.js'), // dev: src/ -> ../dist
  ]) {
    if (existsSync(c)) return c
  }
  return null
}

async function getPage(): Promise<PwPage> {
  if (!browserPromise) {
    const pw = (await import('playwright')) as unknown as { chromium: { launch: (o: { headless: boolean }) => Promise<PwBrowser> } }
    browserPromise = pw.chromium.launch({ headless: true })
  }
  const browser = await browserPromise
  if (!pagePromise) {
    pagePromise = (async () => {
      const bundle = resolveBrowserBundle()
      if (!bundle) throw new Error('pretext-browser.js not found — run `bun run build:browser`')
      const page = await browser.newPage()
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
      await page.addScriptTag({ content: readFileSync(bundle, 'utf8') })
      return page
    })()
  }
  return pagePromise
}

export async function layoutRun(input: LayoutRunInput): Promise<LayoutRunResult> {
  if (!layoutRunEnabled()) {
    return {
      enabled: false,
      message:
        'Real layout execution is disabled. This server returns verified knowledge + a static linter without it. ' +
        'To get ground-truth { height, lineCount, lines } numbers, set PRETEXT_ENABLE_LAYOUT=1 and install Playwright + Chromium ' +
        '(`bun add playwright && bunx playwright install chromium`, or npm). Until then, use pretext_recipe + pretext_lint.',
    }
  }

  // Playwright is an optional, dynamically-imported dep. Degrade gracefully if it is absent.
  try {
    await import('playwright')
  } catch {
    return {
      enabled: false,
      message:
        'PRETEXT_ENABLE_LAYOUT is set, but `playwright` is not installed where this server runs. ' +
        'Install it next to the server: `bun add playwright && bunx playwright install chromium` (or the npm equivalent), then retry.',
    }
  }

  let browser: PwBrowser
  let page: PwPage
  try {
    page = await getPage() // also initializes browserPromise
    browser = await browserPromise!
  } catch (err) {
    // Most often: the Chromium binary is not installed.
    await closeLayoutRunner()
    return {
      enabled: false,
      message:
        'Could not launch headless Chromium: ' +
        (err instanceof Error ? err.message : String(err)) +
        '. Install the browser with `bunx playwright install chromium`.',
    }
  }

  if (input.fontFaceCss) {
    await page.addStyleTag({ content: input.fontFaceCss })
  }

  const out = await page.evaluate(
    (a: LayoutRunInput) => {
      const w = globalThis as unknown as {
        pretext: {
          prepareWithSegments: (t: string, f: string, o?: unknown) => unknown
          layoutWithLines: (p: unknown, mw: number, lh: number) => { height: number; lineCount: number; lines: { text: string }[] }
          measureLineStats: (p: unknown, mw: number) => { lineCount: number; maxLineWidth: number }
        }
        document: { fonts?: { ready?: Promise<unknown>; check?: (f: string) => boolean } }
      }
      const P = w.pretext
      const prepared = P.prepareWithSegments(a.text, a.font, a.options ?? {})
      const res = P.layoutWithLines(prepared, a.maxWidth, a.lineHeight)
      const stats = P.measureLineStats(prepared, a.maxWidth)
      return {
        height: res.height,
        lineCount: res.lineCount,
        maxLineWidth: stats.maxLineWidth,
        lines: res.lines.map((l) => l.text),
        fontAvailable: !!(w.document.fonts && w.document.fonts.check && w.document.fonts.check(a.font)),
      }
    },
    input,
  )

  return { enabled: true, engine: `chromium ${browser.version()}`, ...out }
}

/** Close the reused browser. Call on server shutdown. */
export async function closeLayoutRunner(): Promise<void> {
  const b = browserPromise
  browserPromise = undefined
  pagePromise = undefined
  if (b) {
    try {
      await (await b).close()
    } catch {
      /* already gone */
    }
  }
}
