// REFLOW BREAKOUT: the wall is a justified paragraph. Every word is a brick. Knock one out and
// the paragraph is typeset again without it (Knuth-Plass breaks from optimalBreaks, word widths
// from pretext), so the wall you are aiming at rearranges itself under the ball.
import { boot, fitCanvas, loop, shell, param } from './kit.js';

const FONT_PX = 21;
const FONT = `700 ${FONT_PX}px "Space Grotesk"`;
const LINE_HEIGHT = 34;
const BRICK_PAD_Y = 4;
const WALL_TOP = 150;
const BALL_RADIUS = 7;
const BALL_SPEED = 560 * param('speed', 1);
const PADDLE = { width: 190, height: 14, bottom: 96 };
const SETTLE = 0.16; // how quickly a brick slides to its new place
const MAX_STEP = 1 / 240;
const LIVES = 3;
const TEXTS = [
  'A paragraph is a wall and every word in it is a brick. Take one away and the mason starts again: the line that lost a word borrows from the line below, the gaps even out, and the whole wall closes around the hole. Nothing is nudged. Every break is chosen again from the widths alone, so the paragraph you are aiming at is never the paragraph you hit. Keep going until there is nothing left to set.',
  'Justified type hates a gap. A compositor would lift the line, slide the sorts along, and borrow a word from below until the edges ran true. Here the same repair happens between two bounces of a ball. Break a word and watch the ragged edge heal. Break ten and the wall gets shorter. Break them all and you have deleted an essay one noun at a time.',
];

const P = await boot();
const metric = shell('Reflow Breakout.', 'Showpiece 03 · Reflow Breakout · optimalBreaks × word widths from pretext',
  'Every word is a brick. Break one and the paragraph re-justifies itself. Move to steer, click to launch.');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
let game = null;
const view = fitCanvas(canvas, () => { if (game) typeset(true); });

let spaceWidth = 6;

function measureWords(text) {
  spaceWidth = P.measureNaturalWidth(P.prepare('a a', FONT)) - 2 * P.measureNaturalWidth(P.prepare('a', FONT));
  return text.split(' ').map((word, index) => ({
    word, index, width: P.measureNaturalWidth(P.prepare(word, FONT)),
    x: view.w / 2, y: -40 - Math.random() * 300, tx: 0, ty: 0, alive: true, hue: index % 9 === 4,
  }));
}

function newGame(textIndex) {
  game = {
    textIndex, bricks: measureWords(`${TEXTS[textIndex % TEXTS.length]} ${TEXTS[(textIndex + 1) % TEXTS.length]}`), lives: LIVES, score: 0, combo: 0,
    paddleX: view.w / 2, ball: null, sparks: [], lastMs: 0, lines: 0, shake: 0, over: false, auto: true,
  };
  typeset(false);
  resetBall();
}

function resetBall() {
  game.ball = { x: game.paddleX, y: view.h - PADDLE.bottom - BALL_RADIUS - 1, vx: 0, vy: 0, stuck: true, trail: [] };
}

function launch() {
  if (!game.ball.stuck) return;
  const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.9;
  Object.assign(game.ball, { vx: Math.cos(angle) * BALL_SPEED, vy: Math.sin(angle) * BALL_SPEED, stuck: false });
}

/** Sets the surviving words as a justified paragraph and gives every brick its target. */
function typeset(snap) {
  const alive = game.bricks.filter((brick) => brick.alive);
  const measure = Math.min(980, view.w - 120);
  const left = (view.w - measure) / 2;
  const started = performance.now();
  const lines = P.optimalBreaks(alive.map((brick) => brick.width), { maxWidth: measure, spaceWidth });
  game.lastMs = performance.now() - started;
  game.lines = lines.length;
  lines.forEach((line, lineIndex) => {
    const words = line.map((i) => alive[i]);
    const natural = words.reduce((sum, brick) => sum + brick.width, 0);
    const isLast = lineIndex === lines.length - 1;
    const gap = isLast || words.length < 2 ? spaceWidth : Math.min(spaceWidth * 4, (measure - natural) / (words.length - 1));
    let x = left;
    for (const brick of words) {
      brick.tx = x;
      brick.ty = WALL_TOP + lineIndex * LINE_HEIGHT;
      if (snap) { brick.x = brick.tx; brick.y = brick.ty; }
      x += brick.width + gap;
    }
  });
}

