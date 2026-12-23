// 2026-12-22 (user): "the swings at the park need to be playable, my kid is very detailed." The whole playground works:
//  - Two swings on real chain links. Pump in time (the button lights up when it's the moment, or just hold up), go higher
//    and higher, hands on the chains, legs kicking out and tucking under, then jump off and see how far you fly.
//  - The slide (and the giant slide the garden gift buys): climb the steps, sit, whoosh, hands up.
//  - The seesaw: push off when your end is down. Your cousin takes the other end.
//  - The merry-go-round: push it faster; too fast makes you dizzy.
//  - Look through your own eyes on any of them (V, the 👀 button, or click the right stick).
// Your cousin joins in: the computer-played one walks over and takes the free seat; a real one (coop.js) sends their
// seat + angle (rideNet) and is drawn exactly there (remoteRide), and the seesaw and merry-go-round are shared.
//
// G.ride = what you're riding (main.js hands it the kid every frame): { step(dt, mx, my), pose(player), after(player),
// action(), off(), net() }. The dreams (bigdreams.js) use the same contract.
import * as THREE from "three";
import { G } from "./ctx.js";
import { S, save, sticker } from "./state.js";
import { Batch, GEO, SURF, vcMat } from "./batch.js";
import { Input } from "./input.js";
import { h, toast, pop, confetti } from "./ui.js";
import { sfx } from "./audio.js";
import { clamp, lerp } from "./util.js";
import { reach, shin, grip } from "./limbs.js";

const PI = Math.PI;
// ---------------------------------------------------------------- where everything stands (the sand is x 2.4..13.4, z -52.2..-42.6)
export const SW = { x: [4.5, 6.5], z: -50, top: 3.2, L: 2.5, half: 0.3 };          // swings: seats at y 0.7, you face +z (into the park)
export const SS = { x: 5.4, z: -43.9, y: 0.78, len: 1.95, max: 0.34 };               // seesaw along x
export const MG = { x: 12, z: -44.7, r: 1.3, y: 0.34 };                             // merry-go-round
export const SLIDES = {
  slide: { foot: [9.6, -52.0], top: [9.6, 2.3, -50.4], end: [9.6, 0.34, -46.7], out: [9.6, -45.9], dir: [0, 1], n: "the slide" },
  bigslide: { foot: [7.3, -35], top: [9.7, 3.75, -35], end: [14.5, 0.32, -35], out: [15.0, -35], dir: [1, 0], n: "the GIANT slide", gift: true }
};
export const SAND = { x0: 2.4, x1: 13.4, z0: -52.2, z1: -42.6 };
const RED = 0xe63946, BLUE = 0x2f6fe4, YEL = 0xffbe0b, GRN = 0x43aa57, PUR = 0x8338ec, STEEL = 0xaab4be;

