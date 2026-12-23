// 2026-12-10 (user): "make the house enterable, the room should be upstairs and based on the gender of the selected
// character" ... "high detail inside the house please, we tap a button to lie down in the bed, we can use some
// characters we have for parents, a man and a woman."
//
// The home house is no longer a solid box in the town batch (world.js houseLot skips it): it's built here as a real
// shell with a doorway, a ground floor (living room + kitchen + a workbench nook), a staircase you walk up, and an
// upstairs bedroom (a girl's room or a boy's room, rebuilt whenever the player's kid changes, with their name over the
// bed). Mom (mx_f1) cooks at the stove and Dad (mx_m1) sits on the sofa: Run It Up's library bodies.
//
// 2026-12-22 (user: "when inside the house it should be a direct camera view, i dont like the aerial view"): the rooms
// are full height with ceilings now, the front door swings open for you, and homeCam() looks from behind the kid at their
// own eye level (or through their eyes). The old view, for the record:
// Inside, the view was a dollhouse cut-away: the roof lifts off, the floor above you hides, the walls on the camera's
// side drop to a low band and the far walls stay full height (with their windows, pictures and posters).
//
// Everything is laid out in the house's own frame: u across (-4.75 .. 4.75), v front-to-back (+3.5 = the front wall,
// where the door is), y up. root (a THREE.Group) puts that frame on the lot.
import * as THREE from "three";
import { Batch, GEO, SURF, vcMat } from "./batch.js";
import { house } from "./town.js";
import { makeActor } from "./actors.js";
import { PARENTS } from "./bodies.js";
import { panel, btn, h } from "./ui.js";
import { sfx } from "./audio.js";

const HW = 4.75, HD = 3.5, IU = 4.55, IV = 3.3;      // outside half-sizes; inside faces of the walls
const GF = 0.47, UF = 3.42, TOP = 6.17;              // ground floor top, upstairs floor top, wall top
const DOORW = 0.7, DOORH = 2.45;                     // the doorway: u -0.7 .. 0.7, up to 2.45
const ST = { u0: -4.55, u1: -3.45, bot: 1.3, top: -2.2 };   // the stairs: a 1.1 m run along the left wall, up toward the back
const RAILU = -3.35;                                 // upstairs: the railing between the stairwell and the bedroom
const RISE = UF - GF, RUN = ST.bot - ST.top, NSTEP = 15, R = 0.3;
const BANDS = { GL: [0.45, 1.15], GH: [1.15, UF], UL: [UF, UF + 0.63], UH: [UF + 0.63, TOP] };
const SIDES = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };
const WHITE = 0xffffff, TRIM = 0xf8f9fa;

export const HOME = { built: false, GF, UF };
let slabG = null, door = null;
let root, hs, ry = 0, cs = 1, sn = 0, groundIn, upperIn, roof, cover, cover2 = null, bedSex = null, bedName = null;
const band = {};                                     // band[side][GL|GH|UL|UH] = THREE.Group
let solidsG = [], solidsU = [];
const parents = {};

// ---------------------------------------------------------------- frames
export const toL = (x, z) => { const dx = x - hs.x, dz = z - hs.z; return { u: dx * cs - dz * sn, v: dx * sn + dz * cs }; };
export const toW = (u, v) => ({ x: hs.x + u * cs + v * sn, z: hs.z - u * sn + v * cs });
const yawW = (a) => a + ry;                          // a heading in the house frame -> in the world
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// higher-detail shapes for in here (the town batch uses 8-12 sided ones)
const HG = {
  ball: new THREE.SphereGeometry(1, 24, 16),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0),
  cylT: new THREE.CylinderGeometry(0.7, 1, 1, 24).translate(0, 0.5, 0),
  cone: new THREE.CylinderGeometry(0.55, 1, 1, 24, 1, true).translate(0, 0.5, 0),
  disc: new THREE.CylinderGeometry(1, 1, 1, 48).translate(0, 0.5, 0),
  torus: new THREE.TorusGeometry(1, 0.08, 12, 40),
  soft: softBox(0.16), softer: softBox(0.3)
};
// a box with rounded edges (cushions, mattress, pillows, bean bags): the corners pulled onto spheres of radius r
function softBox(r) {
  const g = new THREE.BoxGeometry(1, 1, 1, 8, 8, 8), p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    q.set(clamp(v.x, -0.5 + r, 0.5 - r), clamp(v.y, -0.5 + r, 0.5 - r), clamp(v.z, -0.5 + r, 0.5 - r));
    const d = v.clone().sub(q); if (d.lengthSq() > 1e-9) v.copy(q).add(d.normalize().multiplyScalar(r));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g.translate(0, 0.5, 0);
}
// a piece of furniture's own frame: x across it, z out of its front; a = which way its front faces (house frame)
function at(B, u0, v0, a = 0) {
  const c = Math.cos(a), s = Math.sin(a);
  return (geo, x, y, z, sx, sy, sz, col, ryy = 0, rx = 0, rz = 0) => B.add(geo, u0 + x * c + z * s, y, v0 - x * s + z * c, sx, sy, sz, col, ryy + a, rx, rz);
}
const FACE = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };   // a heading that looks OUT of that wall
// a point on a wall's inside face: a = along the wall, d = how far into the room
function onWall(side, a, d) {
  const [nu, nv] = SIDES[side];
  return nu ? { u: nu * (IU - d), v: a } : { u: a, v: nv * (IV - d) };
}
function canvasTex(w, hh, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = hh;
  draw(c.getContext("2d"), w, hh);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// a textured card: on a wall (side, a = along it, y = its middle) or flat on a floor (side = null, u/v given as a/y)
function card(group, tex, w, hh, side, a, y, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: !!o.alpha, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  if (side) { const p = onWall(side, a, (o.d || 0) + 0.012); m.position.set(p.u, y, p.v); m.rotation.y = FACE[side] + Math.PI; }
  else { m.position.set(a, (o.y || GF) + 0.012, y); m.rotation.x = -Math.PI / 2; m.rotation.z = o.rot || 0; }
  m.receiveShadow = true;
  group.add(m);
  return m;
}
const emojiFont = (px) => px + "px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";

// ---------------------------------------------------------------- textures
function posterTex(kind) {
  const P = {
    unicorn: ["🦄", "BE KIND", "#ff8fc8", "#fff0f8"], heart: ["💖", "DREAM BIG", "#b388ff", "#f7f0ff"], star: ["🌟", "SHINE!", "#ffbe0b", "#fffbe8"],
    butterfly: ["🦋", "FLY HIGH", "#4cc9f0", "#effbff"], rocket: ["🚀", "TO THE MOON", "#3a86ff", "#0b1d3a"], soccer: ["⚽", "GOAL!", "#2ec4b6", "#eafff8"],
    dino: ["🦖", "ROAR!", "#8ac926", "#f3ffe4"], hoops: ["🏀", "GAME DAY", "#fb5607", "#fff3ea"], lemon: ["🍋", "LEMONADE BOSS", "#ffbe0b", "#fffbe8"],
    piggy: ["🐷", "SAVE A LITTLE", "#ff8fab", "#fff0f4"]
  }[kind];
  return canvasTex(256, 340, (g, w, hh) => {
    g.fillStyle = P[3]; g.fillRect(0, 0, w, hh);
    g.lineWidth = 12; g.strokeStyle = P[2]; g.strokeRect(10, 10, w - 20, hh - 20);
    if (kind === "rocket") { g.fillStyle = "#fff"; for (let i = 0; i < 40; i++) g.fillRect((i * 97) % w, (i * 53) % 220, 3, 3); }
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = emojiFont(128); g.fillText(P[0], w / 2, 135);
    g.fillStyle = kind === "rocket" ? "#ffffff" : "#33281e"; g.font = "bold " + (P[1].length > 10 ? 30 : 38) + "px 'Trebuchet MS','Comic Sans MS',sans-serif";
    g.fillText(P[1], w / 2, 282);
  });
}
function photoTex(kind) {
  const P = { beach: ["🏖️", "#8ecae6"], cake: ["🎂", "#ffd6e0"], dog: ["🐶", "#d8f3dc"], tree: ["🌳", "#fff1c1"], fam: ["👪", "#e5d4ff"] }[kind];
  return canvasTex(160, 128, (g, w, hh) => {
    g.fillStyle = "#6b4226"; g.fillRect(0, 0, w, hh); g.fillStyle = "#fffdf7"; g.fillRect(10, 10, w - 20, hh - 20);
    g.fillStyle = P[1]; g.fillRect(18, 18, w - 36, hh - 36);
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = emojiFont(62); g.fillText(P[0], w / 2, hh / 2 + 3);
  });
}
function rugTex(kind) {
  return canvasTex(512, 512, (g, w) => {
    if (kind === "living") {
      g.fillStyle = "#c8553d"; g.fillRect(0, 0, w, w); g.fillStyle = "#f2d0a4"; g.fillRect(26, 26, w - 52, w - 52);
      g.fillStyle = "#588b8b"; g.fillRect(52, 52, w - 104, w - 104); g.fillStyle = "#f2d0a4";
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.save(); g.translate(92 + i * 66, 92 + j * 66); g.rotate(Math.PI / 4); g.fillRect(-14, -14, 28, 28); g.restore(); }
      g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.setLineDash([10, 8]); g.strokeRect(40, 40, w - 80, w - 80);
    } else if (kind === "flower") {
      g.fillStyle = "#fde2f3"; g.beginPath(); g.arc(w / 2, w / 2, 250, 0, 7); g.fill();
      const cols = ["#ff8fc8", "#b388ff", "#ffd166", "#7bdff2"];
      for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, x = w / 2 + Math.cos(a) * 160, y = w / 2 + Math.sin(a) * 160; g.fillStyle = cols[k % 4]; for (let p = 0; p < 5; p++) { g.beginPath(); g.arc(x + Math.cos(p * 1.26) * 22, y + Math.sin(p * 1.26) * 22, 18, 0, 7); g.fill(); } g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); }
      g.fillStyle = "#ff8fc8"; for (let p = 0; p < 8; p++) { g.beginPath(); g.arc(w / 2 + Math.cos(p * 0.785) * 46, w / 2 + Math.sin(p * 0.785) * 46, 36, 0, 7); g.fill(); }
      g.fillStyle = "#ffd166"; g.beginPath(); g.arc(w / 2, w / 2, 34, 0, 7); g.fill();
    } else {   // space + a race track: the boy's room
      g.fillStyle = "#1d3557"; g.fillRect(0, 0, w, w);
      g.fillStyle = "#ffffff"; for (let i = 0; i < 90; i++) g.fillRect((i * 151) % w, (i * 89) % w, 3, 3);
      g.strokeStyle = "#5c677d"; g.lineWidth = 64; g.beginPath(); g.ellipse(w / 2, w / 2, 180, 150, 0, 0, 7); g.stroke();
      g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.setLineDash([22, 16]); g.beginPath(); g.ellipse(w / 2, w / 2, 180, 150, 0, 0, 7); g.stroke(); g.setLineDash([]);
      g.font = emojiFont(70); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🌍", w / 2, w / 2); g.fillText("🏎️", w / 2 + 170, w / 2 - 10);
    }
  });
}
function bannerTex(name, cols) {
  const N = (name || "").toUpperCase().slice(0, 10) || "MY ROOM";
  return canvasTex(128 * Math.max(4, N.length), 160, (g, w, hh) => {
    g.strokeStyle = "#8d6e63"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 16); g.quadraticCurveTo(w / 2, 40, w, 16); g.stroke();
    const n = N.length, step = w / n;
    for (let i = 0; i < n; i++) {
      const cx = step * (i + 0.5), top = 18 + Math.sin((i + 0.5) / n * Math.PI) * 18;
      g.fillStyle = cols[i % cols.length]; g.beginPath(); g.moveTo(cx - step * 0.42, top); g.lineTo(cx + step * 0.42, top); g.lineTo(cx, top + 130); g.closePath(); g.fill();
      g.fillStyle = "#ffffff"; g.font = "bold 62px 'Trebuchet MS','Comic Sans MS',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (N[i] !== " ") g.fillText(N[i], cx, top + 48);
    }
  });
}
function screenTex(kind) {
  return canvasTex(256, 160, (g, w, hh) => {
    if (kind === "tv") {
      const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, "#4cc9f0"); gr.addColorStop(1, "#4361ee"); g.fillStyle = gr; g.fillRect(0, 0, w, hh);
      g.font = emojiFont(64); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("☀️", 70, 70);
      g.fillStyle = "#ffffff"; g.font = "bold 22px 'Trebuchet MS',sans-serif"; g.fillText("SUNNY", 180, 56); g.fillText("HOLLOW", 180, 82); g.fillText("NEWS", 180, 108);
      g.fillStyle = "#e63946"; g.fillRect(0, hh - 26, w, 26); g.fillStyle = "#fff"; g.font = "bold 16px sans-serif"; g.fillText("LEMONADE WEATHER TODAY!", w / 2, hh - 13);
    } else {
      g.fillStyle = "#fffaf0"; g.fillRect(0, 0, w, hh); g.fillStyle = "#ff9f1c"; g.fillRect(0, 0, w, 30);
      g.fillStyle = "#fff"; g.font = "bold 20px 'Trebuchet MS',sans-serif"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("Bidaroo", 10, 16);
      const icons = ["🧸", "🎮", "📚", "🛹"]; g.font = emojiFont(34); g.textAlign = "center";
      icons.forEach((ic, i) => { g.fillStyle = "#f1f3f5"; g.fillRect(12 + i * 60, 44, 52, 70); g.fillText(ic, 38 + i * 60, 72); g.fillStyle = "#2a9d8f"; g.font = "bold 14px sans-serif"; g.fillText("$" + (3 + i * 2), 38 + i * 60, 104); g.font = emojiFont(34); });
    }
  });
}