function breakBrick(brick) {
  brick.alive = false;
  game.combo += 1;
  game.score += 10 * game.combo;
  game.shake = Math.min(10, 3 + game.combo);
  for (const ch of brick.word) {
    game.sparks.push({
      ch, x: brick.x + Math.random() * brick.width, y: brick.y + LINE_HEIGHT / 2,
      vx: (Math.random() - 0.5) * 420, vy: -Math.random() * 320 - 60, spin: (Math.random() - 0.5) * 12, angle: 0, life: 1,
    });
  }
  typeset(false);
  if (!game.bricks.some((b) => b.alive)) setTimeout(() => newGame(game.textIndex + 1), 1400);
}

// ---------- physics ----------
function stepBall(dt) {
  const ball = game.ball;
  const paddleY = view.h - PADDLE.bottom;
  if (ball.stuck) {
    ball.x = game.paddleX;
    ball.y = paddleY - BALL_RADIUS - 1;
    return;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.x < BALL_RADIUS) { ball.x = BALL_RADIUS; ball.vx = Math.abs(ball.vx); }
  if (ball.x > view.w - BALL_RADIUS) { ball.x = view.w - BALL_RADIUS; ball.vx = -Math.abs(ball.vx); }
  if (ball.y < BALL_RADIUS + 60) { ball.y = BALL_RADIUS + 60; ball.vy = Math.abs(ball.vy); }

  const onPaddle = ball.vy > 0 && ball.y + BALL_RADIUS >= paddleY && ball.y < paddleY + PADDLE.height
    && Math.abs(ball.x - game.paddleX) < PADDLE.width / 2 + BALL_RADIUS;
  if (onPaddle) {
    // Where the ball lands on the paddle chooses the angle it leaves at.
    const angle = -Math.PI / 2 + ((ball.x - game.paddleX) / (PADDLE.width / 2)) * 1.05;
    ball.vx = Math.cos(angle) * BALL_SPEED;
    ball.vy = Math.sin(angle) * BALL_SPEED;
    ball.y = paddleY - BALL_RADIUS;
    game.combo = 0;
  }
  if (ball.y > view.h + 40) {
    game.lives -= 1;
    game.combo = 0;
    if (game.lives <= 0) { game.over = true; setTimeout(() => newGame(game.textIndex), 1800); }
    resetBall();
    return;
  }
  for (const brick of game.bricks) {
    if (!brick.alive) continue;
    const top = brick.y + BRICK_PAD_Y;
    const bottom = brick.y + LINE_HEIGHT - BRICK_PAD_Y;
    const nearestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
    const nearestY = Math.max(top, Math.min(ball.y, bottom));
    const dx = ball.x - nearestX;
    const dy = ball.y - nearestY;
    if (dx * dx + dy * dy > BALL_RADIUS * BALL_RADIUS) continue;
    if (Math.abs(dx) > Math.abs(dy)) ball.vx = Math.sign(dx || ball.vx) * Math.abs(ball.vx);
    else ball.vy = Math.sign(dy || -ball.vy) * Math.abs(ball.vy);
    breakBrick(brick);
    break;
  }
}

/** With nobody playing, the paddle follows the ball so the wall keeps coming down. */
function autoPilot(dt) {
  const ball = game.ball;
  if (ball.stuck) { launch(); return; }
  const lead = ball.vy > 0 ? ball.x + ball.vx * 0.12 + Math.sin(performance.now() / 300) * 40 : view.w / 2;
  game.paddleX += (lead - game.paddleX) * Math.min(1, dt * 9);
}

canvas.addEventListener('pointermove', (event) => { game.auto = false; game.paddleX = event.clientX; });
canvas.addEventListener('pointerdown', (event) => { game.auto = false; game.paddleX = event.clientX; launch(); });
window.addEventListener('keydown', (event) => { if (event.code === 'Space') { game.auto = false; launch(); } });
const dock = document.getElementById('dock');
dock.innerHTML = '<button type="button" id="auto">Autoplay</button><button type="button" id="restart">New wall</button><span class="tag">move to steer · click or space to launch</span>';
document.getElementById('auto').addEventListener('click', () => { game.auto = true; });
document.getElementById('restart').addEventListener('click', () => newGame(game.textIndex + 1));

