// Jobs you do out in the town instead of in a mini-game panel (2026-12-08, the user's ask):
//   carwash - the client's car parks at the curb out front with mud on all four sides. A glowing spot by each side:
//             stand on it and tap the action button to scrub (bubbles, the mud fades). All four clean -> get paid.
//   dogwalk - the client's dog (Wrong Door's Meshy dog, on a leash) leads out in front of you (2026-12-12); glowing arrows (the same trail
//             as "go home") lead you round the client's block on the sidewalks and back to their door.
// Every job (these and the mini-game ones) ends with a handshake with the client (Run It Up's shake_1 / shake_2 pair,
// 1.8x, cut before the slow settle: ~1.9 s), then the pay.
import { LOOK } from "../look.js";
import * as THREE from "three";
import { G } from "../ctx.js";
import { house, yard } from "../town.js";
import { world, collide } from "../world.js";
import { loadVehicle, makeVehicle } from "../vehicles.js";
import { sharpen } from "../bodies.js";
import { toast, pop } from "../ui.js";
import { sfx } from "../audio.js";
import { makeTrail } from "../hometrail.js";
import { streets } from "../streets.js";
import { rand } from "../util.js";

//   mow     - (2026-12-09) grab the client's push mower (Meshy) and push it over their back lawn: the tall grass is cut
//             wherever the mower rolls. A glowing spot at the start of each row: tap 🌱 to push it down that row.
//   water   - (2026-12-09) grab the hose from its reel (Meshy) by the house; the hose trails from the reel to your hand.
//             Each droopy rose bush (Meshy) in the front yard has a glowing spot: tap 💧 to spray it until it perks up.
//             Then put the hose back on the reel.
//   garage  - (2026-12-09) the client's garage (world.js) is a mess: boxes, a ball and a toolbox on the floor and the
//             driveway. Tap to pick one up, carry it to the shelf (Meshy) at the back, tap to put it away.
export const FIELD = { carwash: true, dogwalk: true, mow: true, water: true, garage: true };
const CURB = 2.75;
const CARS = ["sedan", "suv", "corsa", "regal", "pickup", "sedan2"];
const DOG_NAMES = ["Biscuit", "Peanut", "Max", "Daisy", "Rocky", "Coco", "Buddy", "Luna"];
const hash = (s) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

let scene = null, trail = null;
export function initFieldJobs(sc) {
  scene = sc;
  trail = makeTrail(sc, () => (G.job && G.job.trail ? G.job.trail() : null));
}

// ---------------------------------------------------------------- shared bits: glowing spot rings, bubbles, mud
const ringGeo = new THREE.RingGeometry(0.55, 0.8, 28).rotateX(-Math.PI / 2);
function ring() {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.renderOrder = 2;
  return m;
}
function canvasTex(draw, n = 64) {
  const c = document.createElement("canvas"); c.width = c.height = n;
  const x = c.getContext("2d");
  if (x) draw(x, n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let bubbleTex = null, mudTex = null;
function bubbleMat() {
  bubbleTex = bubbleTex || canvasTex((x, n) => {
    x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 4; x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 4, 0, 7); x.stroke();
    x.fillStyle = "rgba(200,235,255,0.35)"; x.fill();
    x.fillStyle = "rgba(255,255,255,0.9)"; x.beginPath(); x.arc(n * 0.36, n * 0.34, n * 0.09, 0, 7); x.fill();
  });
  return new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthWrite: false });
}
function mudMat() {
  mudTex = mudTex || canvasTex((x, n) => {
    x.fillStyle = "#6b4423";
    for (let k = 0; k < 9; k++) { x.globalAlpha = 0.55 + Math.random() * 0.4; x.beginPath(); x.arc(n / 2 + (Math.random() - 0.5) * n * 0.5, n / 2 + (Math.random() - 0.5) * n * 0.5, n * (0.08 + Math.random() * 0.14), 0, 7); x.fill(); }
  });
  return new THREE.SpriteMaterial({ map: mudTex, transparent: true, depthWrite: false });
}
const bubbles = [];
function burst(x, y, z, n = 7) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(bubbleMat());
    const k = rand(0.18, 0.4); s.scale.set(k, k, 1);
    s.position.set(x + rand(-0.4, 0.4), y + rand(-0.3, 0.3), z + rand(-0.4, 0.4));
    scene.add(s);
    bubbles.push({ s, vy: rand(0.5, 1.2), t: rand(0.8, 1.4) });
  }
}

// ---------------------------------------------------------------- the handshake (every job ends with it)
// The kid steps up to the client (1.15 m apart, facing), both shake (shake_1 the kid, shake_2 the client), then done().
export function shakeHands(a, done) {
  const P = G.player;
  if (a && a.root && a.root.visible !== false) {
    const ax = a.root.position.x, az = a.root.position.z;
    const dx = G.pos.x - ax, dz = G.pos.z - az, d = Math.hypot(dx, dz) || 1;
    G.pos.x = ax + dx / d * 1.15; G.pos.z = az + dz / d * 1.15;
    G.yaw = Math.atan2(ax - G.pos.x, az - G.pos.z);
    a.root.rotation.y = Math.atan2(G.pos.x - ax, G.pos.z - az);
    G.auto = null; G.guide = null;
    if (P && P.play && P.holding !== "seated") P.play("shake_1", 1.8, 3.4);
    if (a.play) a.play("shake_2", 1.8, 3.4);
    G.lock = 1.9;
    setTimeout(done, 1900);
  } else done();
}

// ---------------------------------------------------------------- start / stop
// client = { houseId, name, actor }, finish(stars) = the handshake + pay (jobs.js)
export function startFieldJob(type, client, finish) {
  if (G.job) return;
  const job = G.job = { type, client, finish, t: 0, state: "loading", parts: [], rings: [], cols: [] };
  const go = { carwash: carWash, dogwalk: dogWalk, mow: mowLawn, water: waterRoses, garage: tidyGarage }[type];
  go(job).catch((e) => { console.warn("[Summer Cash Dash] job " + type + ": " + e.message); if (G.job === job) { cancelFieldJob(); finish(2); } });
}
export function cancelFieldJob() {
  const j = G.job; if (!j) return;
  G.job = null; LOOK.hole.value.set(1, 1, 0, 0);
  if (j.top) j.top.visible = true;   // the garage roof comes back
  // helpers put down their watering can / let go of their mower
  for (const me of j.helpers || []) { dropCan(me); if (me.pushing && me.actor && me.actor.carry) me.actor.carry(null); me.pushing = ""; me.go = false; me.dog = null; }
  for (const o of j.parts) if (o.parent) o.parent.remove(o);
  for (const c of j.collider ? [j.collider, ...j.cols] : j.cols) { const i = world.colliders.indexOf(c); if (i >= 0) world.colliders.splice(i, 1); }
  if (j.hose && j.hose.geometry) j.hose.geometry.dispose();
  if (G.player && G.player.carry) G.player.carry(null);   // let go of the mower / the box
  if (j.rows) G.auto = null;
}
// a glowing spot that pulses while the job runs
function spot(j, x, z, k = 1) {
  const r = ring(); r.position.set(x, 0.12, z); r.scale.setScalar(k);
  scene.add(r); j.parts.push(r); j.rings.push(r);
  return r;
}
// a Meshy prop (vehicles.js) in its own group, nose turned to yaw
function prop(j, id, x, z, yaw = 0) {
  const g = new THREE.Group(); g.add(makeVehicle(id));
  g.position.set(x, 0, z); g.rotation.y = yaw;
  scene.add(g); j.parts.push(g);
  return g;
}
const fwd = (d) => ({ x: G.pos.x + Math.sin(G.yaw) * d, z: G.pos.z + Math.cos(G.yaw) * d });
const _hand = new THREE.Vector3();
function handPos() {
  const a = G.player, hand = a && a.bone && a.bone("RightHand");
  if (hand) { a.root.updateMatrixWorld(true); hand.getWorldPosition(_hand); } else { const f = fwd(0.35); _hand.set(f.x, 1.0, f.z); }
  return _hand;
}
function done(j, stars) {
  if (G.job !== j) return;
  j.state = "paying";
  j.finish(stars, () => cancelFieldJob());
}

