// The look: what sits between three.js and the block.
//   - photo-scanned surfaces (textures.js): colour + normal + roughness;
//   - the light volume (lightvol.js, baked by tools/bake-light.mjs): lamp light with its main direction, bounce and
//     sky shadow at every point of the block, read by every material, so characters are lit by the same lamps;
//   - rain on everything that sees the sky: darker, shinier, puddles, a mirrored street on HIGH and up;
//   - three quick flash lights (muzzles, blasts) and lightning;
//   - an HDR picture: bloom, filmic curve, colour grade, grain, and the hit / near-miss / blast screen effects.
// LOW skips the HDR steps and draws straight to the screen.
globalThis.SP = globalThis.SP || {};
(function (SP) {
  "use strict";
  const THREE = globalThis.THREE;
  const X = {};
  const VG = SP.VOL;
  const FLASHES = 3;
  const U = {
    uVolA: { value: null }, uVolB: { value: null }, uVolMin: { value: new THREE.Vector3(VG.x0, VG.y0, VG.z0) }, uVolSize: { value: new THREE.Vector3(VG.sx, VG.sy, VG.sz) }, uVolMax: { value: VG.max },
    uNoise: { value: null }, uTime: { value: 0 }, uWet: { value: 1 }, uBolt: { value: 0 },
    uFlashP: { value: Array.from({ length: FLASHES }, function () { return new THREE.Vector4(0, 0, 0, 8); }) }, uFlashC: { value: Array.from({ length: FLASHES }, function () { return new THREE.Vector3(); }) }, uFlashOn: { value: 0 },
    uRefl: { value: null }, uReflOn: { value: 0 }, uScreen: { value: new THREE.Vector2(1, 1) },
    uFogD: { value: 0.0075 }, uFogC: { value: new THREE.Color(0x26323f) }, uFogG: { value: new THREE.Color(0x7a5238) }, uGlowDir: { value: new THREE.Vector3(-0.86, 0.12, 0.5).normalize() }
  };
  X.U = U;

  // ------------------------------------------------------------------ quality
  // post: HDR picture; refl: mirrored street (share of the resolution); tex: surface texture size.
  const TIERS = {
    low: { dpr: 1, shadow: "off", map: 1024, post: false, msaa: 0, bloom: 0, refl: 0, tex: 512, aniso: 2, rain: 0.35, lod: 0.6 },
    medium: { dpr: 1, shadow: "static", map: 1024, post: true, msaa: 0, bloom: 3, refl: 0, tex: 512, aniso: 4, rain: 0.6, lod: 0.8 },
    high: { dpr: 1.5, shadow: "dynamic", map: 2048, post: true, msaa: 4, bloom: 5, refl: 0.5, tex: 1024, aniso: 8, rain: 1, lod: 1.4 },
    ultra: { dpr: 2, shadow: "dynamic", map: 4096, post: true, msaa: 4, bloom: 6, refl: 0.75, tex: 1024, aniso: 16, rain: 1.5, lod: 2.5 }
  };
  X.TIERS = TIERS;
  // What to start on when nothing is saved: small built-in graphics and phones start lower.
  X.suggest = function (gpu, coarse, small) {
    if (coarse) return small ? "low" : "medium";
    if (/swiftshader|basic render|llvmpipe|(u?hd) graphics( 5\d\d| 6[01]\d)?\b(?!.*(xe|arc))/i.test(gpu || "")) return /6[3-9]\d|7\d\d/.test(gpu) ? "medium" : "low";
    return "high";
  };

  X.gpu = function () {
    try {
      const g = document.createElement("canvas").getContext("webgl2"), e = g && g.getExtension("WEBGL_debug_renderer_info"), n = g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : "";
      const l = g && g.getExtension("WEBGL_lose_context"); if (l) l.loseContext();
      return n;
    } catch (e) { return ""; }
  };

  // ------------------------------------------------------------------ textures
  function bytes(s) { const r = atob(s), a = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function volume(s) {
    const t = new THREE.Data3DTexture(bytes(s), VG.nx, VG.nz, VG.ny);      // stored x, then z, then y
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 4; t.needsUpdate = true;
    return t;
  }
  function noiseTex() {
    // Four channels of tiling value noise, 128 px.
    const n = 128, d = new Uint8Array(n * n * 4);
    let seed = 91; const rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let c = 0; c < 4; c++) {
      const acc = new Float32Array(n * n); let amp = 0.5, cell = 32;
      for (let o = 0; o < 5; o++) {
        const m = n / cell, g = new Float32Array(m * m); for (let i = 0; i < g.length; i++) g[i] = rnd();
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const fx = x / cell, fy = y / cell, ix = fx | 0, iy = fy | 0; let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
          const a = g[iy * m + ix], b = g[iy * m + (ix + 1) % m], e = g[((iy + 1) % m) * m + ix], f = g[((iy + 1) % m) * m + (ix + 1) % m];
          acc[y * n + x] += amp * ((a + (b - a) * u) * (1 - v) + (e + (f - e) * u) * v);
        }
        amp *= 0.5; cell /= 2;
      }
      for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (acc[i] - 0.18) / 0.62 * 255));
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  const TX = {};
  let waiting = 0, texDone = null;
  // A scanned surface: { d: colour, n: normal + roughness, m: metres a tile }, or null.
  X.surface = function (key) {
    const s = SP.TEXDATA && SP.TEXDATA[key];
    if (!s) return null;
    if (TX[key]) return TX[key];
    const size = X.tier.tex, mk = function (uri, srgb, big) {
      const img = new Image(), t = new THREE.Texture(img);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = X.tier.aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      waiting++;
      const done = function () { if (--waiting === 0 && texDone) texDone(); };
      img.onload = function () {
        const want = Math.min(img.width, big ? size : size / 2);
        if (want < img.width) { const c = document.createElement("canvas"); c.width = c.height = want; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, want, want); t.image = c; }
        t.needsUpdate = true; done();
      };
      img.onerror = done;
      img.src = uri;
      return t;
    };
    return (TX[key] = { d: mk(s.d, true, true), n: mk(s.n, false, false), m: s.m });
  };
  X.whenLoaded = function (fn) { if (!waiting) fn(); else texDone = fn; };

  // ------------------------------------------------------------------ the shared shading
  const PARS = [
    "varying vec3 vWP;",
    "uniform highp sampler3D uVolA; uniform highp sampler3D uVolB; uniform vec3 uVolMin; uniform vec3 uVolSize; uniform float uVolMax;",
    "uniform sampler2D uNoise; uniform float uTime; uniform float uWet; uniform float uBolt;",
    "uniform vec4 uFlashP[" + FLASHES + "]; uniform vec3 uFlashC[" + FLASHES + "]; uniform float uFlashOn;",
    "uniform sampler2D uRefl; uniform float uReflOn; uniform vec2 uScreen;",
    "uniform float uFogD; uniform vec3 uFogC; uniform vec3 uFogG; uniform vec3 uGlowDir;",
    "vec4 gA; vec4 gB; vec3 gGN; float gPud; vec4 gPk; float gWetK;",
    "float gHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }",
    // Rain rings: one drop a cell, on its own clock.
    "vec2 gRing(vec2 p, float t){ vec2 c = floor(p); vec2 f = fract(p) - 0.5; float h = gHash(c); vec2 o = (vec2(h, gHash(c + 7.7)) - 0.5) * 0.5; f -= o; float k = fract(t * 0.9 + h * 7.0); float d = length(f); float w = sin((d - k * 0.45) * 60.0) * smoothstep(0.09, 0.0, abs(d - k * 0.45)) * (1.0 - k); return f / max(d, 1e-3) * w; }"
  ].join("\n");
  // Runs first (at the roughness step): the volume, then weathering and rain.
  const SURFACE = [
    "gGN = normalize((vec4(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), 0.0) * viewMatrix).xyz);",
    "{ vec3 q = (vWP + gGN * GVOL_OFF - uVolMin) / uVolSize; vec2 e = abs(q.xz - 0.5);",
    "  float inside = (1.0 - smoothstep(0.497, 0.506, max(e.x, e.y))) * (1.0 - smoothstep(0.93, 1.0, q.y)); vec3 s = q.xzy;",
    "  gA = mix(vec4(0.0, 0.0, 0.0, 1.0), texture(uVolA, s), inside); gB = texture(uVolB, s); }",
    "gPud = 0.0; gWetK = 0.0;",
    "#ifdef GWORLD",
    "  { vec2 mp = vWP.xz + vWP.yy * vec2(0.71, 1.13); float m1 = texture2D(uNoise, mp * 0.031).r, m2 = texture2D(uNoise, mp * 0.17).g;",
    "    diffuseColor.rgb *= 0.62 + 0.5 * m1 + 0.32 * m2;",
    "    float wall = 1.0 - smoothstep(0.3, 0.7, abs(gGN.y));",
    "    float streak = texture2D(uNoise, vec2((vWP.x + vWP.z) * 0.33, vWP.y * 0.045)).b;",
    "    diffuseColor.rgb *= 1.0 - wall * (0.42 * smoothstep(0.52, 0.85, streak) + 0.45 * (1.0 - smoothstep(0.0, 0.8 + m2, vWP.y))); }",
    "#endif",
    "float roughnessFactor = roughness;",
    "#ifdef GPACK",
    "  gPk = texture2D(normalMap, vNormalMapUv); roughnessFactor *= 0.35 + gPk.b * 0.75;",
    "#endif",
    "#ifdef GWET",
    "  { float up = smoothstep(0.55, 0.95, gGN.y), open = smoothstep(0.22, 0.55, gA.a); gWetK = uWet * open * mix(0.35, 1.0, up);",
    "    #ifdef GGROUND",
    "      float pn = texture2D(uNoise, vWP.xz * 0.022 + 0.31).g * 0.72 + texture2D(uNoise, vWP.xz * 0.11).r * 0.28;",
    "      gPud = smoothstep(0.55, 0.64, pn) * up * open * uWet;",
    "    #endif",
    "    diffuseColor.rgb *= mix(1.0, 0.58, gWetK) * mix(1.0, 0.55, gPud);",
    "    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5 + 0.06, gWetK); roughnessFactor = mix(roughnessFactor, 0.045, gPud); }",
    "#endif"
  ].join("\n");
  const NORMAL = [
    "#ifdef GPACK",
    "  { vec3 mapN = vec3(gPk.xy * 2.0 - 1.0, 0.0); mapN.xy *= normalScale * (1.0 - 0.94 * gPud); mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN); }",
    "#else",
    "  #include <normal_fragment_maps>",
    "#endif",
    "#if defined(GGROUND) && defined(GRIPPLE)",
    "  { float near = 1.0 - smoothstep(6.0, 22.0, vViewPosition.z); if (near > 0.0 && gWetK > 0.3) { vec2 r = gRing(vWP.xz * 2.6, uTime) + gRing(vWP.xz * 3.7 + 5.1, uTime * 1.13); normal = normalize(normal + (viewMatrix * vec4(r.x, 0.0, r.y, 0.0)).xyz * 0.22 * near * (0.25 + gPud)); } }",
    "#endif"
  ].join("\n");
  // After three's own lights: sky shadow, the lamps, the flashes, the mirrored street.
  const LIGHT = [
    "{ vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); float sky = gA.a;",
    "  irradiance *= 0.16 + 0.84 * sky; irradiance += vec3(0.035, 0.04, 0.05) * PI; irradiance += vec3(0.72, 0.82, 1.0) * uBolt * sky * (0.6 + 0.4 * wn.y) * PI;",
    "  radiance *= 0.06 + 0.94 * sky * sky; radiance += vec3(0.72, 0.82, 1.0) * uBolt * sky * 0.5;",
    "  vec3 lamp = gA.rgb * gA.rgb * uVolMax; vec3 ld = gB.xyz * 2.0 - 1.0; float dirK = gB.a;",
    "  irradiance += lamp * (1.0 - dirK * 0.72) * PI;",
    "  IncidentLight gl; gl.visible = true; gl.color = lamp * dirK * PI * 1.15; gl.direction = normalize((viewMatrix * vec4(ld, 0.0)).xyz + vec3(1e-4));",
    "  RE_Direct(gl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);",
    "  if (uFlashOn > 0.0) for (int i = 0; i < " + FLASHES + "; i++) { vec3 d = uFlashP[i].xyz - vWP; float q = dot(d, d); float f = max(0.0, 1.0 - q / (uFlashP[i].w * uFlashP[i].w)); irradiance += uFlashC[i] * f * f / (q + 0.35) * (0.3 + 0.7 * max(0.0, dot(wn, d) / sqrt(q + 1e-4))) * PI; }",
    "  #ifdef GGROUND",
    "    if (uReflOn > 0.0) { float sm = 1.0 - smoothstep(0.03, 0.5, material.roughness); vec2 suv = gl_FragCoord.xy / uScreen; suv.y = 1.0 - suv.y; suv += wn.xz * vec2(0.05, 0.09);",
    "      vec3 rf = textureLod(uRefl, clamp(suv, 0.002, 0.998), material.roughness * 9.0).rgb; radiance = mix(radiance, min(rf, vec3(12.0)) * 1.15, sm * uReflOn); }",
    "  #endif",
    "  #ifdef GRIM",
    "    irradiance += vec3(0.1, 0.105, 0.12) * PI * (0.45 + 0.55 * saturate(dot(normal, geometryViewDir)));",
    "    float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.2); reflectedLight.indirectSpecular += (vec3(0.2, 0.29, 0.42) * (0.25 + 0.75 * sky) + lamp * 0.22) * rim * (0.35 + 0.65 * saturate(wn.y + 0.4));",
    "  #endif",
    "}"
  ].join("\n");
  const FOG = [
    "#ifdef USE_FOG",
    "  { vec3 vd = normalize(vWP - cameraPosition); float d = vFogDepth; float f = 1.0 - exp(-d * uFogD); float low = exp(-max(vWP.y, 0.0) * 0.55) * (1.0 - exp(-d * 0.016)) * 0.55; f = 1.0 - (1.0 - f) * (1.0 - low);",
    "    vec3 fc = mix(uFogC, uFogG, pow(max(0.0, dot(vd, uGlowDir)), 4.0) * 0.8) + vec3(0.3, 0.34, 0.42) * uBolt * 0.5; gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, f); }",
    "#endif"
  ].join("\n");
  // City windows, lit at random room by room (the tower tiles are 4 bays x 4 floors).
  const TOWER = [
    "{ vec2 w = vMapUv * 4.0; vec2 c = floor(w), f = fract(w); float h = gHash(c * 0.731 + floor(vWP.y * 0.013) * 3.1);",
    "  float m = step(GWIN.x, f.x) * step(f.x, GWIN.y) * step(GWIN.z, f.y) * step(f.y, GWIN.w) * (1.0 - smoothstep(0.3, 0.7, abs(gGN.y)));",
    "  float lit = step(0.66, h) * (0.35 + 0.65 * gHash(c + 3.3)); vec3 lc = mix(vec3(1.0, 0.62, 0.28), vec3(0.72, 0.86, 1.0), step(0.8, gHash(c + 9.1)));",
    "  totalEmissiveRadiance += lc * lit * m * (0.65 + 0.5 * f.y) * 1.5; }"
  ].join("\n");

  // Make a MeshStandardMaterial part of the block.
  //   world: weathering; wet: rain; ground: puddles + mirror; pack: roughness in the normal map's blue; rim; tower: [window box]
  X.patch = function (m, o) {
    o = o || {};
    const D = { GVOL_OFF: o.off !== undefined ? o.off.toFixed(2) : "0.42" };
    if (o.world) D.GWORLD = 1; if (o.wet) D.GWET = 1; if (o.ground) D.GGROUND = 1; if (o.pack) D.GPACK = 1; if (o.rim) D.GRIM = 1;
    if (o.tower) D.GWIN = "vec4(" + o.tower.map(function (v) { return v.toFixed(3); }).join(",") + ")";
    if (o.ground && X.tier.post && X.tier.refl) D.GRIPPLE = 1;
    const head = Object.keys(D).map(function (k) { return "#define " + k + " " + D[k]; }).join("\n") + "\n";
    m.onBeforeCompile = function (sh) {
      for (const k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = "varying vec3 vWP;\n" + sh.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\n{ vec4 gp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n gp = instanceMatrix * gp;\n#endif\n vWP = (modelMatrix * gp).xyz; }");
      sh.fragmentShader = head + sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + PARS)
        .replace("#include <roughnessmap_fragment>", SURFACE)
        .replace("#include <normal_fragment_maps>", NORMAL)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + (o.tower ? TOWER : ""))
        .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n" + LIGHT)
        .replace("#include <fog_fragment>", FOG);
    };
    const key = "mb2" + head;
    m.customProgramCacheKey = function () { return key; };
    return m;
  };

  // The light at a point, for sprites drawn without the shared shading (smoke, dust). Returns [r, g, b].
  let VA = null;
  X.lightAt = function (x, y, z) {
    const i = Math.max(0, Math.min(VG.nx - 1, ((x - VG.x0) / VG.sx * VG.nx) | 0)), j = Math.max(0, Math.min(VG.ny - 1, ((y - VG.y0) / VG.sy * VG.ny) | 0)), k = Math.max(0, Math.min(VG.nz - 1, ((z - VG.z0) / VG.sz * VG.nz) | 0));
    const n = ((j * VG.nz + k) * VG.nx + i) * 4, q = VG.max / 65025, s = VA[n + 3] / 255 * (0.2 + U.uBolt.value);
    return [VA[n] * VA[n] * q + s * 0.75, VA[n + 1] * VA[n + 1] * q + s * 0.95, VA[n + 2] * VA[n + 2] * q + s * 1.2];
  };
  X.skyAt = function (x, y, z) {
    const i = Math.max(0, Math.min(VG.nx - 1, ((x - VG.x0) / VG.sx * VG.nx) | 0)), j = Math.max(0, Math.min(VG.ny - 1, ((y - VG.y0) / VG.sy * VG.ny) | 0)), k = Math.max(0, Math.min(VG.nz - 1, ((z - VG.z0) / VG.sz * VG.nz) | 0));
    return VA[((j * VG.nz + k) * VG.nx + i) * 4 + 3] / 255;
  };

  // ------------------------------------------------------------------ flash lights
  const FL = Array.from({ length: FLASHES }, function () { return { t: 0, life: 1, c: [0, 0, 0] }; });
  // A short burst of light: colour (r, g, b already scaled by strength), reach in metres, seconds.
  X.flash = function (x, y, z, r, g, b, reach, life) {
    let k = 0; for (let i = 1; i < FLASHES; i++) if (FL[i].t < FL[k].t) k = i;
    const f = FL[k]; f.t = f.life = life; f.c = [r, g, b];
    U.uFlashP.value[k].set(x, y, z, reach);
  };
  function stepFlashes(dt) {
    let on = 0;
    FL.forEach(function (f, i) { f.t = Math.max(0, f.t - dt); const k = f.t > 0 ? Math.pow(f.t / f.life, 1.4) : 0; on += k; U.uFlashC.value[i].set(f.c[0] * k, f.c[1] * k, f.c[2] * k); });
    U.uFlashOn.value = on;
  }

  // ------------------------------------------------------------------ the picture
  const TRI = new THREE.BufferGeometry();
  TRI.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const VS = "varying vec2 v; void main(){ v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  function pass(fs, u) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: "varying vec2 v;\n" + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }); }
  const P = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), rt: null, mips: [], refl: null };
  P.mesh = new THREE.Mesh(TRI, null); P.mesh.frustumCulled = false; P.scene.add(P.mesh);
  const DOWN = pass("uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c = min(texture2D(t, v + o * px).rgb, vec3(24.0)); if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 1.9, l) / (1.0 + l * 0.06); } return c; } void main(){ gl_FragColor = vec4((s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0))) * 0.25, 1.0); }", { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const UP = pass("uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(t, v).rgb * 4.0; c += (texture2D(t, v + px * vec2(1.0, 0.0)).rgb + texture2D(t, v - px * vec2(1.0, 0.0)).rgb + texture2D(t, v + px * vec2(0.0, 1.0)).rgb + texture2D(t, v - px * vec2(0.0, 1.0)).rgb) * 2.0; c += texture2D(t, v + px).rgb + texture2D(t, v - px).rgb + texture2D(t, v + px * vec2(1.0, -1.0)).rgb + texture2D(t, v + px * vec2(-1.0, 1.0)).rgb; gl_FragColor = vec4(c / 16.0 * k, 1.0); }", { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
  UP.blending = THREE.AdditiveBlending; UP.transparent = true;
  // hurt: 0..1 red edges; low: 0..1 colour drained at low health; sup: 0..1 near misses; pop: blast shock 0..1.
  const FXU = { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, sup: { value: 0 }, pop: { value: 0 }, expo: { value: 1.5 }, bk: { value: 0.75 } };
  const FINAL = pass([
    "uniform sampler2D t; uniform sampler2D b; uniform vec2 px; uniform float time, hurt, low, sup, pop, expo, bk;",
    "vec3 aces(vec3 x){ x *= 0.72; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }",
    "float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }",
    "void main(){ vec2 c = v - 0.5; float r2 = dot(c, c); vec2 uv = v; float ab = 0.0012 * r2 * 4.0 + (pop * 0.008 + sup * 0.0035) * r2 * 4.0;",
    " vec3 m = texture2D(t, uv).rgb; if (ab > 0.0009) { m.r = texture2D(t, uv - c * ab * 2.0).r; m.b = texture2D(t, uv + c * ab * 2.0).b; }",
    " vec3 n1 = texture2D(t, uv + vec2(px.x, 0.0)).rgb, n2 = texture2D(t, uv - vec2(px.x, 0.0)).rgb, n3 = texture2D(t, uv + vec2(0.0, px.y)).rgb, n4 = texture2D(t, uv - vec2(0.0, px.y)).rgb;",
    " vec3 lo = min(m, min(min(n1, n2), min(n3, n4))), hi = max(m, max(max(n1, n2), max(n3, n4))); vec3 avg = (n1 + n2 + n3 + n4) * 0.25;",
    " m = mix(clamp(m + (m - avg) * 0.55, lo, hi), avg, clamp(sup * r2 * 3.2, 0.0, 0.85));",
    " m += texture2D(b, uv).rgb * bk; m *= expo;",
    " vec3 k = aces(m); float l = dot(k, vec3(0.3, 0.59, 0.11));",
    " k = mix(k, k * vec3(0.9, 1.0, 1.1) + vec3(0.0, 0.004, 0.012), (1.0 - smoothstep(0.0, 0.45, l)) * 0.75); k = mix(k, k * vec3(1.07, 1.0, 0.92), smoothstep(0.35, 0.95, l) * 0.8);",
    " k = mix(vec3(l), k, 1.1 - low * 0.75); k = mix(k, k * k * (3.0 - 2.0 * k), 0.28);",
    " k *= 1.0 - smoothstep(0.16, 0.7, r2) * (0.4 + sup * 0.3); k = mix(k, vec3(0.42, 0.015, 0.01) * (0.4 + l), smoothstep(0.07, 0.46, r2) * hurt * 0.85);",
    " k = mix(k, vec3(1.0, 0.94, 0.85), pop * pop * 0.22);",
    " k = pow(max(k, 0.0), vec3(1.0 / 2.2)); k += (h(gl_FragCoord.xy) - 0.5) * 0.02; gl_FragColor = vec4(k, 1.0); }"
  ].join("\n"), FXU);
  X.fx = FXU;
  function blit(r, mat, to) { P.mesh.material = mat; r.setRenderTarget(to); r.render(P.scene, P.cam); }
  function target(w, h, o) { return new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, o || {})); }
  function drop() { [P.rt, P.refl].concat(P.mips).forEach(function (t) { if (t) t.dispose(); }); P.rt = P.refl = null; P.mips = []; }

  X.setTier = function (q) { X.tier = TIERS[q] || TIERS.high; };
  // w, h: the 3D picture's size in pixels (the screen may be larger: the last step scales it up and sharpens).
  X.resize = function (w, h) {
    drop();
    if (!X.tier.post) return;
    P.rt = target(w, h, { depthBuffer: true, samples: X.tier.msaa });
    let mw = w / 2, mh = h / 2;
    if (X.tier.bloom < 4) { mw /= 2; mh /= 2; }
    for (let i = 0; i < X.tier.bloom && mw > 6 && mh > 6; i++) { P.mips.push(target(mw, mh)); mw /= 2; mh /= 2; }
    if (X.tier.refl) P.refl = target(w * X.tier.refl, h * X.tier.refl, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    U.uRefl.value = P.refl ? P.refl.texture : null; U.uScreen.value.set(w, h);
  };
  X.init = function (renderer, quality) {
    X.setTier(quality);
    X.r = renderer;
    U.uVolA.value = volume(SP.LIGHTVOL.a); U.uVolB.value = volume(SP.LIGHTVOL.b); VA = U.uVolA.value.image.data; SP.LIGHTVOL = null;
    U.uNoise.value = noiseTex();
  };
  const vcam = new THREE.PerspectiveCamera(); vcam.rotation.order = "YXZ";
  // One frame. dry: no mirrored street this frame (indoors, or the camera is high above it).
  X.render = function (scene, cam, dt, t) {
    const r = X.r;
    stepFlashes(dt);
    U.uTime.value = t % 1000; FXU.time.value = t % 10;
    const shadows = r.shadowMap.needsUpdate;
    if (!P.rt) { U.uReflOn.value = 0; r.setRenderTarget(null); r.clear(); r.render(scene, cam); return; }
    const mirror = P.refl && cam.position.y < 9 && X.skyAt(cam.position.x, cam.position.y, cam.position.z) > 0.12;
    U.uReflOn.value = 0;
    if (mirror) {
      // The street's mirror picture: the same view from under the road (ground meshes are on layer 1, left out).
      vcam.fov = cam.fov; vcam.aspect = cam.aspect; vcam.near = cam.near; vcam.far = cam.far; vcam.updateProjectionMatrix();
      vcam.position.set(cam.position.x, -cam.position.y + 0.02, cam.position.z); vcam.rotation.set(-cam.rotation.x, cam.rotation.y, -cam.rotation.z); vcam.updateMatrixWorld(true);
      r.setRenderTarget(P.refl); r.clear(); r.render(scene, vcam);
      r.shadowMap.needsUpdate = false;
      U.uReflOn.value = 1;
    } else r.shadowMap.needsUpdate = shadows;
    r.setRenderTarget(P.rt); r.clear(); r.render(scene, cam);
    let src = P.rt;
    P.mips.forEach(function (m, i) { DOWN.uniforms.t.value = src.texture; DOWN.uniforms.px.value.set(0.5 / m.width, 0.5 / m.height); DOWN.uniforms.first.value = i ? 0 : 1; blit(r, DOWN, m); src = m; });
    const ac = r.autoClear; r.autoClear = false;
    for (let i = P.mips.length - 1; i > 0; i--) { const s = P.mips[i]; UP.uniforms.t.value = s.texture; UP.uniforms.px.value.set(1 / s.width, 1 / s.height); UP.uniforms.k.value = 0.85; blit(r, UP, P.mips[i - 1]); }
    FXU.t.value = P.rt.texture; FXU.b.value = P.mips.length ? P.mips[0].texture : null; FXU.bk.value = 0.9 / Math.max(1, P.mips.length) * 1.4; FXU.px.value.set(1 / P.rt.width, 1 / P.rt.height);
    blit(r, FINAL, null);
    r.autoClear = ac;
  };
  X.post = function () { return !!P.rt; };
  // Compile every shader in the scene side by side, off the page's own thread, before anything is drawn with them.
  // (Left to the first frame they compile one after another and freeze the page.) X.busy: nothing is drawn meanwhile.
  X.warm = function (scene, cam, done) {
    const r = X.r, old = r.getRenderTarget(), turn = X.warmN = (X.warmN || 0) + 1;
    X.busy = true;
    r.setRenderTarget(P.rt);
    let job;
    try { job = r.compileAsync(scene, cam); } catch (e) { job = Promise.resolve(); }
    r.setRenderTarget(old);
    // The pictures go to the graphics chip meanwhile, a few at a time so the page keeps answering.
    const tex = new Set();
    scene.traverse(function (o) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
        if (!m) return;
        for (const k in m) if (m[k] && m[k].isTexture) tex.add(m[k]);
        for (const k in m.uniforms || {}) { const v = m.uniforms[k].value; if (v && v.isTexture) tex.add(v); }
      });
    });
    const list = Array.from(tex).filter(function (q) { return q.image && !q.isRenderTargetTexture; });
    const load = new Promise(function (ok) {
      (function some() {
        if (turn !== X.warmN) return;
        const t0 = performance.now();
        while (list.length && performance.now() - t0 < 12) r.initTexture(list.pop());
        if (list.length) setTimeout(some, 4); else ok();
      })();
    });
    const end = function () { if (turn !== X.warmN) return; X.busy = false; if (done) done(); };
    Promise.all([job, load]).then(end, end);
  };
  SP.GFX = X;
})(globalThis.SP);
