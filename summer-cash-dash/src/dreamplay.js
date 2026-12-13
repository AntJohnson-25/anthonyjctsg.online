// 2026-12-12 (user): "when we obtain our summer goal we should have the option to enjoy it. Bike riding, puppy playing,
// all goals need to be playable." Something to DO with every dream you save up for:
//   bike      - the Bike Trail: glowing rings round the home + park blocks, against the clock (best time kept)
//   kart      - the Turbo Lap: rings all the way round the outer ring road in your turbo golf cart
//   puppy     - playtime: name your puppy, throw the ball for it (it fetches it back), and tricks (sit, spin, beg, roll)
//   art       - paint a picture in the art studio; it goes up on the easel outside (your last few are kept)
//   treehouse - walks you to it (climbing up, the telescope, filming: treehouse.js)
// Ways in: "Try it now!" when you get the dream (screens.js buyDream), the 🌟 My dreams tile at home, and a spot out in
// the town for each one (dreamSpots, main.js's action button).
// No money: this is the fun you saved up for. A sticker the first time, and best times / fetch counts in S.fun.
import * as THREE from "three";
import { G } from "./ctx.js";
import { S, save, sticker } from "./state.js";
import * as E from "./econ.js";
import { npcs } from "./npcs.js";
import { makeTrail } from "./hometrail.js";
import { panel, h, btn, toast, pop, confetti, blocking } from "./ui.js";
import { sfx } from "./audio.js";
import { collide } from "./world.js";

export const PUPPY_NAMES = ["Sunny", "Biscuit", "Pepper", "Waffles", "Scout", "Honey", "Ziggy", "Mochi"];
// the start / finish gate on the road in front of home (the trail loops back to it)
const GATE = { x: -40, z: -60 };
const COURSES = {
  bike: { name: "Bike Trail", icon: "🚲", ring: 2.1, pass: 3.4, stars: [44, 56], sticker: "biketrail",
    pts: [[-20, -60], [0, -60], [20, -60], [20, -40], [20, -20], [0, -20], [-20, -20], [-40, -20], [-60, -20], [-60, -40], [-60, -60], [-40, -60]] },
  kart: { name: "Turbo Lap", icon: "🏁", ring: 3.1, pass: 4.6, stars: [64, 80], sticker: "turbolap",
    pts: [[-20, -60], [20, -60], [60, -60], [60, -20], [60, 20], [60, 60], [20, 60], [-20, 60], [-60, 60], [-60, 20], [-60, -20], [-60, -60], [-40, -60]] }
};
// the art studio's door (the shed beside home, world.js dreamsDyn) and where the easel stands
const STUDIO = { x: -40, z: -40.3 }, EASEL = { x: -37.5, z: -40.5 };
const PUPPY_SPOT = { x: -45.3, z: -52.6 };   // home's front lawn, between the door and the driveway

let scene = null, trail = null, rings = [], easel = null, ball = null;
const owned = (id) => S && S.dreamsOwned.includes(id);
function fun() { S.fun = S.fun || { best: {}, art: [], fetches: 0, tricks: 0 }; return S.fun; }
export const funActive = () => !!G.fun;