// ---------------------------------------------------------------- car wash
async function carWash(j) {
  const h = house(j.client.houseId), s = h.face === "n" ? -1 : 1;
  // at the curb out front (the road is 20 from the block's middle), slid along if a parked car is already there
  const cz = h.z - s * 7, z = cz + s * 20 - s * CURB, yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;
  const x = [0, 6.5, -6.5, 12].map((o) => h.x + o).find((cx) => !streets.parked.some((p) => Math.hypot(p.root.position.x - cx, p.root.position.z - z) < 6.5)) ?? h.x;
  const id = CARS[hash(j.client.houseId) % CARS.length];
  await loadVehicle(id);
  if (G.job !== j) return;
  const root = new THREE.Group(); root.position.set(x, 0, z); root.rotation.y = yaw;
  const v = makeVehicle(id); root.add(v);
  const { len, w, top } = v.userData;
  // its own paint (a muddy tint that clears as you scrub), not the shared one
  const mats = [];
  v.traverse((o) => { if (o.isMesh && o.material && o.material.map) { const m = o.material.clone(); sharpen(m, -0.5); o.material = m; mats.push(m); } });
  scene.add(root); j.parts.push(root);
  j.collider = { x0: x - len * 0.47, x1: x + len * 0.47, z0: z - w / 2, z1: z + w / 2 };
  world.colliders.push(j.collider);
  // four sides in the car's own frame (nose +z): where you stand, and where the mud sits
  const SIDES = [
    { name: "front", at: [0, len / 2 + 1.0], mud: [[-w * 0.25, top * 0.35, len / 2], [w * 0.22, top * 0.45, len / 2]] },
    { name: "back", at: [0, -len / 2 - 1.0], mud: [[-w * 0.2, top * 0.4, -len / 2], [w * 0.25, top * 0.32, -len / 2]] },
    { name: "left side", at: [w / 2 + 1.0, 0], mud: [[w / 2, top * 0.35, -len * 0.25], [w / 2, top * 0.5, len * 0.05], [w / 2, top * 0.3, len * 0.3]] },
    { name: "right side", at: [-w / 2 - 1.0, 0], mud: [[-w / 2, top * 0.4, -len * 0.28], [-w / 2, top * 0.3, 0], [-w / 2, top * 0.48, len * 0.26]] }
  ];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const toWorld = (lx, lz) => ({ x: x + lx * cy + lz * sy, z: z - lx * sy + lz * cy });
  j.sides = SIDES.map((S) => {
    const p = toWorld(S.at[0], S.at[1]);
    const r = ring(); r.position.set(p.x, 0.12, p.z); scene.add(r); j.parts.push(r);
    const blobs = S.mud.map(([mx, my, mz]) => { const b = new THREE.Sprite(mudMat()); const k = rand(0.55, 0.8); b.scale.set(k, k * 0.8, 1); b.position.set(mx * 1.04, my, mz * 1.03); root.add(b); return b; });
    return { name: S.name, x: p.x, z: p.z, dirt: 1, r, blobs };
  });
  j.mats = mats; j.cx = x; j.cz = z;
  j.state = "wash";
  j.goal = () => {
    const left = j.sides.filter((q) => q.dirt > 0).length;
    return left ? { icon: "🧽", text: `Wash the car: ${left} side${left > 1 ? "s" : ""} to go!` } : { icon: "💰", text: `All clean! Go get paid by ${j.client.name}`, target: j.client.houseId };
  };
  tint(j);
  toast("Wash the car! Walk to a glowing spot and tap 🧽 Wash.", { icon: "🚗" });
}
function tint(j) {
  const clean = j.sides.reduce((a, q) => a + (1 - q.dirt), 0) / 4;
  for (const m of j.mats) m.color.setRGB(0.62 + 0.38 * clean, 0.5 + 0.5 * clean, 0.38 + 0.62 * clean);
}
function scrub(j, side) {
  G.yaw = Math.atan2(j.cx - G.pos.x, j.cz - G.pos.z);
  // a quick wipe (Run It Up's bartending arms read as scrubbing)
  const P = G.player;
  if (P && P.play && P.holding !== "seated") P.play("bartend", 1.5, 1.5);
  wipe(j, side);
}
// one wipe on a side, by the kid (scrub) or by a business partner (partnerPlan): the mud fades, the paint brightens
function wipe(j, side, who) {
  if (side.dirt <= 0 || j.state !== "wash") return;
  side.dirt = Math.max(0, side.dirt - 0.25);
  burst((side.x + j.cx) / 2, 1.0, (side.z + j.cz) / 2);
  sfx.tap();
  for (const b of side.blobs) b.material.opacity = side.dirt;
  tint(j);
  if (side.dirt === 0) {
    side.r.visible = false; sfx.coin(); pop("✨ " + (who ? who + " cleaned the " : "") + side.name + (who ? "!" : " clean!"), "gain");
    if (j.sides.every((q) => q.dirt === 0)) {
      j.state = "clean"; j.stars = j.t < 30 ? 3 : j.t < 55 ? 2 : 1;
      sfx.yay();
      toast(`Sparkling! Go tell ${j.client.name} it's done.`, { icon: "✨" });
    }
  }
}

