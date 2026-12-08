// GLYPH GALAXY: one essay, repeated until it is about fifty thousand glyphs, drawn as GPU
// instances. Each formation asks pretext for the same text at different line widths (a column,
// a ring of a sphere, a turn of a helix, a span inside a letter) and every glyph flies to its
// new place. A glyph keeps its identity: it is always the n-th letter of the text.
import { boot, fitCanvas, loop, shell, param, ESSAY } from './kit.js';

const FONT_PX = 16;
const FONT = `500 ${FONT_PX}px "Space Grotesk"`;
const LINE_HEIGHT = 22;
const REPEATS = 46;
const ATLAS = { fontPx: 48, cellW: 64, cellH: 80, cols: 16, rows: 6, penX: 8, baseline: 58, first: 32 };
const FLOATS_PER_GLYPH = 9; // position, right, up
const TRANSITION_SECONDS = param('flight', 3.4);
const AUTO_CYCLE_SECONDS = param('cycle', 9);
const FOV = 0.82;

const P = await boot();
const metric = shell('Fifty thousand glyphs. One layout engine.', 'Showpiece 01 · Glyph Galaxy · layoutNextLine × WebGL2 instancing',
  'The same essay is re-typeset for every shape. Drag to orbit, scroll to zoom, or pick a formation.');
const canvas = document.getElementById('stage');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
const view = fitCanvas(canvas, () => gl.viewport(0, 0, canvas.width, canvas.height));
gl.viewport(0, 0, canvas.width, canvas.height);

const TEXT = ESSAY.repeat(REPEATS);
const prepared = P.prepareWithSegments(TEXT, FONT);
const glyphCodes = Array.from(TEXT).filter((ch) => ch !== ' ').map((ch) => ch.charCodeAt(0));
const GLYPHS = glyphCodes.length;
const NATURAL_WIDTH = P.measureNaturalWidth(prepared);

// ---------- atlas and advances ----------
function buildAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS.cellW * ATLAS.cols;
  atlas.height = ATLAS.cellH * ATLAS.rows;
  const ctx = atlas.getContext('2d');
  ctx.font = `500 ${ATLAS.fontPx}px "Space Grotesk"`;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const advances = new Float32Array(128);
  for (let code = ATLAS.first; code < 128; code++) {
    const cell = code - ATLAS.first;
    const ch = String.fromCharCode(code);
    ctx.fillText(ch, (cell % ATLAS.cols) * ATLAS.cellW + ATLAS.penX, Math.floor(cell / ATLAS.cols) * ATLAS.cellH + ATLAS.baseline);
    advances[code] = ctx.measureText(ch).width * (FONT_PX / ATLAS.fontPx);
  }
  return { atlas, advances };
}
const { atlas, advances } = buildAtlas();

// ---------- formations ----------
// A formation is a function that walks the text line by line. For each line it gives pretext a
// width and a mapper from "distance along the line" to a place and orientation in space.
function createWriter() {
  const data = new Float32Array(GLYPHS * FLOATS_PER_GLYPH);
  let glyph = 0;
  let cursor = { segmentIndex: 0, graphemeIndex: 0 };
  let lines = 0;
  const out = { p: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0] };
  return {
    /** Lays the next line into `width`; false when the text has run out. */
    line(width, mapper) {
      const line = P.layoutNextLine(prepared, width, cursor);
      if (!line) return false;
      cursor = line.end;
      lines++;
      let x = 0;
      for (const ch of line.text) {
        const code = ch.charCodeAt(0);
        if (ch !== ' ' && glyph < GLYPHS) {
          mapper(x, out);
          data.set(out.p, glyph * FLOATS_PER_GLYPH);
          data.set(out.r, glyph * FLOATS_PER_GLYPH + 3);
          data.set(out.u, glyph * FLOATS_PER_GLYPH + 6);
          glyph++;
        }
        x += advances[code] || FONT_PX * 0.5;
      }
      return true;
    },
    /** Glyphs the shape had no room for drift in a dust shell around it. */
    finish(radius) {
      for (; glyph < GLYPHS; glyph++) {
        const a = Math.random() * Math.PI * 2;
        const z = Math.random() * 2 - 1;
        const s = Math.sqrt(1 - z * z);
        const d = radius * (1.5 + Math.random() * 0.9);
        data.set([d * s * Math.cos(a), d * z, d * s * Math.sin(a), Math.cos(a), 0, -Math.sin(a), 0, 1, 0], glyph * FLOATS_PER_GLYPH);
      }
      return { data, lines, radius };
    },
  };
}

