// The park pond's ducks (2026-12-12, user: "improve the graphics of the ducks in the pond, we should be able to feed
// them as well"). Two mallard drakes, two hens and four ducklings behind their mum, modelled from smooth shapes with
// painted vertex colours (green head and white collar, chestnut chest, blue wing patch; the hens mottled brown).
// They paddle round the pond, bob, wag their tails and dabble (tail up, head under). Feed them from the bank: a
// handful of duck seed lands on the water, the nearest ducks hurry over and peck it up.
// Each duck is two meshes: the body and the head (on a neck pivot, for the pecking and the look-round).
import * as THREE from "three";
import { G } from "./ctx.js";

export const POND = { x: -7, z: -46, rx: 4.4, rz: 3.2, y: 0.145 };   // world.js park(): the water disc and its top
const SWIM = { rx: 3.55, rz: 2.45 };                                  // where a duck may go (clear of the rim + rushes)
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
const head = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.08 });   // a sheen
const C = (h) => new THREE.Color(h);

// Merge shapes into one geometry with a colour per vertex. part = [geometry, colour | (pos) => colour, matrix]
function merge(parts) {
  const pos = [], nor = [], col = [], idx = [];
  let base = 0;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [g0, c, m] of parts) {
    const g = g0;
    nm.getNormalMatrix(m);
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
      const cc = typeof c === "function" ? c(v) : c; col.push(cc.r, cc.g, cc.b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
    base += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const SPH = new THREE.SphereGeometry(1, 18, 12), SPH_S = new THREE.SphereGeometry(1, 8, 6);
const CONE = new THREE.ConeGeometry(1, 1, 12), CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const RING = new THREE.TorusGeometry(1, 0.22, 6, 18);
// soft feather mottling (a hen's back and the ducklings' down), fixed per vertex position
const mottle = (a, b, k = 9) => (p) => {
  const t = 0.5 + 0.5 * Math.sin(p.x * 61 * k / 9 + Math.sin(p.z * 47) * 2.3) * Math.sin(p.z * 53 * k / 9 + p.y * 37);
  return a.clone().lerp(b, t * t);
};

const LOOK = {
  drake: { body: C(0xbdb6aa), side: C(0xd8d3c9), back: C(0x7d746a), chest: C(0x6e3a21), tail: C(0x1d1d1f), head: C(0x1f6a3c), bill: C(0xd8c43a), ring: true },
  hen: { body: mottle(C(0x9a7752), C(0x5e4128)), side: mottle(C(0xa98660), C(0x6b4b2f)), back: mottle(C(0x7d5f40), C(0x4a321e)), chest: mottle(C(0x9b7a55), C(0x6a4a2e)), tail: C(0x6a4c30), head: mottle(C(0x8f7050), C(0x5a4026), 14), bill: C(0xd98a2b), stripe: true },
  chick: { body: mottle(C(0xf3d65a), C(0xd8b23a), 5), side: C(0xf6de70), back: mottle(C(0x9c7d34), C(0x6e5524), 5), chest: C(0xf6df73), tail: C(0xd8b23a), head: C(0xf3d65a), bill: C(0xe98f2a), cap: true }
};

function makeDuck(kind) {
  const L = LOOK[kind], s = (kind === "chick" ? 0.48 : 1) * 1.35;   // a touch bigger than life: they read at the game camera
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  // the body: a long rounded hull, paler flanks low down, the folded wings on the back, the chest, the tail
  const body = merge([
    [SPH, L.body, M(0, 0.07, 0, 0.165, 0.12, 0.27)],
    [SPH, L.side, M(0, 0.045, 0.01, 0.17, 0.085, 0.25)],
    [SPH, L.chest, M(0, 0.09, 0.15, 0.14, 0.115, 0.13)],
    ...[-1, 1].map((k) => [SPH, L.back, M(k * 0.085, 0.13, -0.04, 0.1, 0.06, 0.21, 0.08, k * 0.06, k * 0.1)]),
    ...(kind === "chick" ? [] : [-1, 1].map((k) => [SPH_S, C(kind === "drake" ? 0x2a4fd0 : 0x3553b8), M(k * 0.15, 0.115, -0.08, 0.012, 0.025, 0.06)])),   // the blue speculum
    [CONE, L.tail, M(0, 0.135, -0.265, 0.07, 0.13, 0.05, -2.0)],
    ...(kind === "drake" ? [[SPH_S, C(0x111113), M(0, 0.2, -0.28, 0.022, 0.03, 0.022)], [SPH_S, C(0xf1efe8), M(0, 0.1, -0.25, 0.06, 0.04, 0.05)]] : [])
  ].map(([g, c, m]) => [g, c, M(0, 0, 0, s, s, s).multiply(m)]));
  const bm = new THREE.Mesh(body, mat); bm.castShadow = true; tilt.add(bm);
  // the head on its neck: a pivot at the base of the neck, so a peck swings the whole neck down
  const pivot = new THREE.Group(); pivot.position.set(0, 0.15 * s, 0.17 * s); tilt.add(pivot);
  const hd = merge([
    [CYL, L.head, M(0, 0.05, 0.005, 0.048, 0.11, 0.045, 0.25)],
    [SPH, L.head, M(0, 0.13, 0.035, 0.07, 0.068, 0.085)],
    [SPH, L.bill, M(0, 0.115, 0.125, 0.032, 0.017, 0.062, 0.1)],
    [SPH_S, C(0x161616), M(0, 0.124, 0.178, 0.012, 0.008, 0.01)],               // the nail on the bill tip
    ...[-1, 1].map((k) => [SPH_S, C(0x0b0b0b), M(k * 0.058, 0.145, 0.068, 0.012, 0.012, 0.012)]),
    ...(L.ring ? [[RING, C(0xf4f2ea), M(0, 0.035, 0.01, 0.05, 0.05, 0.05, Math.PI / 2 - 0.25)]] : []),
    ...(L.stripe ? [-1, 1].map((k) => [SPH_S, C(0x3a2817), M(k * 0.052, 0.15, 0.06, 0.02, 0.008, 0.05)]) : []),
    ...(L.cap ? [[SPH, C(0x8a6d2a), M(0, 0.165, 0.025, 0.06, 0.035, 0.07)]] : [])
  ].map(([g, c, m]) => [g, c, M(0, 0, 0, s, s, s).multiply(m)]));
  const hm = new THREE.Mesh(hd, head); hm.castShadow = true; pivot.add(hm);
  return { root, tilt, pivot, kind, s };
}

// a ripple ring on the water (each duck trails one; seed splashes use the same kind)
const rippleMat = new THREE.MeshBasicMaterial({ color: 0xe9fbff, transparent: true, opacity: 0.4, depthWrite: false });
const RIPPLE = new THREE.RingGeometry(0.16, 0.2, 28).rotateX(-Math.PI / 2);
function ripple(group) { const r = new THREE.Mesh(RIPPLE, rippleMat.clone()); r.visible = false; r.renderOrder = 2; group.add(r); return { r, t: 9 }; }
function puff(rp, x, z, size = 1) { rp.r.position.set(x, POND.y + 0.006, z); rp.t = 0; rp.size = size; rp.r.visible = true; }

const inPond = (x, z, k = 1) => ((x - POND.x) / (SWIM.rx * k)) ** 2 + ((z - POND.z) / (SWIM.rz * k)) ** 2 < 1;
function wanderTo(d) {
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
    const x = POND.x + Math.cos(a) * SWIM.rx * r, z = POND.z + Math.sin(a) * SWIM.rz * r;
    if (Math.hypot(x - d.x, z - d.z) > 0.8) { d.tx = x; d.tz = z; return; }
  }
}

export const ducks = { list: [], seeds: [], group: null, fedToday: -1 };
const SEED_GEO = new THREE.SphereGeometry(0.038, 6, 4);
const seedMat = new THREE.MeshStandardMaterial({ color: 0xd9b26a, roughness: 0.8 });

export function initDucks(scene = G.scene) {
  const group = new THREE.Group(); ducks.group = group; scene.add(group);
  const kinds = ["drake", "hen", "drake", "hen", "chick", "chick", "chick", "chick"];
  kinds.forEach((kind, i) => {
    const d = makeDuck(kind);
    const a = i * 0.8;
    Object.assign(d, { x: POND.x + Math.cos(a) * 2.2, z: POND.z + Math.sin(a) * 1.5, yaw: a + Math.PI / 2, speed: 0, ph: Math.random() * 9, dab: 0, peck: 0, wait: Math.random() * 3, look: 0, rp: ripple(group), rpT: Math.random() });
    wanderTo(d);
    group.add(d.root); ducks.list.push(d);
  });
  for (let k = 0; k < 4; k++) ducks.list[4 + k].mum = ducks.list[k < 2 ? 1 : 3], ducks.list[4 + k].slot = k % 2 + 1;
}

// Can the kid feed them from here? (on the bank, near enough to throw)
export function nearPond(x, z) { const d = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz); return d < 1.55 && d > 0.85; }

