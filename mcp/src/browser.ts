/**
 * Shared lazy headless-Chromium browser/page for the Phase-2 tools
 * (pretext_layout_run, pretext_glyph_metrics, pretext_render_preview).
 *
 * One browser + one page, created on first use and reused. The page has the real
 * @chenglou/pretext + the layout kit (placeRuns/layoutBox/renderers) injected via
 * dist/pretext-browser.js, exposed as window.pretext. `playwright` is an optional,
 * dynamically-imported (external) dependency — never loaded unless a Phase-2 tool runs.
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function layoutEnabled(): boolean {
  const v = process.env.PRETEXT_ENABLE_LAYOUT
  return v === '1' || v === 'true'
}

export type PwPage = {
  setContent: (html: string) => Promise<void>
  addScriptTag: (o: { content?: string; url?: string }) => Promise<unknown>
  addStyleTag: (o: { content: string }) => Promise<unknown>
  evaluate: <R, A>(fn: (a: A) => R | Promise<R>, arg: A) => Promise<R>
}
type PwBrowser = { newPage: () => Promise<PwPage>; close: () => Promise<void>; version: () => string }

let browser: PwBrowser | undefined
let browserPromise: Promise<PwBrowser> | undefined
let pagePromise: Promise<PwPage> | undefined

export async function playwrightAvailable(): Promise<boolean> {
  try {
    await import('playwright')
    return true
  } catch {
    return false
  }
}

function resolveBrowserBundle(): string | null {
  const env = process.env.PRETEXT_BROWSER_BUNDLE
  if (env && existsSync(env)) return env
  const dir = dirname(fileURLToPath(import.meta.url))
  for (const c of [join(dir, 'pretext-browser.js'), resolve(dir, '../dist/pretext-browser.js')]) {
    if (existsSync(c)) return c
  }
  return null
}

export async function getPage(): Promise<PwPage> {
  if (!browserPromise) {
    const pw = (await import('playwright')) as unknown as {
      chromium: { launch: (o: { headless: boolean }) => Promise<PwBrowser> }
    }
    browserPromise = pw.chromium.launch({ headless: true }).then((b) => {
      browser = b
      return b
    })
  }
  const b = await browserPromise
  if (!pagePromise) {
    pagePromise = (async () => {
      const bundle = resolveBrowserBundle()
      if (!bundle) throw new Error('pretext-browser.js not found — run `bun run build:browser`')
      const page = await b.newPage()
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
      await page.addScriptTag({ content: readFileSync(bundle, 'utf8') })
      return page
    })()
  }
  return pagePromise
}

export function engineLabel(): string {
  return browser ? `chromium ${browser.version()}` : 'chromium'
}

export async function closeBrowser(): Promise<void> {
  const b = browserPromise
  browserPromise = undefined
  pagePromise = undefined
  browser = undefined
  if (b) {
    try {
      await (await b).close()
    } catch {
      /* already gone */
    }
  }
}

/** Standard "why is this disabled" message shared by the Phase-2 tools. */
export async function disabledReason(): Promise<string | null> {
  if (!layoutEnabled()) {
    return (
      'Phase-2 browser execution is disabled. Set PRETEXT_ENABLE_LAYOUT=1 and install Playwright + Chromium ' +
      '(`bun add playwright && bunx playwright install chromium`) to enable it.'
    )
  }
  if (!(await playwrightAvailable())) {
    return (
      'PRETEXT_ENABLE_LAYOUT is set, but `playwright` is not installed where this server runs. ' +
      'Install it: `bun add playwright && bunx playwright install chromium`.'
    )
  }
  return null
}
