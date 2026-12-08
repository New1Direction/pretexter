# Render wrapped text in WebGL via an SDF glyph atlas

**Problem:** You want to draw a wrapped paragraph in WebGL — for a GPU-composited scene, a 3D label, or zoomable text that stays crisp at any scale. WebGL has no `fillText`; you draw textured quads. The robust technique is a Signed Distance Field (SDF) glyph atlas: rasterize each glyph once into a distance texture, then in the fragment shader threshold the sampled distance with `smoothstep` over the screen-space derivative so edges stay sharp under arbitrary scale. Pretext handles the hard part of *where the lines break* and *where each line sits*; this recipe wires that into per-glyph quads.

**The load-bearing caveat up front:** Pretext (and `placeRuns`) give you **line-level extents only** — per-line `text`, `width`, and a positioned `{ x, y, baseline }` per run. They do **not** give per-glyph x-positions. SDF rendering needs an x-offset for every glyph. You must produce those advances yourself, from one of:

- a real shaper (HarfBuzz/WASM, fontkit) — correct for kerning, ligatures, complex scripts, vertical metrics; or
- per-grapheme `measureText` (incremental substring measurement + `Intl.Segmenter`) — same engine Pretext measured with, so it matches Pretext's line widths, but it is **approximate** for kerning/ligatures/complex/bidi.

This recipe uses the second (Canvas-only, no extra deps) path for the advances, which is consistent with Pretext's own canvas-measured line widths. Swap in a shaper if you need true shaping (see "Related").

**Target(s):** WebGL (WebGL1/WebGL2, browser). Uses `@chenglou/pretext` + the toolkit's `makeLayoutBox` for breaking/placement; a Canvas-2D-built SDF atlas; raw WebGL for drawing.

**Minimal correct code:**

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import type { PlacedLayout } from '../../lib/place-runs.ts'

// 1) Wire the high-level box once. It calls prepareWithSegments + layoutWithLines
//    internally and returns positioned runs (one per line) via placeRuns.
const layoutBox = makeLayoutBox({ prepareWithSegments, layoutWithLines })

// The font is the SINGLE source of truth: the same string measures the line
// breaks, the per-glyph advances, AND rasterizes the atlas. A NAMED font only.
const FONT_SIZE = 32 // px — the atlas raster size; scale freely on the GPU afterward.
const FONT_FAMILY = 'Inter'
const FONT = `${FONT_SIZE}px ${FONT_FAMILY}` // canvas shorthand, e.g. '32px Inter'
const LINE_HEIGHT = 40 // px — block-axis step; keep synced with your design.

// ---------------------------------------------------------------------------
// 2) SDF ATLAS (tiny-sdf-style). One single-channel distance texture per glyph,
//    packed into one canvas. We compute the SDF from a Canvas-2D alpha mask with
//    the classic two-pass Euclidean distance transform (Felzenszwalb & Huttenlocher).
// ---------------------------------------------------------------------------

type GlyphCell = {
  // Atlas texture rect (px) of the padded SDF cell.
  sx: number; sy: number; sw: number; sh: number
  // Glyph box relative to the pen origin/baseline (px), used to place the quad.
  left: number; top: number; width: number; height: number
  advance: number // pen advance for this glyph (px)
}

const SDF_PAD = 6        // px of padding around each glyph; also the max distance range.
const SDF_RADIUS = SDF_PAD

// 1D squared-distance transform of one row/column (F&H). `f` holds values, `d`
// receives the transformed distances; v/z are scratch arrays of length n(+1).
function edt1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number) {
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1, k = 0; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dq = q - v[k]
    d[q] = dq * dq + f[v[k]]
  }
}

