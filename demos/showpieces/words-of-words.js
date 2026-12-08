// WORDS OF WORDS: a giant word whose letters are set in running prose, on a page whose empty
// space is set in prose too. Each word is a signed distance field; morphing two fields changes
// the width of every line span, and pretext re-flows both streams of text every frame.
import { boot, fitCanvas, loop, shell, ESSAY } from './kit.js';

const GRID_W = 480; // resolution of the distance fields
const LINE_HEIGHT = 15;
const INSIDE_FONT = '700 12.5px "Space Grotesk"';
const OUTSIDE_FONT = '400 12.5px "Space Grotesk"';
const MIN_SPAN = 22;
const SPAN_GAP = 7; // breathing room between letter text and page text
const MORPH_SECONDS = 1.1;
const HOLD_SECONDS = 3.2;
const CURSOR_RADIUS = 0.085; // share of the stage width
const MAX_WORD_SPACING = 7;
const WORDS = ['PRETEXT', 'LIQUID', 'TYPE', 'NO DOM', '60 FPS', 'WORDS'];
const FAR = 1e3;
const MAX_STRETCH = 3.2;

const P = await boot();
const metric = shell('Words made of words.', 'Showpiece 02 · Words of Words · signed distance fields × two live text streams',
  'Type anything. Every letter is filled with prose and so is the space around it. Move the cursor to melt a hole.');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const fields = new Map();
const view = fitCanvas(canvas, () => { fields.clear(); });

const inside = P.prepareWithSegments(ESSAY.repeat(8), INSIDE_FONT);
const outside = P.prepareWithSegments(ESSAY.repeat(14), OUTSIDE_FONT);
const canSpaceWords = 'wordSpacing' in ctx;

// ---------- distance fields ----------
function gridHeight() {
  return Math.round((GRID_W * view.h) / view.w);
}

/** Signed distance (grid cells, negative inside) to the outline of `word` drawn across the stage. */
function fieldFor(word) {
  if (fields.has(word)) return fields.get(word);
  const gh = gridHeight();
  const mask = document.createElement('canvas');
  mask.width = GRID_W;
  mask.height = gh;
  const m = mask.getContext('2d', { willReadFrequently: true });
  let px = gh * 0.72;
  m.font = `700 ${px}px "Space Grotesk"`;
  px *= Math.min(1, (GRID_W * 0.95) / m.measureText(word).width);
  m.font = `700 ${px}px "Space Grotesk"`;
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.fillStyle = '#fff';
  // Wide words would come out short, so the letters are stretched into tall poster capitals.
  const stretch = Math.min(MAX_STRETCH, (gh * 0.6) / (px * 0.72));
  m.translate(GRID_W / 2, gh * 0.6);
  m.scale(1, stretch);
  m.fillText(word, 0, px * 0.04);
  const alpha = m.getImageData(0, 0, GRID_W, gh).data;
  const isInside = new Uint8Array(GRID_W * gh);
  for (let i = 0; i < isInside.length; i++) isInside[i] = alpha[i * 4 + 3] > 127 ? 1 : 0;
  const toOutside = chamfer(isInside, gh, 0); // for cells inside: distance to the nearest outside cell
  const toInside = chamfer(isInside, gh, 1);
  const field = new Float32Array(GRID_W * gh);
  for (let i = 0; i < field.length; i++) field[i] = isInside[i] ? -toOutside[i] + 0.5 : toInside[i] - 0.5;
  fields.set(word, field);
  return field;
}

