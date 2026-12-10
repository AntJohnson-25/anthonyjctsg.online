// Glowing arrows on the ground along a route, with a pulse of light running toward the end. makeTrail(scene, getRoute)
// is the general one (the dog walk uses it); the "go home" trail is one of them: once it's getting late (the 🌙 "go
// home to bed" time) the arrows run along the streets from the kid to the front door.
// One instanced mesh per trail, rebuilt as the kid moves; arrows are spaced back from the END of the route, so the
// ones on the part still ahead stay put while the kid walks.
import * as THREE from "three";
import { G } from "./ctx.js";
import { S } from "./state.js";
import { house } from "./town.js";

const LATE = 18.5;            // same hour as the "It's getting late!" toast and goal
const MAX = 150, GAP = 2.4, Y = 0.16, SIZE = 2.1;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

// a soft, glowing chevron pointing "up" the canvas (shared by every trail)
let TEX = null;
function chevronTexture() {
  if (TEX) return TEX;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d");
  if (x) {
    x.lineCap = x.lineJoin = "round";
    x.shadowColor = "#ffc53d"; x.shadowBlur = 22;
    x.strokeStyle = "#ffcf4d"; x.lineWidth = 20;
    for (let k = 0; k < 2; k++) { x.beginPath(); x.moveTo(28, 86); x.lineTo(64, 46); x.lineTo(100, 86); x.stroke(); }
    x.shadowBlur = 0; x.strokeStyle = "#fff8d6"; x.lineWidth = 8;
    x.beginPath(); x.moveTo(28, 86); x.lineTo(64, 46); x.lineTo(100, 86); x.stroke();
  }
  TEX = new THREE.CanvasTexture(c); TEX.colorSpace = THREE.SRGBColorSpace;
  return TEX;
}

// getRoute() -> null (no trail) or { key, pts: () => [{x, z}, ...] } where pts starts at the kid. A new key redraws at
// once (e.g. the dog walk passed a corner); otherwise it's redrawn when the kid has moved a bit.
export function makeTrail(scene, getRoute) {
  // flat on the ground, the chevron's point toward +z (so a yaw of atan2(dx, dz) aims it)
  const geo = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).rotateY(Math.PI);
  const mat = new THREE.MeshBasicMaterial({ map: chevronTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.count = 0; mesh.visible = false;
  for (let i = 0; i < MAX; i++) mesh.setColorAt(i, _c.setScalar(0));
  scene.add(mesh);
  const marks = [];   // { x, z, yaw, d } d = distance from the end along the route
  let last = null, key = null, rebuildT = 0, fade = 0;

  function rebuild(r) {
    const pts = r.pts();
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 0.01) { segs.push({ a, b, L, s0: total }); total += L; } }
    marks.length = 0;
    for (let d = 1.4; d < total - 1.8 && marks.length < MAX; d += GAP) {
      const s = total - d;                    // distance from the kid
      const g = segs.find((q) => s >= q.s0 && s <= q.s0 + q.L) || segs[segs.length - 1];
      const t = (s - g.s0) / g.L;
      marks.push({ x: g.a.x + (g.b.x - g.a.x) * t, z: g.a.z + (g.b.z - g.a.z) * t, yaw: Math.atan2(g.b.x - g.a.x, g.b.z - g.a.z), d });
    }
    for (let i = 0; i < marks.length; i++) {
      const k = marks[i];
      _q.setFromAxisAngle(_up, k.yaw); _p.set(k.x, Y, k.z);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    mesh.count = marks.length;
    mesh.instanceMatrix.needsUpdate = true;
    last = { x: G.pos.x, z: G.pos.z };
  }

  return {
    marks: () => (mesh.visible ? marks : []),
    update(dt) {
      const r = getRoute();
      if (!r) {
        key = null;
        fade = Math.max(0, fade - dt * 2);
        if (fade === 0) mesh.visible = false;
      } else {
        rebuildT -= dt;
        if (r.key !== key) { key = r.key; rebuild(r); rebuildT = 0.5; }
        else if (rebuildT <= 0 && Math.hypot(G.pos.x - last.x, G.pos.z - last.z) > 1.5) { rebuild(r); rebuildT = 0.5; }
        fade = Math.min(1, fade + dt * 1.5);
        mesh.visible = true;
      }
      if (!mesh.visible) return;
      mat.opacity = fade;
      // a pulse of light running down the trail toward the end; arrows right by the kid stay soft
      const t = performance.now() / 1000;
      for (let i = 0; i < marks.length; i++) {
        const k = marks[i], w = Math.max(0, Math.sin(k.d * 0.42 + t * 4.5));
        const nearKid = Math.min(1, Math.hypot(k.x - G.pos.x, k.z - G.pos.z) / 3);
        mesh.setColorAt(i, _c.setScalar((0.4 + 0.75 * w * w * w) * (0.35 + 0.65 * nearKid)));
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}

// ---------------------------------------------------------------- the "go home" trail
let home = null;
// route(from, to) -> [{x, z}, ...] along the streets (main.js's roadPath)
export function initHomeTrail(scene, route) {
  const door = () => { const h = house("home"); return { x: h.fx, z: h.fz }; };
  home = makeTrail(scene, () => {
    const to = door();
    // not while a job has its own arrows out (the dog walk)
    if (!(G.playing && S && S.daily && !G.ending && !G.home && !(G.evening && G.evening.step !== "walk") && S.time >= LATE && !(G.job && G.job.trail) && Math.hypot(G.pos.x - to.x, G.pos.z - to.z) > 3)) return null;
    return { key: "home", pts: () => [{ x: G.pos.x, z: G.pos.z }, ...(route(G.pos, to) || [to])] };
  });
}
export function updateHomeTrail(dt) { if (home) home.update(dt); }
// for the boot check
export const trailMarks = () => (home ? home.marks() : []);
