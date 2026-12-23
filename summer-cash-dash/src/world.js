// Sunny Hollow, built from merged low-poly shapes: houses, the square and its shops, park, pool, ball field +
// skate ramp, flea market, antique shop, shelter + garden, roads and a ring of hills. Also: colliders, emoji
// markers over places, the sky/sun for the time of day, rain, and the things that switch on and off
// (yard-sale tables, flea stalls, lemonade stands, gifts to the town, dreams).
import * as THREE from "three";
import { Batch, GEO, vcMat, SURF } from "./batch.js";
import { ROADS, EDGE, HOUSES, SPOTS, TREEHOUSE, yard, CULS, cul, onCulRoad } from "./town.js";
import { clamp, lerp } from "./util.js";
import { setupSun, makeSky, skyColors, makeGrass, makeFlowers, makeLampGlow, lampLevel } from "./look.js";
import { setVehicleEnvLevel } from "./vehicles.js";
import { buildTreehouse } from "./treehouse.js";
import { buildHome } from "./home.js";
import { buildPlayground, buildBigSlide, SAND } from "./playground.js";

// run fn with batch B set to surface kind k, then put the kind back
const as = (B, k, fn) => { const k0 = B.k; B.as(k); fn(); B.as(k0); };
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); };

const C = {
  grass: 0x8fd16a, grass2: 0x7cc35a, road: 0x5d6270, mark: 0xffe066, zebra: 0xf8f9fa, walk: 0xdcd6c8,
  path: 0xead9a8, plaza: 0xf3e3c3, plaza2: 0xe6cfa3, wood: 0x9c6b3e, trunk: 0x8a5a33, white: 0xffffff,
  leaf: [0x4caf50, 0x5cb85c, 0x3fa34d, 0x6ccf5f, 0x2e9e5b], water: 0x4cc9f0, stone: 0xbfc4cc, dark: 0x343a40
};

export const world = {
  scene: null, colliders: [], markers: {}, dyn: {}, signs: [], sun: null, hemi: null, rain: null, t: 0,
  garageTops: {}   // house id -> its garage's roof + eave + door (hidden during the tidy job)
};

// ---------------------------------------------------------------- colliders
const box = (x, z, w, d) => world.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
const circ = (x, z, r) => world.colliders.push({ c: true, x, z, r });
export function collide(p, r) {
  for (let pass = 0; pass < 2; pass++) {
    for (const c of world.colliders) {
      if (c.off) continue;
      if (c.c) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
        if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
      } else {
        const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1);
        const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; }
          else { // inside: push out the shortest way
            const o = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], k = o.indexOf(Math.min(...o));
            if (k === 0) p.x = c.x0 - r; else if (k === 1) p.x = c.x1 + r; else if (k === 2) p.z = c.z0 - r; else p.z = c.z1 + r;
          }
        }
      }
    }
  }
  // the town's square, or out on a cul-de-sac (town.js CUL_AREAS): its rectangle joins the ring road
  const a = cul(p.x, p.z, 0.5);
  if (a) { p.x = clamp(p.x, a.x0, a.x1); p.z = clamp(p.z, a.z0, a.z1); }
  else { p.x = clamp(p.x, -EDGE, EDGE); p.z = clamp(p.z, -EDGE, EDGE); }
  return p;
}

// ---------------------------------------------------------------- canvas textures: signs + emoji
const emojiCache = {};
export function emojiTexture(e) {
  if (emojiCache[e]) return emojiCache[e];
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.font = "96px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(e, 64, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (emojiCache[e] = t);
}
export function emojiSprite(e, size = 1.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(e), transparent: true, depthWrite: false }));
  s.scale.set(size, size, 1);
  return s;
}
// A bubble marker: white disc + emoji, floats over a place.
function bubbleTexture(e, ring) {
  const key = "b" + e + ring;
  if (emojiCache[key]) return emojiCache[key];
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(255,255,255,0.95)"; g.beginPath(); g.arc(64, 60, 54, 0, Math.PI * 2); g.fill();
  g.lineWidth = 8; g.strokeStyle = ring; g.stroke();
  g.beginPath(); g.moveTo(50, 108); g.lineTo(64, 126); g.lineTo(78, 108); g.fillStyle = ring; g.fill();
  g.font = "64px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (emojiCache[key] = t);
}
export function bubbleSprite(e, ring = "#ffb703", size = 1.7) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(e, ring), transparent: true, depthWrite: false }));
  s.scale.set(size, size, 1);
  s.renderOrder = 5;
  return s;
}
export function setBubble(s, e, ring = "#ffb703") { s.material.map = bubbleTexture(e, ring); s.material.needsUpdate = true; }

// 2026-12-10 (user: "make sure the lemonade stand, street signs and any signs are high poly ... the beams of posts are
// flickering in and out"). A sign used to be one flat plane: one-sided (it vanished from behind), parked 1 cm off a
// board or with a post poking through it, so the two fought for the same pixels and flickered. Now it's a real board:
// a rounded, bevelled slab with thickness, the lettering on BOTH faces lifted clear with polygonOffset, and (o.posts)
// two round posts with ball caps standing beside it, not through it.
const SG = {
  post: new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, 0.5, 0),
  cap: new THREE.SphereGeometry(1, 20, 12),
  postMat: new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.85 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.45, metalness: 0.6 })
};
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function roundShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
// the lettering face: a canvas with see-through rounded corners on a plane, drawn in front of the board
function faceMat(c) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
}
function sign(text, w, h, bg, fg, x, y, z, ry, sub, o = {}) {
  const PX = 1024, c = document.createElement("canvas"); c.width = PX; c.height = Math.round(PX * h / w);
  const g = c.getContext("2d"), rad = Math.min(c.height * 0.16, 60);
  roundRect(g, 4, 4, c.width - 8, c.height - 8, rad); g.fillStyle = bg; g.fill();
  roundRect(g, 18, 18, c.width - 36, c.height - 36, rad * 0.7); g.strokeStyle = "rgba(255,255,255,0.88)"; g.lineWidth = 12; g.stroke();
  g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
  let fs = Math.min(c.height * (sub ? 0.46 : 0.62), 240);
  g.font = "bold " + fs + "px 'Trebuchet MS','Arial Rounded MT Bold',sans-serif";
  while (g.measureText(text).width > c.width - 90 && fs > 20) { fs -= 6; g.font = "bold " + fs + "px 'Trebuchet MS',sans-serif"; }
  g.fillText(text, c.width / 2, c.height * (sub ? 0.4 : 0.53));
  if (sub) { g.font = "bold " + Math.round(fs * 0.5) + "px 'Trebuchet MS',sans-serif"; g.fillText(sub, c.width / 2, c.height * 0.76); }
  const grp = new THREE.Group();
  // the board: rounded + bevelled, a touch bigger than the lettering so a rim shows round it
  const r = Math.min(w, h) * 0.16, depth = 0.04, bev = 0.014;
  const bg3 = new THREE.ExtrudeGeometry(roundShape(w + 0.04, h + 0.04, r), { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 10 });
  bg3.translate(0, 0, -depth / 2);
  const board = new THREE.Mesh(bg3, new THREE.MeshStandardMaterial({ color: new THREE.Color(o.rim || "#f4f1ea"), roughness: 0.55 }));
  board.castShadow = true; grp.add(board);
  const mat = faceMat(c), pl = new THREE.PlaneGeometry(w, h), off = depth / 2 + bev + 0.003;
  const front = new THREE.Mesh(pl, mat); front.position.z = off; grp.add(front);
  const back = new THREE.Mesh(pl, mat); back.position.z = -off; back.rotation.y = Math.PI; grp.add(back);
  // posts beside the board, from the ground up past its top
  if (o.posts) {
    const pr = o.postR || 0.07, top = h / 2 + 0.12, px = w / 2 + 0.04 + bev + pr * 0.6;
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(SG.post, SG.postMat); p.scale.set(pr, y + top, pr); p.position.set(s * px, -y, 0); p.castShadow = true; grp.add(p);
      const cp = new THREE.Mesh(SG.cap, SG.postMat); cp.scale.setScalar(pr * 1.25); cp.position.set(s * px, top, 0); grp.add(cp);
    }
  }
  grp.position.set(x, y, z); grp.rotation.y = ry;
  world.scene.add(grp);
  return grp;
}
// rotation that makes a +z-facing plane face a direction
const FACE = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 };

