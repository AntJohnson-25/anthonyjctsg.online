// Real characters: the user's Meshy bodies, rigged in Mixamo, packed by tools/build-char.mjs + tools/pack-char.py into
// Work/chars/<id>.js (SM.BODY), animated by the Mixamo clips in Work/chars/clips.js (tools/pick-clips.mjs).
// A lean copy of Run It Up's src/chars.js: same data format, same sampling, no LOD, guns or props.
// Bodies face +z (Mixamo), the same as the stand-in figures; loops play in place and the game moves the root.
import * as THREE from "three";
import { MOBILE } from "./ctx.js";

const SM = (globalThis.SM = globalThis.SM || {});
export const HEROES = [
  // heights in this world's units (it is built ~1.3x real size; the stand-in grown-ups are ~2.2)
  { id: "kid_f", sex: "f", h: 1.8, name: "Kid", icon: "👧" },
  { id: "kid_m", sex: "m", h: 1.8, name: "Kid", icon: "👦" },
  { id: "teen_f", sex: "f", h: 2.1, name: "Teen", icon: "👩" },
  { id: "teen_m", sex: "m", h: 2.1, name: "Teen", icon: "👨" },
  // 2026-12-09: the user's daughter (Meshy from her photo, rigged in Mixamo); the youngest hero, so a touch shorter
  { id: "nala", sex: "f", h: 1.7, name: "Nala", icon: "👧" },
  // 2026-12-10: Nala's cousin Elle (the user's family: Meshy from Downloads\elle2.jpg, rigged by the user in Mixamo)
  { id: "elle", sex: "f", h: 1.7, name: "Elle", icon: "👧" }
];
// 2026-12-10 round 3: Elle (Nala's cousin, from the user's photo; Meshy F:\Assets\meshy\scd-elle). Flip to true and add her
// HEROES entry once the user's Mixamo rig is packed (Work/chars/elle.js + elle_t.js): until then she's a stand-in body.
export const ELLE_READY = true;   // packed 2026-12-10 (Work/chars/elle.js + elle_t.js)
export const heroDef = (id) => HEROES.find((x) => x.id === id) || TOWN[id] || null;
// Townsfolk: the slimmed copies (tools/slim-char.mjs, ~5k triangles, 512 px skins). Grown-ups ~2.2 tall here.
export const TOWN = {};
const town = (id, sex, h) => { TOWN[id] = { id, sex, h }; };
town("elder_f_t", "f", 2.05);   // Grandma Lou (Run It Up's elder_f, shared library)
for (const id of ["accountant_f", "analyst_f", "athleisure_f1", "athleisure_f2", "athleisure_f3", "athleisure_f4", "cowgirl_f"]) town(id + "_t", "f", 2.15);
for (const id of ["beach_m", "biker_m", "chef_m", "cowboy_m1", "cowboy_m2"]) town(id + "_t", "m", 2.3);
// 2026-12-08 shopkeepers that look the part (Run It Up's universal extras + the library's farmer)
for (const id of ["auntie_f", "scrubs_f"]) town(id + "_t", "f", 2.15);
for (const id of ["hoodie_m", "polo_m", "farmer_m"]) town(id + "_t", "m", 2.3);
for (const h of HEROES) town(h.id + "_t", h.sex, h.h);
// 2026-12-10 (user): the first Elle model (Meshy from the 1st photo, rigged in Mixamo) is a friend kid now: Zoe
town("kid_f3_t", "f", 1.75);
// 2026-12-12 (user): the 12- and 10-year-old from the Spot Kick soccer game (friends Mateo + Leo, econ.js FRIENDS)
town("kid_m2_t", "m", 1.85); town("kid_m3_t", "m", 1.7);
// 2026-12-10 (user): "no 2 of the same characters on the map at the same time": 15 more everyday grown-ups from the shared
// library (Run It Up's packed bodies; QA'd front + texture for logos / club wear). Real heights x1.3 (this world's scale).
for (const [id, sx, h] of [["patron_m1", "m", 1.83], ["patron_m2", "m", 1.8], ["courier_m", "m", 1.72], ["construction_m", "m", 1.82], ["elder_m", "m", 1.76],
  ["exec_f", "f", 1.68], ["exec_m", "m", 1.85], ["mx_f2", "f", 1.63], ["mx_m2", "m", 1.7], ["mx_m3", "m", 1.78], ["mx_m4", "m", 1.68],
  ["barista1", "m", 1.78], ["barista2", "f", 1.66], ["hijab_f", "f", 1.63], ["track_m", "m", 1.8]]) town(id + "_t", sx, +(h * 1.3).toFixed(2));