/** Two-pass chamfer distance from every cell to the nearest cell whose mask equals `target`. */
function chamfer(mask, gh, target) {
  const d = new Float32Array(mask.length);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] === target ? 0 : FAR;
  const D1 = 1;
  const D2 = Math.SQRT2;
  for (let y = 0; y < gh; y++) for (let x = 0; x < GRID_W; x++) {
    const i = y * GRID_W + x;
    if (x > 0) d[i] = Math.min(d[i], d[i - 1] + D1);
    if (y > 0) {
      d[i] = Math.min(d[i], d[i - GRID_W] + D1);
      if (x > 0) d[i] = Math.min(d[i], d[i - GRID_W - 1] + D2);
      if (x < GRID_W - 1) d[i] = Math.min(d[i], d[i - GRID_W + 1] + D2);
    }
  }
  for (let y = gh - 1; y >= 0; y--) for (let x = GRID_W - 1; x >= 0; x--) {
    const i = y * GRID_W + x;
    if (x < GRID_W - 1) d[i] = Math.min(d[i], d[i + 1] + D1);
    if (y < gh - 1) {
      d[i] = Math.min(d[i], d[i + GRID_W] + D1);
      if (x < GRID_W - 1) d[i] = Math.min(d[i], d[i + GRID_W + 1] + D2);
      if (x > 0) d[i] = Math.min(d[i], d[i + GRID_W - 1] + D2);
    }
  }
  return d;
}

// ---------- state ----------
const state = { from: WORDS[0], to: WORDS[0], startedAt: -10, cycle: true, clock: false, invert: false, index: 0 };
const pointer = { x: -1, y: -1, strength: 0, target: 0 };
let now = 0;

function morphTo(word) {
  const clean = word.toUpperCase().slice(0, 12) || ' ';
  if (clean === state.to) return;
  state.from = state.to;
  state.to = clean;
  state.startedAt = now;
}

const dock = document.getElementById('dock');
dock.innerHTML = `<input type="text" id="word" maxlength="12" placeholder="type a word" aria-label="Word to typeset" />
  <button type="button" id="cycle" aria-pressed="true">Cycle</button>
  <button type="button" id="clock" aria-pressed="false">Clock</button>
  <button type="button" id="invert" aria-pressed="false">Invert</button>`;
const press = (id, on) => document.getElementById(id).setAttribute('aria-pressed', String(on));
document.getElementById('word').addEventListener('input', (event) => {
  state.cycle = state.clock = false;
  press('cycle', false); press('clock', false);
  morphTo(event.target.value);
});
document.getElementById('cycle').addEventListener('click', () => { state.cycle = !state.cycle; state.clock = false; press('cycle', state.cycle); press('clock', false); });
document.getElementById('clock').addEventListener('click', () => { state.clock = !state.clock; state.cycle = false; press('clock', state.clock); press('cycle', false); });
document.getElementById('invert').addEventListener('click', () => { state.invert = !state.invert; press('invert', state.invert); });
canvas.addEventListener('pointermove', (event) => { pointer.x = event.clientX; pointer.y = event.clientY; pointer.target = 1; });
canvas.addEventListener('pointerleave', () => { pointer.target = 0; });

// ---------- per-frame layout ----------
/** The blended field along one grid row, with the cursor's hole melted in. */
function sampleRow(a, b, mix, gy, row, gh) {
  const y0 = Math.max(0, Math.min(gh - 1, Math.floor(gy)));
  const y1 = Math.min(gh - 1, y0 + 1);
  const fy = gy - y0;
  const cx = (pointer.x / view.w) * GRID_W;
  const cy = (pointer.y / view.h) * gh;
  const radius = CURSOR_RADIUS * GRID_W * pointer.strength;
  for (let x = 0; x < GRID_W; x++) {
    const da = a[y0 * GRID_W + x] * (1 - fy) + a[y1 * GRID_W + x] * fy;
    const db = b[y0 * GRID_W + x] * (1 - fy) + b[y1 * GRID_W + x] * fy;
    let d = da + (db - da) * mix;
    if (radius > 1) {
      // Subtract a soft disc: inside the disc the cell counts as outside the letters.
      const hole = radius - Math.hypot(x - cx, gy - cy);
      const k = 6;
      const h = Math.max(0, Math.min(1, 0.5 + (hole - d) / (2 * k)));
      d = d + (hole - d) * h + k * h * (1 - h);
    }
    row[x] = d;
  }
}

