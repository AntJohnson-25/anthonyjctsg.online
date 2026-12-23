// 2026-12-10 round 3 (user): "your cousin visits for the summer." Nala and Elle are cousins: play one and the other comes
// to stay (anyone else: one of the two at random). It starts with a cutscene: Mom and Dad pull up to the house in the
// black SUV with her, and Grandma Lou tells you what's going on.
//  - How willing she is (rolled once per summer): she relaxes all summer / helps here and there / happily helps.
//  - She follows you everywhere (on foot, and in her own golf cart when you drive yours), and has access to everything
//    you do. When she works a job, a stand or a sale with you, the money is split evenly at bedtime.
//  - Her own personality: when she isn't helping she scrolls her phone or films herself dancing on a little tripod.
//  - You can borrow money from her: the intro to interest (she charges a little every week).
// ONE seam for who drives her: cousin.driver = "ai" (this file) or "net" (your real cousin over GameDB: coop.js).
import * as THREE from "three";
import { G } from "./ctx.js";
import { S, save, emit, tip, sticker, venture } from "./state.js";
import { makeActor } from "./actors.js";
import { followStep, filmSpot } from "./friends.js";
import { partnerPlan } from "./hustles/fieldjobs.js";
import { phoneInHand, makeTripod } from "./props.js";
import { loadVehicle, makeVehicle, vehicleReady } from "./vehicles.js";
import { house } from "./town.js";
import { TH, startClimb, startDown, stepTree, clampInside } from "./treehouse.js";
import { POOLW, POOLGATE, clampPool } from "./life.js";
import { PARENTS, ELLE_READY, HEROES } from "./bodies.js";
import { placeActor, familyParents, HOME } from "./home.js";
import { panel, h, btn, coin, toast, confetti } from "./ui.js";
import { sfx, speak } from "./audio.js";
import { addVehicles } from "./solid.js";
import { cousinRides, cousinRideGoal, dropCousin } from "./playground.js";
import { POND, feedDucks } from "./ducks.js";
import { freeBodies, bodiesInUse, baseBody } from "./actors.js";
import { inviteCousinPanel, hostingCousin, driveRemote, askLoan, sendLedger, guestName, sendTreat, askTreat } from "./coop.js";
// her golf cart is solid to people
addVehicles((box) => { if (C && C.cartObj && C.cartObj.visible) box(C.cartObj.position.x, C.cartObj.position.z, C.cartObj.rotation.y, 2.6, 1.4, C.cartObj); });

export const COUSINS = {
  nala: { id: "nala", name: "Nala", icon: "👧", body: "nala_t", h: 1.7, sex: "f" },
  // (Elle's own body lands once the user rigs her in Mixamo: until then a stand-in kid body)
  elle: { id: "elle", name: "Elle", icon: "👧", body: "elle_t", stand: "kid_f_t", h: 1.7, sex: "f" },
  // 2026-12-12 (user): "based on the gender of the selected character the cousin should be the same gender": a boy
  // plays with his cousin Jay (the other boy body: the teen when you're the kid, the kid when you're the teen)
  jay: { id: "jay", name: "Jay", icon: "👦", body: "teen_m_t", alt: "kid_m_t", h: 2.1, sex: "m" }
};
const heroSex = (hero) => (HEROES.find((x) => x.id === hero) || {}).sex || "f";
// the cousin's pronouns, for every line about them
export const they = (cap) => { const m = cousinDef() && cousinDef().sex === "m"; return cap ? (m ? "He" : "She") : (m ? "he" : "she"); };
export const them = (cap) => { const m = cousinDef() && cousinDef().sex === "m"; return cap ? (m ? "Him" : "Her") : (m ? "him" : "her"); };
export const their = () => (cousinDef() && cousinDef().sex === "m" ? "his" : "her");
const MOODS = {
  relax: { help: 0.15, icon: "😎", says: "Summer means CHILL. I'm on vacation!", sub: (P) => P + " mostly wants to relax this summer." },
  some: { help: 0.5, icon: "🤷", says: "I'll help sometimes... if it's fun!", sub: (P) => P + "'ll help here and there." },
  helper: { help: 0.95, icon: "💪", says: "Let's make money together! I'm in!", sub: (P) => P + " loves to help!" }
};
export const LOAN_RATE = 0.1;   // per week ("each week is a month"): $1 for every $10 owed, at least $1

// Who visits: Nala <-> Elle; anyone else gets one of them at random (user: "random").
export function cousinFor(hero) { return heroSex(hero) === "m" ? "jay" : hero === "nala" ? "elle" : hero === "elle" ? "nala" : Math.random() < 0.5 ? "nala" : "elle"; }
// Make sure this save has a cousin (older saves get one too).
export function ensureCousin() {
  if (S.cousin) {
    if (S.cousin.driver === "net" && !hostingCousin()) S.cousin.driver = "ai";   // (a reload ends a visit)
    // an older save with a girl cousin for a boy (or a boy for a girl): the right cousin comes instead, same deal
    const want = cousinFor(S.hero);
    if ((COUSINS[S.cousin.id] || {}).sex !== COUSINS[want].sex && !(S.cousin.id !== "jay" && want !== "jay")) { S.cousin.id = want; save(); }
    return S.cousin;
  }
  const r = Math.random();
  S.cousin = { id: cousinFor(S.hero), mood: r < 1 / 3 ? "relax" : r < 2 / 3 ? "some" : "helper", arrived: false, wallet: 40, loan: null, made: 0, driver: "ai" };
  save();
  return S.cousin;
}
export const cousinDef = () => (S && S.cousin ? COUSINS[S.cousin.id] : null);
export const cousinName = () => (cousinDef() ? cousinDef().name : "Your cousin");

