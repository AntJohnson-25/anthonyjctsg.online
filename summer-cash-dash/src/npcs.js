// Townspeople: sidewalk walkers, neighbours at their houses, shopkeepers, lemonade customers, the shelter dogs,
// your puppy and the ice-cream truck. All far-away people are hidden to keep cheap tablets smooth.
import * as THREE from "three";
import { makeActor, makeDog, SKINS, HAIRS, SHIRTS, PANTS, bodiesInUse, freeBodies, baseBody } from "./actors.js";
import { avoid, addVehicles, clearAhead } from "./solid.js";
import { navStep } from "./nav.js";
import { Batch, GEO, vcMat } from "./batch.js";
import { ROADS, HOUSES, NEIGHBORS, house } from "./town.js";
import { G, MOBILE } from "./ctx.js";
import { rand, pick } from "./util.js";
import { ADULTS, TOWN } from "./bodies.js";

export const npcs = { walkers: [], hosts: {}, keepers: [], customers: [], dogs: [], puppy: null, truck: null };
const all = [];   // every actor, for distance culling

// Same look every time for the same name: the same townsfolk body (actors.js picks it from the name), and the same
// colours for the stand-in shown until that body has loaded.
function seeded(name, extra = {}) {
  if (extra.body && TOWN[extra.body] && !extra.sex) extra = { ...extra, sex: TOWN[extra.body].sex };   // the stand-in matches the body
  let hsh = 0; for (const ch of name) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const r = (n) => { hsh = (hsh * 1103515245 + 12345) >>> 0; return (hsh >>> 8) % n; };
  return makeActor({ seed: name, skin: SKINS[r(SKINS.length)], hair: HAIRS[r(HAIRS.length)], shirt: SHIRTS[r(SHIRTS.length)], pants: PANTS[r(PANTS.length)], style: ["short", "long", "puffs", "short", "bald"][r(5)], ...extra });
}
// Who runs each shop (econ.js SHOPS owners): Penny, Dex, Miss Ruby, Coach Dan; the market's cook, the shelter, the garden.
// 2026-12-08: dressed for the job (user: "a house mom in athletic wear isn't suitable" as a shopkeeper)
export const KEEPER_BODY = { market: "chef_m_t", toyswap: "auntie_f_t", cards: "hoodie_m_t", antique: "accountant_f_t", sports: "polo_m_t", shelter: "scrubs_f_t", garden: "farmer_m_t" };
const FLEA_BODY = ["cowboy_m2_t", "cowgirl_f_t", "biker_m_t"];
function place(a, x, z, yaw) { a.root.position.set(x, 0, z); a.root.rotation.y = yaw; G.scene.add(a.root); all.push(a); return a; }

// ---------------------------------------------------------------- sidewalk graph for walkers
const nodes = [];
for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  const x = ROADS[i] + sx * 5, z = ROADS[j] + sz * 5;
  if (Math.abs(x) < 60 && Math.abs(z) < 60) nodes.push({ i, j, sx, sz, x, z });
}
const nodeAt = (i, j, sx, sz) => nodes.find((n) => n.i === i && n.j === j && n.sx === sx && n.sz === sz);
function neighbors(n) {
  const out = [];
  const add = (m) => { if (m) out.push(m); };
  add(nodeAt(n.i, n.j, -n.sx, n.sz)); add(nodeAt(n.i, n.j, n.sx, -n.sz));
  add(nodeAt(n.i + n.sx, n.j, -n.sx, n.sz)); add(nodeAt(n.i, n.j + n.sz, n.sx, -n.sz));
  return out;
}