// ---------------------------------------------------------------- building it
const T = { seats: [], see: null, merry: null };
const link = new THREE.TorusGeometry(0.03, 0.009, 5, 10);
const cylZ = new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(PI / 2), cylX = new THREE.CylinderGeometry(1, 1, 1, 12).rotateZ(PI / 2);
const ring = new THREE.TorusGeometry(1, 0.045, 8, 36);
// a round bar between two points
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
function bar(B, x0, y0, z0, x1, y1, z1, r, col) {
  _a.set(x0, y0, z0); _b.set(x1, y1, z1); _d.copy(_b).sub(_a);
  const len = _d.length(), yaw = Math.atan2(_d.x, _d.z), tilt = Math.acos(clamp(_d.y / len, -1, 1));
  B.add(GEO.cyl8, x0, y0, z0, r, len, r, col, yaw, tilt);
}
export function buildPlayground(scene, colliders) {
  const B = new Batch(), post = (x, z, r = 0.16) => colliders.push({ c: true, x, z, r });
  // ---- the sand pit's timber edge
  B.as(SURF.wood);
  const { x0, x1, z0, z1 } = SAND;
  B.box((x0 + x1) / 2, 0, z0, x1 - x0 + 0.24, 0.13, 0.22, 0x9c6b3d); B.box((x0 + x1) / 2, 0, z1, x1 - x0 + 0.24, 0.13, 0.22, 0x9c6b3d);
  B.box(x0, 0, (z0 + z1) / 2, 0.22, 0.13, z1 - z0, 0x8f6033); B.box(x1, 0, (z0 + z1) / 2, 0.22, 0.13, z1 - z0, 0x8f6033);
  // ---- swings: two A-frames, the beam, brackets
  B.as(SURF.metal);
  const xl = SW.x[0] - 1.05, xr = SW.x[1] + 1.05;
  for (const x of [xl, xr]) {
    for (const s of [-1, 1]) { bar(B, x, 0, SW.z + s * 1.25, x, SW.top + 0.06, SW.z, 0.065, RED); post(x, SW.z + s * 1.2); B.add(GEO.cyl8, x, 0, SW.z + s * 1.25, 0.13, 0.05, 0.13, 0x5c677d); }
    bar(B, x, 1.15, SW.z - 0.8, x, 1.15, SW.z + 0.8, 0.04, RED);
    B.add(GEO.ball, x, SW.top + 0.06, SW.z, 0.12, 0.12, 0.12, YEL);
  }
  B.add(cylX, (xl + xr) / 2, SW.top + 0.06, SW.z, xr - xl, 0.07, 0.07, BLUE);
  for (const x of SW.x) for (const s of [-1, 1]) { B.box(x + s * SW.half, SW.top - 0.04, SW.z, 0.06, 0.1, 0.1, STEEL); B.add(GEO.ball, x + s * SW.half, SW.top - 0.04, SW.z, 0.035, 0.035, 0.035, 0x495057); }
  // worn hollows in the sand under the seats
  B.as(SURF.sand); for (const x of SW.x) B.add(GEO.cyl, x, 0.036, SW.z, 0.62, 0.006, 0.85, 0xd9b76f);
  // ---- the slide tower: posts, a deck, a peaked roof, ladder steps with rails, a smooth curved chute
  {
    const S0 = SLIDES.slide, x = S0.top[0], zt = S0.top[2], y = S0.top[1];
    B.as(SURF.paint);
    for (const sx of [-1, 1]) for (const z of [zt - 0.75, zt + 0.35]) { B.add(GEO.cyl8, x + sx * 0.55, 0, z, 0.06, y + 1.75, 0.06, GRN); post(x + sx * 0.55, z, 0.12); }
    B.as(SURF.wood); for (let k = 0; k < 5; k++) B.box(x, y - 0.1, zt - 0.68 + k * 0.24, 1.14, 0.07, 0.22, k % 2 ? 0xc49a6c : 0xb98d5c);
    B.as(SURF.paint);
    B.add(GEO.pyr, x, y + 1.72, zt - 0.2, 1.12, 0.7, 1.12, PUR); B.add(GEO.ball, x, y + 2.45, zt - 0.2, 0.09, 0.09, 0.09, YEL);
    for (const sx of [-1, 1]) { B.box(x + sx * 0.55, y + 0.42, zt - 0.2, 0.05, 0.05, 1.1, YEL); B.box(x + sx * 0.55, y + 0.02, zt - 0.2, 0.03, 0.4, 1.02, 0x5fa8ff); }
    for (let k = 0; k < 8; k++) { const f = (k + 0.7) / 8; B.box(x, y * f - 0.05, lerp(S0.foot[1] + 0.3, zt - 0.78, f), 0.72, 0.06, 0.2, k % 2 ? YEL : RED); }
    for (const sx of [-1, 1]) { bar(B, x + sx * 0.4, 0, S0.foot[1] + 0.2, x + sx * 0.4, y, zt - 0.8, 0.04, STEEL); bar(B, x + sx * 0.44, 0.7, S0.foot[1] + 0.15, x + sx * 0.44, y + 0.75, zt - 0.8, 0.03, STEEL); bar(B, x + sx * 0.44, 0, S0.foot[1] + 0.15, x + sx * 0.44, 0.7, S0.foot[1] + 0.15, 0.03, STEEL); }
    chute(B, S0, 0.36, 0x3a86ff, 0x1f64d6);
    colliders.push({ x0: x - 0.4, x1: x + 0.4, z0: zt - 0.8, z1: S0.end[2] - 0.2 });
  }
  scene.add(B.build(vcMat()));
  // ---- the swings' moving parts: links, seat, a rubber edge
  for (const x of SW.x) {
    const M = new Batch(); M.as(SURF.metal);
    const n = 40, pitch = (SW.L - 0.02) / n;
    for (const s of [-1, 1]) {
      for (let k = 0; k < n; k++) M.add(link, s * SW.half, -0.03 - k * pitch, 0, 1, 1.28, 1, k % 2 ? 0xc3ccd4 : 0x9aa5b0, k % 2 ? PI / 2 : 0);
      M.add(GEO.cyl8, s * SW.half, -SW.L, 0, 0.03, 0.09, 0.03, 0x495057);
    }
    M.as(SURF.paint);
    for (let k = -3; k <= 3; k++) M.add(GEO.box, k * 0.082, -SW.L - 0.055 - (1 - Math.abs(k) / 3.4) * 0.05, 0, 0.09, 0.05, 0.3, 0x24324a, 0, 0, -k * 0.07);   // a belt seat that sags in the middle
    for (const s of [-1, 1]) M.add(GEO.box, s * 0.3, -SW.L - 0.05, 0, 0.05, 0.07, 0.31, YEL);
    const g = new THREE.Group(); g.position.set(x, SW.top, SW.z); g.add(M.build(vcMat())); scene.add(g);
    T.seats.push({ g, a: 0, v: 0, by: null });
  }
  // ---- the seesaw
  {
    const P = new Batch(); P.as(SURF.metal);
    for (const s of [-1, 1]) bar(P, SS.x, 0, SS.z + s * 0.34, SS.x, SS.y - 0.04, SS.z + s * 0.1, 0.07, YEL);
    P.add(cylZ, SS.x, SS.y - 0.04, SS.z, 0.08, 0.08, 0.5, STEEL);
    P.as(SURF.paint); for (const s of [-1, 1]) { P.add(GEO.cyl, SS.x + s * (SS.len - 0.1), 0.03, SS.z, 0.24, 0.1, 0.24, 0x24262b); }   // tyres sunk in the sand for a soft landing
    scene.add(P.build(vcMat())); post(SS.x, SS.z, 0.35);
    const M = new Batch(); M.as(SURF.wood); M.box(0, 0, 0, SS.len * 2 + 0.3, 0.09, 0.3, RED); M.as(SURF.paint); M.box(0, 0.09, 0, SS.len * 2 - 0.5, 0.012, 0.16, 0xffffff);
    for (const s of [-1, 1]) {
      M.box(s * SS.len, 0.09, 0, 0.42, 0.05, 0.36, BLUE);
      M.as(SURF.metal); const hx = s * (SS.len - 0.42); bar(M, hx, 0.08, 0, hx, 0.44, 0, 0.022, STEEL); M.add(cylZ, hx, 0.45, 0, 0.022, 0.022, 0.42, STEEL); M.as(SURF.paint); for (const z of [-0.17, 0.17]) M.add(cylZ, hx, 0.45, z, 0.034, 0.034, 0.12, 0x24262b);
    }
    const g = new THREE.Group(); g.position.set(SS.x, SS.y, SS.z); g.add(M.build(vcMat())); scene.add(g);
    T.see = { g, a: 0.3, v: 0, by: {} }; g.rotation.z = 0.3;
  }
  // ---- the merry-go-round
  {
    const M = new Batch(); M.as(SURF.metal);
    M.add(GEO.cyl, 0, -0.1, 0, MG.r, 0.1, MG.r, BLUE); M.add(GEO.cyl, 0, 0, 0, MG.r - 0.04, 0.012, MG.r - 0.04, 0xf1c453);
    M.as(SURF.paint);
    for (let k = 0; k < 8; k++) { const t = k * PI / 4; M.add(GEO.box, Math.sin(t) * 0.7, 0.012, Math.cos(t) * 0.7, 0.36, 0.006, 0.9, [RED, YEL, GRN, PUR][k % 4], t); }
    M.as(SURF.metal); M.add(GEO.cyl, 0, 0, 0, 0.1, 0.95, 0.1, RED); M.add(GEO.ball, 0, 0.98, 0, 0.14, 0.14, 0.14, YEL);
    for (let k = 0; k < 4; k++) {
      const t = k * PI / 2 + PI / 4, s = Math.sin(t), c = Math.cos(t);
      bar(M, s * 0.1, 0.82, c * 0.1, s * 1.1, 0.82, c * 1.1, 0.03, STEEL); bar(M, s * 1.1, 0, c * 1.1, s * 1.1, 0.84, c * 1.1, 0.03, STEEL); M.add(GEO.ball, s * 1.1, 0.83, c * 1.1, 0.045, 0.045, 0.045, STEEL);
    }
    M.as(SURF.wood); for (let k = 0; k < 4; k++) { const t = k * PI / 2; M.add(GEO.box, Math.sin(t) * 0.86, 0.01, Math.cos(t) * 0.86, 0.62, 0.24, 0.3, 0xc49a6c, t); }
    const g = new THREE.Group(); g.position.set(MG.x, MG.y, MG.z); g.add(M.build(vcMat())); scene.add(g);
    const P = new Batch(); P.as(SURF.metal); P.add(GEO.cyl, MG.x, 0, MG.z, 0.35, MG.y - 0.1, 0.35, 0x5c677d); scene.add(P.build(vcMat()));
    T.merry = { g, a: 0, v: 0, by: {} };
    colliders.push({ c: true, x: MG.x, z: MG.z, r: MG.r - 0.1 });
  }
}
// the giant slide (the garden gift "slide", world.js dyn.slide): a tall tower, steps with rails, a long steep chute
export function buildBigSlide(group) {
  const B = new Batch(), L = SLIDES.bigslide, y = L.top[1], xt = L.top[0], z = L.top[2];
  B.as(SURF.paint);
  for (const sz of [-1, 1]) for (const x of [xt - 1.05, xt + 0.15]) { B.add(GEO.cyl8, x, 0, z + sz * 0.62, 0.075, y + 1.9, 0.075, PUR); bar(B, xt - 1.05, 0.5, z + sz * 0.62, xt + 0.15, 2.6, z + sz * 0.62, 0.03, YEL); }
  B.as(SURF.wood); for (let k = 0; k < 5; k++) B.box(xt - 0.95 + k * 0.25, y - 0.1, z, 0.23, 0.07, 1.26, k % 2 ? 0xc49a6c : 0xb98d5c);
  B.as(SURF.paint); B.add(GEO.pyr, xt - 0.45, y + 1.85, z, 1.3, 0.95, 1.3, 0xff006e); B.add(GEO.ball, xt - 0.45, y + 2.85, z, 0.11, 0.11, 0.11, YEL);
  for (const sz of [-1, 1]) B.box(xt - 0.45, y, z + sz * 0.62, 1.2, 0.5, 0.05, 0xffbe0b);
  for (let k = 0; k < 13; k++) { const f = (k + 0.7) / 13; B.box(lerp(L.foot[0] + 0.3, xt - 1.0, f), y * f - 0.05, z, 0.24, 0.06, 0.8, k % 2 ? YEL : RED); }
  for (const s of [-1, 1]) { bar(B, L.foot[0] + 0.2, 0, z + s * 0.45, xt - 1.0, y, z + s * 0.45, 0.045, STEEL); bar(B, L.foot[0] + 0.15, 0.75, z + s * 0.48, xt - 1.0, y + 0.75, z + s * 0.48, 0.032, STEEL); bar(B, L.foot[0] + 0.15, 0, z + s * 0.48, L.foot[0] + 0.15, 0.75, z + s * 0.48, 0.032, STEEL); }
  for (const k of [0.33, 0.66]) { const p = slideAt(L, k, {}); for (const s of [-1, 1]) B.add(GEO.cyl8, p.x, 0, p.z + s * 0.38, 0.055, p.y - 0.05, 0.055, PUR); }
  chute(B, L, 0.46, 0xffbe0b, 0xfb8500);
  group.add(B.build(vcMat()));
}
// a half-pipe chute that follows slideAt()
function chute(B, L, half, col, rim) {
  B.as(SURF.metal);
  const n = 16, p = {}, q = {}, yaw = Math.atan2(L.dir[0], L.dir[1]), cx = L.dir[1], cz = -L.dir[0];
  for (let i = 0; i < n; i++) {
    slideAt(L, i / n, p); slideAt(L, (i + 1) / n, q);
    const len = Math.hypot(q.x - p.x, q.z - p.z, q.y - p.y) + 0.03, tilt = Math.atan2(p.y - q.y, Math.hypot(q.x - p.x, q.z - p.z)), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, mz = (p.z + q.z) / 2;
    B.add(GEO.box, mx, my - 0.05, mz, half * 2, 0.045, len, col, yaw, tilt);
    for (const s of [-1, 1]) { B.add(GEO.box, mx + cx * s * half, my - 0.05, mz + cz * s * half, 0.05, 0.24, len, rim, yaw, tilt); }
  }
  slideAt(L, 1, p); for (const s of [-1, 1]) B.add(GEO.cyl8, p.x + cx * s * half * 0.8, 0, p.z + cz * s * half * 0.8, 0.04, p.y, 0.04, STEEL);
}
// the way down: k 0 (top) .. 1 (the lip at the bottom); it flattens out at the end
export function slideAt(L, k, o) {
  const [tx, ty, tz] = L.top, [ex, ey, ez] = L.end;
  o.x = lerp(tx, ex, k); o.z = lerp(tz, ez, k);
  { const m = 1 - k; o.y = ey + (ty - ey) * (m * m * (3 - 2 * m)) * 0.72 + (ty - ey) * 0.28 * m * m; }
  return o;
}

