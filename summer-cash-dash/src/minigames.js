// Short canvas mini-games for odd jobs and ShineCam videos. Nobody can fail: every game ends with 1-3 stars.
// Controls: touch/mouse directly on the canvas, or the stick/keys move a cursor (or the mower) and A/E/Space taps.
import { panel, h, btn, confetti } from "./ui.js";
import { Input } from "./input.js";
import { sfx, speak } from "./audio.js";
import { clamp, rand, pick } from "./util.js";

export const Mini = { active: false };

const GAMES = {};
export function playMini(kind, o = {}) {
  const game = GAMES[kind]();
  const W = 720, H = 440;
  const cv = h("canvas", { width: W, height: H, class: "minicv" });
  const info = h("div", { class: "minihint" }, game.hint);
  const p = panel({ title: o.title || game.title, icon: o.icon, cls: "mini", wide: true, sayKey: "mini", sayText: (o.title || game.title) + ". " + game.hint, onClose: () => { Mini.active = false; running = false; o.onEnd && o.onEnd(); } });
  p.body.append(info, h("div", { class: "minibox" }, cv));
  Mini.active = true;
  const g = cv.getContext("2d");
  const ptr = { x: W / 2, y: H / 2, down: false, tap: false, on: false };
  const toLocal = (e) => { const r = cv.getBoundingClientRect(); ptr.x = (e.clientX - r.left) / r.width * W; ptr.y = (e.clientY - r.top) / r.height * H; };
  cv.addEventListener("pointerdown", (e) => { toLocal(e); ptr.down = true; ptr.tap = true; ptr.on = true; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => { toLocal(e); ptr.on = true; });
  cv.addEventListener("pointerup", () => { ptr.down = false; });
  cv.style.touchAction = "none";
  game.init && game.init(W, H, ptr);
  let running = true, last = performance.now(), t = 0, finished = false;
  Input.clear();
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    // stick/keys move the cursor
    if (Input.moving()) { ptr.x = clamp(ptr.x + Input.move.x * 420 * dt, 0, W); ptr.y = clamp(ptr.y - Input.move.y * 420 * dt, 0, H); ptr.on = true; }
    const act = Input.take("act");
    if (act) ptr.tap = true;
    const pressing = ptr.down || Input.keys.has("Space") || Input.keys.has("KeyE") || act;
    if (!finished) {
      game.update(dt, t, ptr, pressing);
      if (game.done) { finished = true; end(); }
    }
    ptr.tap = false;
    g.clearRect(0, 0, W, H);
    game.draw(g, W, H, t, ptr);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  function end() {
    const stars = game.stars || 1;
    sfx.yay(); if (stars === 3) confetti(40);
    const words = ["Nice try!", "Good job!", "Amazing!"][stars - 1];
    speak(words, "mini_" + stars);
    const box = h("div", { class: "miniend" }, h("div", { class: "stars" }, "⭐".repeat(stars) + "☆".repeat(3 - stars)), h("div", { class: "big" }, words),
      btn(o.doneLabel || "Done", () => { running = false; Mini.active = false; p.close(true); o.onDone && o.onDone(stars); }, { icon: o.doneIcon || "✅", cls: "go" }));
    p.body.append(box);
    setTimeout(() => box.querySelector("button")?.classList.add("pad-focus"), 50);
  }
  return p;
}
const starsByTime = (t, a, b) => (t < a ? 3 : t < b ? 2 : 1);
function cursor(g, ptr, emoji, size = 54) {
  if (!ptr.on) return;
  g.font = size + "px 'Segoe UI Emoji','Apple Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(emoji, ptr.x, ptr.y);
}
function sky(g, W, H, top = "#bde0fe", bottom = "#e0f7ff") { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
function emoji(g, e, x, y, s) { g.font = s + "px 'Segoe UI Emoji','Apple Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e, x, y); }

// ---------------------------------------------------------------- car wash
GAMES.carwash = () => {
  const mud = [];
  const G = {
    title: "Wash the car", hint: "Scrub off all the mud! Drag your finger, or move the sponge.",
    init(W, H) { for (let i = 0; i < 16; i++) mud.push({ x: rand(150, 570), y: rand(170, 300), r: rand(18, 34), a: 1 }); },
    update(dt, t, ptr, pressing) {
      const scrub = pressing || ptr.on;
      if (!scrub) return;
      for (const m of mud) if (m.a > 0 && Math.hypot(m.x - ptr.x, m.y - ptr.y) < m.r + 34) { m.a -= dt * (pressing ? 2.6 : 1.3); if (m.a <= 0) { m.a = 0; sfx.hit(); } }
      if (mud.every((m) => m.a <= 0)) { G.done = true; G.stars = starsByTime(t, 14, 26); }
    },
    draw(g, W, H, t, ptr) {
      sky(g, W, H); g.fillStyle = "#adb5bd"; g.fillRect(0, 340, W, 100);
      g.fillStyle = "#e63946"; round(g, 120, 160, 480, 150, 40); g.fill();
      g.fillStyle = "#e63946"; round(g, 220, 90, 280, 100, 34); g.fill();
      g.fillStyle = "#bde0fe"; round(g, 240, 105, 110, 70, 14); g.fill(); round(g, 370, 105, 110, 70, 14); g.fill();
      g.fillStyle = "#222"; for (const x of [210, 510]) { g.beginPath(); g.arc(x, 312, 42, 0, 7); g.fill(); g.fillStyle = "#ccc"; g.beginPath(); g.arc(x, 312, 16, 0, 7); g.fill(); g.fillStyle = "#222"; }
      for (const m of mud) if (m.a > 0) { g.globalAlpha = m.a; g.fillStyle = "#7f5539"; g.beginPath(); g.arc(m.x, m.y, m.r, 0, 7); g.fill(); }
      g.globalAlpha = 1;
      const left = mud.filter((m) => m.a > 0).length;
      g.fillStyle = "#3d405b"; g.font = "bold 26px Trebuchet MS"; g.textAlign = "left"; g.fillText("Mud left: " + left, 20, 36);
      cursor(g, ptr, "🧽", 60);
    }
  };
  return G;
};
function round(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---------------------------------------------------------------- mow the lawn
GAMES.mow = () => {
  const cols = 12, rows = 7, cell = 52, ox = 48, oy = 50;
  const grass = new Array(cols * rows).fill(1);
  const mower = { x: ox + 20, y: oy + 20 };
  const G = {
    title: "Mow the lawn", hint: "Drive the mower over all the tall grass!",
    init(W, H, ptr) { ptr.on = false; },
    update(dt, t, ptr, pressing) {
      if (ptr.down) { const dx = ptr.x - mower.x, dy = ptr.y - mower.y, d = Math.hypot(dx, dy); if (d > 4) { mower.x += dx / d * Math.min(d, 300 * dt); mower.y += dy / d * Math.min(d, 300 * dt); } }
      else if (Input.moving()) { mower.x += Input.move.x * 300 * dt; mower.y -= Input.move.y * 300 * dt; }
      mower.x = clamp(mower.x, ox, ox + cols * cell); mower.y = clamp(mower.y, oy, oy + rows * cell);
      const cx = Math.floor((mower.x - ox) / cell), cy = Math.floor((mower.y - oy) / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const x = cx + i, y = cy + j; if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const ccx = ox + (x + 0.5) * cell, ccy = oy + (y + 0.5) * cell;
        if (Math.hypot(ccx - mower.x, ccy - mower.y) < 44 && grass[y * cols + x]) { grass[y * cols + x] = 0; }
      }
      const left = grass.reduce((a, b) => a + b, 0);
      if (left <= 2) { G.done = true; G.stars = starsByTime(t, 18, 32); }
    },
    draw(g, W, H, t) {
      g.fillStyle = "#95d5b2"; g.fillRect(0, 0, W, H);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const px = ox + x * cell, py = oy + y * cell;
        g.fillStyle = (x + y) % 2 ? "#74c69d" : "#80ccA0"; g.fillRect(px, py, cell, cell);
        if (grass[y * cols + x]) { g.fillStyle = "#2d6a4f"; for (let k = 0; k < 5; k++) { const bx = px + 6 + k * 10; g.beginPath(); g.moveTo(bx, py + cell - 4); g.lineTo(bx + 4 + Math.sin(t * 3 + k + x) * 2, py + 6); g.lineTo(bx + 8, py + cell - 4); g.fill(); } }
      }
      const left = grass.reduce((a, b) => a + b, 0);
      g.fillStyle = "#1b4332"; g.font = "bold 26px Trebuchet MS"; g.textAlign = "left"; g.fillText("Grass left: " + left, 20, 34);
      g.fillStyle = "#e63946"; round(g, mower.x - 26, mower.y - 20, 52, 40, 10); g.fill();
      g.fillStyle = "#222"; for (const dx of [-22, 22]) for (const dy of [-18, 18]) { g.beginPath(); g.arc(mower.x + dx, mower.y + dy, 7, 0, 7); g.fill(); }
      g.strokeStyle = "#333"; g.lineWidth = 5; g.beginPath(); g.moveTo(mower.x, mower.y + 20); g.lineTo(mower.x, mower.y + 44); g.stroke();
    }
  };
  return G;
};

// ---------------------------------------------------------------- water the flowers
GAMES.water = () => {
  const pots = []; let watered = 0, cool = 0;
  const G = {
    title: "Water the flowers", hint: "Tap the droopy flowers to give them water!",
    init(W) { for (let i = 0; i < 6; i++) pots.push({ x: 80 + i * 112, y: 300, droop: i % 2 === 0 ? 1 : 0, glow: 0 }); },
    update(dt, t, ptr) {
      cool -= dt;
      if (cool <= 0) { const dry = pots.filter((p) => !p.droop); if (dry.length) pick(dry).droop = 1; cool = rand(1.1, 1.8); }
      for (const p of pots) p.glow = Math.max(0, p.glow - dt);
      if (ptr.tap) {
        for (const p of pots) if (p.droop && Math.abs(ptr.x - p.x) < 52 && ptr.y > 140 && ptr.y < 380) { p.droop = 0; p.glow = 0.8; watered++; sfx.hit(); }
      }
      if (watered >= 12) { G.done = true; G.stars = starsByTime(t, 16, 26); }
    },
    draw(g, W, H, t, ptr) {
      sky(g, W, H, "#caf0f8", "#fefae0"); g.fillStyle = "#ddb892"; g.fillRect(0, 340, W, 100);
      for (const p of pots) {
        g.fillStyle = "#bc6c25"; g.beginPath(); g.moveTo(p.x - 36, 300); g.lineTo(p.x + 36, 300); g.lineTo(p.x + 26, 360); g.lineTo(p.x - 26, 360); g.fill();
        g.save(); g.translate(p.x, 300); g.rotate(p.droop ? 0.7 : Math.sin(t * 2 + p.x) * 0.05);
        g.strokeStyle = "#2d6a4f"; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -110); g.stroke();
        emoji(g, p.droop ? "🥀" : "🌻", 0, -130, 64);
        g.restore();
        if (p.glow) emoji(g, "💧", p.x, 200 - p.glow * 60, 40);
      }
      g.fillStyle = "#3d405b"; g.font = "bold 26px Trebuchet MS"; g.textAlign = "left"; g.fillText("Flowers watered: " + watered + " / 12", 20, 36);
      cursor(g, ptr, "🚿", 50);
    }
  };
  return G;
};

// ---------------------------------------------------------------- walk the dog (tap to jump)
GAMES.dogwalk = () => {
  const things = []; let y = 0, vy = 0, bones = 0, spawn = 1, dist = 0, splash = 0;
  const G = {
    title: "Walk the dog", hint: "Tap to jump over puddles and grab the bones! 🦴",
    update(dt, t, ptr) {
      dist += dt;
      spawn -= dt;
      if (spawn <= 0) { things.push({ x: 760, kind: Math.random() < 0.55 ? "puddle" : "bone", h: rand(0, 1) < 0.5 ? 0 : 90 }); spawn = rand(0.9, 1.6); }
      if (ptr.tap && y === 0) { vy = 620; sfx.tap(); }
      vy -= 1500 * dt; y = Math.max(0, y + vy * dt); if (y === 0) vy = 0;
      splash = Math.max(0, splash - dt);
      for (const th of things) {
        th.x -= 260 * dt;
        if (!th.hit && Math.abs(th.x - 200) < 40) {
          if (th.kind === "bone" && Math.abs((th.h ? 110 : 20) - (y + 20)) < 60) { th.hit = true; bones++; sfx.coin(); }
          if (th.kind === "puddle" && y < 20) { th.hit = true; splash = 0.6; sfx.miss(); }
        }
      }
      while (things.length && things[0].x < -60) things.shift();
      if (dist > 24) { G.done = true; G.stars = bones >= 8 ? 3 : bones >= 4 ? 2 : 1; }
    },
    draw(g, W, H, t) {
      sky(g, W, H); g.fillStyle = "#95d5b2"; g.fillRect(0, 330, W, 110); g.fillStyle = "#dcd6c8"; g.fillRect(0, 330, W, 26);
      for (let i = 0; i < 6; i++) { const x = ((i * 160 - t * 90) % 960 + 960) % 960 - 100; emoji(g, "🌳", x, 270, 110); }
      for (const th of things) {
        if (th.kind === "puddle") { g.fillStyle = "#48cae4"; g.beginPath(); g.ellipse(th.x, 345, 44, 10, 0, 0, 7); g.fill(); }
        else if (!th.hit) emoji(g, "🦴", th.x, th.h ? 220 : 310, 44);
      }
      emoji(g, "🧒", 120, 300 - Math.abs(Math.sin(t * 8)) * 6, 70);
      g.strokeStyle = "#e63946"; g.lineWidth = 3; g.beginPath(); g.moveTo(140, 300); g.lineTo(190, 320 - y); g.stroke();
      emoji(g, "🐕", 210, 318 - y, 70);
      if (splash) emoji(g, "💦", 210, 300, 50);
      g.fillStyle = "#3d405b"; g.font = "bold 26px Trebuchet MS"; g.textAlign = "left"; g.fillText("Bones: " + bones + "   🏁 " + Math.max(0, Math.ceil(24 - dist)) + "s", 20, 36);
    }
  };
  return G;
};

// ---------------------------------------------------------------- ShineCam rhythm (tap on the beat)
export function rhythmGame(topicIcon, beat = 0.62) {
  return () => {
    const notes = []; let hits = 0, made = 0, fb = null, fbT = 0;
    const TOTAL = 12, tx = 150, speed = 330;
    const G = {
      title: "Film your video!", hint: "Tap when the star reaches the circle!",
      update(dt, t, ptr) {
        if (made < TOTAL && t > 1 + made * beat) { notes.push({ x: 760, hit: false, gone: false }); made++; }
        for (const n of notes) { n.x -= speed * dt; if (!n.hit && !n.gone && n.x < tx - 50) { n.gone = true; fb = "Oops!"; fbT = 0.5; } }
        if (ptr.tap) {
          const n = notes.find((q) => !q.hit && !q.gone && Math.abs(q.x - tx) < 55);
          if (n) { n.hit = true; hits++; fb = Math.abs(n.x - tx) < 24 ? "Perfect!" : "Nice!"; fbT = 0.5; sfx.hit(); } else sfx.miss();
        }
        fbT -= dt;
        if (made >= TOTAL && notes.every((n) => n.hit || n.gone || n.x < -40)) { G.done = true; G.hits = hits; G.stars = hits >= 10 ? 3 : hits >= 6 ? 2 : 1; }
      },
      draw(g, W, H, t) {
        const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#ff8fab"); gr.addColorStop(1, "#8338ec"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
        emoji(g, topicIcon, W - 140, 120, 120 + Math.sin(t * 10) * 6);
        g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(0, 300, W, 80);
        g.strokeStyle = "#fff"; g.lineWidth = 8; g.beginPath(); g.arc(tx, 340, 44, 0, 7); g.stroke();
        for (const n of notes) if (!n.hit && !n.gone && n.x > -40) { g.fillStyle = "#ffbe0b"; g.beginPath(); g.arc(n.x, 340, 32, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = "#fff"; g.stroke(); emoji(g, "⭐", n.x, 342, 40); }
        g.fillStyle = "#fff"; g.font = "bold 28px Trebuchet MS"; g.textAlign = "left"; g.fillText("🔴 REC   " + hits + " / " + TOTAL, 20, 40);
        if (fbT > 0 && fb) { g.font = "bold 44px Trebuchet MS"; g.textAlign = "center"; g.fillText(fb, tx + 40, 250); }
      }
    };
    return G;
  };
}
export function playRhythm(topicIcon, o) { GAMES._rhythm = rhythmGame(topicIcon); return playMini("_rhythm", o); }