function page() {
  const columnWidth = 520;
  const gap = 46;
  const total = P.layout(prepared, columnWidth, LINE_HEIGHT).lineCount;
  const aspect = view.w / view.h;
  const columns = Math.max(2, Math.round(Math.sqrt((total * LINE_HEIGHT * aspect) / (columnWidth + gap))));
  const rows = Math.ceil(total / columns);
  const width = columns * (columnWidth + gap) - gap;
  const height = rows * LINE_HEIGHT;
  const writer = createWriter();
  for (let i = 0; ; i++) {
    const x0 = Math.floor(i / rows) * (columnWidth + gap) - width / 2;
    const y = height / 2 - (i % rows) * LINE_HEIGHT;
    if (!writer.line(columnWidth, (x, o) => { o.p = [x0 + x, y, 0]; o.r = [1, 0, 0]; o.u = [0, 1, 0]; })) break;
  }
  return { ...writer.finish(Math.max(width / aspect, height) / 2), pitch: 0, spin: false };
}

function sphere() {
  // Radius chosen so the sphere's surface holds the whole text.
  const radius = Math.sqrt((NATURAL_WIDTH * LINE_HEIGHT * 1.12) / (4 * Math.PI));
  const writer = createWriter();
  for (let phi = 0.16; phi < Math.PI - 0.16; phi += LINE_HEIGHT / radius) {
    const ring = radius * Math.sin(phi);
    const offset = phi * 7.3;
    const more = writer.line(2 * Math.PI * ring * 0.985, (x, o) => {
      const theta = offset - x / ring;
      const [sinT, cosT] = [Math.sin(theta), Math.cos(theta)];
      o.p = [ring * cosT, radius * Math.cos(phi), ring * sinT];
      o.r = [sinT, 0, -cosT];
      o.u = [-Math.cos(phi) * cosT, Math.sin(phi), -Math.cos(phi) * sinT];
    });
    if (!more) break;
  }
  return { ...writer.finish(radius), pitch: 0.22, spin: true };
}

function helix() {
  const radius = 560;
  const turn = 2 * Math.PI * radius;
  const pitch = LINE_HEIGHT * 1.3;
  const turns = Math.ceil(NATURAL_WIDTH / turn) + 1;
  const height = turns * pitch;
  const writer = createWriter();
  for (let i = 0; i < turns; i++) {
    const more = writer.line(turn, (x, o) => {
      const theta = -x / radius;
      const breathe = radius * (1 + 0.16 * Math.sin((i + x / turn) * 0.22));
      o.p = [breathe * Math.cos(theta), height / 2 - (i + x / turn) * pitch, breathe * Math.sin(theta)];
      o.r = [Math.sin(theta), 0, -Math.cos(theta)];
      o.u = [0, 1, 0];
    });
    if (!more) break;
  }
  return { ...writer.finish(height / 2), pitch: 0.12, spin: true };
}