// 2026-12-10 (user): "use some characters we have for parents, a man and a woman." Mom and Dad at home (home.js), from
// Run It Up's packed library (same body format): mx_m1 grey tee + jeans, mx_f1 teal top + black trousers.
export const PARENTS = { dad: "mx_m1", mom: "mx_f1" };
town(PARENTS.dad, "m", 2.3); town(PARENTS.mom, "f", 2.15);
// the shop-only bodies stay behind their counters (no second Coach Dan strolling past); Mom and Dad stay home
const SHOP_ONLY = new Set(["auntie_f_t", "scrubs_f_t", "hoodie_m_t", "polo_m_t", "farmer_m_t", PARENTS.dad, PARENTS.mom]);
export const ADULTS = Object.keys(TOWN).filter((id) => !/^(kid|teen|elder)_|^(nala|elle)_/.test(id) && !SHOP_ONLY.has(id));
// (Nala is the user's own child: she is only ever the player, never a random kid walking round town)
// (Nala and Elle are the user's family: only ever the player or the visiting cousin, never a random kid in town)
export const YOUNG = [...HEROES.filter((h) => h.id !== "nala" && h.id !== "elle").map((h) => h.id + "_t"), "kid_m2_t", "kid_m3_t"];
// Load every townsfolk body one after another in the background (first the ones in `first`), calling onEach(id) as
// each arrives so the stand-ins can be swapped for it. A failed one is skipped (its stand-ins stay).
export async function loadTown(onEach, first = []) {
  const order = [...new Set([...first, ...Object.keys(TOWN)])];
  for (const id of order) {
    try { await loadBody(id); onEach(id); } catch (e) { console.warn("[Summer Cash Dash] townsfolk " + id + ": " + e.message); }
    // let a frame or two through between bodies; on a tablet the strangers come slower (each one is a hiccup)
    await new Promise((r) => setTimeout(r, !MOBILE ? 120 : first.includes(id) ? 60 : 350));
  }
}
const LOOPS = new Set(["m_idle", "m_walk", "m_run", "f_idle", "f_walk", "f_run", "dance_hiphop", "kneel", "bartend",
  "box_idle", "box_walk", "pushing", "push", "pull_heavy", "moving_object", "ladder_climb",
  // 2026-12-10 round 3: dance time, clapping along, the weekly report, the pool, phones, feeling sick, play time
  "dance_hh", "dance_robot", "dance_wave", "dance_house", "dance_arms", "dance_swing", "clapping", "writing", "swim", "tread",
  "device", "f_idle_ph", "m_idle_ph", "sad_idle", "sit_laugh"]);
const BLEND = 0.2;

const loading = {};
function script(src) {
  return loading[src] || (loading[src] = new Promise((res, rej) => {
    const el = document.createElement("script");
    el.src = src; el.onload = res; el.onerror = () => { delete loading[src]; rej(new Error("Could not load " + src)); };
    document.head.appendChild(el);
  }));
}
export const bodyReady = (id) => !!models[id];
export const bodyModel = (id) => models[id] || null;
export async function loadBody(id) {
  if (models[id]) return models[id];
  if (!globalThis.SCD_CLIPS) await script("chars/clips.js");
  if (!SM.BODY || !SM.BODY[id]) await script("chars/" + id + ".js");
  return model(id);
}

// STANDING RULE (Meshy bodies, every game): a SHORT mip chain. Meshy lays the skin out as islands that touch with no
// gutter; a full mip chain bleeds white shoe/skin islands into dark cloth (white streaks), no mips at all shimmers.
// On a phone/tablet the top level is first shrunk to 1024 px (GPU memory; the screen is small anyway).
const TEX_CAP = MOBILE ? 1024 : 4096;
export function shortMips(tx) {
  let img = tx.image;
  tx.generateMipmaps = false;
  if (!img || !img.width) { tx.minFilter = THREE.LinearFilter; return; }
  if (img.width > TEX_CAP) {
    const k = TEX_CAP / img.width, c = document.createElement("canvas");
    c.width = TEX_CAP; c.height = Math.round(img.height * k);
    const g = c.getContext("2d");
    if (g) { g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height); if (img.close) img.close(); img = tx.image = c; }
  }
  const levels = [img];
  let w = img.width, h = img.height, src = img;
  for (let i = 0; i < 2 && w > 1; i++) {
    w >>= 1; h >>= 1;
    // three.js r188 leaves the flip setting of whatever it uploaded last when the picture is an ImageBitmap (vehicles.js),
    // so canvas levels under one can land upside down (cars turn to shards a few metres away): bitmaps under a bitmap.
    const off = typeof OffscreenCanvas !== "undefined" && typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap;
    const c = off ? new OffscreenCanvas(w, h) : document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h);
    levels.push(src = off ? c.transferToImageBitmap() : c);
  }
  tx.mipmaps = levels;
  tx.minFilter = THREE.LinearMipmapLinearFilter;
}

