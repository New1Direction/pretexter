// BODY TEXT: a figure set in type. The figure is a field on a coarse grid (negative inside):
// either a built-in dancer made of capsules, or you, cut out of the webcam picture by comparing
// it with an empty shot of the room. Each row of the field is split into spans and pretext sets
// one stream of text inside the body and another around it, every frame.
import { boot, fitCanvas, loop, shell, param, ESSAY } from './kit.js';

const GRID_W = 192;
const LINE_HEIGHT = 15;
const BODY_FONT = '700 12.5px "Space Grotesk"';
const ROOM_FONT = '400 12.5px "Space Grotesk"';
const MIN_SPAN = 20;
const SPAN_GAP = 6;
const MAX_WORD_SPACING = 6;
const DIFFERENCE_THRESHOLD = 38; // 0..255 colour distance that counts as "not the empty room"
const MASK_SMOOTHING = 0.45; // how much of the last frame's mask is kept
const COUNTDOWN_SECONDS = 3;
const TRAIL_DECAY = 0.9;
const BPM = param('bpm', 59.2); // the dancer bounces once a beat

const P = await boot();
const metric = shell('Body Text.', 'Showpiece 05 · Body Text · a moving silhouette typeset in two streams',
  'A dancer made of prose. Turn the camera on, step out of frame for three seconds, then step back in: the paragraph becomes you.');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const view = fitCanvas(canvas, () => resizeGrid());
const body = P.prepareWithSegments(ESSAY.repeat(8), BODY_FONT);
const room = P.prepareWithSegments(ESSAY.repeat(14), ROOM_FONT);
const canSpaceWords = 'wordSpacing' in ctx;

let gridH = 108;
let field = new Float32Array(GRID_W * gridH);
let trail = new Float32Array(GRID_W * gridH);
function resizeGrid() {
  gridH = Math.max(40, Math.round((GRID_W * view.h) / view.w));
  field = new Float32Array(GRID_W * gridH);
  trail = new Float32Array(GRID_W * gridH);
  camera.background = null;
}

// ---------- the built-in dancer ----------
function capsule(px, py, ax, ay, bx, by, radius) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby || 1)));
  return Math.hypot(px - ax - abx * t, py - ay - aby * t) - radius;
}

/** The dancer's bones for this moment, in units of the figure's height, centred on the hips. */
function dancerPose(seconds) {
  const beat = seconds * Math.PI * (BPM / 60);
  const sway = Math.sin(beat * 0.5) * 0.07;
  const bounce = Math.abs(Math.sin(beat)) * 0.03;
  const hip = [sway, 0.08 - bounce];
  const neck = [sway * 1.6 + Math.sin(beat * 0.5 + 1) * 0.03, -0.3 - bounce];
  const head = [neck[0] + Math.sin(beat * 0.5) * 0.02, neck[1] - 0.105];
  const limb = (from, angle1, len1, angle2, len2) => {
    const mid = [from[0] + Math.sin(angle1) * len1, from[1] + Math.cos(angle1) * len1];
    return [mid, [mid[0] + Math.sin(angle2) * len2, mid[1] + Math.cos(angle2) * len2]];
  };
  const shoulderL = [neck[0] - 0.1, neck[1] + 0.04];
  const shoulderR = [neck[0] + 0.1, neck[1] + 0.04];
  const [elbowL, handL] = limb(shoulderL, -1.9 + Math.sin(beat) * 0.9, 0.17, -2.6 + Math.sin(beat + 1.2) * 1.1, 0.16);
  const [elbowR, handR] = limb(shoulderR, 1.9 + Math.sin(beat + 2) * 0.9, 0.17, 2.6 + Math.sin(beat * 0.5 + 0.4) * 1.3, 0.16);
  const [kneeL, footL] = limb([hip[0] - 0.055, hip[1]], -0.25 + Math.sin(beat) * 0.35, 0.21, -0.05 + Math.max(0, Math.sin(beat)) * 0.7, 0.2);
  const [kneeR, footR] = limb([hip[0] + 0.055, hip[1]], 0.25 + Math.sin(beat + Math.PI) * 0.35, 0.21, 0.05 - Math.max(0, Math.sin(beat + Math.PI)) * 0.7, 0.2);
  return {
    head, headRadius: 0.07,
    bones: [
      [neck, hip, 0.085], [shoulderL, shoulderR, 0.05],
      [shoulderL, elbowL, 0.036], [elbowL, handL, 0.03], [shoulderR, elbowR, 0.036], [elbowR, handR, 0.03],
      [[hip[0] - 0.055, hip[1]], kneeL, 0.05], [kneeL, footL, 0.04], [[hip[0] + 0.055, hip[1]], kneeR, 0.05], [kneeR, footR, 0.04],
    ],
  };
}