let C = null;   // { f, a, me, cart, ... } the cousin in the world (followStep's shape)
G.cousinNear = () => (C && C.a.root.visible && Math.hypot(C.a.root.position.x - G.pos.x, C.a.root.position.z - G.pos.z) < 8 ? C : null);
G.cousinActor = () => (C ? C.a : null);

// Today: is she helping? (rolled every morning from her mood; a rainy day she's slower to help)
export function cousinDay() {
  const c = ensureCousin();
  S.today.cousinHelps = Math.random() < MOODS[c.mood].help;
  S.today.cousinMade = 0;
  placeCousin();
}
export function placeCousin() {
  const d = cousinDef(); if (!d || !G.scene) return;
  if (C) { G.scene.remove(C.a.root); if (C.cartObj) G.scene.remove(C.cartObj); if (C.tripod) G.scene.remove(C.tripod); }
  // (Elle's own body is pending: until then a stand-in kid body nobody else on the map is wearing)
  let body = d.body;
  if (d.alt && baseBody(body) === baseBody(S.hero)) body = d.alt;   // (Jay: never the body you're playing)
  if (d.id === "elle" && !ELLE_READY) {
    const used = bodiesInUse(); used.add(baseBody(S.hero || "kid_f"));
    body = ["kid_f_t", "teen_f_t", "kid_m_t", "teen_m_t"].find((b) => !used.has(baseBody(b))) || d.stand;
  }
  const a = makeActor({ body, kid: true });
  a.root.position.set(G.pos.x - Math.sin(G.yaw) * 2.5, 0, G.pos.z - Math.cos(G.yaw) * 2.5);
  a.root.visible = !!S.cousin.arrived;
  G.scene.add(a.root);
  C = { f: { id: "cousin", name: d.name }, a, me: {}, cart: null, cartObj: null, act: null, actT: 4, idleT: 0 };
  T.tree = null;   // (a new day: she starts on the ground)
}
// (your real cousin decides for herself: near you while you work = helping)
const helping = () => hostingCousin() || !!(S.today && S.today.cousinHelps);
// Is she working with you right now (money splits 50/50)?
export function cousinWorking() {
  if (!C || !helping() || !C.a.root.visible) return false;
  const d = Math.hypot(C.a.root.position.x - G.pos.x, C.a.root.position.z - G.pos.z);
  return d < 8 && !!(G.stand || G.job || G.saleOpen);
}
G.cousinWorkingNow = cousinWorking;
// your real cousin left: she's back by your side, doing her own thing
G.cousinBack = () => {
  if (!C) return;
  const a = C.a; endAct();
  if (C.cartObj) C.cartObj.visible = false;
  C.cart = false;
  if (a.hold) { a.holding = null; a.hold(null); }
  a.root.position.set(G.pos.x - Math.sin(G.yaw) * 1.8, 0, G.pos.z - Math.cos(G.yaw) * 1.8);
};

// ---------------------------------------------------------------- where she goes
function cousinGoal(o) {
  { const r = cousinRideGoal(); if (r) return r; }
  if (G.filming && G.filming.buddy === o) return filmSpot();
  const v = venture();
  if (helping()) {
    // the lemonade stand: on the kid's other side from a partner friend
    if (G.stand) { const c = G.stand.counter; return { x: G.stand.x - 0.95, z: G.stand.z - c.dir * 0.05, face: { x: G.stand.x - 0.95, z: c.z + c.dir * 3 }, hold: "bartend" }; }
    if (G.job) {
      // a friend partner already took the far side: she takes the next one (partnerPlan keeps a per-helper memory in `me`)
      const p = partnerPlan(G.job, o.me, o.f.name, o.a);
      if (p && !p.beside) return p;
      if (p) return { x: G.pos.x - Math.cos(G.yaw) * 1.2, z: G.pos.z + Math.sin(G.yaw) * 1.2, face: null, carry: p.carry, side: true };
    }
  }
  return null;
}

// Her own thing when she isn't working: scroll her phone, or film herself dancing on her tripod (a few seconds each).
function ownThing(dt, still) {
  C.actT -= dt;
  if (!still) { if (C.act) endAct(); C.actT = 3 + Math.random() * 3; return null; }
  if (!C.act && C.actT <= 0) {
    C.act = Math.random() < 0.6 ? "scroll" : "selfie";
    C.actT = C.act === "scroll" ? 7 + Math.random() * 6 : 6 + Math.random() * 4;
    if (C.act === "scroll") phoneInHand(C.a, true, "scroll", true);
    else {
      const p = C.a.root.position, y = C.a.root.rotation.y;
      C.tripod = makeTripod(true);
      C.tripod.position.set(p.x + Math.sin(y) * 1.9, p.y, p.z + Math.cos(y) * 1.9); C.tripod.rotation.y = y + Math.PI;
      G.scene.add(C.tripod);
      C.dance = ["dance_wave", "dance_hh", "dance_house"][Math.floor(Math.random() * 3)];
    }
  } else if (C.act && C.actT <= 0) { endAct(); C.actT = 4 + Math.random() * 5; }
  return C.act === "scroll" ? "device" : C.act === "selfie" ? C.dance : null;
}
function endAct() {
  if (!C) return;
  phoneInHand(C.a, false);
  if (C.tripod) { G.scene.remove(C.tripod); C.tripod = null; }
  C.act = null;
}