export function initDreamPlay(sc) {
  scene = sc;
  trail = makeTrail(sc, () => (G.fun && G.fun.route ? G.fun.route() : null));
  // rings: the next one bright, the one after dim
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.13, 10, 40),
      new THREE.MeshBasicMaterial({ color: i ? 0xffe8a3 : 0xffc53d, transparent: true, opacity: i ? 0.35 : 0.9, toneMapped: false, fog: false, depthWrite: false }));
    m.visible = false; sc.add(m); rings.push(m);
  }
  // the ball for fetch
  ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), new THREE.MeshLambertMaterial({ color: 0xc8f03c }));
  ball.visible = false; sc.add(ball);
  // the easel outside the art studio: three legs, a canvas showing your newest painting
  easel = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x9c6b3d });
  for (const [x, z, rz, rx] of [[-0.35, 0, 0.12, 0], [0.35, 0, -0.12, 0], [0, -0.3, 0, -0.3]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 0.06), wood); l.position.set(x, 0.83, z); l.rotation.set(rx, 0, rz); easel.add(l);
  }
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.12), wood); ledge.position.set(0, 0.9, 0.06); easel.add(ledge);
  const cv = document.createElement("canvas"); cv.width = 240; cv.height = 160;
  const cx = cv.getContext("2d"); if (cx) { cx.fillStyle = "#fffdf5"; cx.fillRect(0, 0, 240, 160); }
  easel.userData.tex = new THREE.CanvasTexture(cv); easel.userData.tex.colorSpace = THREE.SRGBColorSpace; easel.userData.cv = cv;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.56), new THREE.MeshBasicMaterial({ map: easel.userData.tex, toneMapped: false }));
  pic.position.set(0, 1.22, 0.08); pic.rotation.x = -0.1; easel.add(pic);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.64, 0.03), wood); frame.position.set(0, 1.22, 0.06); frame.rotation.x = -0.1; easel.add(frame);
  easel.position.set(EASEL.x, 0, EASEL.z); easel.visible = false; sc.add(easel);
}

// called from G.refreshWorld: show the easel (with the newest painting) once the studio is yours
let shownArt = null;
export function syncDreamPlay() {
  if (!easel || !S) return;
  easel.visible = owned("art");
  const a = S.fun && S.fun.art && S.fun.art[0];
  if (a && a !== shownArt) {
    shownArt = a;
    const img = new Image();
    img.onload = () => { const c = easel.userData.cv.getContext("2d"); if (c) { c.drawImage(img, 0, 0, 240, 160); easel.userData.tex.needsUpdate = true; } };
    img.src = a;
  }
}

// ---------------------------------------------------------------- the ways in
// "Try it now!" / the My dreams tile
export function enjoyDream(id) {
  if (G.job) { toast("Finish your job first, then go have fun!", { icon: "🌟" }); return; }
  if (G.fun) stopFun();
  if (id === "bike" || id === "kart") return startCourse(id);
  if (id === "puppy") return startPuppy();
  if (id === "art") {
    if (Math.hypot(G.pos.x - STUDIO.x, G.pos.z - STUDIO.z) < 3 && !G.home && !G.tree) return paint();
    return goTo(STUDIO, "your art studio", "🎨", () => paint());
  }
  if (id === "treehouse") { G.setGuide("treehouse", false); toast("Follow the arrows to your treehouse, then climb up! 🌳", { icon: "🌳" }); }
}
// the spots out in the town for main.js's action button
export function dreamSpots() {
  const L = [];
  if (!S || G.fun || G.job || G.stand) return L;
  if (owned("art")) L.push({ id: "paint", x: STUDIO.x, z: STUDIO.z, icon: "🎨", label: "Paint a picture", act: paint, r: 1.8 });
  if (owned("bike") && !G.driving) L.push({ id: "biketrail", x: GATE.x, z: GATE.z, icon: "🚲", label: "Ride the Bike Trail", act: () => startCourse("bike"), r: 3 });
  if (owned("kart") && G.driving) L.push({ id: "turbolap", x: GATE.x, z: GATE.z, icon: "🏁", label: "Race a Turbo Lap", act: () => startCourse("kart"), r: 4.5 });
  if (owned("puppy") && !G.driving) L.push({ id: "puppyplay", x: PUPPY_SPOT.x, z: PUPPY_SPOT.z, icon: "🎾", label: "Play with " + puppyName(), act: startPuppy, r: 1.8 });
  return L;
}
// "My dreams" (the home panel tile): every dream you own, each with its Play button
export function openMyDreams() {
  const p = panel({ title: "My dreams", icon: "🌟", wide: true, say: false });
  if (!S.dreamsOwned.length) { p.body.append(h("p", { class: "say" }, "Save up in your piggy bank 🐷 for your first dream!")); return; }
  const grid = h("div", { class: "grid" });
  const what = { bike: "Ride the Bike Trail", kart: "Race a Turbo Lap", puppy: "Play with " + puppyName(), art: "Paint a picture", treehouse: "Go to the treehouse" };
  for (const id of S.dreamsOwned) {
    const d = E.DREAMS[id]; if (!d) continue;
    const best = fun().best[id];
    grid.append(h("button", { class: "tap card dream", onclick: () => { sfx.tap(); p.close(true); enjoyDream(id); } },
      h("div", { class: "ci" }, d.icon), h("div", { class: "cn" }, d.name), h("small", null, what[id] || "Play!"),
      best ? h("small", null, "Best: " + best.toFixed(1) + " s") : null));
  }
  p.body.append(grid);
}

