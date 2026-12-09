// Meshy vehicles (Work/vehicles/<id>.glb, made by tools/pack-vehicle.py + tools/slim-vehicle.mjs): the parked cars,
// the school bus, the ice-cream truck (the library's food truck), a little traffic on the outer ring road, and the
// two dream rides (the golf cart, the e-bike). Read with a small GLB reader (no GLTFLoader).
// Game frame for a vehicle: nose +z, wheels on y = 0, centred on x/z. Vehicles are a little over real size (x1.15),
// like the people.
import * as THREE from "three";
import { shortMips, sharpen } from "./bodies.js";

// real length (m) x 1.15. nose: which way the GLB's nose points ("-x" = Run It Up's cars, measured for the rest).
export const VEH = {
  sedan: { len: 5.5, nose: "-x" }, sedan2: { len: 5.5, nose: "-x" }, suv: { len: 5.75, nose: "-x" }, pickup: { len: 6.4, nose: "-x" },
  corsa: { len: 4.6, nose: "-x" }, regal: { len: 5.6, nose: "-x" }, taxi: { len: 5.4, nose: "-x" },
  schoolbus: { len: 12.6, nose: "-x" }, foodtruck: { len: 7.4, nose: "-x", w: 2.8 },
  golfcart: { len: 2.8, nose: "-x" }, ebike: { len: 1.75, nose: "-x" },
  // not a vehicle: Wrong Door's Meshy dog (no rig) for the dog-walking job, nose to tail ~0.8 m real x 1.3 here
  dog: { len: 1.05, nose: "+z" },
  // 2026-12-09 yard-job props (Meshy): len = the size along the nose axis. The mower's deck is at -x (handle at +x),
  // so its nose (the deck) turns to +z: pushed ahead of the kid. The rest: len = depth front to back.
  mower: { len: 1.7, nose: "-x" }, rosebush: { len: 1.15, nose: "+z" }, hosereel: { len: 0.6, nose: "+z" },
  shelf: { len: 0.86, nose: "+z" }, box: { len: 0.5, nose: "+z" }
};
// matte bodies (the bus's chalky paint, the food truck's) vs the cars' clearcoat. [roughness, metalness]
const FINISH = { schoolbus: [0.7, 0.1], foodtruck: [0.65, 0.1], golfcart: [0.55, 0.15], ebike: [0.5, 0.3], dog: [0.95, 0],
  mower: [0.5, 0.25], rosebush: [0.9, 0], hosereel: [0.7, 0.05], shelf: [0.6, 0.4], box: [0.95, 0] };

const models = {};
const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
export const vehicleReady = (id) => !!models[id];

export async function loadVehicle(id) {
  if (models[id]) return models[id];
  const res = await fetch("vehicles/" + id + ".glb");
  if (!res.ok) throw new Error(id + " " + res.status);
  const buf = await res.arrayBuffer();
  const jlen = new DataView(buf).getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jlen)));
  const bin = 28 + jlen;
  const bytes = (vi, extra = 0, len) => { const v = j.bufferViews[vi], o = bin + (v.byteOffset || 0) + extra; return buf.slice(o, o + (len ?? v.byteLength)); };
  const acc = (i) => { const a = j.accessors[i], C = T[a.componentType]; return new C(bytes(a.bufferView, a.byteOffset || 0, a.count * NC[a.type] * C.BYTES_PER_ELEMENT)); };
  let map = null;
  if (j.images && j.images.length) {
    const bmp = await createImageBitmap(new Blob([bytes(j.images[0].bufferView)], { type: j.images[0].mimeType }));
    map = new THREE.Texture(bmp);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    shortMips(map);   // STANDING RULE for Meshy textures: short mip chain (no white seams)
    map.needsUpdate = true;
  }
  const [rough, metal] = FINISH[id] || [0.42, 0.35];
  const mat = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: metal, envMap: ENV, envMapIntensity: ENV_K });
  if (map) sharpen(mat, -0.5);   // crisp decals, grilles and trim (same LOD bias as the people)
  envMats.push(mat);
  const geos = [], box = new THREE.Box3();
  for (const m of j.meshes) for (const p of m.primitives) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(acc(p.attributes.POSITION), 3));
    if (p.attributes.TEXCOORD_0 !== undefined) g.setAttribute("uv", new THREE.BufferAttribute(acc(p.attributes.TEXCOORD_0), 2));
    if (p.indices !== undefined) g.setIndex(new THREE.BufferAttribute(acc(p.indices), 1));
    if (p.attributes.NORMAL !== undefined) g.setAttribute("normal", new THREE.BufferAttribute(acc(p.attributes.NORMAL), 3));
    else g.computeVertexNormals();
    g.computeBoundingBox(); box.union(g.boundingBox); g.computeBoundingSphere();
    geos.push(g);
  }
  return (models[id] = { geos, mat, box });
}