// ---------------------------------------------------------------- building blocks
// a trunk that flares at the ground and leans a little as it goes up
const TRUNK = (() => {
  const g = new THREE.CylinderGeometry(0.5, 1, 1, 10, 6, true).translate(0, 0.5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = (y < 0.25 ? 0.62 + 0.55 * (1 - y * 4) ** 2 : 0.62) / (1 - y * 0.5) * (1 - y * 0.28), a = Math.atan2(p.getZ(i), p.getX(i)), w = 1 + 0.09 * Math.sin(a * 5 + y * 3); p.setXYZ(i, p.getX(i) * k * w + Math.sin(y * 2.2) * 0.16, y, p.getZ(i) * k * w); }
  g.computeVertexNormals(); return g;
})();
function tree(B, x, z, s = 1, col = true) {
  // keep the treehouse yard clear (its own oak is in treehouse.js); a tree here blocks the ladder and the camera
  if (x > TREEHOUSE.x - 3.5 && x < TREEHOUSE.x + 6 && z > TREEHOUSE.z - 3.5 && z < TREEHOUSE.z + 3.5) return;
  const h = Math.abs(Math.round(x * 7 + z * 13));
  const leaf = C.leaf[h % C.leaf.length], leaf2 = shade(leaf, 0.86), leaf3 = shade(leaf, 1.1);
  const R = (k) => (((Math.sin(h * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;
  as(B, SURF.bark, () => {
    B.add(TRUNK, x, 0, z, 0.36 * s, 2.5 * s, 0.36 * s, C.trunk, R(0) * 6);
    for (let k = 0; k < 4; k++) { const a = k * 1.6 + R(1) * 2; B.add(GEO.cyl6, x, (1.35 + k * 0.22) * s, z, 0.075 * s, 1.25 * s, 0.075 * s, C.trunk, a, 0.75); }   // forks up into the crown
    for (let k = 0; k < 4; k++) { const a = k * 1.7 + R(2) * 3; B.add(GEO.cyl6, x + Math.sin(a) * 0.14 * s, 0.16 * s, z + Math.cos(a) * 0.14 * s, 0.075 * s, 0.42 * s, 0.075 * s, C.trunk, a, 1.95); }   // roots
  });
  as(B, SURF.leaf, () => {
    B.add(GEO.leaf, x, 3.0 * s, z, 1.35 * s, 1.1 * s, 1.35 * s, leaf, R(3) * 6);
    const n = 6;
    for (let k = 0; k < n; k++) {                                    // a skirt of clumps round the middle, each its own size and shade
      const a = k / n * Math.PI * 2 + R(4) * 6, d = (0.85 + R(k + 5) * 0.4) * s, r = (0.68 + R(k + 12) * 0.32) * s;
      B.add(GEO.leaf, x + Math.cos(a) * d, (2.55 + R(k + 20) * 0.75) * s, z + Math.sin(a) * d, r, r * 0.82, r, [leaf, leaf2, leaf3][k % 3], a);
    }
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + R(30) * 6; B.add(GEO.leaf, x + Math.cos(a) * 0.5 * s, (3.75 + R(k + 31) * 0.35) * s, z + Math.sin(a) * 0.5 * s, 0.74 * s, 0.62 * s, 0.74 * s, k ? leaf3 : leaf, a); }
  });
  if (col) circ(x, z, 0.45 * s);
}
function pine(B, x, z, s = 1) {
  as(B, SURF.bark, () => B.add(GEO.cyl6, x, 0, z, 0.2 * s, 1.2 * s, 0.2 * s, C.trunk));
  as(B, SURF.leaf, () => {
    for (let k = 0; k < 6; k++) { const t = k / 5, r = (1.5 - t * 1.12) * s; B.add(GEO.cone, x, (0.7 + k * 0.62) * s, z, r, (1.25 - t * 0.25) * s, r, [0x2d6a4f, 0x317553, 0x358059, 0x398a5f, 0x3d9566, 0x46a372][k], k * 0.7, 0.02 * Math.sin(k * 2)); }
  });
}
function bush(B, x, z, s = 1, color = 0x55a630) {
  as(B, SURF.leaf, () => {
    B.add(GEO.leaf, x, 0.4 * s, z, 0.72 * s, 0.56 * s, 0.72 * s, color, x * 3);
    for (let k = 0; k < 4; k++) { const a = k * 1.571 + x + z, r = (0.38 + 0.1 * Math.sin(k * 5 + x)) * s; B.add(GEO.leaf, x + Math.cos(a) * 0.5 * s, 0.36 * s, z + Math.sin(a) * 0.5 * s, r, r * 0.92, r, shade(color, 0.88 + (k % 3) * 0.13), a); }
  });
}
function bench(B, x, z, ry = 0) {
  const cx = Math.cos(ry), sx = Math.sin(ry);
  as(B, SURF.wood, () => {
    for (const o of [-0.16, 0, 0.16]) B.add(GEO.box, x + sx * o, 0.42, z + cx * o, 1.8, 0.06, 0.14, C.wood, ry);   // slats
    for (const yy of [0.58, 0.78]) B.add(GEO.box, x - sx * 0.24, yy, z - cx * 0.24, 1.8, 0.14, 0.05, C.wood, ry, -0.15);
  });
  for (const k of [-0.75, 0.75]) { B.add(GEO.box, x + cx * k, 0, z - sx * k, 0.08, 0.42, 0.45, C.dark, ry); B.add(GEO.box, x + cx * k - sx * 0.24, 0.42, z - sx * k - cx * 0.24, 0.06, 0.5, 0.06, C.dark, ry); }
  box(x, z, 1.4, 1.4);
}
// street lamp: a post with a base, a curved arm and a lantern
const LAMPS = [];
function lamp(B, x, z, ry = 0) {
  const cx = Math.cos(ry), sx = Math.sin(ry);
  B.add(GEO.cyl, x, 0, z, 0.16, 0.35, 0.16, 0x2b2d42);
  B.add(GEO.cyl, x, 0.35, z, 0.075, 3.5, 0.075, 0x2b2d42);
  B.add(GEO.box, x + cx * 0.35, 3.75, z - sx * 0.35, 0.8, 0.06, 0.06, 0x2b2d42, ry);
  B.add(GEO.cyl8, x + cx * 0.7, 3.4, z - sx * 0.7, 0.2, 0.32, 0.2, 0xfff3b0);
  LAMPS.push([x + cx * 0.7, 3.5, z - sx * 0.7]);
  B.add(GEO.cone, x + cx * 0.7, 3.7, z - sx * 0.7, 0.3, 0.22, 0.3, 0x2b2d42);
}
function hydrant(B, x, z) {
  B.add(GEO.cyl8, x, 0, z, 0.17, 0.6, 0.17, 0xd62828);
  B.add(GEO.ball, x, 0.62, z, 0.17, 0.14, 0.17, 0xd62828);
  B.add(GEO.cyl8, x, 0.32, z, 0.07, 0.12, 0.07, 0xf1c40f, 0, 0, Math.PI / 2);
  B.add(GEO.cyl8, x, 0.32, z, 0.07, 0.12, 0.07, 0xf1c40f, 0, Math.PI / 2);
  circ(x, z, 0.25);
}
function bin(B, x, z, color = 0x2a9d8f) {
  B.add(GEO.cyl8, x, 0, z, 0.32, 0.95, 0.32, color);
  B.add(GEO.cyl8, x, 0.95, z, 0.35, 0.08, 0.35, shade(color, 0.8));
  circ(x, z, 0.35);
}
// a stop sign: red octagon on a post, turned to face the traffic it stops
// 2026-12-10: was a thin 8-sided cylinder on a 6-sided post, turned by stacked rotations, with no face: from a moving
// camera it read as a spinning disc. Now a bevelled octagon plate (STOP on the front, bare grey metal on the back)
// bolted to a round post with a bracket, one group turned once to face its traffic.
let STOP = null;
function stopParts() {
  if (STOP) return STOP;
  const R = 0.37, oct = new THREE.Shape();
  for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; k ? oct.lineTo(Math.cos(a) * R, Math.sin(a) * R) : oct.moveTo(Math.cos(a) * R, Math.sin(a) * R); }
  const plate = new THREE.ExtrudeGeometry(oct, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3 });
  plate.translate(0, 0, -0.009);
  // the face: red octagon, white border, STOP; see-through outside the octagon
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"), oc = (r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; g.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); } g.closePath(); };
  oc(254); g.fillStyle = "#ffffff"; g.fill(); oc(232); g.fillStyle = "#c81d25"; g.fill();
  g.fillStyle = "#ffffff"; g.font = "bold 150px 'Arial Black','Trebuchet MS',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("STOP", 256, 262);
  STOP = {
    plate, metal: new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.4, metalness: 0.55 }),
    face: new THREE.PlaneGeometry((R + 0.006) * 2 * 256 / 254, (R + 0.006) * 2 * 256 / 254), faceMat: faceMat(c),   // the drawn octagon (r 254 of 256) = the plate + its bevel
    post: new THREE.MeshStandardMaterial({ color: 0x7d8590, roughness: 0.5, metalness: 0.5 }),
    bracket: new THREE.BoxGeometry(0.09, 0.16, 0.03)
  };
  return STOP;
}
function stopSign(B, x, z, ry) {
  const P = stopParts(), grp = new THREE.Group();
  const post = new THREE.Mesh(SG.post, P.post); post.scale.set(0.035, 2.5, 0.035); post.castShadow = true; grp.add(post);
  const cap = new THREE.Mesh(SG.cap, P.post); cap.scale.setScalar(0.038); cap.position.y = 2.5; grp.add(cap);
  for (const y of [2.18, 2.52]) { const b = new THREE.Mesh(P.bracket, P.post); b.position.set(0, y, 0.045); grp.add(b); }
  const sgn = new THREE.Group(); sgn.position.set(0, 2.35, 0.075); grp.add(sgn);
  const pl = new THREE.Mesh(P.plate, P.metal); pl.castShadow = true; sgn.add(pl);
  const f = new THREE.Mesh(P.face, P.faceMat); f.position.z = 0.009 + 0.006 + 0.003; sgn.add(f);
  grp.position.set(x, 0, z); grp.rotation.y = ry;
  world.scene.add(grp);
}
function fence(B, x0, z0, x1, z1, color = C.white, h = 0.9) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  as(B, SURF.wood, () => {
    B.add(GEO.box, mx, h * 0.38, mz, len, 0.09, 0.05, color, ry);
    B.add(GEO.box, mx, h * 0.72, mz, len, 0.09, 0.05, color, ry);
    // pickets with pointed tops, a post every few
    const n = Math.max(1, Math.round(len / 0.32));
    for (let i = 0; i <= n; i++) {
      const t = i / n, px = lerp(x0, x1, t), pz = lerp(z0, z1, t);
      if (i % 6 === 0) B.add(GEO.box, px, 0, pz, 0.12, h + 0.08, 0.12, shade(color, 0.92), ry);
      else { B.add(GEO.box, px, 0, pz, 0.09, h - 0.08, 0.03, color, ry); B.add(GEO.pyr, px, h - 0.08, pz, 0.065, 0.1, 0.03, color, ry); }
    }
  });
  // collider: thin box along the line
  if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) box(mx, mz, len, 0.4); else box(mx, mz, 0.4, len);
}
// a window: frame, glass, a cross bar, a sill; shutters if a colour is given. (x, z) = the wall face, f = outward normal.
function windowAt(B, x, y, z, w, h, f, shutter) {
  const ry = Math.abs(f[0]) > 0.5 ? Math.PI / 2 : 0, o = (d) => [x + f[0] * d, z + f[1] * d];
  let [px, pz] = o(0.04); B.add(GEO.box, px, y - 0.1, pz, w + 0.24, h + 0.2, 0.08, 0xffffff, ry);
  [px, pz] = o(0.07); as(B, SURF.glass, () => B.add(GEO.box, px, y, pz, w, h, 0.06, 0x8ecae6, ry));
  [px, pz] = o(0.1); B.add(GEO.box, px, y, pz, 0.06, h, 0.04, 0xffffff, ry); B.add(GEO.box, px, y + h / 2 - 0.03, pz, w, 0.06, 0.04, 0xffffff, ry);
  [px, pz] = o(0.12); B.add(GEO.box, px, y - 0.16, pz, w + 0.4, 0.08, 0.2, 0xf1f1f1, ry);
  if (shutter !== undefined) for (const s of [-1, 1]) {
    const sx2 = ry ? 0 : s * (w / 2 + 0.28), sz2 = ry ? s * (w / 2 + 0.28) : 0;
    [px, pz] = o(0.06); B.add(GEO.box, px + sx2, y - 0.05, pz + sz2, 0.4, h + 0.1, 0.05, shutter, ry);
  }
}
// Generic shop building with an awning + sign. face = direction the front looks.
function shop(B, x, z, w, d, h, wall, awn, face, label, sub) {
  const along = face === "n" || face === "s";
  const W = along ? w : d, D = along ? d : w;
  as(B, SURF.stucco, () => B.box(x, 0, z, W, h, D, wall));
  as(B, SURF.brick, () => B.box(x, 0, z, W + 0.06, 0.75, D + 0.06, 0xb5654a));          // brick base
  B.box(x, h, z, W + 0.4, 0.35, D + 0.4, 0xffffff);
  B.box(x, h + 0.35, z, W + 0.2, 0.25, D + 0.2, shade(wall, 0.85));                      // parapet
  as(B, SURF.stone, () => B.box(x, h - 0.05, z, W + 0.5, 0.1, D + 0.5, 0xe9ecef));      // cornice lip
  const f = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[face];
  const fx = x + f[0] * (along ? 0 : d / 2), fz = z + f[1] * (along ? d / 2 : 0);
  const ry = FACE[face];
  // door (frame, glass panel, handle, step) + shop windows (frame, glass, mullions)
  as(B, SURF.wood, () => B.add(GEO.box, fx + f[0] * 0.05, 0, fz + f[1] * 0.05, 1.8, 2.55, 0.12, 0x5c3d2e, ry));
  B.add(GEO.box, fx + f[0] * 0.1, 0.1, fz + f[1] * 0.1, 1.45, 2.3, 0.08, 0x7a4b2a, ry);
  as(B, SURF.glass, () => B.add(GEO.box, fx + f[0] * 0.14, 1.0, fz + f[1] * 0.14, 1.0, 1.15, 0.04, 0xa8dadc, ry));
  B.add(GEO.box, fx + f[0] * 0.18 + (along ? 0.5 : 0), 1.05, fz + f[1] * 0.18 + (along ? 0 : 0.5), 0.06, 0.2, 0.06, 0xffd166, ry);
  as(B, SURF.stone, () => B.add(GEO.box, fx + f[0] * 0.45, 0, fz + f[1] * 0.45, 2.2, 0.12, 0.8, 0xced4da, ry));
  for (const k of [-1, 1]) {
    const off = k * (w / 2 - 1.8);
    const wx = fx + (along ? off : 0), wz = fz + (along ? 0 : off);
    B.add(GEO.box, wx + f[0] * 0.05, 0.65, wz + f[1] * 0.05, 2.45, 1.95, 0.1, 0xffffff, ry);
    as(B, SURF.glass, () => B.add(GEO.box, wx + f[0] * 0.08, 0.78, wz + f[1] * 0.08, 2.2, 1.7, 0.08, 0x9fd3f0, ry));
    for (const m of [-0.37, 0.37]) B.add(GEO.box, wx + f[0] * 0.12 + (along ? m : 0), 0.78, wz + f[1] * 0.12 + (along ? 0 : m), 0.05, 1.7, 0.04, 0xffffff, ry);
    B.add(GEO.box, wx + f[0] * 0.14, 0.62, wz + f[1] * 0.14, 2.5, 0.08, 0.25, 0xe9ecef, ry);   // sill
    // a planter under each window
    as(B, SURF.wood, () => B.add(GEO.box, wx + f[0] * 0.45, 0, wz + f[1] * 0.45, 1.9, 0.45, 0.45, 0x8d6e63, ry));
    for (let p = 0; p < 4; p++) bush(B, wx + f[0] * 0.45 + (along ? -0.7 + p * 0.47 : 0), wz + f[1] * 0.45 + (along ? 0 : -0.7 + p * 0.47), 0.32, p % 2 ? 0xff5d8f : 0x52b788);
  }
  // striped awning
  const stripes = Math.round(w / 1);
  for (let i = 0; i < stripes; i++) {
    const off = -w / 2 + (i + 0.5) * (w / stripes);
    const ax = fx + (along ? off : 0) + f[0] * 0.8, az = fz + (along ? 0 : off) + f[1] * 0.8;
    B.add(GEO.box, ax, 2.75, az, w / stripes + 0.01, 0.12, 1.6, i % 2 ? 0xffffff : awn, ry, 0.25, 0);
  }
  box(x, z, W, D);
  sign(label, Math.min(w - 0.6, 7), 1.1, "#" + awn.toString(16).padStart(6, "0"), "#ffffff", fx + f[0] * 0.1, h - 0.75, fz + f[1] * 0.1, ry, sub);
}