export function initNpcs() {
  // walkers
  for (let k = 0; k < WALKERS; k++) addWalker(k % 3 === 0, pick(nodes));
  // grandma Lou: always home
  const gm = house("grandma");
  npcs.grandma = place(makeActor({ body: "elder_f_t", skin: SKINS[1], hair: 0xdddddd, shirt: 0x9d4edd, pants: 0x495057, style: "puffs" }), gm.fx + 1.6, gm.fz, gm.face === "n" ? Math.PI : 0);
  // shopkeepers by their doors
  const K = [["market", 2.4, -6.4, Math.PI * 0], ["toyswap", -6.4, 2, Math.PI / 2], ["cards", 6.4, 2, -Math.PI / 2], ["antique", 11.5, 33.6, Math.PI],
    ["sports", 29.5, 31.2, Math.PI], ["shelter", -45.5, 31.5, Math.PI], ["garden", -32.5, 29.5, Math.PI]];
  for (const [id, x, z, yaw] of K) npcs.keepers.push(Object.assign(place(seeded(id, { body: KEEPER_BODY[id] }), x, z, yaw), {shopId:id}));
  // 2026-12-12: the school bus driver, sitting up front inside the parked bus (visits.js borrows him into the bus
  // room). Kept off the map (hidden) so his body still counts as in use: no twin of him walks the sidewalks.
  npcs.driver = seeded("Mr. Gus, bus driver");
  npcs.driver.root.position.set(40, 0, 22.6); npcs.driver.root.visible = false; G.scene.add(npcs.driver.root);
  npcs.flea = [];
  [[-11, 32.6], [-1, 32.6], [-6, 42.6]].forEach(([x, z], k) => { const a = place(seeded("flea" + x + z, { body: FLEA_BODY[k] }), x, z, Math.PI); a.root.visible = false; npcs.flea.push(a); });
  // shelter dogs
  for (let k = 0; k < 3; k++) {
    const d = makeDog([0xc68642, 0x3d3d3d, 0xf1e3c6][k], 0.9);
    d.root.position.set(-48 + (k - 1) * 3, 0, 47); G.scene.add(d.root);
    npcs.dogs.push({ d, tx: -48, tz: 47, wait: 0 });
  }
  // ice-cream truck
  npcs.truck = makeTruck();
  addVehicles((box) => { const T = npcs.truck; if (T) box(T.x, T.z, T.root.rotation.y, (T.len || 4.6) + 0.2, 2.4, T.root); });
}

