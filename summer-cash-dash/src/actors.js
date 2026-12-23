// CHARACTER SLOT. Every person in the game comes from makeActor(). These are simple stand-in "toy" figures
// until the user's own character models arrive. To swap in real bodies, keep the same small API:
//   const a = makeActor(opts);  scene.add(a.root);  a.update(dt, speedMetresPerSecond);
//   a.emote("😋", seconds);  a.cheer(seconds);  a.root.rotation.y = yaw   (the model faces +z)
// opts: { kid, skin, shirt, pants, hair, style: "short"|"long"|"puffs"|"bald", scale }
import * as THREE from "three";
import { emojiSprite, emojiTexture } from "./world.js";
import { pick } from "./util.js";
import { Body, bodyModel, heroDef, ADULTS, YOUNG } from "./bodies.js";
import { G as G3 } from "./ctx.js";

export const SKINS = [0xffdbac, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a1e];
export const HAIRS = [0x2b1b0e, 0x4a2c17, 0x7b4a1e, 0xc68b3e, 0xe8c07a, 0x1a1a1a, 0x9b9b9b];
export const SHIRTS = [0xff006e, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x06d6a0, 0xfb5607, 0xef476f, 0x118ab2, 0x8ac926];
export const PANTS = [0x264653, 0x1d3557, 0x6d597a, 0x386641, 0x495057, 0x7f5539];

