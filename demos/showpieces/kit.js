// Shared boot for the five showpieces: fonts, the pretext handle, a resizing canvas,
// a frame loop that pauses in hidden tabs, and the navigation between pieces.

export const PIECES = [
  { file: 'glyph-galaxy.html', name: 'Glyph Galaxy' },
  { file: 'words-of-words.html', name: 'Words of Words' },
  { file: 'reflow-breakout.html', name: 'Reflow Breakout' },
  { file: 'unknown-prose.html', name: 'Unknown Prose' },
  { file: 'body-text.html', name: 'Body Text' },
];

// One original essay, plain ASCII, used as the running text of every piece.
export const ESSAY = [
  'A browser believes that text lives inside boxes. It asks the page how wide a paragraph is, waits for an answer, and asks again when anything moves.',
  'Take the page away and what is left is arithmetic. Every word has a width. Every line is a sum. A paragraph is a list of decisions about where the sums should stop.',
  'Once the widths are known the layout costs almost nothing. A line can be forty pixels wide or four thousand. It can be the chord of a circle, the rim of a wave, the outline of a hand.',
  'So the column stops being a rectangle. Prose pours into a letter, wraps a sphere, climbs a spiral, breaks around a ball in flight, and closes again behind it without losing a single word.',
  'Nothing here is drawn twice by guesswork. The same measured words are asked, sixty times a second, where they would like to go next, and they answer before the frame is over.',
  'Typesetting was once lead and patience. A compositor filled a stick one sort at a time and felt the line come tight under the thumb. The feeling is the same now, only faster: the line knows when it is full.',
  'What changes is who gets to ask. A game can ask. A shader can ask. A camera pointed at your own shoulders can ask, and the paragraph will stand up in your shape.',
  'Text was never the box it came in. It is the most elastic material we have, and it has been waiting for a layout engine quick enough to prove it.',
].join(' ') + ' ';

const FONTS = [
  '800 64px Syne', '700 32px Syne', '500 16px "Space Grotesk"', '700 16px "Space Grotesk"',
  '400 14px "JetBrains Mono"', '700 14px "JetBrains Mono"', 'italic 400 22px "Instrument Serif"', '400 22px "Instrument Serif"',
];

export async function boot() {
  await Promise.all(FONTS.map((font) => document.fonts.load(font))).catch(() => {});
  await document.fonts.ready;
  if (!window.pretext) throw new Error('pretext did not load');
  buildNav();
  window.addEventListener('keydown', (event) => {
    if (event.target.tagName === 'INPUT') return;
    if (event.key === 'h' || event.key === 'H') document.body.classList.toggle('clean');
  });
  return window.pretext;
}

function buildNav() {
  const nav = document.createElement('nav');
  nav.className = 'nav';
  const here = location.pathname.split('/').pop();
  const links = PIECES.map((piece, index) =>
    `<a class="num${piece.file === here ? ' on' : ''}" href="./${piece.file}" title="${piece.name}">${String(index + 1).padStart(2, '0')}</a>`);
  nav.innerHTML = `<a href="../index.html">← PORTFOLIO</a>${links.join('')}`;
  document.body.appendChild(nav);
}

/** Keeps a canvas at the window's size; returns a live { w, h, dpr } and calls onResize after each later change. */
export function fitCanvas(canvas, onResize, maxDpr = 2) {
  const size = { w: 0, h: 0, dpr: 1 };
  const apply = (isResize) => {
    size.dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    size.w = window.innerWidth;
    size.h = window.innerHeight;
    canvas.width = Math.round(size.w * size.dpr);
    canvas.height = Math.round(size.h * size.dpr);
    if (isResize && onResize) onResize(size);
  };
  window.addEventListener('resize', () => apply(true));
  apply(false);
  return size;
}

/** Runs tick(seconds, dt) every frame. ?t=<seconds> in the URL freezes the clock there, for stills. */
export function loop(tick) {
  const frozen = new URLSearchParams(location.search).get('t');
  let last = performance.now();
  let clock = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    tick(frozen === null ? clock : Number(frozen) + clock * 0.0001, dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** A number from the page's URL, for filming: ?bpm=107 and the like. */
export function param(name, fallback) {
  const value = new URLSearchParams(location.search).get(name);
  return value === null || Number.isNaN(Number(value)) ? fallback : Number(value);
}

export function shell(title, kicker, how) {
  const head = document.createElement('div');
  head.className = 'head';
  head.innerHTML = `<div class="kicker">${kicker}</div><h1 class="title">${title}</h1><div class="metric" id="metric">warming up</div><div class="how">${how}</div>`;
  document.body.appendChild(head);
  return head.querySelector('#metric');
}

