/**
 * Phase 2: real layout execution via headless Chromium.
 *
 * pretext_layout_run returns ground-truth { height, lineCount, lines, maxLineWidth } by running
 * the actual @chenglou/pretext build in a headless Chromium page (prepareWithSegments +
 * layoutWithLines + measureLineStats via page.evaluate). Real browser font engine = truth.
 * Uses the shared lazy browser in ./browser.ts. Gated by PRETEXT_ENABLE_LAYOUT.
 */

import { getPage, engineLabel, layoutEnabled, disabledReason, closeBrowser } from './browser.ts'

export type LayoutRunInput = {
  text: string
  font: string
  maxWidth: number
  lineHeight: number
  options?: { whiteSpace?: 'normal' | 'pre-wrap'; wordBreak?: 'normal' | 'keep-all'; letterSpacing?: number }
  /** Optional CSS (e.g. @font-face rules) injected before measuring, so a web font loads. */
  fontFaceCss?: string
}

export type LayoutRunResult =
  | { enabled: false; message: string }
  | { enabled: true; engine: string; height: number; lineCount: number; maxLineWidth: number; lines: string[]; fontAvailable: boolean }

export function layoutRunEnabled(): boolean {
  return layoutEnabled()
}

export async function closeLayoutRunner(): Promise<void> {
  await closeBrowser()
}

export async function layoutRun(input: LayoutRunInput): Promise<LayoutRunResult> {
  const reason = await disabledReason()
  if (reason) return { enabled: false, message: reason }

  let page
  try {
    page = await getPage()
  } catch (err) {
    await closeBrowser()
    return {
      enabled: false,
      message:
        'Could not launch headless Chromium: ' +
        (err instanceof Error ? err.message : String(err)) +
        '. Install the browser with `bunx playwright install chromium`.',
    }
  }

  if (input.fontFaceCss) await page.addStyleTag({ content: input.fontFaceCss })

  const out = await page.evaluate(
    (a: LayoutRunInput) => {
      const w = globalThis as unknown as {
        pretext: {
          prepareWithSegments: (t: string, f: string, o?: unknown) => unknown
          layoutWithLines: (p: unknown, mw: number, lh: number) => { height: number; lineCount: number; lines: { text: string }[] }
          measureLineStats: (p: unknown, mw: number) => { lineCount: number; maxLineWidth: number }
        }
        document: { fonts?: { check?: (f: string) => boolean } }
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

  return { enabled: true, engine: engineLabel(), ...out }
}