// Toss a handful of seed from the bank toward the water in front of you. Returns how many landed.
export function feedDucks(x, z) {
  const dx = POND.x - x, dz = POND.z - z, l = Math.hypot(dx, dz) || 1;
  let n = 0;
  for (let k = 0; k < 7; k++) {
    // a fan of seed 1-2.4 m out from the bank, onto the water
    const reach = 1.2 + Math.random() * 1.3, side = (Math.random() - 0.5) * 2.2;
    let sx = x + dx / l * (reach + 1.4) - dz / l * side, sz = z + dz / l * (reach + 1.4) + dx / l * side;
    // keep it on the water (pull toward the middle until it's inside)
    for (let i = 0; i < 8 && !inPond(sx, sz, 1.05); i++) { sx += (POND.x - sx) * 0.25; sz += (POND.z - sz) * 0.25; }
    const m = new THREE.Mesh(SEED_GEO, seedMat);
    const fly = { m, x0: x, z0: z, x: sx, z: sz, t: -k * 0.04, dur: 0.55 + reach * 0.12, on: false, life: 14 };
    m.position.set(x, 1, z); ducks.group.add(m); ducks.seeds.push(fly); n++;
  }
  ducks.thrown = (ducks.thrown || 0) + n;
  return n;
}

const tmp = { best: null };
function nearestSeed(d) {
  let best = null, bd = 99;
  for (const s of ducks.seeds) if (s.on && !s.gone) { const q = Math.hypot(s.x - d.x, s.z - d.z); if (q < bd) { bd = q; best = s; } }
  tmp.best = best; return bd;
}