function dancerField(seconds) {
  const pose = dancerPose(seconds);
  const unit = gridH * 0.86; // the figure's height in grid cells
  const cx = GRID_W * (0.5 + Math.sin(seconds * 0.4) * 0.12);
  const cy = gridH * 0.56;
  for (let y = 0; y < gridH; y++) {
    const py = (y - cy) / unit;
    for (let x = 0; x < GRID_W; x++) {
      const px = (x - cx) / unit;
      let d = Math.hypot(px - pose.head[0], py - pose.head[1]) - pose.headRadius;
      for (const [a, b, r] of pose.bones) d = Math.min(d, capsule(px, py, a[0], a[1], b[0], b[1], r));
      field[y * GRID_W + x] = d * unit;
    }
  }
}

// ---------- the camera ----------
const camera = { video: null, on: false, background: null, mask: null, countdownEnds: 0, scratch: document.createElement('canvas') };
const scratch = camera.scratch.getContext('2d', { willReadFrequently: true });
resizeGrid();

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360, facingMode: 'user' }, audio: false });
  camera.video = document.createElement('video');
  camera.video.srcObject = stream;
  camera.video.muted = true;
  camera.video.playsInline = true;
  await camera.video.play();
  camera.on = true;
  captureSoon();
}

function captureSoon() {
  camera.background = null;
  camera.countdownEnds = performance.now() + COUNTDOWN_SECONDS * 1000;
}

function stopCamera() {
  if (camera.video) camera.video.srcObject.getTracks().forEach((track) => track.stop());
  Object.assign(camera, { video: null, on: false, background: null });
}

/** The current camera picture at grid size, mirrored so it behaves like a mirror. */
function cameraPixels() {
  camera.scratch.width = GRID_W;
  camera.scratch.height = gridH;
  const scale = Math.max(GRID_W / camera.video.videoWidth, gridH / camera.video.videoHeight);
  const w = camera.video.videoWidth * scale;
  const h = camera.video.videoHeight * scale;
  scratch.setTransform(-1, 0, 0, 1, GRID_W, 0);
  scratch.filter = 'blur(1px)';
  scratch.drawImage(camera.video, (GRID_W - w) / 2, (gridH - h) / 2, w, h);
  return scratch.getImageData(0, 0, GRID_W, gridH).data;
}

/** Fills the field from the camera; false while there is no empty-room shot to compare with yet. */
function cameraField() {
  if (!camera.video.videoWidth) return false;
  const pixels = cameraPixels();
  if (!camera.background) {
    if (performance.now() >= camera.countdownEnds) {
      camera.background = new Uint8ClampedArray(pixels);
      camera.mask = new Float32Array(GRID_W * gridH);
    }
    return false;
  }
  const bg = camera.background;
  const mask = camera.mask;
  for (let i = 0; i < mask.length; i++) {
    const p = i * 4;
    const distance = Math.abs(pixels[p] - bg[p]) + Math.abs(pixels[p + 1] - bg[p + 1]) + Math.abs(pixels[p + 2] - bg[p + 2]);
    const hit = distance > DIFFERENCE_THRESHOLD * 3 ? 1 : distance / (DIFFERENCE_THRESHOLD * 3);
    mask[i] = mask[i] * MASK_SMOOTHING + hit * hit * (1 - MASK_SMOOTHING);
  }
  // A small blur closes pinholes; the outline is where the smoothed mask crosses one half.
  for (let y = 1; y < gridH - 1; y++) for (let x = 1; x < GRID_W - 1; x++) {
    const i = y * GRID_W + x;
    const mean = (mask[i] * 2 + mask[i - 1] + mask[i + 1] + mask[i - GRID_W] + mask[i + GRID_W]) / 6;
    field[i] = (0.5 - mean) * 6;
  }
  return true;
}

// ---------- controls ----------
const state = { trail: false, invert: false };
const dock = document.getElementById('dock');
dock.innerHTML = `<button type="button" id="cam" aria-pressed="false">Camera on</button>
  <button type="button" id="recapture">New empty-room shot</button>
  <button type="button" id="trail" aria-pressed="false">Echo trail</button>
  <button type="button" id="invert" aria-pressed="false">Invert</button>
  <span class="tag" id="state">built-in dancer · nothing leaves this page</span>`;