// ---------------------------------------------------------------- walk me there first
function routeTo(t) {
  let pts = null, at = 0;
  return () => {
    const now = performance.now();
    if (!pts || now - at > 2500) { at = now; pts = G.roadPath ? G.roadPath(G.pos, t) : [t]; }
    return { key: "fun" + Math.round(at), pts: () => [{ x: G.pos.x, z: G.pos.z }, ...pts] };
  };
}
function goTo(t, label, icon, then) {
  G.fun = { kind: "goto", t, then, route: routeTo(t) };
  toast(`Follow the arrows to ${label}!`, { icon });
}

// ---------------------------------------------------------------- the Bike Trail + the Turbo Lap
function startCourse(id) {
  const C = COURSES[id];
  if (id === "bike" && G.driving) { toast("Park the golf cart and hop on your bike! 🚲", { icon: "🚲" }); return; }
  if (id === "bike" && !G.biking && G.hopOnBike) { G.bike = null; G.hopOnBike(); }   // the bike comes to you for the trail
  G.fun = { kind: "course", id, C, ph: "toStart", i: 0, t: 0, cd: 0 };
  const F = G.fun;
  F.route = () => {
    if (F.ph === "toStart") {
      const t = id === "kart" && !G.driving && G.cart ? G.cart : GATE;
      if (!F.r || F.rt !== t) { F.rt = t; F.r = routeTo(t); }
      return F.r();
    }
    if (F.ph !== "race") return null;
    const a = C.pts[F.i], b = C.pts[F.i + 1];
    return { key: "c" + F.i, pts: () => [{ x: G.pos.x, z: G.pos.z }, { x: a[0], z: a[1] }, ...(b ? [{ x: b[0], z: b[1] }] : [])] };
  };
  if (id === "kart" && !G.driving) toast("Hop in your golf cart and drive to the start! 🏁", { icon: "⛳" });
  else toast(`${C.name}: get to the start line in front of your house!`, { icon: C.icon });
  liveBar();
}
function liveBar() {
  const F = G.fun, C = F.C;
  F.panel = panel({ title: C.name, icon: C.icon, live: true, cls: "livebar", say: false, onClose: () => stopFun() });
  const b = F.panel.body;
  F.info = h("div", { class: "row spread" });
  b.append(F.info, h("div", { class: "row" }, btn("Stop", () => F.panel.close(), { icon: "✋", cls: "sm" })));
  drawBar();
}
function drawBar() {
  const F = G.fun; if (!F || !F.info) return;
  const C = F.C, best = fun().best[F.id];
  F.info.innerHTML = "";
  F.info.append(
    h("span", { class: "pill" }, "⏱ ", h("b", null, F.t.toFixed(1) + " s")),
    h("span", { class: "pill" }, "⭕ ", h("b", null, F.i + "/" + C.pts.length)),
    h("span", { class: "pill" }, "Best: ", h("b", null, best ? best.toFixed(1) + " s" : "-")));
}
function placeRings(F) {
  const C = F.C;
  for (let k = 0; k < 2; k++) {
    const n = F.ph === "race" ? F.i + k : k - 1, r = rings[k];
    const p = n < 0 ? [GATE.x, GATE.z] : C.pts[n];
    if (!p || (F.ph !== "race" && k)) { r.visible = false; continue; }
    const prev = n <= 0 ? [GATE.x, GATE.z] : C.pts[n - 1];
    const from = n < 0 ? [GATE.x - 10, GATE.z] : prev;
    r.visible = true; r.scale.setScalar(C.ring);
    r.position.set(p[0], C.ring * 0.95, p[1]);
    r.rotation.set(0, Math.atan2(p[0] - from[0], p[1] - from[1]), 0);
    r.material.color.setHex(n === C.pts.length - 1 ? 0x8ac926 : k ? 0xffe8a3 : 0xffc53d);
  }
}
function updateCourse(dt) {
  const F = G.fun, C = F.C;
  const ok = F.id === "kart" ? G.driving : !G.driving && G.biking && !G.home && !G.tree;
  if (F.ph === "toStart") {
    placeRings(F);
    if (ok && Math.hypot(G.pos.x - GATE.x, G.pos.z - GATE.z) < C.pass + 1) { F.ph = "count"; F.cd = 3; pop("3", "gain"); sfx.tap(); }
  } else if (F.ph === "count") {
    const before = Math.ceil(F.cd); F.cd -= dt; const now = Math.ceil(F.cd);
    if (now !== before && now > 0) { pop(String(now), "gain"); sfx.tap(); }
    if (F.cd <= 0) { F.ph = "race"; F.t = 0; F.i = 0; pop("GO!", "gain"); sfx.yay(); }
    placeRings(F);
  } else if (F.ph === "race") {
    if (!ok) { toast(F.id === "kart" ? "You got out of the cart! The lap is over." : "The ride is over.", { icon: C.icon }); return stopFun(); }
    F.t += dt;
    const p = C.pts[F.i];
    if (Math.hypot(G.pos.x - p[0], G.pos.z - p[1]) < C.pass) {
      F.i++; sfx.coin();
      if (F.i >= C.pts.length) return finishCourse();
    }
    placeRings(F);
  }
  F.barT = (F.barT || 0) - dt; if (F.barT <= 0) { F.barT = 0.2; drawBar(); }
}
function finishCourse() {
  const F = G.fun, C = F.C, t = F.t, f = fun();
  const old = f.best[F.id], isBest = !old || t < old;
  if (isBest) f.best[F.id] = t;
  const stars = t < C.stars[0] ? 3 : t < C.stars[1] ? 2 : 1;
  sticker(C.sticker); save();
  const id = F.id;
  stopFun();
  confetti(isBest ? 80 : 40); sfx.yay();
  const p = panel({ title: C.name + " done!", icon: C.icon, say: false });
  p.body.append(h("div", { class: "bigicon" }, "⭐".repeat(stars)),
    h("p", { class: "big center" }, t.toFixed(1) + " seconds"),
    h("p", { class: "center" }, isBest ? (old ? "A new best time! 🎉" : "Your first time round! Can you go faster?") : "Your best is " + old.toFixed(1) + " s. So close!"),
    h("div", { class: "row" }, btn("Go again", () => { p.close(true); startCourse(id); }, { icon: "🔁", cls: "go" }), btn("Done", () => p.close(true), { icon: "👍" })));
}

