// UNKNOWN PROSE: a ridgeline plot where every ridge is a line of text. Sound bends each ridge,
// a bent ridge is longer than a flat one, and pretext is asked each frame for a line exactly as
// long as the ridge has become. Louder sound, longer lines, more words per row.
import { boot, fitCanvas, loop, shell, param, ESSAY } from './kit.js';

const BASE_PX = 16;
const FONT_FACE = '"JetBrains Mono"';
const FONT = `700 ${BASE_PX}px ${FONT_FACE}`;
const ROWS = 40;
const SAMPLES = 110; // points along each ridge
const BINS = 64;
const HISTORY_STEP = 2.4; // frames of sound history between neighbouring rows
const BACK = { y: 0.27, width: 0.5, px: 8.5, lift: 46 };
const FRONT = { y: 0.85, width: 0.94, px: 20, lift: 190 };
const ENVELOPE_WIDTH = 0.21;
const MAX_TRACKING = 3; // extra px between glyphs when a line is shorter than its ridge

const P = await boot();
const metric = shell('Unknown Prose.', 'Showpiece 04 · Unknown Prose · line width = arc length of a sound wave',
  'Each ridge is one line of text, as long as the wave it rides. Turn the sound on, or let the microphone bend it.');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const view = fitCanvas(canvas);
const prepared = P.prepareWithSegments(ESSAY.repeat(6), FONT);
ctx.font = FONT;
const ADVANCE = ctx.measureText('M').width; // monospace: one advance for every glyph

// ---------- sound ----------
const audio = { context: null, analyser: null, bins: new Uint8Array(BINS * 2), mode: 'silent', timer: null, step: 0 };
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17];
const BPM = param('bpm', 112);

function ensureContext() {
  if (audio.context) return audio.context;
  audio.context = new AudioContext();
  audio.analyser = audio.context.createAnalyser();
  audio.analyser.fftSize = 512;
  audio.analyser.smoothingTimeConstant = 0.72;
  return audio.context;
}

