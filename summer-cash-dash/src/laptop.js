// 2026-12-22 (user): "the laptop should be playable." Sit down at the desk upstairs, the camera leans in, and the screen
// opens: a real little computer with a desktop, five games (arcade.js), Word Scramble, a drawing app (your picture can be
// the wallpaper), a Music Maker (piano + beat maker), mail (some of it is a trick: learn to spot it), and the things that
// were on it before: Bidaroo, the bank, Sprout Invest (teens), the news. Keys, mouse, touch and a gamepad all work.
// Saved in S.laptop = { best: { game: score }, wall, art, beat, read: [mail ids], day }.
import { G } from "./ctx.js";
import { S, save, sticker, isTeen, clockText } from "./state.js";
import { panel, h, btn, toast, confetti } from "./ui.js";
import { Input } from "./input.js";
import { Mini } from "./minigames.js";
import { sfx, note, drum, audioNow, Music } from "./audio.js";
import { holdAt, letGo } from "./homelife.js";
import { roomShot, HOME } from "./home.js";
import { openOnline, openBank, openInvest } from "./money.js";
import { GAMES, play, starsFor } from "./arcade.js";
import { pick, shuffle, clamp } from "./util.js";

const L = () => { const l = S.laptop = S.laptop || {}; l.best = l.best || {}; l.read = l.read || []; l.wall = l.wall || "beach"; return l; };
const WALLS = {
  beach: ["🏖️", "Beach", "linear-gradient(180deg,#74c0fc 0 52%,#339af0 52% 68%,#ffe8a3 68%)"],
  space: ["🚀", "Space", "radial-gradient(circle at 22% 30%,#fff 0 1.5px,transparent 2px),radial-gradient(circle at 70% 18%,#fff 0 1.5px,transparent 2px),radial-gradient(circle at 48% 66%,#fff 0 1.5px,transparent 2px),radial-gradient(circle at 80% 76%,#ffd166 0 38px,transparent 40px),linear-gradient(160deg,#10002b,#3c096c)"],
  candy: ["🍭", "Candy", "repeating-linear-gradient(45deg,#ffafcc 0 34px,#ffc8dd 34px 68px)"],
  forest: ["🌲", "Forest", "linear-gradient(180deg,#d8f3dc,#52b788 60%,#1b4332)"],
  sunset: ["🌅", "Sunset", "linear-gradient(180deg,#5a189a,#ff5d8f 48%,#ffbe0b 88%)"],
  ocean: ["🐠", "Ocean", "linear-gradient(180deg,#48cae4,#0077b6 60%,#03045e)"]
};
const wallCss = () => { const l = L(); return l.wall === "art" && l.art ? `center / cover url(${l.art})` : (WALLS[l.wall] || WALLS.beach)[2]; };

// ---------------------------------------------------------------- sitting down + getting up
let desk = null;
export function openLaptop() {
  if (desk && desk.p && desk.p.closed) shut();   // (everything was closed at once)
  if (desk) return;
  const up = !!(G.home && G.home.zone === "u"), camYaw = G.camYaw, hg = (G.player && G.player.height) || 1.5;
  desk = { closing: false }; G.lock = 1.4;   // (hands off while you sit down)
  if (up) {
    holdAt(-0.6, 2.42, 0, "seated", HOME.UF + 0.5 - 0.3 * hg + 0.045);
    G.view = roomShot(0.15, 1.5, HOME.UF + 1.5, -0.55, 3.09, HOME.UF + 0.93, 48); G.view.k = 5;
    setTimeout(() => { if (desk && !desk.closing) { G.view = roomShot(-0.55, 2.55, HOME.UF + 1.04, -0.55, 3.09, HOME.UF + 0.94, 40); G.view.k = 4; } }, 550);
    setTimeout(() => { if (desk && !desk.closing) desktop(); }, 1150);
  } else desktop();
  sticker("laptop");
  desk.leave = () => { if (up) { letGo(); G.view = null; G.camYaw = camYaw; } };
}
export const laptopOpen = () => !!desk;
function shut() {
  if (!desk) return; const d = desk; desk = null; d.closing = true; G.covered = false; G.lock = 0; Music.duck(false);
  clearInterval(d.tick); removeEventListener("keydown", typeKeys, true); Input.clear(); save(); d.leave();
}