const tag = document.getElementById('state');
document.getElementById('cam').addEventListener('click', async (event) => {
  if (camera.on) { stopCamera(); event.target.setAttribute('aria-pressed', 'false'); tag.textContent = 'built-in dancer'; return; }
  try {
    await startCamera();
    event.target.setAttribute('aria-pressed', 'true');
  } catch (error) {
    tag.textContent = 'camera not available';
    console.warn('Camera could not be opened:', error.message);
  }
});
document.getElementById('recapture').addEventListener('click', () => { if (camera.on) captureSoon(); });
for (const key of ['trail', 'invert']) {
  document.getElementById(key).addEventListener('click', (event) => {
    state[key] = !state[key];
    event.target.setAttribute('aria-pressed', String(state[key]));
    document.body.classList.toggle('light', state.invert);
  });
}

// ---------- typesetting ----------
function spansOfRow(gy, out) {
  out.length = 0;
  const y0 = Math.max(0, Math.min(gridH - 1, Math.floor(gy)));
  const y1 = Math.min(gridH - 1, y0 + 1);
  const fy = gy - y0;
  const scale = view.w / GRID_W;
  const at = (x) => field[y0 * GRID_W + x] * (1 - fy) + field[y1 * GRID_W + x] * fy;
  let start = 0;
  let previous = at(0);
  let wasInside = previous < 0;
  for (let x = 1; x <= GRID_W; x++) {
    const value = x < GRID_W ? at(x) : (wasInside ? 1 : -1);
    const isInside = value < 0;
    if (isInside !== wasInside) {
      const edge = x < GRID_W ? x - 1 + previous / (previous - value) : GRID_W;
      out.push([start * scale, edge * scale, wasInside]);
      start = edge;
      wasInside = isInside;
    }
    previous = value;
  }
}

const spans = [];
loop((seconds) => {
  let source = 'dancer';
  if (camera.on && cameraField()) source = 'camera';
  else dancerField(seconds);
  if (state.trail) {
    // The echo keeps the deepest recent value of every cell, fading back out.
    for (let i = 0; i < field.length; i++) {
      trail[i] = Math.min(field[i], trail[i] * TRAIL_DECAY + 2.2);
      field[i] = trail[i];
    }
  } else trail.fill(50);

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = state.invert ? '#f4f1ea' : '#040406';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.textBaseline = 'alphabetic';

  const started = performance.now();
  let bodyCursor = { segmentIndex: 0, graphemeIndex: 0 };
  let roomCursor = { segmentIndex: 0, graphemeIndex: 0 };
  let count = 0;
  let bodyWords = 0;
  for (let y = LINE_HEIGHT, row = 0; y < view.h + LINE_HEIGHT; y += LINE_HEIGHT, row++) {
    spansOfRow(((y - LINE_HEIGHT * 0.35) / view.h) * gridH, spans);
    for (const [x0, x1, isInside] of spans) {
      const width = x1 - x0 - SPAN_GAP;
      if (width < MIN_SPAN) continue;
      const line = P.layoutNextLine(isInside ? body : room, width, isInside ? bodyCursor : roomCursor);
      if (!line) continue;
      if (isInside) { bodyCursor = line.end; bodyWords += line.text.split(' ').length; } else roomCursor = line.end;
      ctx.font = isInside ? BODY_FONT : ROOM_FONT;
      if (isInside) ctx.fillStyle = row % 5 === 2 ? '#ff2a14' : state.invert ? '#09090d' : '#f5f3ed';
      else ctx.fillStyle = state.invert ? 'rgba(9,9,13,0.2)' : 'rgba(245,243,237,0.15)';
      if (canSpaceWords) {
        const gaps = (line.text.match(/ /g) || []).length;
        ctx.wordSpacing = `${Math.max(0, Math.min(MAX_WORD_SPACING, gaps ? (width - line.width) / gaps : 0)).toFixed(2)}px`;
      }
      ctx.fillText(line.text, x0 + SPAN_GAP / 2, y);
      count++;
    }
  }
  if (canSpaceWords) ctx.wordSpacing = '0px';
  const ms = performance.now() - started;

  if (camera.on && !camera.background) {
    const left = Math.max(0, Math.ceil((camera.countdownEnds - performance.now()) / 1000));
    ctx.font = '800 120px Syne';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff2a14';
    ctx.fillText(String(left || 1), view.w / 2, view.h / 2);
    ctx.textAlign = 'left';
    tag.textContent = 'step out of frame: taking a shot of the empty room';
  } else if (camera.on) tag.textContent = 'camera · the picture never leaves this page';
  metric.textContent = `${source} · ${bodyWords} words inside the body · ${count} line spans in ${ms.toFixed(2)} ms`;
});
