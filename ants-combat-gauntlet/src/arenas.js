// Layered arenas: each one is a stack of painted layers that slide at their own speed as the
// fighters move, plus light, weather and moving parts. Layers come from tools/build_arenas.py.
// If an arena has not finished loading, game.js falls back to the old flat picture.
(function () {
  'use strict';
  const W = 1280, H = 720, FLOOR = 650, DATA = window.ARENA_LAYERS || {};
  // hz: where the ground starts and how fast it slides there (it reaches 1 at the fighters' feet)
  const CFG = {
    qualify: { s: 1.08, hz: [340, 0.12], sun: [610, 300, 520, '255,226,150', 0.32], smoke: [545, 250, 0.29, '236,226,214'], weeds: 1, dust: '214,160,104', birds: 3 },
    street: { s: 1.04, hz: [490, 0.45], sun: [650, 452, 620, '255,186,96', 0.5], weeds: 1, dust: '255,186,120', birds: 4, spin: { blades: 0.5 },
      glows: [[100, 500, 190, 0.45], [307, 506, 150, 0.4], [929, 506, 150, 0.4], [1175, 506, 170, 0.4]], glowP: 0.74 },
    canyon: { s: 1.04, hz: [500, 0.4], sun: [900, 90, 620, '255,240,200', 0.34], weeds: 1, dust: '240,190,140', birds: 2 },
    graveyard: { s: 1.04, hz: [500, 0.4], sun: [360, 212, 420, '150,190,225', 0.3], fog: '150,190,190', wisps: 10,
      glows: [[620, 600, 230, 0.6], [838, 396, 60, 0.35]], glowP: 0.85 },
    frozen: { s: 1.08, hz: [470, 0.22], sun: [640, 190, 560, '255,214,170', 0.24], snow: 1, glows: [[128, 356, 210, 0.42], [110, 50, 120, 0.3]], glowP: 0.65 },
    mine: { s: 1.08, hz: [440, 0.3], motes: '255,205,140', swing: { lampA: [0.045, 1.5, 0, 158], lampB: [0.05, 1.8, 2, 136], lampC: [0.04, 1.35, 4, 160] },
      lamps: [[392, 322, 200, 0.35], [494, 324, 120, 0.35], [925, 322, 200, 0.35]], glints: [[300, 370], [335, 362], [350, 378], [520, 50], [360, 100], [935, 60], [955, 160], [1240, 240], [1235, 440], [40, 250], [55, 460], [900, 410], [612, 28], [350, 180], [1010, 25]] },
    mission: { s: 1.08, hz: [430, 0.3], sun: [600, 400, 640, '255,232,150', 0.42], dust: '255,214,150', petals: 1, birds: 4, swing: { bell: [0.13, 1.1, 0, 0] } },
  };
  const img = {}, done = {}, asked = {};
  function load(name) {
    if (asked[name] || !DATA[name]) return asked[name] || Promise.resolve();
    img[name] = {};
    return (asked[name] = Promise.all(DATA[name].map((l) => new Promise((res) => {
      const im = new Image(); im.onload = () => { img[name][l.k] = im; res(true); }; im.onerror = () => res(false);
      im.src = `assets/stages/${name}/${l.k}.webp`;
    }))).then((ok) => { done[name] = ok.every(Boolean); }));
  }
  // one after another, so a phone is never decoding seven arenas at once
  const loadAll = (first) => [first, ...Object.keys(DATA).filter((n) => n !== first)].reduce((p, n) => p.then(() => load(n)), Promise.resolve());

  // Before a fight the arena's layers are baked once at final size, so each frame is a
  // handful of plain copies. Only the current arena stays baked (phones are short on memory).
  let bakedFor = '', B = {};
  function bake(name) {
    if (bakedFor === name) return;
    for (const k in B) B[k].width = B[k].height = 0;
    B = {}; bakedFor = name; const C = CFG[name], s = C.s;
    for (const l of DATA[name]) {
      const c = document.createElement('canvas'); c.width = Math.ceil(l.w * s); c.height = Math.ceil(l.h * s); const g = c.getContext('2d', { alpha: !(l.k === 'sky' || l.ground) });
      g.imageSmoothingQuality = 'high'; g.drawImage(img[name][l.k], 0, 0, c.width, c.height);
      B[l.k] = c;
    }
  }
  const discs = {};
  function disc(rgb, hard) {
    const key = rgb + (hard || ''); if (discs[key]) return discs[key];
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    (hard ? [[0, 0.95], [0.62, 0.8], [0.8, 0.3], [1, 0]] : [[0, 1], [0.25, 0.6], [0.55, 0.2], [1, 0]]).forEach(([o, a]) => r.addColorStop(o, `rgba(${rgb},${a})`));
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (discs[key] = c);
  }
  function stamp(c, im, x, y, w, h, a, add) {
    if (a <= 0.004) return;
    c.globalAlpha = Math.min(1, a); if (add) c.globalCompositeOperation = 'lighter';
    c.drawImage(im, x - w / 2, y - h / 2, w, h); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  // repeatable pseudo-random, so weather never touches the game's own dice
  const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const wrap = (v, n) => ((v % n) + n) % n;
  let last = 0, slow = 0, level = 1;
  function pace() { // slow device: thin out the weather, never the picture
    const now = performance.now(), d = now - last; last = now;
    if (d < 250) { slow = d > 30 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 90 && level > 0.3) { level *= 0.6; slow = 0; } }
  }

  function weed(c, i, t, cam, near) {
    const span = 1900, x = wrap(t * (2.1 + i * 0.7) + i * 900, span) - 300 - cam, hop = Math.abs(Math.sin(t * 0.055 + i * 2)), r = near ? 26 : 17, y = (near ? 690 : 584) - r - hop * (near ? 34 : 20);
    if (x < -60 || x > W + 60) return;
    stamp(c, disc('30,14,10'), x, (near ? 692 : 586), r * 2.6 * (1 - hop * 0.3), 12, 0.42);
    c.save(); c.translate(x, y); c.rotate(t * 0.06 + i); c.lineWidth = near ? 2.4 : 1.8;
    for (let k = 0; k < 9; k++) {
      c.strokeStyle = k % 3 ? '#8a5c34' : '#3a2214'; c.beginPath();
      c.ellipse(Math.sin(k * 2.1) * r * 0.16, Math.cos(k * 1.7) * r * 0.16, r * (0.94 - (k % 3) * 0.14), r * (0.42 + (k % 4) * 0.14), k * 0.7, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }
  function bird(c, i, t, cam) {
    const x = wrap(t * (0.55 + i * 0.12) + i * 460, 1700) - 200 - cam * 0.05, y = 150 + i * 34 + Math.sin(t * 0.012 + i) * 16, f = Math.sin(t * 0.16 + i * 1.3) * 6, s = 0.8 + (i % 2) * 0.4;
    c.strokeStyle = 'rgba(40,20,34,0.75)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x - 12 * s, y - f * s); c.quadraticCurveTo(x - 5 * s, y - 3 * s, x, y); c.quadraticCurveTo(x + 5 * s, y - 3 * s, x + 12 * s, y - f * s); c.stroke();
  }

  function back(c, name, cam, t) {
    if (!done[name]) return false;
    pace(); bake(name);
    const C = CFG[name], L = DATA[name], s = C.s, sx = (x) => W / 2 + (x - W / 2) * s, sy = (y) => FLOOR + (y - FLOOR) * s, slide = (y) => cam * (C.hz[1] + ((y - C.hz[0]) / (FLOOR - C.hz[0])) * (1 - C.hz[1]));
    const put = (im, x, y) => c.drawImage(im, Math.round(sx(x)), Math.round(sy(y)));
    const zoom = (f) => { c.save(); c.translate(W / 2, FLOOR); c.scale(s, s); c.translate(-W / 2, -FLOOR); f(); c.restore(); };
    for (const l of L) {
      if (l.k === 'front' || (name === 'mine' && l.k === 'rocks')) continue;
      const im = B[l.k];
      if (l.ground) {
        const top = Math.round(sy(l.y)), rows = Math.min(im.height, H + 16 - top);
        for (let y = 0; y < rows; y += 6) { const h = Math.min(6, rows - y); c.drawImage(im, 0, y, im.width, h, sx(l.x - slide(l.y + y / s)), top + y, im.width, h); }
        zoom(() => {
          if (C.sun) stamp(c, disc(C.sun[3]), C.sun[0] - cam * 0.3, l.y + 40, C.sun[2] * 1.7, 150, C.sun[4] * 0.5, true);
          if (C.weeds) weed(c, 0, t, cam * 0.8, false);
          if (C.fog) for (let i = 0; i < 2; i++) stamp(c, disc(C.fog), wrap(i * 860 + t * (0.32 + i * 0.05), 1900) - 300 - cam * 0.5, 540 + (i % 2) * 22, 760, 110, 0.28 + 0.06 * Math.sin(t * 0.01 + i), false);
        });
        continue;
      }
      let x = l.x - cam * l.p, a = 0; const sw = C.swing && C.swing[l.k];
      if (l.drift) x += Math.sin(t * 0.0009) * 170;
      if (C.spin && C.spin[l.k]) a = t * 0.012; else if (sw) a = Math.sin(t / 60 * sw[1] + sw[2]) * sw[0];
      if (a || sw) {
        const px = l.piv[0] - cam * l.p, py = l.piv[1];
        c.save(); c.translate(sx(px), sy(py)); c.scale(s, s); c.rotate(a);
        if (name === 'mine') { c.strokeStyle = '#17110f'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -80); c.lineTo(0, l.y - py + 8); c.stroke(); }
        c.drawImage(im, l.x - l.piv[0], l.y - l.piv[1], l.w, l.h);
        if (sw && sw[3]) { const f = flick(t, sw[2]); stamp(c, disc('255,150,60'), 0, sw[3] - py, 420, 380, 0.42 * f, true); stamp(c, disc('255,226,150'), 0, sw[3] - py, 70, 80, 0.55 * f, true); }
        c.restore();
      } else put(im, x, l.y);
      if (l.k === 'sky') zoom(() => {
        if (C.sun) stamp(c, disc(C.sun[3]), C.sun[0] - cam * 0.02, C.sun[1], C.sun[2] * 1.5, C.sun[2], C.sun[4] * (0.93 + 0.07 * Math.sin(t * 0.02)), true);
        for (let i = 0; i < (C.birds || 0); i++) bird(c, i, t, cam);
      });
      if (l.k === 'train' && C.smoke) zoom(() => smoke(c, C.smoke, cam, t));
    }
    zoom(() => {
    if (C.glows) C.glows.forEach(([x, y, r, k], i) => stamp(c, disc('255,164,72'), x - cam * C.glowP, y, r * 1.5, r * 1.2, k * flick(t, i * 1.7), true));
    if (C.lamps) C.lamps.forEach(([x, y, r, k], i) => stamp(c, disc('255,150,60'), x - cam * 0.35, y, r * 1.5, r * 1.5, k * flick(t, i * 2.3 + 1), true));
    if (C.glints) C.glints.forEach(([x, y], i) => {
      const k = Math.pow(Math.max(0, Math.sin(t * 0.03 + i * 2.4)), 14); if (k < 0.05) return;
      const gx = x - cam * 0.5, r = 11 * k; c.strokeStyle = `rgba(240,250,255,${k})`; c.lineWidth = 2; c.beginPath(); c.moveTo(gx - r, y); c.lineTo(gx + r, y); c.moveTo(gx, y - r); c.lineTo(gx, y + r); c.stroke();
    });
    if (C.snow) snow(c, cam, t, 0, Math.round(60 * level));
    });
    return true;
  }
  const flick = (t, i) => 0.86 + 0.09 * Math.sin(t * 0.19 + i * 3) + 0.05 * Math.sin(t * 0.47 + i);
  function smoke(c, [x, y, p, rgb], cam, t) {
    for (let i = 0; i < 9; i++) { const k = wrap(t / 420 + i / 9, 1), r = 22 + k * 92; stamp(c, disc(rgb, 1), x - cam * p + k * k * 210 + Math.sin(i * 4 + k * 5) * 10, y - 8 - k * 190, r * 1.25, r, (1 - k) * Math.min(1, k * 8) * 0.62); }
  }
  function snow(c, cam, t, near, n) {
    c.fillStyle = near ? 'rgba(255,255,255,0.92)' : 'rgba(240,248,255,0.8)';
    for (let i = 0; i < n; i++) {
      const z = near ? 1.5 + rnd(i, 3) : 0.4 + rnd(i, 3) * 0.7, x = wrap(rnd(i, 1) * 1400 + t * (0.5 + z * 0.7) + Math.sin(t * 0.02 + i) * 18 - cam * z, 1400) - 60, y = wrap(rnd(i, 2) * 760 + t * (0.7 + z * 1.05), 760) - 20;
      c.beginPath(); c.arc(x, y, near ? 2.6 + z : 1.1 + z * 1.6, 0, Math.PI * 2); c.fill();
    }
  }
  // drawn over the fighters: near scenery, weather, colour of the light, soft dark corners
  function front(c, name, cam, t) {
    if (!done[name]) return;
    const C = CFG[name];
    if (C.fog) for (let i = 0; i < 2; i++) stamp(c, disc(C.fog), wrap(i * 900 - t * (0.5 + i * 0.07), 1950) - 320 - cam * 1.2, 668 + (i % 2) * 20, 820, 120, 0.3 + 0.07 * Math.sin(t * 0.013 + i * 2), false);
    if (C.weeds) weed(c, 1, t * 0.8 + 700, cam * 1.2, true);
    for (const l of DATA[name]) if (l.k === 'front' || (name === 'mine' && l.k === 'rocks')) c.drawImage(B[l.k], Math.round(W / 2 + (l.x - cam * l.p - W / 2) * C.s), Math.round(FLOOR + (l.y - FLOOR) * C.s));
    if (C.snow) snow(c, cam, t, 1, Math.round(26 * level));
    if (C.wisps) for (let i = 0; i < C.wisps * level; i++) { const x = wrap(rnd(i, 1) * 1300 + Math.sin(t * 0.007 + i * 2) * 90 - cam, 1300), y = 470 + rnd(i, 2) * 180 + Math.sin(t * 0.017 + i) * 22, k = 0.5 + 0.5 * Math.sin(t * 0.05 + i * 1.9); stamp(c, disc('170,255,170'), x, y, 34, 34, 0.55 * k, true); stamp(c, disc('240,255,220'), x, y, 9, 9, k, true); }
    const d = C.dust || C.motes;
    if (d) for (let i = 0; i < 34 * level; i++) { const z = 0.5 + rnd(i, 4), x = wrap(rnd(i, 1) * 1340 + t * (C.motes ? 0.12 : 0.9) * z - cam * z, 1340) - 30, y = 330 + rnd(i, 2) * 370 + Math.sin(t * 0.016 * z + i) * 16; c.fillStyle = `rgba(${d},${(0.22 + 0.3 * Math.abs(Math.sin(t * 0.02 + i))).toFixed(2)})`; c.fillRect(x, y, 1.5 + z * 1.6, 1.5 + z * 1.6); }
    if (C.petals) for (let i = 0; i < 12 * level; i++) { const x = wrap(rnd(i, 1) * 1400 + t * (0.7 + rnd(i, 3)) - cam, 1400) - 60, y = wrap(rnd(i, 2) * 760 + t * (0.4 + rnd(i, 4) * 0.4), 760) - 20; c.save(); c.translate(x, y); c.rotate(t * 0.03 + i); c.fillStyle = i % 2 ? '#f27aa8' : '#ffc1d2'; c.beginPath(); c.ellipse(0, 0, 5.5, 2 + 1.4 * Math.sin(t * 0.07 + i), 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.drawImage(vig(), -20, -20, W + 40, H + 40);
  }
  let VIG = null;
  function vig() {
    if (VIG) return VIG; VIG = document.createElement('canvas'); VIG.width = 320; VIG.height = 180; const g = VIG.getContext('2d'), r = g.createRadialGradient(160, 96, 84, 160, 96, 196);
    r.addColorStop(0, 'rgba(10,4,14,0)'); r.addColorStop(1, 'rgba(10,4,14,0.55)'); g.fillStyle = r; g.fillRect(0, 0, 320, 180); return VIG;
  }
  const shadow = (c, x, y, s, a) => stamp(c, disc('12,5,14'), x, y, 178 * s, 34 * s, a);
  const flash = (c, x, y, r, a, rgb) => stamp(c, disc(rgb || '255,214,130'), x, y, r * 2, r * 2, a, true);
  window.Arena = { load, loadAll, back, front, shadow, flash, ready: (n) => !!done[n] };
})();