// Sidewalk walkers: only in bodies nobody else on the map is wearing (actors.js). With none free there are fewer
// walkers; updateNpcs tops them back up as bodies free up.
const WALKERS = 8;
function addWalker(kid, n) {
  const a = makeActor({ kid, unique: true });
  if (!a) return false;
  place(a, n.x, n.z, 0);
  npcs.walkers.push({ a, from: n, to: pick(neighbors(n)), speed: rand(1.1, 1.6), wait: rand(0, 3) });
  return true;
}
// Someone needs a body that a walker is wearing (a neighbour out front, a customer): the walker heads off (the one
// farthest from you, out of sight). Returns true if one went.
function sendWalkerHome(base, minD = 0) {
  let best = -1, bd = -1;
  npcs.walkers.forEach((w, i) => {
    if (base && baseBody(w.a.root.userData.bodyId) !== base) return;
    const d = Math.hypot(w.a.root.position.x - G.pos.x, w.a.root.position.z - G.pos.z);
    if (d >= minD && d > bd) { bd = d; best = i; }
  });
  if (best < 0) return false;
  removeActor(npcs.walkers[best].a); npcs.walkers.splice(best, 1);
  return true;
}
// Neighbours standing out front for today's yard sales and jobs.
export function setHosts(daily) {
  for (const id in npcs.hosts) { G.scene.remove(npcs.hosts[id].root); const i = all.indexOf(npcs.hosts[id]); if (i >= 0) all.splice(i, 1); }
  npcs.hosts = {};
  const want = new Set([...Object.keys(daily.sales), ...daily.jobs.filter((j) => !j.done).map((j) => j.house)]);
  for (const id of want) {
    const h = house(id), s = h.face === "n" ? -1 : 1;
    const sale = !!daily.sales[id];
    const x = sale ? h.sx : h.fx + 1.6, z = sale ? h.sz - s * 1.1 : h.fz;
    // a neighbour is never wearing Grandma's or a shopkeeper's body, or anybody else's on the map (2026-12-10)
    let body = neighbourBody(h.name);
    if (bodiesInUse().has(baseBody(body))) sendWalkerHome(baseBody(body));
    if (bodiesInUse().has(baseBody(body))) { const sx = nameSex(h.name), free = freeBodies(false).filter((b) => (!sx || TOWN[b].sex === sx) && !AMBIGUOUS.has(b)); if (free.length) body = free[0]; }
    // never a man for a Ms. or a woman for a Mr. (2026-12-12, user: "this needs to be completely fixed"): last resort,
    // the neighbour's own body even if someone else wears it
    const want = nameSex(h.name);
    if (want && TOWN[body] && TOWN[body].sex !== want) body = neighbourBody(h.name);
    npcs.hosts[id] = place(seeded(h.name, { body }), x, z, h.face === "n" ? Math.PI : 0);
  }
}
// 2026-12-10 (user): "I did a job for a woman and it said get paid by Mr. X." The body used to be any grown-up picked
// by a hash of the name. Now it matches the title: Mr. / Grandpa get a man's body, Ms. / Mrs. / Miss a woman's (a
// family like the Nguyens either), and neighbours of the same sex are handed different bodies in house order.
// bodies that can read as the other sex from the game's camera height (beach_m: long hair, open shirt): walkers only,
// never a named Mr. or Ms. at a door
const AMBIGUOUS = new Set(["beach_m_t"]);
export const hostSex = (id) => { const a = npcs.hosts[id]; const b = a && a.root.userData.bodyId; return b && TOWN[b] ? TOWN[b].sex : null; };
export const nameSex = (name) => /^(Mr\.|Grandpa|Uncle|Coach)\b/.test(name) ? "m" : /^(Ms\.|Mrs\.|Miss|Grandma|Auntie)\b/.test(name) ? "f" : null;
let NB = null;
function neighbourBody(name) {
  if (!NB) {
    NB = {};
    const keep = new Set(Object.values(KEEPER_BODY));
    const pool = ADULTS.filter((b) => !keep.has(b) && !AMBIGUOUS.has(b));
    const used = { m: 0, f: 0 };
    for (const h of HOUSES) {
      if (!NEIGHBORS[h.id]) continue;
      const sx = nameSex(h.name) || (used.m <= used.f ? "m" : "f");
      const mine = pool.filter((b) => TOWN[b].sex === sx);
      NB[h.name] = mine[used[sx]++ % mine.length];
    }
  }
  if (NB[name]) return NB[name];
  const sx = nameSex(name), keep = new Set(Object.values(KEEPER_BODY));
  const pool = ADULTS.filter((b) => !keep.has(b) && !AMBIGUOUS.has(b) && (!sx || TOWN[b].sex === sx));
  let hsh = 0; for (const ch of name) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[hsh % pool.length];
}
export function hostGone(id) {
  const a = npcs.hosts[id]; if (!a) return;
  // after the handshake they head back inside (no cheer)
  setTimeout(() => { G.scene.remove(a.root); const i = all.indexOf(a); if (i >= 0) all.splice(i, 1); delete npcs.hosts[id]; }, 600);
}
export function showFleaSellers(on) { for (const a of npcs.flea) a.root.visible = on; }

// ---------------------------------------------------------------- lemonade customers
// Walk in from up the road, stop at the counter, decide, walk off. decide() returns { buy, mood, say }.
export function spawnCustomer(counter, decide) {
  const side = Math.random() < 0.5 ? -1 : 1;
  const sx = counter.x + side * rand(7, 11), sz = counter.z + counter.dir * 2.2;
  // never a twin of someone on the map: no body free = a walker far away heads home to free one; still none = no customer
  const kid = Math.random() < 0.35;
  let a = makeActor({ kid, unique: true });
  if (!a && sendWalkerHome(null, 25)) a = makeActor({ kid, unique: true });
  if (!a) return false;
  place(a, sx, sz, 0);
  npcs.customers.push({ a, state: "in", tx: counter.x + rand(-0.6, 0.6), tz: counter.z + counter.dir * 1.25, ex: counter.x - side * rand(10, 14), counter, decide, t: 0 });
}
export function clearCustomers() {
  for (const c of npcs.customers) removeActor(c.a);
  npcs.customers = [];
}