// ---------------------------------------------------------------- a business partner on the job
// 2026-12-10 (user, play test): "they need to work alongside us, not just delegate tasks." Where the partner goes for
// the job you're on and what they do there; friends.js walks them over and runs it. me = the partner's own scratch
// state. Returns null to just follow the kid.
//   car wash: takes a dirty side away from you and really scrubs it (a wipe every ~2.4 s, same as one of your taps)
//   2026-12-12 (user: "when we do work with our cousin and/or a friend they should be assisting us, if we are mowing they
//   should be mowing, this applies for all jobs"):
//   mow: pushes their own mower down a row you aren't on (it really cuts the grass)
//   water the roses: a watering can, at a bush away from you (it really waters it)
//   tidy the garage: picks things up off the floor and puts them on the shelf
//   dog walk: the client hands them a second dog on its own leash; it trots out in front of them, beside you, all
//   the way round the block (2026-12-12, user: "make the dog walk helper actually walk a dog too")
// actor = the helper's body (their mower and their can go with it).
export function partnerPlan(j, me, name, actor) {
  if (!j || j.state === "loading" || j.state === "paying") return null;
  if (me.job !== j) { dropCan(me); me.job = j; me.dog = null; me.mower = null; me.row = null; me.rose = null; me.side = null; me.it = null; me.carry = null; }
  me.actor = actor || me.actor; me.name = name;
  const far = (p) => Math.hypot(p.x - G.pos.x, p.z - G.pos.z);
  const dt = frameDt;   // (the last frame's time step: updateFieldJobs)
  if (j.type === "carwash" && j.sides && j.state === "wash") {
    const dirty = j.sides.filter((q) => q.dirt > 0);
    if (!dirty.length) return null;
    // keep the side they're on unless it's clean or the kid walked up to it (and there's another to do)
    // two helpers (a friend + your cousin) each take their own side: people are solid now (solid.js)
    j.taken = j.taken || new Map();
    const other = (q) => [...j.taken.entries()].some(([m, s]) => m !== me && s === q && s.dirt > 0);
    if (!me.side || me.side.dirt <= 0 || other(me.side) || (far(me.side) < 1.3 && dirty.length > 1)) {
      const mine = dirty.filter((q) => !other(q));
      me.side = mine.filter((q) => far(q) >= 1.3).sort((a, b) => far(b) - far(a))[0] || mine[0] || dirty[0]; me.t = 0;
    }
    j.taken.set(me, me.side);
    const side = me.side;
    return { x: side.x, z: side.z, face: { x: j.cx, z: j.cz }, hold: "bartend",
      work: (dt) => { me.t = (me.t || 0) + dt; if (me.t > 2.4) { me.t = 0; wipe(j, side, name); } } };
  }
  if (j.type === "mow" && j.rows && (j.state === "getmower" || j.state === "mow")) return mowPlan(j, me, dt);
  if (j.type === "water" && j.roses && (j.state === "gethose" || j.state === "water")) {
    dropCan(me, true);
    const thirsty = j.roses.filter((q) => q.w < 1);
    if (!thirsty.length) { dropCan(me); return { beside: true }; }
    const taken = (q) => (j.helpers || []).some((m) => m !== me && m.rose === q);
    if (!me.rose || me.rose.w >= 1 || taken(me.rose) || (far({ x: me.rose.sx, z: me.rose.sz }) < 1.3 && thirsty.length > 1)) {
      const mine = thirsty.filter((q) => !taken(q));
      me.rose = (mine.length ? mine : thirsty).slice().sort((a, b) => far({ x: b.sx, z: b.sz }) - far({ x: a.sx, z: a.sz }))[0]; me.t = 0;
    }
    helper(j, me);
    const R = me.rose;
    // (on the other side of the bush from the kid's glowing spot, so the two of them aren't on one spot)
    const ox = R.x + (R.x - R.sx) * 0.95, oz = R.z + (R.z - R.sz) * 0.95;
    return { x: ox, z: oz, face: { x: R.x, z: R.z },
      work: () => { me.t = (me.t || 0) + dt; if (me.t > 2.6) { me.t = 0; const a = me.actor; const from = new THREE.Vector3(a ? a.root.position.x + Math.sin(a.root.rotation.y) * 0.45 : ox, 0.9, a ? a.root.position.z + Math.cos(a.root.rotation.y) * 0.45 : oz); waterAdd(j, R, from, name); } } };
  }
  dropCan(me);
  if (j.type === "garage" && j.items && j.state === "tidy") return garagePlan(j, me, dt);
  if (j.type === "dogwalk" && j.dog && (j.state === "walk" || j.state === "back")) { helperDog(j, me); return { beside: true }; }
  return { beside: true };
}
// the helper's own dog on the dog walk: another dog from the same house (a shade darker, a bit smaller), its own leash
function helperDog(j, me) {
  if (me.dog || !me.actor) return;
  helper(j, me);
  const a = me.actor, g = new THREE.Group(), m = makeVehicle("dog");
  m.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); if (o.material.color) o.material.color.multiplyScalar(0.62); } });
  g.add(m); g.scale.setScalar(0.85);
  const x = a.root.position.x + 0.6, z = a.root.position.z + 0.6;
  g.position.set(x, 0, z); scene.add(g); j.parts.push(g);
  const lg = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const leash = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x3a86ff }));
  leash.frustumCulled = false; scene.add(leash); j.parts.push(leash);
  const names = DOG_NAMES.filter((n) => n !== j.dogName), name = names[(hash(j.client.houseId) + j.dogs.length) % names.length];
  me.dog = { root: g, x, z, yaw: a.root.rotation.y, ph: 0, leash, name, actor: a, px: a.root.position.x, pz: a.root.position.z, head: a.root.rotation.y, scale: 0.85 };
  j.dogs.push(me.dog);
  toast(`${me.name} walks ${j.client.name}'s other dog, ${name}, with you! 🐕`, { icon: "🐾" });
}
// each helper's dog leads out in front of them, the way yours leads out in front of you (updateDog)
function updateHelperDogs(j, dt) {
  for (const D of j.dogs) {
    const a = D.actor, ap = a.root.position;
    // which way the helper is heading (moving), else the way they face
    const mx = ap.x - D.px, mz = ap.z - D.pz, mv = Math.hypot(mx, mz);
    if (mv > 0.02) D.head = Math.atan2(mx, mz);
    else if (dt > 0) D.head = a.root.rotation.y;
    D.px = ap.x; D.pz = ap.z;
    const tx = ap.x + Math.sin(D.head) * 1.7, tz = ap.z + Math.cos(D.head) * 1.7;
    const dx = tx - D.x, dz = tz - D.z, d = Math.hypot(dx, dz);
    let sp = 0;
    if (d > 14) { D.x = tx; D.z = tz; }
    else if (d > 0.15) { sp = Math.min(11, d * 5); D.x += dx / d * sp * dt; D.z += dz / d * sp * dt; }
    let want = sp > 1.2 ? Math.atan2(dx, dz) : D.head, dy = want - D.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    D.yaw += dy * Math.min(1, dt * 8);
    const q = { x: D.x, z: D.z }; collide(q, 0.3); D.x = q.x; D.z = q.z;
    const k = Math.min(1, sp / 3);
    D.ph += dt * (4 + sp * 2.2);
    const y = Math.abs(Math.sin(D.ph)) * 0.05 * k;
    D.root.position.set(D.x, y, D.z);
    D.root.rotation.set(Math.sin(D.ph * 2) * 0.05 * k, D.yaw + (k < 0.1 ? Math.sin(D.ph * 0.6) * 0.25 : 0), Math.sin(D.ph) * 0.07 * k);
    const hand = a.bone && a.bone("RightHand");
    if (hand) { a.root.updateMatrixWorld(true); hand.getWorldPosition(_h); } else _h.set(ap.x, 1.0, ap.z);
    const arr = D.leash.geometry.attributes.position.array;
    arr[0] = _h.x; arr[1] = _h.y; arr[2] = _h.z;
    arr[3] = D.x + Math.sin(D.yaw) * 0.27; arr[4] = 0.47 + y; arr[5] = D.z + Math.cos(D.yaw) * 0.27;
    D.leash.geometry.attributes.position.needsUpdate = true;
  }
}
function helper(j, me) { j.helpers = j.helpers || []; if (!j.helpers.includes(me)) j.helpers.push(me); }
// a green watering can in the helper's right hand side (on their body, so it goes where they go)
function dropCan(me, want) {
  if (want) {
    if (me.can || !me.actor) return;
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.26, 14), m); g.add(body);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.34, 8), m); sp.position.set(0, 0.06, 0.2); sp.rotation.x = 1.0; g.add(sp);
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 12, Math.PI), m); hd.position.y = 0.13; g.add(hd);
    const s = (me.actor.height || 1.8) / 1.8; g.scale.setScalar(s);
    g.position.set(0.28 * s, 0.62 * s, 0.22 * s);
    me.actor.root.add(g); me.can = g;
  } else if (me.can) { if (me.can.parent) me.can.parent.remove(me.can); me.can = null; }
}
// mowing alongside you: their own mower, down a row you aren't on, end to end, then the next row
function mowPlan(j, me, dt) {
  helper(j, me);
  const Y = j.Ylawn;
  if (!me.mower) {
    const a = me.actor;
    me.mower = prop(j, "mower", a ? a.root.position.x : j.park.x, a ? a.root.position.z : j.park.z, 0);
    me.mower.visible = false;
  }
  const kidRow = j.rows.reduce((b, r) => (Math.abs(r.z - G.pos.z) < Math.abs(b.z - G.pos.z) ? r : b), j.rows[0]);
  const open = j.rows.filter((r) => !r.done && !(j.helpers.some((m) => m !== me && m.row === r)));
  if (!me.row || me.row.done || me.x === undefined || (me.row === kidRow && open.some((r) => r !== kidRow) && j.state === "mow")) {
    const rank = (r) => (r.helperDone ? 100 : 0) - Math.abs(r.z - G.pos.z);   // rows they haven't pushed yet first, far from you
    const pick = open.filter((r) => r !== kidRow).sort((a, b) => rank(a) - rank(b))[0] || open[0];
    if (!pick) { me.row = null; return { beside: true }; }
    me.row = pick;
    // start at whichever end of the row is nearer
    const a = me.actor, ax = a ? a.root.position.x : pick.sx;
    me.from = Math.abs(ax - pick.sx) < Math.abs(ax - pick.ex) ? pick.sx : pick.ex; me.to = me.from === pick.sx ? pick.ex : pick.sx;
    me.x = me.from; me.go = false;
  }
  const r = me.row, dir = Math.sign(me.to - me.from) || 1;
  // once they're at their spot they push steadily down the row (the spot runs ahead of them at a walking pace, so
  // they keep walking rather than stop-start)
  const a = me.actor, d = a ? Math.hypot(a.root.position.x - me.x, a.root.position.z - r.z) : 0;
  if (d < 0.75) {
    me.go = true;
    me.x += dir * 1.25 * dt;
    if ((me.x - me.to) * dir >= 0) { r.helperDone = true; const x = me.to; me.x = undefined; return { x, z: r.z, face: { x: x + dir * 3, z: r.z }, push: true }; }
  }
  return { x: me.x, z: r.z, face: { x: me.x + dir * 3, z: r.z }, push: true };
}
// tidying with you: pick something up off the floor, carry it to the shelf, put it up
function garagePlan(j, me, dt) {
  helper(j, me);
  const a = me.actor, at = (x, z) => (a ? Math.hypot(a.root.position.x - x, a.root.position.z - z) : 0);
  // (close enough counts: a box can sit against the garage wall where nobody can stand exactly on it)
  if (me.carry) {
    const sl = j.slots.find((q) => !q.used);
    if (!sl) { me.carry = null; return { beside: true }; }
    const sp = { x: j.shelfFront.x + 0.6, z: j.shelfFront.z };
    if (at(sp.x, sp.z) < 1.1) { me.t = (me.t || 0) + dt; if (me.t > 0.5) { me.t = 0; putUp(j, me.carry, sl, me.name || ""); me.carry = null; } }
    return { x: sp.x, z: sp.z, face: { x: sp.x, z: sl.z }, carry: true };
  }
  const floor = j.items.filter((q) => q.state === "floor" && q !== j.carrying && !j.helpers.some((m) => m !== me && m.it === q));
  if (!me.it || me.it.state !== "floor") me.it = floor.sort((p, q) => Math.hypot(q.x - G.pos.x, q.z - G.pos.z) - Math.hypot(p.x - G.pos.x, p.z - G.pos.z))[0] || null;
  if (!me.it) return { beside: true };
  const it = me.it;
  if (at(it.x, it.z) < 1.1) {
    me.t = (me.t || 0) + dt;
    if (me.t > 0.6) { me.t = 0; it.state = "held"; it.by = me; it.r.visible = false; me.carry = it; me.it = null; sfx.tap(); }
  }
  return { x: it.x + 0.45, z: it.z, face: { x: it.x, z: it.z } };
}
// one thing onto the shelf (by the kid or a helper); the last one finishes the job
function putUp(j, it, sl, who) {
  sl.used = true; it.state = "shelf"; it.by = null;
  it.g.position.set(sl.x, sl.y, sl.z); it.g.rotation.y = 0;
  sfx.coin(); pop("✨ " + it.icon + " put away" + (who ? " by " + who : "") + "!", "gain");
  if (j.items.every((q) => q.state === "shelf")) {
    j.state = "clean"; j.stars = j.t < 50 ? 3 : j.t < 85 ? 2 : 1; sfx.yay();
    if (j.carrying) j.carrying = null;
    toast(`The garage is spotless! Go tell ${j.client.name}.`, { icon: "✨" });
  }
}

