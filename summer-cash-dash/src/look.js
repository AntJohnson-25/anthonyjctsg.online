// The look: Run It Up's recipe scaled for tablets. A tone-mapped renderer, a sun with soft shadows that follows the
// player, a gradient sky dome with a sun glow and drifting clouds, and one shared town material that turns each
// shape's surface kind (batch.js SURF) into fine detail in the shader: grass grain, asphalt speckle, sidewalk joints,
// lap siding, roof shingles, plaza pavers, stone, bark, and darker walls where they meet the ground. No image files:
// a small tileable noise texture is made at boot. Also the swaying grass tufts and flowers on the lawns.
//
// Quality: "fancy" (standard materials + sun shadows) or "fast" (Lambert, no shadows). Grown-ups pick it; "auto"
// starts fancy and drops to fast if the frame rate stays low.
import * as THREE from "three";
import { MOBILE } from "./ctx.js";

export const LOOK = { q: "fancy", renderer: null, sun: null, dome: null, grass: null, time: { value: 0 }, post: null,
  // what every shader shares (2026-12-22): the sky's two colours, the sun, how dark it is, how wet the ground is, clouds
  u: { top: { value: new THREE.Color(0x4a9be0) }, hor: { value: new THREE.Color(0xcfeaf7) }, sunDir: { value: new THREE.Vector3(0.3, 0.7, 0.4) }, sunCol: { value: new THREE.Color(0xfff2c8) },
    night: { value: 0 }, wet: { value: 0 }, cloud: { value: 0.45 }, center: { value: new THREE.Vector2() } } };
export function setQuality(q, renderer) {
  LOOK.q = q === "fast" ? "fast" : "fancy";
  if (renderer) LOOK.renderer = renderer;
}
export const fancy = () => LOOK.q === "fancy";

// ---------------------------------------------------------------- renderer
export function setupRenderer(renderer) {
  LOOK.renderer = renderer;
  // Khronos PBR Neutral keeps the bright kid palette saturated (ACES greys it out), with a filmic roll-off on highlights.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = fancy();
  renderer.shadowMap.type = THREE.PCFShadowMap;   // soft enough at this map size, cheaper than PCFSoft
}
// Turn the sun's shadows off for good (auto quality on a slow device): materials recompile once.
export function dropShadows() {
  const r = LOOK.renderer;
  if (!r || !r.shadowMap.enabled) return;
  r.shadowMap.enabled = false;
  if (LOOK.sun) LOOK.sun.castShadow = false;
  for (const m of [townMat, leafMat]) if (m) m.needsUpdate = true;
}