// ---------------------------------------------------------------- the shell
function bandBatch(side, key) { return band[side][key].userData.B || (band[side][key].userData.B = new Batch()); }
function wallBand(side, key, outC, inC) {
  const B = bandBatch(side, key), [y0, y1] = BANDS[key], [nu, nv] = SIDES[side];
  const along = nu ? HD : HW, inAlong = nu ? IV : IU;
  // the doorway cuts the front wall's ground bands
  const door = side === "front" && y0 < DOORH;
  const runs = (a0, a1) => door ? [[a0, -DOORW], [DOORW, a1]] : [[a0, a1]];
  const piece = (a0, a1, yy0, yy1, off, th, col) => {
    if (a1 - a0 < 0.01 || yy1 - yy0 < 0.01) return;
    const m = (a0 + a1) / 2, len = a1 - a0;
    if (nu) B.box(nu * off, yy0, m, th, yy1 - yy0, len, col); else B.box(m, yy0, nv * off, len, yy1 - yy0, th, col);
  };
  const yd = door ? Math.min(y1, DOORH) : y1;
  B.as(SURF.siding);
  for (const [a0, a1] of runs(-along, along)) piece(a0, a1, y0, yd, (nu ? HW : HD) - 0.06, 0.12, outC);
  if (door && y1 > DOORH) piece(-along, along, DOORH, y1, HD - 0.06, 0.12, outC);
  B.as(SURF.paint);
  for (const [a0, a1] of runs(-inAlong, inAlong)) piece(a0, a1, y0, yd, (nu ? HW : HD) - 0.16, 0.08, inC);
  if (door && y1 > DOORH) piece(-inAlong, inAlong, DOORH, y1, HD - 0.16, 0.08, inC);
  // corner boards (the front and back walls carry them)
  if (!nu) for (const cu of [-HW, HW]) B.box(cu, y0, nv * HD, 0.2, y1 - y0, 0.2, TRIM);
  // a baseboard along the bottom of each floor's room, inside
  if (key === "GL" || key === "UL") {
    const fy = key === "GL" ? GF : UF;
    for (const [a0, a1] of runs(-inAlong, inAlong)) piece(a0, a1, fy, fy + 0.12, (nu ? HW : HD) - 0.215, 0.03, WHITE);
  }
  // the door frame: jambs + header, outside and in
  if (side === "front") {
    const jy0 = Math.max(y0, 0.45), jy1 = Math.min(y1, DOORH);
    if (jy1 > jy0) for (const s of [-1, 1]) { B.box(s * (DOORW + 0.06), jy0, HD + 0.02, 0.14, jy1 - jy0, 0.06, TRIM); B.box(s * (DOORW + 0.05), jy0, IV - 0.02, 0.12, jy1 - jy0, 0.05, TRIM); }
    if (y0 <= DOORH && y1 > DOORH) { B.box(0, DOORH, HD + 0.02, DOORW * 2 + 0.3, 0.16, 0.07, TRIM); B.box(0, DOORH, IV - 0.02, DOORW * 2 + 0.26, 0.12, 0.05, TRIM); }
  }
}
// a window: outside (frame, glass, cross bars, sill, shutters) and inside (frame, glass, sill, optional curtains)
function windowOn(side, key, a, y, w, hh, o = {}) {
  const B = bandBatch(side, key), [nu, nv] = SIDES[side], rot = nu ? Math.PI / 2 : 0;
  const out = (d) => nu ? { u: nu * (HW + d), v: a } : { u: a, v: nv * (HD + d) };
  const ins = (d) => onWall(side, a, d);
  const add = (p, dy, sw, sh, sd, col, da = 0) => B.add(GEO.box, p.u + (nu ? 0 : da), y + dy, p.v + (nu ? da : 0), sw, sh, sd, col, rot);
  B.as(SURF.paint);
  add(out(0.04), -0.1, w + 0.24, hh + 0.2, 0.08, WHITE);
  B.as(SURF.glass); add(out(0.07), 0, w, hh, 0.06, 0x8ecae6); B.as(SURF.paint);
  add(out(0.1), 0, 0.06, hh, 0.04, WHITE); add(out(0.1), hh / 2 - 0.03, w, 0.06, 0.04, WHITE);
  add(out(0.12), -0.16, w + 0.4, 0.08, 0.2, 0xf1f1f1);
  if (o.shutter !== undefined) for (const s of [-1, 1]) add(out(0.06), -0.05, 0.4, hh + 0.1, 0.05, o.shutter, s * (w / 2 + 0.28));
  // inside: the glass a touch brighter (daylight), a white frame, a sill shelf
  B.as(SURF.pane); add(ins(0.02), 0, w, hh, 0.03, 0xcdeeff); B.as(SURF.paint);
  add(ins(0.04), -0.06, w + 0.16, 0.06, 0.05, WHITE); add(ins(0.04), hh, w + 0.16, 0.06, 0.05, WHITE);
  for (const s of [-1, 1]) add(ins(0.04), -0.06, 0.07, hh + 0.12, 0.05, WHITE, s * (w / 2 + 0.04));
  add(ins(0.04), hh / 2 - 0.025, w, 0.05, 0.03, WHITE); add(ins(0.04), 0, 0.05, hh, 0.03, WHITE);
  add(ins(0.08), -0.12, w + 0.3, 0.06, 0.16, WHITE);
  if (o.curtain !== undefined) {
    B.as(SURF.cloth);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) add(ins(0.1 + (k % 2) * 0.03), -0.25, 0.1, hh + 0.4, 0.05, o.curtain, s * (w / 2 + 0.05 + k * 0.08));
    B.add(HG.cyl, ins(0.14).u, y + hh + 0.18, ins(0.14).v, 0.025, w + 0.9, 0.025, 0x8d6e63, rot, 0, Math.PI / 2); B.as(SURF.paint);
  }
}
function buildRoof() {
  const B = new Batch();
  B.box(0, TOP - 0.05, 0, HW * 2 + 1.3, 0.22, HD * 2 + 1.3, TRIM);
  B.as(SURF.shingle); B.add(GEO.pyr, 0, TOP + 0.12, 0, (HW * 2 + 1.3) / Math.SQRT2, 2.4, (HD * 2 + 1.3) / Math.SQRT2, hs.roof);
  B.as(SURF.brick); B.box(2.4, TOP + 0.6, -1.2, 0.8, 2.0, 0.8, 0xb5651d);
  B.as(SURF.paint); B.box(2.4, TOP + 2.6, -1.2, 0.95, 0.12, 0.95, 0x6c757d);
  return B.build(vcMat());
}

// ---------------------------------------------------------------- the fridge's big door (2026-12-14)
// A white door on a hinge at the fridge's front edge (toward the living room), with its handle and two magnets, and
// behind it the lit inside: shelves of milk, juice, eggs, apples, lemons, cheese and a pitcher of lemonade. Built in the
// fridge's own frame (x across, z out of the front) like at(); open(k) swings it, k = 0 shut .. 1 open.
function fridgeDoor(g) {
  const F = new THREE.Group(); F.position.set(4.12, 0, -1.9); F.rotation.y = -Math.PI / 2; g.add(F);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, ...o });
  const mesh = (geo, mat, x, y, z, sx, sy, sz, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; (parent || F).add(m); return m; };
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  // the inside: a cool white liner just in front of the body, glass shelves, the food
  const inside = new THREE.Group(); inside.visible = false; F.add(inside);
  mesh(BOX, M(0xeaf6ff, { emissive: 0xcfeaff, emissiveIntensity: 0.55 }), 0, GF + 0.66, 0.4, 0.8, 1.14, 0.01, inside);
  for (const y of [0.42, 0.8]) mesh(BOX, M(0xdff3ff, { transparent: true, opacity: 0.7 }), 0, GF + y, 0.47, 0.8, 0.015, 0.14, inside);
  mesh(BOX, M(0xffffff), -0.22, GF + 0.92, 0.46, 0.12, 0.24, 0.09, inside);   // milk
  mesh(BOX, M(0x3a86ff), -0.22, GF + 1.04, 0.46, 0.12, 0.03, 0.09, inside);
  mesh(BOX, M(0xff9f1c), -0.06, GF + 0.9, 0.46, 0.1, 0.2, 0.08, inside);       // orange juice
  const pit = mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.24, 18), M(0xfff27a, { transparent: true, opacity: 0.85 }), 0.17, GF + 0.94, 0.47, 1, 1, 1, inside);   // lemonade
  pit.name = "lemonade";
  for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.03, 10, 8), M(0xfdf0d5), -0.28 + (k % 3) * 0.07, GF + 0.46, 0.44 + Math.floor(k / 3) * 0.06, 1, 1.25, 1, inside);   // eggs
  for (let k = 0; k < 3; k++) mesh(new THREE.SphereGeometry(0.045, 12, 10), M(0xd62828), 0.02 + k * 0.08, GF + 0.475, 0.47, 1, 1, 1, inside);   // apples
  for (let k = 0; k < 3; k++) mesh(new THREE.SphereGeometry(0.04, 12, 10), M(0xffd60a), 0.24 + (k % 2) * 0.06, GF + 0.47, 0.44 + k * 0.03, 1.2, 1, 1, inside);   // lemons
  mesh(BOX, M(0xffc300), -0.2, GF + 0.12, 0.46, 0.18, 0.08, 0.1, inside);      // cheese
  for (let k = 0; k < 3; k++) mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.07, 14), M([0xff8fab, 0xc77dff, 0x8ac926][k]), 0.05 + k * 0.08, GF + 0.12, 0.46, 1, 1, 1, inside);   // yogurt
  // the door: hinged on the +x edge, the handle on the free edge
  const hinge = new THREE.Group(); hinge.position.set(0.44, 0, 0.39); F.add(hinge);
  const white = M(0xf1f3f5);
  mesh(BOX, white, -0.43, GF + 0.62, 0.025, 0.86, 1.22, 0.05, hinge);
  mesh(BOX, M(0xe9ecef), -0.43, GF + 0.62, -0.005, 0.8, 1.12, 0.02, hinge);   // the door's inside, with a bottle rack
  for (const [x, c] of [[-0.6, 0xe63946], [-0.45, 0x2a9d8f], [-0.3, 0xffbe0b]]) mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12), M(c), x, GF + 0.36, -0.05, 1, 1, 1, hinge);
  mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 12), M(0xadb5bd), -0.77, GF + 0.75, 0.07, 1, 1, 1, hinge);
  for (const [x, y, c] of [[-0.34, 0.95, 0x3a86ff], [-0.24, 0.75, 0x8ac926]]) mesh(BOX, M(c), x, GF + y, 0.055, 0.12, 0.12, 0.02, hinge);
  return { group: F, hinge, inside, k: 0, want: 0,
    open(k) { this.want = k; },
    update(dt) {
      if (this.k === this.want) return;
      this.k += Math.sign(this.want - this.k) * Math.min(Math.abs(this.want - this.k), dt * 2.6);
      hinge.rotation.y = this.k * 1.85;
      inside.visible = this.k > 0.02;
    } };
}

// ---------------------------------------------------------------- the front door (2026-12-22)
// Hinged on the right-hand jamb, it swings into the room as you come up to it, from either side, and shuts behind you.
function frontDoor() {
  const F = new THREE.Group(), B = new Batch(), w = DOORW * 2 - 0.05, hh = DOORH - GF - 0.03; F.position.set(DOORW - 0.02, GF, HD - 0.12);
  B.as(SURF.wood); B.box(-w / 2, 0, 0, w, hh, 0.06, 0xc1442e);
  for (const f of [-1, 1]) {
    for (const x of [-w * 0.27, -w * 0.73]) { B.box(x, 0.14, f * 0.032, w * 0.36, 0.62, 0.012, 0xa63a28); B.box(x, 0.18, f * 0.038, w * 0.3, 0.54, 0.012, 0xcf5a42); }
    B.as(SURF.glass); B.box(-w / 2, 1.08, f * 0.031, w * 0.66, 0.6, 0.01, 0x9fd3f0); B.as(SURF.paint);
    for (const x of [-w * 0.17, -w * 0.83]) B.box(x, 1.04, f * 0.036, 0.05, 0.68, 0.02, WHITE);
    for (const y of [1.04, 1.67, 1.355]) B.box(-w / 2, y, f * 0.036, w * 0.7, 0.05, 0.02, WHITE);
    B.as(SURF.metal); B.add(HG.ball, -w + 0.12, 0.92, f * 0.08, 0.042, 0.042, 0.042, 0xffd166); B.add(HG.disc, -w + 0.12, 0.92, f * 0.03, 0.055, 0.012, 0.055, 0xd4af37, 0, Math.PI / 2); B.as(SURF.wood);
  }
  F.add(B.build(vcMat()));
  return { group: F, k: 0, update(dt, want) { if (this.k === want) return; this.k += Math.sign(want - this.k) * Math.min(Math.abs(want - this.k), dt * 2.4); const e = this.k * this.k * (3 - 2 * this.k); F.rotation.y = e * 1.62; } };
}

