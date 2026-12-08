import * as THREE from '../vendor/three.module.js';

export function initAct1(P) {
  const section = document.getElementById('act-1');
  const canvas = document.getElementById('canvas-act1');
  const metricEl = document.getElementById('metric-act1');
  const copyInput = document.getElementById('act1-copy');

  const RINGS = 26;
  const RADIAL_SEGS = 72;
  const TEX_W = 2048;
  const RING_H = 64;
  const TEX_H = RINGS * RING_H; // 1664
  const SHELL_FONT = '700 40px "Space Grotesk", sans-serif';

  let topo = 'hourglass'; // 'hourglass' | 'sphere' | 'helix'
  let pinch = 0.72;
  let stageW = 1280;
  let stageH = 760;
  let prepared = null;

  function compileShellText() {
    const raw = (copyInput.value || 'PRETEXT × 3D TOPOLOGY //').trim();
    const text = `${raw} ${raw} ${raw} ${raw} ${raw} ${raw} `;
    prepared = P.prepareWithSegments(text, SHELL_FONT);
  }

  // Offscreen 2048x1664 CanvasTexture (26 horizontal ring strips)
  const texCanvas = document.createElement('canvas');
  texCanvas.width = TEX_W;
  texCanvas.height = TEX_H;
  const tCtx = texCanvas.getContext('2d');
  const shellTex = new THREE.CanvasTexture(texCanvas);
  shellTex.minFilter = THREE.LinearFilter;
  shellTex.magFilter = THREE.LinearFilter;
  shellTex.colorSpace = THREE.SRGBColorSpace;

  // Three.js Single WebGL Context
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040406');
  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 50);
  camera.position.set(0, 0, 5.4);

  // Build dynamic BufferGeometry: RINGS bands × (RADIAL_SEGS + 1) vertices per band
  // Each band has its own top/bottom vertex ring so UV.u scales independently per band!
  const vertsPerBand = (RADIAL_SEGS + 1) * 2;
  const totalVerts = RINGS * vertsPerBand;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = [];

  for (let b = 0; b < RINGS; b++) {
    const base = b * vertsPerBand;
    for (let s = 0; s < RADIAL_SEGS; s++) {
      const a = base + s * 2;
      const c = a + 1;
      const d = a + 2;
      const e = a + 3;
      indices.push(a, c, d, c, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const uvAttr = new THREE.BufferAttribute(uvs, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(indices);

  const shellMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: shellTex },
      uTime: { value: 0 },
      uWaistV: { value: 0.5 }
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying float vViewZ;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform float uWaistV;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(uTex, vUv);
        if (texel.a < 0.05) discard;
        float face = gl_FrontFacing ? 1.0 : 0.16;
        float waistDist = abs((1.0 - vUv.y) - uWaistV);
        float heat = smoothstep(0.18, 0.0, waistDist);
        vec3 col = mix(texel.rgb, vec3(1.0, 0.16, 0.08), heat * 0.72);
        gl_FragColor = vec4(col * face, texel.a * (gl_FrontFacing ? 0.96 : 0.34));
      }
    `
  });

  const shellMesh = new THREE.Mesh(geo, shellMat);
  shellMesh.rotation.set(0.22, 0, -0.06);
  scene.add(shellMesh);

  // Subtle glowing wireframe equator rings for 3D sculptural depth
  const ringGuideMat = new THREE.LineBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.24 });
  const guideGroup = new THREE.Group();
  shellMesh.add(guideGroup);

  function ringRadiusAt(normY, sec, waistTarget) {
    const maxR = 1.68;
    if (topo === 'hourglass') {
      const d = normY - waistTarget;
      const minR = 1.3 - pinch * 0.98;
      return minR + (maxR - minR) * Math.min(1, Math.pow(Math.abs(d) * 1.95, 1.45));
    }
    if (topo === 'sphere') {
      const theta = normY * Math.PI;
      const sinT = Math.max(0.24, Math.sin(theta));
      const pulse = 1.0 + 0.14 * pinch * Math.sin(normY * 8.0 - sec * 2.6);
      return maxR * 0.96 * sinT * pulse;
    }
    // helix lung
    const wave = 0.5 + 0.5 * Math.sin(normY * Math.PI * 3.2 - sec * 2.4);
    const minR = 1.15 - pinch * 0.72;
    return minR + (maxR - minR) * wave;
  }

  function sizeStage() {
    const rect = section.getBoundingClientRect();
    stageW = Math.max(360, Math.round(rect.width));
    stageH = Math.max(640, Math.round(rect.height));
    renderer.setSize(stageW, stageH, false);
    camera.aspect = stageW / stageH;
    camera.updateProjectionMatrix();
  }

  const drag = { on: false, x: 0, y: 0 };
  const ptr = { yNorm: 0.5, active: false };
  canvas.addEventListener('pointerdown', (e) => {
    drag.on = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  section.addEventListener('pointermove', (e) => {
    const rect = section.getBoundingClientRect();
    ptr.yNorm = Math.max(0.18, Math.min(0.82, (e.clientY - rect.top) / Math.max(1, rect.height)));
    ptr.active = true;
    if (drag.on) {
      shellMesh.rotation.y += (e.clientX - drag.x) * 0.008;
      shellMesh.rotation.x += (e.clientY - drag.y) * 0.006;
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
  });
  window.addEventListener('pointerup', () => { drag.on = false; });

  document.querySelectorAll('[data-a1-topo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      topo = btn.getAttribute('data-a1-topo');
      document.querySelectorAll('[data-a1-topo]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });

  document.getElementById('act1-pinch').addEventListener('input', (e) => {
    pinch = parseInt(e.target.value, 10) / 100;
  });

  copyInput.addEventListener('input', compileShellText);

  compileShellText();
  sizeStage();

  return {
    onViewportChange: sizeStage,
    tick(now, dt) {
      if (!prepared) return;
      const sec = now * 0.001;
      shellMat.uniforms.uTime.value = sec;

      const waistTarget = ptr.active ? ptr.yNorm : 0.5 + Math.sin(sec * 0.9) * 0.22;
      shellMat.uniforms.uWaistV.value = waistTarget;

      if (!drag.on) shellMesh.rotation.y += dt * 0.34;

      // 1. Compute live radius + exact pixel circumference per latitude ring
      const totalH = 3.25;
      const maxR = 1.68;
      const ringRadii = new Float32Array(RINGS + 1);
      for (let i = 0; i <= RINGS; i++) {
        ringRadii[i] = ringRadiusAt(i / RINGS, sec, waistTarget);
      }

      // 2. Stream ONE continuous Pretext cursor across all 26 rings (zero horizontal stretch!)
      tCtx.clearRect(0, 0, TEX_W, TEX_H);
      tCtx.font = SHELL_FONT;
      tCtx.textBaseline = 'middle';

      const t0 = performance.now();
      let cursor = { segmentIndex: 0, graphemeIndex: 0 };
      let minCirc = Infinity;
      let maxCirc = 0;

      for (let b = 0; b < RINGS; b++) {
        const rTop = ringRadii[b];
        const rBot = ringRadii[b + 1];
        const rMid = (rTop + rBot) * 0.5;
        const circPx = Math.max(140, Math.min(TEX_W - 24, Math.round((rMid / maxR) * (TEX_W - 24))));
        if (circPx < minCirc) minCirc = circPx;
        if (circPx > maxCirc) maxCirc = circPx;

        const range = P.layoutNextLineRange(prepared, circPx, cursor);
        let lineText = '';
        let actualW = circPx;
        if (range) {
          const line = P.materializeLineRange(prepared, range);
          lineText = line.text;
          actualW = Math.max(100, line.width);
          cursor = range.end;
        } else {
          cursor = { segmentIndex: 0, graphemeIndex: 0 };
          const r2 = P.layoutNextLineRange(prepared, circPx, cursor);
          if (r2) {
            const l2 = P.materializeLineRange(prepared, r2);
            lineText = l2.text;
            actualW = Math.max(100, l2.width);
            cursor = r2.end;
          }
        }

        const yCanvas = b * RING_H + RING_H * 0.5;
        tCtx.fillStyle = b % 5 === 0 ? '#ff2a14' : '#f5f3ed';
        tCtx.fillText(lineText, 8, yCanvas);

        // Faint latitude rule
        tCtx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        tCtx.fillRect(0, b * RING_H + RING_H - 2, actualW + 16, 1.5);

        // Update vertices & UVs for this band so UV.u maps strictly to [0, (actualW+16)/TEX_W]
        const yTop3D = (0.5 - b / RINGS) * totalH;
        const yBot3D = (0.5 - (b + 1) / RINGS) * totalH;
        const vTop = 1 - (b * RING_H + 4) / TEX_H;
        const vBot = 1 - ((b + 1) * RING_H - 4) / TEX_H;
        const uMax = Math.min(1.0, (actualW + 14) / TEX_W);
        const twistOffset = topo === 'helix' ? (b / RINGS) * 1.1 : 0;

        const base = b * vertsPerBand;
        for (let s = 0; s <= RADIAL_SEGS; s++) {
          const frac = s / RADIAL_SEGS;
          const ang = frac * Math.PI * 2 + twistOffset;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);

          const vIdx0 = (base + s * 2) * 3;
          positions[vIdx0] = rTop * ca;
          positions[vIdx0 + 1] = yTop3D;
          positions[vIdx0 + 2] = rTop * sa;

          const vIdx1 = (base + s * 2 + 1) * 3;
          positions[vIdx1] = rBot * ca;
          positions[vIdx1 + 1] = yBot3D;
          positions[vIdx1 + 2] = rBot * sa;

          const uIdx0 = (base + s * 2) * 2;
          uvs[uIdx0] = frac * uMax;
          uvs[uIdx0 + 1] = vTop;

          const uIdx1 = (base + s * 2 + 1) * 2;
          uvs[uIdx1] = frac * uMax;
          uvs[uIdx1 + 1] = vBot;
        }
      }

      const ms = performance.now() - t0;
      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      shellTex.needsUpdate = true;

      renderer.render(scene, camera);
      metricEl.textContent = `26 live 3D rings · budget ${minCirc}px → ${maxCirc}px · ${ms.toFixed(2)} ms Pretext`;
    }
  };
}