function voice(type, frequency, at, length, gainPeak, destination, glideTo) {
  const context = audio.context;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, at);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(gainPeak, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** A small generative loop: kick, a two-note bass and a wandering pentatonic pluck through a delay. */
function startSynth() {
  const context = ensureContext();
  const master = context.createGain();
  master.gain.value = 0.5;
  const delay = context.createDelay();
  delay.delayTime.value = (60 / BPM) * 0.75;
  const feedback = context.createGain();
  feedback.gain.value = 0.42;
  delay.connect(feedback).connect(delay);
  delay.connect(master);
  master.connect(audio.analyser);
  audio.analyser.connect(context.destination);
  const sixteenth = 60 / BPM / 4;
  let next = context.currentTime + 0.05;
  audio.timer = setInterval(() => {
    while (next < context.currentTime + 0.2) {
      const step = audio.step++;
      if (step % 4 === 0) voice('sine', 150, next, 0.28, 0.9, master, 42);
      if (step % 8 === 2 || step % 16 === 11) voice('sawtooth', step % 32 < 16 ? 55 : 65.4, next, 0.3, 0.22, master);
      if (Math.sin(step * 12.9898) * 43758.5453 % 1 > -0.25) {
        const degree = SCALE[Math.abs(Math.floor(Math.sin(step * 0.61) * 4 + Math.cos(step * 0.17) * 4)) % SCALE.length];
        voice('triangle', 220 * Math.pow(2, degree / 12), next, 0.22, 0.2, delay);
        voice('triangle', 220 * Math.pow(2, degree / 12), next, 0.22, 0.14, master);
      }
      next += sixteenth;
    }
  }, 40);
  audio.mode = 'synth';
}

async function startMicrophone() {
  const context = ensureContext();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  context.createMediaStreamSource(stream).connect(audio.analyser);
  audio.mode = 'mic';
}

function stopSynth() {
  clearInterval(audio.timer);
  audio.timer = null;
  if (audio.context) audio.context.suspend();
  audio.mode = 'silent';
}

/** The spectrum right now, 0..1 per bin. With no sound source it is a made-up pulse so the piece still moves. */
function spectrum(seconds, out) {
  if (audio.mode !== 'silent') {
    audio.analyser.getByteFrequencyData(audio.bins);
    for (let b = 0; b < BINS; b++) {
      // Low bins hold most of the energy: read them on a curve and lift the highs.
      const at = Math.floor(Math.pow(b / BINS, 1.6) * 120);
      out[b] = Math.pow(audio.bins[at] / 255, 1.5) * (0.75 + (b / BINS) * 1.1);
    }
    return;
  }
  const beat = Math.exp(-((seconds * (BPM / 60)) % 1) * 5);
  for (let b = 0; b < BINS; b++) {
    const u = b / BINS;
    const wander = Math.sin(seconds * 1.7 + u * 9) * Math.sin(seconds * 0.63 + u * 23) + Math.sin(seconds * 3.1 - u * 31) * 0.5;
    out[b] = Math.max(0, 0.16 + wander * 0.34 + beat * Math.exp(-u * 7) * 0.9 + Math.exp(-Math.pow((u - 0.5 - 0.3 * Math.sin(seconds * 0.8)) / 0.08, 2)) * 0.5);
  }
}

const dock = document.getElementById('dock');
dock.innerHTML = '<button type="button" id="sound" aria-pressed="false">Sound on</button><button type="button" id="mic" aria-pressed="false">Use microphone</button><span class="tag" id="state">silent preview</span>';
const stateTag = document.getElementById('state');
document.getElementById('sound').addEventListener('click', async (event) => {
  if (audio.mode === 'synth') { stopSynth(); event.target.setAttribute('aria-pressed', 'false'); stateTag.textContent = 'silent preview'; return; }
  ensureContext();
  await audio.context.resume();
  if (!audio.timer) startSynth();
  event.target.setAttribute('aria-pressed', 'true');
  stateTag.textContent = 'built-in synth';
});
document.getElementById('mic').addEventListener('click', async (event) => {
  try {
    ensureContext();
    await audio.context.resume();
    await startMicrophone();
    event.target.setAttribute('aria-pressed', 'true');
    stateTag.textContent = 'listening to the microphone';
  } catch (error) {
    stateTag.textContent = 'microphone not available';
    console.warn('Microphone could not be opened:', error.message);
  }
});

// ---------- ridges ----------
const history = Array.from({ length: Math.ceil(ROWS * HISTORY_STEP) + 2 }, () => new Float32Array(BINS));
const now = new Float32Array(BINS);
const ridgeX = new Float32Array(SAMPLES);
const ridgeY = new Float32Array(SAMPLES);
const ridgeS = new Float32Array(SAMPLES); // arc length up to each sample
const pointer = { x: 0.5, active: 0 };
canvas.addEventListener('pointermove', (event) => { pointer.x = event.clientX / view.w; pointer.active = 1; });
canvas.addEventListener('pointerleave', () => { pointer.active = 0; });

function mix(a, b, t) { return a + (b - a) * t; }

/** Fills the ridge arrays for one row and returns its arc length. */
function buildRidge(depth, rowSpectrum) {
  const width = mix(BACK.width, FRONT.width, depth) * view.w;
  const left = (view.w - width) / 2;
  const base = mix(BACK.y, FRONT.y, Math.pow(depth, 1.25)) * view.h;
  const lift = mix(BACK.lift, FRONT.lift, depth) * (view.h / 900);
  const centre = mix(0.5, pointer.x, pointer.active * 0.8);
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const u = i / (SAMPLES - 1);
    // Mirror the spectrum around the centre so the loud low notes sit in the middle.
    const bin = Math.min(BINS - 1.001, Math.abs(u - centre) * 2 * BINS * 0.9);
    const b0 = Math.floor(bin);
    const value = mix(rowSpectrum[b0], rowSpectrum[b0 + 1], bin - b0);
    const envelope = Math.exp(-Math.pow((u - centre) / ENVELOPE_WIDTH, 2)) + 0.04;
    ridgeX[i] = left + u * width;
    ridgeY[i] = base - value * envelope * lift;
    if (i > 0) length += Math.hypot(ridgeX[i] - ridgeX[i - 1], ridgeY[i] - ridgeY[i - 1]);
    ridgeS[i] = length;
  }
  return { length, base };
}