const mats = {};
const mat = (c) => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  head: new THREE.SphereGeometry(1, 14, 10),
  hair: new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  limb: new THREE.CapsuleGeometry(0.5, 1, 3, 8)
};
let shadowTex = null;
function shadow() {
  if (!shadowTex) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, "rgba(0,0,0,0.35)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.1; m.renderOrder = 1;
  return m;
}
const part = (geo, color, sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(geo, mat(color)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; return m; };

// A townsperson. o.body = a townsfolk body id (bodies.js TOWN); otherwise one is picked: a kid or teen when o.kid,
// a grown-up otherwise, the same one every time for the same o.seed. If that body has loaded the actor is built
// from it; if not, a stand-in figure is made now and swapped for the body when it arrives (upgradeActors).
const pending = [];
// 2026-12-10 (user): "every interaction with the characters unique: no 2 of the same characters on the map at the same
// time." A picked body (no o.body) is never one somebody on the map is already wearing: the player (kid_f and the
// townsfolk kid_f_t are the same person), the cousin, friends, neighbours, shopkeepers, walkers, customers. Bodies
// some scene always shows (the flea-market sellers) are never handed out at random either.
// o.unique: if every body is taken, return null (the caller does without, or frees one: npcs.js) instead of a twin.
export const RESERVED = new Set(["cowboy_m2_t", "cowgirl_f_t", "biker_m_t", "chef_m_t", "accountant_f_t"]);   // npcs.js FLEA_BODY + the shopkeepers' (KEEPER_BODY)
export const baseBody = (id) => (id ? String(id).replace(/_t$/, "") : id);
const PEOPLE = new Set();   // every actor root made here (the check walks each one up to the scene)
const inScene = (o, sc) => { for (let p = o; p; p = p.parent) if (p === sc) return true; return false; };
export function bodiesInUse() {
  const s = new Set(), sc = G3.scene;
  // (hidden ones count too: your cousin before she arrives, the flea sellers on a weekday)
  // (2026-12-12: and people inside a group, like Mom and Dad in the house, not just the scene's top level)
  if (sc) for (const c of sc.children) { const b = c.userData && c.userData.bodyId; if (b) s.add(baseBody(b)); }
  if (sc) for (const r of PEOPLE) { if (!r.parent) { PEOPLE.delete(r); continue; } if (inScene(r, sc)) s.add(baseBody(r.userData.bodyId)); }   // (gone for good: forget them)
  return s;
}
export const peopleInScene = () => { const sc = G3.scene, out = []; if (sc) for (const r of PEOPLE) if (r.parent && inScene(r, sc)) out.push(r); return out; };
export function freeBodies(kid) {
  const used = bodiesInUse(), ok = (b) => !used.has(baseBody(b)) && !RESERVED.has(b);
  const mine = (kid ? YOUNG : ADULTS).filter(ok);
  return mine.length || !kid ? mine : ADULTS.filter(ok);   // no kid body free: a grown-up instead
}
export function makeActor(o = {}) {
  let id = o.body;
  if (!id) {
    const pool = freeBodies(o.kid);
    if (!pool.length) { if (o.unique) return null; id = pick(o.kid ? YOUNG : ADULTS); }
    else if (o.seed) { let hsh = 7; for (const ch of o.seed) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0; id = pool[hsh % pool.length]; }
    else id = pick(pool);
  }
  const M = bodyModel(id), def = heroDef(id);
  let a;
  if (M && def) a = makeHero(def, M);
  else { a = makeToy({ ...o, sex: o.sex || (def && def.sex) }); if (def) pending.push({ a, id }); }
  a.root.userData.bodyId = id; a.root.userData.person = true;
  PEOPLE.add(a.root);
  return a;
}
// A body has loaded: every stand-in waiting for it becomes the real thing, in place (same root, position, facing).
export function upgradeActors(id) {
  const M = bodyModel(id), def = heroDef(id);
  if (!M || !def) return;
  for (let i = pending.length - 1; i >= 0; i--) {
    if (pending[i].id !== id) continue;
    attachBody(pending[i].a, def, M);
    pending.splice(i, 1);
  }
}
function makeToy(o = {}) {
  const skin = o.skin ?? pick(SKINS), shirt = o.shirt ?? pick(SHIRTS), pants = o.pants ?? pick(PANTS), hair = o.hair ?? pick(HAIRS);
  // (2026-12-12: a stand-in for a Mr. never gets long hair, a Ms. never goes bald: it is who they are until the body lands)
  const style = o.style && o.sex === "m" && (o.style === "long" || o.style === "puffs") ? "short" : o.style && o.sex === "f" && o.style === "bald" ? "long" : o.style || pick(o.sex === "m" ? ["short", "short", "bald"] : o.sex === "f" ? ["long", "puffs", "long"] : ["short", "short", "long", "puffs"]);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const s = o.scale || (o.kid ? 0.72 : 0.95);
  body.scale.setScalar(s);
  // legs (pivot at the hip)
  const legs = [-0.14, 0.14].map((x) => {
    const p = new THREE.Group(); p.position.set(x, 0.92, 0);
    p.add(part(G.limb, pants, 0.24, 0.5, 0.24, 0, -0.42, 0));
    p.add(part(G.box, 0x222222, 0.24, 0.14, 0.34, 0, -0.86, 0.05));
    body.add(p); return p;
  });
  body.add(part(G.box, shirt, 0.62, 0.72, 0.36, 0, 1.28, 0));
  body.add(part(G.box, pants, 0.6, 0.16, 0.35, 0, 0.96, 0));
  const arms = [-0.41, 0.41].map((x) => {
    const p = new THREE.Group(); p.position.set(x, 1.58, 0);
    p.add(part(G.limb, shirt, 0.19, 0.38, 0.19, 0, -0.22, 0));
    p.add(part(G.head, skin, 0.1, 0.1, 0.1, 0, -0.56, 0));
    body.add(p); return p;
  });
  const head = new THREE.Group(); head.position.set(0, 2.0, 0); body.add(head);
  head.add(part(G.head, skin, 0.34, 0.36, 0.34, 0, 0, 0));
  for (const x of [-0.12, 0.12]) head.add(part(G.box, 0x1b1b1b, 0.06, 0.08, 0.03, x, 0.03, 0.32));
  head.add(part(G.box, 0xd16b6b, 0.12, 0.03, 0.03, 0, -0.12, 0.31));
  if (style !== "bald") head.add(part(G.hair, hair, 0.37, 0.39, 0.37, 0, 0.02, -0.01));
  if (style === "long") head.add(part(G.box, hair, 0.62, 0.62, 0.18, 0, -0.25, -0.24));
  if (style === "puffs") for (const x of [-0.3, 0.3]) head.add(part(G.head, hair, 0.16, 0.16, 0.16, x, 0.25, -0.05));
  root.add(shadow());

  const a = {
    root, body, legs, arms, head, phase: Math.random() * 6, cheerT: 0, emoteS: null, emoteT: 0, height: 2.35 * s,
    update(dt, speed = 0) {
      const k = Math.min(1, speed / 3.5);
      a.phase += dt * (4 + speed * 2.2);
      const sw = Math.sin(a.phase) * 0.75 * k;
      a.legs[0].rotation.x = sw; a.legs[1].rotation.x = -sw;
      if (a.cheerT > 0) {
        a.cheerT -= dt;
        const w = Math.sin(a.phase * 2) * 0.25;
        a.arms[0].rotation.set(0, 0, -2.6 + w); a.arms[1].rotation.set(0, 0, 2.6 - w);
        a.body.position.y = Math.abs(Math.sin(a.phase * 1.6)) * 0.25;
      } else {
        a.arms[0].rotation.set(-sw * 0.9, 0, -0.08); a.arms[1].rotation.set(sw * 0.9, 0, 0.08);
        a.body.position.y = speed > 0.2 ? Math.abs(Math.sin(a.phase)) * 0.06 : Math.sin(a.phase * 0.5) * 0.015;
      }
      if (a.emoteS) {
        a.emoteT -= dt;
        a.emoteS.position.y = a.height + 0.55 + Math.max(0, 0.3 - (2.2 - a.emoteT) * 0.6);
        if (a.emoteT <= 0) { a.root.remove(a.emoteS); a.emoteS = null; }
      }
    },
    emote(e, secs = 2.2) {
      if (a.emoteS) a.root.remove(a.emoteS);
      a.emoteS = emojiSprite(e, 0.9); a.emoteS.position.y = a.height + 0.6;
      a.root.add(a.emoteS); a.emoteT = secs;
    },
    cheer(secs = 1.5) { a.cheerT = secs; }
  };
  return a;
}

// The user's own characters (bodies.js): same API as makeActor, plus hold(key) / play(key) for clips.
// def = a HEROES entry, M = its loaded model (loadBody).
export function makeHero(def, M) {
  const root = new THREE.Group();
  root.add(shadow());
  const a = {
    root, body: null, emoteS: null, emoteT: 0, height: def.h, cheerT: 0,
    emote(e, secs = 2.2) {
      if (a.emoteS) a.root.remove(a.emoteS);
      a.emoteS = emojiSprite(e, 0.9); a.emoteS.position.y = a.height + 0.6;
      a.root.add(a.emoteS); a.emoteT = secs;
    }
  };
  attachBody(a, def, M);
  return a;
}
// Put a real body into an actor (new, or a stand-in being swapped): the clip player drives it from then on.
function attachBody(a, def, M) {
  const b = new Body(M, def.sex, def.h);
  if (a.body) { b.body.visible = a.body.visible; a.root.remove(a.body); }
  a.root.add(b.body);
  a.body = b.body; a.hero = b; a.mesh = b.mesh; a.height = def.h; a.bodyId = def.id;
  a.update = (dt, speed = 0) => {
    if (b.body.visible) {   // hidden far away: no point posing it
      // somebody standing still a way off breathes at a third of the frames (you can't see it; it adds up in a crowd)
      const c = G3.camera && G3.camera.position, p = a.root.position;
      const slow = c && speed < 0.15 && !a.root.userData.me && !b.shot && !b.held && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > 196;
      a.owed = (a.owed || 0) + dt; a.tick = ((a.tick || 0) + 1) % 3;
      if (!slow || !a.tick) { b.update(a.owed, speed); a.owed = 0; }
    } else a.owed = 0;
    if (a.emoteS) {
      a.emoteT -= dt;
      a.emoteS.position.y = a.height + 0.55 + Math.max(0, 0.3 - (2.2 - a.emoteT) * 0.6);
      if (a.emoteT <= 0) { a.root.remove(a.emoteS); a.emoteS = null; }
    }
  };
  a.cheer = () => { if (!b.shot) b.play("victory", 1.6); };
  a.hold = (k, rate) => b.hold(k, rate);
  a.carry = (style) => b.carry(style);
  a.arms = (k, rate, from, to) => b.arms(k, rate, from, to);
  a.play = (k, rate, to, o) => b.play(k, rate, to, o);
  a.has = (k) => !!M.clips[k];
  // (2026-12-12: a body that lands mid-scene keeps the pose its stand-in was given: Dad stood up at the dinner table)
  if (a.holding && M.clips[a.holding]) b.hold(a.holding);
  // a bone by its Mixamo name (no prefix), e.g. "LeftHand"; null if this body hasn't got it
  a.bone = (n) => { const i = M.BN[n]; return i === undefined ? null : b.bones[i]; };
}

// A dog for dog-walking, the shelter and the puppy dream.
export function makeDog(color = 0xc68642, scale = 1) {
  const root = new THREE.Group(); const b = new THREE.Group(); root.add(b); b.scale.setScalar(scale);
  // Round torso, bib, hocks and a hinged head. Keep the original trick/pose contract.
  const cream=0xffedcf, dark=0x34242a, ear=color===0x3d3d3d?0x22202b:color===0xf1e3c6?0xb47945:0x804329;
  const oval=(p,c,x,y,z,w,h,d)=>{
    const m=part(G.head,c,w,h,d,x,y,z); p.add(m);return m;
  };
  oval(b,color,0,.486,0,.235,.226,.437);
  oval(b,cream,0,.455,.299,.187,.203,.154);
  oval(b,color,0,.651,.315,.185,.22,.17);
  oval(b,color===0x3d3d3d?0x19caba:0xde3355,0,.662,.328,.197,.058,.185);
  oval(b,0xf5be38,0,.622,.515,.045,.049,.014);
  const head=new THREE.Group();head.position.set(0,.817,.423);b.add(head);
  oval(head,color,0,0,0,.234,.213,.216);
  oval(head,cream,0,-.043,.176,.151,.115,.12);
  oval(head,dark,0,-.021,.289,.065,.042,.034);
  oval(head,0xff808c,0,-.133,.244,.048,.051,.028);
  const ears=[], eyes=[];
  for(const s of [-1,1]){
    oval(head,cream,.091*s,.105,.146,.054,.026,.032);
    const eye=new THREE.Group();eye.position.set(s*.098,.036,.189);head.add(eye);eyes.push(eye);
    oval(eye,dark,0,0,0,.039,.046,.032);
    oval(eye,0xffffff,-.01,.016,.028,.011,.013,.008);
    const e=oval(head,ear,s*.209,.003,-.016,.083,.177,.117);
    e.rotation.z=s*.27;ears.push(e);
  }
  const legs=[];
  for(const x of [-.143,.143])for(const z of [-.264,.264]){
    const l=new THREE.Group();l.position.set(x,.365,z);b.add(l);legs.push(l);
    oval(l,color,0,-.105,0,.081,.18,.087);
    oval(l,cream,0,-.291,.025,.084,.077,.109);
  }
  const tail=new THREE.Group();tail.position.set(0,.557,-.326); b.add(tail);
  oval(tail,color,0,.087,-.146,.056,.061,.212).rotation.x=.57;
  oval(tail,cream,0,.199,-.29,.047,.049,.093).rotation.x=.91;
  root.add(shadow());
  root.userData.person = true; root.userData.r = 0.45 * scale;   // solid to people and cars (solid.js)
  let ph = Math.random() * 6;
  return {
    // pose (2026-12-12): "sit" = rear down, front legs straight, nose up (in the golf cart, waiting by you);
    // "hop" = legs tucked mid-jump; "beg" = up on the back legs (a trick); "roll" = over on its back (a trick)
    root, update(dt, speed = 0, pose = null) {
      ph += dt * (6 + speed * 3);
      const k = Math.min(1, speed / 3);
      const sit = pose === "sit" ? 1 : pose === "beg" ? 2 : 0;
      // legs: i = 0 back-left, 1 front-left, 2 back-right, 3 front-right
      legs.forEach((l, i) => {
        const back = i % 2 === 0;
        l.rotation.x = pose === "hop" ? (back ? -0.9 : 0.9) : sit ? (back ? 1.25 : sit === 2 ? -1.1 : 0.35) : pose === "roll" ? Math.sin(ph * 1.5 + i) * 0.5 : Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * 0.7 * k;
      });
      head.rotation.z = Math.sin(ph*.29)*.077;
      head.rotation.x = Math.cos(ph*.48)*.063 - (sit ? .104 : 0);
      ears.forEach(e=>e.rotation.x=.18*k*Math.sin(ph));
      eyes.forEach(e=>e.scale.y=ph%23<.75?.11:1);
      tail.rotation.y = Math.sin(ph * (sit ? 3 : 2.2)) * 0.6;
      const tilt = sit === 2 ? -1.0 : sit ? -0.5 : 0;
      b.rotation.x += (tilt - b.rotation.x) * Math.min(1, dt * 10);
      b.rotation.z += ((pose === "roll" ? Math.PI : 0) - b.rotation.z) * Math.min(1, dt * 8);
      b.position.y = sit === 2 ? 0.2 * scale : sit ? 0.12 * scale : pose === "roll" ? 1.0 * scale : speed > 0.2 ? Math.abs(Math.sin(ph)) * 0.05 : 0;
    }
  };
}
export { emojiTexture };