// ---------------------------------------------------------------- putting somebody on a ride (you, the AI cousin, a real cousin)
const HIP = 0.3;            // the seated clip's hips are this share of the height above the root
const SITY = 0.045;         // and a little cloth between you and the seat
const up = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), pole = new THREE.Vector3();
function setRoot(a, x, y, z, yaw, tilt = 0, roll = 0) { const r = a.root; r.rotation.order = "YXZ"; r.position.set(x, y, z); r.rotation.set(tilt, yaw, roll); }
export function straighten(a) { if (a && a.root) { a.root.rotation.x = 0; a.root.rotation.z = 0; } }
// where the hips are -> root position
function seatAt(a, x, y, z, yaw, tilt) {
  const hp = HIP * (a.height || 1.8) - SITY;
  up.set(Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt));
  setRoot(a, x - up.x * hp, y - up.y * hp, z - up.z * hp, yaw, tilt);
}
// before the actor's update(): position. after(): hands + legs.
export function placeRider(a, kind, seat, ang) {
  if (kind === "swing") { const L = SW.L + 0.02; seatAt(a, SW.x[seat], SW.top - Math.cos(ang) * L, SW.z + Math.sin(ang) * L, 0, -ang * 0.96); }
  else if (kind === "seesaw") {
    const s = seat ? 1 : -1, c = Math.cos(ang), sn = Math.sin(ang), lx = s * SS.len, ly = 0.15;
    seatAt(a, SS.x + lx * c - ly * sn, SS.y + lx * sn + ly * c, SS.z, s > 0 ? -PI / 2 : PI / 2, -s * ang * 0.8);
  } else if (kind === "merry") {
    const t = ang + seat * PI / 2; seatAt(a, MG.x + Math.sin(t) * 0.92, MG.y + 0.26, MG.z + Math.cos(t) * 0.92, t, 0);
  }
}
export function riderLimbs(a, kind, seat, ang, vel, hands) {
  if (!a.bone) return;
  if (kind === "swing") {
    // hands round the chains at chest height, elbows out and down; legs out going forward, tucked under going back
    const hh = HIP * (a.height || 1.8) + 0.3 * (a.height || 1.8);
    for (const s of [-1, 1]) {
      const d = SW.L - hh + 0.12;   // down the chain from the beam
      tmp.set(SW.x[seat] + s * SW.half * 0.98, SW.top - Math.cos(ang) * d, SW.z + Math.sin(ang) * d);
      pole.set(s * 0.9, -0.8, -0.5);
      const side = s > 0 ? "Left" : "Right";
      reach(a, side, tmp, pole); grip(a, side);
    }
    const k = clamp(vel * 0.55, -1, 1), e = -ang;   // the kick: 1 = straight out in front, -1 = folded back under the seat
    const t = lerp(0.1, 1.35, (k + 1) / 2) + (k < 0 ? k * 0.7 : 0);
    fwd.set(0, -Math.cos(t + 0) * Math.cos(e) + Math.sin(t) * Math.sin(-e), Math.sin(t) * Math.cos(e) + Math.cos(t) * Math.sin(-e));
    shin(a, "Left", tmp.copy(fwd)); fwd.x += 0.03; shin(a, "Right", tmp.copy(fwd));
  } else if (kind === "seesaw") {
    const s = seat ? 1 : -1, c = Math.cos(ang), sn = Math.sin(ang), lx = s * (SS.len - 0.42), ly = 0.47;
    for (const z of [-0.16, 0.16]) {
      tmp.set(SS.x + lx * c - ly * sn, SS.y + lx * sn + ly * c, SS.z + z);
      pole.set(s * 0.4, -1, Math.sign(z) * 0.5);
      const side = (s > 0) === (z > 0) ? "Right" : "Left";   // (facing the middle)
      reach(a, side, tmp, pole); grip(a, side);
    }
  } else if (kind === "slide" && hands) {
    a.root.updateWorldMatrix(true, true);
    for (const s of [-1, 1]) {
      const y = a.root.rotation.y, H = (a.height || 1.8);
      tmp.set(a.root.position.x + Math.cos(y) * s * 0.28, a.root.position.y + H * 1.02, a.root.position.z - Math.sin(y) * s * 0.28);
      pole.set(Math.cos(y) * s, 0.2, -Math.sin(y) * s);
      reach(a, s > 0 ? "Left" : "Right", tmp, pole);
    }
  }
}