// ---------------------------------------------------------------- the town
function roads(B) {
  as(B, SURF.asphalt, () => {
    for (const r of ROADS) {
      B.flat(0, r, 136, 8, C.road, 0.05);
      B.flat(r, 0, 8, 136, C.road, 0.05);
    }
  });
  // manholes + storm drains at the kerb
  for (const r of ROADS) for (const a of [-40, 0, 40]) {
    B.add(GEO.cyl, a + 7, 0.02, r + 1.5, 0.45, 0.04, 0.45, 0x4a4e57); B.add(GEO.cyl, r - 1.5, 0.02, a - 7, 0.45, 0.04, 0.45, 0x4a4e57);
    B.flat(a - 9, r + 3.75, 0.9, 0.35, 0x2b2d33, 0.075); B.flat(r - 3.75, a + 9, 0.35, 0.9, 0x2b2d33, 0.075);
  }
  // centre dashes between intersections + zebra crossings
  for (const r of ROADS) {
    for (let a = -66; a < 66; a += 4) {
      if (ROADS.some((q) => Math.abs(a + 1 - q) < 6)) continue;
      B.flat(a + 1, r, 2, 0.25, C.mark, 0.08);
      B.flat(r, a + 1, 0.25, 2, C.mark, 0.08);
    }
    for (const q of ROADS) for (const side of [-1, 1]) for (let k = -3; k <= 3; k++) {
      B.flat(r + k * 1.05, q + side * 5.2, 0.55, 2.2, C.zebra, 0.08);
      B.flat(q + side * 5.2, r + k * 1.05, 2.2, 0.55, C.zebra, 0.08);
    }
  }
  // sidewalks round every block, with a kerb on the road side
  as(B, SURF.concrete, () => {
    for (const cx of [-40, 0, 40]) for (const cz of [-40, 0, 40]) {
      B.flat(cx, cz - 15, 32, 2, C.walk, 0.08); B.flat(cx, cz + 15, 32, 2, C.walk, 0.08);
      B.flat(cx - 15, cz, 2, 28, C.walk, 0.08); B.flat(cx + 15, cz, 2, 28, C.walk, 0.08);
      B.flat(cx, cz - 16.1, 32.4, 0.22, 0xc9c3b5, 0.14); B.flat(cx, cz + 16.1, 32.4, 0.22, 0xc9c3b5, 0.14);
      B.flat(cx - 16.1, cz, 0.22, 32.4, 0xc9c3b5, 0.14); B.flat(cx + 16.1, cz, 0.22, 32.4, 0xc9c3b5, 0.14);
    }
  });
  for (const x of ROADS) for (const z of ROADS) {
    lamp(B, x + 4.8, z + 4.8, -Math.PI / 4 * 3);
    stopSign(B, x - 4.6, z + 4.6, 0); stopSign(B, x + 4.6, z - 4.6, Math.PI);
  }
  // hydrants + bins along the blocks
  for (const cx of [-40, 0, 40]) for (const cz of [-40, 0, 40]) {
    hydrant(B, cx - 9, cz + 15.7); hydrant(B, cx + 15.7, cz + 7);
    if ((cx + cz) % 80 === 0) bin(B, cx + 6, cz - 15.6, 0x2a9d8f);
  }
}

function houseLot(B, h) {
  const w = h.big ? 9.5 : 8, d = 7, ht = h.big ? 4.6 : 3.6, s = h.face === "n" ? -1 : 1;
  const fz = h.z + s * d / 2, bz = h.z - s * d / 2, ry = FACE[h.face];
  const shutter = shade(h.roof, 0.8), trim = 0xffffff;
  // 2026-12-10: the kid's own house is walk-in (home.js builds its walls, roof, windows, door and the inside); here it
  // keeps only what's outside the walls: the foundation, porch, steps, window boxes, path, bushes, mailbox, tree, garage
  const own = h.id === "home";
  if (!own) as(B, SURF.siding, () => B.box(h.x, 0, h.z, w, ht, d, h.wall));
  as(B, SURF.stone, () => B.box(h.x, 0, h.z, w + 0.15, 0.45, d + 0.15, 0xadb5bd));          // stone foundation
  // corner boards + eaves (fascia) + roof
  if (!own) {
    for (const cx of [-w / 2, w / 2]) for (const cz of [-d / 2, d / 2]) B.box(h.x + cx, 0.45, h.z + cz, 0.2, ht - 0.45, 0.2, trim);
    B.box(h.x, ht - 0.05, h.z, w + 1.3, 0.22, d + 1.3, trim);
    as(B, SURF.shingle, () => B.add(GEO.pyr, h.x, ht + 0.12, h.z, (w + 1.3) / Math.SQRT2, 2.4, (d + 1.3) / Math.SQRT2, h.roof));
    as(B, SURF.brick, () => B.box(h.x + w / 4, ht + 0.6, h.z - s * 1.2, 0.8, 2.0, 0.8, 0xb5651d));
    B.box(h.x + w / 4, ht + 2.6, h.z - s * 1.2, 0.95, 0.12, 0.95, 0x6c757d);
    // front door: frame, panel door, knob
    B.box(h.x, 0.3, fz + s * 0.04, 1.6, 2.35, 0.1, trim);
    as(B, SURF.wood, () => B.box(h.x, 0.32, fz + s * 0.08, 1.25, 2.1, 0.1, 0x8b5a2b));
    B.box(h.x + 0.42, 1.3, fz + s * 0.16, 0.1, 0.1, 0.08, 0xffd166);
  }
  // a porch roof on two posts (home.js has the home house's, so it drops away with the front wall); two steps
  if (!own) {
    B.box(h.x, 2.6, fz + s * 0.9, 2.8, 0.12, 1.9, trim);
    as(B, SURF.shingle, () => B.add(GEO.box, h.x, 2.7, fz + s * 0.85, 3.0, 0.1, 2.1, h.roof, 0, s * 0.12));
    for (const px of [-1.25, 1.25]) B.add(GEO.cyl8, h.x + px, 0.3, fz + s * 1.7, 0.09, 2.3, 0.09, trim);
  }
  as(B, SURF.concrete, () => { B.box(h.x, 0, fz + s * 0.95, 2.8, 0.3, 1.9, 0xe9ecef); B.box(h.x, 0, fz + s * 2.1, 1.8, 0.15, 0.5, 0xe9ecef); });
  // windows: shutters on the front, a window box with flowers under the front ground-floor ones
  for (const z of [fz, bz]) {
    const sg = z === fz ? s : -s;
    for (const dx of [-w / 2 + 1.8, w / 2 - 1.8]) {
      if (!own) windowAt(B, h.x + dx, 1.25, z, 1.4, 1.2, [0, sg], z === fz ? shutter : undefined);
      if (z === fz) {
        as(B, SURF.wood, () => B.box(h.x + dx, 0.82, z + sg * 0.22, 1.5, 0.28, 0.3, shutter));
        for(let k=0;k<5;k++)blossom(B,h.x+dx-.6+k*.3,1.09,z+sg*.22,[0xff6293,0xffdc42,0xffffff,0xc77dff,0xff8725][Math.abs(k+Math.round(h.x))%5],.131);
      }
    }
  }
  // the sides get a window each
  if (!own) for (const sx of [-1, 1]) windowAt(B, h.x + sx * w / 2, 1.25, h.z, 1.2, 1.1, [sx, 0]);
  if (h.big && !own) for (const dx of [-w / 2 + 1.8, w / 2 - 1.8]) windowAt(B, h.x + dx, 3.0, fz, 1.2, 0.95, [0, s], shutter);
  as(B, SURF.paver, () => B.flat(h.x, h.z + s * 5.25, 1.4, 3.5, 0xd8c7a0, 0.03));
  bush(B, h.x - 2.7, fz + s * 0.9, 1, 0x52b788); bush(B, h.x - 3.6, fz + s * 0.9, 0.8, 0x74c69d);
  bush(B, h.x + 2.9, fz + s * 0.9, 0.9, 0x40916c);
  // mailbox
  as(B, SURF.wood, () => B.add(GEO.box, h.x - 1.4, 0, h.z + s * 6.6, 0.1, 1, 0.1, C.wood));
  B.box(h.x - 1.4, 1, h.z + s * 6.6, 0.35, 0.3, 0.55, h.roof);
  B.add(GEO.cyl, h.x - 1.4, 1.3, h.z + s * 6.6 - 0.275, 0.175, 0.55, 0.175, h.roof, 0, Math.PI / 2);
  B.box(h.x - 1.2, 1.1, h.z + s * 6.75, 0.04, 0.3, 0.06, 0xe63946);
  tree(B, h.x + 2.6, h.z - s * 5.6, 0.9);
  if (!own) box(h.x, h.z, w, d);   // (home.js gives the home house wall colliders with the doorway open)
  garage(B, h);
}