// ---------------------------------------------------------------- the desktop
function desktop() {
  const p = panel({ title: "My laptop", cls: "lap", say: false, noClose: true, modal: true, onClose: shut });
  desk.p = p; G.covered = true;
  const grid = h("div", { class: "lapgrid" }), clock = h("span", { class: "lapclock" }), scr = h("div", { class: "lapscreen" }, grid,
    h("div", { class: "lapbar" }, h("button", { class: "lapoff", onclick: () => { sfx.tap(); p.close(); } }, "⏻ Shut down"), h("span", { class: "lapname" }, `${S.name}'s laptop`), clock));
  p.body.append(scr);
  const paint = () => {
    if (p.closed) return; const l = L(), unread = mailbox().filter((m) => !l.read.includes(m.id)).length;
    scr.style.background = wallCss(); clock.textContent = clockText(); grid.innerHTML = "";
    const app = (icon, name, fn, badge) => grid.append(h("button", { class: "lapicon", onclick: () => { sfx.tap(); fn(); } }, h("span", { class: "li" }, icon), h("span", { class: "ln" }, name), badge ? h("span", { class: "lb" }, badge) : null));
    for (const id in GAMES) { const b = l.best[id]; app(GAMES[id].icon, GAMES[id].name, () => play(id, { best: b, onEnd: (sc, rec) => scored(id, sc, rec), onClose: paint }), b && starsFor(id, b) ? "⭐".repeat(starsFor(id, b)) : ""); }
    app("🔤", "Word Scramble", () => words(paint), l.best.words ? String(l.best.words) : "");
    app("🎨", "Doodle", () => doodle(paint)); app("🎹", "Music Maker", () => music(paint));
    app("✉️", "Mail", () => mail(paint), unread ? String(unread) : ""); app("🖼️", "Wallpaper", () => walls(paint));
    app("🏷️", "Bidaroo", openOnline); app("🏦", "The bank", openBank); if (isTeen()) app("🌱", "Sprout Invest", openInvest); app("📺", "News", () => G.tvNews && G.tvNews());
  };
  desk.paint = paint; paint(); desk.tick = setInterval(() => { if (p.closed) return shut(); clock.textContent = clockText(); }, 2000);
}
function scored(id, sc, rec) {
  const l = L(); if (rec) { l.best[id] = sc; save(); }
  if (starsFor(id, sc) >= 1) sticker("gamer"); if (Object.keys(GAMES).every((k) => starsFor(k, l.best[k] || 0) === 3)) sticker("arcade");
}
const appPanel = (title, icon, back) => panel({ title, icon, cls: "lap app", say: false, modal: true, onClose: () => { save(); back && back(); } });

// ---------------------------------------------------------------- Word Scramble: money, summer and town words
const WORDS = [["🪙", "coin"], ["🍋", "lemon"], ["🐷", "save"], ["🦆", "duck"], ["🚲", "bike"], ["🌳", "tree"], ["🏊", "pool"], ["🎁", "give"], ["🌞", "sunny"], ["🍦", "cream"], ["👛", "wallet"], ["🏦", "bank"], ["💼", "job"], ["🧽", "wash"], ["🐶", "puppy"],
  ["🥤", "drink"], ["🏷️", "price"], ["📈", "profit"], ["💵", "dollar"], ["🎠", "swing"], ["🏖️", "summer"], ["👫", "cousin"], ["🌻", "garden"], ["🛒", "market"], ["🎨", "paint"], ["🍪", "cookie"], ["🧾", "budget"], ["🤝", "partner"], ["🐖", "savings"], ["💡", "business"], ["📅", "interest"], ["🛍️", "customer"], ["🚚", "delivery"], ["🏆", "champion"], ["🌱", "invest"], ["🍉", "watermelon"], ["🎆", "fireworks"], ["🔭", "telescope"]];