// ---------------------------------------------------------------- how the rides move
const WW = 9.8 / SW.L, TOPA = 1.28;   // the highest a swing goes (73 degrees)
const energy = (s) => 0.5 * s.v * s.v + WW * (1 - Math.cos(s.a));
export const swingAmp = (s) => Math.acos(clamp(1 - energy(s) / WW, -1, 1));
function swingStep(s, dt, drag = 0.045) {
  const n = 2, d = dt / n;
  for (let i = 0; i < n; i++) { s.v += (-WW * Math.sin(s.a) - drag * s.v) * d; s.a += s.v * d; }
  const E = energy(s), M = WW * (1 - Math.cos(TOPA));
  if (E > M) s.v *= Math.sqrt(Math.max(0, (M - WW * (1 - Math.cos(s.a))) / Math.max(1e-6, 0.5 * s.v * s.v)));
}
// the moment to pump: from the top of the back swing until you come through the bottom
export const pumpNow = (s) => s.a < -0.04 && s.v > -0.25;
export function pump(s, k = 1) {
  if (swingAmp(s) < 0.1) { s.v += 0.75 * k; return true; }              // push off with your feet
  if (pumpNow(s)) { if (s.pumped) return false; s.pumped = true; s.v = Math.sqrt(2 * Math.max(0, energy(s) + 0.42 * k - WW * (1 - Math.cos(s.a)))); return true; }   // (adds energy: right on the turn it still counts in full)
  s.v *= 1 - 0.05 * k; return false;                                    // out of time: it takes a bit off
}
function seeStep(dt) {
  const s = T.see, n = Object.keys(s.by).length;
  // both ends taken: it carries on over by itself, slowing; one end: it sinks to that side; empty: it stays put
  if (n === 1) s.v += (s.by[1] ? -1 : 1) * 2.2 * dt; else if (n === 0) s.v *= 1 - Math.min(1, 3 * dt);
  else s.v *= 1 - 0.12 * dt;
  s.a += s.v * dt;
  if (s.a > SS.max) { s.a = SS.max; s.hit = "0"; s.v = s.v > 0.35 ? -s.v * 0.2 : 0; }     // the left end (seat 0) is down
  else if (s.a < -SS.max) { s.a = -SS.max; s.hit = "1"; s.v = s.v < -0.35 ? -s.v * 0.2 : 0; }
}
// push off from the ground with your legs (seat 0 pushes it down on the right: a goes negative)
export function seePush(seat, k = 1) { const s = T.see, down = seat ? s.a < -SS.max * 0.72 : s.a > SS.max * 0.72; if (!down) return false; s.v = (seat ? 1 : -1) * 1.15 * k; return true; }
function merryStep(dt) { const m = T.merry; m.v *= 1 - 0.16 * dt; if (Math.abs(m.v) < 0.02) m.v = 0; m.a = (m.a + m.v * dt) % (PI * 2); }
export function merryPush(k = 1) { const m = T.merry; m.v = Math.min(5.2, m.v + 0.62 * k); }

// ---------------------------------------------------------------- the bar at the bottom while you ride
let barEl = null;
export function rideBar(line, btns) {   // btns: [[icon, label, key hint, fn, hot]]
  if (!barEl) { barEl = { el: h("div", { class: "ridebar" }), line: h("div", { class: "rideline" }), row: h("div", { class: "row wrap ridebtns" }), key: "" }; barEl.el.append(barEl.line, barEl.row); document.getElementById("overlays").append(barEl.el); }
  if (barEl.text !== line) { barEl.text = line; barEl.line.textContent = line; }
  const key = btns.map((b) => b[1] + (b[4] ? "!" : "")).join("|");
  if (key === barEl.key) return;
  barEl.key = key; barEl.row.innerHTML = "";
  for (const [ic, lb, k, fn, hot] of btns) barEl.row.append(h("button", { class: "ridebtn" + (hot ? " hot" : ""), onclick: (e) => { e.currentTarget.blur && e.currentTarget.blur(); sfx.tap(); fn(); } }, h("span", { class: "ri" }, ic), h("span", null, lb), k ? h("kbd", null, k) : null));
}
export function rideBarOff() { if (barEl) { barEl.el.remove(); barEl = null; } }