// A bought drink in the customer's LEFT hand (Run It Up's "Drinking" clip drinks with that hand): a paper cup of
// lemonade with a straw, or a mug of cocoa. Re-placed every frame off the hand bones, the way Run It Up places its
// glasses: centred between the thumb and middle finger, its axis along the knuckles (ring -> index), so the open top
// is on the thumb side.
let cupParts = null;
function cupMesh(kind, k) {
  if (!cupParts) {
    const C = (rt, rb, hh, seg = 14, open = false) => new THREE.CylinderGeometry(rt, rb, hh, seg, 1, open);
    cupParts = {
      cup: C(0.045, 0.034, 0.13, 14, true), base: C(0.034, 0.034, 0.008), liq: C(0.042, 0.035, 0.1), straw: C(0.005, 0.005, 0.12, 6),
      mug: C(0.04, 0.04, 0.1, 14), handle: new THREE.TorusGeometry(0.026, 0.007, 6, 12, Math.PI),
      paper: new THREE.MeshStandardMaterial({ color: 0xfff7e0, roughness: 0.8, side: THREE.DoubleSide }),
      lemon: new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.3 }),
      cocoa: new THREE.MeshStandardMaterial({ color: 0x6b3e26, roughness: 0.4 }),
      mugMat: new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 }),
      strawMat: new THREE.MeshStandardMaterial({ color: 0xff5d8f, roughness: 0.6 })
    };
  }
  const P = cupParts, g = new THREE.Group();
  const put = (geo, mat, y, x = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); m.rotation.z = rz; g.add(m); };
  if (kind === "cocoa") { put(P.mug, P.mugMat, 0); put(P.liq, P.cocoa, 0.008); const hd = new THREE.Mesh(P.handle, P.mugMat); hd.position.set(0.04, 0, 0); hd.rotation.z = -Math.PI / 2; g.add(hd); }
  else { put(P.cup, P.paper, 0); put(P.base, P.paper, -0.061); put(P.liq, P.lemon, -0.01); put(P.straw, P.strawMat, 0.09, 0.012, 0.18); }
  g.scale.setScalar(k);
  const w = new THREE.Group(); w.add(g); w.matrixAutoUpdate = false;
  return w;
}
export function giveCup(a, kind) {
  if (!a.bone || !a.bone("LeftHand")) return null;
  const w = cupMesh(kind, a.height / 1.76);   // sized for this body (Run It Up's people are 1.76 m)
  a.root.add(w); a.cup = w;
  placeCup(a);
  return w;
}
const _cA = new THREE.Vector3(), _cB = new THREE.Vector3(), _cC = new THREE.Vector3(), _cUp = new THREE.Vector3(), _cQ = new THREE.Quaternion(), _cM = new THREE.Matrix4(), _cI = new THREE.Matrix4(), _c1 = new THREE.Vector3(1, 1, 1), _cY = new THREE.Vector3(0, 1, 0);
function placeCup(a) {
  const w = a.cup; if (!w) return;
  a.root.updateMatrixWorld(true);
  const th = a.bone("LeftHandThumb2"), md = a.bone("LeftHandMiddle2"), ix = a.bone("LeftHandIndex1"), rg = a.bone("LeftHandRing1");
  if (th && md && ix && rg) {
    th.getWorldPosition(_cA); md.getWorldPosition(_cB); _cC.copy(_cA).add(_cB).multiplyScalar(0.5);
    ix.getWorldPosition(_cA); rg.getWorldPosition(_cB); _cUp.copy(_cA).sub(_cB).normalize();
  } else { a.bone("LeftHand").getWorldPosition(_cC); _cUp.set(0, 1, 0); }
  _cQ.setFromUnitVectors(_cY, _cUp);
  _cM.compose(_cC, _cQ, _c1);
  w.matrix.multiplyMatrices(_cI.copy(a.root.matrixWorld).invert(), _cM);
  w.matrixWorldNeedsUpdate = true;
}
function removeActor(a) { G.scene.remove(a.root); const i = all.indexOf(a); if (i >= 0) all.splice(i, 1); }