function gaussian() {
  return (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.87;
}

function galaxy() {
  const lineWidth = 760;
  const total = P.layout(prepared, lineWidth, LINE_HEIGHT).lineCount;
  const arms = 4;
  const reach = 3300;
  const writer = createWriter();
  for (let i = 0; i < total; i++) {
    const along = Math.pow((Math.floor(i / arms) + Math.random()) / (total / arms), 0.72);
    const r = 260 + reach * along + gaussian() * 240 * (0.3 + along);
    const theta = (i % arms) * ((Math.PI * 2) / arms) + along * 4.6 + gaussian() * 0.1;
    const y = gaussian() * 260 * (1 - along * 0.75);
    const [sinT, cosT] = [Math.sin(theta), Math.cos(theta)];
    const more = writer.line(lineWidth, (x, o) => {
      const d = x - lineWidth / 2;
      // The line bends with the arm it rides on.
      const bend = theta + d / (r + 600);
      o.p = [r * Math.cos(bend), y, r * Math.sin(bend)];
      o.r = [-Math.sin(bend), 0, Math.cos(bend)];
      o.u = [-cosT * 0.2, 1, -sinT * 0.2];
    });
    if (!more) break;
  }
  return { ...writer.finish(reach * 0.62), pitch: 0.8, spin: true, gain: 2.4 };
}

function wordShape(word) {
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  const face = '800 300px Syne';
  mctx.font = face;
  mask.width = Math.ceil(mctx.measureText(word).width) + 40;
  mask.height = 340;
  mctx.font = face;
  mctx.fillStyle = '#fff';
  mctx.textBaseline = 'alphabetic';
  mctx.fillText(word, 20, 270);
  const pixels = mctx.getImageData(0, 0, mask.width, mask.height).data;
  const filled = (x, y) => pixels[(y * mask.width + x) * 4 + 3] > 128;
  let area = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 128) area++;
  // World units per mask pixel, so the letters hold the whole text.
  const scale = Math.sqrt((NATURAL_WIDTH * LINE_HEIGHT * 1.18) / area);
  const writer = createWriter();
  const rows = Math.floor((mask.height * scale) / LINE_HEIGHT);
  let more = true;
  for (let row = 0; row < rows && more; row++) {
    const my = Math.min(mask.height - 1, Math.round(((row + 0.5) * LINE_HEIGHT) / scale));
    let start = -1;
    for (let mx = 0; mx <= mask.width && more; mx++) {
      const inside = mx < mask.width && filled(mx, my);
      if (inside && start < 0) start = mx;
      if (!inside && start >= 0) {
        const width = (mx - start) * scale - 10;
        const x0 = (start - mask.width / 2) * scale + 5;
        const y = (mask.height * scale) / 2 - row * LINE_HEIGHT;
        if (width > 70) more = writer.line(width, (x, o) => { o.p = [x0 + x, y, 0]; o.r = [1, 0, 0]; o.u = [0, 1, 0]; });
        start = -1;
      }
    }
  }
  return { ...writer.finish((mask.width * scale) / 2 / (view.w / view.h)), pitch: 0, spin: false, gain: 1.7 };
}

const FORMATIONS = [
  { key: 'page', label: 'Page', build: page },
  { key: 'sphere', label: 'Sphere', build: sphere },
  { key: 'word', label: 'Word', build: () => wordShape('PRETEXT') },
  { key: 'helix', label: 'Helix', build: helix },
  { key: 'galaxy', label: 'Galaxy', build: galaxy },
];