// 2026-12-09: a one-car garage beside the house (town.js yard()), door rolled up, an empty concrete floor inside
// (the tidy-the-garage job fills it), a driveway out to the sidewalk. Colliders: the back and the two side walls.
function garage(B, h) {
  const Y = yard(h), { s, gx, gz, gw, gd, gh, gfz, walk } = Y, t = 0.18;
  as(B, SURF.siding, () => {
    B.box(gx, 0, gz - s * (gd / 2 - t / 2), gw, gh, t, h.wall);                                  // back wall
    for (const sx of [-1, 1]) B.box(gx + sx * (gw / 2 - t / 2), 0, gz, t, gh, gd, h.wall);         // side walls
  });
  // the roof, eave and rolled-up door are their own piece: the tidy-the-garage job lifts them off so you can see the
  // shelf at the back and where each thing goes (user, 2026-12-10: "difficult to see where I was putting on the shelf")
  const T = new Batch();
  T.box(gx, gh, gz, gw + 0.4, 0.2, gd + 0.4, 0xffffff);                                            // eave
  as(T, SURF.shingle, () => T.box(gx, gh + 0.2, gz, gw + 0.3, 0.25, gd + 0.3, h.roof));
  T.box(gx, gh - 0.55, gfz - s * 0.12, gw - t * 2, 0.5, 0.12, 0xf1f3f5);                            // rolled-up door
  T.box(gx, gh - 0.62, gfz + s * 0.02, gw, 0.12, 0.08, 0xffffff);                                  // header trim
  const top = T.build(vcMat()); world.scene.add(top); world.garageTops[h.id] = top;
  as(B, SURF.concrete, () => {
    B.flat(gx, gz, gw - t * 2, gd - t, 0xced4da, 0.04);                                            // floor
    B.flat(gx, (gfz + walk) / 2, gw, Math.abs(walk - gfz) + 0.1, 0xdee2e6, 0.035);                 // driveway
  });
  for (const sx of [-1, 1]) box(gx + sx * (gw / 2 - t / 2), gz, t + 0.1, gd);
  box(gx, gz - s * (gd / 2 - t / 2), gw, t + 0.1);
  // the name plate sits on top of the mailbox (it used to float just in front of it)
  sign(h.big ? "HOME" : h.name, h.big ? 2.2 : 2.6, 0.55, "#ffffff", "#3d405b", h.x - 1.4, 1.62, h.z + s * 6.6, FACE[h.face]).scale.set(0.42, 0.42, 0.42);
}

function square(B) {
  as(B, SURF.paver, () => {
    B.flat(0, 0, 28, 28, C.plaza, 0.03);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if ((i + j) % 2 === 0) B.flat(i * 3.6, j * 3.6, 3.4, 3.4, C.plaza2, 0.04);
  });
  B.as(SURF.stone);
  shop(B, 0, -10, 14, 6, 5, 0xfff3d6, 0x2a9d8f, "s", "CORNER MARKET", "Lemons · Cups · Wagons");
  shop(B, -10, 0, 10, 6, 4.5, 0xffe5ec, 0xf15bb5, "e", "TOY SWAP", "We buy toys!");
  shop(B, 10, 0, 10, 6, 4.5, 0xe0fbfc, 0x3a86ff, "w", "CARDS & GAMES", "Cards · Comics · Games");
  // fountain
  B.add(GEO.cyl, 0, 0, 3, 2.8, 0.6, 2.8, C.stone);
  as(B, SURF.water, () => B.add(GEO.cyl, 0, 0.45, 3, 2.45, 0.2, 2.45, C.water));
  B.add(GEO.cyl, 0, 0, 3, 0.4, 1.9, 0.4, C.stone);
  B.add(GEO.cyl, 0, 1.8, 3, 1.1, 0.25, 1.1, C.stone);
  B.add(GEO.cone, 0, 2.05, 3, 0.5, 0.7, 0.5, 0x90e0ef);
  circ(0, 3, 3);
  for (const [x, z] of [[-11, -12], [11, -12], [-11, 11], [11, 11]]) { B.add(GEO.box, x, 0, z, 2, 0.6, 2, 0xc9ada7); tree(B, x, z, 0.8); box(x, z, 2, 2); }
  B.as(SURF.paint);
  bench(B, -5, 9, 0); bench(B, 5, 9, 0);
  for (const x of [-6, 6]) for (const z of [-6, 6]) lamp(B, x, z, Math.atan2(z, -x));
  bin(B, -7.5, 9.5, 0x3a86ff); bin(B, 7.5, 9.5, 0x3a86ff);
}

function park(B, dyn) {
  const cx = 0, cz = -40;
  as(B, SURF.sand, () => { B.flat(cx, cz, 3, 28, C.path, 0.03); B.flat(cx, cz, 28, 3, C.path, 0.03); });
  // pond (stone rim, rushes) + ducks
  as(B, SURF.stone, () => B.add(GEO.cyl, -7, -0.02, -46, 4.8, 0.12, 3.6, 0x9c8f7a));
  as(B, SURF.water, () => B.add(GEO.cyl, -7, 0.02, -46, 4.4, 0.12, 3.2, C.water));
  for (let k = 0; k < 9; k++) { const a = k * 0.7 + 0.4; B.add(GEO.cyl6, -7 + Math.cos(a) * 4.5, 0, -46 + Math.sin(a) * 3.4, 0.03, 0.7 + (k % 3) * 0.2, 0.03, 0x6a994e); }
  for (const a of [0.6, 2.6, 4.4]) B.add(GEO.cyl, -7 + Math.cos(a) * 2.4, 0.15, -46 + Math.sin(a) * 1.6, 0.4, 0.02, 0.4, 0x52b788);   // lily pads
  // (the ducks are their own animated models now: ducks.js)
  circ(-7, -46, 4.2);
  // playground: playground.js builds it (every ride works); this is its sand
  as(B, SURF.sand, () => B.flat((SAND.x0 + SAND.x1) / 2, (SAND.z0 + SAND.z1) / 2, SAND.x1 - SAND.x0, SAND.z1 - SAND.z0, 0xf4d58d, 0.035));
  for (const [x, z] of [[-12, -30], [-12, -52], [12, -30], [13.6, -54.2], [-3, -32], [4, -33], [-13, -40], [13, -40], [-3, -53]]) tree(B, x, z, 1.1);
  bench(B, -3, -36, 0); bench(B, 1.3, -47, Math.PI / 2);
  for (const [x, z] of [[-4, -38], [4, -38]]) { B.add(GEO.cyl, x, 0, z, 1.3, 0.35, 1.3, 0x8d6e63); for (let k = 0; k < 6; k++) B.add(GEO.ball, x + Math.cos(k) * 0.8, 0.45, z + Math.sin(k) * 0.8, 0.25, 0.25, 0.25, [0xff006e, 0xffbe0b, 0xfb5607, 0x8338ec][k % 4]); circ(x, z, 1.3); }
  sign("SUNNY HOLLOW PARK", 4, 0.8, "#2a9d8f", "#fff", cx - 4, 1.6, -25.4, 0, null, { posts: true });
  // gift: big slide
  dyn.slide = new THREE.Group();
  buildBigSlide(dyn.slide);
  dyn.slide.userData.col = { x0: 7.5, x1: 14.6, z0: -36, z1: -34, off: true };
  world.colliders.push(dyn.slide.userData.col);
}