function drawRidgeText(line, px, length, colour) {
  const scale = px / BASE_PX;
  const glyphs = line.text.length;
  const natural = glyphs * ADVANCE * scale;
  const tracking = Math.max(0, Math.min(MAX_TRACKING, (length - natural) / Math.max(1, glyphs - 1)));
  ctx.fillStyle = colour;
  let sample = 1;
  let distance = (length - natural - tracking * (glyphs - 1)) / 2;
  for (const ch of line.text) {
    const middle = distance + (ADVANCE * scale) / 2;
    while (sample < SAMPLES - 1 && ridgeS[sample] < middle) sample++;
    const span = ridgeS[sample] - ridgeS[sample - 1] || 1;
    const t = (middle - ridgeS[sample - 1]) / span;
    const x = mix(ridgeX[sample - 1], ridgeX[sample], t);
    const y = mix(ridgeY[sample - 1], ridgeY[sample], t);
    if (ch !== ' ') {
      const angle = Math.atan2(ridgeY[sample] - ridgeY[sample - 1], ridgeX[sample] - ridgeX[sample - 1]);
      const cos = Math.cos(angle) * scale * view.dpr;
      const sin = Math.sin(angle) * scale * view.dpr;
      ctx.setTransform(cos, sin, -sin, cos, x * view.dpr, y * view.dpr);
      ctx.fillText(ch, -ADVANCE / 2, -3);
    }
    distance += ADVANCE * scale + tracking;
  }
}

let frames = 0;
loop((seconds) => {
  spectrum(seconds, now);
  history.unshift(history.pop());
  history[0].set(now);
  frames++;

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = '#040406';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.font = FONT;
  ctx.textBaseline = 'alphabetic';

  const started = performance.now();
  let cursor = { segmentIndex: 0, graphemeIndex: 0 };
  let glyphs = 0;
  let longest = 0;
  for (let row = 0; row < ROWS; row++) {
    const depth = row / (ROWS - 1); // 0 at the back, 1 at the front
    const age = (ROWS - 1 - row) * HISTORY_STEP; // the front row is the present
    const older = history[Math.min(history.length - 1, Math.ceil(age))];
    const newer = history[Math.floor(age)];
    for (let b = 0; b < BINS; b++) now[b] = mix(newer[b], older[b], age % 1);
    const px = mix(BACK.px, FRONT.px, depth);
    const { length, base } = buildRidge(depth, now);
    longest = Math.max(longest, length / (mix(BACK.width, FRONT.width, depth) * view.w));

    // Hide the ridges behind this one.
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.beginPath();
    ctx.moveTo(ridgeX[0], base + px);
    for (let i = 0; i < SAMPLES; i++) ctx.lineTo(ridgeX[i], ridgeY[i] + 2);
    ctx.lineTo(ridgeX[SAMPLES - 1], base + px);
    ctx.closePath();
    ctx.fillStyle = '#040406';
    ctx.fill();

    // The line pretext returns is as wide as the ridge is long, measured in the base font's pixels.
    const line = P.layoutNextLine(prepared, (length * BASE_PX) / px, cursor);
    if (!line) break;
    cursor = line.end;
    glyphs += line.text.length;
    const energy = Math.min(1, (length / (ridgeX[SAMPLES - 1] - ridgeX[0]) - 1) * 4);
    const shade = Math.round(mix(110, 245, depth));
    const colour = energy > 0.55 && row % 3 === 0
      ? `rgb(255, ${Math.round(mix(180, 42, energy))}, ${Math.round(mix(160, 20, energy))})`
      : `rgb(${shade}, ${shade - 2}, ${shade - 8})`;
    drawRidgeText(line, px, length, colour);
  }
  const ms = performance.now() - started;
  if (frames % 6 === 0) {
    metric.textContent = `${ROWS} ridges · ${glyphs.toLocaleString()} glyphs on curves · longest ridge ${(longest * 100).toFixed(0)}% of its flat width · ${ms.toFixed(1)} ms a frame`;
  }
});
