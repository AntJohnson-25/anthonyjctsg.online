// 2026-12-22 (user): "the laptop should be playable." The games on it (laptop.js opens them). Each one is a small canvas
// game that works with keys, touch / mouse and a gamepad, keeps your best score, and has three star scores to beat.
// Nothing here earns money: it's a laptop, not a job.
//   play("snake", { best, onEnd(score) })
import { panel, h, btn, confetti } from "./ui.js";
import { Input } from "./input.js";
import { Mini } from "./minigames.js";
import { S } from "./state.js";
import { sfx } from "./audio.js";
import { clamp, rand, pick } from "./util.js";

const W = 720, H = 440, TAU = Math.PI * 2;
const age = () => ({ little: 0, mid: 1, big: 2, teen: 3 }[S && S.age] ?? 1);   // every game starts at your speed
const rr = (g, x, y, w, hh, r, c) => { g.fillStyle = c; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, hh, r); else g.rect(x, y, w, hh); g.fill(); };
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const emo = (g, e, x, y, s) => { g.font = `${s}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000"; g.fillText(e, x, y); };
const word = (g, t, x, y, s, c = "#fff", al = "left") => { g.font = `bold ${s}px "Trebuchet MS", sans-serif`; g.textAlign = al; g.textBaseline = "middle"; g.fillStyle = c; g.fillText(t, x, y); };
const sky = (g, a, b) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, W, H); };
// little bits that fly off things
function bits() {
  const L = [];
  return { add(x, y, c, n = 8, v = 130) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * v; L.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, t: rand(0.3, 0.7), c }); } },
    step(dt) { for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; if (p.t <= 0) L.splice(i, 1); } },
    draw(g) { for (const p of L) { g.globalAlpha = Math.min(1, p.t * 3); g.fillStyle = p.c; g.fillRect(p.x - 3, p.y - 3, 6, 6); } g.globalAlpha = 1; } };
}

export const GAMES = {
  // ---------------------------------------------------------------- a caterpillar in the vegetable patch
  snake: {
    name: "Caterpillar Patch", icon: "🐛", how: "Eat the food, don't bump your own tail. Arrows, stick, or swipe.", stars: [8, 18, 32],
    make() {
      const N = 24, M = 13, C = 30, oy = 44, foods = ["🍓", "🍎", "🥕", "🍇", "🌽", "🍐"], bz = bits();
      let sn = [[8, 6], [7, 6], [6, 6]], dir = [1, 0], q = [], t = 0, food = null, gold = null, goldT = 0, grow = 0, score = 0;
      const free = () => { for (let k = 0; k < 200; k++) { const p = [Math.floor(rand(0, N)), Math.floor(rand(0, M))]; if (!sn.some((s) => s[0] === p[0] && s[1] === p[1])) return p; } return [0, 0]; };
      const put = () => { food = { p: free(), e: pick(foods) }; }; put();
      const turn = (x, y) => { const l = q.length ? q[q.length - 1] : dir; if ((x === l[0] && y === l[1]) || (x === -l[0] && y === -l[1]) || q.length > 2) return; q.push([x, y]); };
      return {
        get score() { return score; },
        step(dt, I) {
          if (I.dx || I.dy) { if (Math.abs(I.dx) > Math.abs(I.dy)) turn(Math.sign(I.dx), 0); else turn(0, Math.sign(I.dy)); }
          bz.step(dt); if (gold && (goldT -= dt) <= 0) gold = null;
          const every = Math.max(0.07, [0.2, 0.16, 0.13, 0.11][age()] - score * 0.0014);
          if ((t += dt) < every) return; t = 0;
          if (q.length) dir = q.shift();
          const hd = [(sn[0][0] + dir[0] + N) % N, (sn[0][1] + dir[1] + M) % M];   // the edges wrap round: only your tail stops you
          if (sn.slice(0, -1).some((s) => s[0] === hd[0] && s[1] === hd[1])) { this.over = true; return; }
          sn.unshift(hd);
          if (hd[0] === food.p[0] && hd[1] === food.p[1]) { score++; grow++; sfx.hit(); bz.add(hd[0] * C + 15, oy + hd[1] * C + 15, "#ff5d8f"); put(); if (score % 7 === 0) { gold = free(); goldT = 6; } }
          if (gold && hd[0] === gold[0] && hd[1] === gold[1]) { score += 3; gold = null; sfx.coin(); }
          if (grow > 0) grow--; else sn.pop();
        },
        draw(g, tt) {
          g.fillStyle = "#6b4a2b"; g.fillRect(0, 0, W, H);
          for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) { g.fillStyle = (x + y) % 2 ? "#8ccb5e" : "#97d468"; g.fillRect(x * C, oy + y * C, C, C); }
          emo(g, food.e, food.p[0] * C + 15, oy + food.p[1] * C + 16 + Math.sin(tt * 5) * 2, 25);
          if (gold) emo(g, "⭐", gold[0] * C + 15, oy + gold[1] * C + 16, 24 + Math.sin(tt * 9) * 3);
          for (let i = sn.length - 1; i >= 0; i--) { const x = sn[i][0] * C + 15, y = oy + sn[i][1] * C + 15; disc(g, x, y + 2, 14, "rgba(0,0,0,.15)"); disc(g, x, y, i ? 13 : 15, i ? (i % 2 ? "#3fa34d" : "#57c265") : "#2b8a3e"); if (i % 3 === 1) disc(g, x, y, 4, "#ffd43b"); }
          const [x0, y0] = [sn[0][0] * C + 15, oy + sn[0][1] * C + 15]; for (const s of [-1, 1]) { const ex = x0 + dir[0] * 5 - dir[1] * 6 * s, ey = y0 + dir[1] * 5 + dir[0] * 6 * s; disc(g, ex, ey, 5, "#fff"); disc(g, ex + dir[0] * 2, ey + dir[1] * 2, 2.4, "#111"); }
          bz.draw(g);
        }
      };
    }
  },
  // ---------------------------------------------------------------- bricks
  bricks: {
    name: "Brick Buster", icon: "🧱", how: "Keep the ball up and clear the wall. Catch the falling gifts!", stars: [250, 700, 1500],
    make() {
      const bz = bits(), cols = ["#ff595e", "#ff924c", "#ffca3a", "#8ac926", "#1982c4", "#6a4c93"];
      let px = W / 2, pw = [150, 125, 108, 95][age()], wide = 0, level = 0, lives = 3, score = 0, balls = [], bricks = [], gifts = [], stuck = true, combo = 0;
      const speed = () => [230, 280, 330, 370][age()] + level * 18;
      const wall = () => { level++; bricks = []; const rows = Math.min(7, 3 + level);
        for (let r = 0; r < rows; r++) for (let c = 0; c < 12; c++) { const k = level % 4; if (k === 2 && (r + c) % 4 === 0) continue; if (k === 3 && Math.abs(c - 5.5) + r * 0.9 > 7.5) continue; if (k === 0 && c % 4 === 3) continue; bricks.push({ x: 12 + c * 58, y: 58 + r * 24, w: 54, h: 20, c: cols[r % 6], hp: level > 2 && r === 0 ? 2 : 1 }); } };
      const serve = () => { balls = [{ x: px, y: H - 44, vx: 0, vy: 0 }]; stuck = true; combo = 0; };
      wall(); serve();
      return {
        get score() { return score; }, lives: () => lives,
        step(dt, I) {
          bz.step(dt); const w2 = (pw + (wide > 0 ? 60 : 0)) / 2; wide -= dt;
          if (I.on) px += (I.px - px) * Math.min(1, dt * 22); if (I.x) px += I.x * 560 * dt; px = clamp(px, w2 + 4, W - w2 - 4);
          if (stuck) { balls[0].x = px; balls[0].y = H - 44; if (I.tap) { stuck = false; const a = rand(-0.5, 0.5); balls[0].vx = Math.sin(a) * speed(); balls[0].vy = -Math.cos(a) * speed(); sfx.tap(); } }
          else for (const b of balls) for (let n = 0; n < 2; n++) {
            const d = dt / 2; b.x += b.vx * d; b.y += b.vy * d;
            if (b.x < 9 || b.x > W - 9) { b.vx = Math.abs(b.vx) * (b.x < 9 ? 1 : -1); b.x = clamp(b.x, 9, W - 9); }
            if (b.y < 49) { b.vy = Math.abs(b.vy); b.y = 49; }
            if (b.vy > 0 && b.y > H - 38 && b.y < H - 18 && Math.abs(b.x - px) < w2 + 8) { const a = clamp((b.x - px) / w2, -1, 1) * 1.05, v = speed(); b.vx = Math.sin(a) * v; b.vy = -Math.cos(a) * v; b.y = H - 38; combo = 0; sfx.tap(); }
            const i = bricks.findIndex((k) => b.x > k.x - 8 && b.x < k.x + k.w + 8 && b.y > k.y - 8 && b.y < k.y + k.h + 8);
            if (i >= 0) { const k = bricks[i], ox = Math.min(Math.abs(b.x - k.x), Math.abs(b.x - k.x - k.w)), oy = Math.min(Math.abs(b.y - k.y), Math.abs(b.y - k.y - k.h));
              if (ox < oy && (b.x < k.x || b.x > k.x + k.w)) b.vx = Math.abs(b.vx) * (b.x < k.x ? -1 : 1); else b.vy = Math.abs(b.vy) * (b.y < k.y + k.h / 2 ? -1 : 1);
              if (--k.hp <= 0) { bricks.splice(i, 1); combo++; score += 10 + Math.min(40, (combo - 1) * 2); bz.add(k.x + 27, k.y + 10, k.c); if (Math.random() < 0.14) gifts.push({ x: k.x + 27, y: k.y, e: pick(["🍋", "🎾", "🎾", "❤️"]) }); } sfx.hit(); }
          }
          for (const f of gifts) { f.y += 130 * dt; if (f.y > H - 44 && Math.abs(f.x - px) < w2 + 14 && !f.got) { f.got = true; sfx.coin(); score += 25; if (f.e === "🍋") wide = 12; else if (f.e === "❤️") lives = Math.min(5, lives + 1); else { const b = balls.find((q) => q.vy) || balls[0]; for (const s of [-0.5, 0.5]) { const v = speed(), a = Math.atan2(b.vx, -b.vy) + s; balls.push({ x: b.x, y: b.y, vx: Math.sin(a) * v, vy: -Math.abs(Math.cos(a) * v) || -v }); } } } }
          gifts = gifts.filter((f) => !f.got && f.y < H + 20);
          if (!stuck) { balls = balls.filter((b) => b.y < H + 14); if (!balls.length) { if (--lives <= 0) this.over = true; else { sfx.miss(); } serve(); } }
          if (!bricks.length) { score += 100; sfx.yay(); confetti(20); wall(); gifts = []; serve(); }
        },
        draw(g) {
          sky(g, "#14213d", "#3d348b"); g.fillStyle = "rgba(255,255,255,.06)"; for (let i = 0; i < 40; i++) g.fillRect((i * 97) % W, 50 + (i * 53) % 370, 2, 2);
          for (const k of bricks) { rr(g, k.x, k.y, k.w, k.h, 5, k.c); rr(g, k.x + 3, k.y + 2, k.w - 6, 5, 3, "rgba(255,255,255,.35)"); if (k.hp > 1) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.strokeRect(k.x + 1, k.y + 1, k.w - 2, k.h - 2); } }
          const w = pw + (wide > 0 ? 60 : 0); rr(g, px - w / 2, H - 30, w, 14, 7, "#f8f9fa"); rr(g, px - w / 2, H - 30, 18, 14, 7, "#ff006e"); rr(g, px + w / 2 - 18, H - 30, 18, 14, 7, "#ff006e");
          for (const f of gifts) emo(g, f.e, f.x, f.y, 26); for (const b of balls) { disc(g, b.x, b.y, 9, "#fff"); disc(g, b.x - 3, b.y - 3, 3, "#cfe8ff"); }
          bz.draw(g); if (stuck) word(g, "Tap to launch!", W / 2, 300, 26, "#ffd166", "center");
          word(g, "❤️".repeat(lives), W / 2, 23, 18, "#fff", "center");
        }
      };
    }
  },
  // ---------------------------------------------------------------- hopping up the clouds
  hopper: {
    name: "Sky Hopper", icon: "🐸", how: "Hop up the clouds as high as you can. Steer left and right.", stars: [60, 150, 300],
    make() {
      const bz = bits(); let x = W / 2, y = 300, vx = 0, vy = -560, cam = 0, top = 0, face = 1, P = [], next = 380, score = 0, stars = 0;
      const gap = () => Math.min([74, 86, 96, 104][age()], 58 + top * 0.12 + age() * 6);
      const add = () => { const hh = -next / 1, kind = top < 15 ? 0 : Math.random() < 0.16 ? 1 : Math.random() < 0.14 ? 2 : Math.random() < 0.1 ? 3 : 0; P.push({ x: rand(60, W - 60), y: hh, kind, s: rand(40, 90) * (Math.random() < 0.5 ? -1 : 1), star: kind === 0 && Math.random() < 0.13 }); next += gap(); };
      P.push({ x: W / 2, y: 400, kind: 0, base: true }); next = -330; while (next < 300) add();
      return {
        get score() { return score; },
        step(dt, I) {
          bz.step(dt); const want = I.on && I.down ? clamp((I.px - x) / 70, -1, 1) : I.x; vx += (want * 330 - vx) * Math.min(1, dt * 9); if (Math.abs(vx) > 20) face = Math.sign(vx);
          x = (x + vx * dt + W) % W; vy += 1000 * dt; const y0 = y; y += vy * dt;
          for (const p of P) { if (p.kind === 1) { p.x += p.s * dt; if (p.x < 50 || p.x > W - 50) p.s *= -1; } if (p.gone) { p.y += 300 * dt; continue; }
            if (vy > 0 && y0 + 20 <= p.y + 4 && y + 20 >= p.y - 4 && Math.abs(x - p.x) < (p.base ? 200 : 54)) { y = p.y - 20; vy = p.kind === 3 ? -930 : -590; sfx[p.kind === 3 ? "coin" : "tap"](); if (p.kind === 2) p.gone = true; bz.add(x, p.y, "#ffffff", 5, 80); }
            if (p.star && Math.hypot(x - p.x, y - p.y + 38) < 34) { p.star = false; stars++; sfx.hit(); bz.add(p.x, p.y - 38, "#ffd43b", 10); } }
          cam = Math.min(cam, y - 210); top = Math.max(top, (380 - y) / 40); score = Math.floor(top) + stars * 5;
          while (-next > cam - 80) add(); P = P.filter((p) => p.y < cam + H + 60);
          if (y > cam + H + 40) this.over = true;
        },
        draw(g, t) {
          const k = clamp(top / 260, 0, 1); sky(g, k < 0.5 ? "#4cc9f0" : "#240046", k < 0.5 ? "#caf0f8" : "#5a189a");
          g.save(); g.translate(0, -cam);
          for (const p of P) { if (p.base) { rr(g, 0, p.y, W, 60, 0, "#57c265"); rr(g, 0, p.y, W, 8, 0, "#7ddc87"); continue; }
            const c = ["#ffffff", "#ffe5ec", "#ced4da", "#ffd43b"][p.kind]; g.globalAlpha = p.gone ? 0.5 : 1; disc(g, p.x - 26, p.y + 7, 14, c); disc(g, p.x + 26, p.y + 7, 14, c); disc(g, p.x, p.y + 4, 19, c); rr(g, p.x - 40, p.y, 80, 18, 9, c); if (p.kind === 3) emo(g, "⬆️", p.x, p.y + 9, 16); g.globalAlpha = 1; if (p.star) emo(g, "⭐", p.x, p.y - 38 + Math.sin(t * 4 + p.x) * 3, 24); }
          const sq = clamp(vy / 900, -0.25, 0.25); g.save(); g.translate(x, y); g.scale(face * (1 - sq * 0.5), 1 + sq * 0.5); emo(g, "🐸", 0, 0, 42); g.restore();
          bz.draw(g); g.restore();
        }
      };
    }
  },
  // ---------------------------------------------------------------- stacking lemon crates
  stack: {
    name: "Lemon Stack", icon: "🍋", how: "Tap to drop each crate. Line them up!", stars: [8, 16, 30],
    make() {
      const bz = bits(), HH = 30; let st = [{ x: W / 2, w: 210 }], cur = null, dir = 1, cam = 0, score = 0, perfect = 0, scraps = [];
      const next = () => { dir = -dir; cur = { x: dir > 0 ? 60 : W - 60, w: st[st.length - 1].w }; }; next();
      return {
        get score() { return score; },
        step(dt, I) {
          bz.step(dt); const sp = [170, 220, 260, 300][age()] + score * 6; cur.x += dir * sp * dt; if (cur.x > W - 40) dir = -1; if (cur.x < 40) dir = 1;
          cam += (Math.max(0, st.length - 7) * HH - cam) * Math.min(1, dt * 5);
          for (const s of scraps) { s.vy += 900 * dt; s.y += s.vy * dt; } scraps = scraps.filter((s) => s.y < H + 60);
          if (!I.tap) return;
          const b = st[st.length - 1], off = cur.x - b.x, y = H - 40 - st.length * HH + cam;
          if (Math.abs(off) >= (cur.w + b.w) / 2) { this.over = true; sfx.miss(); return; }
          score++;
          if (Math.abs(off) < [12, 9, 7, 6][age()]) { perfect++; cur.x = b.x; if (perfect % 3 === 0) cur.w = Math.min(230, cur.w + 24); bz.add(cur.x, y, "#ffd43b", 14); sfx.coin(); st.push({ x: cur.x, w: cur.w }); }
          else { perfect = 0; const l = Math.max(cur.x - cur.w / 2, b.x - b.w / 2), r = Math.min(cur.x + cur.w / 2, b.x + b.w / 2); scraps.push({ x: off > 0 ? (r + cur.x + cur.w / 2) / 2 : (l + cur.x - cur.w / 2) / 2, y, w: Math.abs(off), vy: 0 }); st.push({ x: (l + r) / 2, w: Math.max(4, r - l) }); sfx.tap(); }
          next();
        },
        draw(g) {
          sky(g, "#ffecb3", "#a5d8ff"); disc(g, 610, 90, 38, "#ffd43b"); rr(g, 0, H - 14 + cam, W, 60, 0, "#57c265");
          const crate = (x, y, w) => { rr(g, x - w / 2, y, w, HH - 2, 4, "#c98b4b"); rr(g, x - w / 2 + 3, y + 4, Math.max(0, w - 6), 7, 2, "#e0a96d"); rr(g, x - w / 2 + 3, y + 16, Math.max(0, w - 6), 7, 2, "#e0a96d"); };
          st.forEach((s, i) => { const y = H - 40 - i * HH + cam; if (y < H + 40) crate(s.x, y, s.w); });
          const y = H - 40 - st.length * HH + cam; crate(cur.x, y - 6, cur.w); for (let k = -1; k <= 1; k++) if (cur.w > 50 + Math.abs(k) * 50) emo(g, "🍋", cur.x + k * 28, y - 16, 22);
          for (const s of scraps) crate(s.x, s.y, s.w); bz.draw(g); if (perfect > 1) word(g, `Perfect x${perfect}!`, W / 2, 76, 28, "#d9480f", "center");
        }
      };
    }
  },
  // ---------------------------------------------------------------- the maze
  maze: {
    name: "Puppy Maze", icon: "🐶", how: "Bring the puppy home. Grab the bones on the way!", stars: [6, 14, 25],
    make() {
      const bz = bits(); let level = 0, score = 0, time = 0, C, cols, rows, wallsR, wallsD, p, bones, home, ox, oy;
      const gen = () => {
        level++; cols = Math.min(18, 7 + age() * 2 + level); rows = Math.min(10, 4 + age() + Math.floor(level / 2)); C = Math.floor(Math.min((W - 30) / cols, (H - 60) / rows)); ox = (W - cols * C) / 2; oy = 48 + (H - 54 - rows * C) / 2;
        wallsR = new Set(); wallsD = new Set(); for (let i = 0; i < cols * rows; i++) { wallsR.add(i); wallsD.add(i); }
        const seen = new Set([0]), stk = [0];
        while (stk.length) { const c = stk[stk.length - 1], x = c % cols, y = (c / cols) | 0, op = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !seen.has(b * cols + a)); if (!op.length) { stk.pop(); continue; } const [a, b] = pick(op), n = b * cols + a; if (a !== x) wallsR.delete(Math.min(c, n)); else wallsD.delete(Math.min(c, n)); seen.add(n); stk.push(n); }
        for (let k = 0; k < cols * rows * 0.06; k++) { const c = Math.floor(rand(0, cols * rows)); if (c % cols < cols - 1) wallsR.delete(c); }   // a few loops: more than one way
        p = { x: 0, y: 0, tx: 0, ty: 0, k: 1, px: 0, py: 0 }; home = [cols - 1, rows - 1]; bones = []; for (let k = 0; k < 2 + Math.min(4, level); k++) bones.push([Math.floor(rand(1, cols)), Math.floor(rand(0, rows))]); time = 30 + cols * 2 - Math.min(20, level * 2);
      }; gen();
      const open = (x, y, a, b) => { const c = y * cols + x; if (a > 0) return x < cols - 1 && !wallsR.has(c); if (a < 0) return x > 0 && !wallsR.has(c - 1); if (b > 0) return y < rows - 1 && !wallsD.has(c); return y > 0 && !wallsD.has(c - cols); };
      return {
        get score() { return score; }, hud: () => `⏱ ${Math.max(0, Math.ceil(time))}`,
        step(dt, I) {
          bz.step(dt); time -= dt; if (time <= 0) { this.over = true; return; }
          if (p.k >= 1) { let a = 0, b = 0; if (I.x || I.y) { if (Math.abs(I.x) > Math.abs(I.y)) a = Math.sign(I.x); else b = Math.sign(I.y); } else if (I.on && I.down) { const dx = I.px - (ox + (p.x + 0.5) * C), dy = I.py - (oy + (p.y + 0.5) * C); if (Math.hypot(dx, dy) > C * 0.6) { if (Math.abs(dx) > Math.abs(dy)) a = Math.sign(dx); else b = Math.sign(dy); if (!open(p.x, p.y, a, b)) { if (a) { a = 0; b = Math.sign(dy); } else { b = 0; a = Math.sign(dx); } } } }
            if ((a || b) && open(p.x, p.y, a, b)) { p.px = p.x; p.py = p.y; p.x += a; p.y += b; p.k = 0; } }
          else { p.k += dt * 7.5; if (p.k >= 1) { const i = bones.findIndex((q) => q[0] === p.x && q[1] === p.y); if (i >= 0) { bones.splice(i, 1); score++; time += 2; sfx.coin(); bz.add(ox + (p.x + 0.5) * C, oy + (p.y + 0.5) * C, "#fff3bf"); } if (p.x === home[0] && p.y === home[1]) { score += 3; sfx.yay(); gen(); } } }
        },
        draw(g, t) {
          g.fillStyle = "#2b9348"; g.fillRect(0, 0, W, H); rr(g, ox - 4, oy - 4, cols * C + 8, rows * C + 8, 6, "#d8f3dc");
          g.strokeStyle = "#1b4332"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.rect(ox, oy, cols * C, rows * C);
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = y * cols + x; if (x < cols - 1 && wallsR.has(c)) { g.moveTo(ox + (x + 1) * C, oy + y * C); g.lineTo(ox + (x + 1) * C, oy + (y + 1) * C); } if (y < rows - 1 && wallsD.has(c)) { g.moveTo(ox + x * C, oy + (y + 1) * C); g.lineTo(ox + (x + 1) * C, oy + (y + 1) * C); } } g.stroke();
          for (const b of bones) emo(g, "🦴", ox + (b[0] + 0.5) * C, oy + (b[1] + 0.5) * C, C * 0.5); emo(g, "🏠", ox + (home[0] + 0.5) * C, oy + (home[1] + 0.5) * C, C * 0.7);
          const k = Math.min(1, p.k), x = p.px + (p.x - p.px) * k, y = p.py + (p.y - p.py) * k; emo(g, "🐶", ox + (x + 0.5) * C, oy + (y + 0.5) * C - Math.abs(Math.sin(k * Math.PI)) * 5, C * 0.66); bz.draw(g);
        }
      };
    }
  }
};

export const starsFor = (id, score) => GAMES[id].stars.filter((s) => score >= s).length;
export function play(id, o = {}) {
  const D = GAMES[id]; let g3 = D.make(), run = true, state = "ready", t = 0, last = performance.now(), best = o.best || 0;
  const cv = h("canvas", { width: W, height: H, class: "minicv arc" }), g = cv.getContext("2d");
  const p = panel({ title: D.name, icon: D.icon, cls: "lap app", say: false, modal: true, onClose: () => stop() });
  const over = h("div", { class: "arcover" });
  p.body.append(h("div", { class: "minibox" }, cv, over));
  Mini.active = true; Mini.onBack = () => { stop(); p.close(true); o.onClose && o.onClose(); };
  function stop() { if (!run) return; run = false; Mini.active = false; Mini.onBack = null; }
  const I = { x: 0, y: 0, dx: 0, dy: 0, px: W / 2, py: H / 2, on: false, down: false, tap: false };
  let sx = 0, sy = 0;
  const loc = (e) => { const r = cv.getBoundingClientRect(); I.px = (e.clientX - r.left) / r.width * W; I.py = (e.clientY - r.top) / r.height * H; I.on = true; };
  cv.addEventListener("pointerdown", (e) => { loc(e); I.down = true; I.tap = true; sx = I.px; sy = I.py; try { cv.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => { loc(e); if (I.down) { const dx = I.px - sx, dy = I.py - sy; if (Math.hypot(dx, dy) > 22) { I.sw = [dx, dy]; sx = I.px; sy = I.py; } } });
  cv.addEventListener("pointerup", () => { I.down = false; }); cv.addEventListener("pointercancel", () => { I.down = false; });
  const show = (...kids) => { over.innerHTML = ""; over.append(...kids); over.style.display = ""; };
  const start = () => { g3 = D.make(); state = "play"; over.style.display = "none"; Input.clear(); Mini.active = true; I.tap = false; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };
  const starRow = (n) => h("div", { class: "stars" }, "⭐".repeat(n) + "☆".repeat(3 - n));
  show(h("div", { class: "bigicon" }, D.icon), h("div", { class: "arcname" }, D.name), h("p", null, D.how), h("p", { class: "fine" }, `Stars at ${D.stars.join(", ")}` + (best ? `   ·   your best: ${best}` : "")), btn("Play", start, { icon: "▶️", cls: "go big" }));
  Input.clear();
  function end() {
    state = "over"; const sc = g3.score, n = starsFor(id, sc), rec = sc > best; if (rec) best = sc;
    o.onEnd && o.onEnd(sc, rec); sfx[rec && sc ? "yay" : "boop"](); if (rec && n) confetti(40);
    show(starRow(n), h("div", { class: "arcname" }, rec && sc ? "New best score!" : "Good game!"), h("div", { class: "arcscore" }, String(sc)), h("p", { class: "fine" }, n < 3 ? `${D.stars[n]} gets the next star. Best: ${best}` : `All three stars! Best: ${best}`),
      h("div", { class: "row wrap center" }, btn("Again", start, { icon: "🔁", cls: "go big" }), btn("Back", () => Mini.onBack && Mini.onBack(), { icon: "🖥️" })));
  }
  const frame = (now) => {
    if (!run || p.closed) { stop(); return; } requestAnimationFrame(frame);
    const dt = Math.min(0.04, (now - last) / 1000); last = now; t += dt;
    if (state !== "play") { if (Input.take("act")) start(); }
    else {
      const mx = Math.abs(Input.move.x) > 0.3 ? Input.move.x : 0, my = Math.abs(Input.move.y) > 0.3 ? -Input.move.y : 0;
      I.x = mx; I.y = my; if (mx || my) I.on = false; if (I.sw) { I.dx = I.sw[0]; I.dy = I.sw[1]; I.sw = null; } else { I.dx = mx; I.dy = my; }
      if (Input.take("act")) I.tap = true;
      g3.step(dt, I); I.tap = false; if (g3.over) end();
    }
    g3.draw(g, t); rr(g, 0, 0, W, 44, 0, "rgba(15,20,40,.72)"); word(g, `Score ${g3.score}`, 16, 23, 22); word(g, (g3.hud ? g3.hud() + "   " : "") + `Best ${Math.max(best, g3.score)}`, W - 16, 23, 20, "#ffd166", "right");
  };
  requestAnimationFrame(frame);
  return { p, start, end: () => { g3.over = true; }, get game() { return g3; }, get state() { return state; } };
}
