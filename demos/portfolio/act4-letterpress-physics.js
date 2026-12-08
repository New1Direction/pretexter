export function initAct4(P) {
  const section = document.getElementById('act-4');
  const canvas = document.getElementById('canvas-act4');
  const ctx = canvas.getContext('2d');
  const metricEl = document.getElementById('metric-act4');

  const MANIFESTOS = [
    "Good typography behaves like physical architecture. Every word carries real mass, advance width, and optical momentum. Traditional DOM layout locks words inside static rectangles; Pretext measures every token once and solves global Knuth–Plass line breaks in microseconds so you can shatter a column and magnetize it back into perfection.",
    "Less, but better. Pure arithmetic beats DOM thrashing. Measure segments once against the browser shaper, drop words through gravity, trigger radial shockwaves, and snap spinning blocks straight back into optical balance.",
    "AGI 春天到了. Typography bridges Latin, 漢字, and Arabic script (بدأت الرحلة) with equal physical poise. Every glyph cluster knows its exact advance width before a single pixel touches the viewport."
  ];

  const FONT = '700 21px "Space Grotesk", sans-serif';
  const LINE_H = 31;

  let w = 1280;
  let h = 760;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let colWidth = 640;
  let physMode = 'repel'; // 'repel' | 'gravity' | 'hole'
  let copyIdx = 0;

  let words = [];
  let wordWidths = [];
  let spaceWidth = 6;
  let bodies = [];
  let shockwaves = []; // { x, y, r, maxR, alpha }
  let badnessScore = 0;

  const ptr = { x: -999, y: -999, vx: 0, vy: 0, active: false, grabIdx: -1 };

  function measureManifesto() {
    words = MANIFESTOS[copyIdx].trim().split(/\s+/);
    const wAB = P.measureNaturalWidth(P.prepare('a b', FONT));
    const wNo = P.measureNaturalWidth(P.prepare('ab', FONT));
    spaceWidth = Math.max(4, wAB - wNo);
    wordWidths = words.map((tok) => P.measureNaturalWidth(P.prepare(tok, FONT)));

    bodies = words.map((tok, i) => ({
      text: tok,
      w: wordWidths[i],
      h: 24,
      x: 180 + (i % 8) * 95,
      y: 190 + Math.floor(i / 8) * 34,
      vx: 0,
      vy: 0,
      angle: 0,
      va: 0,
      tx: 200,
      ty: 200,
      energy: 0,
      accent: i % 9 === 2 || tok === 'Pretext' || tok === 'Knuth–Plass'
    }));
  }

  function solveTargets() {
    const maxW = Math.min(w - 96, colWidth);
    const groups = P.optimalBreaks(wordWidths, { maxWidth: maxW, spaceWidth, lastLineFree: true });
    const totalH = groups.length * LINE_H;
    const originX = (w - maxW) * 0.5;
    const originY = Math.max(150, (h - totalH) * 0.48);

    let bad = 0;
    for (let li = 0; li < groups.length; li++) {
      const line = groups[li];
      const lw = line.reduce((s, idx) => s + wordWidths[idx], 0) + Math.max(0, line.length - 1) * spaceWidth;
      if (li < groups.length - 1) {
        const slack = Math.max(0, maxW - lw);
        bad += slack * slack;
      }
      let cx = originX;
      const cy = originY + li * LINE_H;
      for (let k = 0; k < line.length; k++) {
        const idx = line[k];
        const b = bodies[idx];
        b.tx = cx + b.w * 0.5;
        b.ty = cy + b.h * 0.5;
        cx += b.w + spaceWidth;
      }
    }
    badnessScore = Math.round(bad);
    metricEl.textContent = `${bodies.length} word bodies · ${groups.length} Knuth–Plass lines · Σ slack² = ${badnessScore.toLocaleString()}`;
  }

  function sizeStage() {
    const rect = section.getBoundingClientRect();
    w = Math.max(360, Math.round(rect.width));
    h = Math.max(640, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    solveTargets();
  }

  function triggerShockwave(cx, cy, strength = 1.2) {
    shockwaves.push({ x: cx, y: cy, r: 8, maxR: 320, alpha: 1.0 });
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const dx = b.x - cx;
      const dy = b.y - cy;
      const d = Math.max(24, Math.hypot(dx, dy));
      const f = (620 * strength) / (d * 0.06 + 1);
      b.vx += (dx / d) * f + (Math.random() - 0.5) * 220;
      b.vy += (dy / d) * f - 200 * strength;
      b.va += (Math.random() - 0.5) * 9;
      b.energy = 1.0;
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    const rect = section.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    // Check if grabbing an individual word block
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      if (Math.abs(px - b.x) <= b.w * 0.5 + 8 && Math.abs(py - b.y) <= b.h * 0.5 + 8) {
        ptr.grabIdx = i;
        b.energy = 1.0;
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    triggerShockwave(px, py, 1.35);
  });

  section.addEventListener('pointermove', (e) => {
    const rect = section.getBoundingClientRect();
    const nx = e.clientX - rect.left;
    const ny = e.clientY - rect.top;
    ptr.vx = nx - ptr.x;
    ptr.vy = ny - ptr.y;
    ptr.x = nx;
    ptr.y = ny;
    ptr.active = true;
    if (ptr.grabIdx >= 0) {
      const b = bodies[ptr.grabIdx];
      b.x = nx;
      b.y = ny;
      b.vx = ptr.vx * 24;
      b.vy = ptr.vy * 24;
      b.energy = 1.0;
    }
  });

  window.addEventListener('pointerup', () => { ptr.grabIdx = -1; });
  section.addEventListener('pointerleave', () => { ptr.active = false; });

  function setPhys(m) {
    physMode = m;
    document.querySelectorAll('[data-a4-phys]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-a4-phys') === m)));
    if (m === 'gravity') triggerShockwave(w * 0.5, h * 0.42, 0.8);
  }

  document.querySelectorAll('[data-a4-phys]').forEach((btn) => {
    btn.addEventListener('click', () => setPhys(btn.getAttribute('data-a4-phys')));
  });

  document.getElementById('act4-width').addEventListener('input', (e) => {
    colWidth = parseInt(e.target.value, 10);
    solveTargets();
  });

  document.getElementById('act4-copy-btn').addEventListener('click', () => {
    copyIdx = (copyIdx + 1) % MANIFESTOS.length;
    measureManifesto();
    solveTargets();
    for (const b of bodies) {
      b.x = b.tx + (Math.random() - 0.5) * 90;
      b.y = b.ty - 40 - Math.random() * 60;
    }
  });

  document.getElementById('act4-reform').addEventListener('click', () => {
    setPhys('repel');
    solveTargets();
  });

  measureManifesto();
  sizeStage();
  for (const b of bodies) {
    b.x = b.tx;
    b.y = b.ty;
  }

  return {
    onViewportChange: sizeStage,
    tick(now, dt) {
      const floorY = h - 76;

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += dt * 780;
        sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
        if (sw.alpha <= 0.01) shockwaves.splice(i, 1);
      }

      for (let i = 0; i < bodies.length; i++) {
        if (i === ptr.grabIdx) continue;
        const b = bodies[i];
        b.energy = Math.max(0, b.energy - dt * 1.25);

        if (physMode === 'repel') {
          b.vx += (b.tx - b.x) * 44 * dt;
          b.vy += (b.ty - b.y) * 44 * dt;
          b.va += -b.angle * 36 * dt;
          b.vx *= Math.pow(0.05, dt);
          b.vy *= Math.pow(0.05, dt);
          b.va *= Math.pow(0.04, dt);

          if (ptr.active) {
            const dx = b.x - ptr.x;
            const dy = b.y - ptr.y;
            const d = Math.hypot(dx, dy);
            if (d < 145) {
              const push = (1 - d / 145) * 1900 * dt;
              b.vx += (dx / Math.max(1, d)) * push + ptr.vx * 18 * dt;
              b.vy += (dy / Math.max(1, d)) * push + ptr.vy * 18 * dt;
              b.va += (dx * ptr.vy - dy * ptr.vx) * 0.004 * dt;
              b.energy = Math.max(b.energy, 1 - d / 145);
            }
          }
        } else if (physMode === 'gravity') {
          b.vy += 1320 * dt;
          b.vx *= Math.pow(0.68, dt);
          b.va *= Math.pow(0.65, dt);
          if (ptr.active) {
            const dx = b.x - ptr.x;
            const dy = b.y - ptr.y;
            const d = Math.hypot(dx, dy);
            if (d < 125) {
              const push = (1 - d / 125) * 2500 * dt;
              b.vx += (dx / Math.max(1, d)) * push + ptr.vx * 30 * dt;
              b.vy += (dy / Math.max(1, d)) * push + ptr.vy * 30 * dt - 420 * dt;
              b.energy = 1.0;
            }
          }
        } else {
          // Black Hole Orbit
          const cx = ptr.active ? ptr.x : w * 0.5;
          const cy = ptr.active ? ptr.y : h * 0.5;
          const dx = b.x - cx;
          const dy = b.y - cy;
          const d = Math.max(36, Math.hypot(dx, dy));
          b.vx += (-dy / d) * 420 * dt - (dx / d) * 180 * dt;
          b.vy += (dx / d) * 420 * dt - (dy / d) * 180 * dt;
          b.vx *= Math.pow(0.45, dt);
          b.vy *= Math.pow(0.45, dt);
          b.va += (1.1 - b.va) * dt;
          b.energy = Math.min(1, 0.35 + (1 - Math.min(1, d / 380)) * 0.65);
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.va * dt;

        const hw = b.w * 0.5;
        const hh = b.h * 0.5;
        if (b.x - hw < 18) { b.x = 18 + hw; b.vx = Math.abs(b.vx) * 0.6; }
        if (b.x + hw > w - 18) { b.x = w - 18 - hw; b.vx = -Math.abs(b.vx) * 0.6; }
        if (b.y - hh < 56) { b.y = 56 + hh; b.vy = Math.abs(b.vy) * 0.6; }
        if (b.y + hh > floorY) {
          b.y = floorY - hh;
          b.vy = -Math.abs(b.vy) * 0.52;
          b.vx *= 0.88;
          b.va *= 0.82;
        }
      }

      if (physMode !== 'repel') {
        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i];
          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const ox = (a.w + b.w) * 0.46 - Math.abs(dx);
            const oy = (a.h + b.h) * 0.48 - Math.abs(dy);
            if (ox > 0 && oy > 0) {
              if (oy < ox) {
                const sy = dy >= 0 ? 1 : -1;
                a.y -= sy * oy * 0.5;
                b.y += sy * oy * 0.5;
                const avg = (a.vy + b.vy) * 0.5;
                a.vy = avg - sy * 20;
                b.vy = avg + sy * 20;
              } else {
                const sx = dx >= 0 ? 1 : -1;
                a.x -= sx * ox * 0.5;
                b.x += sx * ox * 0.5;
                const avg = (a.vx + b.vx) * 0.5;
                a.vx = avg - sx * 20;
                b.vx = avg + sx * 20;
              }
            }
          }
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, h);

      // Shockwave rings
      for (const sw of shockwaves) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 42, 20, ${sw.alpha.toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw magnetic tether vectors from displaced words to their Knuth-Plass homes
      if (physMode === 'repel') {
        ctx.save();
        ctx.lineWidth = 1;
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i];
          const dist = Math.hypot(b.tx - b.x, b.ty - b.y);
          if (dist > 6) {
            ctx.strokeStyle = `rgba(255, 42, 20, ${Math.min(0.55, dist / 240).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(b.x, b.y);
            ctx.lineTo(b.tx, b.ty);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      ctx.font = FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);

        if (b.energy > 0.12 || physMode !== 'repel' || i === ptr.grabIdx) {
          ctx.fillStyle = `rgba(255, 42, 20, ${(0.08 + b.energy * 0.16).toFixed(2)})`;
          ctx.strokeStyle = `rgba(255, 42, 20, ${(0.24 + b.energy * 0.45).toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(-b.w * 0.5 - 5, -b.h * 0.5 - 2, b.w + 10, b.h + 4, 6);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = b.accent || b.energy > 0.55 ? '#ff2a14' : '#f5f3ed';
        ctx.fillText(b.text, 0, 1);
        ctx.restore();
      }
    }
  };
}