// Crisp Meshy skins (Run It Up's chars.js recipe): the short mip chain is sampled with a negative LOD bias, so cloth
// folds, faces and print stay sharp at follow-cam range instead of dropping to a soft smaller level.
const CHAR_BIAS = -0.7;
export function sharpen(mat, bias) {
  const b = bias.toFixed(2);
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>",
      THREE.ShaderChunk.map_fragment.replace("texture2D( map, vMapUv )", "texture2D( map, vMapUv, " + b + " )"));
  };
  mat.customProgramCacheKey = () => "sharp" + b;
}

const models = {};
function model(id) {
  const D = SM.BODY[id];
  const M = { id, D, BN: {} };
  D.bones.forEach((b, i) => { M.BN[b.name] = i; });
  const raw = atob(D.bin), bin = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
  const nv = D.verts, buf = bin.buffer;
  let o = 0;
  const take = (Type, n) => { const a = new Type(buf, o, n); o += n * Type.BYTES_PER_ELEMENT; return a; };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(take(Float32Array, nv * 3), 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(take(Float32Array, nv * 2), 2));
  geo.setAttribute("normal", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(Int8Array, nv * 4), 4), 3, 0, true));
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(take(Uint8Array, nv * 4), 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(take(Uint8Array, nv * 4), 4, true));
  geo.setIndex(new THREE.BufferAttribute(take(D.wideIndex ? Uint32Array : Uint16Array, D.index), 1));
  D.groups.forEach((n, m) => geo.addGroup(D.groups.slice(0, m).reduce((a, b) => a + b, 0), n, m));
  geo.computeBoundingSphere();
  D.bin = null;
  M.geo = geo;
  M.cull = geo.boundingSphere.clone(); M.cull.radius *= 1.7;
  M.mats = D.materials.map((m) => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.02 });
    for (const slot of Object.keys(m.tex)) {
      const img = new Image(), tx = new THREE.Texture(img);
      if (slot === "map") tx.colorSpace = THREE.SRGBColorSpace;
      tx.anisotropy = 4;
      if (D.noMip) { tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; }
      img.onload = () => { if (D.noMip) shortMips(tx); tx.needsUpdate = true; };
      img.src = m.tex[slot];
      mat[slot] = tx;
    }
    if (D.noMip && mat.map) sharpen(mat, CHAR_BIAS);
    return mat;
  });
  M.inverses = D.inverses.map((e) => new THREE.Matrix4().fromArray(e));
  M.nb = D.bones.length;
  M.rest = new Float32Array(M.nb * 4);
  D.bones.forEach((b, i) => M.rest.set(b.q, i * 4));
  M.hipsRest = D.bones[M.BN.Hips].p;
  // head-top height in the rest pose, for scaling to the size asked
  const objs = D.bones.map((b) => { const ob = new THREE.Object3D(); ob.position.fromArray(b.p); ob.quaternion.fromArray(b.q); ob.scale.fromArray(b.s); return ob; });
  const holder = new THREE.Object3D();
  D.bones.forEach((b, i) => (b.parent >= 0 ? objs[b.parent] : holder).add(objs[i]));
  holder.updateMatrixWorld(true);
  const top = M.BN.HeadTop_End ?? M.BN.Head;
  M.headY = new THREE.Vector3().setFromMatrixPosition(objs[top].matrixWorld).y || D.height;
  M.clips = {};
  const CL = globalThis.SCD_CLIPS || {};
  for (const k of Object.keys(CL)) {
    const c = CL[k];
    // fps: long loops are stored at 15 fps to keep clips.js small (tools/pick-clips.mjs HALF)
    const cl = { key: k, dur: c.dur, n: c.n, fps: c.fps || globalThis.SCD_CLIP_FPS || 30, q: [], hp: null, s: M.hipsRest[1] / (c.hipsRest || M.hipsRest[1]), loop: LOOPS.has(k) };
    for (const tr of c.tracks) {
      const f = tr.f || (tr.f = new Float32Array(tr.v));
      if (tr.k === "hp") { cl.hp = f; continue; }
      const bi = M.BN[tr.b];
      if (bi !== undefined) cl.q.push({ i: bi, v: f });
    }
    M.clips[k] = cl;
  }
  return (models[id] = M);
}

