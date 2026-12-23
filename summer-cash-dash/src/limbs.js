// 2026-12-22: put a hand (or a foot) exactly somewhere, over whatever clip is playing: hands on the swing's chains, on the
// seesaw's handle, on the kite string; legs that pump. Call after the actor's update() (which writes every bone).
// The stand-in figures have no bones: every call here is then a no-op.
import * as THREE from "three";
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const pa = V(), pb = V(), pc = V(), dir = V(), perp = V(), elbow = V(), a1 = V(), a2 = V();
const qw = Q(), qp = Q();
// turn a bone so the world direction `from` becomes `to` (both unit length)
function aim(bone, from, to) {
  qw.setFromUnitVectors(from, to);
  bone.parent.getWorldQuaternion(qp);
  // b' = P^-1 * W * P * b
  bone.quaternion.premultiply(qp).premultiply(qw).premultiply(qp.invert());
  bone.updateWorldMatrix(false, true);
}
function twoBone(A, B, C, target, pole) {
  A.getWorldPosition(pa); B.getWorldPosition(pb); C.getWorldPosition(pc);
  const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
  dir.copy(target).sub(pa);
  const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(dir.length(), (l1 + l2) * 0.999)); dir.normalize();
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sin = Math.sqrt(1 - cos * cos);
  perp.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0).addScaledVector(dir, dir.y);
  perp.normalize();
  elbow.copy(pa).addScaledVector(dir, l1 * cos).addScaledVector(perp, l1 * sin);
  aim(A, a1.copy(pb).sub(pa).normalize(), a2.copy(elbow).sub(pa).normalize());
  B.getWorldPosition(pb); C.getWorldPosition(pc);
  aim(B, a1.copy(pc).sub(pb).normalize(), a2.copy(target).sub(pb).normalize());
}
// side = "Left" | "Right"; target = world point for the wrist; pole = which way the elbow points (world)
export function reach(a, side, target, pole) {
  if (!a || !a.bone) return false;
  const A = a.bone(side + "Arm"), B = a.bone(side + "ForeArm"), C = a.bone(side + "Hand");
  if (!A || !B || !C) return false;
  a.root.updateWorldMatrix(true, true);
  twoBone(A, B, C, target, pole);
  return true;
}
// a whole leg: the foot to a world point, the knee toward the pole
export function step(a, side, target, pole) {
  if (!a || !a.bone) return false;
  const A = a.bone(side + "UpLeg"), B = a.bone(side + "Leg"), C = a.bone(side + "Foot");
  if (!A || !B || !C) return false;
  a.root.updateWorldMatrix(true, true);
  twoBone(A, B, C, target, pole);
  return true;
}
// lower leg pointing in a world direction (pumping a swing, dangling)
export function shin(a, side, to) {
  if (!a || !a.bone) return false;
  const B = a.bone(side + "Leg"), C = a.bone(side + "Foot"); if (!B || !C) return false;
  a.root.updateWorldMatrix(true, true);
  B.getWorldPosition(pb); C.getWorldPosition(pc);
  aim(B, a1.copy(pc).sub(pb).normalize(), a2.copy(to).normalize());
  return true;
}
// a finger-curl for a hand that is holding something thin (chain, rope, stick)
const FINGERS = ["Index", "Middle", "Ring", "Pinky"], curl = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
export function grip(a, side, k = 1.1) {
  if (!a || !a.bone) return;
  curl.setFromAxisAngle(X, k);
  for (const f of FINGERS) for (let i = 1; i <= 3; i++) { const b = a.bone(side + "Hand" + f + i); if (b) b.quaternion.multiply(curl); }
}