// ---------- drawing ----------
function draw(seconds) {
  const shakeX = (Math.random() - 0.5) * game.shake;
  const shakeY = (Math.random() - 0.5) * game.shake;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, shakeX * view.dpr, shakeY * view.dpr);
  ctx.fillStyle = '#040406';
  ctx.fillRect(-20, -20, view.w + 40, view.h + 40);

  const measure = Math.min(980, view.w - 120);
  const left = (view.w - measure) / 2;
  ctx.strokeStyle = 'rgba(245,243,237,0.10)';
  ctx.lineWidth = 1;
  for (const x of [left - 14, left + measure + 14]) {
    ctx.beginPath(); ctx.moveTo(x, WALL_TOP - 10); ctx.lineTo(x, WALL_TOP + game.lines * LINE_HEIGHT + 6); ctx.stroke();
  }

  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  for (const brick of game.bricks) {
    if (!brick.alive) continue;
    const moving = Math.min(1, (Math.abs(brick.tx - brick.x) + Math.abs(brick.ty - brick.y)) / 60);
    ctx.fillStyle = brick.hue ? '#ff2a14' : `rgb(${245 - moving * 245}, ${243 - moving * 3}, ${237 + moving * 18})`;
    ctx.fillText(brick.word, brick.x, brick.y + LINE_HEIGHT / 2);
    ctx.fillStyle = brick.hue ? 'rgba(255,42,20,0.16)' : 'rgba(245,243,237,0.07)';
    ctx.fillRect(brick.x - 2, brick.y + BRICK_PAD_Y, brick.width + 4, LINE_HEIGHT - BRICK_PAD_Y * 2);
  }

  for (const spark of game.sparks) {
    ctx.save();
    ctx.translate(spark.x, spark.y);
    ctx.rotate(spark.angle);
    ctx.globalAlpha = Math.max(0, spark.life);
    ctx.fillStyle = '#ff2a14';
    ctx.fillText(spark.ch, 0, 0);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  const paddleY = view.h - PADDLE.bottom;
  ctx.fillStyle = '#f5f3ed';
  ctx.fillRect(game.paddleX - PADDLE.width / 2, paddleY, PADDLE.width, PADDLE.height);
  ctx.fillStyle = '#040406';
  ctx.font = '700 10px "JetBrains Mono"';
  ctx.textAlign = 'center';
  ctx.fillText('layoutNextLine()', game.paddleX, paddleY + PADDLE.height / 2 + 0.5);
  ctx.textAlign = 'left';

  const ball = game.ball;
  ball.trail.forEach((point, i) => {
    ctx.fillStyle = `rgba(0,240,255,${(i / ball.trail.length) * 0.35})`;
    ctx.beginPath(); ctx.arc(point.x, point.y, BALL_RADIUS * (i / ball.trail.length), 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#00f0ff';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2); ctx.fill();

  ctx.font = '700 12px "JetBrains Mono"';
  ctx.fillStyle = '#8f92a0';
  ctx.textAlign = 'right';
  const alive = game.bricks.filter((b) => b.alive).length;
  ctx.fillText(`SCORE ${String(game.score).padStart(5, '0')}   WORDS LEFT ${alive}   LIVES ${'●'.repeat(Math.max(0, game.lives))}`, view.w - 28, view.h - 34);
  ctx.textAlign = 'left';
  if (game.combo > 1) {
    ctx.font = `800 ${28 + Math.min(40, game.combo * 4)}px Syne`;
    ctx.fillStyle = 'rgba(255,42,20,0.9)';
    ctx.fillText(`×${game.combo}`, 28, view.h - 150 + Math.sin(seconds * 20) * 2);
  }
  if (game.over || alive === 0) {
    ctx.font = '800 64px Syne';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5f3ed';
    ctx.fillText(alive === 0 ? 'PARAGRAPH DELETED' : 'OUT OF BALLS', view.w / 2, view.h * 0.62);
    ctx.textAlign = 'left';
  }
}

newGame(0);
loop((seconds, dt) => {
  if (game.auto) autoPilot(dt);
  for (let left = dt; left > 0; left -= MAX_STEP) stepBall(Math.min(MAX_STEP, left));
  const ball = game.ball;
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();
  for (const brick of game.bricks) {
    brick.x += (brick.tx - brick.x) * SETTLE;
    brick.y += (brick.ty - brick.y) * SETTLE;
  }
  game.sparks = game.sparks.filter((spark) => spark.life > 0);
  for (const spark of game.sparks) {
    spark.vy += 900 * dt;
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.angle += spark.spin * dt;
    spark.life -= dt * 1.1;
  }
  game.shake *= 0.86;
  draw(seconds);
  const alive = game.bricks.filter((b) => b.alive).length;
  metric.textContent = `${alive} words · ${game.lines} justified lines · last re-typeset ${game.lastMs.toFixed(3)} ms (Knuth-Plass)${game.auto ? ' · autoplay' : ''}`;
});