let typing = null;
function typeKeys(e) {   // letters type; they don't open the map or the bag
  if (!typing || Mini.active || e.ctrlKey || e.metaKey) return;
  if (/^Key[A-Z]$/.test(e.code)) { typing(e.code[3].toLowerCase()); e.stopImmediatePropagation(); e.preventDefault(); } else if (e.code === "Backspace") { typing("<"); e.stopImmediatePropagation(); e.preventDefault(); }
}
function words(back) {
  const max = { little: 4, mid: 6, big: 8, teen: 12 }[S.age] || 6, min = { little: 3, mid: 4, big: 5, teen: 6 }[S.age] || 4;
  const deck = shuffle(WORDS.filter(([, w]) => w.length <= max && w.length >= min)); let n = 0, score = 0, wd, got, tiles, hints = 0;
  const p = appPanel("Word Scramble", "🔤", () => { typing = null; back && back(); }), box = h("div", { class: "wordbox" }); p.body.append(box);
  removeEventListener("keydown", typeKeys, true); addEventListener("keydown", typeKeys, true);
  const next = () => { const [e, w] = deck[n % deck.length]; n++; wd = { e, w }; got = []; hints = 0; do { tiles = shuffle([...w].map((c, i) => ({ c, i, used: false }))); } while (w.length > 2 && tiles.map((t) => t.c).join("") === w); draw(); };
  const add = (t) => { if (!t || t.used) return; t.used = true; got.push(t); sfx.tap(); if (got.length === wd.w.length) { const ok = got.map((q) => q.c).join("") === wd.w;
    if (ok) { score += Math.max(1, wd.w.length - hints); sfx.yay(); if (score >= 25) sticker("words"); const l = L(); if (score > (l.best.words || 0)) { l.best.words = score; save(); } typing = null; draw("yes"); setTimeout(() => { if (!p.closed) next(); }, 1100); }
    else { sfx.miss(); draw("no"); setTimeout(() => { if (p.closed) return; for (const q of got) q.used = false; got = []; draw(); }, 650); } } else draw(); };
  const undo = () => { const t = got.pop(); if (t) { t.used = false; draw(); } };
  function draw(st) {
    typing = st ? null : (k) => (k === "<" ? undo() : add(tiles.find((t) => !t.used && t.c === k)));
    box.innerHTML = "";
    box.append(h("div", { class: "bigicon still" }, wd.e), h("div", { class: "slots " + (st || "") }, [...wd.w].map((_, i) => h("span", { class: "slot" }, got[i] ? got[i].c.toUpperCase() : ""))),
      h("div", { class: "row wrap center" }, tiles.map((t) => h("button", { class: "wtile" + (t.used ? " used" : ""), disabled: t.used || !!st, onclick: () => add(t) }, t.c.toUpperCase()))),
      h("div", { class: "row wrap center" }, btn("Undo", undo, { icon: "↩️", cls: "sm" }), btn("Hint", () => { for (const q of got) q.used = false; got = []; hints++; for (let i = 0; i < Math.min(hints, wd.w.length - 1); i++) { const t = tiles.find((q) => !q.used && q.c === wd.w[i]); t.used = true; got.push(t); } draw(); }, { icon: "💡", cls: "sm" }), btn("Skip", next, { icon: "⏭️", cls: "sm" })),
      h("p", { class: "center" }, `Score ${score}   ·   best ${L().best.words || 0}`));
  }
  next();
}