// Turn an ImageData alpha mask (w x h) into a signed distance buffer in [0,1],
// where 0.5 is the glyph edge. Inside the glyph -> >0.5, outside -> <0.5.
function alphaToSDF(alpha: Uint8ClampedArray, w: number, h: number): Float32Array {
  const INF = 1e20
  const size = w * h
  const gridOuter = new Float64Array(size)
  const gridInner = new Float64Array(size)
  for (let i = 0; i < size; i++) {
    const a = alpha[i] / 255
    gridOuter[i] = a >= 0.5 ? 0 : INF
    gridInner[i] = a >= 0.5 ? INF : 0
  }
  const dim = Math.max(w, h)
  const f = new Float64Array(dim)
  const d = new Float64Array(dim)
  const v = new Int32Array(dim)
  const z = new Float64Array(dim + 1)
  const edt = (grid: Float64Array) => {
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
      edt1d(f, d, v, z, h)
      for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) f[x] = grid[y * w + x]
      edt1d(f, d, v, z, w)
      for (let x = 0; x < w; x++) grid[y * w + x] = d[x]
    }
  }
  edt(gridOuter)
  edt(gridInner)
  const out = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    // Signed distance in px; positive outside. Map to [0,1] with 0.5 = edge.
    const dist = Math.sqrt(gridOuter[i]) - Math.sqrt(gridInner[i])
    out[i] = Math.max(0, Math.min(1, 0.5 - dist / (SDF_RADIUS * 2)))
  }
  return out
}

// Build a single atlas texture + per-glyph cell map for a set of characters.
function buildAtlas(chars: string[]): { canvas: HTMLCanvasElement; cells: Map<string, GlyphCell> } {
  const cell = Math.ceil(FONT_SIZE) + SDF_PAD * 2
  const cols = Math.ceil(Math.sqrt(chars.length))
  const rows = Math.ceil(chars.length / cols)
  const canvas = document.createElement('canvas')
  canvas.width = cols * cell
  canvas.height = rows * cell
  const ctx = canvas.getContext('2d')!
  ctx.font = FONT
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff'

  const cells = new Map<string, GlyphCell>()
  // Glyph rasters share a baseline at ~0.8 * FONT_SIZE from the cell top.
  const baselineInCell = Math.round(FONT_SIZE * 0.8) + SDF_PAD

  chars.forEach((ch, i) => {
    const cx = (i % cols) * cell
    const cy = Math.floor(i / cols) * cell
    const m = ctx.measureText(ch)
    const advance = m.width

    // Rasterize this glyph alone into a scratch the size of one cell.
    const scratch = document.createElement('canvas')
    scratch.width = cell
    scratch.height = cell
    const sctx = scratch.getContext('2d')!
    sctx.font = FONT
    sctx.textBaseline = 'alphabetic'
    sctx.fillStyle = '#fff'
    sctx.fillText(ch, SDF_PAD, baselineInCell)

    const img = sctx.getImageData(0, 0, cell, cell)
    // Extract the alpha channel for the distance transform.
    const alpha = new Uint8ClampedArray(cell * cell)
    for (let p = 0; p < cell * cell; p++) alpha[p] = img.data[p * 4 + 3]
    const sdf = alphaToSDF(alpha, cell, cell)

    // Write SDF (single value -> all RGBA channels, alpha = SDF) into the atlas.
    const out = ctx.createImageData(cell, cell)
    for (let p = 0; p < cell * cell; p++) {
      const v8 = Math.round(sdf[p] * 255)
      out.data[p * 4 + 0] = v8
      out.data[p * 4 + 1] = v8
      out.data[p * 4 + 2] = v8
      out.data[p * 4 + 3] = 255
    }
    ctx.putImageData(out, cx, cy)

    cells.set(ch, {
      sx: cx, sy: cy, sw: cell, sh: cell,
      // Quad placement relative to the pen origin sitting on the baseline:
      left: -SDF_PAD,
      top: -baselineInCell, // cell top is this far ABOVE the baseline
      width: cell,
      height: cell,
      advance,
    })
  })
  return { canvas, cells }
}

// ---------------------------------------------------------------------------
// 3) Per-glyph positions. Pretext placed each LINE; we sub-place glyphs within a
//    line by incremental measureText. Intl.Segmenter gives grapheme clusters so
//    we never split a multi-code-point cluster (emoji, combining marks).
//    NOTE: this is APPROXIMATE — see "Why it's correct".
// ---------------------------------------------------------------------------