// ---------------------------------------------------------------- the camera on a ride
const VIEW = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, k: 9, eyes: false };
// round the ride at your own height (G.camYaw turns it), or through your eyes
export function rideView(a, cx, cy, cz, dist, fov = 60) {
  const pit = clamp(G.inPitch ?? 0.12, -0.35, 1.0);
  VIEW.eyes = !!G.eyes; VIEW.fov = G.eyes ? 74 : fov; VIEW.k = 9;
  if (G.eyes) {
    const y = a.root.rotation.y, t = a.root.rotation.x, H = (a.height || 1.8) * 0.72;
    up.set(Math.sin(y) * Math.sin(t), Math.cos(t), Math.cos(y) * Math.sin(t));
    VIEW.pos.copy(a.root.position).addScaledVector(up, H);
    VIEW.pos.x += Math.sin(y) * 0.12; VIEW.pos.z += Math.cos(y) * 0.12;
    const ly = G.camYaw + PI, lp = -t * 0.55 - (pit - 0.12);
    VIEW.look.set(VIEW.pos.x + Math.sin(ly) * Math.cos(lp) * 3, VIEW.pos.y + Math.sin(lp) * 3, VIEW.pos.z + Math.cos(ly) * Math.cos(lp) * 3);
  } else {
    const d = clamp(dist + (G.zoom || 0) * 0.5, 2.2, 12);
    VIEW.pos.set(cx + Math.sin(G.camYaw) * Math.cos(pit) * d, Math.max(0.5, cy + 0.35 + Math.sin(pit) * d), cz + Math.cos(G.camYaw) * Math.cos(pit) * d);
    VIEW.look.set(cx, cy, cz);
  }
  return VIEW;
}

// ---------------------------------------------------------------- getting on and off
export function startRide(R) {
  if (G.ride) endRide();
  if (G.biking && G.getOffBike) G.getOffBike();
  G.auto = null; G.guide = null; G.pose = null; G.poseKeep = false;
  G.ride = R; R.t = 0;
  G.inPitch = R.pitch ?? 0.14; if (R.camYaw !== undefined) G.camYaw = R.camYaw;
  Input.clear();
}
export function endRide(at) {
  const R = G.ride; if (!R) return;
  G.ride = null; G.view = null; rideBarOff(); document.body.classList.remove("hotact");
  if (R.gone) R.gone();
  const p = G.player;
  if (p) { straighten(p); if (p.body) p.body.rotation.set(0, 0, 0); if (p.hold) { p.holding = null; p.hold(null); } }
  const o = at || (R.out && R.out()); if (o) { G.pos.x = o.x; G.pos.z = o.z; if (o.yaw !== undefined) G.yaw = o.yaw; }
  G.camPitch = Math.max(0.35, Math.min(0.5, G.camPitch)); G.eyes = false;
}
G.endRide = endRide;
const fun = () => { S.fun = S.fun || { best: {}, art: [] }; S.fun.best = S.fun.best || {}; return S.fun; };
export function bestOf(id, v, low) { const f = fun(), o = f.best[id]; if (o === undefined || (low ? v < o : v > o)) { f.best[id] = +v.toFixed(2); save(); return true; } return false; }
const other = () => (G.rideOther ? G.rideOther() : null);        // coop.js: the real cousin's { kind, seat } right now
const taken = (kind, seat) => { const o = other(); return !!((o && o[0] === kind && o[1] === seat) || (AI.on && AI.kind === kind && AI.seat === seat)); };