/** Splits a row into [x0, x1, isInside] spans in stage pixels, at the field's zero crossings. */
function spansOf(row) {
  const spans = [];
  const scale = view.w / GRID_W;
  let start = 0;
  let wasInside = row[0] < 0;
  for (let x = 1; x <= GRID_W; x++) {
    const isIn = x < GRID_W ? row[x] < 0 : !wasInside;
    if (isIn === wasInside) continue;
    const edge = x < GRID_W ? x - 1 + row[x - 1] / (row[x - 1] - row[x]) : GRID_W;
    spans.push([start * scale, edge * scale, wasInside]);
    start = edge;
    wasInside = isIn;
  }
  return spans;
}

function drawLine(line, x, width, justify) {
  if (justify && canSpaceWords) {
    const gaps = (line.text.match(/ /g) || []).length;
    const extra = gaps > 0 ? (width - line.width) / gaps : 0;
    ctx.wordSpacing = `${Math.max(0, Math.min(MAX_WORD_SPACING, extra)).toFixed(2)}px`;
  }
  ctx.fillText(line.text, x, 0);
}

const rowBuffer = new Float32Array(GRID_W);
loop((seconds) => {
  now = seconds;
  if (state.clock) morphTo(new Date().toTimeString().slice(0, 8));
  else if (state.cycle && seconds - state.startedAt > MORPH_SECONDS + HOLD_SECONDS) {
    state.index = (state.index + 1) % WORDS.length;
    morphTo(WORDS[state.index]);
  }
  pointer.strength += (pointer.target - pointer.strength) * 0.12;

  const gh = gridHeight();
  const a = fieldFor(state.from);
  const b = fieldFor(state.to);
  const linear = Math.min(1, (seconds - state.startedAt) / MORPH_SECONDS);
  const mix = linear * linear * (3 - 2 * linear);
  const heat = Math.sin(Math.PI * linear); // 0 at rest, 1 mid-morph

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = state.invert ? '#f4f1ea' : '#040406';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.textBaseline = 'alphabetic';

  const started = performance.now();
  let cursorIn = { segmentIndex: 0, graphemeIndex: 0 };
  let cursorOut = { segmentIndex: 0, graphemeIndex: 0 };
  let spansDrawn = 0;
  const letterInk = state.invert ? '#09090d' : '#f5f3ed';
  const hot = `rgb(255, ${Math.round(243 - heat * 201)}, ${Math.round(237 - heat * 217)})`;
  const pageInk = state.invert ? 'rgba(9,9,13,0.22)' : 'rgba(245,243,237,0.17)';

  for (let y = LINE_HEIGHT; y < view.h + LINE_HEIGHT; y += LINE_HEIGHT) {
    sampleRow(a, b, mix, ((y - LINE_HEIGHT * 0.35) / view.h) * gh, rowBuffer, gh);
    for (const [x0, x1, isIn] of spansOf(rowBuffer)) {
      const width = x1 - x0 - SPAN_GAP;
      if (width < MIN_SPAN) continue;
      const prepared = isIn ? inside : outside;
      const line = P.layoutNextLine(prepared, width, isIn ? cursorIn : cursorOut);
      if (!line) continue;
      if (isIn) cursorIn = line.end; else cursorOut = line.end;
      ctx.font = isIn ? INSIDE_FONT : OUTSIDE_FONT;
      ctx.fillStyle = isIn ? (heat > 0.02 && !state.invert ? hot : letterInk) : pageInk;
      ctx.setTransform(view.dpr, 0, 0, view.dpr, (x0 + SPAN_GAP / 2) * view.dpr, y * view.dpr);
      drawLine(line, 0, width, true);
      spansDrawn++;
    }
  }
  if (canSpaceWords) ctx.wordSpacing = '0px';
  const ms = performance.now() - started;
  metric.textContent = `"${state.to}" · ${spansDrawn} line spans re-flowed in ${ms.toFixed(2)} ms · two text streams, one cursor each`;
});