// ---------------------------------------------------------------- the ground floor
function buildGround() {
  const g = new THREE.Group(), B = new Batch(), solids = [];
  const box = (u0, u1, v0, v1) => solids.push({ u0, u1, v0, v1 });
  const circ = (u, v, r) => solids.push({ c: true, u, v, r });
  // ---- floor: oak boards, a tiled kitchen
  B.as(SURF.floor);
  const OAK = [0xc49a6c, 0xbd9260, 0xc8a274, 0xb98c5a, 0xc39868];
  for (let v = -IV, i = 0; v < IV - 0.01; v += 0.24, i++) B.box(0, GF - 0.06, v + 0.12, IU * 2, 0.06, 0.235, OAK[(i * 3) % OAK.length]);
  B.as(SURF.paint);
  for (let u = 0.05, i = 0; u < IU - 0.1; u += 0.45, i++) for (let v = -IV + 0.02, j = 0; v < -0.45; v += 0.45, j++) B.box(u + 0.225, GF, v + 0.225, 0.44, 0.012, 0.44, (i + j) % 2 ? 0xffffff : 0x9ec5e8);

  // ---- the stairs: 12 steps up toward the back along the left wall, white sides, oak treads, a handrail on the room side
  const run = RUN / NSTEP, rise = RISE / NSTEP, su = (ST.u0 + ST.u1) / 2;
  for (let i = 0; i < NSTEP; i++) {
    const v1 = ST.bot - i * run, v0 = v1 - run, top = GF + (i + 1) * rise;
    B.as(SURF.paint); B.box(su, GF, (v0 + v1) / 2, ST.u1 - ST.u0, top - GF - 0.04, run, 0xf4f1ea);
    B.as(SURF.wood); B.box(su, top - 0.045, (v0 + v1) / 2 + 0.015, ST.u1 - ST.u0 + 0.04, 0.045, run + 0.03, 0xa47148);
  }
  B.as(SURF.paint);
  B.box(ST.u1 + 0.02, GF, (ST.top + ST.bot) / 2, 0.06, 0.25, RUN, 0xffffff);      // the stringer's foot along the room side
  const railU = ST.u1 + 0.05, slope = Math.atan2(RISE, RUN), len = Math.hypot(RISE, RUN);
  for (let i = 0; i < NSTEP; i++) { const vv = ST.bot - (i + 0.5) * run, ty = GF + (i + 1) * rise; B.add(HG.cyl, railU, ty, vv, 0.022, 0.86, 0.022, WHITE); }
  B.as(SURF.wood);
  B.add(HG.cyl, railU, GF + 0.92, ST.bot, 0.035, len + 0.1, 0.035, 0x7b4a26, 0, -(Math.PI / 2 - slope));
  B.add(HG.cyl, railU, GF, ST.bot + 0.05, 0.07, 1.05, 0.07, 0x8b5a2b);           // newel post + ball
  B.add(HG.ball, railU, GF + 1.1, ST.bot + 0.05, 0.08, 0.08, 0.08, 0x8b5a2b);
  box(ST.u0, ST.u1 + 0.08, ST.top, ST.bot + 0.02);   // (the walk-up itself is the stairs zone, not a solid)

  // ---- living room (front): a sofa facing the TV on the right wall, a coffee table, a rug, an armchair, a lamp
  card(g, rugTex("living"), 3.0, 2.5, null, 2.75, 1.6, { y: GF + 0.005 });
  {  // sofa, facing +u (the TV)
    const S = at(B, 1.9, 1.6, Math.PI / 2), C = 0x4f6d7a, C2 = 0x5d7f8d;
    B.as(SURF.cloth);
    S(HG.soft, 0, GF + 0.1, -0.05, 2.3, 0.35, 0.9, C);                          // base
    for (const x of [-0.72, 0, 0.72]) S(HG.softer, x, GF + 0.42, 0.05, 0.7, 0.18, 0.72, C2);   // seat cushions
    for (const x of [-0.72, 0, 0.72]) S(HG.softer, x, GF + 0.45, -0.38, 0.7, 0.62, 0.22, C2, 0, -0.12);   // back cushions
    for (const s of [-1, 1]) S(HG.soft, s * 1.15, GF + 0.1, -0.05, 0.22, 0.62, 0.92, C);   // arms
    S(HG.soft, 0, GF + 0.1, -0.47, 2.3, 0.85, 0.16, C);                         // back
    S(HG.softer, -0.75, GF + 0.6, -0.15, 0.38, 0.36, 0.14, 0xffbe0b, 0, -0.3, 0.2);   // throw pillows
    S(HG.softer, 0.78, GF + 0.6, -0.15, 0.38, 0.36, 0.14, 0xff8fab, 0, -0.3, -0.2);
    S(HG.soft, 0.55, GF + 0.62, 0.08, 0.7, 0.05, 0.55, 0xf4a261, 0.4);          // a folded blanket
    B.as(SURF.wood); for (const x of [-1.1, 1.1]) for (const z of [-0.4, 0.3]) S(HG.cylT, x, GF, z, 0.04, 0.1, 0.04, 0x5c3d2e);
    box(1.45, 2.35, 0.45, 2.75);
  }
  {  // coffee table: a round-cornered top, a shelf, a bowl of lemons, books, a remote
    const T = at(B, 3.35, 1.6, Math.PI / 2);
    B.as(SURF.wood); T(HG.soft, 0, GF + 0.4, 0, 1.3, 0.06, 0.62, 0x8b5a2b); T(GEO.box, 0, GF + 0.12, 0, 1.15, 0.03, 0.5, 0x7a4b25);
    for (const x of [-0.58, 0.58]) for (const z of [-0.25, 0.25]) T(HG.cyl, x, GF, z, 0.03, 0.4, 0.03, 0x5c3d2e);
    B.as(SURF.paint); T(HG.cylT, -0.3, GF + 0.46, 0, 0.18, 0.09, 0.18, 0xe9ecef);
    for (const [x, z] of [[-0.36, 0.05], [-0.24, -0.04], [-0.3, 0.1], [-0.22, 0.08]]) T(HG.ball, x, GF + 0.56, z, 0.06, 0.05, 0.05, 0xffd60a);
    T(GEO.box, 0.25, GF + 0.46, 0.05, 0.32, 0.05, 0.24, 0x3a86ff, 0.2); T(GEO.box, 0.27, GF + 0.51, 0.04, 0.3, 0.04, 0.22, 0xe63946, 0.1);
    T(GEO.box, 0.45, GF + 0.46, -0.15, 0.06, 0.025, 0.16, 0x222222);
    box(3.0, 3.7, 0.95, 2.25);
  }
  {  // TV console + TV against the right wall, a plant beside it, a picture over it on the wall
    const T = at(B, 4.3, 1.6, -Math.PI / 2);
    B.as(SURF.wood); T(GEO.box, 0, GF, 0, 1.7, 0.5, 0.4, 0x6f4e37);
    for (const x of [-0.42, 0.42]) { T(GEO.box, x, GF + 0.06, 0.2, 0.8, 0.38, 0.02, 0x7d5a40); T(HG.cyl, x + (x < 0 ? 0.3 : -0.3), GF + 0.25, 0.215, 0.012, 0.08, 0.012, 0xd4af37); }
    B.as(SURF.paint); T(GEO.box, 0, GF + 0.5, 0, 0.3, 0.05, 0.18, 0x222222); T(GEO.box, 0, GF + 0.55, 0, 0.06, 0.12, 0.05, 0x222222);
    T(GEO.box, 0, GF + 0.65, 0, 1.5, 0.86, 0.06, 0x16161a);
    const scr = card(g, screenTex("tv"), 1.4, 0.78, null, 0, 0); scr.rotation.set(0, yawLocal(-Math.PI / 2), 0);
    scr.position.set(4.3 - 0.035, GF + 1.08, 1.6);
    HOME.tv = scr; HOME.tvTex0 = scr.material.map;   // (homelife.js puts the live news on it while you watch with Dad)
    T(GEO.box, 0.62, GF + 0.5, 0.02, 0.12, 0.3, 0.12, 0x333333); T(HG.ball, 0.62, GF + 0.66, 0.1, 0.05, 0.05, 0.02, 0x555555);   // a speaker
    box(4.05, IU, 0.75, 2.45);
    plant(B, 4.15, 3.0, 1.0); circ(4.15, 3.0, 0.35);
  }
  {  // armchair (yellow) by the front window with a reading lamp and a side table
    const A = at(B, -2.0, 1.6, Math.PI / 2 + 0.35), Y = 0xf4a261;
    B.as(SURF.cloth);
    A(HG.soft, 0, GF + 0.12, 0, 0.95, 0.3, 0.85, Y); A(HG.softer, 0, GF + 0.42, 0.05, 0.7, 0.16, 0.65, 0xf6b27a);
    A(HG.soft, 0, GF + 0.12, -0.36, 0.95, 0.82, 0.18, Y); for (const s of [-1, 1]) A(HG.soft, s * 0.42, GF + 0.12, 0, 0.16, 0.55, 0.85, Y);
    A(HG.softer, 0, GF + 0.55, -0.2, 0.4, 0.34, 0.12, 0x2a9d8f, 0, -0.25);
    circ(-2.0, 1.6, 0.6);
    const L = at(B, -2.95, 0.75);
    L(HG.disc, 0, GF, 0, 0.18, 0.03, 0.18, 0x333333); L(HG.cyl, 0, GF, 0, 0.02, 1.45, 0.02, 0x333333);
    L(HG.cone, 0, GF + 1.38, 0, 0.22, 0.28, 0.22, 0xfff3c4);
    L(HG.ball, 0, GF + 1.45, 0, 0.07, 0.07, 0.07, 0xfffbe6);
    circ(-2.95, 0.75, 0.25);
  }
  {  // a low bookshelf under the front-left window, a coat rack + shoes + a mat by the door
    const K = at(B, -2.6, 3.05, Math.PI);
    B.as(SURF.wood); K(GEO.box, 0, GF, 0, 1.4, 0.95, 0.4, 0xd9b38c);
    for (const y of [0.32, 0.62]) K(GEO.box, 0, GF + y, 0.01, 1.32, 0.03, 0.36, 0xc49a6c);
    B.as(SURF.paint); books(K, -0.62, GF + 0.04, 0.0, 1.24, 0.27); books(K, -0.62, GF + 0.35, 0.0, 0.9, 0.24);
    K(HG.ball, 0.45, GF + 0.73, 0.02, 0.09, 0.09, 0.09, 0x2ec4b6); K(HG.cylT, 0.45, GF + 0.65, 0.02, 0.08, 0.08, 0.08, 0xe9c46a);
    K(HG.cylT, -0.45, GF + 0.96, 0.0, 0.1, 0.16, 0.1, 0xe76f51); for (let k = 0; k < 5; k++) K(HG.ball, -0.45 + Math.cos(k) * 0.06, GF + 1.18, Math.sin(k) * 0.06, 0.08, 0.1, 0.08, 0x52b788);
    box(-3.35, -1.85, 2.8, IV);
    const C = at(B, -1.25, 3.05);
    C(HG.disc, 0, GF, 0, 0.2, 0.03, 0.2, 0x5c3d2e); C(HG.cyl, 0, GF, 0, 0.03, 1.75, 0.03, 0x5c3d2e);
    for (let k = 0; k < 4; k++) C(HG.cyl, Math.cos(k * 1.57) * 0.08, GF + 1.6, Math.sin(k * 1.57) * 0.08, 0.015, 0.18, 0.015, 0x5c3d2e, 0, 0.9 * Math.sin(k * 1.57), -0.9 * Math.cos(k * 1.57));
    C(HG.soft, 0.1, GF + 1.0, 0.1, 0.36, 0.6, 0.14, 0xe63946, 0, 0.1);           // a raincoat
    C(HG.cylT, -0.12, GF + 1.6, -0.12, 0.2, 0.08, 0.2, 0xffbe0b);                // a sun hat
    circ(-1.25, 3.05, 0.25);
    B.as(SURF.paint); B.box(0, GF, 2.75, 1.3, 0.012, 0.7, 0x6a994e);              // the door mat
    for (const [x, c] of [[-0.55, 0xff006e], [-0.35, 0xff006e], [0.45, 0x3a86ff], [0.65, 0x3a86ff]]) B.add(HG.soft, -2.0 + x * 0.6, GF, 3.08, 0.12, 0.09, 0.28, c);
    // (the front door is its own hinged part: frontDoor)
  }
  // ---- kitchen (back): counters with a sink and a stove, upper cabinets on the wall, a fridge, a round table
  {
    const K = at(B, 1.9, -2.98, 0), cw = 3.4;
    B.as(SURF.wood);
    K(GEO.box, 0, GF, 0, cw, 0.86, 0.62, 0xfaf3e0);
    for (let i = 0; i < 5; i++) { const x = -cw / 2 + 0.34 + i * 0.68; if (Math.abs(x - 1.1) < 0.3) continue; K(GEO.box, x, GF + 0.08, 0.31, 0.62, 0.7, 0.02, 0xf1e6c8); K(HG.cyl, x + 0.22, GF + 0.65, 0.33, 0.012, 0.12, 0.012, 0xb08d57, 0, Math.PI / 2); }
    B.as(SURF.stone); K(GEO.box, 0, GF + 0.86, 0.02, cw + 0.04, 0.05, 0.68, 0xe9e4da);
    B.as(SURF.paint);
    K(GEO.box, -0.4, GF + 0.83, 0.02, 0.6, 0.09, 0.42, 0xadb5bd);                // the sink
    K(HG.cyl, -0.4, GF + 0.91, -0.22, 0.025, 0.3, 0.025, 0xced4da); K(HG.cyl, -0.4, GF + 1.18, -0.22, 0.02, 0.2, 0.02, 0xced4da, 0, Math.PI / 2 - 0.1);
    K(GEO.box, 1.1, GF + 0.02, 0.32, 0.62, 0.68, 0.03, 0x2b2d42);                // the oven door + window
    K(GEO.box, 1.1, GF + 0.25, 0.335, 0.4, 0.25, 0.01, 0x8d99ae); K(HG.cyl, 1.1, GF + 0.62, 0.36, 0.015, 0.46, 0.015, 0xced4da, 0, 0, Math.PI / 2);
    K(GEO.box, 1.1, GF + 0.91, 0.02, 0.66, 0.02, 0.6, 0x1b1b1f);
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) K(HG.torus, 1.1 + x, GF + 0.935, z, 0.085, 0.085, 0.085, 0x495057, 0, Math.PI / 2);
    K(HG.cylT, 1.24, GF + 0.94, 0.14, 0.13, 0.16, 0.13, 0xc1121f); K(HG.cyl, 1.38, GF + 1.06, 0.14, 0.015, 0.16, 0.015, 0x222222, 0, 0, Math.PI / 2);   // a pot on the stove
    K(GEO.box, 0.55, GF + 0.91, 0.05, 0.4, 0.03, 0.28, 0xd4a373);               // a chopping board + lemons
    for (const x of [0.48, 0.62]) K(HG.ball, x, GF + 0.98, 0.05, 0.06, 0.05, 0.05, 0xffd60a);
    K(HG.cylT, -1.3, GF + 0.91, -0.08, 0.11, 0.22, 0.11, 0xe9c46a); K(HG.cylT, -1.05, GF + 0.91, -0.1, 0.09, 0.18, 0.09, 0x2a9d8f);   // jars
    box(0.15, 3.65, -IV, -2.62);
    // fridge against the right wall
    const F = at(B, 4.12, -1.9, -Math.PI / 2);
    F(HG.soft, 0, GF, 0, 0.88, 1.95, 0.78, 0xf1f3f5);
    F(GEO.box, 0, GF + 1.25, 0.39, 0.84, 0.015, 0.02, 0xced4da);
    F(HG.cyl, -0.33, GF + 1.45, 0.42, 0.018, 0.4, 0.018, 0xadb5bd);   // the freezer handle (the big door is its own hinged part)
    for (const [x, y, c] of [[0.1, 1.55, 0xe63946], [0.25, 1.4, 0xffbe0b]]) F(GEO.box, x, GF + y, 0.395, 0.12, 0.12, 0.02, c);
    HOME.fridge = fridgeDoor(g);   // 2026-12-14: the big door swings open (homelife.js)
    box(3.68, IU, -2.38, -1.42);
    // round table + four chairs + a bowl of fruit
    const T = at(B, 1.6, -1.1);
    B.as(SURF.wood); T(HG.disc, 0, GF + 0.74, 0, 0.62, 0.05, 0.62, 0xb07f4c); T(HG.cylT, 0, GF, 0, 0.09, 0.74, 0.09, 0x8b5a2b); T(HG.disc, 0, GF, 0, 0.32, 0.04, 0.32, 0x8b5a2b);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, C = at(B, 1.6 + Math.sin(a) * 0.82, -1.1 + Math.cos(a) * 0.82, a + Math.PI);
      C(GEO.box, 0, GF + 0.44, 0, 0.44, 0.05, 0.42, 0xc8a274); C(GEO.box, 0, GF + 0.49, -0.19, 0.44, 0.55, 0.04, 0xc8a274);
      for (const x of [-0.18, 0.18]) for (const z of [-0.17, 0.17]) C(HG.cyl, x, GF, z, 0.022, 0.44, 0.022, 0x8b5a2b);
      C(HG.soft, 0, GF + 0.49, 0, 0.36, 0.05, 0.34, 0xe76f51);
    }
    B.as(SURF.paint); T(HG.cylT, 0, GF + 0.79, 0, 0.2, 0.08, 0.2, 0xffffff);
    for (const [x, z, c] of [[-0.06, 0, 0xe63946], [0.07, 0.03, 0xffd60a], [0, -0.08, 0x8ac926], [0.02, 0.08, 0xff9f1c]]) T(HG.ball, x, GF + 0.92, z, 0.065, 0.065, 0.065, c);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; T(HG.disc, Math.sin(a) * 0.42, GF + 0.79, Math.cos(a) * 0.42, 0.13, 0.01, 0.13, 0xffffff); }
    circ(1.6, -1.1, 1.05);
  }
  {  // the workbench nook (back left): bench, vise, toolbox, a fix-it box of yard-sale finds
    const W = at(B, -2.35, -2.98, 0);
    B.as(SURF.wood); W(GEO.box, 0, GF + 0.82, 0, 1.6, 0.07, 0.6, 0xc49a6c);
    for (const x of [-0.72, 0.72]) for (const z of [-0.24, 0.24]) W(GEO.box, x, GF, z, 0.07, 0.82, 0.07, 0x8b5a2b);
    W(GEO.box, 0, GF + 0.2, 0, 1.5, 0.04, 0.52, 0xb08d57);
    B.as(SURF.paint); W(GEO.box, -0.55, GF + 0.89, 0.18, 0.18, 0.12, 0.12, 0x495057); W(HG.cyl, -0.55, GF + 0.95, 0.26, 0.012, 0.25, 0.012, 0xadb5bd, 0, 0, Math.PI / 2);
    W(GEO.box, 0.35, GF + 0.89, 0.02, 0.5, 0.2, 0.22, 0xc1121f); W(GEO.box, 0.35, GF + 1.1, 0.02, 0.26, 0.04, 0.04, 0x222222);
    W(HG.cylT, 0.0, GF + 0.89, 0.1, 0.06, 0.14, 0.06, 0x264653); W(HG.ball, -0.2, GF + 0.94, 0.12, 0.08, 0.08, 0.08, 0xff8fab);   // a jar of screws, a toy to fix
    W(GEO.box, 0.1, GF + 0.24, 0.02, 0.6, 0.28, 0.4, 0xd4a373); W(HG.ball, 0.0, GF + 0.55, 0.0, 0.1, 0.1, 0.1, 0x3a86ff); W(GEO.box, 0.25, GF + 0.52, 0.05, 0.16, 0.12, 0.1, 0xffbe0b);
    box(-3.2, -1.5, -IV, -2.65);
  }
  g.add(B.build(vcMat()));
  solidsG = solids;
  return g;
}
function books(T, x0, y, z, width, hmax) {
  const C = [0xe63946, 0x457b9d, 0xffbe0b, 0x2a9d8f, 0x9d4edd, 0xf4a261, 0x6a994e, 0xff8fab, 0x1d3557];
  let x = x0, i = 0;
  while (x < x0 + width - 0.06) {
    const w = 0.04 + ((i * 7) % 4) * 0.012, hh = hmax * (0.72 + ((i * 5) % 5) * 0.06);
    if (i % 11 === 6) { T(GEO.box, x + 0.06, y, z, 0.14, 0.05, 0.22, C[(i + 3) % C.length], 0.2); x += 0.16; i++; continue; }   // one lying flat
    T(GEO.box, x + w / 2, y, z, w, hh, 0.22 - (i % 3) * 0.02, C[i % C.length], 0, 0, i % 9 === 4 ? -0.18 : 0);
    x += w + 0.006; i++;
  }
}
function plant(B, u, v, s = 1) {
  const P = at(B, u, v);
  B.as(SURF.paint); P(HG.cylT, 0, GF, 0, 0.2 * s, 0.34 * s, 0.2 * s, 0xe07a5f); P(HG.disc, 0, GF + 0.33 * s, 0, 0.18 * s, 0.02, 0.18 * s, 0x5c3d2e);
  B.as(SURF.leaf);
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.12 + (k % 3) * 0.05; P(GEO.leaf, Math.cos(a) * r * s, GF + (0.45 + (k % 4) * 0.18) * s, Math.sin(a) * r * s, 0.16 * s, 0.24 * s, 0.16 * s, k % 2 ? 0x40916c : 0x52b788); }
}
const yawLocal = (a) => a;

