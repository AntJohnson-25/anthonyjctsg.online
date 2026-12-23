// Every fixed light on the block. tools/bake-light.mjs turns this list (with the map's boxes) into the light volume
// in lightvol.js; view.js builds the fixtures you see. After any change here or in map.js: node24 tools/bake-light.mjs.
//   k: street | flood | tube | wall | lantern | desk | fire | glow (no fixture)   i: strength   r: reach (m)
//   down: shines downward   (nx, nz): the way a wall fitting faces
globalThis.SP = globalThis.SP || {};
(function (SP) {
  "use strict";
  const L = [], SODIUM = [1, 0.56, 0.22], LED = [0.72, 0.86, 1], TUBE = [0.86, 1, 0.92], COOL = [0.62, 0.84, 1], WARM = [1, 0.7, 0.38], EMBER = [1, 0.38, 0.1];
  function add(k, x, y, z, c, i, r, o) { L.push(Object.assign({ k: k, x: x, y: y, z: z, c: c, i: i, r: r }, o || {})); }
  SP.MAP.decor.forEach(function (d) {
    if (d.kind === "lamp") {
      const dz = d.face || 0, dx = dz ? 0 : 1;           // the head hangs out over the road (view.js "lamp")
      add("street", d.x + dx * 1.45, 4.56, d.z + dz * 1.45, dz ? SODIUM : LED, dz ? 46 : 34, 17, { down: 1 });
    } else if (d.kind === "stash") add("desk", d.x + 0.95, 1.46, d.z - 0.55, WARM, 4.6, 9);
    else if (d.kind === "hoop") add("flood", d.x, 4.5, d.z, LED, 30, 16, { down: 1, nx: Math.cos(d.yaw), nz: Math.sin(d.yaw) });
  });
  SP.MAP.fires.forEach(function (f) { add("fire", f.x, 1.5, f.z, EMBER, 10, 11); });
  [[12, -11], [17, -14], [22, -14], [14, -19]].forEach(function (p) { add("tube", p[0], 4.02, p[1], TUBE, 8, 11, { down: 1 }); });
  [[30, -12.6], [37, -12.6], [31, -18.4], [38, -18.4]].forEach(function (p) { add("tube", p[0], 4.02, p[1], COOL, 8, 11, { down: 1 }); });
  add("glow", 17, 3.3, -7.2, [1, 0.12, 0.08], 6, 9); add("glow", 34, 3.3, -7.2, [0.1, 0.5, 1], 6, 9);          // the shop signs
  [2.45, 5.65, 8.9].forEach(function (y, f) { [-38.5, -31.5, -24.5, -17.5].forEach(function (x, i) { if ((i + f) % 4 !== 3) add("wall", x, y, 12.12, WARM, 3.6, 8, { nx: 0, nz: -1 }); }); });
  add("wall", -26.15, 2.45, 18, WARM, 4, 9, { nx: -1, nz: 0 });
  [[-37, 3.2, 24.2, 0, 1], [-19, 3.2, 24.2, 0, 1], [-37, 4.2, -18.2, 0, -1], [-21, 4.2, -18.2, 0, -1], [24.6, 3.1, -22.2, 0, -1],
    [-20, 3.7, -37.85, 0, 1], [-38, 3.7, -37.85, 0, 1], [15, 3.7, -37.85, 0, 1], [-47.85, 3.6, -13, 1, 0], [-47.85, 3.6, 28, 1, 0], [47.85, 3.6, 13, -1, 0], [47.85, 3.6, 30, -1, 0], [16.6, 2.75, 26.35, 0, -1], [-10, 3.7, 37.85, 0, -1], [20, 3.4, 37.85, 0, -1]]
    .forEach(function (p, i) { add("wall", p[0], p[1], p[2], i % 3 === 1 ? LED : SODIUM, 11, 12, { nx: p[3], nz: p[4] }); });
  add("lantern", 35, 2.15, -24.4, WARM, 5, 9); add("lantern", 38, 2.15, -24.4, WARM, 5, 9); add("glow", 44, 1.4, -33.8, [0.35, 1, 0.5], 3.4, 8);
  add("glow", 17, 1.1, 17.2, EMBER, 4.5, 8); add("desk", -30.9, 3.9, -16.6, WARM, 3, 7);
  SP.LIGHTS = L;
  // The volume: cells of about 0.6 m, 14 layers up to 12 m.
  SP.VOL = { nx: 160, ny: 14, nz: 128, x0: -48, y0: 0, z0: -38, sx: 96, sy: 12, sz: 76, max: 5 };
})(globalThis.SP);
