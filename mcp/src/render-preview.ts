/**
 * pretext_render_preview — render laid-out text in the headless browser and return a PNG.
 *
 * Uses the in-page layout kit (window.pretext.layoutBox + renderRunsToCanvas) to lay text into
 * a box with alignment, draw it to a Canvas, and return a base64 PNG so an agent can SEE its
 * layout (ground-truth pixels), not just numbers. Gated by PRETEXT_ENABLE_LAYOUT.
 */

import { getPage, engineLabel, disabledReason, closeBrowser, type PwPage } from './browser.ts'

export type RenderPreviewInput = {
  text: string
  font: string
  width: number
  height?: number
  lineHeight: number
  align?: { h?: 'left' | 'center' | 'right' | 'justify' | 'start' | 'end'; v?: 'top' | 'middle' | 'bottom' }
  writingMode?: 'horizontal-tb' | 'vertical-rl' | 'vertical-lr'
  prepare?: { whiteSpace?: 'normal' | 'pre-wrap'; wordBreak?: 'normal' | 'keep-all'; letterSpacing?: number }
  background?: string
  fill?: string
  /** Pixel scale (e.g. 2 for retina-crisp). Default 2. */
  scale?: number
  fontFaceCss?: string
}

export type RenderPreviewResult =
  | { enabled: false; message: string }
  | { enabled: true; engine: string; pngBase64: string; width: number; height: number; lineCount: number; blockWidth: number; blockHeight: number }

export async function renderPreview(input: RenderPreviewInput): Promise<RenderPreviewResult> {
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

  const out = await page.evaluate((a: RenderPreviewInput) => {
    const w = globalThis as unknown as {
      document: { createElement: (t: string) => any }
      pretext: {
        layoutBox: (o: unknown) => { blockWidth: number; blockHeight: number; lineCount: number; runs: unknown[] }
        renderRunsToCanvas: (ctx: unknown, layout: unknown, style: { font: string; fill?: string }) => void
      }
    }
    const scale = a.scale ?? 2
    const layout = w.pretext.layoutBox({
      text: a.text, font: a.font, width: a.width, height: a.height, lineHeight: a.lineHeight,
      align: a.align, writingMode: a.writingMode, prepare: a.prepare,
    })
    const cssW = Math.max(a.width, Math.ceil(layout.blockWidth))
    const cssH = Math.max(a.height ?? 0, Math.ceil(layout.blockHeight))
    const canvas = w.document.createElement('canvas')
    canvas.width = Math.ceil(cssW * scale)
    canvas.height = Math.ceil(cssH * scale)
    const ctx = canvas.getContext('2d') as any
    ctx.scale(scale, scale)
    if (a.background) {
      ctx.fillStyle = a.background
      ctx.fillRect(0, 0, cssW, cssH)
    }
    w.pretext.renderRunsToCanvas(ctx, layout, { font: a.font, fill: a.fill ?? '#000' })
    const url = canvas.toDataURL('image/png') as string
    return { dataUrl: url, cssW, cssH, blockWidth: layout.blockWidth, blockHeight: layout.blockHeight, lineCount: layout.lineCount }
  }, input)

  const pngBase64 = out.dataUrl.replace(/^data:image\/png;base64,/, '')
  return {
    enabled: true,
    engine: engineLabel(),
    pngBase64,
    width: out.cssW,
    height: out.cssH,
    lineCount: out.lineCount,
    blockWidth: out.blockWidth,
    blockHeight: out.blockHeight,
  }
}