// ---------------------------------------------------------------- detail noise (tileable, made once)
let detailTex = null;
function detailTexture() {
  if (detailTex) return detailTex;
  const N = 256, data = new Uint8Array(N * N * 4);
  // value noise that wraps at the edges: a random grid of `cells` per side, smoothly interpolated
  const layer = (cells, seed) => {
    const g = new Float32Array(cells * cells);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    return (x, y) => {
      const fx = x / N * cells, fy = y / N * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      const ux = fx - ix, uy = fy - iy, sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy);
      const at = (a, b) => g[((b % cells + cells) % cells) * cells + ((a % cells + cells) % cells)];
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const f = [layer(64, 11), layer(32, 23), layer(16, 37), layer(128, 41)], m = [layer(4, 53), layer(8, 67), layer(2, 71)];
  const w = [layer(32, 83), layer(64, 97)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const fine = f[0](x, y) * 0.35 + f[1](x, y) * 0.25 + f[2](x, y) * 0.15 + f[3](x, y) * 0.25;
    const macro = m[0](x, y) * 0.5 + m[1](x, y) * 0.3 + m[2](x, y) * 0.2;
    data[i] = fine * 255; data[i + 1] = macro * 255;
    data[i + 2] = (w[0](x, y) * 0.6 + w[1](x, y) * 0.4) * 255;            // a second fine layer (speckle, grain)
    data[i + 3] = (Math.sin(x / N * Math.PI * 2 * 3) * 0.5 + 0.5) * 255;   // unused spare
  }
  detailTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.magFilter = THREE.LinearFilter; detailTex.minFilter = THREE.LinearMipmapLinearFilter;
  detailTex.generateMipmaps = true; detailTex.anisotropy = 4;
  detailTex.needsUpdate = true;
  return detailTex;
}

// ---------------------------------------------------------------- the town material
// 2026-12-22: Lambert light (cheaper than the standard material it replaced) plus what makes it read as real stuff:
// (every lookup names its own detail level, tx(): an ordinary lookup inside an `if` makes Windows run ALL the surfaces for
// every pixel.) Bumps from each surface's own pattern, a sun glint, and the sky mirrored in glass, water, polish and wet roads.
let townMat = null, leafMat = null;
const PARS = "uniform sampler2D uDetail; uniform float uTime, uNight, uWet, uPane; uniform vec3 uTop, uHor, uSunDir, uSunCol;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSurf;\nfloat scdH = 0.0, scdShine = 0.0, scdL = 0.0; vec3 scdGlow = vec3(0.0);\nvec4 tx(vec2 uv, float s) { return textureLod(uDetail, uv, max(0.0, scdL + log2(s + 1e-6))); }\n";
const DETAIL_GLSL = /* glsl */ `
  vec3 an = abs(vWN);
  bool top = an.y > 0.6;
  vec2 uvp = top ? vWP.xz : (an.x > an.z ? vWP.zy : vWP.xy);
  float hz = an.x > an.z ? vWP.z : vWP.x;             // the horizontal coordinate along a wall
  scdL = log2(256.0 * max(length(dFdx(vWP)), length(dFdy(vWP))) + 1e-5) - 0.8;
  float fine = tx(uvp * 0.31, 0.310).r;
  float fine2 = tx(uvp * 1.13, 1.130).b;
  float macro = tx(uvp * 0.027, 0.027).g;
  float camD = length(vWP - cameraPosition);
  float near = 1.0 - smoothstep(26.0, 70.0, camD);    // line patterns fade out with distance (no shimmer)
  int k = int(vSurf + 0.5);
  vec3 col = diffuseColor.rgb;
  float m = 1.0, hh = 0.0, gl = 0.06;               // hh = height for the bumps (cm-ish), gl = shine
  if (k == 1) {                                        // grass: grain + big soft patches, a little yellow in the light ones
    m = (0.84 + 0.3 * fine) * (0.86 + 0.26 * macro) * (0.93 + 0.14 * fine2);
    col *= mix(vec3(1.0), vec3(1.12, 1.08, 0.72), smoothstep(0.55, 0.85, macro) * 0.55);
    hh = fine2 * 0.9 + fine * 0.6; gl = 0.0;
  } else if (k == 2) {                                 // asphalt: speckle, worn patches, faint tar seams
    m = 0.86 + 0.2 * fine + 0.12 * macro + step(0.8, fine2) * 0.1 - step(fine2, 0.16) * 0.06;
    float seam = 1.0 - smoothstep(0.0, 0.05, abs(fract(hz * 0.07 + macro * 2.0) - 0.5));
    m -= seam * 0.08 * near;
    hh = fine2 * 0.55 - seam * 0.3; gl = 0.05;
  } else if (k == 3) {                                 // concrete slabs, a joint every 2 m
    vec2 e = abs(fract(uvp * 0.5) - 0.5) * 2.0;
    float joint = 1.0 - smoothstep(0.955, 0.985, max(e.x, e.y));
    m = (0.9 + 0.12 * fine + 0.06 * fine2) * mix(0.72, 1.0, joint * near + (1.0 - near));
    hh = joint * 0.7 + fine2 * 0.25;
  } else if (k == 4) {                                 // lap siding on walls, a board every 28 cm
    if (!top) { float f = fract(vWP.y / 0.28); m = mix(1.0, 0.8 + 0.2 * smoothstep(0.0, 0.9, f), near) * (0.95 + 0.08 * fine2); hh = f * 1.6; gl = 0.12; }
    else m = 0.95 + 0.08 * fine;
  } else if (k == 5) {                                 // roof shingles: rows with staggered tabs
    float row = vWP.y / 0.24;
    float f = fract(row);
    float tab = fract((hz + step(0.5, fract(row * 0.5)) * 0.22) / 0.44);
    float edge = smoothstep(0.0, 0.25, f) * (0.86 + 0.14 * smoothstep(0.0, 0.07, tab) * smoothstep(1.0, 0.93, tab));
    m = mix(0.95, 0.74 + 0.3 * edge, near) * (0.9 + 0.18 * fine2) * (0.94 + 0.1 * macro);
    hh = edge * 1.8 + fine2 * 0.5;
  } else if (k == 6) {                                 // wood: long grain
    float g = tx(vec2(hz * 0.08 + vWP.y * 0.02, vWP.y * 2.6 + hz * 0.15) , 2.600).b;
    m = 0.82 + 0.3 * g; hh = g * 0.35; gl = 0.16;
  } else if (k == 7) {                                 // plaza pavers, 60 cm, each a slightly different shade
    vec2 c = floor(uvp / 0.6);
    float tint = tx(c * 0.071, 0.0).r;
    vec2 e = abs(fract(uvp / 0.6) - 0.5) * 2.0;
    float joint = 1.0 - smoothstep(0.9, 0.97, max(e.x, e.y));
    m = (0.88 + 0.2 * tint) * mix(0.75, 1.0, joint * near + (1.0 - near)) * (0.95 + 0.08 * fine2);
    hh = joint * 0.8 + fine2 * 0.2; gl = 0.1;
  } else if (k == 8) {                                 // stone
    m = 0.76 + 0.34 * fine * (0.7 + 0.6 * fine2); hh = fine * 1.6 + fine2 * 0.6;
  } else if (k == 9) {                                 // leaves: clumpy light and dark, darker underneath
    float lf = tx(uvp * 0.74 + vWP.yx * 0.11, 0.740).b;
    m = (0.52 + 0.5 * lf + 0.34 * fine2) * (0.86 + 0.2 * fine) * (0.62 + 0.46 * (vWN.y * 0.5 + 0.5));
    col = mix(col, col * vec3(1.32, 1.22, 0.62), smoothstep(0.5, 0.85, lf) * 0.5);
    hh = lf * 3.4 + fine2 * 1.8; gl = 0.1;
    #ifdef LEAF
      float rim = abs(dot(normalize(vWN), normalize(cameraPosition - vWP)));
      if (rim < 0.16 + 0.42 * smoothstep(0.38, 0.62, lf) && camD < 90.0) discard;        // a ragged, leafy outline
    #endif
  } else if (k == 10) {                                // stucco
    m = 0.92 + 0.1 * fine + 0.05 * fine2; hh = fine2 * 0.5 + fine * 0.3;
  } else if (k == 11) {                                // bark: vertical streaks
    float g = tx(vec2(hz * 1.7, vWP.y * 0.18), 1.700).b;
    m = 0.7 + 0.45 * g; hh = g * 2.2;
  } else if (k == 12) {                                // water: moving ripples
    vec2 wv = vWP.xz; float t1 = uTime * 0.035;
    float r = tx(wv * 0.13 + vec2(t1, t1 * 0.6), 0.130).r + tx(wv * 0.21 - vec2(t1 * 0.8, t1 * 0.3), 0.210).b + 0.5 * tx(wv * 0.47 + vec2(-t1, t1), 0.470).r;
    float cau = pow(1.0 - abs(fract(r * 1.6) - 0.5) * 2.0, 6.0);                          // sunlight dancing on the bottom
    m = 0.78 + 0.12 * r + cau * 0.22; hh = r * 1.5; gl = 2.0;
  } else if (k == 13) {                                // sand
    m = 0.9 + 0.14 * fine2 + 0.06 * fine; hh = fine * 1.4 + fine2 * 0.5;
  } else if (k == 14) {                                // brick: 22 x 7 cm courses, running bond
    float row = vWP.y / 0.075;
    float bx = (hz + step(0.5, fract(row * 0.5)) * 0.11) / 0.22;
    vec2 e = vec2(abs(fract(bx) - 0.5), abs(fract(row) - 0.5)) * 2.0;
    float mortar = smoothstep(0.86, 0.95, max(e.x, e.y * 0.98));
    float tint = tx(vec2(floor(bx), floor(row)) * 0.113, 0.0).r;
    m = mix((0.82 + 0.3 * tint) * (0.95 + 0.08 * fine2), 1.35, mortar * near); hh = (1.0 - mortar) * 0.9 + fine2 * 0.3;
  } else if (k == 15) {                                // window glass from outside: a dim room behind it, the sky on it
    vec3 vd = normalize(vWP - cameraPosition);
    vec2 cell = floor(vec2(hz, vWP.y) / vec2(1.9, 1.7));
    float id = tx(cell * 0.137 + 0.07, 0.0).r;
    float deep = (an.x > an.z ? vd.z / max(an.x * abs(vd.x), 0.25) : vd.x / max(an.z * abs(vd.z), 0.25)) * 0.8;
    float wallX = tx(vec2((hz + deep) * 0.09, cell.y * 0.31), 0.310).g, up = fract(vWP.y / 1.7 + vd.y * 0.5);
    vec3 room = mix(vec3(0.05, 0.06, 0.08), vec3(0.2, 0.17, 0.15), wallX) * (0.55 + 0.6 * up);
    float on = step(0.36, id);
    vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.8, 0.5), id) * (0.45 + 0.75 * up) * (0.7 + 0.6 * wallX);
    col = room; scdGlow = warm * on * uNight * 1.35; gl = 1.0;
  } else if (k == 16) {                                // a window from inside: daylight, sky over soft green
    float yy = vWP.y + 0.2 * fine; float band = smoothstep(uPane - 0.35, uPane + 0.25, yy);
    vec3 outd = mix(mix(vec3(0.2, 0.42, 0.14), vec3(0.46, 0.66, 0.28), tx(uvp * 0.23, 0.230).r), mix(uHor, uTop, 0.35) * 1.15, band);
    col = vec3(0.0); scdGlow = outd * mix(1.0, 0.1, uNight); gl = 0.25;
  } else if (k == 17) {                                // bare metal: brushed streaks
    m = 0.85 + 0.25 * tx(vec2(hz * 0.3, vWP.y * 3.1), 3.100).b; gl = 0.8;
  } else if (k == 18) {                                // cloth: a fine weave, soft at the edges
    vec2 wv = fract(uvp * 34.0) - 0.5; float w = (abs(wv.x) + abs(wv.y)) * (1.0 - smoothstep(3.0, 7.0, camD));
    float fr = 1.0 - abs(dot(normalize(vWN), normalize(cameraPosition - vWP)));
    m = (0.93 + 0.1 * fine2 - 0.12 * w) * (1.0 + 0.22 * fr * fr); hh = fine2 * 0.4 - w * 0.16; gl = 0.0;
  } else if (k == 19) {                                // polished floor boards / tiles
    float g = tx(vec2(uvp.x * 0.09, uvp.y * 2.4), 2.400).b;
    m = 0.86 + 0.24 * g; hh = g * 0.1; gl = 0.5;
  } else {                                             // plain paint: a whisper of grain
    m = 0.97 + 0.05 * fine2; hh = fine2 * 0.08; gl = 0.14;
  }
  if (uWet > 0.01 && top && (k == 2 || k == 3 || k == 7)) {                              // rain: dark, shining ground with puddles
    float pud = smoothstep(0.5, 0.68, macro + fine * 0.12) * uWet;
    m *= mix(1.0, 0.62, uWet); hh = mix(hh, 0.5 * tx(uvp * 0.8 + vec2(uTime * 0.21, uTime * 0.17), 0.800).r, pud); gl = mix(gl + 0.35 * uWet, 1.3, pud);
  }
  // walls darken where they meet the ground (contact shading)
  if (!top && k != 9 && k != 12 && k < 15) m *= 0.74 + 0.26 * smoothstep(0.0, 0.8, vWP.y);
  diffuseColor.rgb = col * m; scdH = hh * near; scdShine = gl;
`;
// the bumps: tilt the normal by how the height changes across the screen (no normal maps needed)
const BUMP_GLSL = /* glsl */ `
  #ifndef LITE
  { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec2 dh = clamp(vec2(dFdx(scdH), dFdy(scdH)), -0.6, 0.6) * 0.016;
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2) + normal * 1e-9); }
  #endif
`;
const SHINE_GLSL = /* glsl */ `
  outgoingLight += scdGlow;
  #ifndef LITE
  if (scdShine > 0.02) {
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz), ve = normalize(cameraPosition - vWP), rf = reflect(-ve, wn);
    float fr = pow(1.0 - max(dot(wn, ve), 0.0), 4.0), sm = min(scdShine, 1.0);
    float cl = textureLod(uDetail, rf.xz / (abs(rf.y) + 0.35) * 0.09 + uTime * 0.0012, 1.0).g;
    vec3 sky = mix(uHor, uTop, clamp(rf.y * 1.3, 0.0, 1.0)); sky = mix(sky, vec3(1.0) * dot(uHor, vec3(0.34)), smoothstep(0.5, 0.75, cl) * 0.5 * step(0.0, rf.y));
    float lit = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)) * 0.5, 0.02), 0.0, 1.0);
    outgoingLight = mix(outgoingLight, sky, clamp(sm * (scdShine > 0.9 ? 0.14 + 0.72 * fr : 0.03 + 0.5 * fr), 0.0, 0.9));
    float sp = max(dot(rf, uSunDir), 0.0);
    outgoingLight += uSunCol * (scdShine > 0.9 ? pow(sp, 260.0) * 5.0 : pow(sp, 14.0 + 60.0 * sm) * sm * 0.55 * lit);
  }
  #endif
  #ifdef LEAF                                          // sun shining through the leaves when you look toward it
    outgoingLight += diffuseColor.rgb * vec3(1.1, 1.25, 0.4) * uSunCol * pow(max(dot(normalize(vWP - cameraPosition), uSunDir), 0.0), 3.0) * 0.55;
  #endif
`;
function detailed(leaf) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.defines = {}; if (leaf) mat.defines.LEAF = 1; if (!fancy()) mat.defines.LITE = 1;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uDetail: { value: detailTexture() }, uTime: LOOK.time, uNight: LOOK.u.night, uWet: LOOK.u.wet, uPane: LOOK.pane, uTop: LOOK.u.top, uHor: LOOK.u.hor, uSunDir: LOOK.u.sunDir, uSunCol: LOOK.u.sunCol });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float surf;\nuniform float uTime;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSurf;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef LEAF\n{ vec3 q = (modelMatrix * vec4(position, 1.0)).xyz; float w = sin(uTime * 1.3 + q.x * 0.5 + q.z * 0.4) + 0.5 * sin(uTime * 3.1 + q.x * 1.7 + q.y * 2.0);\n  float a = 0.012 * clamp(q.y, 0.0, 4.0); transformed += vec3(w, 0.3 * sin(uTime * 2.3 + q.z * 2.0), w * 0.6) * a; }\n#endif")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);\nvSurf = surf;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + PARS)
      .replace("#include <color_fragment>", "#include <color_fragment>\n{" + DETAIL_GLSL + "}")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + BUMP_GLSL)
      .replace("#include <opaque_fragment>", SHINE_GLSL + "\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => "scd-town2" + (leaf ? "L" : "") + (fancy() ? "" : "f");
  return mat;
}
LOOK.pane = { value: 1.7 };   // the height of the "horizon" in the windows seen from inside (home.js: per floor)
export function townMaterial() { return townMat || (townMat = detailed(false)); }
export function leafMaterial() { return leafMat || (leafMat = detailed(true)); }

