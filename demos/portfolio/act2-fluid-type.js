export function initAct2(P) {
  const section = document.getElementById('act-2');
  const canvas = document.getElementById('canvas-act2');
  const ctx = canvas.getContext('2d');
  const metricEl = document.getElementById('metric-act2');

  const COPY =
    "Navier–Stokes velocity advection collides with computational typography. Every voxel of curling smoke is thresholded per scanline into live horizontal spans so Pretext can materialize crisp prose exclusively inside swirling fluid plumes — or carve smoking rivers of negative space through a dense wall of text at sixty frames per second without touching a single DOM node. ";

  const FONT = '500 15px "Space Grotesk", sans-serif';
  const LINE_H = 20;

  // Eulerian 2D Fluid Grid (Jos Stam Stable Fluids)
  const NX = 96;
  const NY = 54;
  const SIZE = NX * NY;
  let vx = new Float32Array(SIZE);
  let vy = new Float32Array(SIZE);
  let vx0 = new Float32Array(SIZE);
  let vy0 = new Float32Array(SIZE);
  let dens = new Float32Array(SIZE);
  let dens0 = new Float32Array(SIZE);
  let div = new Float32Array(SIZE);
  let p = new Float32Array(SIZE);
  let curl = new Float32Array(SIZE);

  // Offscreen canvas for upscaling smooth fluid glow
  const fluidCanvas = document.createElement('canvas');
  fluidCanvas.width = NX;
  fluidCanvas.height = NY;
  const fCtx = fluidCanvas.getContext('2d');
  const fluidImg = fCtx.createImageData(NX, NY);

  let w = 1280;
  let h = 760;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let safeTopY = 196;
  let prepared = null;
  let mode = 'inkfill'; // 'inkfill' | 'carve'
  let autoJets = true;
  let vorticity = 0.58;

  function compileFluidCopy() {
    const rect = section.getBoundingClientRect();
    w = Math.max(360, Math.round(rect.width));
    h = Math.max(640, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const headEl = section.querySelector('.act-head');
    safeTopY = headEl ? headEl.offsetTop + headEl.offsetHeight + 18 : 196;

    prepared = P.prepareWithSegments(COPY + COPY + COPY + COPY + COPY, FONT);
  }

  function idx(x, y) {
    const cx = x < 0 ? 0 : x >= NX ? NX - 1 : x;
    const cy = y < 0 ? 0 : y >= NY ? NY - 1 : y;
    return cy * NX + cx;
  }

  function addFluidImpulse(gx, gy, fx, fy, amount) {
    const r = 3;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= r * r) {
          const k = Math.exp(-d2 * 0.28);
          const id = idx(gx + dx, gy + dy);
          vx[id] += fx * k;
          vy[id] += fy * k;
          dens[id] = Math.min(2.2, dens[id] + amount * k);
        }
      }
    }
  }

  function advect(field, field0, u, v, dt, dissipate) {
    for (let y = 1; y < NY - 1; y++) {
      for (let x = 1; x < NX - 1; x++) {
        const id = y * NX + x;
        let px = x - dt * u[id] * NX * 0.5;
        let py = y - dt * v[id] * NY * 0.5;
        if (px < 0.5) px = 0.5;
        if (px > NX - 1.5) px = NX - 1.5;
        if (py < 0.5) py = 0.5;
        if (py > NY - 1.5) py = NY - 1.5;

        const x0 = px | 0;
        const y0 = py | 0;
        const sx = px - x0;
        const sy = py - y0;
        const i00 = y0 * NX + x0;
        const i10 = i00 + 1;
        const i01 = i00 + NX;
        const i11 = i01 + 1;

        const val =
          (1 - sx) * ((1 - sy) * field0[i00] + sy * field0[i01]) +
          sx * ((1 - sy) * field0[i10] + sy * field0[i11]);
        field[id] = val * dissipate;
      }
    }
  }

  function project() {
    for (let y = 1; y < NY - 1; y++) {
      for (let x = 1; x < NX - 1; x++) {
        const id = y * NX + x;
        div[id] = -0.5 * ((vx[id + 1] - vx[id - 1]) / NX + (vy[id + NX] - vy[id - NX]) / NY);
        p[id] = 0;
      }
    }
    for (let iter = 0; iter < 5; iter++) {
      for (let y = 1; y < NY - 1; y++) {
        for (let x = 1; x < NX - 1; x++) {
          const id = y * NX + x;
          p[id] = (div[id] + p[id - 1] + p[id + 1] + p[id - NX] + p[id + NX]) * 0.25;
        }
      }
    }
    for (let y = 1; y < NY - 1; y++) {
      for (let x = 1; x < NX - 1; x++) {
        const id = y * NX + x;
        vx[id] -= 0.5 * (p[id + 1] - p[id - 1]) * NX;
        vy[id] -= 0.5 * (p[id + NX] - p[id - NX]) * NY;
      }
    }
  }

  function stepFluid(dt, sec) {
    if (autoJets) {
      const jet1X = Math.round(NX * (0.28 + 0.08 * Math.sin(sec * 0.9)));
      const jet1Y = Math.round(NY * (0.58 + 0.14 * Math.cos(sec * 0.7)));
      addFluidImpulse(jet1X, jet1Y, Math.cos(sec * 1.1) * 1.6, -1.2 + Math.sin(sec) * 0.6, 0.34);

      const jet2X = Math.round(NX * (0.72 + 0.08 * Math.cos(sec * 0.85)));
      const jet2Y = Math.round(NY * (0.42 + 0.14 * Math.sin(sec * 0.95)));
      addFluidImpulse(jet2X, jet2Y, -Math.cos(sec * 0.9) * 1.6, 1.1 + Math.cos(sec) * 0.5, 0.34);
    }

    // Vorticity confinement for rich curling smoke eddies
    if (vorticity > 0.02) {
      for (let y = 1; y < NY - 1; y++) {
        for (let x = 1; x < NX - 1; x++) {
          const id = y * NX + x;
          curl[id] = (vy[id + 1] - vy[id - 1]) - (vx[id + NX] - vx[id - NX]);
        }
      }
      const strength = vorticity * 0.42;
      for (let y = 2; y < NY - 2; y++) {
        for (let x = 2; x < NX - 2; x++) {
          const id = y * NX + x;
          const dwx = Math.abs(curl[id + 1]) - Math.abs(curl[id - 1]);
          const dwy = Math.abs(curl[id + NX]) - Math.abs(curl[id - NX]);
          const len = Math.sqrt(dwx * dwx + dwy * dwy) + 1e-5;
          const nx = dwx / len;
          const ny = dwy / len;
          vx[id] += ny * curl[id] * strength * dt * 10;
          vy[id] -= nx * curl[id] * strength * dt * 10;
        }
      }
    }

    vx0.set(vx);
    vy0.set(vy);
    advect(vx, vx0, vx0, vy0, dt, 0.992);
    advect(vy, vy0, vx0, vy0, dt, 0.992);
    project();

    dens0.set(dens);
    advect(dens, dens0, vx, vy, dt, 0.986);
  }

  let lastPtr = null;
  section.addEventListener('pointermove', (e) => {
    const rect = section.getBoundingClientRect();
    const gx = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * NX);
    const gy = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * NY);
    if (lastPtr) {
      const fx = Math.max(-3.5, Math.min(3.5, (e.clientX - lastPtr.x) * 0.14));
      const fy = Math.max(-3.5, Math.min(3.5, (e.clientY - lastPtr.y) * 0.14));
      addFluidImpulse(gx, gy, fx, fy, 0.95);
    } else {
      addFluidImpulse(gx, gy, 0.4, -0.8, 0.7);
    }
    lastPtr = { x: e.clientX, y: e.clientY };
  });
  section.addEventListener('pointerleave', () => { lastPtr = null; });

  document.querySelectorAll('[data-a2-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.getAttribute('data-a2-mode');
      document.querySelectorAll('[data-a2-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });

  document.getElementById('act2-jets').addEventListener('click', (e) => {
    autoJets = !autoJets;
    e.target.classList.toggle('active', autoJets);
  });

  document.getElementById('act2-vort').addEventListener('input', (e) => {
    vorticity = parseInt(e.target.value, 10) / 100;
  });

  document.getElementById('act2-clear').addEventListener('click', () => {
    vx.fill(0);
    vy.fill(0);
    dens.fill(0);
  });

  compileFluidCopy();
  // Pre-warm fluid plumes so the act looks lush on first arrival
  for (let i = 0; i < 24; i++) stepFluid(0.032, i * 0.05);

  return {
    onViewportChange: compileFluidCopy,
    tick(now, dt) {
      if (!prepared) return;
      const sec = now * 0.001;
      stepFluid(Math.min(0.033, dt), sec);

      // Render smooth plasma density image
      const data = fluidImg.data;
      for (let i = 0; i < SIZE; i++) {
        const d = Math.min(1.0, dens[i]);
        const pIdx = i * 4;
        data[pIdx] = Math.round(12 + d * 243);
        data[pIdx + 1] = Math.round(8 + d * 48 + Math.pow(d, 2.4) * 165);
        data[pIdx + 2] = Math.round(14 + Math.pow(d, 2.8) * 195);
        data[pIdx + 3] = Math.round(d * 215);
      }
      fCtx.putImageData(fluidImg, 0, 0);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = mode === 'inkfill' ? 0.55 : 0.88;
      ctx.drawImage(fluidCanvas, 0, 0, w, h);
      ctx.restore();

      // Extract horizontal Pretext slots directly from the live Navier-Stokes density grid
      const padX = 34;
      const rightEdge = w - 46;
      const startY = safeTopY;
      const endY = h - 76;
      const thresh = 0.20;
      const minSlotW = 54;

      const t0 = performance.now();
      let cursor = { segmentIndex: 0, graphemeIndex: 0 };
      let y = startY;
      let spanCount = 0;

      ctx.font = FONT;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';

      while (y + LINE_H <= endY) {
        const gy = Math.max(0, Math.min(NY - 1, Math.floor(((y + LINE_H * 0.5) / h) * NY)));
        const rowOff = gy * NX;

        const slots = [];
        let inSpan = false;
        let spanStart = padX;

        for (let gx = 0; gx < NX; gx++) {
          const px = (gx / NX) * w;
          if (px < padX || px > rightEdge) continue;
          const active = mode === 'inkfill' ? dens[rowOff + gx] >= thresh : dens[rowOff + gx] < thresh;
          if (active && !inSpan) {
            inSpan = true;
            spanStart = px;
          } else if (!active && inSpan) {
            inSpan = false;
            if (px - spanStart >= minSlotW) slots.push([spanStart, px - spanStart]);
          }
        }
        if (inSpan) {
          if (rightEdge - spanStart >= minSlotW) slots.push([spanStart, rightEdge - spanStart]);
        }

        for (let si = 0; si < slots.length; si++) {
          const [sx, sw] = slots[si];
          const range = P.layoutNextLineRange(prepared, sw, cursor);
          if (!range) {
            cursor = { segmentIndex: 0, graphemeIndex: 0 };
            continue;
          }
          const line = P.materializeLineRange(prepared, range);
          ctx.fillStyle = mode === 'inkfill' ? '#ffffff' : 'rgba(245, 243, 237, 0.84)';
          ctx.fillText(line.text, sx, y);
          spanCount += 1;
          cursor = range.end;
        }
        y += LINE_H;
      }

      const ms = performance.now() - t0;
      metricEl.textContent = `96×54 Navier–Stokes grid · ${spanCount} fluid-carved spans · ${ms.toFixed(2)} ms Pretext`;
    }
  };
}