// ---------------------------------------------------------------- playtime with your puppy
function puppyName() { return (S && S.fun && S.fun.puppyName) || "your puppy"; }
function startPuppy() {
  if (!owned("puppy") || !npcs.puppy) return;
  if (G.driving) { toast("Park the golf cart first, then play! 🐶", { icon: "🐶" }); return; }
  if (G.home || G.tree || G.swim) { toast("Go outside to play with your puppy! 🐶", { icon: "🐶" }); return; }
  if (!fun().puppyName) return nameThePuppy(startPuppy);
  G.fun = { kind: "puppy", ph: "wait", t: 0 };
  const P = npcs.puppy;
  if (Math.hypot(P.root.position.x - G.pos.x, P.root.position.z - G.pos.z) > 8) P.root.position.set(G.pos.x + Math.sin(G.yaw) * 1.6, 0, G.pos.z + Math.cos(G.yaw) * 1.6);
  P.ctl = puppyCtl;
  const p = panel({ title: "Playtime with " + puppyName(), icon: "🐶", live: true, cls: "livebar", say: false, onClose: () => stopFun() });
  G.fun.panel = p;
  G.fun.info = h("div", { class: "row spread" });
  const trick = (name, icon, pose) => btn(name, () => doTrick(pose, name), { icon, cls: "sm" });
  p.body.append(G.fun.info,
    h("div", { class: "row", style: "flex-wrap:wrap" }, btn("Throw the ball", throwBall, { icon: "🎾", cls: "sm go" }), btn("Done", () => p.close(), { icon: "✋", cls: "sm" })),
    h("div", { class: "row", style: "flex-wrap:wrap" }, trick("Sit", "🪑", "sit"), trick("Spin", "🌀", "spin"), trick("Beg", "🙏", "beg"), trick("Roll over", "🔄", "roll"), trick("Jump", "⬆️", "jump")));
  drawPuppyBar();
  toast(`Throw the ball and ${puppyName()} brings it back! Try some tricks too. 🎾`, { icon: "🐶" });
}
function nameThePuppy(then) {
  const p = panel({ title: "Name your puppy!", icon: "🐶", say: false });
  const grid = h("div", { class: "grid" });
  for (const n of PUPPY_NAMES) grid.append(h("button", { class: "tap card", onclick: () => { sfx.yay(); fun().puppyName = n; save(); p.close(true); then && then(); } }, h("div", { class: "ci" }, "🐶"), h("div", { class: "cn" }, n)));
  p.body.append(h("p", { class: "center" }, "What's your puppy's name?"), grid);
}
function drawPuppyBar() {
  const F = G.fun; if (!F || !F.info) return;
  F.info.innerHTML = "";
  F.info.append(h("span", { class: "pill" }, "🎾 Fetches: ", h("b", null, F.fetched || 0)), h("span", { class: "pill" }, "⭐ Tricks: ", h("b", null, F.tricks || 0)));
}
export function throwBall() {
  const F = G.fun; if (!F || F.kind !== "puppy" || F.ph === "chase" || F.ph === "bring" || F.ph === "fly") return;
  const a = G.yaw + (Math.random() - 0.5) * 0.7, d = 6 + Math.random() * 4;
  const to = { x: G.pos.x + Math.sin(a) * d, z: G.pos.z + Math.cos(a) * d };
  collide(to, 0.3);
  F.ball = { fx: G.pos.x + Math.sin(G.yaw) * 0.4, fz: G.pos.z + Math.cos(G.yaw) * 0.4, tx: to.x, tz: to.z, t: 0, dur: 0.85 };
  F.ph = "fly"; ball.visible = true;
  if (G.player && G.player.play && G.player.has && G.player.has("throw")) G.player.play("throw", 1.4);
  sfx.tap();
}
export function doTrick(pose, name) {
  const F = G.fun; if (!F || F.kind !== "puppy" || F.ph !== "wait") return;
  F.ph = "trick"; F.pose = pose; F.t = 0; F.trickName = name;
}
// npcs.js hands the puppy over while playtime is on (returns true = handled)
function puppyCtl(dt) {
  const F = G.fun, P = npcs.puppy;
  if (!F || F.kind !== "puppy") { P.ctl = null; return false; }
  const p = P.root.position, R = P.root;
  const run = (tx, tz, speed) => {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { P.update(dt, 0); return true; }
    const s = Math.min(speed, d * 4);
    p.x += dx / d * s * dt; p.z += dz / d * s * dt; R.rotation.y = Math.atan2(dx, dz);
    P.update(dt, s);
    return false;
  };
  // in front of you, facing you
  const fx = G.pos.x + Math.sin(G.yaw) * 1.5, fz = G.pos.z + Math.cos(G.yaw) * 1.5;
  const faceKid = () => { R.rotation.y = Math.atan2(G.pos.x - p.x, G.pos.z - p.z); };
  p.y = 0;
  if (F.ph === "fly") {
    const B = F.ball; B.t += dt; const k = Math.min(1, B.t / B.dur);
    ball.position.set(B.fx + (B.tx - B.fx) * k, 1.1 * (1 - k) + Math.sin(k * Math.PI) * 2.2 + 0.12, B.fz + (B.tz - B.fz) * k);
    R.rotation.y = Math.atan2(ball.position.x - p.x, ball.position.z - p.z); P.update(dt, 0, "sit");   // watching it fly
    if (k >= 1) { F.ph = "chase"; pop("Go get it, " + puppyName() + "!", "gain"); }
  } else if (F.ph === "chase") {
    if (run(F.ball.tx, F.ball.tz, 7.5)) { F.ph = "bring"; sfx.tap(); }
  } else if (F.ph === "bring") {
    // the ball in its mouth
    const mx = p.x + Math.sin(R.rotation.y) * 0.5, mz = p.z + Math.cos(R.rotation.y) * 0.5;
    ball.position.set(mx, 0.5, mz);
    if (run(fx, fz, 6)) {
      F.ph = "wait"; F.fetched = (F.fetched || 0) + 1; fun().fetches = (fun().fetches || 0) + 1;
      ball.position.set(G.pos.x + Math.sin(G.yaw) * 0.8, 0.12, G.pos.z + Math.cos(G.yaw) * 0.8);
      pop("❤️ Good " + puppyName() + "!", "gain"); sfx.coin(); faceKid();
      if (F.fetched === 3) { sticker("puppyplay"); confetti(40); }
      save(); drawPuppyBar();
    }
  } else if (F.ph === "trick") {
    F.t += dt;
    if (F.t < 0.6 && Math.hypot(fx - p.x, fz - p.z) > 0.3) { run(fx, fz, 4); return true; }   // come round in front first
    faceKid();
    const k = F.t;
    if (F.pose === "spin") { R.rotation.y += Math.min(1, k / 1.5) * Math.PI * 4; P.update(dt, 3); }
    else if (F.pose === "jump") { p.y = Math.max(0, Math.sin(Math.min(1, k / 0.6) * Math.PI) * 0.9); P.update(dt, 0, p.y > 0.05 ? "hop" : null); }
    else P.update(dt, 0, F.pose);
    if (k > 1.8) {
      F.ph = "wait"; F.tricks = (F.tricks || 0) + 1; fun().tricks = (fun().tricks || 0) + 1;
      pop("⭐ " + puppyName() + " did " + F.trickName.toLowerCase() + "!", "gain"); sfx.coin(); save(); drawPuppyBar();
    }
  } else {
    // waiting for the next throw: sit in front of you, tail going
    if (run(fx, fz, 5)) { faceKid(); P.update(dt, 0, "sit"); }
  }
  return true;
}

