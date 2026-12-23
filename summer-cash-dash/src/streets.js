// What's on the streets: Meshy cars parked at the curbs (on the right-hand side, facing the way traffic goes), the
// school bus by the ball field, two cars slowly circling the outer ring road, and the ice-cream truck's Meshy body.
// Colliders go in at start; each vehicle appears when its file lands (vehicles.js). Traffic is gentle: it stops for
// the kid, for the car in front, and never leaves the ring road.
import * as THREE from "three";
import { world } from "./world.js";
import { npcs } from "./npcs.js";
import { G, MOBILE } from "./ctx.js";
import { loadVehicle, makeVehicle, VEH } from "./vehicles.js";
import { addVehicles, clearAhead } from "./solid.js";

const CURB = 2.75;   // parked car centre from the road's centre line (the road is 8 wide)
// [id, x, z, facing]: facing = the yaw the nose points (0 = +z / south, PI = north, PI/2 = east, -PI/2 = west)
const PARKED = [
  ["sedan2", -20 - CURB, -48, 0],             // west side of the x=-20 road, southbound
  ["sedan", 20 + CURB, 8, Math.PI],            // east side of x=20, northbound
  ["suv", -60 + CURB, 8, Math.PI],
  ["pickup", 60 - CURB, -8, 0],
  ["corsa", -10, 20 + CURB, Math.PI / 2],      // south side of z=20, eastbound
  ["regal", 10, -60 + CURB, Math.PI / 2],
  ["schoolbus", 40, 20 + 2.6, Math.PI / 2]     // by the ball field
];
// the outer ring road, outer lane, anticlockwise seen from above = drives on the right
const R = 61.5;
const RING = [[R, R], [R, -R], [-R, -R], [-R, R]];
const TRAFFIC = ["taxi", "regal"];

export const streets = { parked: [], traffic: [] };

export function initStreets() {
  for (const [id, x, z, yaw] of PARKED) {
    const D = VEH[id], w = id === "schoolbus" ? 2.9 : 2.2, l = D.len * 0.94;
    const along = Math.abs(Math.sin(yaw)) > 0.5;   // nose east/west: long in x
    world.colliders.push(along ? { x0: x - l / 2, x1: x + l / 2, z0: z - w / 2, z1: z + w / 2 } : { x0: x - w / 2, x1: x + w / 2, z0: z - l / 2, z1: z + l / 2 });
    const root = new THREE.Group(); root.position.set(x, 0, z); root.rotation.y = yaw;
    world.scene.add(root);
    streets.parked.push({ id, root });
  }
  TRAFFIC.forEach((id, k) => {
    const root = new THREE.Group(); world.scene.add(root);
    // half a lap apart
    streets.traffic.push({ id, root, seg: k * 2, t: 0.3, yaw: 0, speed: 0, x: 0, z: 0 });
  });
  // the moving cars are solid to people (solid.js); parked ones are world colliders already
  addVehicles((box) => { for (const c of streets.traffic) box(c.x, c.z, c.yaw, (VEH[c.id] ? VEH[c.id].len : 5) * 0.94, 2.2, c.root); });
}

// Load every vehicle in a sensible order (the player's ride first if they own one, the ice-cream truck, then the
// rest) and drop each in as it arrives. onRide(id) when a ride model lands so main.js can swap it in.
export async function loadStreets(first, onRide) {
  const want = [...new Set([...first, "foodtruck", ...PARKED.map((p) => p[0]), ...TRAFFIC, "golfcart", "ebike"])];
  for (const id of want) {
    try { await loadVehicle(id); } catch (e) { console.warn("[Summer Cash Dash] vehicle " + id + ": " + e.message); continue; }
    for (const p of streets.parked) if (p.id === id && !p.root.children.length) p.root.add(makeVehicle(id));
    for (const c of streets.traffic) if (c.id === id && !c.root.children.length) c.root.add(makeVehicle(id));
    if (id === "foodtruck") dressTruck();
    if (id === "golfcart" || id === "ebike") onRide(id);
    await new Promise((r) => setTimeout(r, 120));
  }
}

// The ice-cream truck: swap the block truck for the Meshy food truck, with a cone on the roof.
function dressTruck() {
  const T = npcs.truck;
  if (!T || T.meshy) return;
  T.meshy = true;
  for (const ch of [...T.root.children]) T.root.remove(ch);
  const v = makeVehicle("foodtruck");
  T.root.add(v);
  const top = v.userData.top;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 14), new THREE.MeshStandardMaterial({ color: 0xe9b872, roughness: 0.8 }));
  cone.rotation.x = Math.PI; cone.position.set(0, top + 0.55, -1.2);
  const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffc8dd, roughness: 0.6 }));
  scoop.position.set(0, top + 1.1, -1.2);
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd00000, roughness: 0.4 }));
  cherry.position.set(0, top + 1.6, -1.2);
  for (const m of [cone, scoop, cherry]) { m.castShadow = true; T.root.add(m); }
  // (2026-12-08: the side ICE CREAM signs are gone - they covered the serving hatch; the roof cone says it)
  T.len = v.userData.len;
}

// ---------------------------------------------------------------- traffic
const turn = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, k); };
export function updateStreets(dt) {
  const px = G.pos.x, pz = G.pos.z;
  for (const c of streets.traffic) {
    const a = RING[c.seg], b = RING[(c.seg + 1) % 4];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const hx = (b[0] - a[0]) / len, hz = (b[1] - a[1]) / len;
    c.x = a[0] + (b[0] - a[0]) * c.t; c.z = a[1] + (b[1] - a[1]) * c.t;
    // stop for anyone in front: the kid, or the other car
    const ahead = (ox, oz, far) => { const dx = ox - c.x, dz = oz - c.z, f = dx * hx + dz * hz, s = Math.abs(dx * hz - dz * hx); return f > 0 && f < far && s < 2.6; };
    let block = ahead(px, pz, 9);
    for (const o of streets.traffic) if (o !== c && ahead(o.x, o.z, 11)) block = true;
    if (!clearAhead(c.x, c.z, Math.atan2(hx, hz), 8, 2.6, c.root)) block = true;   // anyone (or any animal, any cart) in the road
    // slow into the corners, ease off after them
    const toCorner = (1 - c.t) * len, fromCorner = c.t * len;
    const cruise = toCorner < 6 || fromCorner < 4 ? 3.2 : 6.5;
    c.speed += ((block ? 0 : cruise) - c.speed) * Math.min(1, dt * (block ? 4 : 1.2));
    c.t += c.speed * dt / len;
    if (c.t >= 1) { c.t -= 1; c.seg = (c.seg + 1) % 4; }
    c.yaw = turn(c.yaw, Math.atan2(hx, hz), dt * 3.5);
    c.root.position.set(c.x, 0, c.z);
    c.root.rotation.y = c.yaw;
  }
  // past ~85 m (into the fog, a few pixels tall) a 10-20k-triangle vehicle isn't worth drawing
  const cx = G.camera.position.x, cz = G.camera.position.z;
  const cull = (r) => { const p = r.position; r.visible = (p.x - cx) ** 2 + (p.z - cz) ** 2 < (MOBILE ? 62 * 62 : 85 * 85); };
  for (const p of streets.parked) cull(p.root);
  for (const c of streets.traffic) cull(c.root);
  if (npcs.truck) cull(npcs.truck.root);
}