type Quad = { ch: string; x: number; y: number } // x,y = pen origin on the baseline

function glyphQuads(layout: PlacedLayout): Quad[] {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const meas = document.createElement('canvas').getContext('2d')!
  meas.font = FONT
  const quads: Quad[] = []
  for (const run of layout.runs) {
    let penX = run.x
    const penY = run.y + run.baseline // baseline of this line
    let consumed = ''
    for (const { segment } of seg.segment(run.text)) {
      // Incremental advance: width(prefix+ch) - width(prefix) absorbs kerning
      // between already-placed text and this cluster as far as canvas reports it.
      const before = meas.measureText(consumed).width
      const after = meas.measureText(consumed + segment).width
      quads.push({ ch: segment, x: penX, y: penY })
      penX = run.x + after
      void before
      consumed += segment
    }
  }
  return quads
}

// ---------------------------------------------------------------------------
// 4) WebGL draw. One instanced/batched quad per glyph, sampling the SDF atlas.
//    Fragment shader does the smoothstep-over-distance edge.
// ---------------------------------------------------------------------------

const VERT = `
attribute vec2 a_pos;   // quad-local 0..1
attribute vec4 a_rect;  // x, y, w, h of the glyph quad in pixels
attribute vec4 a_uv;    // sx, sy, sw, sh in atlas pixels
uniform vec2 u_resolution;
uniform vec2 u_atlasSize;
varying vec2 v_uv;
void main() {
  vec2 px = a_rect.xy + a_pos * a_rect.zw;
  vec2 clip = (px / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0); // flip Y: pixels are top-left origin
  v_uv = (a_uv.xy + a_pos * a_uv.zw) / u_atlasSize;
}`

const FRAG = `
precision mediump float;
uniform sampler2D u_atlas;
uniform vec4 u_color;
varying vec2 v_uv;
void main() {
  // SDF stored so that 0.5 is the glyph edge (>0.5 inside).
  float dist = texture2D(u_atlas, v_uv).a;
  // fwidth = screen-space derivative -> antialiasing width that adapts to scale.
  float aa = fwidth(dist);
  float alpha = smoothstep(0.5 - aa, 0.5 + aa, dist);
  gl_FragColor = vec4(u_color.rgb, u_color.a * alpha);
}`
// WebGL1 needs the derivatives extension for fwidth:
//   gl.getExtension('OES_standard_derivatives') and `#extension GL_OES_standard_derivatives : enable`
//   at the top of FRAG. WebGL2 has fwidth/smoothstep built in (use `#version 300 es`).

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
  return s
}

