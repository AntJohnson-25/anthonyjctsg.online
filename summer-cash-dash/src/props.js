// Small hand-held / standing props shared by the player, friends and the cousin (2026-12-10 round 3):
//  - a phone in the right hand (filming someone, scrolling, a selfie video)
//  - a phone on a little tripod (filming yourself)
import * as THREE from "three";

const MAT = {
  case: new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.5 }),
  screen: new THREE.MeshStandardMaterial({ color: 0x6ec6ff, emissive: 0x2a6fb0, emissiveIntensity: 0.9, roughness: 0.2 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 }),
  leg: new THREE.MeshStandardMaterial({ color: 0x3a3a46, roughness: 0.6 }),
  pink: new THREE.MeshStandardMaterial({ color: 0xff5fa2, roughness: 0.5 })
};
// a phone, long side along +y, screen facing +z, camera lens on the back (-z); size in world units (~1.3x real)
export function makePhone(cased = false) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.016), cased ? MAT.pink : MAT.case);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.18), MAT.screen);
  scr.position.z = 0.0085;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 12), MAT.lens);
  lens.rotation.x = Math.PI / 2; lens.position.set(-0.025, 0.07, -0.01);
  g.add(body, scr, lens);
  for (const m of g.children) m.castShadow = true;
  return g;
}

// Put a phone in an actor's right hand (on = false takes it away). Works on real bodies (a RightHand bone); a stand-in
// without one gets nothing. `mode`: "film" (held up, screen toward the holder, lens toward what's filmed) or "scroll".
export function phoneInHand(a, on, mode = "film", cased = false) {
  if (a._phone) { a._phone.parent && a._phone.parent.remove(a._phone); a._phone = null; }
  if (!on || !a.bone) return null;
  const hand = a.bone("RightHand");
  if (!hand) return null;
  const p = makePhone(cased);
  hand.add(p);
  // undo the body's scale so the phone keeps its world size
  hand.updateWorldMatrix(true, false);
  const ws = new THREE.Vector3(); hand.getWorldScale(ws);
  p.scale.setScalar(1 / (ws.x || 1));
  // Mixamo's RightHand: +y runs along the fingers, the palm faces +z-ish. Sit the phone in the palm.
  const u = 1 / (ws.x || 1);
  p.position.set(0, 0.09 * u, 0.03 * u);
  p.rotation.set(mode === "film" ? -0.2 : 0.35, 0, mode === "film" ? Math.PI / 2 : 0);
  a._phone = p;
  return p;
}

// A phone on a little tripod, facing +z (turn the group to aim it). Height ~1.2 (a kid's face).
export function makeTripod(cased = false) {
  const g = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.012, 0.016, 1.15, 6);
  for (let k = 0; k < 3; k++) {
    const l = new THREE.Mesh(legGeo, MAT.leg);
    const a = (k / 3) * Math.PI * 2;
    l.position.set(Math.sin(a) * 0.16, 0.55, Math.cos(a) * 0.16);
    l.rotation.set(Math.cos(a) * -0.28, 0, Math.sin(a) * 0.28);
    l.castShadow = true; g.add(l);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.06), MAT.leg);
  head.position.y = 1.12; g.add(head);
  const ph = makePhone(cased);
  ph.rotation.set(0, Math.PI, Math.PI / 2);   // landscape, lens facing +z (at the kid), screen toward the back
  ph.position.y = 1.2; g.add(ph);
  // a little red "recording" dot
  const rec = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  rec.position.set(0.04, 1.24, -0.012); g.add(rec);
  g.userData.rec = rec;
  return g;
}
