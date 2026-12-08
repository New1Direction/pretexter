import { initAct0 } from './act0-laser-rift.js';
import { initAct1 } from './act1-3d-shell.js';
import { initAct2 } from './act2-fluid-type.js';
import { initAct3 } from './act3-elastic-matrix.js';
import { initAct4 } from './act4-letterpress-physics.js';

(async function bootstrapPortfolio() {
  await document.fonts.ready;
  await Promise.all([
    document.fonts.load('800 84px Syne'),
    document.fonts.load('700 42px Syne'),
    document.fonts.load('500 18px "Space Grotesk"'),
    document.fonts.load('700 18px "Space Grotesk"'),
    document.fonts.load('italic 400 22px "Instrument Serif"'),
    document.fonts.load('400 14px "JetBrains Mono"'),
    document.fonts.load('700 12px "JetBrains Mono"')
  ]);

  const P = window.pretext;
  if (!P) throw new Error('window.pretext failed to load');

  const acts = [
    { id: 'act-0', code: '00', ctrl: initAct0(P) },
    { id: 'act-1', code: '01', ctrl: initAct1(P) },
    { id: 'act-2', code: '02', ctrl: initAct2(P) },
    { id: 'act-3', code: '03', ctrl: initAct3(P) },
    { id: 'act-4', code: '04', ctrl: initAct4(P) }
  ];

  const activeSet = new Set(['act-0']);
  const readoutEl = document.getElementById('hud-act-readout');
  const railButtons = Array.from(document.querySelectorAll('.rail-item'));
  const sections = Array.from(document.querySelectorAll('section[data-act]'));

  const visObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) activeSet.add(entry.target.id);
        else activeSet.delete(entry.target.id);
      }
    },
    { rootMargin: '180px 0px' }
  );

  const chapterObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
          const code = entry.target.getAttribute('data-act');
          if (readoutEl) readoutEl.textContent = `ACT ${code} / 05`;
          for (const btn of railButtons) {
            btn.classList.toggle('active', btn.getAttribute('data-target') === entry.target.id);
          }
        }
      }
    },
    { threshold: [0.45, 0.7] }
  );

  for (const sec of sections) {
    if (sec.id !== 'act-5') visObserver.observe(sec);
    chapterObserver.observe(sec);
  }

  for (const btn of railButtons) {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-target'));
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function toggleCleanMode() {
    document.body.classList.toggle('clean-mode');
  }
  document.getElementById('btn-clean-mode').addEventListener('click', toggleCleanMode);
  document.getElementById('btn-exit-clean').addEventListener('click', toggleCleanMode);

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'h' || e.key === 'H') {
      toggleCleanMode();
      return;
    }
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      const activeIdx = railButtons.findIndex((b) => b.classList.contains('active'));
      const nextIdx = Math.max(0, Math.min(railButtons.length - 1, activeIdx + (e.key === 'PageDown' ? 1 : -1)));
      const target = document.getElementById(railButtons[nextIdx].getAttribute('data-target'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  });

  window.addEventListener('resize', () => {
    for (const a of acts) {
      if (a.ctrl && a.ctrl.onViewportChange) a.ctrl.onViewportChange();
    }
  });

  let lastNow = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    for (const a of acts) {
      if (activeSet.has(a.id) && a.ctrl && a.ctrl.tick) {
        a.ctrl.tick(now, dt);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