// ---------------------------------------------------------------- dog walk
async function dogWalk(j) {
  const h = house(j.client.houseId), s = h.face === "n" ? -1 : 1;
  await loadVehicle("dog");
  if (G.job !== j) return;
  const cx = [-40, 0, 40].reduce((a, b) => (Math.abs(b - h.x) < Math.abs(a - h.x) ? b : a)), cz = h.z - s * 7, R = 15;
  const front = cz + s * R, back = cz - s * R;
  // out the front path to the sidewalk, all the way round the block, back up the path
  j.wps = [{ x: h.x, z: front }, { x: cx + R, z: front }, { x: cx + R, z: back }, { x: cx - R, z: back }, { x: cx - R, z: front }, { x: h.x, z: front }, { x: h.fx, z: h.fz }];
  j.wi = 0;
  const dog = new THREE.Group(); dog.add(makeVehicle("dog"));
  dog.position.set(h.fx + 0.8, 0, h.fz + s * 1.2); scene.add(dog); j.parts.push(dog);
  j.dog = { root: dog, x: dog.position.x, z: dog.position.z, yaw: 0, ph: 0, sniff: 0 };
  j.dogs = [];   // the helpers' dogs (helperDog)
  // the leash: hand to collar
  const lg = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  j.leash = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xe63946 }));
  j.leash.frustumCulled = false; scene.add(j.leash); j.parts.push(j.leash);
  j.dogName = DOG_NAMES[hash(j.client.houseId) % DOG_NAMES.length];   // the same dog lives there every day
  j.state = "walk";
  // the arrows show the next two legs only: the loop starts and ends at the door, so the whole route would point
  // both ways at once out front
  // (and they start from the kid's spot dropped onto the current leg, so they stay on the sidewalk, not across the lawn)
  const onLeg = () => {
    if (j.wi === 0) return [];
    const a = j.wps[j.wi - 1], b = j.wps[j.wi], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((G.pos.x - a.x) * dx + (G.pos.z - a.z) * dz) / L2));
    return [{ x: a.x + dx * t, z: a.z + dz * t }];
  };
  j.trail = () => (j.state === "walk" ? { key: "dog" + j.wi, pts: () => [{ x: G.pos.x, z: G.pos.z }, ...onLeg(), ...j.wps.slice(j.wi, j.wi + 2)] } : null);
  j.goal = () => (j.state === "walk" ? { icon: "🐕", text: `Walk ${j.dogName} round the block: follow the arrows!` } : { icon: "🐕", text: `Give ${j.dogName} back to ${j.client.name}`, target: j.client.houseId });
  toast(`This is ${j.dogName}! Follow the glowing arrows round the block. 🐾`, { icon: "🐕" });
}
const _h = new THREE.Vector3();
function updateDog(j, dt) {
  const D = j.dog, p = D.root.position;
  // 2026-12-12 (user): "the dog should always be in front of the character", walking or in the golf cart. The dog
  // leads on the leash: it heads for a spot out in front of the kid (further out past the cart's nose when driving)
  // and swings round when the kid turns. Stopped, it waits out front and sniffs.
  const lead = G.driving ? 3.6 : 1.9;
  const tx = G.pos.x + Math.sin(G.yaw) * lead, tz = G.pos.z + Math.cos(G.yaw) * lead;
  const dx = tx - D.x, dz = tz - D.z, d = Math.hypot(dx, dz);
  let sp = 0;
  if (d > 14) { D.x = tx; D.z = tz; }   // left far behind (a teleport, the auto-walk): just be there
  else if (d > 0.15) {
    sp = Math.min(G.driving ? 16 : 11, d * 5);
    D.x += dx / d * sp * dt; D.z += dz / d * sp * dt;
  }
  // face where it's trotting; standing (or only shuffling), face the way the kid faces
  let want = sp > 1.2 ? Math.atan2(dx, dz) : G.yaw, dy = want - D.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
  D.yaw += dy * Math.min(1, dt * 8);
  const q = { x: D.x, z: D.z }; collide(q, 0.35); D.x = q.x; D.z = q.z;
  // Meshy's dog has no rig: a trot bounce and a waddle while it moves (Wrong Door's trick), a sniff when it stops
  const mv = Math.min(1, sp / 3);
  D.ph += dt * (4 + sp * 2.2);
  p.set(D.x, Math.abs(Math.sin(D.ph)) * 0.06 * mv, D.z);
  D.root.rotation.set(Math.sin(D.ph * 2) * 0.05 * mv, D.yaw + (mv < 0.1 ? Math.sin(D.ph * 0.6) * 0.25 : 0), Math.sin(D.ph) * 0.07 * mv);
  // leash: the kid's right hand (or about there) to the collar
  const a = G.player, hand = a && a.bone && a.bone("RightHand");
  if (hand) { a.root.updateMatrixWorld(true); hand.getWorldPosition(_h); } else _h.set(G.pos.x, 1.1, G.pos.z);
  const arr = j.leash.geometry.attributes.position.array;
  arr[0] = _h.x; arr[1] = _h.y; arr[2] = _h.z;
  arr[3] = D.x + Math.sin(D.yaw) * 0.32; arr[4] = 0.55 + p.y; arr[5] = D.z + Math.cos(D.yaw) * 0.32;
  j.leash.geometry.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- mow the lawn (the back yard)
// Tall grass tufts (one instanced mesh) on a grid over the back lawn; whatever passes under the mower deck is cut short.
let tuftGeo = null;
function tuftGeometry() {
  if (tuftGeo) return tuftGeo;
  const p = [], c = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, lx = Math.cos(a) * 0.09, lz = Math.sin(a) * 0.09, w = 0.05, h = 0.42 + (i % 3) * 0.08;
    p.push(-w * Math.sin(a), 0, w * Math.cos(a), w * Math.sin(a), 0, -w * Math.cos(a), lx * 1.6, h, lz * 1.6);
    c.push(0.22, 0.42, 0.15, 0.22, 0.42, 0.15, 0.55, 0.8, 0.3);
  }
  tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  tuftGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  tuftGeo.computeVertexNormals();
  return tuftGeo;
}
let clipMat = null;
function clippings(x, z) {
  clipMat = clipMat || new THREE.SpriteMaterial({ map: canvasTex((g, n) => { g.fillStyle = "#6fbf3f"; for (let k = 0; k < 6; k++) g.fillRect(Math.random() * n, Math.random() * n, n * 0.12, n * 0.3); }), transparent: true, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(clipMat.clone()); const k = rand(0.12, 0.22); s.scale.set(k, k, 1);
    s.position.set(x + rand(-0.3, 0.3), 0.25, z + rand(-0.3, 0.3)); scene.add(s);
    bubbles.push({ s, vy: rand(0.6, 1.4), t: rand(0.4, 0.7) });
  }
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _sc = new THREE.Vector3();
async function mowLawn(j) {
  const h = house(j.client.houseId), Y = yard(h), s = Y.s;
  await loadVehicle("mower");
  if (G.job !== j) return;
  // back lawn: from just behind the house to the block's middle, the lot's width; clear of the back-yard tree
  const z0 = h.z - s * 4.0, z1 = h.z - s * 6.5, x0 = h.x - 6.2, x1 = h.x + 6.2;
  const tx = h.x + 2.6, tz = h.z - s * 5.6;
  const cells = [];
  for (let x = x0; x <= x1 + 1e-6; x += 0.42) for (let k = 0; k <= 6; k++) {
    const z = z0 + (z1 - z0) * k / 6;
    if (Math.hypot(x - tx, z - tz) < 1.0) continue;
    cells.push({ x: x + rand(-0.08, 0.08), z: z + rand(-0.08, 0.08), cut: false, r: rand(0, 6.28), k: rand(0.9, 1.25) });
  }
  const mesh = new THREE.InstancedMesh(tuftGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), cells.length);
  cells.forEach((c, i) => setTuft(mesh, i, c));
  scene.add(mesh); j.parts.push(mesh);
  LOOK.hole.value.set(x0 - 0.4, Math.min(z0, z1) - 0.4, x1 + 0.4, Math.max(z0, z1) + 0.4);   // (the grass that follows you keeps off it)
  j.cells = cells; j.grass = mesh; j.left = cells.length; j.Ylawn = Y;
  // three rows, each with a glowing start spot on the outer side; tap -> push the mower down to the other end
  const sx = Y.dir > 0 ? x1 : x0, ex = Y.dir > 0 ? x0 : x1;
  j.rows = [0, 1, 2].map((r) => {
    const z = z0 + (z1 - z0) * (r + 0.5) / 3;
    return { z, sx, ex, r: spot(j, sx + Y.dir * 0.4, z, 0.8), done: false };
  });
  // the mower waits at the start of the first row
  j.park = { x: sx + Y.dir * 1.3, z: j.rows[0].z };
  j.mower = prop(j, "mower", j.park.x, j.park.z, Y.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
  j.grab = spot(j, j.park.x + Y.dir * 0.9, j.park.z);
  j.state = "getmower";
  j.goal = () => j.state === "getmower" ? { icon: "🌱", text: "Grab the mower in the back yard!", target: null }
    : j.state === "mow" ? { icon: "🌱", text: `Mow the back lawn: ${Math.round((1 - j.left / j.cells.length) * 100)}% done` }
    : j.state === "park" ? { icon: "🌱", text: "All mowed! Park the mower back where it was." }
    : { icon: "💰", text: `Go get paid by ${j.client.name}`, target: j.client.houseId };
  toast("The mower's in the back yard. Grab it and mow the lawn!", { icon: "🌱" });
}
function setTuft(mesh, i, c) {
  _q.setFromAxisAngle(_v.set(0, 1, 0), c.r);
  _sc.set(c.k, c.cut ? 0.22 : c.k * 1.15, c.k);
  _m4.compose(_v.set(c.x, 0, c.z), _q, _sc);
  mesh.setMatrixAt(i, _m4);
}
function grabMower(j) {
  j.state = "mow"; j.grab.visible = false;
  const P = G.player;
  // 2026-12-10 round 3 (user): "the head and shoulders lean forward inside the handlebars, arms extended; the mower needs
  // to be on the hands only." Walk upright (the normal walk/idle) with just the arms from the push clip, held still on the
  // bar; updateMower puts the mower's handlebar in the kid's hands.
  // (frame 0 of the push clip puts the hands on the bar with the body upright: checked side-on in headless Edge, 2026-12-10)
  if (P && P.carry) P.carry({ arms: "push", armsAt: 0 });
  G.lock = 0.9; sfx.tap();
  toast("Walk the mower over the tall grass, or tap 🌱 at a glowing spot to mow a whole row.", { icon: "🌱" });
}
function mowRow(j, row) {
  G.auto = [{ x: row.sx, z: row.z }, { x: row.ex, z: row.z }];
  sfx.tap();
}
// The mower's handlebar grip in its own frame: the average of its highest points (measured once per job).
function gripOf(obj) {
  const ry = obj.rotation.y, px = obj.position.x, pz = obj.position.z;
  obj.rotation.y = 0; obj.position.set(0, 0, 0); obj.updateMatrixWorld(true);
  const v = new THREE.Vector3(), pts = [];
  let top = -1e9;
  obj.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.position) return;
    const pa = m.geometry.attributes.position, step = Math.max(1, Math.floor(pa.count / 4000));
    for (let i = 0; i < pa.count; i += step) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); if (v.y > top) top = v.y; }
  });
  let x = 0, z = 0, n = 0;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] > top * 0.93) { x += pts[i]; z += pts[i + 2]; n++; }
  obj.rotation.y = ry; obj.position.set(px, 0, pz); obj.updateMatrixWorld(true);
  return n ? { x: x / n, y: top, z: z / n } : null;
}
// Where the mower goes: its grip between the kid's hands (real bodies), else a step ahead (a stand-in).
const _hl = new THREE.Vector3(), _hr = new THREE.Vector3();
function mowerAt(j) {
  const P = G.player, L = P && P.bone && P.bone("LeftHand"), R = P && P.bone && P.bone("RightHand");
  if (j.grip === undefined) j.grip = gripOf(j.mower);
  if (!L || !R || !j.grip) { const f = fwd(1.05); return { mx: f.x, mz: f.z, x: f.x, z: f.z }; }
  L.getWorldPosition(_hl); R.getWorldPosition(_hr);
  const hx = (_hl.x + _hr.x) / 2, hz = (_hl.z + _hr.z) / 2, c = Math.cos(G.yaw), s = Math.sin(G.yaw), g = j.grip;
  const mx = hx - (g.x * c + g.z * s), mz = hz - (-g.x * s + g.z * c);
  return { mx, mz, x: mx, z: mz };
}
function cutAt(j, x, z, dt, who) {
  let cut = 0;
  j.cells.forEach((c, i) => {
    if (!c.cut && Math.hypot(c.x - x, c.z - z) < 0.55) { c.cut = true; setTuft(j.grass, i, c); cut++; }
  });
  if (cut) {
    j.grass.instanceMatrix.needsUpdate = true; j.left -= cut;
    who.clipT = (who.clipT || 0) - dt; if (who.clipT <= 0) { who.clipT = 0.12; clippings(x, z); }
  }
}
// helpers' mowers (partnerPlan mowPlan): in their hands, a step ahead, cutting as they go
function updateHelperMowers(j, dt) {
  for (const me of j.helpers || []) {
    if (!me.mower) continue;
    const a = me.actor, on = !!(a && me.go && me.row && (j.state === "mow" || j.state === "getmower") && a.root.visible !== false);
    if (a && me.go && me.row) {
      const ry = a.root.rotation.y, mx = a.root.position.x + Math.sin(ry) * 0.95, mz = a.root.position.z + Math.cos(ry) * 0.95;
      me.mower.visible = true; me.mower.position.set(mx, 0, mz); me.mower.rotation.y = ry;
      if (on) cutAt(j, mx, mz, dt, me);
    }
    if (a && a.carry && (on ? "push" : "") !== (me.pushing || "")) { me.pushing = on ? "push" : ""; a.carry(on ? { arms: "push", armsAt: 0 } : null); }
  }
}
function updateMower(j, dt) {
  if (j.state !== "mow" && j.state !== "park") return;
  const f = mowerAt(j);
  j.mower.position.set(f.mx, 0, f.mz); j.mower.rotation.y = G.yaw;
  if (j.state !== "mow") return;
  if (G.player && j.mower) cutAt(j, f.x, f.z, dt, j);
  for (const r of j.rows) if (!r.done) {
    const mine = j.cells.filter((c) => Math.abs(c.z - r.z) < (Math.abs(j.rows[1].z - j.rows[0].z) / 2));
    if (mine.filter((c) => !c.cut).length <= mine.length * 0.06) { r.done = true; r.r.visible = false; sfx.coin(); pop("✨ Row mowed!", "gain"); }
  }
  if (j.left <= j.cells.length * 0.05) {
    for (const c of j.cells) c.cut = true;
    j.cells.forEach((c, i) => setTuft(j.grass, i, c)); j.grass.instanceMatrix.needsUpdate = true; j.left = 0;
    j.state = "park"; j.stars = j.t < 45 ? 3 : j.t < 80 ? 2 : 1; G.auto = null;
    for (const me of j.helpers || []) { me.go = false; me.row = null; }
    j.grab.visible = true; sfx.yay();
    toast("The lawn looks great! Park the mower back at its spot.", { icon: "🌱" });
  }
}
function parkMower(j) {
  const P = G.player;
  if (P && P.carry) P.carry(null);
  if (P && P.play) P.play("push_stop", 2, 2);
  j.mower.position.set(j.park.x, 0, j.park.z);
  j.grab.visible = false; j.state = "clean"; sfx.tap(); G.lock = 0.8;
  toast(`All done! Go tell ${j.client.name}.`, { icon: "✨" });
}