// wall-hung things on the ground floor (each goes with its wall, so it drops away with the wall on the camera's side)
function groundWallDecor() {
  // back wall (kitchen): upper cabinets, a range hood, open shelf with mugs; a pegboard over the workbench
  const K = bandBatch("back", "GH");
  K.as(SURF.wood);
  for (let i = 0; i < 4; i++) { const u = 0.55 + i * 0.68; if (i === 2) continue; K.box(u, GF + 1.45, -IV + 0.18, 0.64, 0.62, 0.34, 0xfaf3e0); K.add(HG.cyl, u + 0.22, GF + 1.5, -IV + 0.36, 0.012, 0.12, 0.012, 0xb08d57); }
  K.as(SURF.paint); K.box(3.0, GF + 1.5, -IV + 0.2, 0.7, 0.3, 0.42, 0xced4da); K.add(GEO.box, 3.0, GF + 1.8, -IV + 0.1, 0.22, 0.4, 0.2, 0xced4da);
  K.box(1.9, GF + 1.25, -IV + 0.11, 0.6, 0.03, 0.2, 0xd4a373);
  for (const [x, c] of [[1.7, 0xe63946], [1.85, 0xffbe0b], [2.0, 0x3a86ff], [2.15, 0x8ac926]]) K.add(HG.cylT, x, GF + 1.28, -IV + 0.12, 0.045, 0.1, 0.045, c);
  K.box(-2.35, GF + 1.05, -IV + 0.02, 1.4, 0.8, 0.03, 0xd9b38c);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) K.add(HG.cyl, -2.95 + i * 0.24, GF + 1.15 + j * 0.18, -IV + 0.04, 0.012, 0.012, 0.012, 0x8b5a2b, 0, Math.PI / 2);
  K.add(GEO.box, -2.75, GF + 1.35, -IV + 0.06, 0.05, 0.36, 0.03, 0x495057); K.add(GEO.box, -2.75, GF + 1.6, -IV + 0.06, 0.16, 0.08, 0.04, 0x495057);   // hammer
  K.add(GEO.box, -2.4, GF + 1.3, -IV + 0.06, 0.03, 0.4, 0.03, 0xffbe0b); K.add(GEO.box, -2.1, GF + 1.25, -IV + 0.06, 0.2, 0.06, 0.03, 0xc1121f);   // screwdriver, pliers
  // right wall: a clock and a picture over the TV
  const Rt = bandBatch("right", "GH");
  Rt.as(SURF.paint); Rt.add(HG.disc, IU - 0.01, GF + 1.95, -0.3, 0.2, 0.05, 0.2, 0xffffff, 0, 0, Math.PI / 2);
  Rt.add(HG.torus, IU - 0.04, GF + 1.95, -0.3, 0.2, 0.2, 0.2, 0x264653, Math.PI / 2);
  Rt.add(GEO.box, IU - 0.04, GF + 1.95, -0.3, 0.02, 0.12, 0.02, 0x222222); Rt.add(GEO.box, IU - 0.04, GF + 1.95, -0.3, 0.02, 0.02, 0.09, 0x222222);
  // the left wall up the stairs and the front wall: family photos
  return [["left", -1.6, GF + 1.75, "beach"], ["left", -0.6, GF + 1.35, "dog"], ["left", 0.5, GF + 1.0, "cake"], ["right", 1.6, GF + 1.85, "fam"], ["front", -1.3, GF + 1.75, "tree"]];
}