const QS = new Float32Array(4), FR = { a: 0, b: 0, u: 0 };
function frameOf(cl, t) {
  const f = Math.max(0, Math.min(cl.n - 1, t * cl.fps)), a = Math.floor(f);
  FR.a = a; FR.b = Math.min(cl.n - 1, a + 1); FR.u = f - a;
  return FR;
}
function sample(cl, t, out, w) {
  const F = frameOf(cl, t), a = F.a * 4, b = F.b * 4, u = F.u;
  for (const tr of cl.q) {
    if (w >= 1) THREE.Quaternion.slerpFlat(out, tr.i * 4, tr.v, a, tr.v, b, u);
    else { THREE.Quaternion.slerpFlat(QS, 0, tr.v, a, tr.v, b, u); THREE.Quaternion.slerpFlat(out, tr.i * 4, out, tr.i * 4, QS, 0, w); }
  }
}
function sampleMask(cl, t, out, mask, w = 1) {
  const F = frameOf(cl, t), a = F.a * 4, b = F.b * 4, u = F.u;
  for (const tr of cl.q) if (mask.has(tr.i)) {
    if (w >= 1) THREE.Quaternion.slerpFlat(out, tr.i * 4, tr.v, a, tr.v, b, u);
    else { THREE.Quaternion.slerpFlat(QS, 0, tr.v, a, tr.v, b, u); THREE.Quaternion.slerpFlat(out, tr.i * 4, out, tr.i * 4, QS, 0, w); }
  }
}
function hipsY(cl, t) {
  if (!cl.hp) return null;
  const F = frameOf(cl, t), v = cl.hp, a = F.a * 3 + 1, b = F.b * 3 + 1;
  return (v[a] + (v[b] - v[a]) * F.u) * cl.s;
}