// ---------------------------------------------------------------- water the roses (front yard)
let dropMat = null;
const drops = [];
function spray(from, to) {
  dropMat = dropMat || new THREE.SpriteMaterial({ map: canvasTex((g, n) => { const r = g.createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2); r.addColorStop(0, "rgba(220,240,255,1)"); r.addColorStop(1, "rgba(80,160,255,0)"); g.fillStyle = r; g.fillRect(0, 0, n, n); }), transparent: true, depthWrite: false });
  const T = 0.55;
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(dropMat); const k = rand(0.1, 0.2); s.scale.set(k, k, 1);
    s.position.copy(from); scene.add(s);
    const tx = to.x + rand(-0.35, 0.35), ty = to.y + rand(-0.15, 0.2), tz = to.z + rand(-0.35, 0.35);
    drops.push({ s, vx: (tx - from.x) / T, vy: (ty - from.y) / T + 4.9 * T, vz: (tz - from.z) / T, t: T + rand(0, 0.25), d: i * 0.012 });
  }
}
async function waterRoses(j) {
  const h = house(j.client.houseId), Y = yard(h), s = Y.s;
  await Promise.all([loadVehicle("rosebush"), loadVehicle("hosereel")]);
  if (G.job !== j) return;
  // four bushes across the front lawn on the outer side, the hose reel against the house's outer side wall
  const hw = h.big ? 4.75 : 4, z = h.z + s * 5.4;
  j.roses = [1.9, 3.15, 4.4, 5.55].map((o) => {
    const x = h.x + Y.dir * o;
    const g = prop(j, "rosebush", x, z, rand(0, 6.28));
    const mats = [];
    g.traverse((m) => { if (m.isMesh && m.material && m.material.map) { m.material = m.material.clone(); mats.push(m.material); } });
    const col = { c: true, x, z, r: 0.42 }; world.colliders.push(col); j.cols.push(col);
    // stand on the house side of it, facing out
    const r = spot(j, x, z - s * 1.0, 0.75);
    const R = { x, z, sx: x, sz: z - s * 1.0, g, mats, w: 0, r };
    droop(R);
    return R;
  });
  const rx = h.x + Y.dir * (hw + 0.45), rz = h.z + s * 2.2;
  j.reel = prop(j, "hosereel", rx, rz, Y.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  j.reelAt = { x: rx, z: rz };
  const rc = { c: true, x: rx, z: rz, r: 0.35 }; world.colliders.push(rc); j.cols.push(rc);
  j.grab = spot(j, rx + s * 0 + Y.dir * 0, rz + s * 0.9);
  // the hose: a tube from the reel, along the ground, up to the kid's hand
  j.hoseMat = new THREE.MeshLambertMaterial({ color: 0x2b9348 });
  j.nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 8).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffc300 }));
  j.nozzle.visible = false; scene.add(j.nozzle); j.parts.push(j.nozzle);
  j.state = "gethose";
  j.goal = () => {
    const left = j.roses.filter((q) => q.w < 1).length;
    return j.state === "gethose" ? { icon: "💧", text: "Grab the hose from the reel by the house!" }
      : j.state === "water" ? { icon: "💧", text: `Water the roses: ${left} bush${left > 1 ? "es" : ""} to go!` }
      : j.state === "stow" ? { icon: "💧", text: "Put the hose back on the reel." }
      : { icon: "💰", text: `Go get paid by ${j.client.name}`, target: j.client.houseId };
  };
  toast("The roses are thirsty! Grab the hose from the reel by the house.", { icon: "🌹" });
}
function droop(R) {
  const w = R.w, inner = R.g.children[0];
  inner.scale.set(1, 0.72 + 0.28 * w, 1);
  inner.rotation.z = (1 - w) * 0.12;
  for (const m of R.mats) m.color.setRGB(0.72 + 0.28 * w, 0.62 + 0.38 * w, 0.42 + 0.58 * w);
}
function waterRose(j, R) {
  G.yaw = Math.atan2(R.x - G.pos.x, R.z - G.pos.z);
  const from = handPos().clone(); from.y = Math.max(0.8, from.y);
  spray(from, new THREE.Vector3(R.x, 0.75, R.z));
  waterAdd(j, R, null);
}
// one splash on a bush, from the kid's hose or a helper's watering can (from = where the water comes from)
function waterAdd(j, R, from, who) {
  if (R.w >= 1) return;
  if (from) spray(from, new THREE.Vector3(R.x, 0.75, R.z));
  sfx.tap();
  R.w = Math.min(1, R.w + 0.25);
  setTimeout(() => { if (G.job === j) droop(R); }, 500);
  if (R.w >= 1) {
    R.r.visible = false;
    setTimeout(() => { if (G.job === j) { sfx.coin(); pop("🌹 " + (who ? who + " perked up the roses!" : "Roses perked up!"), "gain"); } }, 500);
    if (j.roses.every((q) => q.w >= 1)) {
      // (the kid still has the hose out: put it back; never took it: the helpers did it all, done)
      if (j.state === "water") { j.state = "stow"; j.grab.visible = true; toast("Beautiful! Now put the hose back on the reel.", { icon: "🌹" }); }
      else { j.state = "clean"; j.grab.visible = false; toast(`All watered! Go tell ${j.client.name}.`, { icon: "✨" }); }
      j.stars = j.t < 35 ? 3 : j.t < 60 ? 2 : 1;
    }
  }
}
function updateHose(j) {
  const on = j.state === "water" || j.state === "stow";
  j.nozzle.visible = on;
  if (j.hose) { j.hose.visible = on; }
  if (!on) return;
  const hand = handPos();
  j.nozzle.position.copy(hand); j.nozzle.rotation.y = G.yaw;
  // reel -> down to the ground -> along the ground -> up to the hand
  const a = new THREE.Vector3(j.reelAt.x, 0.45, j.reelAt.z), b = new THREE.Vector3(hand.x, hand.y, hand.z);
  const g1 = new THREE.Vector3(j.reelAt.x + (b.x - a.x) * 0.15, 0.06, j.reelAt.z + (b.z - a.z) * 0.15);
  const g2 = new THREE.Vector3(a.x + (b.x - a.x) * 0.8, 0.06, a.z + (b.z - a.z) * 0.8);
  const curve = new THREE.CatmullRomCurve3([a, g1, g2, b]);
  const geo = new THREE.TubeGeometry(curve, 24, 0.03, 5, false);
  if (j.hose) { j.hose.geometry.dispose(); j.hose.geometry = geo; }
  else { j.hose = new THREE.Mesh(geo, j.hoseMat); j.hose.frustumCulled = false; scene.add(j.hose); j.parts.push(j.hose); }
}
function grabHose(j) { j.state = "water"; j.grab.visible = false; sfx.tap(); toast("Walk to a glowing spot by a rose bush and tap 💧 Water.", { icon: "💧" }); }
function stowHose(j) { j.state = "clean"; j.grab.visible = false; sfx.tap(); toast(`All done! Go tell ${j.client.name}.`, { icon: "✨" }); }