// ---------------------------------------------------------------- upstairs: the kid's room
const THEME = {
  f: { wall: 0xf8dcef, carpet: 0xf5e6f3, quilt: 0xff9ecf, quilt2: 0xffd1e8, sheet: 0xffffff, wood: 0xfdfaf6, wood2: 0xf1e6f5, curtain: 0xffb3d9, accent: 0xb388ff, bag: 0xc77dff, rug: "flower",
    posters: [["back", 1.5, "unicorn"], ["back", -1.4, "heart"], ["front", 1.2, "butterfly"], ["left", 0, null]], banner: ["#ff8fc8", "#b388ff", "#ffd166", "#7bdff2"] },
  m: { wall: 0xd3e7ff, carpet: 0xdfe8f1, quilt: 0x1d4e89, quilt2: 0x3a86ff, sheet: 0xf1f7ff, wood: 0xb5835a, wood2: 0x9c6b3e, curtain: 0x4d96ff, accent: 0x2ec4b6, bag: 0x3a86ff, rug: "space",
    posters: [["back", 1.5, "rocket"], ["back", -1.4, "dino"], ["front", 1.2, "soccer"]], banner: ["#3a86ff", "#2ec4b6", "#ffbe0b", "#e63946"] }
};
const BED = { u0: 2.05, u1: IU, v0: -0.15, v1: 1.35, top: UF + 0.62 };   // the bed's footprint + mattress top; the pillow end at u1
const BUNK = { y: UF + 1.5, top: UF + 1.86, post: 2.3, quilt: 0xc8b6ff };      // the top bunk (round 3)
function clearUpper() {
  for (const side in band) for (const key of ["UL", "UH"]) { const grp = band[side][key]; for (const c of [...grp.children]) { grp.remove(c); disposeTree(c); } }
  if (upperIn) { root.remove(upperIn); disposeTree(upperIn); upperIn = null; }
}
function disposeTree(o) { o.traverse((m) => { if (m.isMesh) { if (m.geometry && !Object.values(HG).includes(m.geometry)) m.geometry.dispose(); const mm = m.material; if (mm && mm.map) mm.map.dispose(); } }); }
// (Re)build the upstairs for this kid: a girl's or a boy's room, their name in bunting over the bed.
// bunk (round 3): the cousin is staying, so the bed is a bunk bed (the cousin sleeps up top). The girl's canopy goes.
let bedBunk = false;
export function setBedroom(sex, name, bunk = bedBunk) {
  if (!HOME.built) return;
  sex = sex === "m" ? "m" : "f";
  if (sex === bedSex && name === bedName && !!bunk === bedBunk) return;
  bedSex = sex; bedName = name; bedBunk = !!bunk;
  clearUpper();
  const T = THEME[sex], g = new THREE.Group(), B = new Batch(), solids = [];
  const box = (u0, u1, v0, v1) => solids.push({ u0, u1, v0, v1 });
  const circ = (u, v, r) => solids.push({ c: true, u, v, r });
  // walls (UL low band, UH high band) with this room's paint, windows with curtains
  for (const side in SIDES) { wallBand(side, "UL", hs.wall, T.wall); wallBand(side, "UH", hs.wall, T.wall); }
  const shut = shade(hs.roof, 0.8);
  for (const a of [-2.95, 2.95]) { windowOn("front", "UH", a, UF + 0.68, 1.2, 1.15, { shutter: shut, curtain: T.curtain }); windowOn("back", "UH", a, UF + 0.68, 1.2, 1.15, { curtain: T.curtain }); }
  windowOn("right", "UH", -1.9, UF + 0.68, 1.1, 1.15, { curtain: T.curtain });
  // the floor: a slab with the stairwell open, carpet in the room, oak on the landing; the railing round the stairwell
  B.as(SURF.paint);
  const SB = new Batch(); SB.as(SURF.paint);   // the slab is the ground floor's ceiling: its own mesh, seen from both floors
  SB.box((ST.u1 + IU) / 2, UF - 0.15, 0, IU - ST.u1, 0.15, IV * 2, 0xfffdf8);
  SB.box((ST.u0 + ST.u1) / 2, UF - 0.15, (ST.top - IV) / 2, ST.u1 - ST.u0, 0.15, ST.top + IV, 0xfffdf8);
  SB.box((ST.u0 + ST.u1) / 2, UF - 0.15, (ST.bot + IV) / 2, ST.u1 - ST.u0, 0.15, IV - ST.bot, 0xfffdf8);
  // ceiling lights: two in the living room, one over the kitchen table, one up here
  for (const [u, v] of [[2.6, 1.6], [-0.9, 1.5]]) { SB.add(HG.disc, u, UF - 0.19, v, 0.24, 0.04, 0.24, 0xffffff); SB.add(HG.ball, u, UF - 0.2, v, 0.2, 0.09, 0.2, 0xfff3d1); }
  SB.add(HG.cyl, 1.6, UF - 0.75, -1.1, 0.012, 0.6, 0.012, 0x333333); SB.add(HG.cone, 1.6, UF - 0.95, -1.1, 0.26, 0.22, 0.26, 0xe76f51); SB.add(HG.ball, 1.6, UF - 0.93, -1.1, 0.08, 0.08, 0.08, 0xfff3d1);
  if (slabG) { root.remove(slabG); disposeTree(slabG); }
  slabG = SB.build(vcMat()); root.add(slabG);
  B.as(SURF.paint);
  B.box(0, TOP - 0.1, 0, HW * 2 - 0.1, 0.05, HD * 2 - 0.1, 0xfffdf8);                                 // the bedroom's ceiling
  B.add(HG.disc, 0.6, TOP - 0.14, 0.5, 0.26, 0.04, 0.26, 0xffffff); B.add(HG.ball, 0.6, TOP - 0.15, 0.5, 0.21, 0.1, 0.21, 0xfff3d1);
  B.as(SURF.cloth); B.box((RAILU + IU) / 2, UF, (ST.top + IV) / 2, IU - RAILU, 0.01, IV - ST.top, T.carpet);
  B.as(SURF.wood);
  for (let v = -IV, i = 0; v < ST.top - 0.01; v += 0.22, i++) B.box(0, UF - 0.005, v + 0.11, IU * 2, 0.012, 0.215, [0xc49a6c, 0xbd9260, 0xc8a274][i % 3]);
  B.as(SURF.paint);
  for (let v = ST.top + 0.15; v < IV - 0.05; v += 0.3) B.add(HG.cyl, RAILU, UF, v, 0.022, 0.92, 0.022, WHITE);
  B.as(SURF.wood); B.box(RAILU, UF + 0.92, (ST.top + IV) / 2, 0.08, 0.06, IV - ST.top, 0x7b4a26);
  B.add(HG.cyl, RAILU, UF, ST.top, 0.06, 1.02, 0.06, 0x8b5a2b); B.add(HG.ball, RAILU, UF + 1.06, ST.top, 0.075, 0.075, 0.075, 0x8b5a2b);
  card(g, rugTex(T.rug), 2.4, 2.4, null, 0.6, 0.5, { y: UF + 0.01, rot: 0.1 });

  // ---- the bed: headboard on the right wall, pillows at that end, a quilt; a cover that comes up when you lie down
  {
    const L = BED.u1 - BED.u0, W = BED.v1 - BED.v0, cu = (BED.u0 + BED.u1) / 2, cv = (BED.v0 + BED.v1) / 2;
    B.as(SURF.wood);
    B.add(HG.soft, cu, UF + 0.12, cv, L, 0.26, W + 0.08, T.wood);                               // frame
    for (const uu of [BED.u0 + 0.06, BED.u1 - 0.06]) for (const vv of [BED.v0 + 0.06, BED.v1 - 0.06]) B.add(HG.cyl, uu, UF, vv, 0.05, 0.14, 0.05, T.wood2);
    if (sex === "f") {   // a scalloped white headboard with a pink heart
      B.add(HG.soft, IU - 0.06, UF, cv, 0.1, 1.15, W + 0.16, T.wood);
      for (let k = 0; k < 3; k++) B.add(HG.disc, IU - 0.06, UF + 1.05, cv - 0.5 + k * 0.5, 0.26, 0.1, 0.26, T.wood, 0, 0, Math.PI / 2);
      B.add(HG.ball, IU - 0.12, UF + 0.95, cv - 0.07, 0.1, 0.1, 0.04, 0xff5c8a); B.add(HG.ball, IU - 0.12, UF + 0.95, cv + 0.07, 0.1, 0.1, 0.04, 0xff5c8a);
      B.add(GEO.cone, IU - 0.12, UF + 0.92, cv, 0.13, 0.16, 0.04, 0xff5c8a, Math.PI / 2, Math.PI);
    } else {            // a wooden headboard with a blue racing stripe
      B.add(HG.soft, IU - 0.06, UF, cv, 0.1, 1.05, W + 0.16, T.wood);
      B.add(GEO.box, IU - 0.115, UF + 0.6, cv, 0.02, 0.16, W - 0.1, 0x3a86ff); B.add(GEO.box, IU - 0.115, UF + 0.8, cv, 0.02, 0.06, W - 0.1, 0xffffff);
    }
    B.add(GEO.box, BED.u0 + 0.05, UF, cv, 0.1, 0.62, W + 0.16, T.wood);                          // footboard
    B.as(SURF.cloth);
    B.add(HG.soft, cu, UF + 0.36, cv, L - 0.12, 0.24, W - 0.04, T.sheet);                         // mattress
    B.add(HG.softer, cu - 0.32, UF + 0.56, cv, L - 0.7, 0.08, W + 0.06, T.quilt);                  // quilt (turned down)
    B.add(GEO.box, BED.u0 + 0.12, UF + 0.6, cv, 0.04, 0.02, W, T.quilt2);
    for (let k = 0; k < 4; k++) B.add(GEO.box, cu - 0.9 + k * 0.42, UF + 0.635, cv, 0.08, 0.008, W + 0.02, T.quilt2);   // stripes
    B.add(HG.softer, BED.u1 - 0.42, UF + 0.6, cv - 0.33, 0.36, 0.16, 0.56, 0xffffff, 0, 0, 0.15);   // pillows
    B.add(HG.softer, BED.u1 - 0.42, UF + 0.6, cv + 0.33, 0.36, 0.16, 0.56, 0xffffff, 0, 0, 0.15);
    if (sex === "f") { B.add(HG.ball, BED.u1 - 0.62, UF + 0.78, cv, 0.13, 0.12, 0.05, 0xff8fc8, Math.PI / 2 + 0.3, 0, 0); }   // a little heart cushion
    else B.add(HG.ball, BED.u1 - 0.62, UF + 0.76, cv, 0.12, 0.12, 0.12, 0xffffff);                   // a soccer-ball cushion
    if (bunk) {   // 2026-12-10 round 3 (user): "the cousins should have a bunk bed"
      B.as(SURF.wood);
      for (const uu of [BED.u0 + 0.06, BED.u1 - 0.06]) for (const vv of [BED.v0 + 0.02, BED.v1 - 0.02]) B.add(HG.cyl, uu, UF, vv, 0.055, BUNK.post, 0.055, T.wood2);
      B.add(HG.soft, cu, BUNK.y, cv, L, 0.18, W + 0.08, T.wood);                                       // upper frame
      B.as(SURF.cloth);
      B.add(HG.soft, cu, BUNK.y + 0.14, cv, L - 0.12, 0.2, W - 0.04, T.sheet);                           // upper mattress
      B.add(HG.softer, cu - 0.32, BUNK.top - 0.02, cv, L - 0.7, 0.08, W + 0.06, BUNK.quilt);             // the cousin's quilt
      for (let k = 0; k < 4; k++) B.add(GEO.box, cu - 0.9 + k * 0.42, BUNK.top + 0.055, cv, 0.08, 0.008, W + 0.02, 0xffffff);
      B.add(HG.softer, BED.u1 - 0.42, BUNK.top, cv - 0.3, 0.36, 0.16, 0.56, 0xffffff, 0, 0, 0.15);
      B.add(HG.softer, BED.u1 - 0.42, BUNK.top, cv + 0.3, 0.36, 0.16, 0.56, 0xffffff, 0, 0, 0.15);
      B.as(SURF.wood);
      for (const vv of [BED.v0 + 0.02, BED.v1 - 0.02]) B.add(GEO.box, cu + 0.25, BUNK.top + 0.12, vv, L - 0.9, 0.08, 0.05, T.wood2);   // guard rails
      // the ladder up the foot end
      for (const vv of [cv - 0.26, cv + 0.26]) B.add(HG.cyl, BED.u0 - 0.04, UF, vv, 0.03, BUNK.post - 0.2, 0.03, T.wood2);
      for (let k = 1; k <= 5; k++) B.add(HG.cyl, BED.u0 - 0.04, UF + k * 0.34, cv - 0.26, 0.022, 0.52, 0.022, T.wood, 0, Math.PI / 2, 0);
    }
    box(BED.u0, BED.u1, BED.v0, BED.v1);
    // the cover over a lying kid (hidden until you lie down)
    // 2026-12-10 round 3 (user): "the blanket should cover the character, not semi-glitched with the clothes showing
    // through." The quilt is a full mound now (0.62 tall, the bed's full width, feet to shoulders), well over a lying body.
    const cb = new Batch(); cb.as(SURF.cloth);
    const qL = L - 0.58, qu = BED.u0 + 0.06 + qL / 2;   // feet to the neck (the head sits at u1-0.32)
    cb.add(HG.softer, qu, BED.top - 0.06, cv, qL, 0.62, W + 0.04, T.quilt);
    cb.add(HG.soft, BED.u0 + 0.06 + qL - 0.12, BED.top + 0.36, cv, 0.24, 0.24, W + 0.06, T.quilt2);   // the turned-down top
    cover = cb.build(vcMat()); cover.visible = false; g.add(cover);
    if (bunk) {   // the same for the cousin up top
      const cb2 = new Batch(); cb2.as(SURF.cloth);
      cb2.add(HG.softer, qu, BUNK.top - 0.06, cv, qL, 0.62, W + 0.04, BUNK.quilt);
      cb2.add(HG.soft, BED.u0 + 0.06 + qL - 0.12, BUNK.top + 0.36, cv, 0.24, 0.24, W + 0.06, 0xffffff);
      cover2 = cb2.build(vcMat()); cover2.visible = false; g.add(cover2);
    } else cover2 = null;
  }
  // ---- nightstand + lamp + alarm clock (beside the pillows, back side)
  {
    const N = at(B, IU - 0.3, -0.62, -Math.PI / 2);
    B.as(SURF.wood); N(GEO.box, 0, UF, 0, 0.5, 0.6, 0.45, T.wood); N(GEO.box, 0, UF + 0.32, 0.225, 0.42, 0.18, 0.02, T.wood2); N(HG.ball, 0, UF + 0.41, 0.24, 0.025, 0.025, 0.025, 0xd4af37);
    B.as(SURF.paint); N(HG.cylT, -0.1, UF + 0.6, 0, 0.08, 0.22, 0.08, sex === "f" ? 0xff8fc8 : 0x3a86ff); N(HG.cone, -0.1, UF + 0.8, 0, 0.14, 0.18, 0.14, 0xfff6d5);
    N(GEO.box, 0.12, UF + 0.6, 0.05, 0.14, 0.1, 0.06, 0xe63946); N(GEO.box, 0.12, UF + 0.62, 0.081, 0.1, 0.06, 0.005, 0x111111);
    box(IU - 0.55, IU, -0.9, -0.35);
  }
  // ---- the desk under the front wall's middle, a chair, a laptop (Bidaroo on screen), a desk lamp, pencils
  {
    const D = at(B, -0.6, 3.02, Math.PI);
    B.as(SURF.wood); D(GEO.box, 0, UF + 0.72, 0, 1.4, 0.05, 0.6, T.wood);
    for (const x of [-0.65, 0.65]) D(GEO.box, x, UF, 0, 0.05, 0.72, 0.56, T.wood2);
    D(GEO.box, 0.42, UF + 0.3, 0.0, 0.5, 0.42, 0.55, T.wood2); for (const y of [0.35, 0.55]) D(HG.ball, 0.42, UF + y, 0.29, 0.025, 0.025, 0.025, 0xd4af37);
    B.as(SURF.paint);
    D(GEO.box, -0.05, UF + 0.77, 0.08, 0.5, 0.02, 0.34, 0xadb5bd);                              // laptop base
    D(GEO.box, -0.05, UF + 0.78, -0.09, 0.5, 0.32, 0.02, 0xadb5bd, 0, -0.25);                    // screen back
    D(HG.cylT, -0.5, UF + 0.77, -0.12, 0.05, 0.12, 0.05, 0xffbe0b); for (let k = 0; k < 3; k++) D(HG.cyl, -0.5 + (k - 1) * 0.02, UF + 0.8, -0.12, 0.008, 0.16, 0.008, [0xe63946, 0x3a86ff, 0x8ac926][k], 0, 0.15 * (k - 1));
    D(HG.disc, 0.45, UF + 0.77, -0.15, 0.08, 0.02, 0.08, 0x333333); D(HG.cyl, 0.45, UF + 0.77, -0.15, 0.012, 0.32, 0.012, 0x333333, 0, 0.3);
    D(HG.cone, 0.45, UF + 1.02, -0.05, 0.07, 0.1, 0.07, sex === "f" ? 0xb388ff : 0x2ec4b6, 0, 0.9);
    // the screen picture on the front of the lid (leaning back a little, facing the chair)
    const scr = card(g, screenTex("laptop"), 0.46, 0.29, null, 0, 0); scr.rotation.order = "YXZ"; scr.rotation.set(-0.25, Math.PI, 0); scr.position.set(-0.55, UF + 0.935, 3.095);
    box(-1.32, 0.12, 2.7, IV);
    const C = at(B, -0.6, 2.35, 0);   // chair, pulled out a little, facing the desk
    B.as(SURF.paint); C(HG.soft, 0, UF + 0.42, 0, 0.46, 0.08, 0.44, sex === "f" ? 0xff8fc8 : 0x3a86ff); C(HG.soft, 0, UF + 0.48, -0.2, 0.44, 0.5, 0.06, sex === "f" ? 0xff8fc8 : 0x3a86ff, 0, 0.1);
    C(HG.cyl, 0, UF + 0.08, 0, 0.03, 0.36, 0.03, 0x495057); for (let k = 0; k < 5; k++) C(HG.cyl, Math.sin(k * 1.257) * 0.2, UF + 0.05, Math.cos(k * 1.257) * 0.2, 0.02, 0.02, 0.02, 0x222222);
    C(HG.disc, 0, UF + 0.05, 0, 0.22, 0.03, 0.22, 0x495057);
  }
  // ---- dresser with the piggy bank (+ a mirror for her / a rocket model for him) against the back wall
  {
    const Dr = at(B, 2.65, -3.05, 0);
    B.as(SURF.wood); Dr(GEO.box, 0, UF, 0, 1.3, 0.95, 0.48, T.wood);
    for (let r = 0; r < 3; r++) { Dr(GEO.box, 0, UF + 0.08 + r * 0.28, 0.24, 1.2, 0.24, 0.02, T.wood2); for (const x of [-0.3, 0.3]) Dr(HG.ball, x, UF + 0.2 + r * 0.28, 0.26, 0.03, 0.03, 0.03, 0xd4af37); }
    B.as(SURF.paint);
    // the piggy bank: body, snout, ears, legs, a coin slot
    const pk = 0xff9ebb;
    Dr(HG.ball, -0.3, UF + 1.1, 0.02, 0.17, 0.13, 0.13, pk); Dr(HG.cyl, -0.13, UF + 1.06, 0.02, 0.05, 0.05, 0.05, 0xff7aa2, 0, 0, Math.PI / 2);
    for (const z of [-0.06, 0.06]) Dr(GEO.cone, -0.38, UF + 1.2, z, 0.04, 0.06, 0.03, pk);
    for (const x of [-0.4, -0.2]) for (const z of [-0.06, 0.06]) Dr(HG.cyl, x, UF + 0.95, z, 0.025, 0.06, 0.025, pk);
    Dr(GEO.box, -0.32, UF + 1.225, 0.02, 0.08, 0.01, 0.015, 0x6d2e46);
    for (let k = 0; k < 4; k++) Dr(HG.disc, 0.05 + k * 0.025, UF + 0.95 + k * 0.012, 0.05, 0.035, 0.01, 0.035, 0xffd166);   // a stack of coins
    if (sex === "f") {
      Dr(HG.disc, 0.35, UF + 0.95, -0.05, 0.12, 0.02, 0.12, 0xffffff); Dr(HG.cyl, 0.35, UF + 0.95, -0.05, 0.015, 0.18, 0.015, 0xffffff);
      Dr(HG.disc, 0.35, UF + 1.28, -0.05, 0.2, 0.02, 0.2, 0xd8f3ff, 0, Math.PI / 2); Dr(HG.torus, 0.35, UF + 1.28, -0.04, 0.2, 0.2, 0.2, 0xffd166);
      Dr(HG.cylT, 0.05, UF + 0.95, -0.1, 0.04, 0.1, 0.04, 0xc77dff); Dr(HG.ball, 0.05, UF + 1.08, -0.1, 0.03, 0.03, 0.03, 0xffffff);   // perfume-ish bottle -> a glitter jar
    } else {
      Dr(HG.cyl, 0.35, UF + 0.98, -0.05, 0.06, 0.4, 0.06, 0xffffff); Dr(GEO.cone, 0.35, UF + 1.38, -0.05, 0.06, 0.16, 0.06, 0xe63946);
      for (let k = 0; k < 3; k++) Dr(GEO.box, 0.35 + Math.sin(k * 2.09) * 0.07, UF + 0.96, -0.05 + Math.cos(k * 2.09) * 0.07, 0.02, 0.14, 0.08, 0xe63946, k * 2.09);
      Dr(HG.disc, 0.35, UF + 0.95, -0.05, 0.1, 0.03, 0.1, 0x495057);
      Dr(GEO.box, 0.05, UF + 0.95, -0.08, 0.2, 0.03, 0.12, 0x222222); for (const x of [-0.04, 0.14]) Dr(HG.ball, x, UF + 0.98, -0.08, 0.035, 0.02, 0.035, 0x222222);   // a game controller
    }
    box(1.95, 3.35, -IV, -2.78);
  }
  // ---- bookshelf (money books on it) against the back wall, left of the dresser
  {
    const K = at(B, 0.55, -3.1, 0);
    B.as(SURF.wood); K(GEO.box, 0, UF, 0, 1.1, 1.6, 0.36, T.wood);
    for (const y of [0.04, 0.42, 0.8, 1.18]) K(GEO.box, 0, UF + y, 0.01, 1.0, 0.03, 0.33, T.wood2);
    B.as(SURF.paint); for (const y of [0.07, 0.45, 0.83]) books(K, -0.47, UF + y, 0.03, 0.94, 0.33);
    K(HG.ball, 0.25, UF + 1.33, 0.03, 0.12, 0.12, 0.12, sex === "f" ? 0xc77dff : 0xff9f1c);   // a snow globe / a basketball
    if (sex === "f") K(HG.cylT, 0.25, UF + 1.21, 0.03, 0.12, 0.05, 0.12, 0xffd166);
    K(GEO.box, -0.25, UF + 1.21, 0.03, 0.3, 0.22, 0.05, 0xffbe0b); K(GEO.box, -0.25, UF + 1.25, 0.06, 0.24, 0.15, 0.01, 0xffffff);   // a trophy-ish frame
    box(-0.02, 1.12, -IV, -2.9);
  }
  // ---- the play corner: a bean bag, plushies or a ball + a toy chest
  {
    B.as(SURF.cloth);
    B.add(HG.softer, -2.15, UF, 1.65, 0.95, 0.55, 0.95, T.bag, 0.4); B.add(HG.softer, -2.3, UF + 0.25, 1.85, 0.75, 0.55, 0.32, T.bag, 0.4, -0.3);
    circ(-2.15, 1.65, 0.55);
    if (sex === "f") {   // a teddy bear and a bunny
      teddy(B, -1.75, 0.95, 0xc68642, 0.25); bunny(B, -1.45, 1.35, 0xffffff);
    } else {
      soccerBall(B, -1.5, 0.95); B.add(GEO.box, -2.15, UF + 0.56, 1.6, 0.2, 0.04, 0.12, 0x222222, 0.3);   // a controller on the bean bag
    }
    const C = at(B, -2.7, -1.2, Math.PI / 2);   // toy chest
    B.as(SURF.wood); C(HG.soft, 0, UF, 0, 1.0, 0.55, 0.55, sex === "f" ? 0xffffff : 0xe63946); C(HG.soft, 0, UF + 0.52, 0, 1.04, 0.1, 0.59, sex === "f" ? 0xffd1e8 : 0xc1121f);
    B.as(SURF.paint); C(GEO.box, 0, UF + 0.25, 0.28, 0.5, 0.12, 0.01, 0xffd166);
    box(-3.0, -2.4, -1.75, -0.65);
    // a laundry basket by the bed's foot
    B.add(HG.cylT, 1.5, UF, -1.55, 0.22, 0.45, 0.22, 0xe9c46a); B.add(HG.ball, 1.5, UF + 0.45, -1.55, 0.18, 0.08, 0.18, sex === "f" ? 0xc77dff : 0x2ec4b6);
    circ(1.5, -1.55, 0.3);
  }
  g.add(B.build(vcMat()));

  // ---- the walls up here: posters, the name bunting over the bed, fairy lights / a hoop and glow stars
  for (const [side, a, kind] of T.posters) if (kind) card(band[side].UH, posterTex(kind), 0.62, 0.82, side, a, UF + 1.45);
  const bnLen = Math.min(2.2, 0.45 * Math.max(4, (name || "").length));
  card(band.right.UH, bannerTex(name, T.banner), bnLen, 0.5, "right", 0.6, UF + 1.75, { alpha: true });
  card(band.back.UH, photoTex("fam"), 0.5, 0.4, "back", -0.2, UF + 1.5);
  if (sex === "f") {
    // fairy lights along the top of the back and right walls
    const pts = [];
    for (let i = 0; i <= 22; i++) { const t = i / 22; pts.push(["back", -2.9 + t * 7.2, UF + 1.9 - Math.sin(t * Math.PI * 3) * 0.12]); }
    for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(["right", -3.0 + t * 6.0, UF + 1.9 - Math.sin(t * Math.PI * 2) * 0.12]); }
    for (const sd of ["back", "right"]) {
      const mine = pts.filter((p) => p[0] === sd), BC = [0xffd166, 0xff8fab, 0x90e0ef, 0xb9fbc0, 0xffc6ff];
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), mine.length);
      const m4 = new THREE.Matrix4(), col = new THREE.Color();
      mine.forEach((p, i) => { const q = onWall(sd, p[1], 0.04); m4.makeTranslation(q.u, p[2], q.v); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHex(BC[i % BC.length])); });
      band[sd].UH.add(im);
    }
    // butterflies on the left wall over the stairwell
    for (const [a, y, c] of [[-1.5, UF + 1.28, 0xc77dff], [-0.9, UF + 1.53, 0xff8fc8], [-0.2, UF + 1.23, 0x7bdff2]]) {
      const bb = bandBatch("left", "UH"); bb.as(SURF.paint);
      for (const s of [-1, 1]) bb.add(HG.ball, -IU + 0.02, y, a + s * 0.07, 0.01, 0.08, 0.07, c);
    }
    // a canopy crown over the headboard with two sheer drapes (not with the bunk bed: it'd hang through the top bunk)
    if (!bunk) {
      const cbb = bandBatch("right", "UH"); cbb.as(SURF.paint);
      cbb.add(HG.disc, IU - 0.12, UF + 2.0 - 0.1, 0.6, 0.22, 0.08, 0.32, 0xffffff);
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) cbb.add(HG.soft, IU - 0.2 - k * 0.08, UF + 0.8, 0.6 + s * (0.5 + k * 0.1), 0.06, 1.15, 0.22, k % 2 ? 0xffd1e8 : 0xffe6f2);
    }
  } else {
    // a basketball hoop on the back wall + glow-in-the-dark stars on the right wall
    const hb = bandBatch("back", "UH"); hb.as(SURF.paint);
    hb.box(-1.4 + 2.9, UF + 1.55, -IV + 0.02, 0.7, 0.48, 0.03, 0xffffff); hb.box(-1.4 + 2.9, UF + 1.62, -IV + 0.04, 0.26, 0.2, 0.01, 0xe63946);
    hb.add(HG.torus, 1.5, UF + 1.58, -IV + 0.22, 0.15, 0.15, 0.15, 0xff6b00, 0, Math.PI / 2);
    hb.add(HG.cone, 1.5, UF + 1.36, -IV + 0.22, 0.13, 0.22, 0.13, 0xffffff);
    const sb = bandBatch("right", "UH"); sb.as(SURF.paint);
    for (let k = 0; k < 14; k++) sb.add(GEO.cone, IU - 0.02, UF + 1.3 + ((k * 37) % 9) * 0.07, -2.8 + ((k * 53) % 60) / 10, 0.05, 0.02, 0.05, 0xfff3a0, 0, 0, Math.PI / 2);
    // a pennant over the desk
    const pb = bandBatch("front", "UH"); pb.as(SURF.paint);
    pb.add(GEO.cone, -0.6, UF + 1.55, IV - 0.03, 0.12, 0.9, 0.01, 0x2ec4b6, 0, 0, Math.PI / 2);
  }
  // build the band batches that got things this time
  for (const side in band) for (const key of ["UL", "UH"]) { const grp = band[side][key], bb = grp.userData.B; if (bb) { grp.add(bb.build(vcMat())); grp.userData.B = null; } }
  upperIn = g; root.add(g);
  solidsU = solids;
  root.updateMatrixWorld(true);
}
function teddy(B, u, v, c) {
  const T = at(B, u, v, -0.8), y = UF;
  T(HG.ball, 0, y + 0.16, 0, 0.16, 0.17, 0.14, c); T(HG.ball, 0, y + 0.4, 0.02, 0.12, 0.12, 0.11, c);
  for (const s of [-1, 1]) { T(HG.ball, s * 0.09, y + 0.5, 0.01, 0.045, 0.045, 0.03, c); T(HG.ball, s * 0.15, y + 0.2, 0.06, 0.06, 0.1, 0.06, c); T(HG.ball, s * 0.09, y + 0.05, 0.1, 0.06, 0.05, 0.08, c); }
  T(HG.ball, 0, y + 0.37, 0.12, 0.05, 0.04, 0.04, 0xe9c9a0); T(HG.ball, 0, y + 0.39, 0.155, 0.015, 0.012, 0.01, 0x222222);
  for (const s of [-1, 1]) T(HG.ball, s * 0.045, y + 0.43, 0.1, 0.014, 0.014, 0.01, 0x222222);
  T(GEO.box, 0, y + 0.29, 0.1, 0.12, 0.04, 0.02, 0xff5c8a);
}
function bunny(B, u, v, c) {
  const T = at(B, u, v, -1.2), y = UF;
  T(HG.ball, 0, y + 0.13, 0, 0.12, 0.14, 0.11, c); T(HG.ball, 0, y + 0.33, 0.01, 0.1, 0.1, 0.09, c);
  for (const s of [-1, 1]) { T(HG.ball, s * 0.045, y + 0.5, 0, 0.03, 0.1, 0.02, c, 0, 0, s * 0.15); T(HG.ball, s * 0.045, y + 0.5, 0.012, 0.018, 0.07, 0.01, 0xffb3c6, 0, 0, s * 0.15); }
  T(HG.ball, 0, y + 0.31, 0.09, 0.015, 0.012, 0.01, 0xff8fab);
}
function soccerBall(B, u, v) {
  B.add(HG.ball, u, UF + 0.14, v, 0.14, 0.14, 0.14, 0xffffff);
  for (let k = 0; k < 8; k++) { const a = k * 0.785, b = k % 2 ? 0.5 : -0.4; B.add(HG.disc, u + Math.cos(a) * Math.cos(b) * 0.13, UF + 0.14 + Math.sin(b) * 0.13, v + Math.sin(a) * Math.cos(b) * 0.13, 0.04, 0.01, 0.04, 0x222222, -a, 0, Math.PI / 2 - b); }
}
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); };