// One animated body: a THREE.Group (`body`) to put inside an actor's root. update(dt, speed m/s), play(key) one-shot,
// hold(key) a loop that overrides walking (null to let go).
export class Body {
  constructor(M, sex, height) {
    this.M = M; this.sex = sex;
    this.body = new THREE.Group();
    this.body.scale.setScalar(height / M.headY);
    // (hidden, or far away: don't work out where 65 bones are for nobody to see; 40-odd people did, every frame)
    this.body.updateMatrixWorld = function (f) { if (this.visible && (!this.parent || this.parent.visible)) THREE.Object3D.prototype.updateMatrixWorld.call(this, f); };
    this.bones = M.D.bones.map((b) => { const bone = new THREE.Bone(); bone.name = b.name; bone.position.fromArray(b.p); bone.quaternion.fromArray(b.q); bone.scale.fromArray(b.s); return bone; });
    M.D.bones.forEach((b, i) => (b.parent >= 0 ? this.bones[b.parent] : this.body).add(this.bones[i]));
    this.mesh = new THREE.SkinnedMesh(M.geo, M.mats);
    this.mesh.castShadow = true;
    this.mesh.boundingSphere = M.cull;
    this.body.add(this.mesh);
    this.body.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones, M.inverses), new THREE.Matrix4());
    this.q = new Float32Array(M.nb * 4);
    this.base = null; this.prev = null; this.blend = 1; this.held = null; this.shot = null;
    this.setBase(sex + "_idle", Math.random() * 3);
  }
  setBase(key, t) {
    const cl = this.M.clips[key];
    if (!cl || (this.base && this.base.cl === cl)) return;
    if (this.base) {
      this.prev = { cl: this.base.cl, t: this.base.t }; this.blend = 0;
      if (t === undefined && /walk|run/.test(key) && /walk|run/.test(this.base.cl.key)) t = (this.base.t / this.base.cl.dur) * cl.dur;
    }
    this.base = { cl, t: t || 0 };
  }
  // a loop that overrides walking; rate < 0 plays it backwards (2026-12-10: climbing down the treehouse ladder)
  hold(key, rate = 1) { this.held = key || null; this.heldRate = rate; }
  // 2026-12-09: a carry style that replaces idle/walk/run while it's set: { idle, walk, speed } (speed = the m/s the walk
  // clip's feet match), e.g. pushing the mower or carrying a box. null = back to normal.
  carry(style) { this.loco = style || null; }
  // 2026-12-12 (user: "the family should all be seated at the table eating and drinking"): the arms only, once, over
  // whatever the body is doing (sitting included): a bite, a sip. from/to = the part of the clip to use.
  arms(key, rate = 1, from = 0, to) {
    const cl = this.M.clips[key]; if (!cl) return 0;
    this.armShot = { cl, t: from, rate, end: Math.min(cl.dur, to || cl.dur), from, w: 0 };
    return (this.armShot.end - from) / rate;
  }
  // a one-shot over whatever is playing; `to` cuts it short (seconds into the clip), e.g. the handshake's slow settle
  // o.from = start that far into the clip; o.flat = keep the hips at their rest height (the game moves the body)
  play(key, rate = 1, to, o = {}) {
    const cl = this.M.clips[key];
    if (!cl) return 0;
    const end = Math.min(cl.dur, to || cl.dur), from = Math.max(0, Math.min(end, o.from || 0));
    this.shot = { cl, t: from, rate, w: 0, end, flat: !!o.flat };
    return (end - from) / rate;
  }
  update(dt, speed = 0) {
    const M = this.M, x = this.sex;
    let key, rate = 1;
    const L = this.loco;
    if (this.held && M.clips[this.held]) { key = this.held; rate = this.heldRate || 1; }
    else if (L && M.clips[L.walk] && speed >= 0.15) { key = L.walk; rate = Math.max(0.6, Math.min(1.8, speed / (L.speed || 2))); }
    else if (L && M.clips[L.idle] && speed < 0.15) key = L.idle;
    else if (speed < 0.15) key = x + "_idle";
    // the stride is the clip's; this world is ~1.3x real size, so the feet are matched by eye
    else if (speed < 3.2) { key = x + "_walk"; rate = Math.max(0.7, Math.min(1.7, speed / 2.2)); }
    else { key = x + "_run"; rate = Math.max(0.75, Math.min(1.5, speed / 5.2)); }
    this.setBase(key);
    const b = this.base;
    b.t = b.cl.loop ? (((b.t + dt * rate) % b.cl.dur) + b.cl.dur) % b.cl.dur : Math.max(0, Math.min(b.cl.dur, b.t + dt * rate));
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / BLEND);
    const q = this.q;
    q.set(M.rest);
    if (this.prev && this.blend < 1) {
      this.prev.t = this.prev.cl.loop ? (this.prev.t + dt) % this.prev.cl.dur : Math.min(this.prev.cl.dur, this.prev.t + dt);
      sample(this.prev.cl, this.prev.t, q, 1);
      sample(b.cl, b.t, q, this.blend * this.blend * (3 - 2 * this.blend));
    } else sample(b.cl, b.t, q, 1);
    // 2026-12-10 round 3 (user: mowing "leans forward inside the handlebars"): a carry style with `arms` keeps the normal
    // upright walk / idle and takes only the shoulders, arms and hands from that clip (hands out on the handlebar)
    if (L && L.arms && M.clips[L.arms] && !this.held) {
      const ac = M.clips[L.arms];
      this.armT = ((this.armT || 0) + dt) % ac.dur;
      if (!M.armMask) M.armMask = new Set(Object.entries(M.BN).filter(([n]) => /Shoulder|Arm|Hand/.test(n)).map(([, i]) => i));
      sampleMask(ac, L.armsAt ?? this.armT, q, M.armMask);
    }
    const as = this.armShot;
    if (as) {
      as.t = Math.min(as.end, as.t + dt * as.rate);
      if (!M.armMask) M.armMask = new Set(Object.entries(M.BN).filter(([n]) => /Shoulder|Arm|Hand/.test(n)).map(([, i]) => i));
      const w = Math.max(0, Math.min(1, (as.t - as.from) / 0.35, (as.end - as.t) / 0.35));
      sampleMask(as.cl, as.t, q, M.armMask, w);
      if (as.t >= as.end) this.armShot = null;
    }
    let hy = hipsY(b.cl, b.t) ?? M.hipsRest[1];
    const s = this.shot;
    if (s) {
      const end = s.end || s.cl.dur;
      s.t = Math.min(end, s.t + dt * s.rate);
      s.w = Math.min(1, s.w + dt / 0.15);
      const w = Math.max(0, Math.min(s.w, (end - s.t) / 0.2));
      sample(s.cl, s.t, q, w);
      const h = s.flat ? M.hipsRest[1] : hipsY(s.cl, s.t);
      if (h !== null) hy += (h - hy) * w;
      if (s.t >= end) this.shot = null;
    }
    for (let i = 0; i < M.nb; i++) this.bones[i].quaternion.fromArray(q, i * 4);
    this.bones[M.BN.Hips].position.set(M.hipsRest[0], hy, M.hipsRest[2]);
  }
}
