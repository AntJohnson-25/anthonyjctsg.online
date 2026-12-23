// Everything that moves in the air: muzzle flashes, tracers, sparks, smoke, blasts, spent brass, dropped magazines,
// bullet holes, fires, rain, steam, lamp halos and light shafts. All pooled: one draw call for every particle
// (premultiplied blending, so glowing and smoky ones mix), one for holes, one for brass, one for rain.
globalThis.SP = globalThis.SP || {};
(function (SP) {
  "use strict";
  const THREE = globalThis.THREE, X = SP.GFX;
  const FX = {};
  const R = Math.random, rr = function (a, b) { return a + Math.random() * (b - a); };
  let V = null;

  // ------------------------------------------------------------------ particles
  // shape: 0 soft dot · 1 smoke · 2 muzzle star · 3 streak · 4 fire · 5 ring · 6 chip (hard-edged)
  const MAX = 1800, F = 20;      // floats a particle: x y z vx vy vz | r g b a | size grow life age | grav drag shape rot spin stretch(+add)
  const P = new Float32Array(MAX * F), ADD = new Float32Array(MAX);
  let n = 0, geo = null, aP, aV, aC, aK;
  // o: { c: [r,g,b], a, size, grow, life, grav, drag, shape, rot, spin, stretch, add }
  function put(x, y, z, vx, vy, vz, o) {
    if (n >= MAX) return;
    const k = n++ * F;
    P[k] = x; P[k + 1] = y; P[k + 2] = z; P[k + 3] = vx; P[k + 4] = vy; P[k + 5] = vz;
    P[k + 6] = o.c[0]; P[k + 7] = o.c[1]; P[k + 8] = o.c[2]; P[k + 9] = o.a === undefined ? 1 : o.a;
    P[k + 10] = o.size; P[k + 11] = o.grow || 0; P[k + 12] = o.life; P[k + 13] = -1;
    P[k + 14] = o.grav || 0; P[k + 15] = o.drag || 0; P[k + 16] = o.shape || 0; P[k + 17] = o.rot === undefined ? R() * 6.28 : o.rot; P[k + 18] = o.spin || 0; P[k + 19] = o.stretch || 0;
    ADD[n - 1] = o.add ? 1 : 0;
  }
  FX.put = put;
  const PV = [
    "attribute vec4 iP; attribute vec4 iV; attribute vec4 iC; attribute vec4 iK; varying vec2 vU; varying vec4 vC; varying vec4 vK;",
    "void main(){ vU = position.xy; vC = iC; vK = iK; vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); vec2 q = position.xy;",
    " if (iV.w > 0.0) { vec3 d = (viewMatrix * vec4(iV.xyz, 0.0)).xyz; vec3 s = cross(d, normalize(mv.xyz)); s /= max(length(s), 1e-4); float w = max(iP.w, -mv.z * 0.0011); mv.xyz += d * iV.w * (q.y * 0.5 - 0.5) + s * w * q.x; }",
    " else { float c = cos(iK.y), t = sin(iK.y); mv.xy += vec2(c * q.x - t * q.y, t * q.x + c * q.y) * iP.w; }",
    " vC.a *= smoothstep(0.1, 0.55, -mv.z); gl_Position = projectionMatrix * mv; }"
  ].join("\n");
  const PF = [
    "uniform sampler2D uNoise; varying vec2 vU; varying vec4 vC; varying vec4 vK;",
    "void main(){ float r = length(vU), a = 0.0; vec3 c = vC.rgb; float sh = vK.x, u = vK.w;",
    " if (sh < 0.5) { a = smoothstep(1.0, 0.0, r); a *= a; }",
    " else if (sh < 1.5) { vec4 nz = texture2D(uNoise, vU * 0.23 + vK.y * 0.37); float e = nz.r * 0.6 + nz.g * 0.4; a = smoothstep(1.0, 0.15, r + (e - 0.45) * 0.75) * (0.55 + e * 0.6); c *= 0.72 + 0.55 * e + vU.y * 0.12; }",
    " else if (sh < 2.5) { float an = atan(vU.y, vU.x); float sp = pow(abs(cos(an * 2.5 + vK.y * 3.0)), 6.0) * 0.7 + pow(abs(cos(an * 1.5 + 1.0)), 10.0) * 0.5; a = smoothstep(0.34 + sp * 0.62, 0.0, r); a *= 0.4 + a; c = mix(c, vec3(9.0, 8.0, 6.0), smoothstep(0.34, 0.0, r)); }",
    " else if (sh < 3.5) { float e = 1.0 - abs(vU.x); a = e * e * smoothstep(-1.0, 0.6, vU.y) * smoothstep(1.0, 0.86, vU.y); }",
    " else if (sh < 4.5) { vec4 nz = texture2D(uNoise, vec2(vU.x * 0.3, vU.y * 0.22) + vec2(vK.y, vK.y * 1.7 - u * 0.5)); float e = nz.b * 0.6 + nz.a * 0.55; float b = smoothstep(1.0, 0.0, r) * 1.35; float k = b * e * 2.1 - u * 0.95; a = smoothstep(0.02, 0.42, k); c *= mix(vec3(0.55, 0.16, 0.05), vec3(1.25, 1.0, 0.6), smoothstep(0.1, 0.85, k)); }",
    " else if (sh < 5.5) { a = smoothstep(0.16, 0.0, abs(r - 0.82)); }",
    " else { a = step(max(abs(vU.x), abs(vU.y) * 1.7), 0.8); }",
    " a *= vC.a; if (a < 0.004) discard; gl_FragColor = vec4(c * a, a * (1.0 - vK.z));",
    " #include <tonemapping_fragment>",
    " #include <colorspace_fragment>",
    "}"
  ].join("\n");
  function premult(o) { return new THREE.ShaderMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide }, o)); }
  function quadGeo() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }
  function iattr(g, name, count, size) { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }
  function buildParticles(scene) {
    geo = quadGeo();
    aP = iattr(geo, "iP", MAX, 4); aV = iattr(geo, "iV", MAX, 4); aC = iattr(geo, "iC", MAX, 4); aK = iattr(geo, "iK", MAX, 4);
    geo.instanceCount = 0;
    const m = new THREE.Mesh(geo, premult({ vertexShader: PV, fragmentShader: PF, uniforms: { uNoise: X.U.uNoise } }));
    m.frustumCulled = false; m.renderOrder = 6;
    scene.add(m);
  }
  function stepParticles(dt) {
    const p = aP.array, v = aV.array, c = aC.array, q = aK.array;
    for (let i = 0; i < n; i++) {
      let k = i * F;
      const born = P[k + 13] < 0;          // its first frame: drawn where it appeared, however slow the frame
      if (born) P[k + 13] = 0; else P[k + 13] += dt;
      if (P[k + 13] >= P[k + 12]) { const l = --n; if (i !== l) { P.copyWithin(k, l * F, l * F + F); ADD[i] = ADD[l]; } i--; continue; }
      const h = born ? 0 : dt, dr = Math.max(0, 1 - P[k + 15] * h);
      P[k + 3] *= dr; P[k + 4] = P[k + 4] * dr - P[k + 14] * h; P[k + 5] *= dr;
      P[k] += P[k + 3] * h; P[k + 1] += P[k + 4] * h; P[k + 2] += P[k + 5] * h;
      if (P[k + 14] > 0 && P[k + 1] < 0.03 && P[k + 4] < 0) { P[k + 1] = 0.03; P[k + 4] *= -0.35; P[k + 3] *= 0.55; P[k + 5] *= 0.55; }
      P[k + 10] += P[k + 11] * h; P[k + 17] += P[k + 18] * h;
      const u = P[k + 13] / P[k + 12], j = i * 4, sh = P[k + 16];
      p[j] = P[k]; p[j + 1] = P[k + 1]; p[j + 2] = P[k + 2]; p[j + 3] = P[k + 10];
      const st = P[k + 19];
      if (st > 0) {
        const s = Math.hypot(P[k + 3], P[k + 4], P[k + 5]) || 1;
        v[j] = P[k + 3] / s; v[j + 1] = P[k + 4] / s; v[j + 2] = P[k + 5] / s; v[j + 3] = st;
      } else v[j + 3] = 0;
      const f = sh === 1 ? Math.min(1, u * 7) * (1 - u) : sh === 4 ? 1 : sh === 3 ? 1 : 1 - u * u;
      c[j] = P[k + 6]; c[j + 1] = P[k + 7]; c[j + 2] = P[k + 8]; c[j + 3] = P[k + 9] * f;
      q[j] = sh; q[j + 1] = P[k + 17]; q[j + 2] = ADD[i]; q[j + 3] = u;
    }
    geo.instanceCount = n;
    [aP, aV, aC, aK].forEach(function (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; });
  }
  // A colour lit by whatever light is at that spot.
  function lit(x, y, z, r, g, b, k) { const l = X.lightAt(x, y, z), m = k || 1; return [r * (l[0] + 0.05) * m, g * (l[1] + 0.06) * m, b * (l[2] + 0.075) * m]; }
  const hex = function (h) { return [Math.pow((h >> 16 & 255) / 255, 2.2), Math.pow((h >> 8 & 255) / 255, 2.2), Math.pow((h & 255) / 255, 2.2)]; };
  FX.smoke = function (x, y, z, size, color, life, op) {
    const h = hex(color === undefined ? 0xffffff : color);
    put(x, y, z, rr(-0.25, 0.25), rr(0.25, 0.6), rr(-0.25, 0.25), { c: lit(x, y, z, h[0], h[1], h[2], 1.5), a: op || 0.7, size: size * 0.6, grow: size * 0.8 / (life || 1), life: life || 1, shape: 1, spin: rr(-0.5, 0.5), drag: 0.4 });
  };
  // Glowing streaks thrown along (dx, dy, dz).
  function sparks(x, y, z, dx, dy, dz, count, speed, jit, c, life) {
    for (let i = 0; i < count; i++) {
      const s = speed * rr(0.35, 1.2);
      put(x, y, z, (dx + rr(-jit, jit)) * s, (dy + rr(-jit, jit)) * s, (dz + rr(-jit, jit)) * s, { c: c, size: 0.008, stretch: rr(0.06, 0.2), life: (life || 0.4) * rr(0.4, 1.2), grav: 11, shape: 3, add: 1 });
    }
  }
  function chips(x, y, z, dx, dy, dz, count, speed, h, size, life) {
    const c = lit(x, y, z, h[0], h[1], h[2], 1.2);
    for (let i = 0; i < count; i++) { const s = speed * rr(0.3, 1.2), v = rr(0.6, 1.2); put(x, y, z, (dx + rr(-0.6, 0.6)) * s, (dy + rr(-0.4, 0.8)) * s, (dz + rr(-0.6, 0.6)) * s, { c: [c[0] * v, c[1] * v, c[2] * v], size: size * rr(0.4, 1.2), life: (life || 0.8) * rr(0.5, 1.2), grav: 10.5, shape: 6, spin: rr(-14, 14) }); }
  }

  // ------------------------------------------------------------------ guns
  // size: 0.4 pistol .. 0.9 launcher; (dx, dy, dz) the way the barrel points.
  FX.muzzle = function (x, y, z, dx, dy, dz, size, mine) {
    const hot = [7, 4.2, 1.7], s = size;
    put(x + dx * s * 0.1, y + dy * s * 0.1, z + dz * s * 0.1, 0, 0, 0, { c: hot, size: s * rr(0.28, 0.42), life: 0.045, shape: 2, add: 1 });
    // The plume down the barrel line, and two gas jets out of the brake.
    put(x + dx * s * 1.05, y + dy * s * 1.05, z + dz * s * 1.05, dx, dy, dz, { c: hot, size: s * 0.12, stretch: s * rr(0.8, 1.2), life: 0.045, shape: 3, add: 1 });
    [1, -1].forEach(function (k) { const sx = -dz * k * 0.85 + dx * 0.5, sz = dx * k * 0.85 + dz * 0.5; put(x + sx * s * 0.4, y + s * 0.08, z + sz * s * 0.4, sx, 0.2, sz, { c: [5, 2.6, 1], size: s * 0.07, stretch: s * 0.42, life: 0.04, shape: 3, add: 1 }); });
    sparks(x, y, z, dx, dy, dz, mine ? 3 : 2, 11, 0.22, [6, 3, 0.9], 0.16);
    const c = lit(x, y, z, 0.7, 0.7, 0.72, 1.1);
    put(x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, dx * 1.6, 0.5, dz * 1.6, { c: c, a: mine ? 0.16 : 0.24, size: s * 0.14, grow: 0.75, life: 0.55, shape: 1, drag: 3, spin: rr(-1, 1) });
    X.flash(x + dx * 0.25, y + 0.1, z + dz * 0.25, 5 * s, 3 * s, 1.3 * s, 9 + s * 4, 0.075);
  };
  // The round itself: a glowing streak that runs down its path.
  const TR = [];
  FX.tracer = function (x0, y0, z0, x1, y1, z1, own) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz) || 1;
    if (len < 2 || TR.length > 60) return;
    TR.push({ x: x0, y: y0, z: z0, dx: dx / len, dy: dy / len, dz: dz / len, len: len, at: own ? 1.4 : 0.4, own: own });
  };
  function stepTracers(dt) {
    for (let i = TR.length - 1; i >= 0; i--) {
      const t = TR[i], seg = Math.min(4.5, t.at + 1), h = Math.min(t.at + 1.2, t.len);
      put(t.x + t.dx * h, t.y + t.dy * h, t.z + t.dz * h, t.dx, t.dy, t.dz, { c: t.own ? [5, 3.1, 1.2] : [7.5, 3.6, 1.1], a: t.own ? 0.55 : 0.9, size: 0.013, stretch: Math.min(seg, h), life: 0.0001, shape: 3, add: 1 });
      t.at += 230 * dt;
      if (t.at >= t.len) TR.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ holes and scorch marks
  const HOLES = 220; let hi = 0, holeMesh = null, hP, hN, hC;
  function buildHoles(scene) {
    const g = quadGeo();
    hP = iattr(g, "iP", HOLES, 4); hN = iattr(g, "iN", HOLES, 4); hC = iattr(g, "iC", HOLES, 4); g.instanceCount = 0;
    holeMesh = new THREE.Mesh(g, premult({
      uniforms: { uNoise: X.U.uNoise }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: "attribute vec4 iP; attribute vec4 iN; attribute vec4 iC; varying vec2 vU; varying vec4 vC; varying float vS; void main(){ vU = position.xy; vC = iC; vS = iN.w; vec3 n = iN.xyz; vec3 a = abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0); vec3 r = normalize(cross(a, n)), u = cross(n, r); float c = cos(iN.w * 40.0), s = sin(iN.w * 40.0); vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iP.w; gl_Position = projectionMatrix * viewMatrix * vec4(iP.xyz + n * 0.006 + r * q.x + u * q.y, 1.0); }",
      fragmentShader: "uniform sampler2D uNoise; varying vec2 vU; varying vec4 vC; varying float vS; void main(){ float r = length(vU); vec4 nz = texture2D(uNoise, vU * 0.16 + vS * 3.7); float e = nz.g; float a, d; if (vC.a < 0.0) { a = smoothstep(1.0, 0.25, r + (e - 0.5) * 0.9) * -vC.a; gl_FragColor = vec4(vec3(0.004) * a, a * 0.92); return; } float core = smoothstep(0.3, 0.2, r + (e - 0.5) * 0.12); float rim = smoothstep(0.95, 0.35, r + (nz.b - 0.5) * 1.1) * 0.8; float an = atan(vU.y, vU.x); float cr = smoothstep(0.06, 0.0, abs(sin(an * 2.5 + vS * 9.0)) * r) * smoothstep(1.0, 0.4, r) * 0.7; a = max(max(core, rim), cr) * vC.a; vec3 c = mix(vC.rgb * (0.65 + nz.r * 0.6), vec3(0.003), max(core, cr * 0.8)); gl_FragColor = vec4(c * a, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
    }));
    holeMesh.frustumCulled = false; holeMesh.renderOrder = 3; scene.add(holeMesh);
  }
  function hole(x, y, z, nx, ny, nz, size, c, a) {
    const i = hi++ % HOLES * 4;
    hP.array.set([x, y, z, size], i); hN.array.set([nx, ny, nz, R()], i); hC.array.set([c[0], c[1], c[2], a], i);
    holeMesh.geometry.instanceCount = Math.min(hi, HOLES);
    hP.needsUpdate = hN.needsUpdate = hC.needsUpdate = true;
  }
  // ------------------------------------------------------------------ contact shadows
  // Soft dark edges where walls, props and feet meet the ground, on every quality: one draw for the whole block.
  const FEET = 32;
  let cP = null, cN = null, cMesh = null, cBase = 0;
  function buildContacts(scene) {
    const L = SP.MAP.boxes.filter(function (b) { return !b.ground && !b.stair && !b.rail && b.miny < 0.12 && b.maxy > 0.3; }), g = quadGeo();
    cP = iattr(g, "iP", L.length + FEET, 4); cN = iattr(g, "iN", L.length + FEET, 4); cBase = L.length;
    L.forEach(function (b, i) { cP.array.set([b.cx, 0.026, b.cz, Math.min(0.62, 0.3 + b.maxy * 0.3)], i * 4); cN.array.set([b.hx, b.hz, Math.cos(b.yaw || 0), Math.sin(b.yaw || 0)], i * 4); });
    g.instanceCount = L.length;
    cMesh = new THREE.Mesh(g, premult({
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: "attribute vec4 iP; attribute vec4 iN; varying vec2 vL; varying vec2 vH; varying float vA; void main(){ float m = iN.x < 0.21 ? 0.3 : 0.45; vH = iN.xy; vA = iP.w; vL = position.xy * (iN.xy + m); vec3 w = iP.xyz + vec3(vL.x * iN.z - vL.y * iN.w, 0.0, vL.x * iN.w + vL.y * iN.z); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }",
      fragmentShader: "varying vec2 vL; varying vec2 vH; varying float vA; void main(){ float m = vH.x < 0.21 ? 0.3 : 0.45, r = min(0.3, min(vH.x, vH.y)); vec2 q = abs(vL) - vH + r; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; float a = clamp(1.0 - d / m, 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, a * sqrt(a) * vA); }",
      side: THREE.DoubleSide
    }));
    cMesh.frustumCulled = false; cMesh.renderOrder = 2; cMesh.layers.set(1); scene.add(cMesh);
  }
  function stepContacts() {
    const L = SP.Models.chars || [];
    let k = 0;
    for (let i = 0; i < L.length && k < FEET; i++) {
      const c = L[i], o = c && c.root;
      if (!o || !o.visible) continue;
      const g = V.world ? V.world.groundAt(o.position.x, o.position.z, o.position.y + 0.1, 0.1) : 0, up = o.position.y - g;
      if (g < -1 || up > 1.2) continue;
      const j = (cBase + k++) * 4;
      cP.array.set([o.position.x, g + 0.028, o.position.z, 0.6 * (1 - up / 1.2)], j); cN.array.set([0.2, 0.2, 1, 0], j);
    }
    cMesh.geometry.instanceCount = cBase + k; cP.needsUpdate = cN.needsUpdate = true;
  }

  const SURF = { concrete: hex(0xa8a39a), brick: hex(0xa2614a), metal: hex(0x8d9196), wood: hex(0xa07a4e), glass: hex(0xcfe4ee), dirt: hex(0x6a5238) };
  FX.impact = function (x, y, z, nx, ny, nz, surf) {
    const h = SURF[surf] || SURF.concrete, ox = x + nx * 0.03, oy = y + ny * 0.03, oz = z + nz * 0.03, l = lit(ox + nx * 0.3, oy + ny * 0.3, oz + nz * 0.3, h[0], h[1], h[2], 1.4), rim = [l[0] * 0.55, l[1] * 0.55, l[2] * 0.55];
    if (surf === "metal") {
      sparks(ox, oy, oz, nx, ny + 0.2, nz, 11, 8, 0.75, [8, 4.4, 1.5], 0.45);
      put(ox, oy, oz, 0, 0, 0, { c: [6, 4.4, 2.4], size: 0.16, life: 0.06, shape: 2, add: 1 });
      X.flash(ox + nx * 0.2, oy, oz + nz * 0.2, 0.9, 0.6, 0.3, 4, 0.07);
      hole(x, y, z, nx, ny, nz, 0.045, rim, 0.9);
    } else {
      if (surf === "glass") { sparks(ox, oy, oz, nx, ny + 0.3, nz, 8, 4, 0.8, [1.5, 1.9, 2.2], 0.6); chips(ox, oy, oz, nx, ny + 0.2, nz, 8, 3.2, h, 0.018, 0.9); }
      else if (surf === "wood") chips(ox, oy, oz, nx, ny + 0.4, nz, 9, 4, h, 0.022, 0.9);
      else { chips(ox, oy, oz, nx, ny + 0.4, nz, surf === "dirt" ? 9 : 7, 3.8, h, 0.02, 0.9); if (surf !== "dirt") sparks(ox, oy, oz, nx, ny + 0.2, nz, 3, 6, 0.6, [5, 2.6, 0.9], 0.2); }
      // A jet of dust straight off the wall, then the cloud that hangs there.
      if (surf !== "glass") {
        put(ox, oy, oz, nx * 3.2, ny * 3.2 + 0.4, nz * 3.2, { c: l, a: 0.6, size: 0.06, grow: 0.9, life: 0.5, shape: 1, drag: 5 });
        put(ox, oy, oz, nx * 0.9 + rr(-0.2, 0.2), ny * 0.9 + 0.35, nz * 0.9 + rr(-0.2, 0.2), { c: l, a: 0.4, size: 0.1, grow: 0.5, life: 1.1, shape: 1, drag: 2, spin: rr(-1, 1) });
      }
      hole(x, y, z, nx, ny, nz, surf === "wood" ? 0.06 : surf === "glass" ? 0.13 : rr(0.05, 0.08), rim, surf === "glass" ? 0.55 : 0.95);
    }
  };
  FX.blood = function (x, y, z) {
    const c = lit(x, y, z, 0.32, 0.012, 0.01, 1.3);
    put(x, y, z, rr(-0.5, 0.5), 0.3, rr(-0.5, 0.5), { c: c, a: 0.75, size: 0.07, grow: 0.65, life: 0.38, shape: 1, drag: 3 });
    for (let i = 0; i < 6; i++) put(x, y, z, rr(-1.8, 1.8), rr(0, 2), rr(-1.8, 1.8), { c: c, size: 0.012, stretch: 0.05, life: rr(0.25, 0.5), grav: 9.8, shape: 3 });
  };
  // Armour or a knocked-off plate: a hard white spark so a hit on a vest reads differently.
  FX.plate = function (x, y, z) { sparks(x, y, z, 0, 0.4, 0, 6, 4.5, 1, [4, 4.6, 6], 0.25); };

  // ------------------------------------------------------------------ brass and magazines (real bounces)
  const BR = 70, brass = []; let bi = 0, brassMesh = null;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function fly(o, dt, r) {
    if (o.rest) return;
    o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    o.rx += o.wx * dt; o.rz += o.wz * dt; o.ry += o.wx * 0.4 * dt;
    if (o.vy < 0 && V.world) {
      const g = Math.max(0, V.world.groundAt(o.x, o.z, o.y + 0.1, 0.02)) + r;
      if (o.y < g) {
        o.y = g;
        if (o.vy < -0.7) { o.vy *= -0.38; o.vx *= 0.6; o.vz *= 0.6; o.wx *= -0.6; o.wz *= 0.6; if (!o.rang && FX.onBrass) { o.rang = true; FX.onBrass(o.x, o.y, o.z, o.kind); } }
        else { o.rest = true; o.rx = 0; o.rz = o.lay || 0; }
      }
    }
  }
  const CASE = { 0: [0.0048, 0.019, 0xd9a441], 1: [0.0048, 0.045, 0xd9a441], 2: [0.0105, 0.066, 0xb02a1e], 3: [0.0062, 0.054, 0xc89a48] };
  // w: weapon; yaw: the way the shooter faces (brass leaves to the right and a little back).
  FX.casing = function (x, y, z, yaw, w) {
    const o = brass[bi++ % BR], c = Math.cos(yaw), s = Math.sin(yaw), out = rr(1.5, 2.6), back = rr(-0.5, 0.2), K = CASE[w] || CASE[1];
    Object.assign(o, { on: true, rest: false, rang: false, kind: w, x: x, y: y, z: z, vx: -s * out + c * back, vy: rr(1.4, 2.4), vz: c * out + s * back, rx: R() * 6, ry: -yaw, rz: R() * 6, wx: rr(-24, 24), wz: rr(-24, 24), lay: Math.PI / 2, r: K[0], l: K[1], col: K[2], t: 0 });
    brassMesh.setColorAt(brass.indexOf(o), _col.setHex(K[2]));
    brassMesh.instanceColor.needsUpdate = true;
  };
  const _col = new THREE.Color();
  const mags = [];
  FX.dropMag = function (geometry, material, m4) {
    let o = mags.find(function (k) { return !k.on; });
    if (!o) { if (mags.length < 8) { o = { mesh: new THREE.Mesh(geometry, material) }; o.mesh.castShadow = false; V.scene.add(o.mesh); mags.push(o); } else o = mags.reduce(function (a, b) { return a.t > b.t ? a : b; }); }
    o.mesh.geometry = geometry; o.mesh.material = material; o.mesh.visible = true;
    m4.decompose(_p, _q, _s); _e.setFromQuaternion(_q);
    Object.assign(o, { on: true, rest: false, rang: false, kind: "mag", t: 0, x: _p.x, y: _p.y, z: _p.z, vx: rr(-0.3, 0.3), vy: -0.6, vz: rr(-0.3, 0.3), rx: _e.x, ry: _e.y, rz: _e.z, wx: rr(-3, 3), wz: rr(-5, 5), lay: 0 });
    o.mesh.scale.copy(_s);
  };
  function buildBrass(scene) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 8), m = X.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.75 }), { off: 0.12 });
    brassMesh = new THREE.InstancedMesh(g, m, BR); brassMesh.frustumCulled = false;
    for (let i = 0; i < BR; i++) { brass.push({ on: false }); brassMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); brassMesh.setColorAt(i, _col.setHex(0xd9a441)); }
    scene.add(brassMesh);
  }
  function stepBrass(dt) {
    let moved = false;
    for (let i = 0; i < BR; i++) {
      const o = brass[i];
      if (!o.on) continue;
      o.t += dt;
      if (o.t > 14) { o.on = false; brassMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); moved = true; continue; }
      if (o.done) { if (o.rest) continue; o.done = false; }
      fly(o, dt, o.r);
      _q.setFromEuler(_e.set(o.rx, o.ry, o.rz)); brassMesh.setMatrixAt(i, _m.compose(_p.set(o.x, o.y, o.z), _q, _s.set(o.r, o.l, o.r)));
      moved = true; if (o.rest) o.done = true;
    }
    if (moved) brassMesh.instanceMatrix.needsUpdate = true;
    mags.forEach(function (o) { if (!o.on) return; o.t += dt; if (o.t > 9) { o.on = false; o.mesh.visible = false; return; } fly(o, dt, 0.03); o.mesh.position.set(o.x, o.y, o.z); o.mesh.rotation.set(o.rx, o.ry, o.rz); });
  }

  // ------------------------------------------------------------------ blasts
  FX.explosion = function (x, y, z, r) {
    r = r || 5;
    const g = V.world ? Math.max(0, V.world.groundAt(x, z, y + 0.4, 0.1)) : 0, low = y - g < 1.6;
    X.flash(x, y + 0.8, z, 34, 19, 7, r * 5.5, 0.55);
    put(x, y + 0.3, z, 0, 0, 0, { c: [14, 9, 4], size: r * 0.85, life: 0.09, shape: 0, add: 1 });
    put(x, y + 0.3, z, 0, 0, 0, { c: [9, 5, 2], size: r * 0.7, life: 0.08, shape: 2, add: 1 });
    for (let i = 0; i < 16; i++) { const a = R() * 6.28, e = rr(-0.1, 1.2), s = r * rr(0.6, 1.9); put(x, y + 0.2, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 1, Math.sin(a) * Math.cos(e) * s, { c: [6.5, 3.6, 1.5], size: r * rr(0.16, 0.3), grow: r * 0.55, life: rr(0.45, 0.95), shape: 4, drag: 3.4, spin: rr(-1.5, 1.5), rot: R() * 6.28 }); }
    const dk = lit(x, y + 1.5, z, 0.09, 0.085, 0.08, 1.4);
    for (let i = 0; i < 13; i++) put(x + rr(-0.3, 0.3) * r, y + rr(0.1, 0.5) * r, z + rr(-0.3, 0.3) * r, rr(-1, 1), rr(0.8, 2.6), rr(-1, 1), { c: [dk[0] + 0.012, dk[1] + 0.01, dk[2] + 0.009], a: 0.82, size: r * rr(0.2, 0.34), grow: r * 0.22, life: rr(2, 3.8), shape: 1, drag: 0.7, spin: rr(-0.5, 0.5) });
    if (low) {
      const d = lit(x, g + 0.6, z, 0.4, 0.36, 0.31, 1.3);
      for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28 + R() * 0.3; put(x + Math.cos(a) * 0.5, g + 0.2, z + Math.sin(a) * 0.5, Math.cos(a) * r * 2.6, 0.5, Math.sin(a) * r * 2.6, { c: d, a: 0.42, size: 0.4, grow: 1.3, life: rr(0.8, 1.5), shape: 1, drag: 3.6 }); }
      hole(x, g, z, 0, 1, 0, r * 0.62, [0, 0, 0], -0.9);
    }
    sparks(x, y + 0.3, z, 0, 0.7, 0, 40, r * 3.4, 1.3, [9, 4, 1.1], 1.1);
    chips(x, y + 0.3, z, 0, 1, 0, 26, r * 1.9, [0.1, 0.09, 0.08], 0.05, 1.7);
    const c = V.camera.position, dd = Math.hypot(c.x - x, c.y - y, c.z - z);
    X.fx.pop.value = Math.max(X.fx.pop.value, Math.max(0, 1 - dd / (r * 4.5)));
  };

  // ------------------------------------------------------------------ fires, steam
  const FIRES = [], VENTS = [[-3.2, 0.03, 9.5], [2.6, 0.03, -10.5], [-18, 0.03, 1.8], [29.5, 0.03, -2.4]];
  FX.VENTS = VENTS;
  FX.flare = function (x, z) { FIRES.forEach(function (f) { if (Math.hypot(f.x - x, f.z - z) < 1.5) f.flare = 1; }); };
  function stepFires(dt, t) {
    const c = V.camera.position;
    FIRES.forEach(function (f) {
      const d = Math.hypot(c.x - f.x, c.z - f.z);
      f.flare = Math.max(0, f.flare - dt * 2.2);
      if (d > 60) return;
      f.acc += dt * (d < 25 ? 22 : 11) * (1 + f.flare * 2);
      while (f.acc > 1) {
        f.acc--;
        put(f.x + rr(-0.15, 0.15), 0.98, f.z + rr(-0.15, 0.15), rr(-0.12, 0.12) + 0.12, rr(0.9, 1.7) * (1 + f.flare * 0.7), rr(-0.12, 0.12), { c: [4.6, 2.3, 0.85], a: 0.85, size: rr(0.2, 0.32), grow: -0.1, life: rr(0.45, 0.8), shape: 4, rot: R() * 6.28, spin: rr(-1, 1), add: 1 });
      }
      f.smoke -= dt;
      if (f.smoke <= 0) { f.smoke = rr(0.25, 0.45); FX.smoke(f.x, 2, f.z, rr(0.5, 0.8), 0x4a4644, 2.6, 0.3); }
      if (R() < dt * (4 + f.flare * 40)) put(f.x + rr(-0.1, 0.1), 1.3, f.z + rr(-0.1, 0.1), rr(-0.4, 0.6), rr(1.2, 2.6), rr(-0.4, 0.4), { c: [6, 2.4, 0.6], size: 0.011, life: rr(0.8, 1.8), shape: 0, add: 1, grav: -0.3 });
    });
    if (!FX.low) VENTS.forEach(function (v, i) {
      v.t = (v.t || 0) - dt;
      if (v.t > 0 || Math.hypot(c.x - v[0], c.z - v[2]) > 45) return;
      v.t = rr(0.16, 0.3);
      put(v[0] + rr(-0.2, 0.2), 0.1, v[2] + rr(-0.2, 0.2), 0.35 + Math.sin(t * 0.4 + i) * 0.2, rr(0.6, 1.1), 0.12, { c: lit(v[0], 1.2, v[2], 0.75, 0.78, 0.82, 1), a: 0.17, size: 0.25, grow: 0.42, life: rr(2, 3.4), shape: 1, spin: rr(-0.4, 0.4), drag: 0.12 });
    });
  }

  // ------------------------------------------------------------------ rain
  function buildRain(scene) {
    const N = Math.round(2600 * X.tier.rain), g = quadGeo(), a = new Float32Array(N * 4);
    for (let i = 0; i < a.length; i++) a[i] = R();
    g.setAttribute("iR", new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    const U = X.U, m = premult({
      uniforms: { uTime: U.uTime, uVolA: U.uVolA, uVolMin: U.uVolMin, uVolSize: U.uVolSize, uVolMax: U.uVolMax, uBolt: U.uBolt },
      vertexShader: [
        "attribute vec4 iR; uniform float uTime; uniform highp sampler3D uVolA; uniform vec3 uVolMin; uniform vec3 uVolSize; uniform float uVolMax; uniform float uBolt; varying vec3 vC; varying vec2 vU;",
        "void main(){ vec3 B = vec3(26.0, 13.0, 26.0); vec3 vel = vec3(1.5, -11.0 - iR.w * 3.0, 0.7); vec3 p = mod(iR.xyz * B + vel * uTime - cameraPosition, B) - B * 0.5 + cameraPosition;",
        " vec4 L = textureLod(uVolA, ((p - uVolMin) / uVolSize).xzy, 0.0); float open = step(0.5, L.a) * step(0.0, p.y); if (p.y > uVolMin.y + uVolSize.y) { open = 1.0; L.rgb *= 0.0; }",
        " vec4 mv = viewMatrix * vec4(p, 1.0); vec3 d = (viewMatrix * vec4(normalize(vel), 0.0)).xyz; vec3 s = normalize(cross(d, normalize(mv.xyz)));",
        " mv.xyz += d * position.y * 0.2 + s * position.x * max(0.0035, -mv.z * 0.0008); vU = position.xy; float dist = -mv.z;",
        " vC = (vec3(0.17, 0.2, 0.25) + L.rgb * L.rgb * uVolMax * 0.32 + uBolt) * open * smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(9.0, 13.0, dist)); gl_Position = open > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); }"
      ].join("\n"),
      fragmentShader: "varying vec3 vC; varying vec2 vU; void main(){ float a = (1.0 - abs(vU.x)) * (1.0 - vU.y * vU.y); gl_FragColor = vec4(vC * a * 0.8, a * 0.05);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
    });
    const r = new THREE.Mesh(g, m); r.frustumCulled = false; r.renderOrder = 7; r.layers.set(2); scene.add(r);
    FX.rain = r;
  }

  // ------------------------------------------------------------------ lamp halos and light shafts
  const HALO = { street: 1.5, flood: 1.5, tube: 0.55, wall: 0.75, lantern: 0.6, desk: 0.5, fire: 2.4 };
  function buildGlows(scene) {
    const L = SP.LIGHTS.filter(function (l) { return HALO[l.k]; }), g = quadGeo(), p = iattr(g, "iP", L.length, 4), c = iattr(g, "iC", L.length, 4);
    L.forEach(function (l, i) {
      const y = l.k === "fire" ? 1.35 : l.y;
      p.array.set([l.x + (l.nx || 0) * 0.14, y, l.z + (l.nz || 0) * 0.14, HALO[l.k]], i * 4);
      c.array.set([l.c[0], l.c[1], l.c[2], l.k === "fire" ? 2 : i % 9 === 4 ? 1 : 0], i * 4);
    });
    g.instanceCount = L.length;
    const m = new THREE.Mesh(g, premult({
      uniforms: { uTime: X.U.uTime },
      vertexShader: "attribute vec4 iP; attribute vec4 iC; uniform float uTime; varying vec2 vU; varying vec3 vC; void main(){ vU = position.xy; vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); float d = -mv.z; float fl = 1.0; if (iC.a > 1.5) fl = 0.8 + 0.2 * sin(uTime * 13.0 + iP.x) * sin(uTime * 7.3); else if (iC.a > 0.5) fl = step(0.12, fract(sin(floor(uTime * 11.0) + iP.x) * 437.5)) * 0.7 + 0.3; vC = iC.rgb * fl; mv.xyz += normalize(-mv.xyz) * 0.25; mv.xy += position.xy * iP.w * (0.7 + d * 0.022); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec2 vU; varying vec3 vC; void main(){ float r = length(vU); float a = pow(max(0.0, 1.0 - r), 3.2) * 0.75 + smoothstep(0.12, 0.0, r) * 1.6; gl_FragColor = vec4(vC * a, 0.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
    }));
    m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
    // Shafts of lit rain and haze under the street lamps and the court floods.
    const S = SP.LIGHTS.filter(function (l) { return l.k === "street" || l.k === "flood"; }), cg = new THREE.CylinderGeometry(0.14, 2.5, 4.5, 20, 1, true); cg.translate(0, -2.25, 0);
    const cm = new THREE.InstancedMesh(cg, premult({
      uniforms: { uTime: X.U.uTime, uNoise: X.U.uNoise }, side: THREE.DoubleSide,
      vertexShader: "varying vec3 vN; varying vec3 vP; varying float vH; varying vec3 vC; varying vec3 vW; void main(){ vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vH = -position.y / 4.5; vec4 mv = viewMatrix * w; vN = normalize((viewMatrix * instanceMatrix * vec4(normal, 0.0)).xyz); vP = -mv.xyz; vC = instanceColor; gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform sampler2D uNoise; uniform float uTime; varying vec3 vN; varying vec3 vP; varying float vH; varying vec3 vC; varying vec3 vW; void main(){ float f = abs(dot(normalize(vN), normalize(vP))); float nz = texture2D(uNoise, vec2((vW.x + vW.z) * 0.16, vW.y * 0.1 + uTime * 0.05)).r; float a = f * f * pow(clamp(1.0 - vH, 0.0, 1.0), 1.6) * (0.55 + nz * 0.8) * smoothstep(0.4, 2.5, length(vP)) * 0.13; gl_FragColor = vec4(vC * a, 0.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
    }), S.length);
    S.forEach(function (l, i) { cm.setMatrixAt(i, _m.makeTranslation(l.x, l.y, l.z)); cm.setColorAt(i, _col.setRGB(l.c[0], l.c[1], l.c[2])); });
    cm.frustumCulled = false; cm.renderOrder = 5; scene.add(cm);
  }

  // ------------------------------------------------------------------ lightning
  const BOLT = { next: 14, t: 9, k: 0 };
  function stepBolt(dt) {
    BOLT.next -= dt; BOLT.t += dt;
    if (BOLT.next <= 0) { BOLT.next = rr(18, 42); BOLT.t = 0; BOLT.k = rr(0.06, 0.16); if (FX.onThunder) FX.onThunder(rr(0.9, 2.6), BOLT.k); }
    const t = BOLT.t, f = t < 0.07 ? 1 : t < 0.13 ? 0.25 : t < 0.2 ? 0.8 : Math.max(0, 0.8 - (t - 0.2) * 2.4);
    X.U.uBolt.value = t < 0.6 ? f * BOLT.k : 0;
  }

  FX.init = function (view) {
    V = view; FX.low = !X.tier.post;
    const s = V.scene;
    buildContacts(s); buildHoles(s); buildParticles(s); buildBrass(s); buildGlows(s); buildRain(s);
    (SP.MAP.fires || []).forEach(function (f) { FIRES.push({ x: f.x, z: f.z, acc: 0, smoke: R(), flare: 0 }); });
  };
  FX.update = function (dt, t) {
    stepContacts(); stepTracers(dt); stepFires(dt, t); stepParticles(dt); stepBrass(dt); stepBolt(dt);
    const f = X.fx; f.pop.value = Math.max(0, f.pop.value - dt * 1.9);
  };
  FX.count = function () { return n; };
  // Between matches: clear the holes, the brass and the magazines.
  FX.clear = function () { hi = 0; holeMesh.geometry.instanceCount = 0; brass.forEach(function (o) { o.t = 99; }); mags.forEach(function (o) { o.t = 99; }); TR.length = 0; };
  SP.FX = FX;
})(globalThis.SP);