// ---------------------------------------------------------------- her golf cart
// When you drive yours, she drives hers a few cart-lengths behind on the path you drove (user, 2026-12-10).
const CSEAT = { x: 0.34, z: -0.32 };
const drive = [];
function cartTarget(back) {
  let need = back, px = G.pos.x, pz = G.pos.z;
  for (let i = drive.length - 1; i >= 0; i--) {
    const t = drive[i], d = Math.hypot(t.x - px, t.z - pz);
    if (d >= need) { const k = need / d; return { x: px + (t.x - px) * k, z: pz + (t.z - pz) * k }; }
    need -= d; px = t.x; pz = t.z;
  }
  return { x: px, z: pz };
}
function updateCart(dt) {
  const a = C.a;
  if (!C.cartObj) {
    if (!vehicleReady("golfcart")) { loadVehicle("golfcart").catch(() => {}); return false; }
    C.cartObj = new THREE.Group(); const v = makeVehicle("golfcart"); v.position.set(-CSEAT.x, 0, -CSEAT.z); C.cartObj.add(v);
    C.cartObj.visible = false; G.scene.add(C.cartObj);
  }
  const k = C.cartObj;
  if (G.driving) {
    const l = drive[drive.length - 1];
    if (!l || Math.hypot(l.x - G.pos.x, l.z - G.pos.z) > 0.4) { drive.push({ x: G.pos.x, z: G.pos.z }); if (drive.length > 300) drive.shift(); }
    if (!C.cart) {   // hop in: her cart pulls up behind yours
      C.cart = true; endAct(); phoneInHand(a, false);
      drive.length = 0; drive.push({ x: G.pos.x - Math.sin(G.yaw) * 6, z: G.pos.z - Math.cos(G.yaw) * 6 }, { x: G.pos.x, z: G.pos.z });
      k.position.set(G.pos.x - Math.sin(G.yaw) * 6, 0, G.pos.z - Math.cos(G.yaw) * 6); k.rotation.y = G.yaw; k.visible = true;
      if (a.hold) { a.holding = "seated"; a.hold(a.has && a.has("seated") ? "seated" : null); }
    }
    const t = cartTarget(5.5), dx = t.x - k.position.x, dz = t.z - k.position.z, d = Math.hypot(dx, dz);
    if (d > 0.25) {
      const sp = Math.min(d * 2.5, Math.abs(G.vel || 0) * 1.15 + 3) * dt;
      k.position.x += dx / d * Math.min(d, sp); k.position.z += dz / d * Math.min(d, sp);
      const want = Math.atan2(dx, dz), dd = Math.atan2(Math.sin(want - k.rotation.y), Math.cos(want - k.rotation.y));
      k.rotation.y += dd * Math.min(1, dt * 4);
    }
    // she sits in her cart's driver's seat
    a.root.position.set(k.position.x, Math.max(0, 0.86 - 0.3 * (a.height || 1.7)), k.position.z); a.root.rotation.y = k.rotation.y;
    a.update(dt, 0);
    return true;
  }
  if (C.cart) {   // you got out: she parks and gets out on her side
    C.cart = false;
    a.root.position.set(k.position.x + Math.cos(k.rotation.y) * 1.3, 0, k.position.z - Math.sin(k.rotation.y) * 1.3);
    if (a.hold) { a.holding = null; a.hold(null); }
  }
  // parked carts don't follow you round town: far away = she left it at home
  if (k.visible && Math.hypot(k.position.x - G.pos.x, k.position.z - G.pos.z) > 40) k.visible = false;
  return false;
}

