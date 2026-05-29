/**
 * pretext_glyph_metrics — detailed per-cluster / per-glyph text metrics from a real browser.
 *
 * Tier 1 (always): Canvas 2D measureText -> full TextMetrics for the string.
 * Tier 2 (always): per-grapheme advances (Intl.Segmenter + incremental measureText) AND
 *                  per-grapheme DOM Range boxes (the browser's actually-laid-out geometry).
 * Tier 3 (opt-in): TRUE per-glyph shaping via HarfBuzz (harfbuzzjs WASM) when `fontUrl` is given
 *                  — glyph ids, clusters, x/y advances and offsets. Degrades gracefully.
 *
 * Honest about the limits the research surfaced: incremental measureText is approximate under
 * kerning/ligatures/complex scripts; Range boxes are advance/line-box rects (no ink side-bearings)
 * and don't split ligated/RTL clusters 1:1; only Tier 3 gives true shaped glyph positions.
 */

import { getPage, engineLabel, disabledReason, closeBrowser, type PwPage } from './browser.ts'

export type GlyphMetricsInput = {
  text: string
  font: string
  /** Optional @font-face CSS injected before measuring so a web font loads. */
  fontFaceCss?: string
  /** Optional font file URL (.ttf/.otf/.woff) to enable Tier-3 HarfBuzz shaping. */
  fontUrl?: string
  /** Override the harfbuzzjs JS wrapper URL (default jsDelivr). */
  harfbuzzJsUrl?: string
  /** Override the hb.wasm URL (default jsDelivr). */
  harfbuzzWasmUrl?: string
}

export type GlyphMetricsResult =
  | { enabled: false; message: string }
  | {
      enabled: true
      engine: string
      fontAvailable: boolean
      textMetrics: Record<string, number | null>
      perGrapheme: Array<{ i: number; grapheme: string; advance: number; cumulative: number; box: { x: number; y: number; width: number; height: number } | null }>
      shaping: { available: false; reason: string } | { available: true; glyphs: Array<{ glyphId: number; cluster: number; xAdvance: number; yAdvance: number; xOffset: number; yOffset: number }> }
      notes: string[]
    }

const HB_JS = 'https://cdn.jsdelivr.net/npm/harfbuzzjs@0.4.7/hbjs.js'
const HB_WASM = 'https://cdn.jsdelivr.net/npm/harfbuzzjs@0.4.7/hb.wasm'