// ---------------------------------------------------------------- paint a picture (the art studio)
const COLORS = ["#222222", "#e63946", "#fb8500", "#ffbe0b", "#8ac926", "#2a9d8f", "#3a86ff", "#9d4edd", "#ff70a6", "#8d5524", "#ffffff"];
function paint() {
  if (!owned("art")) return;
  const p = panel({ title: "Paint a picture", icon: "🎨", wide: true, say: false });
  const W = 480, H = 320;
  const cv = h("canvas", { width: W, height: H, style: "height:min(42vh,320px);width:auto;max-width:100%;aspect-ratio:3/2;background:#fffdf5;border-radius:12px;border:3px solid #9c6b3d;touch-action:none;display:block;margin:0 auto" });
  const c = cv.getContext("2d");
  if (c) { c.fillStyle = "#fffdf5"; c.fillRect(0, 0, W, H); c.lineCap = c.lineJoin = "round"; }
  let color = COLORS[1], size = 10, last = null, painted = false;
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture && cv.setPointerCapture(e.pointerId); last = at(e); dot(last); });
  cv.addEventListener("pointermove", (e) => { if (!last || !c) return; const q = at(e); c.strokeStyle = color; c.lineWidth = size; c.beginPath(); c.moveTo(last.x, last.y); c.lineTo(q.x, q.y); c.stroke(); last = q; painted = true; });
  const up = () => { last = null; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("pointerleave", up);
  function dot(q) { if (!c) return; c.fillStyle = color; c.beginPath(); c.arc(q.x, q.y, size / 2, 0, Math.PI * 2); c.fill(); painted = true; }
  const swatches = h("div", { class: "row", style: "flex-wrap:wrap;justify-content:center;gap:6px" });
  const drawSw = () => {
    swatches.innerHTML = "";
    for (const col of COLORS) swatches.append(h("button", { class: "tap", title: col, style: `width:38px;height:38px;border-radius:50%;background:${col};border:${col === color ? "4px solid #333" : "2px solid #bbb"}`, onclick: () => { color = col; sfx.tap(); drawSw(); } }));
  };
  drawSw();
  const sizes = h("div", { class: "row", style: "justify-content:center" },
    ...[["Thin", 4], ["Medium", 10], ["Fat", 22]].map(([n, s]) => btn(n, () => { size = s; }, { cls: "sm" })),
    btn("Start over", () => { if (c) { c.fillStyle = "#fffdf5"; c.fillRect(0, 0, W, H); } painted = false; }, { icon: "🧽", cls: "sm" }));
  const hang = btn("Hang it on my easel!", () => {
    if (!painted) { toast("Paint something first! 🖌️", { icon: "🎨" }); return; }
    const small = document.createElement("canvas"); small.width = 240; small.height = 160;
    const sc = small.getContext("2d"); if (sc) sc.drawImage(cv, 0, 0, 240, 160);
    const f = fun(); f.art.unshift(small.toDataURL("image/jpeg", 0.72)); f.art = f.art.slice(0, 4);
    sticker("painter"); save(); syncDreamPlay();
    p.close(true); confetti(50); sfx.yay();
    toast("Your painting is up on the easel outside the studio! 🖼️", { icon: "🎨" });
  }, { icon: "🖼️", cls: "go" });
  p.body.append(cv, swatches, sizes, h("div", { class: "row", style: "justify-content:center" }, hang));
  const old = fun().art;
  if (old.length) p.body.append(h("p", { class: "center" }, "Your paintings:"), h("div", { class: "row", style: "justify-content:center;gap:6px" }, ...old.map((src) => h("img", { src, style: "width:96px;border-radius:6px;border:2px solid #9c6b3d" }))));
}

// ---------------------------------------------------------------- each frame + stopping
export function updateDreamPlay(dt) {
  if (trail) trail.update(dt);
  const F = G.fun;
  if (!F) { for (const r of rings) r.visible = false; return; }
  if (F.panel && F.panel.closed) return stopFun();          // closed by a scene (dinner, bedtime: closeAll)
  if (G.evening || G.cutscene) return stopFun();
  if (blocking()) return;
  const k = 0.75 + Math.sin(performance.now() / 180) * 0.2;
  rings[0].material.opacity = k;
  if (F.kind === "goto") {
    if (Math.hypot(G.pos.x - F.t.x, G.pos.z - F.t.z) < 2.2) { const then = F.then; G.fun = null; then && then(); }
  } else if (F.kind === "course") updateCourse(dt);
}
export function stopFun() {
  const F = G.fun; if (!F) return;
  G.fun = null;
  for (const r of rings) r.visible = false;
  if (ball) ball.visible = false;
  if (npcs.puppy) npcs.puppy.ctl = null;
  if (F.panel && !F.panel.closed) F.panel.close(true);
}
G.stopFun = stopFun; G.enjoyDream = enjoyDream; G.openMyDreams = openMyDreams;   // (screens.js, the boot check)