// ---------------------------------------------------------------- build it all (world.js calls this)
export function buildHome(scene, colliders) {
  hs = house("home");
  ry = hs.face === "n" ? Math.PI : 0; cs = Math.cos(ry); sn = Math.sin(ry);
  root = new THREE.Group(); root.position.set(hs.x, 0, hs.z); root.rotation.y = ry;
  for (const side in SIDES) { band[side] = {}; for (const key in BANDS) { const g = new THREE.Group(); band[side][key] = g; root.add(g); } }
  // the ground-floor walls (outside siding, inside a warm cream), windows, the door frame, pictures
  for (const side in SIDES) { wallBand(side, "GL", hs.wall, 0xf6efe2); wallBand(side, "GH", hs.wall, 0xf6efe2); }
  const shut = shade(hs.roof, 0.8);
  for (const a of [-2.95, 2.95]) { windowOn("front", "GH", a, 1.25, 1.4, 1.2, { shutter: shut }); windowOn("back", "GH", a, 1.25, 1.4, 1.2); }
  windowOn("right", "GH", -0.3 - 2.0, 1.35, 1.0, 1.0);
  // the porch roof on its two posts (it goes with the front wall's top band: out of the way when you're inside)
  { const P = bandBatch("front", "GH");
    P.as(SURF.paint); P.box(0, 2.6, HD + 0.9, 2.8, 0.12, 1.9, TRIM);
    P.as(SURF.shingle); P.add(GEO.box, 0, 2.7, HD + 0.85, 3.0, 0.1, 2.1, hs.roof, 0, 0.12);
    P.as(SURF.paint); for (const px of [-1.25, 1.25]) P.add(HG.cyl, px, 0.3, HD + 1.7, 0.09, 2.3, 0.09, TRIM); }
  const photos = groundWallDecor();
  for (const side in band) for (const key of ["GL", "GH"]) { const grp = band[side][key], bb = grp.userData.B; if (bb) { grp.add(bb.build(vcMat())); grp.userData.B = null; } }
  for (const [side, a, y, kind] of photos) card(band[side].GH, photoTex(kind), 0.42, 0.34, side, a, y);
  roof = buildRoof(); root.add(roof);
  groundIn = buildGround(); root.add(groundIn);
  door = frontDoor(); root.add(door.group);
  scene.add(root);
  HOME.built = true;
  setBedroom("f", "");
  upperIn.visible = false;   // (seen only from inside)
  // colliders (world space): the four walls, the doorway left open; a bar across it while driving the cart
  const wall = (u0, u1, v0, v1, extra = {}) => {
    const a = toW(u0, v0), b = toW(u1, v1);
    const c = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), ...extra };
    colliders.push(c); return c;
  };
  wall(-HW, -DOORW, IV, HD); wall(DOORW, HW, IV, HD); wall(-HW, HW, -HD, -IV); wall(-HW, -IU, -HD, HD); wall(IU, HW, -HD, HD);
  HOME.doorBar = wall(-DOORW, DOORW, IV, HD, { off: true });
  root.updateMatrixWorld(true);
  return root;
}

