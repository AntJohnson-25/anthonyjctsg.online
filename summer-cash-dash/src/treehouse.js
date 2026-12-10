// 2026-12-10 (user): the treehouse dream, built out. A big oak with a plank cabin up on a deck, a ladder you climb
// with the library's Mixamo "Climbing Ladder" loop (the clip X-Parkour and My Block use) and a haul over the top
// ("Climbing", the clip's second half), and a detailed inside: plank walls, a rag rug, bean bags, a bookshelf, string
// lights, posters, a filming corner (ring light + phone on a tripod), a telescope at the window and a toy chest.
// Inside, the roof lifts off (hidden) so the camera looks down into the room; the kid walks about up there.
//
// Layout (x east, z south): the trunk stands at the cabin's west side; the deck runs out east to the ladder.
import * as THREE from "three";
import { Batch, GEO, SURF, vcMat } from "./batch.js";
import { TREEHOUSE } from "./town.js";

export const TH = (() => {
  const x = TREEHOUSE.x, z = TREEHOUSE.z;
  const FY = 3.6;                                   // the floor up there
  const cab = { x0: x - 1.9, x1: x + 1.9, z0: z - 1.75, z1: z + 1.75 }; // cabin inside walls
  const deck = { x0: cab.x1, x1: cab.x1 + 1.5, z0: z - 1.3, z1: z + 1.3 }; // the porch in front of the door (east)
  return {
    x, z, FY, cab, deck,
    trunk: { x: x - 2.5, z, r: 0.62 },              // against the west wall (it shows through the west window)
    door: { z: z, w: 1.05, h: 2.05 },
    ladder: { x: deck.x1 + 0.12, z: z },             // the rails stand at the deck's east edge
    base: { x: deck.x1 + 0.72, z: z },               // where you stand to climb (facing west, at the rungs)
    top: { x: deck.x1 - 0.45, z: z },                // where the haul over the top puts you on the deck
    tripod: { x: x + 0.9, z: z - 1.15 },             // the filming corner (north-east)
    shelf: { x: x - 1.6, z: z + 0.8 },               // bookshelf on the west wall (runs z .. z + 0.86)
    scope: { x: x - 0.4, z: z + 1.55 },              // telescope at the south window
    chest: { x: x - 1.45, z: z - 1.2 },              // toy chest, north-west corner
    wallH: 2.6
  };
})();

const WOOD = [0xa0703f, 0x9a6a3a, 0xa8784a, 0x946436, 0xb07f4c, 0x8f6033];
const pickW = (i) => WOOD[(i * 7 + 3) % WOOD.length];

// higher-detail shapes just for in here (the town batch uses 10-12 sided ones)
const HG = {
  ball: new THREE.SphereGeometry(1, 24, 16),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0),
  cylT: new THREE.CylinderGeometry(0.75, 1, 1, 24).translate(0, 0.5, 0),       // tapered (trunk, pots)
  torus: new THREE.TorusGeometry(1, 0.09, 12, 48),
  disc: new THREE.CylinderGeometry(1, 1, 1, 48).translate(0, 0.5, 0),
  rope: new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0)
};

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// A kid-drawn poster: a picture + a word, on paper with tape corners.
function poster(kind) {
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = "#fffaf0"; g.fillRect(0, 0, w, h);
    g.lineWidth = 10; g.strokeStyle = { lemon: "#ffbe0b", rocket: "#3a86ff", goal: "#8ac926", piggy: "#ff8fab" }[kind]; g.strokeRect(8, 8, w - 16, h - 16);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "120px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    g.fillText({ lemon: "🍋", rocket: "🚀", goal: "🌟", piggy: "🐷" }[kind], w / 2, 130);
    g.fillStyle = "#33281e"; g.font = "bold 34px 'Comic Sans MS','Chalkboard SE',sans-serif";
    const words = { lemon: ["LEMONADE", "BOSS"], rocket: ["DREAM", "BIG!"], goal: ["SAVE A", "LITTLE"], piggy: ["EVERY", "DAY"] }[kind];
    g.fillText(words[0], w / 2, 238); g.fillText(words[1], w / 2, 280);
    g.fillStyle = "rgba(255,255,255,0.75)";
    for (const [tx, ty, r] of [[22, 18, -0.5], [w - 22, 18, 0.5]]) { g.save(); g.translate(tx, ty); g.rotate(r); g.fillRect(-26, -9, 52, 18); g.restore(); }
  });
}
// The round rag rug: rings of colour.
function rugTex() {
  return canvasTex(512, 512, (g, w) => {
    const cols = ["#e63946", "#ffbe0b", "#3a86ff", "#8ac926", "#ff8fab", "#9d4edd"];
    for (let r = 250, i = 0; r > 10; r -= 22, i++) {
      g.beginPath(); g.arc(w / 2, w / 2, r, 0, Math.PI * 2); g.fillStyle = cols[i % cols.length]; g.fill();
      g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 3; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
    }
  });
}
// "My summer goal" chalkboard.
function chalkTex() {
  return canvasTex(384, 256, (g, w, h) => {
    g.fillStyle = "#8a5a33"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#2d3a32"; g.fillRect(14, 14, w - 28, h - 28);
    g.fillStyle = "rgba(255,255,255,0.9)"; g.textAlign = "center";
    g.font = "bold 34px 'Comic Sans MS','Chalkboard SE',sans-serif"; g.fillText("MY SUMMER GOALS", w / 2, 62);
    g.font = "28px 'Comic Sans MS','Chalkboard SE',sans-serif";
    g.textAlign = "left"; g.fillText("✔ Save", 40, 112); g.fillText("✔ Spend", 40, 152); g.fillText("✔ Give", 40, 192);
    g.fillStyle = "#ffd6e0"; g.fillText("$$$ ⭐", 230, 152);
  });
}