function pool(B) {
  const cx = 40, cz = -40;
  as(B, SURF.concrete, () => { B.flat(cx, -40, 28, 22, 0xf1faee, 0.04); B.add(GEO.box, cx, 0, -41, 17, 0.3, 10, 0xffffff); });
  as(B, SURF.water, () => B.flat(cx, -41, 16, 9, 0x48cae4, 0.32));
  for (let k = -2; k <= 2; k++) B.flat(cx + k * 3, -41, 0.12, 9, 0x90e0ef, 0.33);
  // ladders at the ends + a diving board
  for (const x of [cx - 7.6, cx + 7.6]) for (const dz of [-0.4, 0.4]) B.add(GEO.cyl8, x, 0.3, -36.6 + dz, 0.04, 0.9, 0.04, 0xced4da);
  B.box(cx, 0.3, -46.5, 1.0, 0.5, 1.2, 0x8d99ae); B.add(GEO.box, cx, 0.8, -45.2, 0.7, 0.08, 2.6, 0x3a86ff);
  box(cx, -41, 17, 10);
  // pool house
  B.box(cx, 0, -53, 16, 3.6, 4, 0x8ecae6); B.box(cx, 3.6, -53, 16.4, 0.4, 4.4, 0x219ebc); box(cx, -53, 16, 4);
  sign("SUNNY POOL", 5, 1, "#219ebc", "#fff", cx, 2.6, -50.95, 0);
  // loungers + umbrellas
  for (const x of [30, 33, 47, 50]) {
    B.box(x, 0.3, -48, 1, 0.12, 2.2, 0xffffff); B.add(GEO.box, x, 0.3, -48.9, 1, 0.12, 0.8, 0xffffff, 0, -0.5);
    B.add(GEO.cyl6, x + 1.2, 0, -48, 0.05, 2.4, 0.05, C.white); B.add(GEO.cone, x + 1.2, 2.2, -48, 1.4, 0.6, 1.4, x < 40 ? 0xff006e : 0xffbe0b);
    box(x, -48, 1.2, 2.6);
  }
  // fence with a gate on the south side
  fence(B, 26.5, -51, 26.5, -29.5, 0x8ecae6); fence(B, 53.5, -51, 53.5, -29.5, 0x8ecae6);
  fence(B, 26.5, -29.5, 37, -29.5, 0x8ecae6); fence(B, 43, -29.5, 53.5, -29.5, 0x8ecae6);
  pine(B, 25, -55); pine(B, 55, -55); tree(B, 25, -26); tree(B, 55, -26);
}

function field(B, dyn) {
  const cx = 40, cz = 40;
  as(B, SURF.grass, () => B.flat(cx, cz, 28, 28, C.grass2, 0.02));
  as(B, SURF.sand, () => B.add(GEO.box, 46, 0, 46, 11, 0.04, 11, 0xd4a373, Math.PI / 4));
  for (const [x, z] of [[46, 38.5], [53.5, 46], [46, 53.5], [38.5, 46]]) B.box(x, 0.04, z, 0.7, 0.08, 0.7, 0xffffff);
  // bleachers
  for (let k = 0; k < 3; k++) B.box(31, k * 0.5, 47 + k * 0.9, 1.0, 0.5, 8, 0x8d99ae);
  for (let k = 0; k < 3; k++) B.box(30 + k * 0.9, 0, 47, 0.9, 0.5 * (k + 1), 8, 0xadb5bd);
  box(31, 47, 3, 8);
  // backstop
  fence(B, 52, 55, 55, 52, 0x6c757d, 3);
  // sports shack
  B.box(27, 0, 34, 6, 3, 4, 0xffd166); B.box(27, 3, 34, 6.6, 0.3, 4.6, 0x06d6a0); box(27, 34, 6, 4);
  // 2026-12-12: a real front door (the shack is walk-in, visits.js DOORS.sports), with a window either side
  as(B, SURF.wood, () => B.box(27, 0, 31.94, 1.5, 2.05, 0.14, 0x7a4b2a));
  B.box(27, 1.05, 31.86, 0.8, 0.7, 0.04, 0xa8dadc); B.box(27.45, 0.95, 31.84, 0.06, 0.18, 0.06, 0xffd166);
  for (const dx of [-2, 2]) { B.box(27 + dx, 1.0, 31.95, 1.3, 1.0, 0.1, 0xffffff); as(B, SURF.glass, () => B.box(27 + dx, 1.07, 31.9, 1.15, 0.86, 0.06, 0x9fd3f0)); }
  sign("SPORTS SWAP", 4.4, 0.7, "#06d6a0", "#fff", 27, 2.55, 31.95, Math.PI);
  // skate ramp: two ramps + a deck
  B.add(GEO.wedge, 50, 0, 35, 4, 1.6, 4, 0xadb5bd, Math.PI);
  B.add(GEO.wedge, 56, 0, 35, 4, 1.6, 4, 0xadb5bd, 0);
  B.box(53, 0, 35, 2, 1.6, 4, 0x8d99ae);
  for (let k = 0; k < 7; k++) B.box(53, 1.6, 33.2 + k * 0.6, 2, 0.05, 0.08, 0xff006e);
  box(53, 35, 10, 4);
  sign("SKATE SPOT", 3, 0.7, "#ff006e", "#fff", 53, 2.3, 32.9, Math.PI);
  tree(B, 26, 54); tree(B, 34, 55); pine(B, 55, 26);
}

function southBlock(B, dyn) {
  // flea market lot (stalls only on weekends)
  as(B, SURF.asphalt, () => B.flat(-6, 40, 18, 24, 0xa9adb3, 0.035));
  for (const x of [-11, -6, -1]) B.flat(x + 2.5, 40, 0.12, 22, 0xf8f9fa, 0.045);   // parking lines
  sign("FLEA MARKET", 3.6, 0.9, "#f77f00", "#fff", -12, 1.7, 27.5, Math.PI, "Weekends!", { posts: true });
  dyn.flea = new THREE.Group();
  {
    const g = new Batch();
    const cols = [0xff006e, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x06d6a0, 0xfb5607];
    let i = 0;
    for (const x of [-11, -6, -1]) for (const z of [34, 44]) {
      for (const dx of [-1.6, 1.6]) for (const dz of [-1.4, 1.4]) g.add(GEO.cyl6, x + dx, 0, z + dz, 0.06, 2.4, 0.06, 0xffffff);
      g.add(GEO.pyr, x, 2.4, z, 2.6, 0.9, 2.3, cols[i++ % cols.length]);
      g.box(x, 0.75, z - 0.6, 2.8, 0.1, 1, 0xf8edeb);
      for (let k = 0; k < 4; k++) g.box(x - 1 + k * 0.65, 0.85, z - 0.6, 0.35, 0.3 + (k % 2) * 0.2, 0.35, cols[(i + k) % cols.length]);
    }
    dyn.flea.add(g.build(vcMat()));
  }
  dyn.fleaCols = [];
  for (const x of [-11, -6, -1]) for (const z of [34, 44]) { const c = { x0: x - 1.6, x1: x + 1.6, z0: z - 1.2, z1: z, off: true }; world.colliders.push(c); dyn.fleaCols.push(c); }
  // antiques
  shop(B, 9, 38, 10, 7, 4.5, 0xe9d8fd, 0x7209b7, "n", "MISS RUBY'S", "Antiques & old treasures");
  tree(B, 14, 52); tree(B, 3, 52); bush(B, 15, 28); bush(B, 4, 28);
}

function westSouth(B, dyn) {
  // shelter
  B.box(-48, 0, 36, 12, 4, 7, 0xffddd2); B.add(GEO.pyr, -48, 4, 36, 9.2, 1.6, 5.6, 0xe76f51); box(-48, 36, 12, 7);
  B.box(-48, 0, 32.45, 1.6, 2.4, 0.15, 0x7a4b2a);
  for (const dx of [-3.5, 3.5]) B.box(-48 + dx, 1, 32.45, 2, 1.4, 0.12, 0xbde0fe);
  sign("HAPPY PAWS", 5, 0.9, "#e76f51", "#fff", -48, 3.4, 32.4, Math.PI, "Animal Shelter");
  fence(B, -54, 41, -54, 54, 0xd4a373); fence(B, -42, 41, -42, 54, 0xd4a373); fence(B, -54, 54, -42, 54, 0xd4a373);
  B.flat(-48, 47.5, 12, 13, 0xb5e48c, 0.03);
  for(const x of [-51.5,-44.5]){
    B.box(x,.79,32.18,2.4,.25,.39,0x368782);
    for(let k=0;k<7;k++)blossom(B,x-.93+.31*k,1.02,32.16,k%2?0xffc341:0xf37077,.14);
    for(let i=0;i<9;i++)B.add(GEO.box,x-1.12+i*.28,2.46,32.22,.277,.09,.78,i%2?0xfff5cd:0xe36c50,0,-.22);
  }
  for(const x of [-34,-26])for(const z of [36,42,48]){
    for(const s of [-1,1])for(const t of [-1,1])B.box(x+s*1.93,0,z+t*1.15,.21,.66,.21,0xc69058);
    for(const y of [.173,.347])B.box(x,y,z-1.208,3.88,.021,.026,0x482e21);
    for(let k=0;k<5;k++){
      const px=x-1.43+k*.717,pz=z+.797,py=1.52+.35*Math.cos(k*7+z);
      B.add(GEO.cyl6,px,.52,pz,.034,py-.52,.034,0x43834c);
      for(const s of [-1,1])B.add(GEO.ico1,px+.125*s,py-.36+.11*s,pz,.218,.081,.123,0x689f38,0,0,.46*s);
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        B.add(GEO.ico,px+Math.cos(a)*.196,py+Math.sin(a)*.196,pz,.135,.071,.057,j%2?0xffb31d:0xffd946,0,0,a);
      }
      B.add(GEO.ball,px,py,pz,.153,.153,.091,0x793e1b);
    }
  }
  // garden
  fence(B, -37, 31, -37, 53, 0x6a994e, 0.7); fence(B, -23, 31, -23, 53, 0x6a994e, 0.7); fence(B, -37, 53, -23, 53, 0x6a994e, 0.7);
  fence(B, -37, 31, -32, 31, 0x6a994e, 0.7); fence(B, -28, 31, -23, 31, 0x6a994e, 0.7);
  for (const x of [-34, -26]) for (const z of [36, 42, 48]) { B.box(x, 0, z, 4, 0.5, 2.4, 0x7f5539); B.flat(x, z, 3.6, 2, 0x6b4226, 0.52); for (let k = 0; k < 4; k++) bush(B, x - 1.4 + k * 0.95, z, 0.45, 0x2d6a4f); box(x, z, 4, 2.4); }
  B.add(GEO.cyl6, -30, 0, 45, 0.08, 2.2, 0.08, C.wood); B.box(-30, 1.5, 45, 1.6, 0.12, 0.12, C.wood); B.add(GEO.ball, -30, 2.3, 45, 0.3, 0.3, 0.3, 0xffd166); B.add(GEO.cone, -30, 2.5, 45, 0.45, 0.4, 0.45, 0xbc6c25);
  sign("COMMUNITY GARDEN", 4, 0.8, "#6a994e", "#fff", -30, 1.6, 30.6, Math.PI, null, { posts: true });
  // gifts
  const mk = (fn) => { const g = new Batch(); fn(g); const grp = new THREE.Group(); grp.add(g.build(vcMat())); grp.visible = false; return grp; };
  dyn.dogbeds = mk((g) => { for (const x of [-51, -48, -45]) { g.add(GEO.cyl, x, 0, 50, 0.9, 0.3, 0.7, 0xe63946); g.add(GEO.cyl, x, 0.12, 50, 0.7, 0.2, 0.5, 0xffe5ec); } });
  dyn.cattower = mk((g) => { g.box(-41, 0, 33.5, 1.2, 0.2, 1.2, 0xa98467); g.add(GEO.cyl, -41, 0, 33.5, 0.15, 2.6, 0.15, 0xd6ccc2); g.box(-41, 1.2, 33.5, 1, 0.12, 1, 0xa98467); g.box(-41, 2.5, 33.5, 1, 0.12, 1, 0xa98467); g.add(GEO.ball,-41,2.84,33.5,.362,.216,.256,0xad764e);
    g.add(GEO.ball,-41,3.105,33.68,.204,.187,.18,0xcf9165);
    for(const s of [-1,1]){
      g.add(GEO.cone,-41+s*.115,3.208,33.68,.084,.167,.08,0xad764e);
      g.add(GEO.ball,-41+s*.078,3.123,33.837,.023,.032,.02,0x282535);
      g.add(GEO.ball,-41+s*.128,2.688,33.702,.079,.062,.126,0xffdbb3);
    }
    g.add(GEO.ball,-41,3.063,33.858,.034,.026,.022,0x9e5554);
    g.add(GEO.ball,-40.68,2.97,33.49,.068,.29,.071,0x8d5834,0,0,-.38); });
  dyn.dogpark = mk((g) => { for (const z of [44, 47]) { g.add(GEO.cyl6, -50, 0, z, 0.06, 0.8, 0.06, 0x3a86ff); g.add(GEO.cyl6, -46, 0, z, 0.06, 0.8, 0.06, 0x3a86ff); g.box(-48, 0.8, z, 4.1, 0.1, 0.1, 0xffbe0b); } g.add(GEO.ball, -45, 0.2, 51, 0.2, 0.2, 0.2, 0xff006e); g.add(GEO.ball, -51, 0.2, 45, 0.2, 0.2, 0.2, 0x8ac926); });
  dyn.veggies = mk((g) => { for (const x of [-34, -26]) for (const z of [36, 42, 48]) for (let k = 0; k < 4; k++) g.add(GEO.ball, x - 1.4 + k * 0.95, 0.75, z + 0.2, 0.22, 0.22, 0.22, [0xf3722c, 0xe63946, 0xf9c74f, 0x90be6d][(k + z) % 4]); });
}