// ---------------------------------------------------------------- the treehouse
// 2026-12-10 (user: "cousin should be able to climb into the tree house as well"): when you go up, she walks to the
// ladder and climbs up after you (once the ladder is clear), stays near you up there, and climbs down after you.
// She uses the same climb as you (treehouse.js works on any { tree, pos, yaw } + a body with hold/play).
const T = { tree: null, pos: { x: 0, z: 0 }, yaw: 0 };
G.cousinOnLadder = () => !!(T.tree && T.tree.ph !== "in");
G.cousinTree = () => T.tree;
function treeReset() {
  if (!T.tree || !C) return;
  T.tree = null;
  const a = C.a;
  if (a.hold) { a.holding = null; a.hold(null); }
  if (a.body) a.body.rotation.y = 0;
  a.root.position.set(TH.base.x + 0.6, 0, TH.base.z + 0.8);
}
function treeStep(dt) {
  const a = C.a, you = G.tree;
  if (!T.tree) {
    if (!you || G.driving) return false;
    endAct();
    const bx = TH.base.x + 0.15, bz = TH.base.z + 0.9, p = a.root.position;
    // at the foot of the ladder and you're up (the ladder's clear): up she goes
    if (Math.hypot(p.x - bx, p.z - bz) < 0.8 && you.ph === "in") {
      phoneInHand(a, false);
      T.pos.x = p.x; T.pos.z = p.z; T.yaw = a.root.rotation.y;
      startClimb(T, a);
    } else {
      // walk over (from far off: she turns up at the ladder)
      if (Math.hypot(p.x - bx, p.z - bz) > 30) p.set(bx, 0, bz);
      // (followStep only waits at the foot while you're up: walk her straight there)
      const dx = bx - p.x, dz = bz - p.z, d = Math.hypot(dx, dz), want = Math.min(4.2, d * 2.2 + 0.6);
      if (d > 0.3) { const st = Math.min(d, want * dt); p.x += dx / d * st; p.z += dz / d * st; p.y = 0; a.root.rotation.y = Math.atan2(dx, dz); }
      if (C.holding) { C.holding = null; if (a.hold) a.hold(null); }
      a.update(dt, d > 0.3 ? want : 0);
      return true;
    }
  }
  const s = T.tree;
  if (s.ph !== "in") {   // on the ladder (or hauling over the top)
    const sp = stepTree(T, a, dt);
    if (!T.tree) { a.root.position.set(T.pos.x, 0, T.pos.z); a.root.rotation.y = T.yaw; a.update(dt, 0); return true; }
    a.root.position.set(T.pos.x, T.tree.y, T.pos.z); a.root.rotation.y = T.yaw;
    a.update(dt, sp);
    return true;
  }
  // up there: you've gone down (and the ladder's clear): she follows
  if (!you) { startDown(T, a); a.update(dt, 0); return true; }
  // near you, a step to your side (you on the ladder: she waits up here)
  let sp = 0;
  if (you.ph === "in") {
    const gx = G.pos.x + Math.cos(G.yaw) * 1.0, gz = G.pos.z - Math.sin(G.yaw) * 1.0;
    const dx = gx - T.pos.x, dz = gz - T.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.5) {
      const step = Math.min(d, 2.4 * dt);
      T.pos.x += dx / d * step; T.pos.z += dz / d * step; sp = 2.4;
      T.yaw += Math.atan2(Math.sin(Math.atan2(dx, dz) - T.yaw), Math.cos(Math.atan2(dx, dz) - T.yaw)) * Math.min(1, dt * 8);
    }
    clampInside(T.pos);
  }
  a.root.position.set(T.pos.x, TH.FY, T.pos.z); a.root.rotation.y = T.yaw;
  a.update(dt, sp);
  return true;
}

// ---------------------------------------------------------------- every frame
export function updateCousin(dt) {
  if (G.cutscene) { G.cutscene(dt); return; }
  if (!C || !S || !S.cousin || !S.cousin.arrived) return;
  if (G.cousinRiding === C.a) return;   // on the bus with you: visits.js poses and animates her
  if (G.scenePlaced && G.scenePlaced.has(C.a)) { dropCousin(C); treeReset(); if (C.swim) { C.swim = false; swimY = 0; } C.a.update(dt, 0); return; }   // the evening has her (evening.js)
  const a = C.a;
  if (S.cousin.driver === "net") {
    dropCousin(C);   // your real cousin is playing her (coop.js)
    if (hostingCousin()) { treeReset(); a.root.visible = true; endAct(); driveRemote(C, G.netCousin(), dt); return; }
    S.cousin.driver = "ai";
  }
  if (cousinRides(C, dt)) return;   // on the other swing, down the slide after you (playground.js)
  if (treeStep(dt)) return;
  if (swimStep(dt)) return;
  if (updateCart(dt)) return;
  // in the house: she's inside too (the living room, or your room if you're upstairs), on her phone
  if (G.home) {
    if (!C.inside || C.inside !== G.home.zone) {
      C.inside = G.home.zone; endAct();
      if (G.home.zone === "u") placeActor(a, 0.2, -0.8, Math.PI / 2, HOME.UF); else placeActor(a, 0.4, 0.9, Math.PI / 2, HOME.GF);
      phoneInHand(a, true, "scroll", true);
      if (a.hold) { a.holding = "device"; a.hold(a.has && a.has("device") ? "device" : null); }
    }
    a.update(dt, 0);
    return;
  }
  if (C.inside) {   // out of the door after you
    C.inside = null; phoneInHand(a, false);
    if (a.hold) { a.holding = null; a.hold(null); }
    a.root.position.set(G.pos.x - Math.sin(G.yaw) * 1.6, 0, G.pos.z - Math.cos(G.yaw) * 1.6);
  }
  // her own thing when you've stood still a while and she's not working
  const still = (G.lastSpeed || 0) < 0.2;
  C.idleT = still ? C.idleT + dt : 0;
  // you're swimming: she waits at the pool side (friends.js) and does her own thing there
  const poolside = G.swim && Math.hypot(C.a.root.position.x - 37.6, C.a.root.position.z + 35.4) < 1.2;
  const work = G.swim ? null : duckGoal() || cousinGoal(C);
  const mine = !work && C.idleT > 3 && (!G.swim || poolside) ? ownThing(dt, true) : ownThing(dt, false);
  const back = venture() ? 3.0 : 1.8;   // behind your partner friend if there is one
  followStep(C, dt, (o) => work || (mine ? { x: o.a.root.position.x, z: o.a.root.position.z, face: null, hold: mine, side: false } : null), back);
}