// Build the whole treehouse. Returns { group, roof, glow, colliders } (glow = the string-light bulbs).
export function buildTreehouse() {
  const { x, z, FY, cab, deck, trunk, door, wallH } = TH;
  const B = new Batch(), group = new THREE.Group();

  // ---- the oak: a tapered trunk with root flares, three big limbs, lumpy leaf clumps above and round the cabin
  B.as(SURF.bark);
  // the trunk up to window height; the rest is in the roof group (R below) so it lifts off with the roof when you're inside
  B.add(HG.cylT, trunk.x, 0, trunk.z, trunk.r, FY + 1.1, trunk.r, 0x7a5230);
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.3; B.add(GEO.cone, trunk.x + Math.cos(a) * 0.5, 0, trunk.z + Math.sin(a) * 0.5, 0.3, 0.8, 0.3, 0x734c2c, 0, Math.cos(a) * 0.5, -Math.sin(a) * 0.5); }

  // ---- posts + cross braces under the deck
  B.as(SURF.wood);
  const posts = [[cab.x0 + 0.2, cab.z0 + 0.2], [cab.x0 + 0.2, cab.z1 - 0.2], [deck.x1 - 0.2, deck.z0 + 0.15], [deck.x1 - 0.2, deck.z1 - 0.15], [cab.x1, cab.z0 + 0.2], [cab.x1, cab.z1 - 0.2]];
  for (const [px, pz] of posts) B.box(px, 0, pz, 0.26, FY - 0.25, 0.26, 0x8a5a33);
  for (const [a, b] of [[0, 4], [1, 5], [2, 3]]) {
    const [ax, az] = posts[a], [bx, bz] = posts[b], len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
    B.add(GEO.box, (ax + bx) / 2, 0.6, (az + bz) / 2, 0.12, 0.16, len, 0x8a5a33, ry, 0.5);
  }
  // joists + floor boards (each board its own plank, a hair apart)
  B.box((cab.x0 + deck.x1) / 2, FY - 0.32, z, deck.x1 - cab.x0 + 0.3, 0.2, cab.z1 - cab.z0 + 0.5, 0x7d5230);
  for (let bx = cab.x0 - 0.1, i = 0; bx < cab.x1 - 0.05; bx += 0.24, i++) B.box(bx + 0.11, FY - 0.12, z, 0.22, 0.12, cab.z1 - cab.z0 + 0.4, pickW(i));
  for (let bz = deck.z0, i = 0; bz < deck.z1 - 0.05; bz += 0.24, i++) B.box((deck.x0 + deck.x1) / 2 + 0.05, FY - 0.12, bz + 0.11, deck.x1 - deck.x0 + 0.1, 0.12, 0.22, pickW(i + 2));
  // deck railing (north + south sides of the porch, a gap at the ladder)
  for (const zz of [deck.z0 + 0.06, deck.z1 - 0.06]) {
    B.box((deck.x0 + deck.x1) / 2, FY + 0.95, zz, deck.x1 - deck.x0, 0.1, 0.1, 0xb07f4c);
    for (let k = 0; k <= 5; k++) B.box(deck.x0 + 0.1 + k * (deck.x1 - deck.x0 - 0.2) / 5, FY, zz, 0.07, 0.95, 0.07, 0x9c6b3e);
  }
  for (const zz of [deck.z0 + 0.06, deck.z1 - 0.06]) B.box(deck.x1 - 0.06, FY, zz, 0.12, 1.05, 0.12, 0x8a5a33);

  // ---- the ladder: two rails from the ground to above the deck, round rungs
  const L = TH.ladder;
  for (const dz of [-0.36, 0.36]) B.box(L.x, 0, L.z + dz, 0.1, FY + 1.05, 0.1, 0x8a5a33);
  B.as(SURF.wood);
  for (let y = 0.32; y < FY; y += 0.32) B.add(HG.rope, L.x, y, L.z - 0.36, 0.045, 0.72, 0.045, 0xb58450, 0, Math.PI / 2, 0);

  // ---- cabin walls: horizontal planks, with the door (east) and a window each on the north, south and west walls
  const T = 0.12, board = 0.2;
  const wallRun = (axis, fixed, a0, a1, holes) => {
    for (let y = FY, i = 0; y < FY + wallH - 0.01; y += board, i++) {
      // cut the run around any opening this board crosses
      let segs = [[a0, a1]];
      for (const ho of holes) if (y + board > ho.y0 && y < ho.y1) segs = segs.flatMap(([s0, s1]) => (ho.a1 <= s0 || ho.a0 >= s1 ? [[s0, s1]] : [[s0, ho.a0], [ho.a1, s1]].filter(([p, q]) => q - p > 0.02)));
      for (const [s0, s1] of segs) {
        const c = pickW(i + (axis === "x" ? 1 : 4)), m = (s0 + s1) / 2, len = s1 - s0;
        if (axis === "x") B.box(m, y, fixed, len, board - 0.015, T, c); else B.box(fixed, y, m, T, board - 0.015, len, c);
      }
    }
  };
  const win = (a, w = 1.1) => ({ a0: a - w / 2, a1: a + w / 2, y0: FY + 0.95, y1: FY + 1.85 });
  const doorHole = { a0: door.z - door.w / 2, a1: door.z + door.w / 2, y0: FY - 0.1, y1: FY + door.h };
  wallRun("x", cab.z0, cab.x0, cab.x1 + T / 2, [win(x + 0.1)]);            // north
  wallRun("x", cab.z1, cab.x0, cab.x1 + T / 2, [win(x - 0.4)]);            // south
  wallRun("z", cab.x0, cab.z0, cab.z1, [win(z - 0.2, 0.9)]);               // west
  wallRun("z", cab.x1, cab.z0, cab.z1, [doorHole]);                        // east (door)
  // corner posts + window frames, sills, open shutters, flower boxes
  for (const [cx, cz] of [[cab.x0, cab.z0], [cab.x0, cab.z1], [cab.x1, cab.z0], [cab.x1, cab.z1]]) B.box(cx, FY, cz, 0.2, wallH, 0.2, 0x7d5230);
  const frame = (axis, fixed, a, w, out) => {
    const W = w, y0 = FY + 0.95, y1 = FY + 1.85, c = 0xf1e3c6;
    const put = (ax, y, len, hgt, isV) => (axis === "x" ? B.box(ax, y, fixed, isV ? 0.08 : len, hgt, 0.18, c) : B.box(fixed, y, ax, 0.18, hgt, isV ? 0.08 : len, c));
    put(a - W / 2, y0, 0, y1 - y0, true); put(a + W / 2, y0, 0, y1 - y0, true);
    put(a, y1, W + 0.1, 0.08, false); put(a, y0 - 0.08, W + 0.25, 0.08, false);
    put(a, y0, 0, y1 - y0, true);                                            // the middle mullion
    // shutters (open, against the outside wall) + a flower box under the sill
    for (const s of [-1, 1]) {
      const sa = a + s * (W / 2 + 0.3);
      if (axis === "x") B.box(sa, y0, fixed + out * 0.08, 0.5, y1 - y0, 0.05, 0x2a9d8f); else B.box(fixed + out * 0.08, y0, sa, 0.05, y1 - y0, 0.5, 0x2a9d8f);
    }
    if (axis === "x") B.box(a, y0 - 0.3, fixed + out * 0.18, W, 0.22, 0.22, 0xb5651d); else B.box(fixed + out * 0.18, y0 - 0.3, a, 0.22, 0.22, W, 0xb5651d);
    B.as(SURF.leaf);
    for (let k = 0; k < 5; k++) {
      const fa = a - W / 2 + 0.12 + k * (W - 0.24) / 4, fx = axis === "x" ? fa : fixed + out * 0.18, fz = axis === "x" ? fixed + out * 0.18 : fa;
      B.add(HG.ball, fx, y0 - 0.02, fz, 0.1, 0.09, 0.1, [0xff006e, 0xffbe0b, 0xff8fab, 0x9d4edd, 0xfb5607][k]);
      B.add(GEO.leaf, fx, y0 - 0.1, fz, 0.13, 0.08, 0.13, 0x3fa34d);
    }
    B.as(SURF.wood);
  };
  frame("x", cab.z0, x + 0.1, 1.1, -1); frame("x", cab.z1, x - 0.4, 1.1, 1); frame("z", cab.x0, z - 0.2, 0.9, -1);
  // door frame + the door itself, swung open against the inside wall
  B.box(cab.x1, FY + door.h, door.z, 0.2, 0.12, door.w + 0.2, 0xf1e3c6);
  for (const s of [-1, 1]) B.box(cab.x1, FY, door.z + s * (door.w / 2 + 0.04), 0.2, door.h, 0.08, 0xf1e3c6);
  B.box(cab.x1 - 0.55, FY, door.z + door.w / 2 + 0.06, 1.0, door.h - 0.05, 0.06, 0xe76f51);
  B.add(HG.ball, cab.x1 - 0.95, FY + 1.0, door.z + door.w / 2 + 0.11, 0.05, 0.05, 0.05, 0xffd166);
  // a little sign over the door
  B.box(cab.x1 + 0.1, FY + door.h + 0.15, door.z, 0.06, 0.34, 1.3, 0xffd6a5);

  // ---- inside: rug, bean bags, crate table, bookshelf, toy chest, telescope, tripod + ring light, plants, lantern
  // bean bags (squashed high-res spheres with a dimple) + throw pillows
  for (const [bx, bz, c] of [[x - 0.6, z - 0.75, 0xff006e], [x + 0.35, z + 0.9, 0x3a86ff]]) {
    B.add(HG.ball, bx, FY + 0.32, bz, 0.55, 0.34, 0.55, c);
    B.add(HG.ball, bx + 0.12, FY + 0.5, bz + 0.1, 0.32, 0.18, 0.32, new THREE.Color(c).multiplyScalar(0.85).getHex());
  }
  for (const [px, pz, c, r] of [[x - 1.3, z + 0.3, 0xffbe0b, 0.3], [x - 1.25, z - 0.25, 0x8ac926, -0.4], [x + 1.4, z + 1.2, 0x9d4edd, 0.2]]) B.add(GEO.box, px, FY, pz, 0.42, 0.14, 0.42, c, r, 0.25);
  // crate table with a jar of coins and a book on it
  B.box(x, FY, z, 0.7, 0.42, 0.5, 0xc68b59);
  for (let k = 0; k < 3; k++) B.box(x, FY + 0.06 + k * 0.13, z - 0.255, 0.72, 0.05, 0.02, 0x8a5a33);
  B.add(HG.cyl, x - 0.15, FY + 0.42, z + 0.05, 0.1, 0.2, 0.1, 0xcfe8ff);
  B.add(HG.cyl, x - 0.15, FY + 0.42, z + 0.05, 0.085, 0.1, 0.085, 0xffd166);
  B.box(x + 0.15, FY + 0.42, z - 0.02, 0.26, 0.05, 0.2, 0x3a86ff, 0.4);
  // bookshelf on the west wall: 4 shelves of books of every colour + a piggy bank and a trophy on top
  const sh = TH.shelf;
  B.box(sh.x, FY, sh.z, 0.36, 1.7, 0.04, 0x8a5a33); B.box(sh.x, FY, sh.z + 0.86, 0.36, 1.7, 0.04, 0x8a5a33);
  B.box(sh.x - 0.17, FY, sh.z + 0.43, 0.02, 1.7, 0.9, 0x7d5230);
  for (let k = 0; k < 5; k++) B.box(sh.x, FY + 0.02 + k * 0.42, sh.z + 0.43, 0.36, 0.035, 0.9, 0x9c6b3e);
  const BOOK = [0xe63946, 0x3a86ff, 0xffbe0b, 0x8ac926, 0x9d4edd, 0xfb5607, 0x06d6a0, 0xef476f, 0x118ab2];
  for (let k = 0; k < 4; k++) {
    let bz = sh.z + 0.06;
    for (let i = 0; bz < sh.z + 0.8; i++) {
      const w = 0.05 + ((k * 7 + i * 3) % 4) * 0.015, hh = 0.26 + ((k + i * 5) % 3) * 0.04, lean = i % 7 === 6 ? 0.25 : 0;
      B.add(GEO.box, sh.x + 0.02, FY + 0.06 + k * 0.42, bz + w / 2, 0.26, hh, w, BOOK[(k * 5 + i) % BOOK.length], 0, lean);
      bz += w + 0.006;
    }
  }
  B.add(HG.ball, sh.x, FY + 1.82, sh.z + 0.25, 0.13, 0.11, 0.17, 0xff8fab);                 // piggy bank
  for (const dz of [-0.07, 0.07]) B.add(HG.ball, sh.x + 0.07, FY + 1.86, sh.z + 0.25 + dz, 0.03, 0.04, 0.03, 0xff8fab);
  B.add(HG.cyl, sh.x, FY + 1.72, sh.z + 0.62, 0.05, 0.1, 0.05, 0xffd166);                    // trophy
  B.add(HG.cylT, sh.x, FY + 1.82, sh.z + 0.62, 0.09, 0.14, 0.09, 0xffd166);
  // toy chest (lid propped open) with toys peeking out
  const ch = TH.chest;
  B.box(ch.x, FY, ch.z, 0.8, 0.5, 0.5, 0x2a9d8f);
  for (const dx of [-0.38, 0.38]) B.box(ch.x + dx, FY, ch.z, 0.05, 0.52, 0.52, 0xffd166);
  B.add(GEO.box, ch.x, FY + 0.5, ch.z - 0.26, 0.8, 0.06, 0.5, 0x2a9d8f, 0, -1.2);
  B.add(HG.ball, ch.x - 0.15, FY + 0.5, ch.z + 0.05, 0.13, 0.13, 0.13, 0xe63946);
  B.add(GEO.box, ch.x + 0.18, FY + 0.45, ch.z, 0.16, 0.16, 0.16, 0xffbe0b, 0.5, 0.3);
  // telescope on a little tripod at the south window
  const sc = TH.scope;
  // (legs lean in: tilting about x by -sin(a)k and about z by cos(a)k brings each top toward the middle)
  for (let k = 0; k < 3; k++) { const a = k * 2.1; B.add(HG.rope, sc.x + Math.cos(a) * 0.16, FY, sc.z + Math.sin(a) * 0.16, 0.018, 0.95, 0.018, 0x343a40, 0, -Math.sin(a) * 0.17, Math.cos(a) * 0.17); }
  B.add(HG.cyl, sc.x, FY + 0.9, sc.z - 0.25, 0.06, 0.7, 0.06, 0x3a0ca3, 0, Math.PI / 2 - 0.35, 0);
  B.add(HG.cyl, sc.x, FY + 1.13, sc.z + 0.38, 0.075, 0.08, 0.075, 0xffd166, 0, Math.PI / 2 - 0.35, 0);
  // the filming corner: phone on a tripod, a ring light, a little backdrop banner
  const tp = TH.tripod;
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4; B.add(HG.rope, tp.x + Math.cos(a) * 0.2, FY, tp.z + Math.sin(a) * 0.2, 0.02, 1.25, 0.02, 0x222222, 0, -Math.sin(a) * 0.16, Math.cos(a) * 0.16); }
  B.add(HG.rope, tp.x, FY + 1.15, tp.z, 0.025, 0.3, 0.025, 0x222222);
  B.box(tp.x, FY + 1.42, tp.z, 0.08, 0.32, 0.17, 0x111111, -0.6);
  B.add(HG.torus, tp.x - 0.02, FY + 1.58, tp.z + 0.05, 0.36, 0.36, 0.36, 0xf8f9fa, -0.6 + Math.PI / 2);
  B.add(HG.rope, tp.x + 0.55, FY, tp.z - 0.4, 0.02, 1.4, 0.02, 0x222222);
  // potted plants + a lantern on a hook + a hanging hammock chair rope
  for (const [px, pz] of [[cab.x1 - 0.3, cab.z1 - 0.3], [cab.x0 + 0.3, cab.z1 - 0.35]]) {
    B.add(HG.cylT, px, FY, pz, 0.16, 0.26, 0.16, 0xb5651d);
    B.as(SURF.leaf); B.add(GEO.leaf, px, FY + 0.42, pz, 0.24, 0.3, 0.24, 0x3fa34d); B.add(GEO.leaf, px + 0.06, FY + 0.62, pz - 0.05, 0.15, 0.2, 0.15, 0x5cb85c); B.as(SURF.wood);
  }
  B.add(HG.cyl, cab.x1 - 0.25, FY + 1.9, cab.z0 + 0.3, 0.09, 0.24, 0.09, 0xfff3b0);
  B.add(GEO.cone, cab.x1 - 0.25, FY + 2.14, cab.z0 + 0.3, 0.12, 0.1, 0.12, 0x343a40);
  // ceiling beams (seen from below when the roof is on, from above when it's lifted off)
  for (const bx of [x - 1.0, x, x + 1.0]) B.box(bx, FY + wallH - 0.05, z, 0.14, 0.14, cab.z1 - cab.z0 + 0.3, 0x7d5230);

  const main = B.build(vcMat());
  group.add(main);

  // ---- roof (its own batch, hidden while the kid is inside): a gable of shingle rows over the cabin + porch
  const R = new Batch();
  R.as(SURF.shingle);
  const rise = 1.35, half = (cab.z1 - cab.z0) / 2 + 0.45, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  const rx0 = cab.x0 - 0.45, rx1 = deck.x0 + 0.65;
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
    const u = (k + 0.5) / 7, along = -half + u * half;
    R.add(GEO.box, (rx0 + rx1) / 2, FY + wallH + rise * u - 0.05, z + s * (half - u * half), rx1 - rx0, 0.08, slope / 7 + 0.06, k % 2 ? 0xc1440e : 0xd1495b, 0, s * ang);
  }
  R.as(SURF.wood);
  R.box((rx0 + rx1) / 2, FY + wallH + rise - 0.05, z, rx1 - rx0 + 0.1, 0.16, 0.18, 0x7d5230);    // ridge
  // the oak's three big limbs + its lumpy canopy over the roof (part of this group: the camera looks down through it
  // when the kid's inside, so it lifts away with the roof)
  R.as(SURF.bark);
  R.add(HG.cylT, trunk.x, FY + 1.05, trunk.z, trunk.r * 0.75, 3.6, trunk.r * 0.75, 0x7a5230);   // upper trunk
  for (const [ry, len, up] of [[0.5, 3.0, 0.75], [2.3, 2.6, 0.85], [-0.9, 2.8, 0.7]]) R.add(HG.cyl, trunk.x, FY + 3.6, trunk.z, 0.2, len, 0.2, 0x7a5230, ry, up, 0);
  R.as(SURF.leaf);
  const clumps = [[0.6, 9.9, 0, 2.5], [-0.9, 9.3, -1.6, 2.0], [2.2, 9.4, 1.3, 2.1], [-0.8, 9.0, 1.8, 1.9], [2.0, 9.2, -1.7, 1.9], [0.9, 11.2, 0.3, 1.8],
    [-1.4, 7.9, 0.1, 1.6], [3.6, 8.3, -0.2, 1.5], [1.2, 8.4, 2.6, 1.5], [0.7, 8.5, -2.6, 1.6]];
  clumps.forEach(([dx, y, dz, r], i) => R.add(GEO.leaf, trunk.x + dx, y, trunk.z + dz, r, r * 0.85, r, [0x4caf50, 0x3fa34d, 0x5cb85c, 0x2e9e5b][i % 4]));
  R.as(SURF.wood);
  // gable ends: stacked shrinking boards
  for (const gx of [cab.x0, cab.x1]) for (let k = 0; k < 6; k++) { const w = (cab.z1 - cab.z0) * (1 - (k + 0.5) / 6); R.box(gx, FY + wallH + k * rise / 6, z, T, rise / 6, w, pickW(k)); }
  const roof = R.build(vcMat());
  group.add(roof);

  // ---- textured bits: the rug, posters, the chalkboard, the door sign
  const flat = (tex, w, h, px, py, pz, ry, rx = 0) => {
    // polygonOffset: these sit a few cm off a wall; it keeps them from flickering against it at a distance
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.position.set(px, py, pz); m.rotation.set(rx, ry, 0, "YXZ"); m.receiveShadow = true; group.add(m); return m;
  };
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.05, 64), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(x + 0.05, FY + 0.005, z + 0.05); rug.receiveShadow = true; group.add(rug);
  // (a plane faces +z: north wall 0, south wall PI, west wall PI/2, east wall -PI/2)
  flat(poster("lemon"), 0.55, 0.69, x - 1.2, FY + 1.55, cab.z0 + 0.07, 0);
  flat(poster("rocket"), 0.5, 0.62, cab.x1 - 0.07, FY + 1.55, z + 1.25, -Math.PI / 2);
  flat(poster("piggy"), 0.5, 0.62, cab.x0 + 0.07, FY + 1.55, z - 1.35, Math.PI / 2);
  flat(poster("goal"), 0.5, 0.62, cab.x1 - 0.07, FY + 1.55, z - 1.3, -Math.PI / 2);
  flat(chalkTex(), 1.05, 0.7, x + 1.2, FY + 1.45, cab.z1 - 0.07, Math.PI);
  flat(canvasTex(256, 64, (g, w, h) => { g.fillStyle = "#ffd6a5"; g.fillRect(0, 0, w, h); g.fillStyle = "#6a3d1e"; g.font = "bold 38px 'Comic Sans MS',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("MY HQ", w / 2, h / 2 + 2); }),
    1.22, 0.3, cab.x1 + 0.14, FY + door.h + 0.32, z, Math.PI / 2);

  // ---- string lights along the top of the inside walls + a pennant line across: unlit bulbs that glow at dusk
  const bulbs = [], pts = [];
  const sag = (a, b, n) => { for (let i = 0; i <= n; i++) { const u = i / n; pts.push([a[0] + (b[0] - a[0]) * u, FY + wallH - 0.25 - Math.sin(u * Math.PI) * 0.18, a[1] + (b[1] - a[1]) * u]); } };
  const ins = 0.12;
  sag([cab.x0 + ins, cab.z0 + ins], [cab.x1 - ins, cab.z0 + ins], 9); sag([cab.x1 - ins, cab.z1 - ins], [cab.x0 + ins, cab.z1 - ins], 9);
  sag([cab.x0 + ins, cab.z1 - ins], [cab.x0 + ins, cab.z0 + ins], 8);
  const bulbGeo = new THREE.SphereGeometry(0.045, 10, 8);
  const glow = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), pts.length);
  const BC = [0xffd166, 0xff8fab, 0x90e0ef, 0xb9fbc0, 0xffc6ff];
  const _m = new THREE.Matrix4(), _c = new THREE.Color();
  pts.forEach((p, i) => { _m.makeTranslation(p[0], p[1], p[2]); glow.setMatrixAt(i, _m); glow.setColorAt(i, _c.setHex(BC[i % BC.length])); bulbs.push(p); });
  group.add(glow);
  // the wire between bulbs
  const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1] + 0.04, p[2]))), new THREE.LineBasicMaterial({ color: 0x333333 }));
  group.add(wire);
  // pennants across the room (north wall to south wall)
  const P = new Batch(), PC = [0xe63946, 0xffbe0b, 0x3a86ff, 0x8ac926, 0x9d4edd, 0xff8fab];
  for (let i = 0; i < 9; i++) {
    const u = (i + 0.5) / 9, pz = cab.z0 + 0.15 + u * (cab.z1 - cab.z0 - 0.3), py = FY + wallH - 0.15 - Math.sin(u * Math.PI) * 0.3;
    P.add(GEO.cone, x + 0.5, py - 0.26, pz, 0.12, 0.26, 0.02, PC[i % PC.length], 0, Math.PI);
  }
  group.add(P.build(vcMat()));

  // ground colliders: the trunk, the posts and the ladder (the kid walks round them down below)
  const colliders = [{ c: true, x: trunk.x, z: trunk.z, r: trunk.r + 0.15, off: true }];
  for (const [px, pz] of posts) colliders.push({ c: true, x: px, z: pz, r: 0.25, off: true });
  colliders.push({ x0: L.x - 0.1, x1: L.x + 0.1, z0: L.z - 0.45, z1: L.z + 0.45, off: true });
  return { group, roof, glow, colliders };
}