function renderTextWebGL(
  gl: WebGLRenderingContext,
  text: string,
  boxWidth: number,
  align: { h?: 'left' | 'center' | 'right' | 'justify'; v?: 'top' | 'middle' | 'bottom' } = { h: 'left' },
) {
  // (a) Break + place lines with Pretext (line-level positions).
  const layout = layoutBox({ text, font: FONT, width: boxWidth, lineHeight: LINE_HEIGHT, align })

  // (b) Atlas only the distinct grapheme clusters we will draw.
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const distinct = new Set<string>()
  for (const run of layout.runs) for (const { segment } of seg.segment(run.text)) {
    if (segment.trim() !== '') distinct.add(segment)
  }
  const { canvas: atlasCanvas, cells } = buildAtlas([...distinct])

  // (c) Per-glyph pen positions.
  const quads = glyphQuads(layout).filter(q => cells.has(q.ch))

  // (d) Upload atlas + build attribute buffers (two triangles per glyph).
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  const CORNERS = [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1] // a_pos per vertex
  const pos: number[] = []
  const rect: number[] = []
  const uv: number[] = []
  for (const q of quads) {
    const c = cells.get(q.ch)!
    // Glyph quad in pixels: pen origin (on the baseline) + cell offsets.
    const rx = q.x + c.left
    const ry = q.y + c.top
    for (let v = 0; v < 6; v++) {
      pos.push(CORNERS[v * 2], CORNERS[v * 2 + 1])
      rect.push(rx, ry, c.width, c.height)
      uv.push(c.sx, c.sy, c.sw, c.sh)
    }
  }

  const prog = gl.createProgram()!
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT))
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(prog)
  gl.useProgram(prog)

  const bind = (name: string, data: number[], size: number) => {
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, name)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
  }
  bind('a_pos', pos, 2)
  bind('a_rect', rect, 4)
  bind('a_uv', uv, 4)

  gl.uniform2f(gl.getUniformLocation(prog, 'u_resolution'), gl.canvas.width, gl.canvas.height)
  gl.uniform2f(gl.getUniformLocation(prog, 'u_atlasSize'), atlasCanvas.width, atlasCanvas.height)
  gl.uniform1i(gl.getUniformLocation(prog, 'u_atlas'), 0)
  gl.uniform4f(gl.getUniformLocation(prog, 'u_color'), 0, 0, 0, 1)

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.drawArrays(gl.TRIANGLES, 0, quads.length * 6)
}
```

**Why it's correct:**

- **Pretext owns line breaking + placement; this recipe owns glyphs.** `makeLayoutBox({ prepareWithSegments, layoutWithLines })` (from [`../../lib/layout-box.ts`](../../lib/layout-box.ts)) wraps the two real Pretext primitives and the pure `placeRuns` positioner, returning a `PlacedLayout` whose `runs` carry per-line `{ text, x, y, width, baseline }`. We never re-derive line breaks on the GPU — Pretext already decided them with `Intl.Segmenter` + canvas `measureText` over the cached segment widths.
- **`placeRuns` gives line-level extents, not glyph positions — by design.** [`../../lib/place-runs.ts`](../../lib/place-runs.ts) documents that segment/line widths are canvas advances, and the API reference repeats it: "Segment widths are browser-canvas widths for line breaking, not exact glyph-position data." So step 3 reconstructs per-glyph x with incremental `measureText` on the *same* `FONT`. Because Pretext measured line widths with that identical font + canvas engine, the cumulative per-cluster advances sum to (approximately) Pretext's `run.width`, keeping glyph placement consistent with the chosen wrap.
- **This per-glyph advance path is APPROXIMATE.** Incremental substring `measureText` does not faithfully reproduce kerning across cluster boundaries, ligature substitution, complex-script reordering (Indic/Arabic), or bidi visual order. For LTR Latin/CJK it is visually fine; for anything else, replace `glyphQuads` with a real shaper's advances (HarfBuzz/WASM or fontkit) — only a shaper produces true per-glyph `xAdvance`/`xOffset`. No browser exposes true shaping. See "Related".
- **`Intl.Segmenter` grapheme granularity** ensures we never split a multi-code-point cluster (emoji ZWJ sequences, combining marks) when sub-placing or when choosing which characters to atlas. This matches the segmentation model Pretext itself uses.
- **The SDF is built the tiny-sdf way.** We rasterize each glyph alone on a Canvas 2D context (the only browser path to a glyph alpha mask), take the alpha channel, and run the Felzenszwalb–Huttenlocher two-pass exact Euclidean distance transform (`edt1d`) to get a signed distance, mapped so `0.5` is the glyph edge. `SDF_PAD`/`SDF_RADIUS` set the representable distance range; too small clips the field and breaks AA at large scale.
- **The fragment shader is the SDF core:** sample the distance, take `fwidth(dist)` (the screen-space derivative — how fast distance changes per pixel *at the current scale*), and `smoothstep(0.5 - aa, 0.5 + aa, dist)` to get a crisp, scale-independent antialiased edge. This is exactly why SDF text stays sharp when zoomed: the threshold band adapts to on-screen size. WebGL1 must enable `OES_standard_derivatives` for `fwidth`; WebGL2 has it built in.
- **Pixel-to-clip math:** the vertex shader maps pixel rects to clip space and flips Y (`-clip.y`) because Pretext/`placeRuns` use a top-left origin (`y` down) while WebGL clip space is bottom-left (`y` up). Premultiply-free `SRC_ALPHA, ONE_MINUS_SRC_ALPHA` blending composites the AA edge over the scene.
- **Quad placement is baseline-relative.** `placeRuns` reports `baseline` as the offset from a line's top to the alphabetic baseline, so the pen origin per line is `run.y + run.baseline` — identical to how `renderRunsToCanvas` in [`../../lib/render.ts`](../../lib/render.ts) draws with `textBaseline:'alphabetic'` at `r.y + r.baseline`. Each glyph cell stores its top/left relative to that baseline pen, so quads land where the canvas renderer would have painted.
- **Font discipline (same as every Pretext recipe):** one named `FONT` constant feeds line breaking, advance measurement, *and* atlas rasterization. A different family/weight/size anywhere desyncs advances from the wrap Pretext chose (pitfalls `font-not-synced-to-css`, `lineheight-not-synced`); never use `system-ui`, which resolves differently on canvas vs. render on macOS (`system-ui-unsafe`). Encode any variable-font axis in the font string or it is not modeled (`variable-font-axis-not-in-font-string`).
- **Resize without re-preparing:** on a width change, call `layoutBox(...)` again (it re-runs only `layoutWithLines` over the cached prepared handle inside `makeLayoutBox`); the **atlas is reusable** as long as the font and glyph set are unchanged — only rebuild it when new characters appear. Never re-run `prepareWithSegments` on resize (`rerun-prepare-on-resize`, `prepare-does-horizontal-only`).
- **Empty / runtime edges:** empty text yields zero runs (draw nothing; clamp with `Math.max(1, lineCount)` only if you reserve a line — `empty-string-height-clamp`). The measurement + atlas steps need `Intl.Segmenter` + Canvas 2D `measureText`, so this is browser-only (`missing-intl-segmenter`).

**Grounded in:** [`../../lib/layout-box.ts`](../../lib/layout-box.ts) (`makeLayoutBox` wraps `prepareWithSegments` + `layoutWithLines` → `placeRuns`), [`../../lib/place-runs.ts`](../../lib/place-runs.ts) (`PlacedLayout`/`PositionedRun` line-level `{ x, y, baseline, width }`; the documented note that line widths are canvas advances, not glyph positions), [`../../lib/render.ts`](../../lib/render.ts) (the baseline-pen convention `r.y + r.baseline` mirrored here; this file explicitly defers WebGL/SDF to this recipe), and [`../api.md`](../api.md) ("Segment widths are browser-canvas widths for line breaking, not exact glyph-position data"). SDF technique: tiny-sdf (Canvas alpha mask + F&H distance transform); reference implementations troika-three-text and three.js for production GPU text. True per-glyph shaping (when you outgrow `measureText`): HarfBuzz→WASM (`harfbuzzjs`, font-unit advances scaled by `fontSizePx / face.upem`, fed single-direction runs after UAX#9 bidi) or fontkit (`font.layout(text).positions[].xAdvance`).

**Related:**

- **Pitfalls:** `font-not-synced-to-css`, `lineheight-not-synced`, `system-ui-unsafe`, `variable-font-axis-not-in-font-string`, `rerun-prepare-on-resize`, `prepare-does-horizontal-only`, `prepare-vs-preparewithsegments-misuse`, `empty-string-height-clamp`, `missing-intl-segmenter`.
- **Sibling recipes:** [`svg-typography.md`](./svg-typography.md) (same line-emit pattern for a vector target), [`canvas-editorial.md`](./canvas-editorial.md) (the Canvas-2D renderer this defers from), [`rtl-arabic.md`](./rtl-arabic.md) (why approximate advances break for bidi/complex scripts, and using an independent bidi resolver for run order — the case where you must swap in a real shaper).