// ---------------------------------------------------------------- feeding the ducks together
// 2026-12-12 (user: "let the cousin feed the ducks with me too"): when you toss seed, she comes up beside you on the
// bank (a step along the pond's edge), faces the water, tosses a handful of her own (a quick wave: there's no throw
// clip), then goes back to following you. Gives up if she can't get there in 6 s.
G.cousinFeedDucks = (x, z) => {
  if (!C || !S.cousin || !S.cousin.arrived || S.cousin.driver === "net" || !C.a.root.visible) return false;
  if (Math.hypot(C.a.root.position.x - x, C.a.root.position.z - z) > 12) return false;
  if (C.duck && !C.duck.done) return true;   // already on her way / mid-toss
  // a step along the bank from you, same distance out from the water
  const ux = x - POND.x, uz = z - POND.z, ul = Math.hypot(ux, uz) || 1;
  let side = 1;
  const at = (s) => { const a = Math.atan2(uz, ux) + s * 1.15 / ul; return { x: POND.x + Math.cos(a) * ul, z: POND.z + Math.sin(a) * ul }; };
  const p = C.a.root.position;   // the side she's nearer to
  if (Math.hypot(at(-1).x - p.x, at(-1).z - p.z) < Math.hypot(at(1).x - p.x, at(1).z - p.z)) side = -1;
  C.duck = { ...at(side), t: 0, done: false, tossed: false };
  return true;
};
function duckGoal() {
  const d = C && C.duck;
  if (!d) return null;
  d.t += 1 / 60;   // (rough: only for the give-up)
  if (d.done || (d.t > 6 && !d.tossed)) { C.duck = null; return null; }
  return { x: d.x, z: d.z, face: { x: POND.x, z: POND.z }, work: (dt) => {
    if (!d.tossed) {
      d.tossed = true; d.wait = 1.3;
      feedDucks(d.x, d.z);
      if (C.a.play && C.a.has && C.a.has("waving")) C.a.play("waving", 1.8, 1.1);
      if (C.a.emote) C.a.emote("🦆", 1.4);
    } else if ((d.wait -= dt) <= 0) d.done = true;
  } };
}

// ---------------------------------------------------------------- the money: bedtime split + the loan
// state.js earn() calls this: money made while she worked with you counts toward her half.
export function cousinEarnHook(n) {
  if (!cousinWorking()) return;
  S.today.cousinMade = (S.today.cousinMade || 0) + n;
  if (hostingCousin()) S.today.cousinNet = (S.today.cousinNet || 0) + n;   // (made with your REAL cousin: their half goes to their game)
}
// at bedtime (state.js endDay): her half of what you made together
export function cousinShare() {
  const made = (S.today && S.today.cousinMade) || 0;
  if (!made) return null;
  const share = Math.min(S.wallet, Math.floor(made / 2));
  // the part made with your real cousin goes to their own game (coop.js: live, and in their mailbox)
  const net = Math.min(share, Math.floor(((S.today && S.today.cousinNet) || 0) / 2));
  S.wallet -= share; S.cousin.wallet += share - net; S.cousin.made += share;
  if (net > 0 && S.cousin.net) { S.cousin.net.paid += net; sendLedger(); }
  S.today.spent.cousin = (S.today.spent.cousin || 0) + share;
  return { name: cousinName(), made, share };
}
// state.js closeWeek: a week's interest on what you owe her
export function loanWeek() {
  const L = S.cousin && S.cousin.loan; if (!L || L.owed <= 0) return 0;
  const i = Math.max(1, Math.round(L.owed * LOAN_RATE));
  L.owed += i; L.interest = (L.interest || 0) + i;
  return i;
}
// your real cousin lent you money (coop.js, after they said yes)
G.loanFromNet = (n) => {
  const c = S.cousin;
  S.wallet += n;
  c.loan = c.loan || { owed: 0, borrowed: 0, interest: 0, day: S.day };
  c.loan.owed += n; c.loan.borrowed += n; c.loan.net = true;
  emit("money", n); sfx.coin && sfx.coin(); save(); G.hud && G.hud();
  toast(`${guestName() || cousinName()} lent you $${n}! You owe $${c.loan.owed}.`, { icon: "💵" });
  tip("loan", "Borrowing costs money! The extra you pay back is called interest.");
  sticker("borrow");
  sendLedger();
};
function borrow(n) {
  if (hostingCousin()) { askLoan(n); return; }   // your real cousin says yes or no
  const c = S.cousin;
  if (c.wallet < n) { toast(`${cousinName()} only has $${c.wallet}.`, { icon: "👛" }); return; }
  c.wallet -= n; S.wallet += n;
  c.loan = c.loan || { owed: 0, borrowed: 0, interest: 0, day: S.day };
  c.loan.owed += n; c.loan.borrowed += n;
  emit("money", n); sfx.coin && sfx.coin(); save(); G.hud && G.hud();
  speak(`You owe ${cousinName()} ${c.loan.owed} dollars now. Every week, add a little interest!`, "loan");
  tip("loan", "Borrowing costs money! The extra you pay back is called interest.");
  sticker("borrow");
}
function repay(n) {
  const c = S.cousin, L = c.loan; if (!L) return;
  n = Math.min(n, L.owed, S.wallet);
  if (n <= 0) { toast("Not enough in your wallet!", { icon: "👛" }); return; }
  S.wallet -= n; L.owed -= n;
  if (L.net && c.net) c.net.paid += n; else c.wallet += n;   // (a loan from your real cousin is paid back to their game)
  emit("money", -n);
  if (L.owed <= 0) { toast(`Paid ${cousinName()} back! You paid $${L.interest} in interest.`, { icon: "🤝" }); confetti(40); sfx.yay(); c.loan = null; tip("debtfree", "Paying back what you borrow, fast, means less interest!"); }
  save(); G.hud && G.hud();
  if (L.net) sendLedger();
}