export function updateDucks(dt, cam) {
  if (!ducks.group) return;
  // far from the park (or looking elsewhere at night): don't bother animating
  if (cam && (cam.position.x - POND.x) ** 2 + (cam.position.z - POND.z) ** 2 > 70 * 70) { ducks.group.visible = false; return; }
  ducks.group.visible = true;
  const t = (ducks.t = (ducks.t || 0) + dt);
  // seed in flight, then floating (it sinks after a while)
  for (let i = ducks.seeds.length - 1; i >= 0; i--) {
    const s = ducks.seeds[i];
    s.t += dt;
    if (!s.on) {
      const u = Math.max(0, Math.min(1, s.t / s.dur));
      s.m.position.set(s.x0 + (s.x - s.x0) * u, 0.95 + (POND.y - 0.95) * u + Math.sin(u * Math.PI) * 0.9, s.z0 + (s.z - s.z0) * u);
      if (u >= 1) { s.on = true; const d = ducks.list[i % ducks.list.length]; puff(d.rp, s.x, s.z, 0.6); }
    } else {
      s.life -= dt;
      s.m.position.set(s.x + Math.sin(t * 0.7 + i) * 0.02, POND.y + 0.01 - (s.life < 2 ? (2 - s.life) * 0.03 : 0), s.z);
      if (s.gone || s.life <= 0) { ducks.group.remove(s.m); ducks.seeds.splice(i, 1); }
    }
  }
  for (const d of ducks.list) {
    d.ph += dt;
    // where to: food first (the nearest few hurry), else follow mum (ducklings), else wander with pauses
    const sd = nearestSeed(d), seed = sd < 4.5 ? tmp.best : null;
    let tx = d.tx, tz = d.tz, want = 0.22 * (d.kind === "chick" ? 1.2 : 1);
    if (seed) { tx = seed.x; tz = seed.z; want = 0.7; d.wait = 0; }
    else if (d.mum) {
      const m = d.mum, back = 0.34 * d.slot + 0.18;
      tx = m.x - Math.sin(m.yaw) * back + Math.cos(m.yaw) * (d.slot === 1 ? 0.08 : -0.08); tz = m.z - Math.cos(m.yaw) * back;
      want = Math.min(0.6, Math.hypot(tx - d.x, tz - d.z) * 1.3);
    } else if (d.wait > 0) { d.wait -= dt; want = 0; if (d.dab <= 0 && Math.random() < dt * 0.25) d.dab = 2.2; }
    const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
    if (!seed && !d.mum && dist < 0.25 && d.wait <= 0) { d.wait = 1 + Math.random() * 4; wanderTo(d); }
    // eat it
    if (seed && dist < 0.12 * d.s + 0.08) { seed.gone = true; d.peck = 0.5; puff(d.rp, seed.x, seed.z, 0.5); }
    // turn toward the target, paddle along (ease in / out), stay on the water
    if (dist > 0.05 && want > 0) {
      let dy = Math.atan2(dx, dz) - d.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      d.yaw += Math.max(-dt * 2.6, Math.min(dt * 2.6, dy));
      want *= Math.max(0.2, 1 - Math.abs(dy) / 2.2);
    } else want = 0;
    d.speed += (want - d.speed) * Math.min(1, dt * 2.5);
    const nx = d.x + Math.sin(d.yaw) * d.speed * dt, nz = d.z + Math.cos(d.yaw) * d.speed * dt;
    if (inPond(nx, nz, d.mum ? 1.08 : 1)) { d.x = nx; d.z = nz; } else { d.speed *= 0.5; if (!seed && !d.mum) wanderTo(d); }
    // keep a little apart from each other
    for (const o of ducks.list) if (o !== d) { const ox = d.x - o.x, oz = d.z - o.z, q = Math.hypot(ox, oz), min = 0.17 * (d.s + o.s); if (q < min && q > 1e-4) { d.x += ox / q * (min - q) * 0.5; d.z += oz / q * (min - q) * 0.5; } }
    // pose: bob on the water, a slight roll as it paddles, the tail-up dabble, the peck, a look around when still
    const bob = Math.sin(d.ph * 2.1) * 0.006 + Math.sin(d.ph * 3.7) * 0.003;
    d.root.position.set(d.x, POND.y - 0.03 * d.s + bob, d.z);
    d.root.rotation.y = d.yaw;
    let pitch = 0, neck = 0;
    if (d.dab > 0) {   // dabbling: tip forward, head under, tail up, then back
      d.dab -= dt; const u = Math.sin(Math.min(1, (2.2 - d.dab) / 2.2) * Math.PI);
      pitch = u * 1.15; neck = u * 0.6;
    }
    if (d.peck > 0) { d.peck -= dt; neck = Math.max(neck, Math.sin((0.5 - d.peck) / 0.5 * Math.PI) * 0.9); }
    if (d.speed < 0.05 && d.dab <= 0) d.look += dt; else d.look = 0;
    d.tilt.rotation.x = pitch;
    d.tilt.rotation.z = Math.sin(d.ph * 4.2) * 0.04 * Math.min(1, d.speed * 4);
    d.pivot.rotation.x = neck + (d.speed > 0.1 ? Math.sin(d.ph * 6) * 0.05 : 0);   // head bobs as it paddles
    d.pivot.rotation.y = d.look > 0 ? Math.sin(d.look * 0.9) * 0.6 : 0;
    // a ripple off the chest while it swims
    d.rpT -= dt;
    if (d.rpT <= 0 && d.speed > 0.08) { d.rpT = 0.9 + Math.random() * 0.4; puff(d.rp, d.x, d.z, d.s); }
    const R = d.rp;
    if (R.r.visible) { R.t += dt; const u = R.t / 1.6; R.r.scale.setScalar((0.8 + u * 3.2) * (R.size || 1)); R.r.material.opacity = 0.42 * (1 - u); if (u >= 1) R.r.visible = false; }
  }
}