function blossom(b,x,y,z,c,r){
  b.add(GEO.cyl6,x,y,z,.012,r*1.43,.012,0x527a32);
  for(const s of [-1,1])b.add(GEO.ico,x+s*r*.39,y+r*.7,z,r*.57,r*.2,r*.26,0x489245,0,0,s*.55);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    b.add(GEO.ico,x+Math.sin(a)*r*.59,y+r*1.42,z+Math.cos(a)*r*.59,r*.326,r*.26,r*.55,c,a,-.34);
  }
  b.add(GEO.ico,x,y+r*1.56,z,r*.41,r*.28,r*.41,0xffbd29);
}
function flowerBeds(dyn) {
  const g = new Batch();
  const spots = [[-10, -29], [12, -29], [55, -35], [-26, -26], [-53.5, -26.5], [-26, -12], [-26, 12], [26, -12], [26, 12], [16, 27], [-40, 28], [54, -12]];
  for(const [x,z] of spots){
    g.add(GEO.cyl,x,0,z,1.09,.314,1.09,0xa65d41);
    g.add(GEO.cyl,x,.265,z,1.148,.098,1.148,0xe59269);
    g.add(GEO.cyl,x,.35,z,1.024,.031,1.024,0x573727);
    for(let k=0;k<10;k++)blossom(g,x+Math.cos(k*.628)*.77,.38,z+Math.sin(k*.628)*.77,
      [0xff5583,0xffcc28,0xfff2d8,0xa18afa,0xf36640][k%5],.19);
    blossom(g,x,.38,z,0xffbe32,.354);
  }
  dyn.flowers = new THREE.Group(); dyn.flowers.add(g.build(vcMat())); dyn.flowers.visible = false;
}

function outskirts(B) {
  // grass beyond the roads, hills, trees
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 150; i++) {
    const a = rnd() * Math.PI * 2, r = 72 + rnd() * 45;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 67 && Math.abs(z) < 67) continue;
    if (cul(x, z, 3)) continue;   // (not on the cul-de-sacs' streets, yards or houses)
    if (rnd() < 0.5) tree(B, x, z, 1 + rnd() * 0.6, false); else pine(B, x, z, 1.2 + rnd() * 0.8);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 150;
    as(B, SURF.grass, () => B.add(GEO.ball, Math.cos(a) * r, -14, Math.sin(a) * r, 46, 30, 46, i % 2 ? 0x74c69d : 0x95d5b2));
  }
  // block corners + street trees
  for (const cx of [-40, 40]) for (const cz of [-40, 0]) { if (cx === 40 && cz === -40) continue; tree(B, cx - 12.5, cz - 1.5, 0.75); tree(B, cx + 12.5, cz + 1.5, 0.75); }
  sign("Welcome to SUNNY HOLLOW", 6, 1.2, "#ffb703", "#3d405b", -66.5, 2, -50, Math.PI / 2, null, { posts: true, postR: 0.1 });   // (2026-12-12: moved off Maple Court's corner)
  culDeSacs(B);
  // (the parked cars are Meshy vehicles now: streets.js)
}

// 2026-12-12: the two cul-de-sacs (town.js CULS): a street out from the ring road, sidewalks both sides, a round
// turnaround at the end with a planted island, a street sign at the corner, trees round the bulb
function culDeSacs(B) {
  for (const c of CULS) {
    const len = Math.abs(c.x1 - c.x0) + 6, mx = (c.x0 + c.x1) / 2 - c.dir * 3;
    as(B, SURF.concrete, () => {
      for (const sd of [-1, 1]) { B.flat(mx, c.z + sd * 5, len, 2, C.walk, 0.08); B.flat(mx, c.z + sd * 6.1, len, 0.22, 0xc9c3b5, 0.14); }
      B.add(GEO.cyl, c.bulb.x, 0, c.bulb.z, c.bulb.r + 2, 0.08, c.bulb.r + 2, C.walk);
    });
    as(B, SURF.asphalt, () => {
      B.flat(mx, c.z, len, 8, C.road, 0.05);
      B.add(GEO.cyl, c.bulb.x, 0, c.bulb.z, c.bulb.r, 0.09, c.bulb.r, C.road);
    });
    // centre dashes down the street
    for (let x = Math.min(c.x0, c.x1) + 2; x < Math.max(c.x0, c.x1) - 1; x += 4) B.flat(x, c.z, 2, 0.25, C.mark, 0.11);
    // the island in the bulb: grass, a kerb, a tree
    as(B, SURF.grass, () => B.add(GEO.cyl, c.bulb.x, 0, c.bulb.z, 3, 0.18, 3, 0x74c69d));
    B.add(GEO.cyl, c.bulb.x, 0, c.bulb.z, 3.2, 0.14, 3.2, 0xc9c3b5);
    tree(B, c.bulb.x, c.bulb.z, 0.9);
    circ(c.bulb.x, c.bulb.z, 3.2);
    // trees round the far side of the bulb, and lamps
    for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) { const ang = (c.dir > 0 ? 0 : Math.PI) + a; tree(B, c.bulb.x + Math.cos(ang) * (c.bulb.r + 5), c.bulb.z + Math.sin(ang) * (c.bulb.r + 5), 0.8); }
    lamp(B, c.x1 - (c.dir > 0 ? 0 : 30) + 2, c.z + 6.2, Math.PI);
    lamp(B, c.x0 + (c.dir > 0 ? 30 : 0) - 2, c.z - 6.2, 0);
    // the street sign at the corner with the ring road
    const corner = c.dir < 0 ? c.x1 + 1 : c.x0 - 1;
    sign(c.name, 4.2, 0.9, "#2d6a4f", "#ffffff", corner, 2.4, c.z + 6.6, c.dir < 0 ? Math.PI / 2 : -Math.PI / 2, null, { posts: true, postR: 0.07 });
  }
}