// ---------------------------------------------------------------- talking to her
export function talkCousin() {
  const c = S.cousin, d = cousinDef(), M = MOODS[c.mood];
  if (C) C.a.emote(M.icon, 1.6);
  const lines = {
    relax: ["Ugh, it's SO hot. I'm just gonna watch videos. 📱", "You go work. I'll cheer from right here. 😎", "Wake me up when the ice cream truck comes!"],
    some: ["Maybe I'll help today... what's the job?", "If it's fun, I'm in! 🤷", "Can we take a selfie break first? 🤳"],
    helper: ["What are we doing next, boss? 💪", "Let's sell ALL the lemonade! 🍋", "Teamwork makes the dream work!"]
  }[c.mood];
  const p = panel({ title: hostingCousin() ? `${d.name} (${guestName()})` : d.name, icon: d.icon, sayKey: "cousin" });
  p.body.append(h("p", { class: "say" }, lines[Math.floor(Math.random() * lines.length)]),
    h("p", { class: "center" }, helping() ? `🤝 ${they(true)}'s helping today: what you make together is split 50/50.` : `😎 ${they(true)}'s taking it easy today.`),
    h("p", { class: "center" }, `${d.name}'s money: `, coin(hostingCousin() ? G.netWallet() : c.wallet, true)));
  const row = h("div", { class: "row wrap" });
  const L = c.loan;
  if (L) p.body.append(h("div", { class: "rtotal" }, "You owe " + them() + " ", coin(L.owed, true), L.interest ? ` (incl. $${L.interest} interest)` : ""));
  row.append(btn("Borrow money", () => { p.close(true); loanPanel(); }, { icon: "💵", cls: "go" }));
  if (L) row.append(btn("Pay " + them() + " back", () => { p.close(true); repayPanel(); }, { icon: "🤝" }));
  if (!helping()) row.append(btn("Please help me?", () => {
    p.close(true);
    const yes = Math.random() < (c.mood === "relax" ? 0.25 : 0.7);
    if (yes) { S.today.cousinHelps = true; toast(`${d.name}: "Fiiine, I'll help!" 🤝`, { icon: d.icon }); } else toast(`${d.name}: "Maybe tomorrow!" 😎`, { icon: d.icon });
  }, { icon: "🙏" }));
  row.append(btn("Dance together", () => { p.close(true); G.danceParty && G.danceParty("cousin"); }, { icon: "💃" }));
  // GameDB two-player: your real cousin plays her (coop.js)
  row.append(btn(hostingCousin() ? `${guestName()} is playing!` : "Play with my real cousin", () => { p.close(true); inviteCousinPanel(); }, { icon: "📲" }));
  p.body.append(row);
}
function loanPanel() {
  const c = S.cousin, d = cousinDef();
  const p = panel({ title: "Borrow from " + d.name, icon: "💵", sayKey: "loanask", wide: true });
  const has = hostingCousin() ? G.netWallet() : c.wallet;
  p.body.append(h("p", { class: "say" }, `"Sure, I'll lend you some. But every week you owe me a little extra: $1 for every $10. That's interest!"`),
    h("p", { class: "center" }, `${d.name} has `, coin(has, true), "."));
  const row = h("div", { class: "row wrap" });
  for (const n of [5, 10, 20, 30]) row.append(btn("$" + n, () => { p.close(true); borrow(n); }, { icon: "💵", disabled: has < n }));
  p.body.append(row, h("p", { class: "fine" }, `Borrow $20 and keep it 2 weeks: you pay back $${20 + 2 + 2}.`));
}
function repayPanel() {
  const L = S.cousin.loan, d = cousinDef();
  const p = panel({ title: "Pay " + d.name + " back", icon: "🤝" });
  p.body.append(h("p", { class: "center" }, "You owe ", coin(L.owed, true), ". Your wallet: ", coin(S.wallet, true)));
  const row = h("div", { class: "row wrap" });
  for (const n of [5, 10]) if (L.owed > n) row.append(btn("$" + n, () => { p.close(true); repay(n); }, { disabled: S.wallet < n }));
  row.append(btn("All of it", () => { p.close(true); repay(L.owed); }, { icon: "✅", cls: "go", disabled: S.wallet < L.owed }));
  p.body.append(row);
}
// the 👋 spot when she's close (main.js interactables)
export function cousinSpot() {
  if (!C || !S.cousin || !S.cousin.arrived || !C.a.root.visible || G.home || G.driving || C.cart) return null;
  const p = C.a.root.position;
  return { id: "cousin", x: p.x, z: p.z, icon: "👋", label: "Talk to " + cousinName(), act: talkCousin, r: 1.6 };
}