export async function glyphMetrics(input: GlyphMetricsInput): Promise<GlyphMetricsResult> {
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

  // Tier 3 prep: load the harfbuzzjs wrapper as a global before evaluating (addScriptTag is a page API).
  let hbLoaded = false
  if (input.fontUrl) {
    try {
      await page.addScriptTag({ url: input.harfbuzzJsUrl ?? HB_JS })
      hbLoaded = true
    } catch {
      hbLoaded = false
    }
  }

  const arg = { input, hbLoaded, hbWasm: input.harfbuzzWasmUrl ?? HB_WASM }
  const out = await page.evaluate(async (a: typeof arg) => {
    const w = globalThis as unknown as {
      document: { createElement: (t: string) => any; createRange: () => any; body: any; fonts?: { check?: (f: string) => boolean } }
      Intl: typeof Intl
      OffscreenCanvas?: any
      Range: any
      WebAssembly: typeof WebAssembly
      fetch: typeof fetch
      hbjs?: any
    }
    const notes: string[] = []
    const { text, font } = a.input

    // --- Tier 1: TextMetrics for the whole string ---
    const cv = w.OffscreenCanvas ? new w.OffscreenCanvas(8, 8) : w.document.createElement('canvas')
    const ctx = cv.getContext('2d') as any
    ctx.font = font
    const tm = ctx.measureText(text)
    const fields = [
      'width', 'actualBoundingBoxLeft', 'actualBoundingBoxRight', 'actualBoundingBoxAscent', 'actualBoundingBoxDescent',
      'fontBoundingBoxAscent', 'fontBoundingBoxDescent', 'emHeightAscent', 'emHeightDescent',
      'hangingBaseline', 'alphabeticBaseline', 'ideographicBaseline',
    ]
    const textMetrics: Record<string, number | null> = {}
    for (const f of fields) textMetrics[f] = typeof tm[f] === 'number' ? tm[f] : null

    const fontAvailable = !!(w.document.fonts && w.document.fonts.check && w.document.fonts.check(font))

    // --- Tier 2: per-grapheme advances + DOM Range boxes ---
    const seg = new w.Intl.Segmenter(undefined, { granularity: 'grapheme' })
    const graphemes: { i: number; grapheme: string; index: number; length: number }[] = []
    for (const s of seg.segment(text) as any) graphemes.push({ i: graphemes.length, grapheme: s.segment, index: s.index, length: s.segment.length })

    // DOM node for Range geometry
    const span = w.document.createElement('span')
    span.style.font = font
    span.style.position = 'absolute'
    span.style.whiteSpace = 'pre'
    span.style.left = '0px'
    span.style.top = '0px'
    span.textContent = text
    w.document.body.appendChild(span)
    const spanRect = span.getBoundingClientRect()
    const textNode = span.firstChild

    const perGrapheme = graphemes.map((g) => {
      const advance = ctx.measureText(g.grapheme).width
      const cumulative = ctx.measureText(text.slice(0, g.index + g.length)).width
      let box: { x: number; y: number; width: number; height: number } | null = null
      try {
        const range = w.document.createRange()
        range.setStart(textNode, g.index)
        range.setEnd(textNode, g.index + g.length)
        const r = range.getBoundingClientRect()
        box = { x: r.left - spanRect.left, y: r.top - spanRect.top, width: r.width, height: r.height }
      } catch {
        box = null
      }
      return { i: g.i, grapheme: g.grapheme, advance, cumulative, box }
    })
    span.remove()
    notes.push('Tier-2 per-grapheme advances use incremental measureText (approximate under kerning/ligatures/complex scripts); Range boxes are advance/line-box rects (no ink side-bearings) and do not split ligated/RTL clusters 1:1.')

    // --- Tier 3: true shaping via HarfBuzz (optional) ---
    let shaping: any = { available: false, reason: 'Provide fontUrl (a .ttf/.otf/.woff) to enable HarfBuzz shaping.' }
    if (a.input.fontUrl) {
      if (!a.hbLoaded || !w.hbjs) {
        shaping = { available: false, reason: 'harfbuzzjs wrapper failed to load (offline or blocked). See recipe harfbuzz-shaping.md.' }
      } else {
        try {
          const wasmRes = await w.fetch(a.hbWasm)
          const wasm = await w.WebAssembly.instantiate(await wasmRes.arrayBuffer(), {})
          const hb = w.hbjs(wasm.instance)
          const fontData = new Uint8Array(await (await w.fetch(a.input.fontUrl)).arrayBuffer())
          const blob = hb.createBlob(fontData)
          const face = hb.createFace(blob, 0)
          const hbFont = hb.createFont(face)
          const buffer = hb.createBuffer()
          buffer.addText(text)
          buffer.guessSegmentProperties()
          hb.shape(hbFont, buffer)
          const json = buffer.json() as Array<{ g: number; cl: number; ax: number; ay: number; dx: number; dy: number }>
          shaping = {
            available: true,
            glyphs: json.map((j) => ({ glyphId: j.g, cluster: j.cl, xAdvance: j.ax, yAdvance: j.ay, xOffset: j.dx, yOffset: j.dy })),
          }
          buffer.destroy(); hbFont.destroy(); face.destroy(); blob.destroy()
          notes.push('Tier-3 shaping is in HarfBuzz font units (scale by fontSize/face.upem for px). HarfBuzz does not run bidi — feed single-direction runs.')
        } catch (e) {
          shaping = { available: false, reason: 'HarfBuzz shaping failed: ' + (e instanceof Error ? e.message : String(e)) }
        }
      }
    }

    return { fontAvailable, textMetrics, perGrapheme, shaping, notes }
  }, arg)

  return { enabled: true, engine: engineLabel(), ...out }
}