// ---------------------------------------------------------------- being inside
// G.home = null outside, else { zone: "g" | "s" | "u", y, path, lying }. main.js walks the kid and calls stepHome().
export function insideFootprint(x, z) { if (!HOME.built) return false; const P = toL(x, z); return Math.abs(P.u) < IU && P.v < IV - 0.02 && P.v > -IV; }
export function enterHome(G) {
  G.home = { zone: "g", y: 0, path: null, lying: null };
  G.auto = null; G.guide = null;
  if (!HOME.hinted) { HOME.hinted = true; G.homeHint = true; }
}
// out the front door (walking out, bedtime, quitting): back on the path in front of the house
export function leaveHome(G, player, toPath) {
  if (!G.home) return;
  if (G.home.lying) getUp(G, player);
  G.home = null; G.view = null;
  if (toPath) { const p = toW(0, HD + 1.2); G.pos.x = p.x; G.pos.z = p.z; G.yaw = yawW(0); }
  homeView(G);
}
// the 🏠 button on the front path: step through the door and walk on into the living room
export function walkIn(G) {
  const p = toW(0, IV - 0.1); G.pos.x = p.x; G.pos.z = p.z; G.yaw = yawW(Math.PI);
  G.camYaw = G.yaw + Math.PI; enterHome(G); G.home.y = GF * 0.5; G.home.path = [{ u: 0, v: 2.2 }];
}
export function homeDoorPos() { return { ...toW(0, HD + 2.0), yaw: yawW(0) }; }
export const homeY = (G) => (G.home ? G.home.y : 0);

const boxPush = (P, b, r) => {
  if (b.c) { const du = P.u - b.u, dv = P.v - b.v, d = Math.hypot(du, dv), m = b.r + r; if (d < m && d > 1e-4) { P.u = b.u + du / d * m; P.v = b.v + dv / d * m; } return; }
  const nu = clamp(P.u, b.u0, b.u1), nv = clamp(P.v, b.v0, b.v1), du = P.u - nu, dv = P.v - nv, d2 = du * du + dv * dv;
  if (d2 >= r * r) return;
  if (d2 > 1e-8) { const d = Math.sqrt(d2); P.u = nu + du / d * r; P.v = nv + dv / d * r; return; }
  const o = [P.u - b.u0, b.u1 - P.u, P.v - b.v0, b.v1 - P.v], k = o.indexOf(Math.min(...o));
  if (k === 0) P.u = b.u0 - r; else if (k === 1) P.u = b.u1 + r; else if (k === 2) P.v = b.v0 - r; else P.v = b.v1 + r;
};
// One step of walking about inside (after main.js moved G.pos from ox, oz): the walls, the furniture, the stairs (the
// height follows the steps), up / down between the floors, out of the front door. Returns false when you walked out.
export function stepHome(G, ox, oz, dt) {
  const H = G.home, P = toL(G.pos.x, G.pos.z), O = toL(ox, oz);
  const inRun = (u) => clamp(u, ST.u0 + 0.27, ST.u1 - 0.27);
  if (H.zone === "s") {
    P.u = inRun(P.u);
    if (P.v > ST.bot + R + 0.06) H.zone = "g";
    else if (P.v < ST.top - R - 0.06) H.zone = "u";
  } else if (H.zone === "g") {
    // onto the bottom step: walking toward the back, lined up with the stairs
    if (P.v < O.v && O.v >= ST.bot + R - 0.02 && P.v < ST.bot + R + 0.02 && P.u < ST.u1 - 0.12) { H.zone = "s"; P.u = inRun(P.u); }
    else {
      const door = Math.abs(P.u) < DOORW - 0.28;
      P.u = clamp(P.u, -IU + R, IU - R);
      P.v = clamp(P.v, -IV + R, door ? HD + 0.6 : IV - R);
      for (const b of solidsG) boxPush(P, b, R);
      for (const k in parents) { const a = parents[k]; if (a.home) boxPush(P, { c: true, u: a.home.u, v: a.home.v, r: 0.3 }, R); }
      if (P.v > HD + 0.05) { const w = toW(P.u, P.v); G.pos.x = w.x; G.pos.z = w.z; return false; }
    }
  } else {
    // upstairs: the room east of the railing, the landing + hall along the back wall
    P.v = clamp(P.v, -IV + R, IV - R); P.u = Math.min(P.u, IU - R);
    if (P.v < ST.top - R) P.u = Math.max(P.u, -IU + R);
    else if (P.u < RAILU + 0.05 + R) {
      if (P.v > O.v && P.u < ST.u1 - 0.12 && O.v <= ST.top - R + 0.02) { H.zone = "s"; P.u = inRun(P.u); }
      else if (O.v < ST.top - R + 0.01 && O.u < RAILU + 0.05 + R) P.v = ST.top - R;
      else P.u = RAILU + 0.05 + R;
    }
    if (H.zone === "u") for (const b of solidsU) boxPush(P, b, R);
  }
  const yT = H.zone === "g" ? GF : H.zone === "u" ? UF : GF + clamp((ST.bot + R - P.v) / (RUN + 2 * R), 0, 1) * RISE;
  // smooth the little step up at the threshold; follow the stairs exactly
  H.y = H.zone === "s" || Math.abs(yT - H.y) < 0.02 ? yT : H.y + (yT - H.y) * Math.min(1, dt * 14);
  const w = toW(P.u, P.v); G.pos.x = w.x; G.pos.z = w.z;
  return true;
}
// Standing still (no step this frame): keep the height settling in after walking through the door.
export function settleHome(G, dt) {
  const H = G.home; if (!H || H.lying) return;
  const yT = H.zone === "g" ? GF : H.zone === "u" ? UF : H.y;
  H.y += (yT - H.y) * Math.min(1, dt * 14);
}
// A scripted walk (the ⬆️ / ⬇️ / 🚪 buttons): the next point to head for, in the world, or null when there.
export function homeWalkTarget(G) {
  const H = G.home; if (!H || !H.path || !H.path.length) return null;
  const t = H.path[0], w = toW(t.u, t.v);
  if (Math.hypot(w.x - G.pos.x, w.z - G.pos.z) < 0.16) { H.path.shift(); if (!H.path.length) { H.path = null; return null; } return homeWalkTarget(G); }
  return w;
}

