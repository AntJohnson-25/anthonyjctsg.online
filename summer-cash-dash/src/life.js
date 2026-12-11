// 2026-12-10 round 3 (user): everyday life round the money games.
//  - Sick days: now and then you wake up sick. Rest (the day is gone: no money comes in) or go out slowly.
//    The lesson: that's why grown-ups keep an emergency fund.
//  - Chores for petty cash: once a day Mom has a tidy job in the house ($5 to $10): put the toys, shoes, books and
//    laundry lying round the ground floor in the basket.
//  - The pool on weekends: $2 to get in, then swim (island-survival's Swimming / Treading Water clips).
import * as THREE from "three";
import { G } from "./ctx.js";
import * as E from "./econ.js";
import { S, earn, spend, sticker, tip, save } from "./state.js";
import * as H from "./home.js";
import { panel, h, btn, coin, toast, confetti } from "./ui.js";
import { sfx, speak } from "./audio.js";

const GF = 0.47;
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// ---------------------------------------------------------------- sick days
// Rolled each morning from day 2: about 1 day in 14, never two in a row.
export function rollSick() {
  S.today.sick = false;
  if (S.day < 2 || S.lastSick === S.day - 1) return false;
  if (Math.random() < 0.07) { S.today.sick = true; S.lastSick = S.day; save(); return true; }
  return false;
}
export const isSick = () => !!(S && S.today && S.today.sick);
export function sickMorning(onRest) {
  const p = panel({ title: "Achoo! You feel sick", icon: "🤒", noClose: true, sayKey: "sick",
    sayText: "Oh, baby, you're feelin' poorly today. Maybe rest up, sugar." });
  p.body.append(h("p", { class: "say" }, `Mom: "You've got a fever, sweetheart. Want to stay in bed today?"`),
    h("p", { class: "center" }, "Resting gets you better, but nothing gets earned today. Going out, you'll be slow."),
    h("div", { class: "row wrap" },
      btn("Rest in bed", () => {
        p.close(true); sticker("sickday");
        tip("emergency", "When you're sick you can't work. That's why grown-ups keep an emergency fund: money saved for surprises!");
        S.today.sick = "rest"; onRest && onRest();
      }, { icon: "🛏️", cls: "go" }),
      btn("Go out anyway", () => { p.close(true); toast("Take it easy today! 🤧", { icon: "🤒" }); }, { icon: "🤧" })));
}
// main.js: walking speed while sick, and a sneeze now and then
export const sickSpeed = () => (isSick() ? 0.6 : 1);
let sneezeT = 8;
export function updateSick(dt) {
  if (!isSick() || !G.player) return;
  sneezeT -= dt;
  if (sneezeT <= 0) { sneezeT = 12 + Math.random() * 10; G.player.emote && G.player.emote(Math.random() < 0.5 ? "🤧" : "🤒", 1.6); }
}

