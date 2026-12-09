// Jobs you do out in the town instead of in a mini-game panel (2026-12-08, the user's ask):
//   carwash - the client's car parks at the curb out front with mud on all four sides. A glowing spot by each side:
//             stand on it and tap the action button to scrub (bubbles, the mud fades). All four clean -> get paid.
//   dogwalk - the client's dog (Wrong Door's Meshy dog, on a leash) trots behind you; glowing arrows (the same trail
//             as "go home") lead you round the client's block on the sidewalks and back to their door.
// Every job (these and the mini-game ones) ends with a handshake with the client (Run It Up's shake_1 / shake_2 pair,
// 1.8x, cut before the slow settle: ~1.9 s), then the pay.
import * as THREE from "three";
import { G } from "../ctx.js";
import { house } from "../town.js";
import { world, collide } from "../world.js";
import { loadVehicle, makeVehicle } from "../vehicles.js";
import { sharpen } from "../bodies.js";
import { toast, pop } from "../ui.js";
import { sfx } from "../audio.js";
import { makeTrail } from "../hometrail.js";
import { streets } from "../streets.js";
import { rand } from "../util.js";

export const FIELD = { carwash: true, dogwalk: true };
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
  const job = G.job = { type, client, finish, t: 0, state: "loading", parts: [] };
  const go = type === "carwash" ? carWash : dogWalk;
  go(job).catch((e) => { console.warn("[Summer Cash Dash] job " + type + ": " + e.message); if (G.job === job) { cancelFieldJob(); finish(2); } });
}
export function cancelFieldJob() {
  const j = G.job; if (!j) return;
  G.job = null;
  for (const o of j.parts) if (o.parent) o.parent.remove(o);
  if (j.collider) { const i = world.colliders.indexOf(j.collider); if (i >= 0) world.colliders.splice(i, 1); }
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
  side.dirt = Math.max(0, side.dirt - 0.25);
  G.yaw = Math.atan2(j.cx - G.pos.x, j.cz - G.pos.z);
  // a quick wipe (Run It Up's bartending arms read as scrubbing)
  const P = G.player;
  if (P && P.play && P.holding !== "seated") P.play("bartend", 1.5, 1.5);
  burst((side.x + j.cx) / 2, 1.0, (side.z + j.cz) / 2);
  sfx.tap();
  for (const b of side.blobs) b.material.opacity = side.dirt;
  tint(j);
  if (side.dirt === 0) {
    side.r.visible = false; sfx.coin(); pop("✨ " + side.name + " clean!", "gain");
    if (j.sides.every((q) => q.dirt === 0)) {
      j.state = "clean"; j.stars = j.t < 30 ? 3 : j.t < 55 ? 2 : 1;
      sfx.yay();
      toast(`Sparkling! Go tell ${j.client.name} it's done.`, { icon: "✨" });
    }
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
  // follow on the leash: catch up when it goes tight, wait when it's slack
  const dx = G.pos.x - D.x, dz = G.pos.z - D.z, d = Math.hypot(dx, dz);
  let sp = 0;
  if (d > 1.7) { sp = Math.min(10, (d - 1.5) * 4); D.x += dx / d * sp * dt; D.z += dz / d * sp * dt; D.yaw = Math.atan2(dx, dz); }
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

// ---------------------------------------------------------------- each frame + what you can tap
export function updateFieldJobs(dt) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t -= dt; b.s.position.y += b.vy * dt; b.s.material.opacity = Math.min(1, b.t * 2);
    if (b.t <= 0) { scene.remove(b.s); b.s.material.dispose(); bubbles.splice(i, 1); }
  }
  if (trail) trail.update(dt);
  const j = G.job; if (!j || j.state === "loading") return;
  if (j.state === "wash" || j.state === "walk") j.t += dt;
  if (j.sides) { const k = 0.6 + Math.sin(performance.now() / 250) * 0.25; for (const q of j.sides) q.r.material.opacity = k; }
  if (j.dog) {
    updateDog(j, dt);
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
  const a = j.client.actor;
  const at = a && a.root ? a.root.position : (() => { const h = house(j.client.houseId); return { x: h.fx, z: h.fz }; })();
  if (j.state === "clean") out.push({ id: "getpaid", x: at.x, z: at.z, icon: "🤝", label: "Get paid", act: () => done(j, j.stars), r: 3 });
  if (j.state === "back") out.push({ id: "givedog", x: at.x, z: at.z, icon: "🐕", label: "Give " + j.dogName + " back", act: () => done(j, j.stars), r: 3 });
  return out;
}