// ---------------------------------------------------------------- tidy the garage
async function tidyGarage(j) {
  const h = house(j.client.houseId), Y = yard(h), s = Y.s;
  await Promise.all([loadVehicle("shelf"), loadVehicle("box")]);
  if (G.job !== j) return;
  // lift the garage's roof + door off for the job, so the shelf and every spot on it are in plain view (cancelFieldJob
  // puts them back); j.Y lets main.js bring the camera in close while you're in or near the garage
  j.top = world.garageTops[j.client.houseId]; if (j.top) j.top.visible = false;
  j.Y = Y;
  // the shelf against the garage's back wall, facing the door
  const shz = Y.gz - s * (Y.gd / 2 - 0.18 - 0.5);
  j.shelf = prop(j, "shelf", Y.gx, shz, s > 0 ? 0 : Math.PI);
  const top = j.shelf.children[0].userData.top || 1.6;
  // six spots on three shelves (bottom, middle, upper), two across
  j.slots = [];
  for (const lv of [0.06, 0.38, 0.69]) for (const dx of [-0.45, 0.45]) j.slots.push({ x: Y.gx + dx, y: top * lv + 0.02, z: shz, used: false });
  j.put = spot(j, Y.gx, shz + s * 1.0);
  j.shelfFront = { x: Y.gx, z: shz + s * 1.0 };
  j.put.visible = false;
  // the mess: four boxes, a ball and a toolbox on the garage floor and the driveway
  const mk = [];
  for (let i = 0; i < 4; i++) { const g = new THREE.Group(); g.add(makeVehicle("box")); g.children[0].scale.setScalar(rand(0.75, 0.9)); mk.push({ g, name: "box", icon: "📦" }); }
  { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 })); m.position.y = 0.18; m.castShadow = true; g.add(m); mk.push({ g, name: "ball", icon: "⚽" }); }
  { const g = new THREE.Group(); const red = new THREE.MeshStandardMaterial({ color: 0xc1121f, roughness: 0.45, metalness: 0.3 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.24), red); b.position.y = 0.12; b.castShadow = true; g.add(b);
    const hdl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x222222 })); hdl.position.y = 0.3; g.add(hdl);
    mk.push({ g, name: "toolbox", icon: "🧰" }); }
  const spots = [[-0.6, 0.9], [0.55, 1.6], [-0.4, 2.5], [0.6, 3.4], [-0.55, 4.3], [0.3, 5.2]];   // along x, then out from the back wall
  j.items = mk.map((it, i) => {
    const [ox, oz] = spots[i];
    const x = Y.gx + ox, z = Y.gz - s * Y.gd / 2 + s * oz;
    it.g.position.set(x, 0, z); it.g.rotation.y = rand(0, 6.28);
    scene.add(it.g); j.parts.push(it.g);
    return { ...it, x, z, r: spot(j, x, z, 0.6), state: "floor" };
  });
  j.state = "tidy"; j.carrying = null;
  j.goal = () => {
    const left = j.items.filter((q) => q.state !== "shelf").length;
    return j.state === "tidy" ? { icon: "📦", text: j.carrying ? `Put the ${j.carrying.name} on the shelf` : `Tidy the garage: ${left} thing${left > 1 ? "s" : ""} to put away!` }
      : { icon: "💰", text: `Go get paid by ${j.client.name}`, target: j.client.houseId };
  };
  toast("What a mess! Pick things up and put them on the shelf at the back of the garage.", { icon: "📦" });
}
function pickUp(j, it) {
  const P = G.player;
  G.yaw = Math.atan2(it.x - G.pos.x, it.z - G.pos.z);
  if (P && P.play) P.play("picking_up", 3.2, 4.2);
  G.lock = 1.25;
  it.r.visible = false; it.state = "held"; j.carrying = it; j.put.visible = true;
  for (const q of j.items) if (q.state === "floor") q.r.visible = false;
  setTimeout(() => { if (G.job === j && P && P.carry) P.carry({ idle: "box_idle", walk: "box_walk", speed: 1.8 }); }, 900);
  sfx.tap();
}
function putAway(j) {
  const it = j.carrying, P = G.player, sl = j.slots.find((q) => !q.used);
  if (!it || !sl) return;
  G.yaw = Math.atan2(sl.x - G.pos.x, sl.z - G.pos.z);
  if (P && P.carry) P.carry(null);
  if (P && P.play) P.play("lifting", 4, 5.5);
  G.lock = 1.3;
  sl.used = true; it.state = "placing"; j.carrying = null; j.put.visible = false;
  setTimeout(() => {
    if (G.job !== j) return;
    for (const q of j.items) if (q.state === "floor") q.r.visible = true;
    putUp(j, it, sl, "");
  }, 1100);
}
function updateCarry(j) {
  // what the helpers are carrying: in front of them, at their hands
  for (const q of j.items) if (q.state === "held" && q.by && q.by.actor) {
    const a = q.by.actor.root, ry = a.rotation.y;
    q.g.position.set(a.position.x + Math.sin(ry) * 0.42, 0.72, a.position.z + Math.cos(ry) * 0.42); q.g.rotation.y = ry;
  }
  const it = j.carrying; if (!it || it.state !== "held") return;
  if (G.lock > 0.35) return;   // still bending down for it
  const f = fwd(0.42);
  it.g.position.set(f.x, 0.72, f.z); it.g.rotation.y = G.yaw;
}