// ---------------------------------------------------------------- dynamic bits
function saleTables(dyn) {
  dyn.sales = {};
  for (const h of HOUSES) {
    if (h.id === "home") continue;
    const g = new Batch();
    g.box(h.sx, 0.72, h.sz, 2.4, 0.08, 1, 0xffffff);
    for (const a of [-1.1, 1.1]) for (const b of [-0.4, 0.4]) g.box(h.sx + a, 0, h.sz + b, 0.08, 0.72, 0.08, 0x8d99ae);
    const grp = new THREE.Group(); grp.add(g.build(vcMat()));
    // little boxes standing in for the items (recoloured per sale)
    grp.userData.items = [];
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(GEO.box, new THREE.MeshLambertMaterial({ color: 0xffffff }));
      m.position.set(h.sx - 0.96 + k * 0.48, 0.8, h.sz); m.scale.set(0.34, 0.3, 0.34);
      grp.add(m); grp.userData.items.push(m);
    }
    grp.visible = false;
    const col = { x0: h.sx - 1.3, x1: h.sx + 1.3, z0: h.sz - 0.55, z1: h.sz + 0.55, off: true };
    world.colliders.push(col); grp.userData.col = col;
    dyn.sales[h.id] = grp;
  }
}
function stands(dyn) {
  dyn.stands = {};
  for (const id in SPOTS) {
    const sp = SPOTS[id]; if (!sp.stand) continue;
    const g = new Batch();
    // the kid stands at sp; the counter is 1.3 m in front (toward +z for spots north of a road, flipped otherwise)
    const dir = sp.dir;               // +1: the road (and customers) are toward +z
    const cz = sp.z + dir * 1.3;
    g.box(sp.x, 1.05, cz, 2.4, 0.08, 1.1, 0xf8f9fa);
    for (const a of [-1, 1]) g.box(sp.x + a * 1.05, 1.05, cz - dir * 0.4, 0.08, 1.3, 0.08, 0xffffff);
    // 2026-12-12: two looks on the one counter: lemonade (yellow stripes, a lemon jug, paper cups) and, on rainy days,
    // hot cocoa (brown + cream stripes, a steaming pot, mugs, its own sign) (showStand's drink)
    const lem = new Batch(), coc = new Batch();
    lem.box(sp.x, 0, cz, 2.2, 1.05, 0.9, 0xfff3b0);
    for (let k = 0; k < 4; k++) lem.box(sp.x - 0.83 + k * 0.55, 0.05, cz + dir * 0.46, 0.5, 0.95, 0.02, k % 2 ? 0xffd60a : 0xffffff);
    lem.add(GEO.cyl, sp.x - 0.5, 1.13, cz, 0.22, 0.45, 0.22, 0xfff176);
    for (let k = 0; k < 3; k++) lem.add(GEO.cyl, sp.x + 0.2 + k * 0.28, 1.13, cz, 0.09, 0.2, 0.09, 0xffffff);
    coc.box(sp.x, 0, cz, 2.2, 1.05, 0.9, 0xf1dcc0);
    for (let k = 0; k < 4; k++) coc.box(sp.x - 0.83 + k * 0.55, 0.05, cz + dir * 0.46, 0.5, 0.95, 0.02, k % 2 ? 0x7b4a2d : 0xfff4e0);
    coc.add(GEO.cyl, sp.x - 0.5, 1.13, cz, 0.27, 0.36, 0.27, 0xb23a2f);           // the pot
    coc.add(GEO.cyl, sp.x - 0.5, 1.49, cz, 0.29, 0.04, 0.29, 0x8f2d24);           // its rim
    coc.add(GEO.cyl, sp.x - 0.5, 1.47, cz, 0.24, 0.03, 0.24, 0x5a3022);           // cocoa inside
    for (let k = 0; k < 3; k++) coc.add(GEO.ball, sp.x - 0.5 + (k - 1) * 0.09, 1.66 + k * 0.13, cz, 0.1 + k * 0.03, 0.1 + k * 0.03, 0.1 + k * 0.03, 0xf7f7f7);   // steam
    for (let k = 0; k < 3; k++) {
      const mx = sp.x + 0.2 + k * 0.28, mc = [0xe63946, 0x3a86ff, 0x8ac926][k];
      coc.add(GEO.cyl, mx, 1.13, cz, 0.085, 0.17, 0.085, mc);
      coc.box(mx + 0.1, 1.16, cz, 0.03, 0.1, 0.03, mc);                             // handle
      coc.add(GEO.cyl, mx, 1.29, cz, 0.07, 0.012, 0.07, 0x5a3022);
    }
    const grp = new THREE.Group(); grp.add(g.build(vcMat()));
    const lemG = new THREE.Group(), cocG = new THREE.Group(); grp.add(lemG, cocG);
    lemG.add(lem.build(vcMat())); cocG.add(coc.build(vcMat())); cocG.visible = false;
    // the LEMONADE board is the sign itself now (a flat label 1 cm off a yellow box used to flicker against it)
    const s = sign("LEMONADE", 2.02, 0.42, "#ffd60a", "#e63946", sp.x, 2.52, cz - dir * 0.4, dir > 0 ? 0 : Math.PI, null, { rim: "#ffffff" });
    world.scene.remove(s); lemG.add(s);
    const s2 = sign("HOT COCOA", 2.02, 0.42, "#7b4a2d", "#fff4e0", sp.x, 2.52, cz - dir * 0.4, dir > 0 ? 0 : Math.PI, null, { rim: "#ffffff" });
    world.scene.remove(s2); cocG.add(s2);
    grp.userData.looks = { lemonade: lemG, cocoa: cocG };
    // umbrella + sign (upgrades)
    const um = new Batch(); um.add(GEO.cyl, sp.x + 1.4, 0, cz, 0.05, 2.6, 0.05, 0xffffff); um.add(GEO.cone, sp.x + 1.4, 2.4, cz, 1.6, 0.7, 1.6, 0xff006e);
    grp.userData.umbrella = um.build(vcMat()); grp.add(grp.userData.umbrella);
    // the Sign upgrade: a real two-post board by the road (was a blank pink box on a stick)
    const sg = sign("ICE COLD", 1.1, 0.75, "#ff006e", "#ffffff", sp.x - 1.95, 0.95, cz + dir * 0.5, dir > 0 ? 0 : Math.PI, "LEMONADE", { posts: true, postR: 0.045 });
    world.scene.remove(sg); grp.add(sg);
    const sg2 = sign("NICE & WARM", 1.1, 0.75, "#7b4a2d", "#ffffff", sp.x - 1.95, 0.95, cz + dir * 0.5, dir > 0 ? 0 : Math.PI, "HOT COCOA", { posts: true, postR: 0.045 });
    world.scene.remove(sg2); grp.add(sg2);
    grp.userData.sign = sg; grp.userData.signs = { lemonade: sg, cocoa: sg2 };
    grp.userData.counter = { x: sp.x, z: cz, dir };
    grp.visible = false;
    const col = { x0: sp.x - 1.15, x1: sp.x + 1.15, z0: cz - 0.5, z1: cz + 0.5, off: true };
    world.colliders.push(col); grp.userData.col = col;
    dyn.stands[sp.stand] = grp;
  }
}
function dreamsDyn(dyn) {
  // treehouse in the home back yard (2026-12-10: built out with a ladder to climb and a detailed inside, treehouse.js)
  const th = buildTreehouse();
  dyn.treehouse = th.group; dyn.treehouse.visible = false;
  dyn.treehouseRoof = th.roof; dyn.treehouseGlow = th.glow;
  dyn.treehouseCols = th.colliders; for (const c of th.colliders) world.colliders.push(c);
  // art studio: a little shed with a paint splash roof next to home
  const a = new Batch();
  a.box(-40, 0, -42.5, 3, 2.4, 2.6, 0xffffff); a.add(GEO.pyr, -40, 2.4, -42.5, 2.4, 1, 2.1, 0x9d4edd);
  for (let k = 0; k < 5; k++) a.add(GEO.ball, -41.2 + k * 0.6, 1.2 + (k % 2) * 0.5, -41.18, 0.22, 0.22, 0.05, [0xff006e, 0xffbe0b, 0x3a86ff, 0x8ac926, 0xfb5607][k]);
  dyn.studio = new THREE.Group(); dyn.studio.add(a.build(vcMat())); dyn.studio.visible = false;
  dyn.studioCol = { x0: -41.5, x1: -38.5, z0: -43.8, z1: -41.2, off: true }; world.colliders.push(dyn.studioCol);
}

// ---------------------------------------------------------------- markers over places
export function marker(id, emoji, x, y, z, ring) {
  const s = bubbleSprite(emoji, ring);
  s.position.set(x, y, z); s.userData.baseY = y;
  world.scene.add(s);
  world.markers[id] = s;
  return s;
}

// ---------------------------------------------------------------- sky + weather
// [zenith, horizon] per time of day; rain and cloud pull both toward grey
const SKY = {
  dawn: [new THREE.Color(0x6fa8dc), new THREE.Color(0xffd6a5)], day: [new THREE.Color(0x3d8bd9), new THREE.Color(0xcfeaf7)],
  dusk: [new THREE.Color(0x6a6fb5), new THREE.Color(0xffb38a)], night: [new THREE.Color(0x2b2d5c), new THREE.Color(0x8c7aa8)],
  rain: [new THREE.Color(0x7d8794), new THREE.Color(0xaab3bd)]
};
const _top = new THREE.Color(), _hor = new THREE.Color(), _sunC = new THREE.Color(), _t2 = new THREE.Color();
function mixSky(a, b, k) { _top.copy(a[0]).lerp(b[0], k); _hor.copy(a[1]).lerp(b[1], k); }
export function setSky(hour, weather) {
  const t = clamp((hour - 8) / 12, 0, 1);         // 0 at 8 am, 1 at 8 pm
  if (t < 0.15) mixSky(SKY.dawn, SKY.day, t / 0.15);
  else if (t < 0.75) mixSky(SKY.day, SKY.day, 0);
  else if (t < 0.92) mixSky(SKY.day, SKY.dusk, (t - 0.75) / 0.17);
  else mixSky(SKY.dusk, SKY.night, (t - 0.92) / 0.08);
  const grey = weather === "rainy" ? 0.7 : weather === "cloudy" ? 0.35 : 0;
  if (grey) { _top.lerp(SKY.rain[0], grey); _hor.lerp(SKY.rain[1], grey); }
  world.scene.background.copy(_hor);
  world.scene.fog.color.copy(_hor);
  const a = lerp(-1.15, 1.15, t);                  // sun sweeps east to west, low at both ends of the day
  world.sunDir.set(Math.sin(a) * 0.75, 0.35 + Math.cos(a) * 0.6, 0.45).normalize();
  const bright = weather === "rainy" ? 0.45 : weather === "cloudy" ? 0.7 : 1;
  const eve = t > 0.8 ? 1 - (t - 0.8) * 2.2 : 1;
  world.sun.intensity = 2.1 * bright * eve;
  _sunC.setHex(0xfff1d6).lerp(_t2.setHex(0xff9e6b), clamp((t - 0.72) / 0.25, 0, 1));
  if (t < 0.12) _sunC.lerp(_t2.setHex(0xffc89a), 1 - t / 0.12);
  world.sun.color.copy(_sunC);
  world.hemi.intensity = 1.05 * (0.75 + 0.25 * bright) * Math.max(0.6, eve);
  world.hemi.color.copy(_hor).lerp(_t2.setHex(0xffffff), 0.5);
  const night = clamp((t - 0.79) / 0.16, 0, 1);
  skyColors(_top, _hor, world.sunDir, _sunC, bright * Math.max(0.3, eve), night, weather === "rainy" ? 1 : 0, weather === "rainy" ? 1 : weather === "cloudy" ? 0.85 : 0.42);
  lampLevel(night);
  setVehicleEnvLevel(0.75 * (0.5 + 0.5 * bright) * Math.max(0.2, eve));
  world.rain.visible = weather === "rainy";
}
function makeRain() {
  const n = 1400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 25; pos[i * 3 + 2] = (Math.random() - 0.5) * 60; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe8ff, size: 0.12, transparent: true, opacity: 0.7 }));
  p.visible = false; p.frustumCulled = false;
  return p;
}