// ---------------------------------------------------------------- puppy (dream)
export function setPuppy(on) {
  if (on && !npcs.puppy) { npcs.puppy = makeDog(0xe9c46a, 0.75); npcs.puppy.root.userData.pet = true; npcs.puppy.root.position.set(G.pos.x - 1.5, 0, G.pos.z); G.scene.add(npcs.puppy.root); }
  if (!on && npcs.puppy) { G.scene.remove(npcs.puppy.root); npcs.puppy = null; }
}
// Your puppy: follows a step behind (on your left), sits down when you stop, and rides in the golf cart with you.
// 2026-12-12 (user): "the puppy should be able to sit idle in the golf cart with us, and they hop out of the cart with
// us as well." Get in: it jumps up onto the passenger seat (the kid drives on the cart's left, the puppy rides on the
// right) and sits there while you drive. Get out: it hops down on its side and trots round to you.
// Playing with it (fetch, tricks: dreamplay.js) takes over through npcs.puppy.ctl(dt) -> true while it's busy.
const SEAT = { x: -0.68, y: 0.64, z: 0.05 };   // from the driver (the kid's spot) across to the passenger cushion
function fromKid(lx, lz, y = 0, o = { x: G.pos.x, z: G.pos.z, yaw: G.yaw }) {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
  return { x: o.x + c * lx + s * lz, y, z: o.z - s * lx + c * lz };
}
function hopTo(P, to, mode, dur = 0.5) {
  const p = P.root.position;
  P.hop = { fx: p.x, fy: p.y, fz: p.z, to, mode, t: 0, dur };
}
function updatePuppy(dt, px, pz) {
  const P = npcs.puppy, p = P.root.position, R = P.root;
  const inCart = !!G.driving && !G.home && !G.tree && !G.swim;
  P.mode = P.mode || "walk";
  // a game with the puppy (dreamplay.js) has it
  if (P.ctl && !inCart && P.mode !== "cart" && !P.hop && P.ctl(dt)) return;
  if (inCart && P.mode !== "cart" && !P.hop) {
    // far away (just bought, across town): it's already in the seat
    if (Math.hypot(p.x - px, p.z - pz) > 8) { P.mode = "cart"; }
    else hopTo(P, () => fromKid(SEAT.x, SEAT.z, SEAT.y), "cart", 0.55);
  }
  if (!inCart && P.mode === "cart" && !P.hop) {
    // the passenger side, down on the ground (measured from the parked cart: the kid has already stepped out the
    // other side)
    const out = fromKid(-2.0, -0.2, 0, G.cart || undefined);
    hopTo(P, () => out, "walk", 0.5);
  }
  R.userData.person = P.mode !== "cart" && !P.hop;   // riding: part of the cart (the cart's own box is solid)
  if (P.hop) {
    const H = P.hop; H.t += dt;
    const k = Math.min(1, H.t / H.dur), e = k * k * (3 - 2 * k), to = H.to();
    p.set(H.fx + (to.x - H.fx) * e, H.fy + (to.y - H.fy) * e + Math.sin(k * Math.PI) * 0.75, H.fz + (to.z - H.fz) * e);
    const dx = to.x - H.fx, dz = to.z - H.fz;
    if (H.mode === "cart") R.rotation.y = G.yaw; else if (Math.hypot(dx, dz) > 0.1) R.rotation.y = Math.atan2(dx, dz);
    P.update(dt, 0, "hop");
    if (k >= 1) { P.mode = H.mode; P.hop = null; P.still = 0; }
    return;
  }
  if (P.mode === "cart") {
    const s = fromKid(SEAT.x, SEAT.z, SEAT.y);
    p.set(s.x, s.y, s.z); R.rotation.y = G.yaw;
    P.update(dt, 0, "sit");
    return;
  }
  p.y = 0;
  const bx = px - Math.sin(G.yaw) * 1.4 + Math.cos(G.yaw) * 0.9, bz = pz - Math.cos(G.yaw) * 1.4 - Math.sin(G.yaw) * 0.9;
  const dx = bx - p.x, dz = bz - p.z, d = Math.hypot(dx, dz);
  const sp = d > 0.4 ? Math.min(9, d * 3) : 0;
  if (d > 20) { p.x = bx; p.z = bz; }
  else if (sp) { p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; avoid(p, 0.35, R, { skip: G.player && G.player.root }); R.rotation.y = Math.atan2(dx, dz); }
  else avoid(p, 0.35, R, { skip: G.player && G.player.root });   // sitting: shuffle out of a helper's way
  // stopped a moment: sit down and look the way you look
  P.still = sp ? 0 : (P.still || 0) + dt;
  P.update(dt, sp, P.still > 1.2 ? "sit" : null);
}
export const puppyBusy = () => !!(npcs.puppy && (npcs.puppy.hop || npcs.puppy.mode === "cart"));

