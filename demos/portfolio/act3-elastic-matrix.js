export function initAct3(P) {
  const section = document.getElementById('act-3');
  const canvas = document.getElementById('canvas-act3');
  const ctx = canvas.getContext('2d');
  const metricEl = document.getElementById('metric-act3');

  const SIZES = [14, 18, 22, 26, 32, 38, 46, 56, 68, 82, 98, 116];
  const HERO_WORDS = ['ZERO REFLOW', '60 FPS', 'NO DOM', 'PURE MATH'];

  const KP_TEXT =
    "Knuth–Plass dynamic programming solves minimum raggedness across any morphing column width in microseconds.";
  const PRETTY_TEXT =
    "Uncapped prettyWidth prevents ugly orphan words across paragraphs of arbitrary length.";
  const MULTI_TEXT =
    "AGI 春天到了. بدأت الرحلة 🚀 — mixed Latin, CJK, and Arabic measured once.";
  const HAIKU_TEXT = "古池や\n蛙飛びこむ\n水の音";

  const KP_FONT = '500 13px "Space Grotesk", sans-serif';
  const PRETTY_FONT = 'italic 400 17px "Instrument Serif", Georgia, serif';
  const MULTI_FONT = '400 13px "Space Grotesk", sans-serif';
  const HAIKU_FONT = '500 16px "Hiragino Kaku Gothic ProN", "Space Grotesk", sans-serif';
  const RICH_BODY = '500 13px "Space Grotesk", sans-serif';
  const RICH_CHIP = '700 10px "JetBrains Mono", monospace';

  let w = 1280;
  let h = 760;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let safeTopY = 186;
  let driver = 'cursor'; // 'cursor' | 'bpm'
  let soundOn = false;
  let audioCtx = null;

  // Cold-path precomputed handles & ladders
  let titleLadder = [];
  let heroLadders = [];
  let kpWords = [];
  let kpWidths = [];
  let kpSpaceW = 4;
  let prettyPrep = null;
  let multiPrep = null;
  let haikuPrep = null;
  let richPrep = null;
  let richItems = [];

  function buildSizeLadder(word, weight, fam) {
    return SIZES.map((sz) => {
      const font = `${weight} ${sz}px ${fam}`;
      const width = P.measureNaturalWidth(P.prepare(word, font));
      return { sz, font, width };
    });
  }

  function pickLadderFit(ladder, maxW, maxH) {
    let best = ladder[0];
    for (let i = 0; i < ladder.length; i++) {
      const item = ladder[i];
      if (item.width <= maxW && item.sz <= maxH) best = item;
    }
    return best;
  }

  function compileMatrix() {
    const rect = section.getBoundingClientRect();
    w = Math.max(360, Math.round(rect.width));
    h = Math.max(640, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const headEl = section.querySelector('.act-head');
    safeTopY = headEl ? headEl.offsetTop + headEl.offsetHeight + 16 : 186;

    if (titleLadder.length) return; // Prepare all handles strictly once!

    titleLadder = buildSizeLadder('PRETEXT', 800, 'Syne');
    heroLadders = HERO_WORDS.map((hw) => buildSizeLadder(hw, 800, 'Syne'));

    kpWords = KP_TEXT.split(/\s+/);
    const wAB = P.measureNaturalWidth(P.prepare('a b', KP_FONT));
    const wNo = P.measureNaturalWidth(P.prepare('ab', KP_FONT));
    kpSpaceW = Math.max(3, wAB - wNo);
    kpWidths = kpWords.map((tok) => P.measureNaturalWidth(P.prepare(tok, KP_FONT)));

    prettyPrep = P.prepareWithSegments(PRETTY_TEXT, PRETTY_FONT);
    multiPrep = P.prepareWithSegments(MULTI_TEXT, MULTI_FONT);
    haikuPrep = P.prepareWithSegments(HAIKU_TEXT, HAIKU_FONT, { whiteSpace: 'pre-wrap' });

    richItems = [
      { kind: 'text', text: 'Ship ', font: RICH_BODY },
      { kind: 'chip', text: '@maya', font: RICH_CHIP, break: 'never', extraWidth: 12 },
      { kind: 'text', text: "'s ", font: RICH_BODY },
      { kind: 'chip', text: '#zero-reflow', font: RICH_CHIP, break: 'never', extraWidth: 12 },
      { kind: 'text', text: ' layout with ', font: RICH_BODY },
      { kind: 'code', text: 'layoutBox()', font: RICH_CHIP, break: 'never', extraWidth: 10 },
      { kind: 'text', text: ' across morphing cells.', font: RICH_BODY }
    ];
    richPrep = P.rich.prepareRichInline(
      richItems.map((it) => {
        const o = { text: it.text, font: it.font };
        if (it.break) o.break = it.break;
        if (it.extraWidth) o.extraWidth = it.extraWidth;
        return o;
      })
    );
  }

  // Elastic 3x3 column & row weights
  let cw = [1, 1.35, 1];
  let rh = [1, 1.35, 1];
  let targetCw = [1, 1.35, 1];
  let targetRh = [1, 1.35, 1];
  let activeCell = 4;
  let heroIdx = 0;
  let lastBeat = -1;
  const scopeHistory = new Float32Array(72);
  let scopePtr = 0;

  function triggerPulseAudio(isDownbeat) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isDownbeat ? 'sine' : 'triangle';
      const t0 = audioCtx.currentTime;
      osc.frequency.setValueAtTime(isDownbeat ? 115 : 840, t0);
      osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 38 : 220, t0 + 0.08);
      gain.gain.setValueAtTime(isDownbeat ? 0.14 : 0.04, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.095);
    } catch (_) {}
  }

  const ptr = { x: -1, y: -1, inside: false };
  section.addEventListener('pointermove', (e) => {
    const rect = section.getBoundingClientRect();
    ptr.x = e.clientX - rect.left;
    ptr.y = e.clientY - rect.top;
    ptr.inside = true;
  });
  section.addEventListener('pointerleave', () => { ptr.inside = false; });

  canvas.addEventListener('click', () => {
    heroIdx = (heroIdx + 1) % HERO_WORDS.length;
  });

  document.querySelectorAll('[data-a3-drive]').forEach((btn) => {
    btn.addEventListener('click', () => {
      driver = btn.getAttribute('data-a3-drive');
      document.querySelectorAll('[data-a3-drive]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });

  document.getElementById('act3-sound').addEventListener('click', (e) => {
    soundOn = !soundOn;
    e.target.textContent = soundOn ? 'SOUND: ON' : 'SOUND: OFF';
    e.target.classList.toggle('active', soundOn);
    if (soundOn) triggerPulseAudio(true);
  });

  compileMatrix();

  return {
    onViewportChange: compileMatrix,
    tick(now, dt) {
      const sec = now * 0.001;
      const topPad = safeTopY;
      const botPad = 76;
      const sidePad = 24;
      const rightPad = 46;
      const gridW = w - sidePad - rightPad;
      const gridH = h - topPad - botPad;

      // 124 BPM beat clock
      const beatNum = Math.floor(sec * (124 / 60));
      if (driver === 'bpm' && beatNum !== lastBeat) {
        lastBeat = beatNum;
        const col = beatNum % 3;
        const row = Math.floor(beatNum / 3) % 3;
        targetCw = [0.72, 0.72, 0.72];
        targetRh = [0.72, 0.72, 0.72];
        targetCw[col] = 2.05;
        targetRh[row] = 1.95;
        activeCell = row * 3 + col;
        if (beatNum % 2 === 0) heroIdx = (heroIdx + 1) % HERO_WORDS.length;
        triggerPulseAudio(beatNum % 4 === 0);
      } else if (driver === 'cursor') {
        if (ptr.inside && ptr.y > topPad && ptr.y < h - botPad) {
          const nx = Math.max(0, Math.min(1, (ptr.x - sidePad) / gridW));
          const ny = Math.max(0, Math.min(1, (ptr.y - topPad) / gridH));
          const hc = Math.min(2, Math.floor(nx * 3));
          const hr = Math.min(2, Math.floor(ny * 3));
          targetCw = [0.75, 0.75, 0.75];
          targetRh = [0.75, 0.75, 0.75];
          targetCw[hc] = 1.95;
          targetRh[hr] = 1.85;
          activeCell = hr * 3 + hc;
        } else {
          // Gentle organic breathing when cursor isn't hovering
          const a = sec * 0.9;
          targetCw = [1 + 0.35 * Math.sin(a), 1.3 + 0.3 * Math.cos(a * 0.8), 1 - 0.25 * Math.sin(a)];
          targetRh = [1 + 0.25 * Math.cos(a * 1.1), 1.3 + 0.25 * Math.sin(a * 0.7), 1 - 0.2 * Math.cos(a)];
        }
      }

      const k = Math.min(1, dt * 11);
      for (let i = 0; i < 3; i++) {
        cw[i] += (targetCw[i] - cw[i]) * k;
        rh[i] += (targetRh[i] - rh[i]) * k;
      }

      const sumC = cw[0] + cw[1] + cw[2];
      const sumR = rh[0] + rh[1] + rh[2];
      const colWidths = cw.map((v) => (v / sumC) * gridW);
      const rowHeights = rh.map((v) => (v / sumR) * gridH);
      const colXs = [sidePad, sidePad + colWidths[0], sidePad + colWidths[0] + colWidths[1]];
      const rowYs = [topPad, topPad + rowHeights[0], topPad + rowHeights[0] + rowHeights[1]];

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, w, h);

      const t0 = performance.now();

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const cellIdx = r * 3 + c;
          const x = colXs[c];
          const y = rowYs[r];
          const cellW = colWidths[c];
          const cellH = rowHeights[r];

          const isAccent = cellIdx === 0 || cellIdx === 8;
          const isBone = cellIdx === 2 || cellIdx === 6;
          const bg = isAccent ? '#ff2a14' : isBone ? '#f5f3ed' : '#09090d';
          const fg = isAccent ? '#040406' : isBone ? '#040406' : '#f5f3ed';

          ctx.save();
          ctx.beginPath();
          ctx.rect(x, y, cellW, cellH);
          ctx.clip();

          ctx.fillStyle = bg;
          ctx.fillRect(x, y, cellW, cellH);

          const pad = 14;
          const innerW = Math.max(40, cellW - pad * 2);
          const innerH = Math.max(30, cellH - pad * 2);

          if (cellIdx === 0) {
            // Cell 0: Live fitted display mark
            const fit = pickLadderFit(titleLadder, innerW, innerH * 0.72);
            ctx.font = fit.font;
            ctx.fillStyle = fg;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('PRETEXT', x + cellW * 0.5, y + cellH * 0.52);
          } else if (cellIdx === 1) {
            // Cell 1: Live Knuth-Plass DP column
            const groups = P.optimalBreaks(kpWidths, { maxWidth: innerW, spaceWidth: kpSpaceW, lastLineFree: true });
            ctx.font = KP_FONT;
            ctx.fillStyle = fg;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            for (let li = 0; li < groups.length; li++) {
              const ly = y + pad + 18 + li * 18;
              if (ly + 16 > y + cellH - 8) break;
              ctx.fillText(groups[li].map((idx) => kpWords[idx]).join(' '), x + pad, ly);
            }
          } else if (cellIdx === 2) {
            // Cell 2: Live pretext.rich mixed inline + atomic chips
            const ranges = [];
            P.rich.walkRichInlineLineRanges(richPrep, innerW, (rng) => { ranges.push(rng); });
            const lines = ranges.map((rng) => P.rich.materializeRichInlineLineRange(richPrep, rng));
            for (let li = 0; li < lines.length; li++) {
              const ly = y + pad + 20 + li * 22;
              if (ly + 18 > y + cellH - 6) break;
              let fx = x + pad;
              for (const frag of lines[li].fragments) {
                fx += frag.gapBefore;
                const item = richItems[frag.itemIndex];
                if (item.kind === 'chip' || item.kind === 'code') {
                  ctx.fillStyle = item.kind === 'chip' ? '#ff2a14' : '#1b1813';
                  ctx.beginPath();
                  ctx.roundRect(fx, ly, frag.occupiedWidth, 18, item.kind === 'chip' ? 999 : 4);
                  ctx.fill();
                  ctx.fillStyle = '#f5f3ed';
                  ctx.font = item.font;
                  ctx.textAlign = 'left';
                  ctx.textBaseline = 'middle';
                  ctx.fillText(frag.text, fx + item.extraWidth * 0.5, ly + 9.5);
                } else {
                  ctx.fillStyle = fg;
                  ctx.font = item.font;
                  ctx.textAlign = 'left';
                  ctx.textBaseline = 'middle';
                  ctx.fillText(frag.text, fx, ly + 9);
                }
                fx += frag.occupiedWidth;
              }
            }
          } else if (cellIdx === 3) {
            // Cell 3: Live vertical-rl Japanese haiku via layoutWithLines + placeRuns
            const res = P.layoutWithLines(haikuPrep, Math.max(60, innerH - 22), 26);
            const placed = P.placeRuns(res.lines, {
              width: Math.max(60, innerH - 22),
              height: innerW,
              lineHeight: 26,
              writingMode: 'vertical-rl'
            });
            const ox = x + Math.max(pad, (cellW - placed.blockWidth) * 0.5);
            const oy = y + Math.max(pad + 14, (cellH - placed.blockHeight) * 0.5);
            ctx.font = HAIKU_FONT;
            ctx.fillStyle = fg;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (const run of placed.runs) {
              const chars = Array.from(run.text);
              for (let ci = 0; ci < chars.length; ci++) {
                ctx.fillText(chars[ci], ox + run.x + 13, oy + run.y + ci * 19);
              }
            }
          } else if (cellIdx === 4) {
            // Cell 4: Center Kinetic Hero Word
            const fit = pickLadderFit(heroLadders[heroIdx], innerW, innerH * 0.65);
            ctx.font = fit.font;
            ctx.fillStyle = '#ff2a14';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(HERO_WORDS[heroIdx], x + cellW * 0.5, y + cellH * 0.52);
          } else if (cellIdx === 5) {
            // Cell 5: Live uncapped prettyWidth pull quote
            const balW = P.prettyWidth((cwProbe) => {
              let lc = 0;
              let lw = 0;
              P.walkLineRanges(prettyPrep, cwProbe, (rng) => { lc += 1; lw = rng.width; });
              return { lineCount: lc, lastLineWidth: lw };
            }, innerW, { minWidth: Math.min(innerW, 120), minLastLineRatio: 0.3 });
            const out = P.layoutWithLines(prettyPrep, balW, 21);
            ctx.font = PRETTY_FONT;
            ctx.fillStyle = fg;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            for (let li = 0; li < out.lines.length; li++) {
              const ly = y + pad + 20 + li * 21;
              if (ly + 18 > y + cellH - 6) break;
              ctx.fillText(out.lines[li].text, x + pad, ly);
            }
          } else if (cellIdx === 6) {
            // Cell 6: Live Pretext Frame-Time Oscilloscope
            ctx.strokeStyle = '#ff2a14';
            ctx.lineWidth = 2;
            ctx.beginPath();
            const graphY = y + cellH * 0.65;
            for (let si = 0; si < scopeHistory.length; si++) {
              const val = scopeHistory[(scopePtr + si) % scopeHistory.length];
              const gx = x + pad + (si / (scopeHistory.length - 1)) * innerW;
              const gy = graphY - Math.min(innerH * 0.45, val * 18);
              if (si === 0) ctx.moveTo(gx, gy);
              else ctx.lineTo(gx, gy);
            }
            ctx.stroke();
          } else if (cellIdx === 7) {
            // Cell 7: Multilingual CJK + Arabic + Emoji layoutWithLines
            const out = P.layoutWithLines(multiPrep, innerW, 18);
            ctx.font = MULTI_FONT;
            ctx.fillStyle = fg;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            for (let li = 0; li < out.lines.length; li++) {
              const ly = y + pad + 20 + li * 18;
              if (ly + 16 > y + cellH - 6) break;
              ctx.fillText(out.lines[li].text, x + pad, ly);
            }
          } else {
            // Cell 8: Live Dimension Readout
            ctx.font = '700 18px "JetBrains Mono", monospace';
            ctx.fillStyle = fg;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${Math.round(cellW)}×${Math.round(cellH)}`, x + cellW * 0.5, y + cellH * 0.52);
          }

          // Micro cell label
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isAccent ? 'rgba(4,4,6,0.72)' : isBone ? 'rgba(4,4,6,0.55)' : 'rgba(255,42,20,0.9)';
          const LABELS = [
            '01 FIT_SIZE', '02 KNUTH_PLASS', '03 RICH_INLINE',
            '04 VERTICAL_RL', '05 HERO_SLAM', '06 PRETTY_WIDTH',
            '07 PERF_SCOPE', '08 MULTI_SCRIPT', '09 LIVE_METRICS'
          ];
          ctx.fillText(LABELS[cellIdx], x + 10, y + 8);

          // Active cell highlight frame
          ctx.strokeStyle = cellIdx === activeCell ? '#ff2a14' : 'rgba(255,255,255,0.14)';
          ctx.lineWidth = cellIdx === activeCell ? 2 : 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
          ctx.restore();
        }
      }

      const ms = performance.now() - t0;
      scopeHistory[scopePtr] = ms;
      scopePtr = (scopePtr + 1) % scopeHistory.length;
      metricEl.textContent = `9 live Pretext cells reflowing simultaneously · ${ms.toFixed(2)} ms total · 0 DOM reflows`;
    }
  };
}
