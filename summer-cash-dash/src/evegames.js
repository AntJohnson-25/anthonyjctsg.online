// 2026-12-10 (user): "the family dance time and cousin play time needs to be interactive not just a click of a button".
//  - Dance party = a rhythm game: arrows fall down 4 lanes; tap the matching button (or arrow keys / WASD) as each one
//    reaches the line. Every hit = your kid does that lane's dance move in 3D; a streak makes everyone cheer. Nobody
//    fails: every dance ends with 1-3 stars. Slower for the little ones.
//  - Play time = Money Match, a memory game on the bedroom rug, taking turns with your cousin. Find a pair = you go again.
//    Your cousin plays her own turns (she remembers some cards), or your REAL cousin taps on their own screen (coop.js):
//    the host's game holds the board and sends it; the guest only sends the card they tapped.
import { S } from "./state.js";
import { G } from "./ctx.js";
import { panel, h, btn, confetti } from "./ui.js";
import { sfx } from "./audio.js";

const young = () => !!S && S.age === "little";
const teen = () => !!S && S.age === "teen";

// ================================================================= the rhythm game
// o = { title, icon, onHit(lane, quality), onMiss(), onStreak(n), done(p, stats) }  (done fills the panel with the ending)
export const LANES = [
  { icon: "⬅️", col: "#ff006e", keys: ["ArrowLeft", "KeyA"] },
  { icon: "⬆️", col: "#ffbe0b", keys: ["ArrowUp", "KeyW"] },
  { icon: "⬇️", col: "#3a86ff", keys: ["ArrowDown", "KeyS"] },
  { icon: "➡️", col: "#2ecc71", keys: ["ArrowRight", "KeyD"] }
];
export function rhythmGame(o = {}) {
  const W = 520, H = 170, HIT = 140, LX = (i) => 65 + i * 130;   // (2026-12-12: shorter, so the dancers show above it)
  const travel = young() ? 2.6 : teen() ? 1.5 : 1.9;            // seconds from the top to the line
  const beat = young() ? 0.95 : teen() ? 0.55 : 0.72;            // gap between arrows
  const count = young() ? 14 : 20;
  // the song's arrows: mostly one at a time, a quick double later on (not for the little ones)
  const notes = []; let at = 1.2, lastLane = -1;
  for (let i = 0; i < count; i++) {
    let lane = Math.floor(Math.random() * 4); if (lane === lastLane) lane = (lane + 1 + Math.floor(Math.random() * 3)) % 4;
    lastLane = lane;
    notes.push({ lane, t: at, hit: null });
    at += beat * (!young() && i > count / 2 && i % 4 === 3 ? 0.5 : 1);
  }
  const end = at + travel * 0.4 + 0.6;
  const p = panel({ title: o.title || "Dance party!", icon: o.icon || "💃", cls: "live dance", noClose: true, modal: true });
  const cv = h("canvas", { width: W, height: H, class: "dancecv" });
  const pads = h("div", { class: "dancepads" });
  const stats = { perfect: 0, good: 0, miss: 0, combo: 0, best: 0, score: 0, max: count * 2, stars: 1 };
  let t = 0, last = performance.now(), running = true, said = null, saidT = 0, flash = [0, 0, 0, 0];
  LANES.forEach((L, i) => {
    const b = h("button", { class: "dpad", style: `background:${L.col}` }, L.icon);
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); hit(i); });
    pads.append(b);
  });
  p.body.append(h("p", { class: "center fine" }, "Tap the arrow when it reaches the line! 🎶"), h("div", { class: "dancebox" }, cv), pads);
  const keyMap = {}; LANES.forEach((L, i) => L.keys.forEach((k) => { keyMap[k] = i; }));
  const onKey = (e) => { if (e.code in keyMap && !e.repeat) { e.preventDefault(); e.stopPropagation(); hit(keyMap[e.code]); } };
  addEventListener("keydown", onKey, true);
  const g = cv.getContext("2d");

  function say(txt) { said = txt; saidT = 0.7; }
  function hit(lane) {
    if (!running) return;
    flash[lane] = 0.18;
    // the nearest unplayed arrow in that lane
    let best = null, bd = 9;
    for (const n of notes) if (n.hit === null && n.lane === lane) { const d = Math.abs(n.t - t); if (d < bd) { bd = d; best = n; } }
    const win = young() ? 1.4 : 1;
    if (!best || bd > 0.28 * win) { say("Oops!"); return; }
    best.hit = bd < 0.11 * win ? "perfect" : "good";
    stats[best.hit]++; stats.score += best.hit === "perfect" ? 2 : 1;
    stats.combo++; stats.best = Math.max(stats.best, stats.combo);
    say(best.hit === "perfect" ? "Perfect! ⭐" : "Good!");
    sfx.tap && sfx.tap();
    o.onHit && o.onHit(lane, best.hit);
    if (stats.combo > 0 && stats.combo % 5 === 0) { o.onStreak && o.onStreak(stats.combo); confetti(16); }
  }
  function draw() {
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#2b2d42"; g.fillRect(0, 0, W, H);
    // lanes, pulsing on the beat
    const pulse = 0.5 + 0.5 * Math.cos((t % beat) / beat * Math.PI * 2);
    LANES.forEach((L, i) => {
      g.fillStyle = flash[i] > 0 ? L.col : "rgba(255,255,255,0.07)"; g.globalAlpha = flash[i] > 0 ? 0.35 : 1;
      g.fillRect(LX(i) - 50, 0, 100, H); g.globalAlpha = 1;
    });
    g.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * pulse})`; g.lineWidth = 6;
    g.beginPath(); g.moveTo(10, HIT); g.lineTo(W - 10, HIT); g.stroke();
    LANES.forEach((L, i) => { g.globalAlpha = 0.35; g.font = "40px 'Segoe UI Emoji','Apple Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(L.icon, LX(i), HIT); g.globalAlpha = 1; });
    // the arrows
    g.font = "48px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    for (const n of notes) {
      if (n.hit) continue;
      const y = HIT - (n.t - t) / travel * HIT;
      if (y < -40 || y > H + 40) continue;
      g.fillStyle = LANES[n.lane].col; g.beginPath(); g.arc(LX(n.lane), y, 30, 0, Math.PI * 2); g.fill();
      g.fillText(LANES[n.lane].icon, LX(n.lane), y + 2);
    }
    // what just happened + the streak
    g.font = "bold 26px 'Comic Sans MS','Chalkboard SE',sans-serif"; g.fillStyle = "#fff";
    if (said && saidT > 0) { g.globalAlpha = Math.min(1, saidT * 3); g.fillText(said, W / 2, 40); g.globalAlpha = 1; }
    g.textAlign = "left"; g.font = "bold 20px sans-serif"; g.fillText(stats.combo >= 2 ? `🔥 ${stats.combo} in a row` : "", 14, H - 16);
    g.textAlign = "right"; g.fillText(`⭐ ${stats.score}`, W - 14, H - 16); g.textAlign = "center";
  }
  function frame(now) {
    if (!running || p.closed) { stop(); return; }
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; saidT -= dt;
    for (let i = 0; i < 4; i++) flash[i] -= dt;
    for (const n of notes) if (n.hit === null && t - n.t > 0.3 * (young() ? 1.4 : 1)) { n.hit = "miss"; stats.miss++; stats.combo = 0; say("Missed one!"); o.onMiss && o.onMiss(); }
    draw();
    if (t > end) { finish(); return; }
  }
  function stop() { running = false; G.uiTicks && G.uiTicks.delete(frame); removeEventListener("keydown", onKey, true); }
  function finish() {
    stop();
    const k = stats.score / stats.max;
    stats.stars = k >= 0.75 ? 3 : k >= 0.45 ? 2 : 1;
    p.clear();
    p.body.append(h("div", { class: "bigicon" }, "⭐".repeat(stats.stars)),
      h("p", { class: "center" }, stats.stars === 3 ? "Dance champion! 🏆" : stats.stars === 2 ? "Great moves! 🕺" : "What a fun dance! 💃"),
      h("p", { class: "center fine" }, `${stats.perfect} perfect, ${stats.good} good, best streak ${stats.best}`));
    sfx.yay && sfx.yay(); if (stats.stars === 3) confetti(40);
    o.done && o.done(p, stats);
  }
  last = 0; G.uiTicks.add(frame);   // (ticked by main.js every frame)
  return { panel: p, stats, hit, stop: () => { stop(); p.close(true); }, _skip: () => { for (const n of notes) if (n.hit === null) { t = n.t; hit(n.lane); } t = end + 1; finish(); } };
}

// ================================================================= Money Match (memory)
const FACES = ["🍋", "💵", "🐷", "🪙", "🧸", "🚲", "🏆", "🍦"];
// A new board: 4 pairs for the little ones, 6 for most, 8 for teens.
export function newBoard(names) {
  const pairs = young() ? 4 : teen() ? 8 : 6;
  const cards = [];
  for (let i = 0; i < pairs; i++) cards.push(FACES[i], FACES[i]);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return { cards, owner: cards.map(() => -1), open: [], turn: 0, score: [0, 0], names, busy: false, done: false };
}
// The host's game: runs the turns. o = { names, real (a real cousin plays turn 1), push(st) (send to them),
// onPair(who), onMiss(who), onDone(st) }. Returns { st, flip(i, who) }.
export function memoryHost(o) {
  const st = newBoard(o.names);
  const seen = {};   // what the AI cousin remembers: index -> face
  const M = { st, flip, stopped: false };
  const push = () => { o.push && o.push(st); o.render && o.render(st); };
  function flip(i, who) {
    if (M.stopped || st.done || st.busy || who !== st.turn || st.owner[i] !== -1 || st.open.includes(i)) return false;
    st.open.push(i); seen[i] = st.cards[i];
    sfx.tap && sfx.tap();
    push();
    if (st.open.length < 2) return true;
    st.busy = true;
    setTimeout(() => {
      if (M.stopped) return;
      const [a, b] = st.open;
      if (st.cards[a] === st.cards[b]) {
        st.owner[a] = st.owner[b] = st.turn; st.score[st.turn]++;
        o.onPair && o.onPair(st.turn);
      } else {
        o.onMiss && o.onMiss(st.turn);
        st.turn = 1 - st.turn;
      }
      st.open = []; st.busy = false;
      if (st.owner.every((w) => w !== -1)) st.done = true;
      push();
      if (st.done) { o.onDone && o.onDone(st); return; }
      if (st.turn === 1 && !o.real()) aiTurn();
    }, 1000);
    return true;
  }
  // the AI cousin: remembers a card she's seen about 6 times in 10 (kinder to the little ones)
  function aiTurn() {
    const mem = young() ? 0.4 : teen() ? 0.75 : 0.6;
    const free = st.owner.map((w, i) => (w === -1 ? i : -1)).filter((i) => i >= 0);
    const known = free.filter((i) => seen[i] !== undefined);
    let first = null, second = null;
    for (const i of known) { const j = known.find((k) => k !== i && seen[k] === seen[i]); if (j !== undefined && Math.random() < mem) { first = i; second = j; break; } }
    if (first === null) { const unk = free.filter((i) => seen[i] === undefined); first = (unk.length ? unk : free)[Math.floor(Math.random() * (unk.length ? unk : free).length)]; }
    setTimeout(() => {
      if (!flip(first, 1)) return;
      if (second === null) {
        const j = free.find((k) => k !== first && seen[k] === st.cards[first]);
        second = j !== undefined && Math.random() < mem ? j : free.filter((k) => k !== first)[Math.floor(Math.random() * (free.length - 1))];
      }
      setTimeout(() => flip(second, 1), 750);
    }, 900);
  }
  M.start = () => { push(); };
  M.aiTurn = aiTurn;
  return M;
}
// Draw a board in a panel body. me = which side this screen plays (0 host, 1 the cousin); tap = (i) => ...
export function memoryView(box, me, tap) {
  const status = h("p", { class: "center say" }), score = h("div", { class: "row wrap center mmscore" }), grid = h("div", { class: "mmgrid" });
  box.append(score, status, grid);
  let cells = [];
  return function render(st) {
    if (cells.length !== st.cards.length) {
      grid.replaceChildren(); cells = [];
      grid.style.gridTemplateColumns = "repeat(4, 1fr)";
      st.cards.forEach((_, i) => { const b = h("button", { class: "mmcard" }); b.addEventListener("click", () => tap(i)); grid.append(b); cells.push(b); });
    }
    st.cards.forEach((f, i) => {
      const up = st.owner[i] !== -1 || st.open.includes(i), b = cells[i];
      b.textContent = up ? f : "❓";
      b.className = "mmcard" + (up ? " up" : "") + (st.owner[i] === 0 ? " p0" : st.owner[i] === 1 ? " p1" : "");
      b.disabled = !!(st.done || st.busy || st.turn !== me || up);
    });
    score.replaceChildren(h("span", { class: "pill p0" }, `${st.names[0]}: ${st.score[0]}`), h("span", { class: "pill p1" }, `${st.names[1]}: ${st.score[1]}`));
    const mine = st.turn === me;
    status.textContent = st.done
      ? (st.score[me] > st.score[1 - me] ? "You win! 🏆" : st.score[me] === st.score[1 - me] ? "It's a tie! 🤝" : `${st.names[1 - me]} wins! Good game! 🤝`)
      : mine ? "Your turn: flip two cards! 👆" : `${st.names[st.turn]}'s turn... 👀`;
  };
}