// ---------------------------------------------------------------- climbing + being up there
// State lives on G.tree: null (on the ground) or { ph: "up" | "over" | "in" | "down0" | "down", t, y }.
// main.js calls stepTree() every frame while G.tree is set and skips its own walking + colliding.
const RUNG_RISE = 0.479, CYCLE = 0.77;   // the clip climbs 0.479 (x the kid's size / 1.8) per 0.77 s loop
const OVER_T0 = 1.55, OVER_T1 = 3.35;    // the haul-over part of "Climbing"
const CLIMB_RATE = 1.35;

export function climbSpeed(h) { return RUNG_RISE * ((h || 1.8) / 1.8) / CYCLE * CLIMB_RATE; }

export function startClimb(G, player) {
  if (G.tree) return;
  G.auto = null; G.guide = null;
  G.pos.x = TH.base.x; G.pos.z = TH.base.z; G.yaw = -Math.PI / 2;   // facing the rungs (west)
  G.tree = { ph: "up", t: 0, y: 0 };
  if (player.hold) { player.holding = "ladder_climb"; player.hold("ladder_climb", CLIMB_RATE); }
  // the clip is authored facing away from its ladder: turn the body round inside the root
  if (player.body) player.body.rotation.y = Math.PI;
}
export function startDown(G, player) {
  if (!G.tree || G.tree.ph !== "in") return;
  G.tree.ph = "down0"; G.tree.t = 0; G.tree.from = { x: G.pos.x, z: G.pos.z };
}