// ---------------------------------------------------------------- the sky: gradient, sun, drifting clouds, stars
export function makeSky(scene) {
  const U = LOOK.u;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { top: U.top, hor: U.hor, sunDir: U.sunDir, sunCol: U.sunCol, night: U.night, cloud: U.cloud, time: LOOK.time, noise: { value: detailTexture() } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
    fragmentShader: `uniform vec3 top, hor, sunDir, sunCol; uniform float night, cloud, time; uniform sampler2D noise; varying vec3 vD;
      float dens(vec2 p){ return textureLod(noise, p * 0.31, 0.0).g * 0.62 + textureLod(noise, p * 0.11 + 0.3, 1.0).r * 0.2 + textureLod(noise, p * 0.93, 0.0).g * 0.24; }
      void main(){
        vec3 d = normalize(vD), sd = normalize(sunDir); float y = max(d.y, 0.0), s = max(dot(d, sd), 0.0);
        vec3 c = mix(hor, top, pow(y, 0.55));
        c = mix(c, sunCol * 0.9 + 0.12, pow(s, 5.0) * (1.0 - y) * 0.42);                    // the haze warms round the sun
        c += sunCol * (smoothstep(0.99935, 0.9997, s) * 5.0 + pow(s, 420.0) * 0.9 + pow(s, 28.0) * 0.16) * (1.0 - night * 0.7);
        if (d.y > 0.0) {
          vec2 st = floor(d.xz / (d.y + 0.6) * 190.0); float r = fract(sin(dot(st, vec2(12.9898, 78.233))) * 43758.5453);
          c += step(0.9965, r) * night * smoothstep(0.08, 0.4, d.y) * (0.5 + 0.5 * sin(time * 2.0 + r * 900.0));
          vec2 p = d.xz / (d.y + 0.16) * 0.42 + time * vec2(0.0035, 0.0012);
          float n = dens(p), k = smoothstep(0.78 - cloud * 0.62, 1.0 - cloud * 0.52, n) * smoothstep(0.015, 0.16, d.y);
          float lit = clamp((n - dens(p + sd.xz * 0.09)) * 3.4 + 0.72, 0.25, 1.15);           // the side facing the sun is brighter
          vec3 cc = mix(mix(top, hor, 0.65) * 0.72, vec3(0.98) * (0.35 + 0.65 * (1.0 - night)) + sunCol * 0.12, lit);
          c = mix(c, cc + sunCol * pow(s, 9.0) * 0.3, k * 0.92);
        } else c = hor;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);
  LOOK.dome = dome;
}
// colours for the time of day (world.js setSky). night 0..1, wet 0..1, cloud 0..1
export function skyColors(top, hor, sunDir, sunCol, dim, night = 0, wet = 0, cloud = 0.45) {
  const u = LOOK.u;
  u.top.value.copy(top); u.hor.value.copy(hor); u.sunDir.value.copy(sunDir).normalize(); u.sunCol.value.copy(sunCol).multiplyScalar(dim);
  u.night.value = night; u.cloud.value = cloud;
  u.wet.value += (wet - u.wet.value) * 0.02;   // the ground dries (or soaks) slowly
}

// ---------------------------------------------------------------- sun + shadows that follow the player
export function setupSun(sun, scene) {
  LOOK.sun = sun;
  scene.add(sun.target);
  if (!fancy()) return;
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  Object.assign(sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: 220 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.04;
  // the shadow map is drawn every other frame (followSun): half the cost of the sun's shadows on a slow tablet
  if (LOOK.renderer) LOOK.renderer.shadowMap.autoUpdate = false;
}
const SHADOW_MAP = MOBILE ? 1024 : 1536, SHADOW_R = MOBILE ? 21 : 28;   // (a tablet: a smaller square round you, the same sharpness)
LOOK.shadowEvery = 2;
let shadowTick = 0;
const _d = new THREE.Vector3();
// dir: unit vector toward the sun. Snapped to whole shadow texels so the edges don't crawl as you walk.
export function followSun(dir, x, z, dt) {
  const sun = LOOK.sun;
  if (!sun) return;
  LOOK.time.value += dt;
  if (LOOK.renderer && LOOK.renderer.shadowMap.enabled && shadowTick++ % LOOK.shadowEvery === 0) LOOK.renderer.shadowMap.needsUpdate = true;
  const step = SHADOW_R * 2 / SHADOW_MAP;
  const cx = Math.round(x / step) * step, cz = Math.round(z / step) * step;
  _d.copy(dir).normalize();
  sun.target.position.set(cx, 0, cz);
  sun.position.set(cx + _d.x * 110, _d.y * 110, cz + _d.z * 110);
  sun.target.updateMatrixWorld();
  if (LOOK.dome) LOOK.dome.position.set(x, 0, z);
  LOOK.u.center.value.set(x, z);
}

// ---------------------------------------------------------------- grass that follows you + flowers (wind sway)
// 2026-12-22: thick grass only where you are. One square of tufts wraps round the player as they walk (each tuft jumps to
// the far side when you leave it behind); `mask` (one byte per half metre, 255 = open lawn) keeps it off streets, paths,
// houses and beds. LOOK.hole = a lawn being mowed (that job draws its own grass).
const RING = 38;
LOOK.hole = { value: new THREE.Vector4(1, 1, 0, 0) };
export function makeGrass(scene, mask, n, span, count = 7600) {
  const tex = new THREE.DataTexture(mask, n, n, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const pos = [], col = [], off = new Float32Array(count * 4);
  for (let i = 0; i < 6; i++) {   // six bent blades: dark at the root, light at the tip
    const a = i / 6 * Math.PI * 2 + 0.3, lean = 0.1 + (i % 3) * 0.07, h = 0.17 + (i % 4) * 0.05, cx = Math.cos(a), cz = Math.sin(a), ox = cx * 0.05, oz = cz * 0.05;
    pos.push(ox - 0.022 * cz, 0, oz + 0.022 * cx, ox + 0.022 * cz, 0, oz - 0.022 * cx, ox + cx * lean, h, oz + cz * lean);
    col.push(0.5, 0.5, 0.5, 1.45);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  let s = 77; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) { off[i * 4] = rnd() * RING; off[i * 4 + 1] = rnd() * RING; off[i * 4 + 2] = rnd() * 6.28; off[i * 4 + 3] = 0.7 + rnd() * 0.8; }
  g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: LOOK.time, uC: LOOK.u.center, uMask: { value: tex }, uDetail: { value: detailTexture() }, uHole: LOOK.hole, uSpan: { value: span } });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
      attribute vec4 aOff; uniform float uTime, uSpan; uniform vec2 uC; uniform sampler2D uMask, uDetail; uniform vec4 uHole; varying vec3 vTint;`)
      .replace("#include <begin_vertex>", `vec2 gp = aOff.xy + floor((uC - aOff.xy) / ${RING}.0 + 0.5) * ${RING}.0;
        float m = texture2D(uMask, gp / uSpan + 0.5).r; vec2 ed = abs(gp - uC) / ${(RING / 2).toFixed(1)};
        if (gp.x > uHole.x && gp.x < uHole.z && gp.y > uHole.y && gp.y < uHole.w) m = 0.0;
        float mac = texture2D(uDetail, gp * 0.027).g, fin = texture2D(uDetail, gp * 0.31).r;
        float k = aOff.w * smoothstep(0.72, 0.96, m) * (1.0 - smoothstep(0.72, 0.98, max(ed.x, ed.y))) * (0.65 + 0.7 * mac);
        float cs = cos(aOff.z), sn = sin(aOff.z); vec3 bp = vec3(position.x * cs + position.z * sn, position.y, position.z * cs - position.x * sn) * k;
        float wd = sin(uTime * 1.6 + gp.x * 0.35 + gp.y * 0.27) * 0.5 + sin(uTime * 3.3 + gp.y * 0.9) * 0.25;
        vec2 away = gp - uC; float dd = length(away); bp.xz += (vec2(wd, wd * 0.6) * 0.16 + away / max(dd, 0.05) * (1.0 - smoothstep(0.25, 0.75, dd)) * 0.5) * position.y * 3.0;   // wind, and it parts round your feet
        vec3 transformed = bp + vec3(gp.x, 0.0, gp.y);
        vTint = mix(vec3(0.18, 0.4, 0.075), vec3(0.46, 0.72, 0.2), clamp(position.y * 4.0, 0.0, 1.0)) * (0.8 + 0.3 * mac + 0.2 * fin) * mix(vec3(1.0), vec3(1.2, 1.08, 0.7), smoothstep(0.55, 0.85, mac) * 0.6);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint;").replace("#include <color_fragment>", "diffuseColor.rgb = vTint;")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec3 nonPerturbedNormal = normal;");
  };
  mat.customProgramCacheKey = () => "scd-grass";
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.full = count;
  scene.add(mesh); LOOK.grass = mesh;
  return mesh;
}
export function grassLevel(k) { const m = LOOK.grass; if (m) { m.geometry.instanceCount = Math.round(m.userData.full * k); m.visible = k > 0; } }

const swayMat = (mat) => {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = LOOK.time;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float w = sin(uTime * 1.7 + ip.x * 0.35 + ip.z * 0.27) * 0.5 + sin(uTime * 2.9 + ip.z * 0.6) * 0.25;
          transformed.x += w * 0.27 * position.y; transformed.z += w * 0.15 * position.y; }`);
  };
  mat.customProgramCacheKey = () => "scd-sway";
  return mat;
};
export function makeFlowers(scene, flowerSpots) {
  const sway = swayMat, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  // Curved petal fans on tilted stems. Instance the complete plant by species
  // so the leaf and pollen colours never inherit the petal colour.
  const flowers=[];
  const palette=[0xff598b,0xffbd15,0xfff6dc,0xbb83fc];
  for(let kind=0;kind<palette.length;kind++){
    const pos=[],rgb=[],c=new THREE.Color(),TAU=Math.PI*2;
    function tri(a,b,d,tint,shade=1){
      c.setHex(tint);
      for(const v of [a,b,d]){
        pos.push(...v);const k=shade*(.64+.95*v[1]);rgb.push(c.r*k,c.g*k,c.b*k);
      }
    }
    const h=[.34,.49,.29,.39][kind], n=[6,10,8,5][kind];
    const at=(a,r,y)=>[Math.cos(a)*r,y,Math.sin(a)*r];
    for(let j=0;j<3;j++){
      const a=j*TAU/3,b=a+TAU/3;
      tri(at(a,.012,0),at(a,.009,h),at(b,.012,0),0x39793a);
      tri(at(b,.012,0),at(a,.009,h),at(b,.009,h),0x39793a);
      const y=h*(.23+j*.17), tip=at(a,.142,y+.083);
      for(const s of [-1,1])tri([0,y,0],at(a+s*.51,.082,y+.064),tip,0x59ad44,s===1?.76:1.1);
    }
    const petal=(a,r,y)=>at(a,r,h+y+.25*r*Math.cos(a));
    const radius=[.132,.16,.122,.116][kind];
    for(let j=0;j<n;j++){
      const a=j*TAU/n,t=TAU/n,base=petal(a,.014,0), mid=petal(a,radius*.67,.009);
      const out=petal(a,radius,kind===3?.087:.028+.013*Math.sin(j*3));
      for(const s of [-1,1]){
        const wing=petal(a+s*t*.49,radius*.79,kind===3?.06:.032);
        tri(base,wing,mid,palette[kind],.84);
        tri(mid,wing,out,palette[kind],1.08);
      }
      tri([0,h+.061,0],petal(a,.049,.022),petal(a+t,.049,.022),kind===1?0x7f4225:0xffab1e,j%2?.85:1.08);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));g.computeVertexNormals();
    const mesh=new THREE.InstancedMesh(g,sway(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})),Math.ceil(flowerSpots.length/4));
    let count=0;
    for(let i=kind;i<flowerSpots.length;i+=4){
      const [x,z]=flowerSpots[i],k=.84+.49*Math.abs(Math.sin(x*13+z*4));
      mesh.setMatrixAt(count++,m4.compose(p.set(x,0,z),q.setFromEuler(e.set(0,x*4+z,0)),s.set(k,k,k)));
    }
    mesh.count=count;mesh.receiveShadow=true;scene.add(mesh);flowers.push(mesh);
  }
  LOOK.flowers=flowers;
}