// ---------------------------------------------------------------- ice-cream truck
function makeTruck() {
  const B = new Batch();
  B.box(0, 0.45, 0, 2.2, 2.1, 4.6, 0xffffff);
  B.box(0, 0.45, 1.75, 2.22, 1.0, 1.1, 0xff8fab);
  B.box(0, 1.5, 1.9, 2.1, 0.7, 0.9, 0xbde0fe);
  B.box(1.12, 1.25, -0.6, 0.05, 0.9, 2.2, 0x90e0ef);
  for (const z of [-1.6, -0.4, 0.8]) B.add(GEO.ball, 1.13, 2.1, z, 0.12, 0.25, 0.25, [0xff006e, 0xffbe0b, 0x8ac926][Math.round(z + 2) % 3]);
  B.add(GEO.cone, 0, 3.45, -0.8, 0.45, 0.9, 0.45, 0xf4a261, 0, Math.PI);      // upside-down cone on the roof
  B.add(GEO.ball, 0, 3.55, -0.8, 0.5, 0.45, 0.5, 0xffc8dd);
  for (const x of [-1.05, 1.05]) for (const z of [-1.5, 1.5]) B.add(GEO.cyl, x, 0.42, z, 0.42, 0.25, 0.42, 0x222222, 0, 0, Math.PI / 2);
  const m = B.build(vcMat()); m.matrixAutoUpdate = true;
  const root = new THREE.Group(); root.add(m); G.scene.add(root);
  const loop = [[-18, -18], [18, -18], [18, 18], [-18, 18]];
  return { root, loop, seg: 0, t: 0, stopped: false, x: -18, z: -18 };
}