// ---------------------------------------------------------------- each frame + what you can tap
let frameDt = 1 / 30;
export function updateFieldJobs(dt) {
  frameDt = Math.min(0.1, dt || 0);
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t -= dt; b.s.position.y += b.vy * dt; b.s.material.opacity = Math.min(1, b.t * 2);
    if (b.t <= 0) { scene.remove(b.s); b.s.material.dispose(); bubbles.splice(i, 1); }
  }
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (d.d > 0) { d.d -= dt; continue; }
    d.t -= dt; d.vy -= 9.8 * dt;
    d.s.position.x += d.vx * dt; d.s.position.y += d.vy * dt; d.s.position.z += d.vz * dt;
    if (d.t <= 0 || d.s.position.y < 0.05) { scene.remove(d.s); drops.splice(i, 1); }
  }
  if (trail) trail.update(dt);
  const j = G.job; if (!j || j.state === "loading") return;
  if (!/^(clean|back|paying)$/.test(j.state)) j.t += dt;
  const k = 0.6 + Math.sin(performance.now() / 250) * 0.25;
  if (j.sides) for (const q of j.sides) q.r.material.opacity = k;
  for (const r of j.rings) r.material.opacity = k;
  if (j.mower) { updateHelperMowers(j, dt); updateMower(j, dt); }
  if (j.reel) updateHose(j);
  if (j.items) updateCarry(j);
  if (j.dog) {
    updateDog(j, dt);
    if (j.dogs && j.dogs.length) updateHelperDogs(j, dt);
    if (j.state === "walk") {
      const wp = j.wps[j.wi];
      if (Math.hypot(G.pos.x - wp.x, G.pos.z - wp.z) < (j.wi === j.wps.length - 1 ? 2.6 : 3.2)) {
        j.wi++;
        if (j.wi >= j.wps.length) {
          j.state = "back"; j.stars = j.t < 50 ? 3 : j.t < 80 ? 2 : 1;
          sfx.yay(); toast(`Great walk! Give ${j.dogName} back to ${j.client.name}.`, { icon: "🐾" });
        } else sfx.tap();
      }
    }
  }
}
// [{ id, x, z, icon, label, act, r }] for main.js's action button
export function jobSpots() {
  const j = G.job; if (!j) return [];
  const out = [];
  if (j.state === "wash") for (const q of j.sides) if (q.dirt > 0) out.push({ id: "scrub_" + q.name, x: q.x, z: q.z, icon: "🧽", label: "Wash the " + q.name, act: () => scrub(j, q), r: 1.5 });
  // mow
  if (j.state === "getmower") out.push({ id: "grabmower", x: j.grab.position.x, z: j.grab.position.z, icon: "✋", label: "Grab the mower", act: () => grabMower(j), r: 1.6 });
  if (j.state === "mow") for (const [i, row] of j.rows.entries()) if (!row.done) out.push({ id: "mowrow" + i, x: row.r.position.x, z: row.r.position.z, icon: "🌱", label: "Mow this row", act: () => mowRow(j, row), r: 1.3 });
  if (j.state === "park") out.push({ id: "parkmower", x: j.grab.position.x, z: j.grab.position.z, icon: "🅿️", label: "Park the mower", act: () => parkMower(j), r: 1.8 });
  // water
  if (j.state === "gethose") out.push({ id: "grabhose", x: j.grab.position.x, z: j.grab.position.z, icon: "✋", label: "Grab the hose", act: () => grabHose(j), r: 1.5 });
  if (j.state === "water") for (const [i, R] of j.roses.entries()) if (R.w < 1) out.push({ id: "water" + i, x: R.sx, z: R.sz, icon: "💧", label: "Water the roses", act: () => waterRose(j, R), r: 1.1 });
  if (j.state === "stow") out.push({ id: "stowhose", x: j.grab.position.x, z: j.grab.position.z, icon: "🧵", label: "Put the hose back", act: () => stowHose(j), r: 1.5 });
  // garage
  if (j.state === "tidy") {
    if (j.carrying) out.push({ id: "putaway", x: j.put.position.x, z: j.put.position.z, icon: "🗄️", label: "Put it on the shelf", act: () => putAway(j), r: 1.4 });
    else for (const [i, it] of j.items.entries()) if (it.state === "floor") out.push({ id: "pick" + i, x: it.x, z: it.z, icon: it.icon, label: "Pick up the " + it.name, act: () => pickUp(j, it), r: 1.1 });
  }
  const a = j.client.actor;
  const at = a && a.root ? a.root.position : (() => { const h = house(j.client.houseId); return { x: h.fx, z: h.fz }; })();
  if (j.state === "clean") out.push({ id: "getpaid", x: at.x, z: at.z, icon: "🤝", label: "Get paid", act: () => done(j, j.stars), r: 3 });
  if (j.state === "back") out.push({ id: "givedog", x: at.x, z: at.z, icon: "🐕", label: "Give " + j.dogName + " back", act: () => done(j, j.stars), r: 3 });
  return out;
}