// ---------------------------------------------------------------- street lamps at dusk
// spots: [x, y, z] of each lantern: a soft glow round it and a pool of light on the ground, both fading in as it gets dark
export function makeLampGlow(scene, spots) {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop && (gr.addColorStop(0, "rgba(255,214,140,1)"), gr.addColorStop(0.25, "rgba(255,190,105,0.45)"), gr.addColorStop(1, "rgba(255,170,80,0)")); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const o = { map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 };
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(spots.flat(), 3));
  const glow = new THREE.Points(pg, new THREE.PointsMaterial({ ...o, size: 3.4, sizeAttenuation: true }));
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...o, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), spots.length), m = new THREE.Matrix4();
  spots.forEach(([x, , z], i) => pool.setMatrixAt(i, m.makeTranslation(x, 0.16, z)));
  glow.frustumCulled = pool.frustumCulled = false; glow.renderOrder = 4;
  scene.add(glow, pool); LOOK.lamps = { glow, pool };
}
export function lampLevel(k) { const L = LOOK.lamps; if (!L) return; L.glow.visible = L.pool.visible = k > 0.02; L.glow.material.opacity = k * 0.95; L.pool.material.opacity = k * 0.42; }

// ---------------------------------------------------------------- the finishing pass (fast devices only)
// Draw into a high-range picture, let the brightest parts bleed light (bloom), then grade: richer colour, warm lights,
// cool shadows, a soft vignette. Four cheap passes at quarter size.
export function makePost(renderer) {
  const HF = { type: THREE.HalfFloatType, depthBuffer: false }, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const a = new THREE.WebGLRenderTarget(4, 4, HF), b = new THREE.WebGLRenderTarget(4, 4, HF), c = new THREE.WebGLRenderTarget(4, 4, HF), d = new THREE.WebGLRenderTarget(4, 4, HF);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scn = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scn.add(quad);
  const V = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  const mk = (f, u) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: true });
  const bright = mk("uniform sampler2D t; uniform vec2 px; varying vec2 v; void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0); vec3 q = min(texture2D(t, v + o * px).rgb, vec3(8.0)); c += q * smoothstep(0.85, 1.6, max(q.r, max(q.g, q.b))); } gl_FragColor = vec4(c * 0.25, 1.0); }", { t: { value: null }, px: { value: new THREE.Vector2() } });
  const blur = mk("uniform sampler2D t; uniform vec2 dir; varying vec2 v; void main(){ vec3 c = texture2D(t, v).rgb * 0.227; c += (texture2D(t, v + dir * 1.385).rgb + texture2D(t, v - dir * 1.385).rgb) * 0.316; c += (texture2D(t, v + dir * 3.231).rgb + texture2D(t, v - dir * 3.231).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }", { t: { value: null }, dir: { value: new THREE.Vector2() } });
  const out = mk(`uniform sampler2D t, b1, b2; varying vec2 v; void main(){
      vec3 c = texture2D(t, v).rgb + texture2D(b1, v).rgb * 0.5 + texture2D(b2, v).rgb * 0.55;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, 1.1), 0.0);
      c *= mix(vec3(0.95, 0.985, 1.06), vec3(1.04, 1.01, 0.95), smoothstep(0.05, 0.75, l));
      vec2 q = v - 0.5; c *= 1.0 - dot(q, q) * 0.42;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { t: { value: null }, b1: { value: null }, b2: { value: null } });
  const size = new THREE.Vector2(); let W = 0, H = 0;
  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(scn, cam); };
  return {
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      if (size.x !== W || size.y !== H) { W = size.x; H = size.y; rt.setSize(W, H); a.setSize(W >> 2, H >> 2); b.setSize(W >> 2, H >> 2); c.setSize(W >> 4, H >> 4); d.setSize(W >> 4, H >> 4); }
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      const auto = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
      bright.uniforms.t.value = rt.texture; bright.uniforms.px.value.set(1 / W, 1 / H); pass(bright, a);
      const bl = (from, tmp, w, h) => { blur.uniforms.t.value = from.texture; blur.uniforms.dir.value.set(1 / w, 0); pass(blur, tmp); blur.uniforms.t.value = tmp.texture; blur.uniforms.dir.value.set(0, 1 / h); pass(blur, from); };
      bl(a, b, W >> 2, H >> 2);
      blur.uniforms.t.value = a.texture; blur.uniforms.dir.value.set(2 / W, 0); pass(blur, c); bl(c, d, W >> 4, H >> 4);
      out.uniforms.t.value = rt.texture; out.uniforms.b1.value = a.texture; out.uniforms.b2.value = c.texture; pass(out, null);
      renderer.shadowMap.needsUpdate = auto;
    }
  };
}
