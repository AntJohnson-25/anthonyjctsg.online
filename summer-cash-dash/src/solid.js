// 2026-12-10 (user): "customers from my lemonade stand were glitched inside the ice cream truck. All vehicles, people,
// objects, animals should all be object detected."
// Everything that moves is solid to everything else:
//  - the world's static colliders (houses, fences, stands, parked cars: world.js collide)
//  - vehicles that move or get parked anywhere: the ice-cream truck, the traffic, golf carts (yours, your cousin's),
//    as boxes turned with the vehicle. Modules hand theirs in with addVehicles(fn) (no import loops).
//  - people and animals: circles. Every actor root marked userData.person (actors.js), radius userData.r or 0.35.
// solidFrame() once a frame gathers them; avoid(p, r, self) pushes a mover at p out of all of them.
// Vehicles also look ahead for people (clearAhead) and stop rather than drive through them.
import { G } from "./ctx.js";
import { collide } from "./world.js";

const sources = [];
const boxes = [];     // { x, z, yaw, hl, hw, root }  hl = half length along the nose, hw = half width
const people = [];    // { root, x, z, r }
export function addVehicles(fn) { sources.push(fn); }
// a vehicle box: centre, facing (the model's nose along +z turned by yaw), length, width
export function vbox(x, z, yaw, len, wid, root) { boxes.push({ x, z, yaw, hl: len / 2, hw: wid / 2, root }); }

export function solidFrame() {
  boxes.length = 0; people.length = 0;
  for (const fn of sources) try { fn(vbox); } catch (e) {}
  const sc = G.scene; if (!sc) return;
  for (const c of sc.children) {
    if (!c.userData || !c.userData.person || c.visible === false) continue;
    people.push({ root: c, x: c.position.x, z: c.position.z, r: c.userData.r || 0.35 });
  }
}

// Push p ({x, z}) out of a turned box grown by r. Returns true if it was inside.
function outOfBox(p, b, r) {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = p.x - b.x, dz = p.z - b.z;
  // into the box's frame: f along the nose, l to the side
  let f = dx * s + dz * c, l = dx * c - dz * s;
  const ef = b.hl + r, el = b.hw + r;
  if (Math.abs(f) >= ef || Math.abs(l) >= el) return false;
  if (ef - Math.abs(f) < el - Math.abs(l)) f = Math.sign(f || 1) * ef; else l = Math.sign(l || 1) * el;
  p.x = b.x + f * s + l * c; p.z = b.z + f * c - l * s;
  return true;
}
// o: { statics: false } to skip the world's colliders (followers walking your trail), { people: false }, { skip: root }
// { pets: false }: walk through your puppy (helpers working beside you; the puppy steps out of their way instead)
export function avoid(p, r = 0.35, self = null, o = {}) {
  if (o.statics !== false) collide(p, r);
  for (const b of boxes) if (b.root !== self && b.root !== o.skip) outOfBox(p, b, r);
  if (o.people !== false) for (const q of people) {
    if (q.root === self || q.root === o.skip || (o.pets === false && q.root.userData.pet)) continue;
    const dx = p.x - q.x, dz = p.z - q.z, m = r + q.r, d2 = dx * dx + dz * dz;
    if (d2 < m * m) {
      const d = Math.sqrt(d2);
      if (d > 1e-4) { p.x = q.x + dx / d * m; p.z = q.z + dz / d * m; }
      else { p.x += m; }
    }
  }
  return p;
}
// A vehicle at (x, z) heading `yaw`: is anyone (a person, an animal, or another vehicle's box) within `far` metres in
// front of it, inside its width?
export function clearAhead(x, z, yaw, far, wid = 2.4, self = null) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const hit = (px, pz, pr = 0) => { const dx = px - x, dz = pz - z, f = dx * s + dz * c, l = Math.abs(dx * c - dz * s); return f > 0 && f < far && l < wid / 2 + pr; };
  for (const q of people) if (q.root !== self && hit(q.x, q.z, q.r)) return false;
  for (const b of boxes) if (b.root !== self && hit(b.x, b.z, b.hw)) return false;
  return true;
}
export const solidPeople = () => people;