// ---- the swing
function rideSwing(seat) {
  const s = T.seats[seat]; s.by = "me"; s.pumped = false;
  let ph = "swing", fly = null, tried = 0, high = false, wantJump = false, landT = 0;
  const jump = () => { if (ph !== "swing") return; if (swingAmp(s) < 0.3) { toast("Swing higher first, then jump!", { icon: "🦘" }); return; } wantJump = true; };
  startRide({
    kind: "swing", seat, camYaw: PI * 0.72, pitch: 0.12,
    step(dt, mx, my) {
      const R = this;
      if (ph === "swing") {
        swingStep(s, dt);
        if (s.v < -0.05 && s.a > -0.04) s.pumped = false;
        if (my > 0.4 && pumpNow(s) && !s.pumped) pump(s, 0.72);           // holding up pumps for you, a little softer
        if (my > 0.4 && swingAmp(s) < 0.08) pump(s, 0.8);
        if (my < -0.4) s.v *= 1 - 1.6 * dt;                                // drag your feet
        if (swingAmp(s) > 1.0 && !high) { high = true; sticker("swinghigh"); pop("Up to the leaves! 🌳", "gain"); sfx.yay(); }
        if (Input.take("alt")) jump();
        if (wantJump && s.a > 0.22 && s.v > 0.5) {
          ph = "fly"; const V = s.v * SW.L;
          fly = { x: SW.x[seat], y: SW.top - Math.cos(s.a) * SW.L - 0.5, z: SW.z + Math.sin(s.a) * SW.L, vz: Math.cos(s.a) * V * 1.08, vy: Math.sin(s.a) * V + 1.1, t: 0 };
          s.by = null; sfx.tap(); G.eyes = false;
        }
        const amp = swingAmp(s), ft = (SW.L * (1 - Math.cos(amp)) + 0.7) * 2.5;
        rideBar(amp < 0.1 ? "Tap Pump to push off!" : `${ft.toFixed(0)} feet high` + (fun().best.swingjump ? `   ·   best jump ${fun().best.swingjump.toFixed(1)} m` : ""),
          [["🦘", "Jump off", "X", jump, amp > 0.5], ["🚶", "Get off", "Esc", () => R.off()]]);
      } else if (ph === "fly") {
        fly.t += dt; fly.vy -= 9.8 * dt; fly.y += fly.vy * dt; fly.z += fly.vz * dt;
        if (fly.y <= 0.04 && fly.vy < 0) {
          fly.y = 0; ph = "land"; landT = 0;
          const d = Math.max(0, fly.z - SW.z - 0.2), best = bestOf("swingjump", d);
          pop(`${d.toFixed(1)} m!`, "gain"); sfx[best ? "yay" : "coin"]();
          toast(best ? `New best jump: ${d.toFixed(1)} metres! 🦘` : `You jumped ${d.toFixed(1)} metres. Your best is ${fun().best.swingjump.toFixed(1)}.`, { icon: "🏆" });
          sticker("swingjump"); if (best && d > 3.5) confetti(40);
          if (G.dust) G.dust(fly.x, fly.z);
        }
        rideBar("Wheeee!", []);
      } else { landT += dt; if (landT > 0.45) { endRide({ x: fly.x, z: fly.z, yaw: 0 }); } }
      tried += dt;
    },
    pose(a) {
      if (ph === "swing") { placeRider(a, "swing", seat, s.a); return "seated"; }
      const k = Math.min(1, landT / 0.45); setRoot(a, fly.x, fly.y - (ph === "land" ? Math.sin(k * PI) * 0.16 : 0), fly.z, 0, ph === "fly" ? clamp(-fly.vy * 0.04, -0.3, 0.3) : 0);
      return null;
    },
    after(a) {
      if (ph === "swing") riderLimbs(a, "swing", seat, s.a, s.v);
      else if (ph === "fly") for (const q of [-1, 1]) { tmp.set(fly.x + q * 0.62, fly.y + (a.height || 1.8) * 1.0, fly.z + 0.1); pole.set(q, 0, -0.3); reach(a, q > 0 ? "Left" : "Right", tmp, pole); }
    },
    view(a) { return ph === "swing" ? rideView(a, SW.x[seat], 1.45, SW.z + Math.sin(s.a) * 0.9, 4.9) : rideView(a, fly.x, fly.y + 1, fly.z, 5.2); },
    action() { if (ph !== "swing") return null; const hot = swingAmp(s) < 0.1 || (pumpNow(s) && !s.pumped); return { id: "pump", icon: "🦵", label: hot ? "Pump!" : "Wait...", hot, act: () => { if (pump(s)) { pop("💪", "gain"); sfx.tap(); } } }; },
    net: () => (ph === "swing" ? ["swing", seat, +s.a.toFixed(3), +s.v.toFixed(3)] : null),
    off() { if (swingAmp(s) > 0.35) { toast("Slow down first (hold down), or jump! 🦘", { icon: "🛑" }); return; } endRide(); },
    out: () => ({ x: SW.x[seat], z: SW.z + 0.7, yaw: 0 }), gone() { s.by = null; }
  });
  if (!fun().swung) { fun().swung = true; toast("Tap Pump each time you start to swing forward. Or just hold up!", { icon: "🦵", ms: 5000 }); }
}
// ---- slides
export function slider(id) {   // one trip down: shared by you and the AI cousin
  const L = SLIDES[id], o = { x: L.foot[0], y: 0, z: L.foot[1] }, st = { ph: "climb", t: 0, k: 0, v: 0.6, o, L, done: false, tilt: 0 };
  const yaw = Math.atan2(L.dir[0], L.dir[1]), tx = L.top[0] - L.dir[0] * 0.5, tz = L.top[2] - L.dir[1] * 0.5, climbT = L.top[1] / 1.25;
  st.yaw = yaw;
  st.step = (dt, wait) => {
    st.t += dt;
    if (st.ph === "climb") { const k = Math.min(1, st.t / climbT); o.x = lerp(L.foot[0], tx, k); o.z = lerp(L.foot[1], tz, k); o.y = L.top[1] * k; if (k >= 1) { st.ph = "sit"; st.t = 0; } }
    else if (st.ph === "sit") { const k = Math.min(1, st.t / 0.35); o.x = lerp(tx, L.top[0], k); o.z = lerp(tz, L.top[2], k); o.y = L.top[1]; if (!wait && st.t > 0.4) st.go(); }
    else if (st.ph === "down") {
      const p = slideAt(L, st.k, {}), q = slideAt(L, Math.min(1, st.k + 0.03), {}), run = Math.hypot(q.x - p.x, q.z - p.z) || 1e-3, slope = (p.y - q.y) / run;
      st.v = Math.max(0.9, st.v + (9.8 * slope / Math.hypot(1, slope) * 0.62 - 0.35 * st.v) * dt);
      st.k += st.v * dt / Math.hypot(L.end[0] - L.top[0], L.end[2] - L.top[2]) / Math.hypot(1, slope);
      slideAt(L, Math.min(1, st.k), o); st.tilt = Math.atan(slope) * 0.8;
      if (st.k >= 1) { st.ph = "off"; st.t = 0; }
    } else { const k = Math.min(1, st.t / 0.4); o.x = lerp(L.end[0], L.out[0], k); o.z = lerp(L.end[2], L.out[1], k); o.y = L.end[1] * (1 - k) + Math.sin(k * PI) * 0.12; st.tilt = 0; if (k >= 1) st.done = true; }
  };
  st.go = () => { if (st.ph === "sit") { st.ph = "down"; st.t = 0; st.k = 0; } };
  st.place = (a) => {
    if (a.body) a.body.rotation.y = st.ph === "climb" ? PI : 0;   // (the ladder clip faces the other way, like on the treehouse)
    if (st.ph === "climb") { setRoot(a, o.x, o.y, o.z, yaw); return "climb"; }
    if (st.ph === "sit" || st.ph === "down") { seatAt(a, o.x, o.y + 0.07, o.z, yaw, st.tilt - (st.ph === "down" ? 0.22 : 0)); return "seated"; }
    setRoot(a, o.x, o.y, o.z, yaw); return null;
  };
  return st;
}
function rideSlide(id) {
  const st = slider(id), L = st.L; let hands = false, t0 = 0;
  startRide({
    kind: "slide", seat: id, camYaw: st.yaw + PI * 0.8, pitch: 0.18,
    step(dt) {
      st.step(dt, true); if (st.ph === "down") t0 += dt;
      if (st.ph === "sit" && st.t > 6) st.go();
      if (st.done) {
        const f = fun(); f.slides = (f.slides || 0) + 1; sticker(L.gift ? "bigslide" : "slide"); sfx.yay(); pop(hands ? "Hands up! 🙌" : "Wheee!", "gain");
        if (bestOf("slide_" + id, t0, true) && f.slides > 1) toast(`Fastest slide yet: ${t0.toFixed(1)} s!`, { icon: "⚡" });
        endRide({ x: L.out[0], z: L.out[1], yaw: st.yaw }); return;
      }
      rideBar(st.ph === "climb" ? "Up the steps..." : st.ph === "sit" ? "Ready?" : "Wheeeeee!", st.ph === "down" ? [["🙌", "Hands up", "X", () => { hands = true; }, !hands]] : []);
      if (Input.take("alt")) hands = true;
    },
    pose(a) { const p = st.place(a); return p === "climb" ? { hold: "ladder_climb", rate: 1.3 } : p; },
    after(a) { if (hands && st.ph === "down") riderLimbs(a, "slide", 0, 0, 0, true); },
    view(a) { return rideView(a, st.o.x, st.o.y + 0.9, st.o.z, 4.6); },
    action() { return st.ph === "sit" ? { id: "slidego", icon: "🛝", label: "Slide!", hot: true, act: () => { st.go(); sfx.tap(); } } : st.ph === "down" ? { id: "hands", icon: "🙌", label: "Hands up!", act: () => { hands = true; } } : null; },
    net: () => null, off() {}, out: () => ({ x: L.foot[0], z: L.foot[1] })
  });
}
// ---- the seesaw
function rideSeesaw(seat) {
  const s = T.see; s.by[seat] = "me"; let n = 0, wasUp = false, lonely = 0;
  startRide({
    kind: "seesaw", seat, camYaw: 0, pitch: 0.1,
    step(dt) {
      const high = seat ? s.a > SS.max * 0.8 : s.a < -SS.max * 0.8;
      if (high && !wasUp) { wasUp = true; n++; if (n === 5) { sticker("seesaw"); toast("Best seesaw team ever! 🎉", { icon: "🤝" }); } } else if (!high && (seat ? s.a < 0 : s.a > 0)) wasUp = false;
      const two = Object.keys(s.by).length > 1; lonely = two ? 0 : lonely + dt;
      rideBar(two ? `Ups: ${n}` : lonely > 6 ? "A seesaw needs two! Bring your cousin close and they'll hop on." : "Waiting for someone on the other end...", [["🚶", "Get off", "Esc", () => this.off()]]);
    },
    pose(a) { placeRider(a, "seesaw", seat, s.a); return "seated"; },
    after(a) { riderLimbs(a, "seesaw", seat, s.a, s.v); },
    view(a) { return rideView(a, SS.x, 1.15, SS.z, 4.7); },
    action() { const down = seat ? s.a < -SS.max * 0.72 : s.a > SS.max * 0.72; return { id: "seepush", icon: "🦵", label: down ? "Push off!" : "Wait...", hot: down, act: () => { if (down) { sfx.tap(); if (followOther("seesaw")) G.rideSend && G.rideSend("seesaw", seat); else seePush(seat); } } }; },
    net: () => ["seesaw", seat, +s.a.toFixed(3), +s.v.toFixed(3)],
    off() { endRide(); }, out: () => ({ x: SS.x + (seat ? 1 : -1) * SS.len, z: SS.z - 0.8, yaw: PI }), gone() { delete s.by[seat]; }
  });
}
// ---- the merry-go-round
function rideMerry(seat) {
  const m = T.merry; m.by[seat] = "me"; let turns = 0, fast = 0;
  startRide({
    kind: "merry", seat, camYaw: 0.6, pitch: 0.35,
    step(dt, mx, my) {
      turns += Math.abs(m.v) * dt / (PI * 2); fast = m.v > 3.7 ? fast + dt : Math.max(0, fast - dt * 0.5);
      if (turns > 10) sticker("merry");
      if (my < -0.4) m.v *= 1 - 1.4 * dt;
      if (G.eyes) G.camYaw += m.v * dt;                 // the world goes round, not your neck
      rideBar(`${turns.toFixed(0)} times round` + (fast > 3 ? "   😵 Whoa..." : ""), [["🛑", "Slow down", "↓", () => { m.v *= 0.55; }], ["🚶", "Get off", "Esc", () => this.off()]]);
    },
    pose(a) { placeRider(a, "merry", seat, m.a); return "seated"; }, after() {},
    view(a) { return rideView(a, MG.x, 1.0, MG.z, 5.2); },
    action() { return { id: "merrypush", icon: "💨", label: "Faster!", hot: m.v < 1.5, act: () => { sfx.tap(); if (followOther("merry")) G.rideSend && G.rideSend("merry", seat); else merryPush(); } }; },
    net: () => ["merry", seat, +m.a.toFixed(3), +m.v.toFixed(3)],
    off() { if (m.v > 2.2) { toast("Too fast to hop off! Slow down first.", { icon: "🛑" }); return; } const d = fast > 2.5; endRide(); if (d) { G.dizzy = 3; G.player.emote && G.player.emote("😵", 2.4); } },
    out: () => { const t = m.a + seat * PI / 2; return { x: MG.x + Math.sin(t) * (MG.r + 0.6), z: MG.z + Math.cos(t) * (MG.r + 0.6), yaw: t }; }, gone() { delete m.by[seat]; }
  });
}
// two real kids on the seesaw or merry-go-round: the host's screen says how it moves; the guest's follows it
const followOther = (kind) => { const o = other(); return !!(o && o[0] === kind && G.visitInfo && G.visitInfo()); };
export function ridePushed(kind, seat) { if (kind === "seesaw") seePush(seat ? 1 : 0); else if (kind === "merry") merryPush(); }