// One frame of climbing. Returns the speed to animate with (0 = standing / clip-driven).
export function stepTree(G, player, dt) {
  const s = G.tree, top = TH.FY - 1.05 * ((player.height || 1.8) / 1.8);
  if (s.ph === "up") {
    s.y = Math.min(top, s.y + climbSpeed(player.height) * dt);
    G.pos.x = TH.base.x - 0.25 * Math.min(1, s.y / 0.6); G.yaw = -Math.PI / 2;
    if (s.y >= top) {
      // up at the top rung: the haul over onto the deck
      s.ph = "over"; s.t = 0;
      if (player.hold) { player.holding = null; player.hold(null); }
      if (player.body) player.body.rotation.y = 0;
      s.dur = player.play ? player.play("climb_over", 1.15, OVER_T1, { from: OVER_T0, flat: true }) : 1.2;
      if (!s.dur) s.dur = 1.2;
      s.x0 = G.pos.x;
    }
    return 0;
  }
  if (s.ph === "over") {
    s.t += dt;
    const u = Math.min(1, s.t / s.dur), e = u * u * (3 - 2 * u);
    s.y = top + (TH.FY - top) * Math.min(1, e * 1.4);
    G.pos.x = s.x0 + (TH.top.x - s.x0) * e;
    if (u >= 1) { s.ph = "in"; s.y = TH.FY; }
    return 0;
  }
  if (s.ph === "down0") {
    // walk to the top of the ladder, turn to face the rungs, step down onto them
    s.t += dt;
    const u = Math.min(1, s.t / 0.55);
    G.pos.x = s.from.x + (TH.base.x - 0.25 - s.from.x) * u; G.pos.z = s.from.z + (TH.base.z - s.from.z) * u;
    s.y = TH.FY + (top - TH.FY) * u; G.yaw = -Math.PI / 2;
    if (u >= 1) {
      s.ph = "down";
      if (player.hold) { player.holding = "ladder_climb"; player.hold("ladder_climb", -CLIMB_RATE); }
      if (player.body) player.body.rotation.y = Math.PI;
    }
    return u < 1 ? 1.2 : 0;
  }
  if (s.ph === "down") {
    s.y = Math.max(0, s.y - climbSpeed(player.height) * dt);
    G.pos.x = TH.base.x - 0.25 * Math.min(1, s.y / 0.6);
    if (s.y <= 0) {
      if (player.hold) { player.holding = null; player.hold(null); }
      if (player.body) player.body.rotation.y = 0;
      G.tree = null; G.pos.x = TH.base.x; G.yaw = Math.PI / 2;
    }
    return 0;
  }
  return 0;
}
// Walking about up there: keep the kid inside the cabin, or out on the porch through the door.
export function clampInside(p, r = 0.32) {
  const { cab, deck, door } = TH;
  const inCab = p.x < cab.x1;
  if (inCab) {
    p.z = Math.max(cab.z0 + r, Math.min(cab.z1 - r, p.z));
    p.x = Math.max(cab.x0 + r, p.x);
    // through the east wall only at the door
    if (p.x > cab.x1 - r && Math.abs(p.z - door.z) > door.w / 2 - r * 0.6) p.x = cab.x1 - r;
  } else {
    p.x = Math.min(deck.x1 - 0.25, p.x);
    p.z = Math.max(deck.z0 + r, Math.min(deck.z1 - r, p.z));
    if (p.x < cab.x1 + r && Math.abs(p.z - door.z) > door.w / 2 - r * 0.6) p.x = cab.x1 + r;
  }
  // round the furniture: the crate table, the shelf, the chest, the telescope, the tripod
  const solid = [[TH.x, TH.z, 0.5], [TH.shelf.x, TH.shelf.z + 0.43, 0.5], [TH.chest.x, TH.chest.z, 0.45], [TH.scope.x, TH.scope.z, 0.3], [TH.tripod.x, TH.tripod.z, 0.3],
    [TH.x - 0.6, TH.z - 0.75, 0.5], [TH.x + 0.35, TH.z + 0.9, 0.5]];   // + the two bean bags
  for (const [sx, sz, sr] of solid) {
    const dx = p.x - sx, dz = p.z - sz, d = Math.hypot(dx, dz), m = sr + r * 0.6;
    if (d < m && d > 1e-4) { p.x = sx + dx / d * m; p.z = sz + dz / d * m; }
  }
}