// A vehicle in the game frame. Its own mesh only receives shadows; two invisible boxes inside the body cast them (a
// 15k-triangle car drawn again into the shadow map costs more than it shows), and a soft dark patch under it keeps it
// on the ground when shadows are off.
export function makeVehicle(id) {
  const M = models[id], D = VEH[id];
  const g = new THREE.Group();
  if (!M) return g;
  const b = M.box, alongX = D.nose.endsWith("x");
  const L = alongX ? b.max.x - b.min.x : b.max.z - b.min.z, s = D.len / L;
  const inner = new THREE.Group();
  for (const geo of M.geos) { const m = new THREE.Mesh(geo, M.mat); m.receiveShadow = true; inner.add(m); }
  inner.scale.setScalar(s);
  // turn the nose to +z
  inner.rotation.y = { "-x": Math.PI / 2, "+x": -Math.PI / 2, "-z": Math.PI, "+z": 0 }[D.nose];
  const c = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2).multiplyScalar(s).applyEuler(inner.rotation);
  inner.position.set(-c.x, -c.y, -c.z);
  g.add(inner);
  // (D.w: the body's own width where the mesh is wider, e.g. the food truck's open serving flaps)
  const w = D.w || (alongX ? b.max.z - b.min.z : b.max.x - b.min.x) * s, top = (b.max.y - b.min.y) * s;
  g.userData = { id, len: D.len, w, top };
  if (D.len > 3) {
    for (const [z, y0, y1, l, ww] of [[0, 0.2, 0.55, 0.9, 0.9], [-0.05, 0.5, 0.92, id === "schoolbus" || id === "foodtruck" ? 0.9 : 0.5, 0.8]]) {
      const m = new THREE.Mesh(proxyGeo, proxyMat);
      m.scale.set(w * ww, top * (y1 - y0), D.len * l); m.position.set(0, top * (y0 + y1) / 2, D.len * z);
      m.castShadow = true; m.renderOrder = -1;
      g.add(m);
    }
  }
  const pad = new THREE.Mesh(padGeo, padMat());
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.025; pad.scale.set(w * 1.25, D.len * 1.12, 1); pad.renderOrder = 1;
  g.add(pad);
  return g;
}
const proxyGeo = new THREE.BoxGeometry(1, 1, 1);
const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const padGeo = new THREE.PlaneGeometry(1, 1);
let PAD = null;
function padMat() {
  if (PAD) return PAD;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    const gr = x.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.6, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (PAD = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: true }));
}

// ---------------------------------------------------------------- sky reflection on the paint
// One small sky-and-ground picture, prefiltered once (PMREM). Only the vehicles use it; it dims at dusk (setSky).
let ENV = null, ENV_K = 0.7;
const envMats = [];
export function initVehicleEnv(renderer) {
  try {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const x = c.getContext("2d");
    if (!x) return;
    const gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "#6fa8dc"); gr.addColorStop(0.42, "#cfe6f5"); gr.addColorStop(0.5, "#eef6fb");
    gr.addColorStop(0.53, "#8a9a7a"); gr.addColorStop(1, "#4d5a45");
    x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
    // a bright sun patch and a few soft clouds for highlights to catch
    x.fillStyle = "rgba(255,250,235,0.95)"; x.beginPath(); x.arc(70, 30, 9, 0, 7); x.fill();
    x.fillStyle = "rgba(255,255,255,0.55)";
    for (const [cx, cy, r] of [[150, 40, 14], [168, 44, 11], [210, 36, 12], [30, 48, 10]]) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(renderer);
    ENV = pm.fromEquirectangular(t).texture;
    pm.dispose(); t.dispose();
    for (const m of envMats) { m.envMap = ENV; m.needsUpdate = true; }
  } catch (e) { console.warn("[Summer Cash Dash] vehicle reflections off: " + e.message); }
}
export function setVehicleEnvLevel(k) {
  if (Math.abs(k - ENV_K) < 0.01) return;
  ENV_K = k;
  for (const m of envMats) m.envMapIntensity = k;
}