// ---------------------------------------------------------------- the spots (main.js interactables)
export function playSpots() {
  const L = []; if (!S || G.ride || G.driving || G.home || G.tree || G.job || G.stand || G.fun || !T.see) return L;
  if (G.pos.x < 0 || G.pos.x > 17 || G.pos.z > -32 || G.pos.z < -55) return L;
  SW.x.forEach((x, i) => { if (!taken("swing", i)) L.push({ id: "swing" + i, x, z: SW.z + 0.55, icon: "🎠", label: "Swing!", act: () => rideSwing(i), r: 1.15 }); });
  L.push({ id: "slide", x: SLIDES.slide.foot[0], z: SLIDES.slide.foot[1], icon: "🛝", label: "Climb the slide", act: () => rideSlide("slide"), r: 1.15 });
  if (S.gives && S.gives.slide) L.push({ id: "bigslide", x: SLIDES.bigslide.foot[0], z: SLIDES.bigslide.foot[1], icon: "🎢", label: "GIANT slide", act: () => rideSlide("bigslide"), r: 1.4 });
  for (const i of [0, 1]) if (!taken("seesaw", i)) L.push({ id: "seesaw" + i, x: SS.x + (i ? 1 : -1) * SS.len, z: SS.z, icon: "⚖️", label: "Seesaw", act: () => rideSeesaw(i), r: 1.15 });
  { let seat = 0; while (seat < 3 && taken("merry", seat)) seat++; L.push({ id: "merry", x: MG.x, z: MG.z, icon: "🎡", label: "Merry-go-round", act: () => rideMerry(seat), r: MG.r + 0.95 }); }
  return L;
}