// ---------------------------------------------------------------- update
export function updateNpcs(dt) {
  const px = G.pos.x, pz = G.pos.z;
  for (const w of npcs.walkers) {
    if (w.wait > 0) { w.wait -= dt; w.a.update(dt, 0); continue; }
    const wp = w.a.root.position, d = Math.hypot(w.to.x - wp.x, w.to.z - wp.z);
    if (d < 0.2) { const opts = neighbors(w.to).filter((n) => n !== w.from); w.from = w.to; w.to = pick(opts.length ? opts : neighbors(w.to)); if (Math.random() < 0.2) w.wait = rand(1, 3); continue; }
    // the smart route (nav.js, from Run It Up): round a stand, a fence or a house corner, not into it
    const nx = navStep(w, wp, w.to), dx = nx.x - wp.x, dz = nx.z - wp.z, dn = Math.hypot(dx, dz) || 1;
    const ox = wp.x, oz = wp.z;
    wp.x += dx / dn * Math.min(dn, w.speed * dt); wp.z += dz / dn * Math.min(dn, w.speed * dt);
    avoid(wp, 0.35, w.a.root);   // round people, carts, the truck
    w.a.root.rotation.y = Math.atan2(dx, dz);
    // still boxed in after a few seconds (a crowd, a parked cart): turn round and take another sidewalk
    w.stuck = Math.hypot(wp.x - ox, wp.z - oz) < w.speed * dt * 0.25 ? (w.stuck || 0) + dt : 0;
    if (w.stuck > 2.5) { w.stuck = 0; const t = w.to; w.to = w.from; w.from = t; w.nav = null; }
    w.a.update(dt, w.speed);
    if (!w.waved && Math.hypot(px - w.a.root.position.x, pz - w.a.root.position.z) < 3) { w.waved = true; w.a.emote(pick(["👋", "😊", "🙂"]), 1.6); }
    if (w.waved && Math.hypot(px - w.a.root.position.x, pz - w.a.root.position.z) > 12) w.waved = false;
  }
  // face the player when close
  const look = (a) => { const dx = px - a.root.position.x, dz = pz - a.root.position.z; if (dx * dx + dz * dz < 36) a.root.rotation.y = Math.atan2(dx, dz); a.update(dt, 0); };
  for (const id in npcs.hosts) look(npcs.hosts[id]);
  for (const a of npcs.keepers) look(a);
  look(npcs.grandma);
  for (const a of npcs.flea) if (a.root.visible) look(a);
  // customers
  for (let i = npcs.customers.length - 1; i >= 0; i--) {
    const c = npcs.customers[i], p = c.a.root.position;
    c.t += dt;
    if (c.state === "in" || c.state === "out" || c.state === "step") {
      const tx = c.state === "in" ? c.tx : c.state === "step" ? c.sx : c.ex;
      const tz = c.state === "in" ? c.tz : c.state === "step" ? c.sz : c.counter.z + c.counter.dir * 2.2;
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), sp = c.state === "step" ? 1.3 : 2.4;
      if (d < 0.15) {
        if (c.state === "in") { c.state = "wait"; c.t = 0; c.a.root.rotation.y = Math.atan2(c.counter.x - p.x, c.counter.z - p.z); }
        else if (c.state === "step") {
          // stand off to the side of the stand, half turned to it, and drink (Run It Up's "Drinking", 8.9 s)
          c.state = "drink"; c.a.root.rotation.y = Math.atan2(c.counter.x - p.x, c.counter.z - p.z) + c.turn;
          c.drinkT = c.a.play("drink_stand") || 0;
        } else { removeActor(c.a); npcs.customers.splice(i, 1); continue; }
      } else {
        const ox = p.x, oz = p.z;
        // the smart route (nav.js): round the stand's table, a fence, the bus, never straight into them
        const nx = navStep(c, p, { x: tx, z: tz }), ex = nx.x - p.x, ez = nx.z - p.z, en = Math.hypot(ex, ez) || 1;
        p.x += ex / en * Math.min(en, sp * dt); p.z += ez / en * Math.min(en, sp * dt);
        avoid(p, 0.35, c.a.root);   // round the truck, carts, other customers (2026-12-10)
        c.a.root.rotation.y = Math.atan2(ex, ez);
        // boxed in (someone's standing on their spot): close enough after a moment
        c.stuck = Math.hypot(p.x - ox, p.z - oz) < sp * dt * 0.3 ? (c.stuck || 0) + dt : 0;
        if (c.stuck > 1.2 && d < 1.6) { p.x = ox; p.z = oz; if (c.state === "in") { c.tx = p.x; c.tz = p.z; } else if (c.state === "step") { c.sx = p.x; c.sz = p.z; } else c.t = 99; }
        if (c.state === "out" && c.t > 30) { removeActor(c.a); npcs.customers.splice(i, 1); continue; }
      }
      c.a.update(dt, d < 0.15 ? 0 : sp);
    } else if (c.state === "wait") {
      c.a.update(dt, 0);
      if (c.t > 0.7 && !c.decided) {
        c.decided = true;
        const r = c.decide();
        c.a.emote(r.mood, 1.8);
        // bought one: the cup goes in their hand, they step aside, drink it, then walk off with it. No cheer (user:
        // walk off after drinking, no squat-and-celebrate). A stand-in figure (body not loaded yet) just walks off.
        if (r.buy && c.a.has && c.a.has("drink_stand") && giveCup(c.a, r.drink)) {
          const away = c.ex > c.tx ? 1 : -1;
          c.sx = c.tx + away * rand(1.8, 2.6); c.sz = c.counter.z + c.counter.dir * rand(2.1, 2.9); c.turn = away * rand(0.5, 0.9);
          c.drinker = true; npcs.drinks = (npcs.drinks || 0) + 1;
        }
      }
      if (c.t > (c.drinker ? 1.4 : 2.0)) c.state = c.drinker ? "step" : "out";
    } else if (c.state === "drink") {
      c.a.update(dt, 0);
      c.drinkT -= dt;
      if (c.drinkT <= 0) c.state = "out";
    }
    if (c.a.cup) placeCup(c.a);
  }
  // shelter dogs
  for (const o of npcs.dogs) {
    const p = o.d.root.position;
    if (o.wait > 0) { o.wait -= dt; o.d.update(dt, 0); continue; }
    const dx = o.tx - p.x, dz = o.tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.2) { o.tx = rand(-52.5, -43.5); o.tz = rand(42, 52.5); o.wait = rand(0.5, 2.5); continue; }
    p.x += dx / d * 2 * dt; p.z += dz / d * 2 * dt; avoid(p, 0.4, o.d.root); o.d.root.rotation.y = Math.atan2(dx, dz); o.d.update(dt, 2);
  }
  if (npcs.puppy) updatePuppy(dt, px, pz);
  // top the walkers back up (bodies come free as people leave), far from you so nobody pops in on screen.
  // Walkers came out first (before you, your friends, the neighbours): a walker who turns out to be wearing the same
  // body as someone else heads home, and a different one comes out later.
  npcs.dedupe = (npcs.dedupe || 0) - dt;
  if (npcs.dedupe <= 0) {
    npcs.dedupe = 1;
    const n = {};
    for (const c of G.scene.children) { const b = c.userData && c.userData.bodyId; if (b && c.visible !== false) { const k = baseBody(b); n[k] = (n[k] || 0) + 1; } }
    for (let i = npcs.walkers.length - 1; i >= 0; i--) {
      const k = baseBody(npcs.walkers[i].a.root.userData.bodyId);
      if (n[k] > 1) { n[k]--; removeActor(npcs.walkers[i].a); npcs.walkers.splice(i, 1); }
    }
  }
  npcs.topUp = (npcs.topUp || 0) - dt;
  if (npcs.topUp <= 0) {
    npcs.topUp = 4;
    if (npcs.walkers.length < WALKERS) { const far = nodes.filter((n) => Math.hypot(n.x - px, n.z - pz) > 35); if (far.length) addWalker(Math.random() < 0.33, pick(far)); }
  }
  // truck
  const T = npcs.truck;
  if (T) {
    const a = T.loop[T.seg], b = T.loop[(T.seg + 1) % 4];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // it stops by you for ice cream, but not on top of your open lemonade stand (customers walk round there); and it
    // stops for anyone (or anything) in the road in front of it (2026-12-10)
    const st = G.stand, atStand = st && Math.hypot(st.x - T.x, st.z - T.z) < 12;
    const near = Math.hypot(px - T.x, pz - T.z) < 4.5 && !atStand;
    const yawT = Math.atan2(b[0] - a[0], b[1] - a[1]);
    T.stopped = near || !clearAhead(T.x, T.z, yawT, 5, 2.6, T.root);
    if (!near) { T.t += dt * 3 / len; if (T.t >= 1) { T.t = 0; T.seg = (T.seg + 1) % 4; } }
    T.x = a[0] + (b[0] - a[0]) * T.t; T.z = a[1] + (b[1] - a[1]) * T.t;
    T.root.position.set(T.x, 0, T.z);
    T.root.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  // hide far-away people
  const cx = G.camera.position.x, cz = G.camera.position.z;
  for (const a of all) {
    const p = a.root.position, far = (p.x - cx) ** 2 + (p.z - cz) ** 2 > (G.townShut ? 0 : MOBILE ? 40 * 40 : 55 * 55);
    if (a.root.userData.hide !== far) { a.root.userData.hide = far; a.body.visible = !far; }
    if (a.mesh) { const sh = (p.x - G.pos.x) ** 2 + (p.z - G.pos.z) ** 2 < (MOBILE ? 12 * 12 : 20 * 20); if (a.mesh.castShadow !== sh) a.mesh.castShadow = sh; }   // (a crowd's shadows cost more than the crowd)
  }
}
export { HOUSES };