// ---------------------------------------------------------------- Doodle
const INK = ["#212529", "#e63946", "#fb8500", "#ffbe0b", "#43aa57", "#3a86ff", "#8338ec", "#ff5d8f", "#8d5524", "#ffffff"], STAMPS = ["⭐", "❤️", "🌈", "🐶", "🌻", "🍋"];
function doodle(back) {
  const W = 720, H = 440, X0 = 84, p = appPanel("Doodle", "🎨", () => { stop(); back && back(); });
  const cv = h("canvas", { width: W, height: H, class: "minicv arc low" }), g = cv.getContext("2d"), art = document.createElement("canvas"); art.width = W - X0; art.height = H; const a = art.getContext("2d");
  const wipe = () => { a.globalCompositeOperation = "source-over"; a.fillStyle = "#fff"; a.fillRect(0, 0, W, H); }; wipe();
  if (L().art) { const im = new Image(); im.onload = () => a.drawImage(im, 0, 0, W - X0, H); im.src = L().art; }
  let ink = INK[5], size = 8, stamp = null, undoL = [], run = true, x = W / 2, y = H / 2, down = false, was = false, last = performance.now(), padOn = false;
  const snap = () => { undoL.push(a.getImageData(0, 0, W - X0, H)); if (undoL.length > 6) undoL.shift(); };
  const keep = (wall) => { const c = document.createElement("canvas"); c.width = 480; c.height = Math.round(480 * H / (W - X0)); c.getContext("2d").drawImage(art, 0, 0, c.width, c.height); const u = c.toDataURL("image/jpeg", 0.72); if (u.length < 90000) { L().art = u; if (wall) L().wall = "art"; save(); } sticker("doodle"); toast(wall ? "Your picture is the wallpaper now! 🖼️" : "Saved!", { icon: "🎨" }); sfx.coin(); };
  const tools = [...INK.map((c, i) => ({ x: 22 + (i % 2) * 38, y: 24 + Math.floor(i / 2) * 36, r: 15, c, f: () => { ink = c; stamp = null; } })), ...STAMPS.map((e, i) => ({ x: 22 + (i % 2) * 38, y: 210 + Math.floor(i / 2) * 36, r: 16, e, f: () => { stamp = e; } })), ...[4, 9, 20].map((s, i) => ({ x: 16 + i * 26, y: 324, r: 13, s, f: () => { size = s; } }))];
  const hit = (px, py) => tools.find((t) => Math.hypot(t.x - px, t.y - py) < t.r + 4);
  const stroke = (x0, y0, x1, y1) => { a.strokeStyle = ink; a.lineWidth = size; a.lineCap = "round"; a.beginPath(); a.moveTo(x0 - X0, y0); a.lineTo(x1 - X0 + 0.01, y1); a.stroke(); };
  let lx = 0, ly = 0;
  const press = (px, py) => { const t = hit(px, py); if (t) { t.f(); sfx.tap(); return false; } if (px < X0) return false; snap(); if (stamp) { a.font = `${size * 4 + 26}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; a.textAlign = "center"; a.textBaseline = "middle"; a.fillStyle = "#000"; a.fillText(stamp, px - X0, py); sfx.tap(); return false; } lx = px; ly = py; stroke(px, py, px, py); return true; };
  const loc = (e) => { const r = cv.getBoundingClientRect(); x = (e.clientX - r.left) / r.width * W; y = (e.clientY - r.top) / r.height * H; padOn = false; };
  cv.addEventListener("pointerdown", (e) => { loc(e); down = press(x, y); try { cv.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => { loc(e); if (down) { stroke(lx, ly, Math.max(X0, x), y); lx = Math.max(X0, x); ly = y; } });
  for (const n of ["pointerup", "pointercancel"]) cv.addEventListener(n, () => { down = false; });
  const undo = () => { const s = undoL.pop(); if (s) a.putImageData(s, 0, 0); };
  p.body.append(h("div", { class: "minibox" }, cv), h("div", { class: "row wrap center" }, btn("Undo", undo, { icon: "↩️", cls: "sm" }), btn("New page", () => { snap(); wipe(); }, { icon: "📄", cls: "sm" }), btn("Save", () => keep(false), { icon: "💾", cls: "sm go" }), btn("Make it my wallpaper", () => keep(true), { icon: "🖼️", cls: "sm buy" })));
  Mini.active = true; Mini.onBack = () => { stop(); p.close(); }; Input.clear();
  function stop() { if (!run) return; run = false; Mini.active = false; Mini.onBack = null; }
  const frame = (now) => {
    if (!run || p.closed) { stop(); return; } requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // stick / arrows move a pen; hold A / Space to draw; X undoes
    if (Input.moving()) { x = clamp(x + Input.move.x * 330 * dt, 0, W); y = clamp(y - Input.move.y * 330 * dt, 0, H); padOn = true; }
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [], hold = Input.keys.has("Space") || Input.keys.has("KeyE") || pads.some((q) => q.buttons[0] && q.buttons[0].pressed);
    Input.take("act"); if (Input.take("alt")) undo();
    if (padOn) { if (hold && !was) down = press(x, y); if (!hold) down = false; if (down) { stroke(lx, ly, Math.max(X0, x), y); lx = Math.max(X0, x); ly = y; } } was = hold;
    g.fillStyle = "#e9ecef"; g.fillRect(0, 0, W, H); g.drawImage(art, X0, 0);
    for (const t of tools) { const on = t.c ? t.c === ink && !stamp : t.e ? t.e === stamp : t.s === size; g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.fillStyle = t.c || "#fff"; g.fill(); g.lineWidth = on ? 4 : 1.5; g.strokeStyle = on ? "#ff006e" : "#adb5bd"; g.stroke(); if (t.e) { g.font = '18px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000"; g.fillText(t.e, t.x, t.y + 1); } if (t.s) { g.beginPath(); g.arc(t.x, t.y, t.s / 2, 0, 7); g.fillStyle = "#212529"; g.fill(); } }
    if (padOn) { g.beginPath(); g.arc(x, y, size / 2 + 4, 0, 7); g.lineWidth = 3; g.strokeStyle = "#ff006e"; g.stroke(); }
  };
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- Music Maker: a piano and an 8-row beat maker
const KEYS = [["C", 261.63, "A"], ["D", 293.66, "S"], ["E", 329.63, "D"], ["F", 349.23, "F"], ["G", 392, "G"], ["A", 440, "H"], ["B", 493.88, "J"], ["C", 523.25, "K"], ["D", 587.33, "L"]];
const ROWS = [["🎵", (d) => note(659.25, { delay: d, dur: 0.24 })], ["🎶", (d) => note(523.25, { delay: d, dur: 0.24 })], ["🎼", (d) => note(392, { delay: d, dur: 0.24 })], ["🎸", (d) => note(130.81, { delay: d, dur: 0.3, type: "sawtooth", vol: 0.07 })], ["👏", (d) => drum("clap", d, 0.8)], ["🎩", (d) => drum("hat", d, 0.9)], ["🥁", (d) => drum("snare", d, 0.8)], ["🦶", (d) => drum("kick", d, 0.9)]];
const DEMO = ["10010010", "00100001", "01000100", "10001000", "00000000", "11111111", "00100010", "10001010"];
function music(back) {
  const l = L(); let beat = (Array.isArray(l.beat) && l.beat.length === 8 ? l.beat : DEMO).map((r) => [...r].map((c) => c === "1")), on = false, step = 0, at = 0, bpm = l.bpm || 104, tm = 0;
  const p = appPanel("Music Maker", "🎹", () => { clearInterval(tm); typing = null; Music.duck(false); l.beat = beat.map((r) => r.map((c) => (c ? "1" : "0")).join("")); l.bpm = bpm; save(); back && back(); });
  Music.duck(true); removeEventListener("keydown", typeKeys, true); addEventListener("keydown", typeKeys, true);
  const keyB = KEYS.map(([n, f, k]) => h("button", { class: "pkey", onpointerdown: () => hit(f, k), onclick: (e) => { if (!e.detail) hit(f, k); } }, h("b", null, n), h("small", null, k)));
  const hit = (f, k) => { note(f, { dur: 0.7 }); const b = keyB[KEYS.findIndex((q) => q[2] === k)]; b.classList.add("down"); setTimeout(() => b.classList.remove("down"), 160); };
  typing = (c) => { const k = KEYS.find((q) => q[2] === c.toUpperCase()); if (k) hit(k[1], k[2]); };
  const cells = beat.map((r, i) => r.map((v, j) => { const b = h("button", { class: "bcell r" + i + (v ? " on" : "") + (j % 4 === 0 ? " bar" : ""), onclick: () => { beat[i][j] = !beat[i][j]; b.classList.toggle("on", beat[i][j]); if (beat[i][j]) ROWS[i][1](0); } }); return b; }));
  const playB = btn("Play", () => toggle(), { icon: "▶️", cls: "go sm" }), speed = h("span", { class: "pill" }, bpm + " beats");
  const toggle = () => { on = !on; playB.querySelector(".bl").textContent = on ? "Stop" : "Play"; playB.querySelector(".bi").textContent = on ? "⏹️" : "▶️"; step = 0; at = audioNow() + 0.08; if (on) sticker("dj"); };
  const tempo = (d) => { bpm = clamp(bpm + d, 60, 170); speed.textContent = bpm + " beats"; };
  tm = setInterval(() => { if (!on) return; while (at < audioNow() + 0.16) { const s = step, d = Math.max(0, at - audioNow()); beat.forEach((r, i) => { if (r[s]) ROWS[i][1](d); }); setTimeout(() => { if (!p.closed) cells.forEach((r) => r.forEach((c, j) => c.classList.toggle("now", j === s && on))); }, d * 1000); step = (step + 1) % 8; at += 30 / bpm; } }, 40);
  p.body.append(h("div", { class: "piano" }, keyB), h("div", { class: "beats" }, cells.map((r, i) => h("div", { class: "brow" }, h("span", { class: "bn" }, ROWS[i][0]), r))),
    h("div", { class: "row wrap center" }, playB, btn("Slower", () => tempo(-8), { icon: "🐢", cls: "sm" }), speed, btn("Faster", () => tempo(8), { icon: "🐇", cls: "sm" }), btn("Surprise me", () => { beat = beat.map((r, i) => r.map((_, j) => Math.random() < [0.2, 0.2, 0.2, 0.3, 0.12, 0.6, j % 4 === 2 ? 0.9 : 0.06, j % 4 === 0 ? 0.95 : 0.12][i])); cells.forEach((r, i) => r.forEach((c, j) => c.classList.toggle("on", beat[i][j]))); }, { icon: "🎲", cls: "sm" }), btn("Clear", () => { beat = beat.map((r) => r.map(() => false)); cells.flat().forEach((c) => c.classList.remove("on")); }, { icon: "🧹", cls: "sm" })));
}

// ---------------------------------------------------------------- mail: family, friends, and the odd trick
const MAIL = [
  { id: "wel", d: 1, f: "Mom", i: "👩", t: "Your laptop!", b: "Hi sweetie! Dad fixed up the old laptop for you. Have fun, take breaks, and always tell us if a message feels strange. Love you!" },
  { id: "gl1", d: 2, f: "Grandma Lou", i: "👵", t: "How do I send this", b: "HELLO BABY. IS THIS THING ON. COME SEE ME, I HAVE A JOB FOR YOU AND COOKIES. LOVE GRANDMA. HOW DO I TURN OFF THE BIG LETTERS" },
  { id: "sc1", d: 3, f: "BIG PRIZE CENTER", i: "🎰", t: "YOU WON $1,000,000!!!", b: "Congratulations lucky winner!!! Type your password and your home address to get your money NOW! Hurry, only 5 minutes left!", trick: "Nobody gives away a million dollars by mail. Real prizes never ask for your password or address, and tricksters always say HURRY." },
  { id: "may", d: 4, f: "Maya", i: "👧", t: "swings??", b: "I jumped off the park swing and went SO far. Bet you can't beat 4 metres! Pump when you start going forward, that's the secret." },
  { id: "lib", d: 5, f: "Sunny Hollow Library", i: "📚", t: "Summer reading", b: "Did you know? The treehouse bookshelf has a new money idea every day. Read one, then teach it to somebody. That's the best way to remember it!" },
  { id: "sc2", d: 7, f: "Bidarooo Help", i: "🛑", t: "Your account is CLOSED", b: "Dear user, your Bidarooo account has a problem. Click here and tell us your password or we delete everything today.", trick: "Look closely: Bidarooo has an extra O! Tricksters copy real names. When you're not sure, don't click. Open the real app yourself, or ask a grown-up." },
  { id: "leo", d: 8, f: "Leo", i: "👦", t: "HIGH SCORE", b: "I got 20 on Caterpillar Patch. My sister got 26 and she won't stop talking about it. Please beat her for me." },
  { id: "dad", d: 10, f: "Dad", i: "👨", t: "Joke of the week", b: "Why did the coin go to the beach? It wanted to be a sand dollar! ... I'll be here all summer." },
  { id: "sc3", d: 12, f: "New Friend", i: "❓", t: "hi its me", b: "hey its me your friend from the park!! i lost my phone. can you send me $20 and a picture of your house? dont tell your mom its a surprise", trick: "A real friend never says to keep a secret from your parents. If someone online asks for money, pictures or secrets, show a grown-up right away." },
  { id: "bnk", d: 14, f: "Sunny Hollow Bank", i: "🏦", t: "A little about interest", b: "When you leave money in a CD, the bank pays you extra for waiting. That extra is called interest. The longer you wait, the more it grows. We will never ask for your password in a message." },
  { id: "gl2", d: 17, f: "Grandma Lou", i: "👵", t: "I found the button", b: "Look at me, small letters! I am so proud of how hard you work, baby. Save some, share some, and spend some on something silly." },
  { id: "sc4", d: 20, f: "Free Game Coins Store", i: "🎮", t: "FREE GAME COINS", b: "Get 99,999 free coins! Just download this file and turn off your computer's protection first.", trick: "Free stuff that wants you to download a file or turn off protection is a trick. It can break your computer or steal from it." },
  { id: "zoe", d: 23, f: "Zoe", i: "👧", t: "band??", b: "I made a beat on Music Maker with a clap on every 3. You do the piano and we can be a band. We need a name. The Lemon Squeezers?" },
  { id: "mom", d: 27, f: "Mom", i: "👩", t: "So proud", b: "I keep looking at all your stickers on the fridge. You didn't just make money this summer. You learned how money works. That lasts forever." }
];
export const mailbox = () => MAIL.filter((m) => S.day >= m.d).reverse();
function mail(back) {
  const l = L(), p = appPanel("Mail", "✉️", back);
  const list = () => { p.clear(); p.setTitle("Mail"); p.body.append(h("div", { class: "items" }, mailbox().map((m) => h("button", { class: "item mailrow" + (l.read.includes(m.id) ? "" : " new"), onclick: () => { sfx.tap(); open(m); } }, h("span", { class: "ii" }, m.i), h("span", { class: "mt" }, h("b", null, m.f), h("span", null, m.t)), l.read.includes(m.id) ? null : h("span", { class: "tag", style: { background: "#ff006e" } }, "new"))))); };
  const open = (m) => {
    p.clear(); p.setTitle(m.t); const done = () => { if (!l.read.includes(m.id)) l.read.push(m.id); save(); };
    p.body.append(h("p", null, h("span", { class: "ii" }, m.i), " From ", h("b", null, m.f)), h("div", { class: "say" }, m.b));
    // every letter asks the same thing, so a trick doesn't give itself away
    const row = h("div", { class: "row wrap center" }), first = !l.read.includes(m.id), say = (ok, text) => { done(); row.innerHTML = ""; if (ok) { sfx.yay(); } else sfx.boop(); p.body.append(h("div", { class: "say" }, h("b", null, ok ? "🛡️ Good eye! " : "🤔 Careful! "), text)); row.append(btn("Back to mail", list, { icon: "✉️", cls: "go" })); };
    if (first) row.append(btn("It's real", () => { if (m.trick) say(false, "That one was a trick. " + m.trick); else { done(); list(); sfx.coin(); } }, { icon: "👍", cls: "go" }), btn("It's a trick! Delete it", () => { if (m.trick) { say(true, m.trick); l.caught = (l.caught || 0) + 1; confetti(24); if (l.caught >= 3) sticker("scam"); } else say(false, `That one was really from ${m.f}. It's good to check, though! Real ones don't ask for passwords, money or secrets.`); }, { icon: "🗑️" }));
    else { if (m.trick) p.body.append(h("div", { class: "say" }, h("b", null, "🛡️ This was a trick. "), m.trick)); row.append(btn("Back to mail", list, { icon: "✉️", cls: "go" })); }
    p.body.append(row);
  };
  list();
}
function walls(back) {
  const p = appPanel("Wallpaper", "🖼️", back), g = h("div", { class: "grid" }); const set = (k) => { L().wall = k; save(); sfx.coin(); desk && desk.paint(); p.close(); };
  for (const k in WALLS) g.append(h("button", { class: "tap card", onclick: () => set(k) }, h("div", { class: "wallprev", style: { background: WALLS[k][2] } }), h("div", { class: "cn" }, WALLS[k][0] + " " + WALLS[k][1])));
  if (L().art) g.append(h("button", { class: "tap card", onclick: () => set("art") }, h("div", { class: "wallprev", style: { background: `center / cover url(${L().art})` } }), h("div", { class: "cn" }, "🎨 My picture")));
  p.body.append(g); if (!L().art) p.body.append(h("p", { class: "hint center" }, "Draw something in Doodle and it can be your wallpaper!"));
}
export const APPS = { words, doodle, music, mail, walls };   // (the checks)