// ---------------------------------------------------------------- the view inside: your own eyes' height
// Everything of the house shows. Called every frame: the front door, which floor's furniture to draw, and whether the
// town outside can be skipped (HOME.shut: you're in and the door is shut, so nothing out there can be seen).
let lastView = "", lastPlace = null;
export function homeView(G, dt = 0) {
  if (!HOME.built) return;
  const H = G.home, P = toL(G.pos.x, G.pos.z);
  const nearDoor = !G.driving && Math.abs(P.u) < 1.3 && P.v > IV - 1.35 && P.v < HD + 2.3 && !(H && H.zone !== "g") && !G.evening;
  if (door) door.update(dt, nearDoor ? 1 : 0);
  HOME.shut = !!(H && door && door.k < 0.02);
  const up = !!H && (H.zone !== "g" || P.u < -1.2);
  const key = (H ? "in" : "out") + up;
  if (key !== lastView) {
    lastView = key;
    if (upperIn) upperIn.visible = up;
    if (slabG) slabG.visible = !!H;
    if (cover && !(H && H.lying)) cover.visible = false;
    // the sun comes in as if the roof and walls weren't there (rooms full of light); the furniture still throws shadows
    const shell = (o) => o && o.traverse((m) => { if (m.isMesh) m.castShadow = !H; });
    shell(roof); shell(slabG); for (const sd in band) for (const k in BANDS) shell(band[sd][k]);
    if (upperIn) upperIn.traverse((m) => { if (m.isMesh) m.castShadow = H && H.zone !== "g"; });
  }
}
// things taller than your eyes: the camera stays out of them (house frame, with their tops)
const tall = () => [
  [3.68, IU, -2.38, -1.42, GF + 2], [0.2, 3.65, -IV, -2.9, GF + 2.2], [-1.5, -1.0, 2.8, IV, GF + 1.8], [1.45, 2.05, 0.45, 2.75, GF + 1],
  [-0.02, 1.12, -IV, -2.9, UF + 1.65], [BED.u0 - 0.1, IU, BED.v0 - 0.05, BED.v1 + 0.05, bedBunk ? UF + 2.6 : UF + 0.8], [1.95, 3.35, -IV, -2.78, UF + 1.4]
];
function blocked(u, v, y, T) {
  if (Math.abs(u) > IU - 0.16 || Math.abs(v) > IV - 0.16 || y > TOP - 0.24 || y < GF + 0.15) return true;
  const well = u < ST.u1 + 0.04 && v > ST.top && v < ST.bot;
  if (!well && y > UF - 0.28 && y < UF + 0.14) return true;                                              // the floor between
  if (u < ST.u1 + 0.12 && v < ST.bot + 0.1 && v > ST.top - 0.1 && y < GF + (ST.bot - v) / RUN * RISE + 0.22) return true;   // the stairs
  for (const b of T) if (u > b[0] - 0.12 && u < b[1] + 0.12 && v > b[2] - 0.12 && v < b[3] + 0.12 && y < b[4] && y > (b[4] > UF + 0.3 ? UF - 0.2 : 0)) return true;
  return false;
}
// The indoor camera: over the kid's shoulder at head height, pulled in when a wall or a tall thing is behind you; right
// up against something (or with G.eyes on) you look through the kid's own eyes. Returns { pos, look, eyes }.
const CAMV = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 66, k: 10, eyes: false };
let camD = 2.4;
export function homeCam(G, player, dt) {
  const H = G.home; if (!H) return null;
  const P = toL(G.pos.x, G.pos.z), hgt = player.height || 1.6, T = tall();
  const toWorld = (o, u, v, y) => { const w = toW(u, v); o.set(w.x, y, w.z); };
  if (H.lying) { toWorld(CAMV.pos, 0.95, -0.95, UF + 1.55); toWorld(CAMV.look, 3.5, 0.65, UF + 0.7); CAMV.eyes = false; return CAMV; }
  const yaw = G.camYaw - ry, pit = clamp(G.inPitch ?? 0.12, -0.6, 0.75);                                    // (house frame)
  const du = Math.sin(yaw), dv = Math.cos(yaw), head = H.y + hgt * 0.9;
  const eyes = !!G.eyes;
  const want = eyes ? 0 : clamp(2.5 + (G.zoom || 0) * 0.15, 1.5, 3.4), su = dv * 0.3, sv = -du * 0.3;       // a little over the shoulder
  let free = 0;
  if (!eyes) for (let d = 0.1; d <= want + 0.01; d += 0.1) {
    const k = Math.min(1, d / 1.2);
    if (blocked(P.u + du * d * Math.cos(pit) + su * k, P.v + dv * d * Math.cos(pit) + sv * k, head + 0.12 * k + Math.sin(pit) * d, T)) break;
    free = d;
  }
  camD = free < camD ? free : camD + (free - camD) * Math.min(1, dt * 4);
  CAMV.eyes = eyes || camD < 0.75;
  if (CAMV.eyes) {
    toWorld(CAMV.pos, P.u - du * 0.1, P.v - dv * 0.1, H.y + hgt * 0.93);
    toWorld(CAMV.look, P.u - du * 2 * Math.cos(pit), P.v - dv * 2 * Math.cos(pit), H.y + hgt * 0.93 - Math.sin(pit) * 2);
  } else {
    const k = Math.min(1, camD / 1.2);
    toWorld(CAMV.pos, P.u + du * camD * Math.cos(pit) + su * k, P.v + dv * camD * Math.cos(pit) + sv * k, head + 0.12 * k + Math.sin(pit) * camD);
    toWorld(CAMV.look, P.u - du * 1.2 + su * k, P.v - dv * 1.2 + sv * k, head - 0.12 - Math.sin(pit) * 1.0);
  }
  return CAMV;
}
// a fixed shot inside the house for a scene (dinner, the couch): eye and target in the house frame
export function roomShot(u, v, y, tu, tv, ty, fov = 60) {
  const a = toW(u, v), b = toW(tu, tv);
  return { pos: new THREE.Vector3(a.x, y, a.z), look: new THREE.Vector3(b.x, ty, b.z), fov, k: 5 };
}

// ---------------------------------------------------------------- lying down in bed
// The kid lies on their back (the idle pose turned flat), head on the pillow, the quilt pulled up over them.
export function lieDown(G, player) {
  const H = G.home; if (!H || H.lying || H.zone !== "u") return;
  const hgt = player.height || 1.8, cv = (BED.v0 + BED.v1) / 2;
  const headU = BED.u1 - 0.32, feetU = headU - hgt * 0.94;
  H.lying = { from: { x: G.pos.x, z: G.pos.z, yaw: G.yaw } };
  const w = toW(feetU, cv); G.pos.x = w.x; G.pos.z = w.z;
  G.yaw = yawW(Math.atan2(1, 0)) + Math.PI;   // the body's head end (its -z once laid back) toward the pillows (+u)
  H.y = BED.top + 0.11;
  if (player.body) player.body.rotation.x = -Math.PI / 2;
  if (player.hold) { player.holding = null; player.hold(null); }
  if (cover) cover.visible = true;
  sfx.tap();
}
export function getUp(G, player) {
  const H = G.home; if (!H || !H.lying) return;
  const w = toW(3.05, BED.v0 - 0.45); G.pos.x = w.x; G.pos.z = w.z; G.yaw = yawW(Math.PI);
  H.lying = null; H.y = UF;
  if (player.body) player.body.rotation.x = 0;
  if (cover) cover.visible = false;
}

// ---------------------------------------------------------------- Mom + Dad
// Mom cooks at the stove (the bartending arms read as stirring), Dad sits on the sofa watching the news. They turn to
// you when you come over; tap them to talk (they help with the grown-up parts: selling online, the bank, investing).
// They don't speak out loud (Grandma Lou is the game's only voice): their words are in the panel.
export function placeParents() {
  if (!HOME.built || parents.mom) return;
  parents.mom = makeActor({ body: PARENTS.mom });
  parents.mom.home = { u: 3.0, v: -2.2, yaw: Math.PI, hold: "bartend" };
  parents.dad = makeActor({ body: PARENTS.dad });
  parents.dad.home = { u: 1.95, v: 1.6, yaw: Math.PI / 2, hold: "seated", y: GF + 0.06, seat: true };
  for (const k in parents) {
    const a = parents[k], s = a.home, w = toW(s.u, s.v);
    a.root.position.set(w.x, s.y !== undefined ? s.y : GF, w.z); a.root.rotation.y = yawW(s.yaw);
    root.parent.add(a.root);
  }
}
export function updateParents(G, dt) {
  if (!parents.mom) return;
  for (const k in parents) {
    const a = parents[k], s = a.home;
    if (a.scripted) { a.update(dt, 0); continue; }   // the evening (evening.js) has them at the table / dancing
    const near = G.home && G.home.zone === "g" && Math.hypot(a.root.position.x - G.pos.x, a.root.position.z - G.pos.z) < 2.3;
    // Mom stops cooking and turns round to you; Dad stays sitting and looks over
    let want = yawW(s.yaw);
    if (near && !s.seat) want = Math.atan2(G.pos.x - a.root.position.x, G.pos.z - a.root.position.z);
    const d = Math.atan2(Math.sin(want - a.root.rotation.y), Math.cos(want - a.root.rotation.y));
    a.root.rotation.y += d * Math.min(1, dt * 5);
    const hold = s.seat ? s.hold : near ? null : s.hold;
    // (a stand-in figure gets its real body when the file lands: hold the pose again on the new body)
    if (a.hold && a.has && (hold !== a.holding || a.body !== a.heldOn) && (!hold || a.has(hold))) { a.holding = hold; a.heldOn = a.body; a.hold(hold); }
    a.update(dt, 0);
  }
}
function talk(G, who, acts) {
  const mom = who === "mom", a = parents[who];
  if (a && a.emote) a.emote(mom ? "💖" : "😄", 1.6);
  const teen = acts.isTeen && acts.isTeen();
  const lines = mom
    ? ["Hi sweetheart! How's your summer business going?", "I'm so proud of you for saving! 🐷", "Dinner's at seven. Don't sell ALL the lemons! 🍋", "Want to sell something online? I'll post it on Bidaroo with you."]
    : ["Hey, boss! 😄 How many cups today?", "Remember: save a little from every dollar.", "Rain tomorrow? Then today's the day to sell!", teen ? "Want to check your Sprout Invest account together?" : "The bank pays you to keep your money there. Neat, huh?"];
  const line = lines[Math.floor(Math.random() * lines.length)];
  const p = panel({ title: mom ? "Mom" : "Dad", icon: mom ? "👩" : "👨" });
  p.body.append(h("p", { class: "say" }, line));
  const row = h("div", { class: "row wrap" });
  if (mom) row.append(btn("Help Mom cook", () => { p.close(true); acts.cook(); }, { icon: "🍳", cls: "go" }));
  else row.append(btn("Watch the news with Dad", () => { p.close(true); acts.couch(); }, { icon: "🛋️", cls: "go" }));
  if (mom) row.append(btn("Sell online with Mom", () => { p.close(true); acts.online(); }, { icon: "💻", cls: "go" }), btn("Hug", () => { p.close(true); sfx.yay(); if (a && a.emote) a.emote("🤗", 1.6); }, { icon: "🤗" }));
  else row.append(teen ? btn("Sprout Invest with Dad", () => { p.close(true); acts.invest(); }, { icon: "🌱", cls: "go" }) : btn("The bank with Dad", () => { p.close(true); acts.bank(); }, { icon: "🏦", cls: "go" }),
    btn("High five", () => { p.close(true); sfx.yay(); if (a && a.emote) a.emote("✋", 1.6); }, { icon: "✋" }));
  p.body.append(row);
}

// ---------------------------------------------------------------- what you can tap in here
// acts: { openHome, tv, workbench, jars, book, computer, bed, online, bank, invest, isTeen, player, couch, fridge, cook }
export function homeSpots(G, acts) {
  const H = G.home, L = [];
  if (!H) return L;
  const add = (id, u, v, icon, label, act, r = 0.9) => { const w = toW(u, v); L.push({ id, x: w.x, z: w.z, icon, label, act, r }); };
  if (H.lying) { L.push({ id: "hsleep", x: G.pos.x, z: G.pos.z, icon: "😴", label: "Go to sleep", act: acts.bed, r: 9 }); return L; }
  if (H.zone === "g") {
    add("hdoor", 0, 2.75, "🚪", "Go outside", () => { H.path = [{ u: 0, v: HD + 0.5 }]; }, 0.85);
    add("hup", -3.95, 1.95, "⬆️", "Go up to my room", () => { H.path = [{ u: -3.95, v: 1.7 }, { u: -3.95, v: ST.top - 0.6 }, { u: -2.6, v: -2.7 }]; }, 0.85);
    add("htable", 1.6, 0.05, "🏠", "Family table", acts.openHome, 0.85);
    add("htv", 2.65, 0.75, "🛋️", "Sit with Dad + watch the news", acts.couch, 0.8);   // 2026-12-14: on the sofa beside Dad
    add("hfridge", 3.3, -1.6, "🧊", "Open the fridge", acts.fridge, 0.6);
    add("hbench", -2.35, -2.3, "🔨", "Workbench", acts.workbench, 0.8);
    add("hmom", 2.7, -1.55, "👩", "Talk to Mom", () => talk(G, "mom", acts), 0.8);
    add("hdad", 2.95, 2.55, "👨", "Talk to Dad", () => talk(G, "dad", acts), 0.75);
  } else if (H.zone === "u") {
    add("hdown", -3.95, -2.75, "⬇️", "Go downstairs", () => { H.path = [{ u: -3.95, v: -2.75 }, { u: -3.95, v: ST.bot + 0.7 }]; }, 0.8);
    add("hbed", 3.05, BED.v0 - 0.45, "🛏️", "Lie down", () => lieDown(G, acts.player()), 1.0);
    add("hdesk", -0.6, 2.2, "💻", "My computer", acts.computer, 0.85);
    add("hjars", 2.65, -2.45, "🐷", "My piggy bank", acts.jars, 0.8);
    add("hbook", 0.55, -2.5, "📚", "Read a money book", acts.book, 0.8);
  }
  return L;
}

// ---------------------------------------------------------------- the evening (evening.js): placing people round the house
// the four chairs round the kitchen table (house frame), each facing the table
export const SEATS = [0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return { u: 1.6 + Math.sin(a) * 0.82, v: -1.1 + Math.cos(a) * 0.82, yaw: a + Math.PI }; });
export const houseYaw = yawW;
export const houseGroup = () => (root ? root.parent : null);
export const familyParents = () => parents;
export const groundGroup = () => groundIn;
export const yawHouse = yawW;
// Put an actor at a spot in the house (house frame), standing (or seated: y a touch up), upright.
export function placeActor(a, u, v, yawH, y = GF) {
  const w = toW(u, v); a.root.position.set(w.x, y, w.z); a.root.rotation.y = yawW(yawH);
  if (a.body) a.body.rotation.x = 0;
}
export const seatActor = (a, k) => { const s = SEATS[k]; placeActor(a, s.u, s.v, s.yaw, GF + 0.06); };
// Lay an actor flat in the top bunk (the cousin at bedtime), like lieDown does for the kid.
export function layTopBunk(a) {
  const hgt = a.height || 1.8, cv = (BED.v0 + BED.v1) / 2, headU = BED.u1 - 0.32, feetU = headU - hgt * 0.94, w = toW(feetU, cv);
  a.root.position.set(w.x, BUNK.top + 0.11, w.z); a.root.rotation.y = yawW(Math.atan2(1, 0)) + Math.PI;
  if (a.body) a.body.rotation.x = -Math.PI / 2;
  if (cover2) cover2.visible = true;
}
export function upTopBunk(a) { if (a && a.body) a.body.rotation.x = 0; if (cover2) cover2.visible = false; }
// Put the parents back where they spend the day (Mom at the stove, Dad on the sofa).
export function parentsHome() {
  for (const k in parents) {
    const a = parents[k], s = a.home, w = toW(s.u, s.v);
    a.scripted = false; a.root.position.set(w.x, s.y !== undefined ? s.y : GF, w.z); a.root.rotation.y = yawW(s.yaw);
    a.holding = undefined;
  }
}