// ---------------------------------------------------------------- build all
export function buildWorld(scene) {
  world.scene = scene;
  scene.background = new THREE.Color(0xcfeaf7);
  scene.fog = new THREE.Fog(0xcfeaf7, 60, 240);
  world.hemi = new THREE.HemisphereLight(0xeaf6ff, 0x5f8f45, 1.05); scene.add(world.hemi);
  world.sun = new THREE.DirectionalLight(0xfff1d6, 2.1); scene.add(world.sun);
  world.sunDir = new THREE.Vector3(0.4, 0.8, 0.45);
  setupSun(world.sun, scene);
  makeSky(scene);

  const B = new Batch({ cell: 34 });
  // the ground: one big grass slab in tiles (so it splits into chunks with the rest of town)
  as(B, SURF.grass, () => { for (let x = -187.5; x < 200; x += 25) for (let z = -187.5; z < 200; z += 25) B.flat(x, z, 25, 25, C.grass, 0); });
  roads(B);
  for (const h of HOUSES) houseLot(B, h);
  buildHome(scene, world.colliders);   // the walk-in home house (home.js)
  // hedges between the residential lots
  for (const cx of [-40, 40]) for (const cz of [-40, 0]) {
    if (cx === 40 && cz === -40) continue;
    for (const s of [-1, 1]) { as(B, SURF.leaf, () => { for (let k = -2; k <= 2; k++) B.add(GEO.leaf, cx, 0.55, cz + s * 9.5 + k * 1.2, 0.5, 0.6, 0.75, k % 2 ? 0x40916c : 0x3a8a63); }); box(cx, cz + s * 9.5, 0.8, 6); }
  }
  const dyn = world.dyn;
  square(B); park(B, dyn); pool(B); field(B, dyn); southBlock(B, dyn); westSouth(B, dyn); outskirts(B);
  const town = B.build(vcMat());
  scene.add(town);
  world.town = town;
  lawnLife(scene);
  makeLampGlow(scene, LAMPS);

  // Paired instanced wings over the gardens. The wing root is the hinge.
  const wings=new THREE.InstancedMesh(new THREE.SphereGeometry(1,7,5).translate(1,0,0),
    new THREE.MeshLambertMaterial(),48);
  const tint=new THREE.Color();
  for(let k=0;k<48;k++)wings.setColorAt(k,tint.setHex([0xff7b2a,0x4a93ea,0xffdf43,0xc768d8][Math.floor(k/4)%4]));
  wings.frustumCulled=false;
  world.wings=wings;scene.add(wings);
  flowerBeds(dyn); saleTables(dyn); stands(dyn); dreamsDyn(dyn);
  for (const k of ["slide", "flea", "dogbeds", "cattower", "dogpark", "veggies", "flowers", "treehouse", "studio"]) if (dyn[k]) scene.add(dyn[k]);
  for (const k in dyn.sales) scene.add(dyn.sales[k]);
  for (const k in dyn.stands) scene.add(dyn.stands[k]);
  dyn.slide.visible = false;
  buildPlayground(scene, world.colliders);

  world.rain = makeRain(); scene.add(world.rain);
  return world;
}

// Grass tufts + flowers on open lawn: inside the blocks (clear of sidewalks, the square, the pool deck, the flea lot,
// paths and anything solid) and out past the edge roads.
function lawnLife(scene) {
  let seed = 1234;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const solid = (x, z, m) => world.colliders.some((c) => c.c ? Math.hypot(x - c.x, z - c.z) < c.r + m : x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m);
  const open = (x, z, bare) => {
    const out = Math.abs(x) > 64.5 || Math.abs(z) > 64.5;
    if (out && onCulRoad(x, z, 2.6)) return false;   // the cul-de-sacs' streets + sidewalks
    if (out && cul(x, z)) { for (const h of HOUSES) if (Math.abs(x - h.x) < 1.2 && Math.abs(z - (h.z + (h.face === "n" ? -1 : 1) * 5.25)) < 2) return false; for (const h of HOUSES) { const Y = yard(h); if (Math.abs(x - Y.gx) < Y.gw / 2 + 0.3 && (z - (Y.gz - Y.s * Y.gd / 2)) * Y.s > -0.3 && (z - Y.walk) * Y.s < 0) return false; } }
    if (out) return Math.abs(x) < 120 && Math.abs(z) < 120;
    if (ROADS.some((r) => Math.abs(x - r) < 5.4 || Math.abs(z - r) < 5.4)) return false;
    const lx = x - Math.round(x / 40) * 40, lz = z - Math.round(z / 40) * 40;
    if (Math.abs(lx) > 13.7 || Math.abs(lz) > 13.7) return false;   // sidewalks
    if (Math.abs(x) < 15 && Math.abs(z) < 15) return false;          // the square
    if (x > 25 && x < 55 && z > -56 && z < -28) return false;        // pool
    if (x > -16 && x < 4 && z > 27 && z < 53) return false;          // flea lot
    if (Math.abs(x) < 2 && z > -55 && z < -25) return false;         // park paths
    if (Math.abs(z + 40) < 2 && x > -15 && x < 15) return false;
    for (const h of HOUSES) if (Math.abs(x - h.x) < 1.2 && Math.abs(z - (h.z + (h.face === "n" ? -1 : 1) * 5.25)) < 2) return false;   // front paths
    for (const h of HOUSES) { const Y = yard(h); if (Math.abs(x - Y.gx) < Y.gw / 2 + 0.3 && (z - (Y.gz - Y.s * Y.gd / 2)) * Y.s > -0.3 && (z - Y.walk) * Y.s < 0) return false; }   // garages + driveways
    return bare || !solid(x, z, 0.5);
  };
  // the lawn mask for the grass that follows you (look.js makeGrass): one byte per half metre, solids stamped out
  const SPAN = 144, N = 288, mask = new Uint8Array(N * N), px = (w) => Math.round((w / SPAN + 0.5) * N);
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) if (open((i + 0.5) / N * SPAN - SPAN / 2, (j + 0.5) / N * SPAN - SPAN / 2, true)) mask[j * N + i] = 255;
  for (const c of world.colliders) {
    if (c.off) continue;
    const r = c.c ? c.r : 0, x0 = c.c ? c.x - r : c.x0, x1 = c.c ? c.x + r : c.x1, z0 = c.c ? c.z - r : c.z0, z1 = c.c ? c.z + r : c.z1;
    for (let j = Math.max(0, px(z0 - 0.15)); j < Math.min(N, px(z1 + 0.15)); j++) for (let i = Math.max(0, px(x0 - 0.15)); i < Math.min(N, px(x1 + 0.15)); i++) mask[j * N + i] = 0;
  }
  // the playground's sand
  for (let j = px(-52); j < px(-42.5); j++) for (let i = px(2.6); i < px(13.4); i++) mask[j * N + i] = 0;
  makeGrass(scene, mask, N, SPAN);
  const flowers = [];
  for (let i = 0; i < 9000 && flowers.length < 800; i++) {
    const x = (rnd() - 0.5) * 132, z = (rnd() - 0.5) * 132;
    if (open(x, z)) { flowers.push([x, z]); if (rnd() < 0.6) flowers.push([x + rnd() * 0.6 - 0.3, z + rnd() * 0.6 - 0.3]); }
  }
  makeFlowers(scene, flowers);
}

export function showFlea(on) { world.dyn.flea.visible = on; for (const c of world.dyn.fleaCols) c.off = !on; }
export function showGift(id, on) {
  const g = world.dyn[id]; if (!g) return;
  g.visible = on;
  if (g.userData.col) g.userData.col.off = !on;
}
export function showStand(spot, on, ups = {}, drink = "lemonade") {
  const g = world.dyn.stands[spot]; if (!g) return;
  g.visible = on; g.userData.col.off = !on;
  const cocoa = drink === "cocoa";
  g.userData.looks.lemonade.visible = !cocoa; g.userData.looks.cocoa.visible = cocoa;
  g.userData.umbrella.visible = !!ups.umbrella;
  g.userData.signs.lemonade.visible = !!ups.sign && !cocoa; g.userData.signs.cocoa.visible = !!ups.sign && cocoa;
}
export function showSale(houseId, items, colors) {
  const g = world.dyn.sales[houseId]; if (!g) return;
  const on = !!(items && items.length);
  g.visible = on; g.userData.col.off = !on;
  if (!on) return;
  g.userData.items.forEach((m, k) => { m.visible = k < items.length && !items[k].sold; if (colors[k] !== undefined) m.material.color.setHex(colors[k]); });
}
export function showDream(id, on) {
  const d = world.dyn;
  if (id === "treehouse") { d.treehouse.visible = on; for (const c of d.treehouseCols) c.off = !on; }
  if (id === "art") { d.studio.visible = on; d.studioCol.off = !on; }
}

const wing=new THREE.Object3D();
const blooms=[[-34,36],[-26,48],[-34,42],[-26,36],[-48,31.5],[2,-39],[-38,-52],[-9,-35],[-42,11],[46,12],[-32,-28],[-52,11]];
function pollinators(t){
  const mesh=world.wings;mesh.visible=!world.rain.visible;
  if(!mesh.visible)return;
  for(let k=0;k<12;k++){
    const [x,z]=blooms[k],u=t*1.42+k*2.64,flap=.32+.86*Math.sin(19*t+k);
    wing.position.set(x+1.23*Math.cos(u),1.44+.32*Math.sin(2.3*u),z+.712*Math.sin(u*2));
    for(let j=0;j<4;j++){
      const f=j<2;
      wing.scale.set(f ? .102:.078,.017,f ? .074:.052);
      wing.rotation.set(0,u+(j%2?0:Math.PI)+(f ? .33:-.466)*(j%2?1:-1),flap,"YXZ");
      wing.updateMatrix();mesh.setMatrixAt(k*4+j,wing.matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate=true;
}
export function updateWorld(dt, cam) {
  pollinators(world.t);
  world.t += dt;
  for (const id in world.markers) {
    const m = world.markers[id];
    if (m.visible) m.position.y = m.userData.baseY + Math.sin(world.t * 2.4 + m.position.x) * 0.15;
  }
  if (world.rain.visible) {
    const p = world.rain.geometry.attributes.position, a = p.array;
    for (let i = 1; i < a.length; i += 3) { a[i] -= dt * 18; if (a[i] < 0) a[i] += 25; }
    p.needsUpdate = true;
    world.rain.position.set(cam.position.x, 0, cam.position.z);
  }
}