// ---------------------------------------------------------------- the arrival cutscene (day 1)
// The black SUV comes down the street and stops at the curb in front of the house; Mom, Dad and the cousin get out;
// Mom and Dad go in, the cousin walks over to you and waves. Grandma Lou tells the story.
export async function cousinArrives(done) {
  const c = ensureCousin(), d = cousinDef();
  if (c.arrived) { done && done(); return; }
  // (the SUV is one of the street cars loading in the background: wait for it up to 6 s, else whichever car is ready)
  try { await Promise.race([loadVehicle("suv"), new Promise((r) => setTimeout(r, 6000))]); } catch (e) {}
  const carId = ["suv", "pickup", "sedan", "sedan2"].find((v) => vehicleReady(v));
  const hs = house("home");
  const nx = 0, nz = hs.face === "n" ? -1 : 1;   // out of the front door, toward the street (a house faces north or south)
  const curb = { x: hs.fx + nx * 6.2, z: hs.fz + nz * 6.2 };   // the street in front
  const along = { x: -nz, z: nx };                               // along the street
  // the kid waits on the front path, facing the street
  G.pos.x = hs.fx + nx * 2.5; G.pos.z = hs.fz + nz * 2.5; G.yaw = Math.atan2(nx, nz);
  // the camera out on the lawn, off to the side: the kid, the front door and the curb where the SUV stops all in view
  G.camYaw = Math.atan2(nx * 0.9 + (-nz) * 0.75, nz * 0.9 + nx * 0.75); G.camPitch = 0.42; G.zoom = Math.max(G.zoom || 0, 2);
  const car = carId ? makeVehicle(carId) : new THREE.Group();
  const carYaw = Math.atan2(along.x, along.z);
  car.rotation.y = carYaw;
  const start = { x: curb.x - along.x * 40, z: curb.z - along.z * 40 };
  car.position.set(start.x, 0, start.z);
  G.scene.add(car);
  if (!C) placeCousin();
  const mk = (body) => { const a = makeActor({ body }); a.root.visible = false; G.scene.add(a.root); return a; };
  const mom = mk(PARENTS.mom), dad = mk(PARENTS.dad);
  // (no twins: the Mom and Dad who live in the house step out of view while these two bring your cousin)
  const HP = familyParents(), hidden = [HP.mom, HP.dad].filter((a) => a && a.root.visible !== false);
  for (const a of hidden) a.root.visible = false;
  C.a.root.visible = false;
  const people = [
    { a: mom, off: -1.4, to: { x: hs.fx, z: hs.fz }, go: true },
    { a: dad, off: 1.4, to: { x: hs.fx + along.x * 0.8, z: hs.fz + along.z * 0.8 }, go: true },
    { a: C.a, off: 0, to: { x: G.pos.x + along.x * 1.2 + nx * 0.6, z: G.pos.z + along.z * 1.2 + nz * 0.6 }, go: false }
  ];
  let t = 0, phase = "drive", told = false;
  const say = (text, key, next) => {
    const p = panel({ title: "Grandma Lou", icon: "👵", noClose: true, sayKey: key, sayText: text });
    p.body.append(h("p", { class: "say" }, text), btn("Next", () => { p.close(true); next(); }, { icon: "➡️", cls: "go" }));
  };
  G.lockCam = true;
  G.cutscene = (dt) => {
    t += dt;
    for (const q of people) q.a.update(dt, q.walking ? 1.8 : 0);
    if (phase === "drive") {
      const k = Math.min(1, t / 6), e = 1 - (1 - k) * (1 - k);
      car.position.set(start.x + along.x * 40 * e, 0, start.z + along.z * 40 * e);
      if (!told && t > 0.5) { told = true; toast("A black SUV is pulling up...", { icon: "🚙" }); }
      if (k >= 1) { phase = "wait"; t = 0; }
    } else if (phase === "wait") {
      if (t > 0.6) {
        phase = "out"; t = 0;
        for (const q of people) { q.a.root.position.set(curb.x + along.x * q.off - nx * 1.4, 0, curb.z + along.z * q.off - nz * 1.4); q.a.root.visible = true; q.walking = true; }
        say(`Your mama and daddy just brought your cousin ${d.name} to stay for the WHOLE summer, sugar! ${they(true)} can work with you, or... well, we'll see.`, "arrive_" + d.id, () => { phase = "meet"; t = 0; });
      }
    }
    if (phase === "out" || phase === "meet") {
      for (const q of people) {
        const p = q.a.root.position, dx = q.to.x - p.x, dz = q.to.z - p.z, dd = Math.hypot(dx, dz);
        if (dd > 0.15) { const s = Math.min(dd, 1.8 * dt); p.x += dx / dd * s; p.z += dz / dd * s; q.a.root.rotation.y = Math.atan2(dx, dz); q.walking = true; }
        else {
          q.walking = false;
          if (q.go && q.a.root.visible) q.a.root.visible = false;   // in through the front door
          if (!q.go && !q.waved) { q.waved = true; q.a.root.rotation.y = Math.atan2(G.pos.x - p.x, G.pos.z - p.z); q.a.emote("👋", 2); if (q.a.play) q.a.play("waving", 1); }
        }
      }
      if (phase === "meet" && people[2].waved && t > 1.2) {
        phase = "done";
        const M = MOODS[c.mood];
        const p = panel({ title: "Meet your cousin " + d.name + "!", icon: d.icon, noClose: true, sayKey: "cousin_" + c.mood, wide: true });
        p.body.append(h("div", { class: "bigicon" }, M.icon), h("p", { class: "say center" }, `"${M.says}"`), h("p", { class: "center" }, M.sub(they(true))),
          h("p", null, `🤝 When ${they()} works with you, you split the money `, h("b", null, "50/50"), "."),
          h("p", null, `💵 Short on cash? ${they(true)}'ll lend you some, but ${they()} charges `, h("b", null, "interest"), " every week."),
          h("p", null, `👋 Tap ${them()} to talk. ${they(true)} follows you everywhere, even in ${their()} own golf cart!`),
          btn("Let's go!", () => { p.close(true); finish(); }, { icon: "☀️", cls: "go" }));
      }
    }
  };
  G.cutsceneSkip = () => finish();   // (the boot check)
  const finish = () => {
    G.cutscene = null; G.lockCam = false; G.cutsceneSkip = null;
    G.scene.remove(car); G.scene.remove(mom.root); G.scene.remove(dad.root);
    for (const a of hidden) a.root.visible = true;
    c.arrived = true; save();
    C.a.root.visible = true;
    done && done();
  };
}

