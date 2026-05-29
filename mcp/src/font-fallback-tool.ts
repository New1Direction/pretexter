/**
 * pretext_font_fallback — generate zero-CLS @font-face metric-override CSS.
 *
 * Measures the web font and a local fallback in real Chromium (Canvas TextMetrics at 1000px →
 * ascent/descent on a UPM=1000 basis; avg advance at 100px), then computes the size-adjust +
 * ascent/descent/line-gap-override percentages (pure formula in lib/font-fallback.ts) so the
 * fallback occupies the same box as the web font — eliminating the swap-in layout shift.
 */

import { getPage, engineLabel, disabledReason, closeBrowser, type PwPage } from './browser.ts'
import { computeFontOverrides, type FontMetrics } from '../../lib/font-fallback.ts'

export type FontFallbackInput = {
  /** The web font-family name to match (already loaded, via fontFaceCss/webFontUrl, or a system family). */
  webFamily: string
  /** Optional: load the web font from this URL under `webFamily`. */
  webFontUrl?: string
  /** Optional @font-face CSS to inject (alternative to webFontUrl). */
  fontFaceCss?: string
  /** Local fallback family (default 'Arial'). */
  fallbackFamily?: string
  /** local() name used in the generated @font-face (defaults to fallbackFamily). */
  localName?: string
  /** Representative sample string for average advance (defaults to a letter-frequency set). */
  sample?: string
}

export type FontFallbackResult =
  | { enabled: false; message: string }
  | {
      enabled: true
      engine: string
      webAvailable: boolean
      metrics: { web: FontMetrics; fallback: FontMetrics }
      overrides: ReturnType<typeof computeFontOverrides>
    }

export async function fontFallback(input: FontFallbackInput): Promise<FontFallbackResult> {
  const reason = await disabledReason()
  if (reason) return { enabled: false, message: reason }

  let page: PwPage
  try {
    page = await getPage()
  } catch (err) {
    await closeBrowser()
    return { enabled: false, message: 'Could not launch headless Chromium: ' + (err instanceof Error ? err.message : String(err)) }
  }

  if (input.fontFaceCss) await page.addStyleTag({ content: input.fontFaceCss })

  const arg = {
    webFamily: input.webFamily,
    webFontUrl: input.webFontUrl ?? null,
    fallbackFamily: input.fallbackFamily ?? 'Arial',
    sample: input.sample ?? 'etaoinshrdlucmfwypvbgkjqxz ETAOINSHRDLU 0123456789',
  }

  const measured = await page.evaluate(async (a: typeof arg) => {
    const w = globalThis as unknown as {
      FontFace: any
      OffscreenCanvas?: any
      document: { fonts: any; createElement: (t: string) => any }
    }
    if (a.webFontUrl) {
      const ff = new w.FontFace(a.webFamily, `url(${a.webFontUrl})`)
      await ff.load()
      w.document.fonts.add(ff)
    }
    if (w.document.fonts.ready) await w.document.fonts.ready
    const metrics = (family: string) => {
      const cv = w.OffscreenCanvas ? new w.OffscreenCanvas(8, 8) : w.document.createElement('canvas')
      const ctx = cv.getContext('2d') as any
      ctx.font = `1000px ${family}`
      const m = ctx.measureText('Hxbdfgjpqy')
      ctx.font = `100px ${family}`
      const avgAdvance = ctx.measureText(a.sample).width / a.sample.length
      return {
        ascent: m.fontBoundingBoxAscent,
        descent: m.fontBoundingBoxDescent,
        lineGap: 0, // TextMetrics has no line-gap; override defaults to 0% (parse font tables for exact)
        unitsPerEm: 1000, // because we measured at 1000px
        avgAdvance,
        available: !!(w.document.fonts.check && w.document.fonts.check(`100px ${family}`)),
      }
    }
    return { web: metrics(a.webFamily), fallback: metrics(a.fallbackFamily) }
  }, arg)

  const web: FontMetrics = measured.web
  const fallback: FontMetrics = measured.fallback
  const overrides = computeFontOverrides(web, fallback, {
    family: input.webFamily,
    fallbackFamily: `${input.webFamily} Fallback`,
    localName: input.localName ?? input.fallbackFamily ?? 'Arial',
  })

  return {
    enabled: true,
    engine: engineLabel(),
    webAvailable: (measured.web as { available?: boolean }).available ?? false,
    metrics: { web, fallback },
    overrides,
  }
}