// ---------- WebGL ----------
const VERTEX = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aP0; layout(location=2) in vec3 aR0; layout(location=3) in vec3 aU0;
layout(location=4) in vec3 aP1; layout(location=5) in vec3 aR1; layout(location=6) in vec3 aU1;
layout(location=7) in vec4 aInfo; // atlas cell, seed, tint, order in the text
uniform mat4 uVP; uniform vec3 uEye; uniform float uT, uTime, uSwirl, uGain;
uniform vec2 uCell, uOrigin, uGrid;
out vec2 vUv; out float vTint, vLight;
void main() {
  float t = clamp(uT * 1.7 - (aInfo.w * 0.55 + aInfo.y * 0.15), 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  vec3 p = mix(aP0, aP1, t);
  vec3 r = normalize(mix(aR0, aR1, t) + 1e-4);
  vec3 u = normalize(mix(aU0, aU1, t) + 1e-4);
  float fly = sin(3.14159 * t);
  p += vec3(sin(aInfo.y * 91.0 + uTime * 1.3), cos(aInfo.y * 57.0 + uTime * 1.1), sin(aInfo.y * 33.0 - uTime)) * fly * uSwirl;
  vec2 q = aCorner * uCell - uOrigin;
  vec3 world = p + r * q.x + u * q.y;
  gl_Position = uVP * vec4(world, 1.0);
  float facing = dot(normalize(cross(r, u)), normalize(uEye - p));
  vLight = (mix(0.2, 1.0, smoothstep(-0.15, 0.25, abs(facing) * sign(facing + 0.6))) + fly * 0.9) * uGain;
  vTint = aInfo.z;
  float col = mod(aInfo.x, uGrid.x), row = floor(aInfo.x / uGrid.x);
  vUv = (vec2(col, row) + vec2(aCorner.x, 1.0 - aCorner.y)) / uGrid;
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D uAtlas;
in vec2 vUv; in float vTint, vLight;
out vec4 color;
void main() {
  float a = texture(uAtlas, vUv).a;
  vec3 ink = mix(vec3(0.96, 0.95, 0.93), vec3(1.0, 0.16, 0.08), step(0.5, vTint));
  ink = mix(ink, vec3(0.0, 0.94, 1.0), step(1.5, vTint));
  float light = min(vLight, 2.6);
  color = vec4(ink * a * light, a * min(light, 1.0));
}`;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}
const program = gl.createProgram();
gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
gl.useProgram(program);
const uniform = (name) => gl.getUniformLocation(program, name);

function instanced(location, buffer, size, stride, offset) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
  gl.vertexAttribDivisor(location, 1);
}
const corners = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, corners);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

const fromBuffer = gl.createBuffer();
const toBuffer = gl.createBuffer();
for (const [buffer, base] of [[fromBuffer, 1], [toBuffer, 4]]) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, GLYPHS * FLOATS_PER_GLYPH * 4, gl.DYNAMIC_DRAW);
  instanced(base, buffer, 3, FLOATS_PER_GLYPH, 0);
  instanced(base + 1, buffer, 3, FLOATS_PER_GLYPH, 3);
  instanced(base + 2, buffer, 3, FLOATS_PER_GLYPH, 6);
}

// Every 23rd word is vermilion and every 61st cyan, so the eye can follow words through a flight.
const info = new Float32Array(GLYPHS * 4);
{
  let glyph = 0;
  TEXT.split(' ').forEach((word, wordIndex) => {
    const tint = wordIndex % 61 === 60 ? 2 : wordIndex % 23 === 22 ? 1 : 0;
    for (let i = 0; i < word.length; i++, glyph++) {
      info.set([glyphCodes[glyph] - ATLAS.first, Math.random(), tint, glyph / GLYPHS], glyph * 4);
    }
  });
}
const infoBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, infoBuffer);
gl.bufferData(gl.ARRAY_BUFFER, info, gl.STATIC_DRAW);
instanced(7, infoBuffer, 4, 4, 0);

const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
gl.generateMipmap(gl.TEXTURE_2D);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

const worldPerAtlasPx = FONT_PX / ATLAS.fontPx;
gl.uniform2f(uniform('uCell'), ATLAS.cellW * worldPerAtlasPx, ATLAS.cellH * worldPerAtlasPx);
gl.uniform2f(uniform('uOrigin'), ATLAS.penX * worldPerAtlasPx, (ATLAS.cellH - ATLAS.baseline) * worldPerAtlasPx);
gl.uniform2f(uniform('uGrid'), ATLAS.cols, ATLAS.rows);
gl.enable(gl.BLEND);
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
gl.clearColor(0.016, 0.016, 0.024, 1);

// ---------- state ----------
const camera = { yaw: 0, pitch: 0, distance: 6000, zoom: 1, dragYaw: 0, dragPitch: 0 };
const state = { index: -1, current: null, startedAt: -100, lastSwitch: 0, manualUntil: 0, radius: 3000, pitch: 0, spin: false };
let targets = null;

function show(index, now) {
  const formation = FORMATIONS[index];
  const started = performance.now();
  const built = formation.build();
  const ms = performance.now() - started;
  gl.bindBuffer(gl.ARRAY_BUFFER, fromBuffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, targets || built.data);
  gl.bindBuffer(gl.ARRAY_BUFFER, toBuffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, built.data);
  targets = built.data;
  Object.assign(state, { index, startedAt: now, lastSwitch: now, radius: built.radius, pitch: built.pitch, spin: built.spin, gain: built.gain || 1 });
  metric.textContent = `${GLYPHS.toLocaleString()} glyphs · ${built.lines.toLocaleString()} lines typeset as "${formation.label}" in ${ms.toFixed(1)} ms · pretext ${P.upstreamVersion || ''}`;
  document.querySelectorAll('#dock button[data-formation]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.formation) === index));
  });
}

const dock = document.getElementById('dock');
dock.innerHTML = FORMATIONS.map((f, i) => `<button type="button" data-formation="${i}">${f.label}</button>`).join('')
  + '<span class="tag">H hides the interface</span>';
let clock = 0;
dock.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-formation]');
  if (!button) return;
  state.manualUntil = clock + 30;
  show(Number(button.dataset.formation), clock);
});

let dragging = null;
canvas.addEventListener('pointerdown', (event) => { dragging = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointerup', () => { dragging = null; });
canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  camera.dragYaw += (event.clientX - dragging.x) * 0.005;
  camera.dragPitch = Math.max(-1.2, Math.min(1.2, camera.dragPitch + (event.clientY - dragging.y) * 0.004));
  dragging = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  camera.zoom = Math.max(0.12, Math.min(3, camera.zoom * Math.exp(event.deltaY * 0.0012)));
}, { passive: false });

function viewProjection(eye, aspect, near, far) {
  // Looks at the origin with +Y up; returns a column-major projection * view matrix.
  const f = eye.map((v) => -v);
  const fl = Math.hypot(...f);
  const z = f.map((v) => -v / fl);
  const xRaw = [z[2], 0, -z[0]];
  const xl = Math.hypot(...xRaw) || 1;
  const x = xRaw.map((v) => v / xl);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const dot = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  const viewM = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, dot(x), dot(y), dot(z), 1];
  const s = 1 / Math.tan(FOV / 2);
  const proj = [s / aspect, 0, 0, 0, 0, s, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = proj[r] * viewM[c * 4] + proj[4 + r] * viewM[c * 4 + 1] + proj[8 + r] * viewM[c * 4 + 2] + proj[12 + r] * viewM[c * 4 + 3];
  }
  return out;
}

const startAt = Number(new URLSearchParams(location.search).get('formation') || 0);
loop((seconds, dt) => {
  clock = seconds;
  if (state.index < 0) {
    show(startAt % FORMATIONS.length, seconds - TRANSITION_SECONDS);
    state.lastSwitch = seconds;
    camera.distance = (state.radius / Math.tan(FOV / 2)) * 1.3;
  }
  if (seconds > state.manualUntil && seconds - state.lastSwitch > AUTO_CYCLE_SECONDS && !new URLSearchParams(location.search).has('t')) {
    show((state.index + 1) % FORMATIONS.length, seconds);
  }
  const progress = Math.min(1, (seconds - state.startedAt) / TRANSITION_SECONDS);
  const ease = 1 - Math.exp(-dt * 2.2);
  const fit = (state.radius / Math.tan(FOV / 2)) * 1.3;
  camera.distance += (fit - camera.distance) * ease;
  camera.pitch += (state.pitch - camera.pitch) * ease;
  camera.yaw = state.spin ? camera.yaw + dt * 0.16 : camera.yaw + (Math.sin(seconds * 0.35) * 0.22 - camera.yaw) * ease;
  const yaw = camera.yaw + camera.dragYaw;
  const pitch = Math.max(-1.45, Math.min(1.45, camera.pitch + camera.dragPitch));
  const d = camera.distance * camera.zoom;
  const eye = [d * Math.sin(yaw) * Math.cos(pitch), d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch)];

  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniformMatrix4fv(uniform('uVP'), false, viewProjection(eye, view.w / view.h, d * 0.02, d * 6));
  gl.uniform3fv(uniform('uEye'), eye);
  gl.uniform1f(uniform('uT'), progress);
  gl.uniform1f(uniform('uTime'), seconds);
  gl.uniform1f(uniform('uSwirl'), state.radius * 0.28);
  state.shownGain = (state.shownGain || 1) + (state.gain - (state.shownGain || 1)) * ease;
  gl.uniform1f(uniform('uGain'), state.shownGain);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, GLYPHS);
});
