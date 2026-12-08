export function initAct0(P) {
  const section = document.getElementById('act-0');
  const canvas = document.getElementById('canvas-act0');
  const ctx = canvas.getContext('2d');
  const metricEl = document.getElementById('metric-act0');

  const COPY =
    "A browser thinks text lives inside static boxes. Strip away DOM layout and every word becomes pure arithmetic: cached segment widths, zero reflows, sub-millisecond carving across arbitrary geometry. Watch this laser slice straight through the column. When a fracture bisects a paragraph, Pretext streams one continuous LayoutCursor across the left bank, leaps cleanly over the glowing canyon, and continues down the right island at sixty frames per second. Move or drag your cursor across the page to hand-carve diagonal rifts, spiral loops, or closed islands—and hit Freeze Rift to lock your sculptural void in place. ";

  const BODY_FONT = '500 17px "Space Grotesk", sans-serif';
  const BODY_LH = 24;

  let w = 1280;
  let h = 760;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let safeTopY = 196;
  let prepared = null;
  let watermarkFont = '800 140px Syne';

  let riftMode = 'auto'; // 'auto' | 'hand'
  let freezeRift = false;
  let riftRadius = 54;
  let nodes = []; // { x, y, r, age }
  const MAX_NODES = 64;

  function compileCanyon() {
    const rect = section.getBoundingClientRect();
    w = Math.max(360, Math.round(rect.width));
    h = Math.max(640, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const headEl = section.querySelector('.act-head');
    safeTopY = headEl ? headEl.offsetTop + headEl.offsetHeight + 18 : 196;

    const wmSize = P.fitFontSize((s) => {
      return P.measureNaturalWidth(P.prepare('PRETEXT', `800 ${s}px Syne`)) <= w * 0.88;
    }, { min: 48, max: 220 });
    watermarkFont = `800 ${wmSize}px Syne`;

    prepared = P.prepareWithSegments(COPY + COPY + COPY + COPY, BODY_FONT);
  }

  function addNode(x, y, r) {
    if (nodes.length > 0) {
      const last = nodes[nodes.length - 1];
      const dist = Math.hypot(x - last.x, y - last.y);
      if (dist < 10) return;
      // Interpolate intermediate points so fast mouse sweeps carve continuous canyons
      const steps = Math.min(8, Math.floor(dist / 14));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        nodes.push({ x: last.x + (x - last.x) * t, y: last.y + (y - last.y) * t, r, age: 0 });
      }
    }
    nodes.push({ x, y, r, age: 0 });
    while (nodes.length > MAX_NODES) nodes.shift();
  }

  function setRiftMode(m) {
    riftMode = m;
    document.querySelectorAll('[data-a0-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-a0-mode') === m)));
  }

  section.addEventListener('pointermove', (e) => {
    if (freezeRift) return;
    if (riftMode === 'auto') setRiftMode('hand');
    const rect = section.getBoundingClientRect();
    addNode(e.clientX - rect.left, e.clientY - rect.top, riftRadius);
  });

  document.querySelectorAll('[data-a0-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-a0-mode');
      setRiftMode(m);
      if (m === 'auto') freezeRift = false;
      document.getElementById('act0-freeze').classList.toggle('active', freezeRift);
    });
  });

  document.getElementById('act0-freeze').addEventListener('click', (e) => {
    freezeRift = !freezeRift;
    e.target.classList.toggle('active', freezeRift);
  });

  document.getElementById('act0-clear').addEventListener('click', () => {
    nodes = [];
  });

  document.getElementById('act0-radius').addEventListener('input', (e) => {
    riftRadius = parseInt(e.target.value, 10);
  });

  function carveSlotsForBand(colL, colR, yTop, yBot) {
    const blocked = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const lifeScale = freezeRift ? 1.0 : Math.max(0.15, 1 - n.age / 4.2);
      const rad = n.r * lifeScale;
      if (rad < 8) continue;
      const yMid = Math.max(yTop, Math.min(n.y, yBot));
      let maxH = 0;
      for (const dy of [Math.abs(yMid - n.y), Math.abs(yTop - n.y), Math.abs(yBot - n.y)]) {
        if (dy < rad) {
          const hh = Math.sqrt(rad * rad - dy * dy);
          if (hh > maxH) maxH = hh;
        }
      }
      if (maxH > 0) blocked.push([n.x - maxH, n.x + maxH]);
    }
    if (!blocked.length) return [[colL, colR - colL]];
    blocked.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const seg of blocked) {
      if (!merged.length || seg[0] > merged[merged.length - 1][1]) merged.push([seg[0], seg[1]]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
    }
    const slots = [];
    let cur = colL;
    for (const [b0, b1] of merged) {
      if (b0 - cur >= 64) slots.push([cur, b0 - cur]);
      cur = Math.max(cur, b1);
    }
    if (colR - cur >= 64) slots.push([cur, colR - cur]);
    return slots;
  }

  compileCanyon();

  return {
    onViewportChange: compileCanyon,
    tick(now, dt) {
      const sec = now * 0.001;
      if (!freezeRift) {
        for (let i = nodes.length - 1; i >= 0; i--) {
          nodes[i].age += dt;
          if (nodes[i].age > 4.2) nodes.splice(i, 1);
        }
        if (riftMode === 'auto') {
          const bx = w * 0.5 + Math.sin(sec * 1.15) * (w * 0.32) + Math.cos(sec * 2.3) * (w * 0.08);
          const by = h * 0.52 + Math.cos(sec * 0.85) * (h * 0.25) + Math.sin(sec * 1.7) * (h * 0.07);
          addNode(bx, by, riftRadius);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, h);

      // Ghost monumental watermark
      ctx.save();
      ctx.font = watermarkFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.fillText('PRETEXT', w * 0.5, h * 0.52);
      ctx.restore();

      // Glowing molten canyon aura
      if (nodes.length > 0) {
        ctx.save();
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const life = freezeRift ? 1.0 : Math.max(0, 1 - n.age / 4.2);
          const r = n.r * life;
          if (r < 4) continue;
          const grad = ctx.createRadialGradient(n.x, n.y, r * 0.15, n.x, n.y, r * 1.15);
          grad.addColorStop(0, `rgba(255, 42, 20, ${(0.22 * life).toFixed(3)})`);
          grad.addColorStop(0.75, `rgba(255, 42, 20, ${(0.08 * life).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 42, 20, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * 1.15, 0, Math.PI * 2);
          ctx.fill();
        }
        // Crisp inner canyon spine polyline
        ctx.beginPath();
        for (let i = 0; i < nodes.length; i++) {
          if (i === 0) ctx.moveTo(nodes[i].x, nodes[i].y);
          else ctx.lineTo(nodes[i].x, nodes[i].y);
        }
        ctx.strokeStyle = 'rgba(255, 42, 20, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const head = nodes[nodes.length - 1];
        ctx.fillStyle = '#ff2a14';
        ctx.beginPath();
        ctx.arc(head.x, head.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Stream Pretext prose through carved horizontal islands
      const padX = Math.max(36, Math.round(w * 0.05));
      const colL = padX;
      const colR = w - Math.max(padX, 46);
      const startY = safeTopY;
      const endY = h - 78;

      const t0 = performance.now();
      let cursor = { segmentIndex: 0, graphemeIndex: 0 };
      let y = startY;
      let islands = 0;

      ctx.font = BODY_FONT;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';

      while (y + BODY_LH <= endY) {
        const slots = carveSlotsForBand(colL, colR, y, y + BODY_LH);
        const splitLine = slots.length > 1;
        for (let si = 0; si < slots.length; si++) {
          const [sx, sw] = slots[si];
          const range = P.layoutNextLineRange(prepared, sw, cursor);
          if (!range) {
            cursor = { segmentIndex: 0, graphemeIndex: 0 };
            continue;
          }
          const line = P.materializeLineRange(prepared, range);
          // Highlight lines actively bridging across a carved rift
          ctx.fillStyle = splitLine ? '#f5f3ed' : 'rgba(245, 243, 237, 0.78)';
          ctx.fillText(line.text, sx, y);
          if (splitLine && si < slots.length - 1) {
            // Molten rim glyph accent right at the canyon edge
            ctx.fillStyle = 'rgba(255, 42, 20, 0.85)';
            ctx.fillRect(sx + line.width + 4, y + 4, 2, BODY_LH - 8);
          }
          islands += 1;
          cursor = range.end;
        }
        y += BODY_LH;
      }
      const ms = performance.now() - t0;
      metricEl.textContent = `${islands} carved segments · ${nodes.length} rift nodes · ${ms.toFixed(2)} ms Pretext`;
    }
  };
}