// ---------------------------------------------------------------- the AI cousin plays too
const AI = { on: false, kind: null, seat: 0, sl: null, t: 0 };
// where she should walk to join in (cousin.js cousinGoal); work() hops her on when she arrives
export function cousinRideGoal() {
  const R = G.ride; if (!R || AI.on) return null;
  if (AI.rest > 0) return null;
  let at = null, kind = R.kind, seat = 0;
  if (kind === "swing") { seat = 1 - R.seat; at = { x: SW.x[seat], z: SW.z + 0.75, face: { x: SW.x[seat], z: SW.z + 6 } }; }
  else if (kind === "seesaw") { seat = 1 - R.seat; at = { x: SS.x + (seat ? 1 : -1) * SS.len, z: SS.z - 0.62, face: { x: SS.x, z: SS.z } }; }
  else if (kind === "merry") { seat = (R.seat + 2) % 4; if (T.merry.v > 1.4) return null; const t = Math.atan2(G.pos.x - MG.x, G.pos.z - MG.z) + PI; at = { x: MG.x + Math.sin(t) * (MG.r + 0.5), z: MG.z + Math.cos(t) * (MG.r + 0.5), face: { x: MG.x, z: MG.z } }; }
  else if (kind === "slide") { const L = SLIDES[R.seat]; at = { x: L.foot[0], z: L.foot[1], face: { x: L.top[0], z: L.top[2] } }; }
  if (!at) return null;
  return { ...at, work: () => { if (AI.on || !G.ride || G.ride.kind !== kind) return; AI.on = true; AI.kind = kind; AI.seat = seat; AI.t = 0; if (kind === "slide") AI.sl = slider(R.seat); else if (kind === "swing") { T.seats[seat].by = "ai"; } else (kind === "seesaw" ? T.see : T.merry).by[seat] = "ai"; } };
}
function aiOff(C) {
  const a = C && C.a, k = AI.kind; if (!AI.on) return;
  AI.on = false; AI.rest = 1.5;
  if (k === "swing") T.seats[AI.seat].by = null; else if (k === "seesaw") delete T.see.by[AI.seat]; else if (k === "merry") delete T.merry.by[AI.seat];
  if (!a) return;
  straighten(a); if (a.body) a.body.rotation.y = 0; const p = a.root.position;
  if (k === "swing") p.set(SW.x[AI.seat], 0, SW.z + 0.9); else if (k === "seesaw") p.set(SS.x + (AI.seat ? 1 : -1) * SS.len, 0, SS.z - 0.8); else if (k === "merry") { const t = Math.atan2(p.x - MG.x, p.z - MG.z); p.set(MG.x + Math.sin(t) * (MG.r + 0.6), 0, MG.z + Math.cos(t) * (MG.r + 0.6)); } else if (AI.sl) p.set(AI.sl.L.out[0], 0, AI.sl.L.out[1]);
  C.holding = null; if (a.hold) { a.holding = null; a.hold(null); }
  AI.sl = null;
}
// cousin.js calls this first each frame; true = she's on a ride and drawn here
export function cousinRides(C, dt) {
  AI.rest = Math.max(0, (AI.rest || 0) - dt);
  if (!AI.on) return false;
  const a = C.a, R = G.ride; AI.t += dt;
  const same = R && (R.kind === AI.kind);
  if (AI.kind === "slide") {
    AI.sl.step(dt, false); const want = AI.sl.place(a);
    const pose = want === "climb" ? "ladder_climb" : want; if (a.holding !== pose) { a.holding = pose; a.hold && a.hold(a.has && a.has(pose) ? pose : null, 1.3); }
    a.update(dt, 0); if (AI.sl.done) aiOff(C); return true;
  }
  if (!same && AI.kind !== "swing") { aiOff(C); return false; }
  let ang, vel;
  if (AI.kind === "swing") {
    const s = T.seats[AI.seat]; swingStep(s, dt);
    if (s.v < -0.05 && s.a > -0.04) s.pumped = false;
    const goal = same ? 0.95 : 0;                                           // she swings nearly as high as you can; done: she lets it slow
    if (same && swingAmp(s) < goal && (swingAmp(s) < 0.08 || (pumpNow(s) && s.a > -swingAmp(s) * 0.8 && !s.pumped))) pump(s, 0.7);
    if (!same) { s.v *= 1 - 1.5 * dt; if (swingAmp(s) < 0.15) { aiOff(C); return false; } }
    ang = s.a; vel = s.v;
  } else if (AI.kind === "seesaw") { const down = AI.seat ? T.see.a < -SS.max * 0.95 : T.see.a > SS.max * 0.95; AI.d = down ? (AI.d || 0) + dt : 0; if (AI.d > 0.3) seePush(AI.seat, 1); ang = T.see.a; vel = T.see.v; }
  else { ang = T.merry.a; vel = T.merry.v; }
  placeRider(a, AI.kind, AI.seat, ang);
  if (a.holding !== "seated") { a.holding = "seated"; a.hold && a.hold("seated"); }
  a.update(dt, 0); riderLimbs(a, AI.kind, AI.seat, ang, vel);
  AI.say = (AI.say || 4) - dt; if (AI.say <= 0) { AI.say = 7 + Math.random() * 6; a.emote && a.emote(["😄", "🎉", "🤩", "💨"][Math.floor(Math.random() * 4)], 1.6); }
  return true;
}
export const cousinRiding = () => AI.on;
export function dropCousin(C) { aiOff(C); }

// ---------------------------------------------------------------- a real cousin on a ride (coop.js driveRemote)
// rd = [kind, seat, angle, speed] from their packet; age = how old it is (s)
export function remoteRide(o, rd, age, dt) {
  const [kind, seat, a0, v0] = rd, a = o.a;
  if (!["swing", "seesaw", "merry"].includes(kind) || typeof a0 !== "number" || !(seat >= 0 && seat < 4)) return false;
  let ang = a0 + (v0 || 0) * age;
  if (kind === "swing") {
    const s = T.seats[seat]; if (!s) return false;
    if (o.rdOld !== rd) { o.rdOld = rd; const e = { a: a0, v: v0 || 0 }; for (let t = 0; t < age; t += 0.016) swingStep(e, 0.016); o.rs = o.rs || { a: e.a, v: e.v }; o.fix = { a: e.a - o.rs.a, v: e.v - o.rs.v }; }
    swingStep(o.rs, dt); const k = Math.min(1, dt * 8); o.rs.a += o.fix.a * k; o.rs.v += o.fix.v * k; o.fix.a *= 1 - k; o.fix.v *= 1 - k;   // their swing runs here too; each update nudges it straight
    s.by = "net"; s.a = o.rs.a; s.v = o.rs.v; ang = s.a;
  } else {
    const X = kind === "seesaw" ? T.see : T.merry; X.by[seat] = "net";
    const mine = G.ride && G.ride.kind === kind, guest = !!(G.visitInfo && G.visitInfo());
    if (!mine || guest) {   // their screen says how it moves
      if (kind === "seesaw") ang = clamp(ang, -SS.max, SS.max);
      const d = kind === "merry" ? Math.atan2(Math.sin(ang - X.a), Math.cos(ang - X.a)) : ang - X.a; X.a += d * Math.min(1, dt * 12); X.v = v0 || 0; X.led = 0.4;
    }
    ang = X.a;
  }
  o.onRide = [kind, seat];
  placeRider(a, kind, seat, ang);
  if (a.holding !== "seated") { a.holding = "seated"; a.hold && a.hold("seated"); }
  a.update(dt, 0); riderLimbs(a, kind, seat, ang, v0 || 0);
  return true;
}
export function remoteOff(o) {
  if (!o.onRide) return; const [k, seat] = o.onRide; o.onRide = null; o.rs = o.rdOld = null;
  if (k === "swing") T.seats[seat].by = null; else delete (k === "seesaw" ? T.see : T.merry).by[seat];
  straighten(o.a); if (o.a.hold) { o.a.holding = null; o.a.hold(null); }
}

// ---------------------------------------------------------------- every frame (main.js)
export function updatePlayground(dt) {
  if (!T.see) return;
  for (const s of T.seats) { if (!s.by) swingStep(s, dt, 0.5); s.g.rotation.x = -s.a; }
  if (T.see.led > 0) T.see.led -= dt; else seeStep(dt);
  if (T.merry.led > 0) T.merry.led -= dt; else merryStep(dt);
  T.see.g.rotation.z = T.see.a; T.merry.g.rotation.y = T.merry.a;
}
export const PLAY = T;   // (the checks)
export { rideSwing, rideSlide, rideSeesaw, rideMerry, setRoot, seatAt };