// ---------------------------------------------------------------- chores (Mom, once a day, $5 to $10)
let chore = null;   // { items: [{ mesh, u, v, done }], basket, carrying, pay }
const THINGS = [
  ["🧸", 0xc68642, "ball"], ["👟", 0xff006e, "box"], ["📚", 0x3a86ff, "box"], ["👕", 0x2ec4b6, "flat"], ["🚗", 0xffbe0b, "box"], ["⚽", 0xffffff, "ball"]
];
export const choreDone = () => !!(S.today && S.today.chores);
export function offerChores() {
  if (choreDone()) { toast(`Mom: "You already did your chores today. Thank you!" 💖`, { icon: "👩" }); return; }
  if (chore) { toast("Put the things on the floor in the basket!", { icon: "🧺" }); return; }
  const pay = rnd(5, 10);
  const p = panel({ title: "Chores for Mom", icon: "🧹", sayKey: "chores", sayText: "Your mama's got a little job for you, sugar. Tidy up and earn a few dollars!" });
  p.body.append(h("p", { class: "say" }, `Mom: "Can you tidy up the living room? Toys, shoes, books and laundry go in the basket. I'll pay you ` + "$" + pay + `!"`),
    btn("Sure, Mom!", () => { p.close(true); startChores(pay); }, { icon: "🧺", cls: "go" }));
}
export function startChores(pay) {
  const grp = H.houseGroup(); if (!grp) return;
  const spots = [[1.2, 2.2], [-1.6, 0.6], [0.2, -0.4], [-0.9, 1.9], [2.7, -0.2], [-2.0, -1.4]];
  const items = THINGS.map(([icon, col, kind], i) => {
    const geo = kind === "ball" ? new THREE.SphereGeometry(0.13, 16, 10) : kind === "flat" ? new THREE.BoxGeometry(0.4, 0.05, 0.32) : new THREE.BoxGeometry(0.28, 0.14, 0.2);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
    const [u, v] = spots[i], w = H.toW(u, v);
    m.position.set(w.x, GF + (kind === "ball" ? 0.13 : 0.07), w.z); m.rotation.y = Math.random() * 6; m.castShadow = true;
    grp.add(m);
    return { m, u, v, icon, done: false };
  });
  // the laundry basket by the stairs
  const b = new THREE.Group(), bw = H.toW(-2.7, 1.6);
  const wick = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.9 });
  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.45, 20, 1, true), wick); tub.position.y = 0.225; tub.material.side = THREE.DoubleSide;
  const bot = new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), wick); bot.rotation.x = -Math.PI / 2; bot.position.y = 0.02;
  b.add(tub, bot); b.position.set(bw.x, GF, bw.z); grp.add(b);
  chore = { items, basket: b, carrying: null, pay, inBasket: 0 };
  toast("Pick up each thing on the floor and put it in the basket 🧺", { icon: "🧹" });
}
// spots main.js shows inside the house while a chore is on
export function choreSpots() {
  if (!chore || !G.home || G.home.zone !== "g") return [];
  const L = [];
  if (chore.carrying) {
    const w = H.toW(-2.7, 1.6);
    L.push({ id: "basket", x: w.x, z: w.z, icon: "🧺", label: "Put it in the basket", act: putAway, r: 1.2 });
  } else for (const it of chore.items) if (!it.done) {
    const w = H.toW(it.u, it.v);
    L.push({ id: "pick" + it.icon, x: w.x, z: w.z, icon: it.icon, label: "Pick it up", act: () => pickUp(it), r: 0.9 });
  }
  return L;
}
function pickUp(it) {
  chore.carrying = it; it.done = true;
  const pl = G.player;
  it.m.parent && it.m.parent.remove(it.m);
  it.m.position.set(0, 1.0, 0.42); it.m.rotation.set(0, 0, 0);
  pl.root.add(it.m);
  if (pl.carry) pl.carry({ idle: "box_idle", walk: "box_walk", speed: 1.8 });
  sfx.tap();
}
function putAway() {
  const it = chore.carrying; if (!it) return;
  const pl = G.player;
  pl.root.remove(it.m);
  it.m.position.set((chore.inBasket % 3 - 1) * 0.12, 0.3 + Math.floor(chore.inBasket / 3) * 0.1, ((chore.inBasket * 7) % 3 - 1) * 0.1);
  chore.basket.add(it.m); chore.inBasket++;
  chore.carrying = null;
  if (pl.carry) pl.carry(null);
  sfx.tap();
  if (chore.items.every((q) => q.done)) {
    const pay = chore.pay;
    earn(pay, "chores"); S.totals.chores = (S.totals.chores || 0) + 1; S.today.chores = true;
    sticker("chores"); confetti(30); sfx.yay();
    toast(`All tidy! Mom paid you $${pay}. 💖`, { icon: "🧹", say: true, key: "choresdone" });
    tip("chores", "Chores help the family, and a little petty cash for helping adds up!");
    const b = chore.basket; setTimeout(() => { b.parent && b.parent.remove(b); }, 4000);
    chore = null; save(); G.hud && G.hud();
  }
}
export function clearChores() {
  if (!chore) return;
  for (const it of chore.items) it.m.parent && it.m.parent.remove(it.m);
  chore.basket.parent && chore.basket.parent.remove(chore.basket);
  if (chore.carrying && G.player && G.player.carry) G.player.carry(null);
  chore = null;
}

// ---------------------------------------------------------------- the pool (weekends)
export const POOLGATE = { x: 40, z: -35.6 };
export const POOLW = { x0: 32.7, x1: 47.3, z0: -45.2, z1: -36.8, y: 0.32 };
const GATE = { x: 40, z: -35.6 };
export function poolSpot() {
  if (G.home || G.tree || G.driving) return null;
  if (G.swim) return { id: "poolout", x: G.pos.x, z: G.pos.z, icon: "🪜", label: "Get out of the pool", act: leavePool, r: 99 };
  return { id: "pool", x: GATE.x, z: GATE.z, icon: "🏊", label: E.isWeekend(S.day) ? "Go swimming ($2)" : "Pool (weekends)", act: enterPool, r: 1.8 };
}
function enterPool() {
  if (!E.isWeekend(S.day)) { toast("The pool is open on weekends! Come back Saturday. 🏊", { icon: "🏊", say: true, key: "poolclosed" }); return; }
  if (!S.today.poolPaid) { if (!(G.pay ? G.pay(2, "treats") : spend(2, "treats"))) return; S.today.poolPaid = true; }   // (G.pay: a visiting cousin pays from their own save, coop.js)
  G.swim = true; G.auto = null;
  G.pos.x = GATE.x; G.pos.z = POOLW.z1 - 0.6; G.yaw = Math.PI;
  sticker("swim"); sfx.yay();
  speak("Splash! Have fun swimmin', baby!", "swim");
  toast("Swim around! Tap 🪜 to get out.", { icon: "🏊" });
  G.syncRides && G.syncRides();
}
function leavePool() {
  G.swim = false; G.pose = null; G.poseKeep = false;
  G.pos.x = Math.max(POOLW.x0, Math.min(POOLW.x1, G.pos.x)); G.pos.z = GATE.z; G.yaw = 0;
  G.syncRides && G.syncRides();
}
// keep a swimmer in the water
export function clampPool(p) { p.x = Math.max(POOLW.x0, Math.min(POOLW.x1, p.x)); p.z = Math.max(POOLW.z0, Math.min(POOLW.z1, p.z)); }
// how far below the ground the body sits (the water surface hides the rest): swimming flat, or treading water upright
let swimY = 0;
export function swimLift(dt, moving) {
  const want = G.swim ? (moving ? -0.42 : -1.02) : 0;
  swimY += (want - swimY) * Math.min(1, dt * 6);
  if (!G.swim && Math.abs(swimY) < 0.01) swimY = 0;
  return swimY;
}