// ---------------------------------------------------------------- ice cream + the pool, together
// 2026-12-10 (user: "cousins need to be able to be a part of everything the character does from ice cream truck to
// swimming, ice cream we should be able to treat them and vice versa")
const near12 = (p) => Math.hypot(p.x - G.pos.x, p.z - G.pos.z) < 12;
// who's with you at the truck: your cousin (AI, or your real cousin), or, visiting, the kid whose town it is
G.cousinIce = () => {
  const v = G.visitInfo && G.visitInfo();
  if (v) return v.host && near12(v.host.a.root.position) ? { name: v.hostName, real: true, a: v.host.a } : null;
  if (!C || !S.cousin || !S.cousin.arrived || !C.a.root.visible || !near12(C.a.root.position)) return null;
  return { name: hostingCousin() ? guestName() : cousinName(), real: hostingCousin(), a: C.a };
};
// you bought them one
G.treatCousin = () => {
  const ice = G.cousinIce(); if (!ice) return;
  if (ice.real) sendTreat();
  ice.a.emote && ice.a.emote("🍦", 2.5);
  if (!ice.real && C) { C.a.cheer && C.a.cheer(); S.cousin.treated = (S.cousin.treated || 0) + 1; save(); }
};
// "will you treat me?": your real cousin decides on their screen; the AI cousin pays from her own wallet if she can
G.askCousinTreat = () => {
  const ice = G.cousinIce(); if (!ice) return;
  if (ice.real) { askTreat(); return; }
  const c = S.cousin, name = cousinName();
  // she's more generous if you've treated her before
  const yes = c.wallet >= 2 && Math.random() < Math.min(0.95, MOODS[c.mood].help + 0.35 + (c.treated ? 0.2 : 0));
  if (yes) {
    c.wallet -= 2; save();
    C.a.emote && C.a.emote("🍦", 2.5);
    G.iceRush(name);
  } else toast(`${name}: "${c.wallet < 2 ? "I'm out of money! Sorry! 😅" : "I'm saving up! Maybe next time? 😊"}"`, { icon: "🍦", ms: 3500 });
};

// The pool: when you swim, she jumps in too (her own $2 if she has it), swims along beside you, treads water when you
// stop, and climbs out when you do.
let swimY = 0;
function swimStep(dt) {
  const a = C.a, p = a.root.position;
  if (!G.swim) {
    if (!C.swim) return false;
    C.swim = false; swimY = 0;
    C.holding = null; if (a.hold) a.hold(null);
    p.set(POOLGATE.x - 1.3, 0, POOLGATE.z + 0.3);
    return false;
  }
  if (!C.swim) {
    if (Math.hypot(p.x - POOLGATE.x, p.z - POOLGATE.z) > 30) return false;   // left far behind: she walks over first
    C.swim = true; endAct(); phoneInHand(a, false);
    if (!S.today.cousinPool) { S.today.cousinPool = true; if (S.cousin.wallet >= 2) S.cousin.wallet -= 2; }
    p.set(POOLGATE.x - 1.3, 0, POOLW.z1 - 0.6); a.root.rotation.y = Math.PI;
    a.emote && a.emote("💦", 1.6);
  }
  // beside you in the water (a little behind, on your left)
  const tx = G.pos.x + Math.cos(G.yaw) * 1.3 - Math.sin(G.yaw) * 0.7, tz = G.pos.z - Math.sin(G.yaw) * 1.3 - Math.cos(G.yaw) * 0.7;
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  const moving = d > 0.45;
  if (moving) {
    const st = Math.min(d, (d > 3 ? 3.2 : 2.2) * dt);
    p.x += dx / d * st; p.z += dz / d * st;
    const want = Math.atan2(dx, dz); a.root.rotation.y += Math.atan2(Math.sin(want - a.root.rotation.y), Math.cos(want - a.root.rotation.y)) * Math.min(1, dt * 6);
  } else a.root.rotation.y += Math.atan2(Math.sin(G.yaw - a.root.rotation.y), Math.cos(G.yaw - a.root.rotation.y)) * Math.min(1, dt * 3);
  clampPool(p);
  swimY += ((moving ? -0.42 : -1.02) - swimY) * Math.min(1, dt * 6);   // (life.js swimLift: flat swimming / treading water)
  p.y = swimY;
  const pose = moving ? "swim" : "tread";
  if (C.holding !== pose) { C.holding = pose; if (a.hold) a.hold(a.has && a.has(pose) ? pose : null); }
  a.update(dt, 0);
  return true;
}
G.cousinSwimming = () => !!(C && C.swim);
