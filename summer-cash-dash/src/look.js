// The look: Run It Up's recipe scaled for tablets. A tone-mapped renderer, a sun with soft shadows that follows the
// player, a gradient sky dome with a sun glow and drifting clouds, and one shared town material that turns each
// shape's surface kind (batch.js SURF) into fine detail in the shader: grass grain, asphalt speckle, sidewalk joints,
// lap siding, roof shingles, plaza pavers, stone, bark, and darker walls where they meet the ground. No image files:
// a small tileable noise texture is made at boot. Also the swaying grass tufts and flowers on the lawns.
//
// Quality: "fancy" (standard materials + sun shadows) or "fast" (Lambert, no shadows). Grown-ups pick it; "auto"
// starts fancy and drops to fast if the frame rate stays low.
import * as THREE from "three";

export const LOOK = { q: "fancy", renderer: null, sun: null, dome: null, clouds: null, grass: null, time: { value: 0 } };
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
  townMat && (townMat.needsUpdate = true);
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
let townMat = null;
const DETAIL_GLSL = /* glsl */ `
  vec3 an = abs(vWN);
  bool top = an.y > 0.6;
  vec2 uvp = top ? vWP.xz : (an.x > an.z ? vWP.zy : vWP.xy);
  float hz = an.x > an.z ? vWP.z : vWP.x;             // the horizontal coordinate along a wall
  float fine = texture2D(uDetail, uvp * 0.31).r;
  float fine2 = texture2D(uDetail, uvp * 1.13).b;
  float macro = texture2D(uDetail, uvp * 0.027).g;
  float camD = length(vWP - cameraPosition);
  float near = 1.0 - smoothstep(26.0, 70.0, camD);    // line patterns fade out with distance (no shimmer)
  int k = int(vSurf + 0.5);
  vec3 col = diffuseColor.rgb;
  float m = 1.0;
  if (k == 1) {                                        // grass: grain + big soft patches, a little yellow in the light ones
    m = (0.84 + 0.3 * fine) * (0.86 + 0.26 * macro) * (0.93 + 0.14 * fine2);
    col *= mix(vec3(1.0), vec3(1.12, 1.08, 0.72), smoothstep(0.55, 0.85, macro) * 0.55);
  } else if (k == 2) {                                 // asphalt: speckle, worn patches, faint tar seams
    m = 0.86 + 0.2 * fine + 0.12 * macro + step(0.8, fine2) * 0.1 - step(fine2, 0.16) * 0.06;
    float seam = 1.0 - smoothstep(0.0, 0.05, abs(fract(hz * 0.07 + macro * 2.0) - 0.5));
    m -= seam * 0.08 * near;
  } else if (k == 3) {                                 // concrete slabs, a joint every 2 m
    vec2 e = abs(fract(uvp * 0.5) - 0.5) * 2.0;
    float joint = 1.0 - smoothstep(0.955, 0.985, max(e.x, e.y));
    m = (0.9 + 0.12 * fine + 0.06 * fine2) * mix(0.72, 1.0, joint * near + (1.0 - near));
  } else if (k == 4) {                                 // lap siding on walls, a board every 28 cm
    if (!top) { float f = fract(vWP.y / 0.28); m = mix(1.0, 0.8 + 0.2 * smoothstep(0.0, 0.9, f), near) * (0.95 + 0.08 * fine2); }
    else m = 0.95 + 0.08 * fine;
  } else if (k == 5) {                                 // roof shingles: rows with staggered tabs
    float row = vWP.y / 0.24;
    float f = fract(row);
    float tab = fract((hz + step(0.5, fract(row * 0.5)) * 0.22) / 0.44);
    float edge = smoothstep(0.0, 0.25, f) * (0.86 + 0.14 * smoothstep(0.0, 0.07, tab) * smoothstep(1.0, 0.93, tab));
    m = mix(0.95, 0.74 + 0.3 * edge, near) * (0.9 + 0.18 * fine2) * (0.94 + 0.1 * macro);
  } else if (k == 6) {                                 // wood: long grain
    float g = texture2D(uDetail, vec2(hz * 0.08 + vWP.y * 0.02, vWP.y * 2.6 + hz * 0.15) ).b;
    m = 0.82 + 0.3 * g;
  } else if (k == 7) {                                 // plaza pavers, 60 cm, each a slightly different shade
    vec2 c = floor(uvp / 0.6);
    float tint = texture2D(uDetail, c * 0.071).r;
    vec2 e = abs(fract(uvp / 0.6) - 0.5) * 2.0;
    float joint = 1.0 - smoothstep(0.9, 0.97, max(e.x, e.y));
    m = (0.88 + 0.2 * tint) * mix(0.75, 1.0, joint * near + (1.0 - near)) * (0.95 + 0.08 * fine2);
  } else if (k == 8) {                                 // stone
    m = 0.76 + 0.34 * fine * (0.7 + 0.6 * fine2);
  } else if (k == 9) {                                 // leaves: clumpy light and dark, darker underneath
    m = (0.7 + 0.45 * fine2) * (0.86 + 0.2 * fine) * (0.72 + 0.32 * (vWN.y * 0.5 + 0.5));
  } else if (k == 10) {                                // stucco
    m = 0.92 + 0.1 * fine + 0.05 * fine2;
  } else if (k == 11) {                                // bark: vertical streaks
    float g = texture2D(uDetail, vec2(hz * 1.7, vWP.y * 0.18)).b;
    m = 0.7 + 0.45 * g;
  } else if (k == 12) {                                // water: moving ripples
    float r = texture2D(uDetail, vWP.xz * 0.21 + vec2(uTime * 0.03, uTime * 0.02)).r + texture2D(uDetail, vWP.xz * 0.17 - vec2(uTime * 0.025, 0.0)).b;
    m = 0.85 + 0.3 * r;
  } else if (k == 13) {                                // sand
    m = 0.9 + 0.14 * fine2 + 0.06 * fine;
  } else if (k == 14) {                                // brick: 22 x 7 cm courses, running bond
    float row = vWP.y / 0.075;
    float bx = (hz + step(0.5, fract(row * 0.5)) * 0.11) / 0.22;
    vec2 e = vec2(abs(fract(bx) - 0.5), abs(fract(row) - 0.5)) * 2.0;
    float mortar = smoothstep(0.86, 0.95, max(e.x, e.y * 0.98));
    float tint = texture2D(uDetail, vec2(floor(bx), floor(row)) * 0.113).r;
    m = mix((0.82 + 0.3 * tint) * (0.95 + 0.08 * fine2), 1.35, mortar * near);
  } else {                                             // plain paint: a whisper of grain
    m = 0.97 + 0.05 * fine2;
  }
  // walls darken where they meet the ground (contact shading)
  if (!top && k != 9 && k != 12) m *= 0.74 + 0.26 * smoothstep(0.0, 0.8, vWP.y);
  diffuseColor.rgb = col * m;
`;
export function townMaterial() {
  if (townMat) return townMat;
  const mat = fancy()
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detailTexture() };
    sh.uniforms.uTime = LOOK.time;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float surf;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSurf;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);\nvSurf = surf;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uDetail;\nuniform float uTime;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vSurf;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n{" + DETAIL_GLSL + "}");
  };
  mat.customProgramCacheKey = () => "scd-town";
  return (townMat = mat);
}

// ---------------------------------------------------------------- sky dome + clouds
export function makeSky(scene) {
  const geo = new THREE.SphereGeometry(300, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4a9be0) }, hor: { value: new THREE.Color(0xcfeaf7) }, sunDir: { value: new THREE.Vector3(0.3, 0.7, 0.4) }, sunCol: { value: new THREE.Color(0xfff2c8) } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vD;
      void main(){
        float y = max(vD.y, 0.0);
        vec3 c = mix(hor, top, pow(y, 0.6));
        float s = max(dot(normalize(vD), normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 600.0) * 1.4 + pow(s, 12.0) * 0.22);
        if (vD.y < 0.0) c = hor;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);
  LOOK.dome = dome;
  // clouds: soft puffs painted on a canvas, a dozen sprites on a ring far out
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  for (let i = 0; i < 14; i++) {
    const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 22 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.6, "rgba(255,255,255,0.65)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const clouds = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.9 }));
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3, d = 170 + Math.random() * 60;
    s.position.set(Math.cos(a) * d, 55 + Math.random() * 45, Math.sin(a) * d);
    const w = 70 + Math.random() * 60; s.scale.set(w, w * 0.45, 1);
    s.userData.a = a; s.userData.d = d;
    clouds.add(s);
  }
  clouds.renderOrder = -9;
  scene.add(clouds);
  LOOK.clouds = clouds;
}
// colours for the time of day (world.js setSky)
export function skyColors(top, hor, sunDir, sunCol, dim) {
  const u = LOOK.dome.material.uniforms;
  u.top.value.copy(top); u.hor.value.copy(hor); u.sunDir.value.copy(sunDir); u.sunCol.value.copy(sunCol).multiplyScalar(dim);
  for (const s of LOOK.clouds.children) s.material.color.setRGB(0.75 + 0.25 * dim, 0.75 + 0.25 * dim, 0.78 + 0.22 * dim);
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
const SHADOW_MAP = 1536, SHADOW_R = 28;
let shadowTick = 0;
const _d = new THREE.Vector3();
// dir: unit vector toward the sun. Snapped to whole shadow texels so the edges don't crawl as you walk.
export function followSun(dir, x, z, dt) {
  const sun = LOOK.sun;
  if (!sun) return;
  LOOK.time.value += dt;
  if (LOOK.renderer && LOOK.renderer.shadowMap.enabled && (shadowTick++ & 1) === 0) LOOK.renderer.shadowMap.needsUpdate = true;
  const step = SHADOW_R * 2 / SHADOW_MAP;
  const cx = Math.round(x / step) * step, cz = Math.round(z / step) * step;
  _d.copy(dir).normalize();
  sun.target.position.set(cx, 0, cz);
  sun.position.set(cx + _d.x * 110, _d.y * 110, cz + _d.z * 110);
  sun.target.updateMatrixWorld();
  if (LOOK.dome) LOOK.dome.position.set(x, 0, z);
  if (LOOK.clouds) {
    LOOK.clouds.position.set(x, 0, z);
    for (const s of LOOK.clouds.children) { s.userData.a += dt * 0.004; s.position.x = Math.cos(s.userData.a) * s.userData.d; s.position.z = Math.sin(s.userData.a) * s.userData.d; }
  }
}

// ---------------------------------------------------------------- grass tufts + flowers (instanced, wind sway)
// spots(): candidate [x, z] points already checked to be open lawn.
export function makeLawnLife(scene, spots, flowerSpots) {
  // a tuft: five thin blades fanned round, dark at the root and light at the tip
  const blades = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.3, lean = 0.12 + (i % 2) * 0.08, h = 0.32 + (i % 3) * 0.08;
    const cx = Math.cos(a), cz = Math.sin(a);
    blades.push(-0.035 * cz, 0, 0.035 * cx, 0.035 * cz, 0, -0.035 * cx, cx * lean, h, cz * lean);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
  const tc = [];
  for (let i = 0; i < blades.length / 3; i++) { const tip = i % 3 === 2; tc.push(tip ? 1.15 : 0.55, tip ? 1.12 : 0.62, tip ? 0.8 : 0.45); }
  tg.setAttribute("color", new THREE.Float32BufferAttribute(tc, 3));
  tg.computeVertexNormals();
  const sway = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = LOOK.time;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          { vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float w = sin(uTime * 1.7 + ip.x * 0.35 + ip.z * 0.27) * 0.5 + sin(uTime * 2.9 + ip.z * 0.6) * 0.25;
            transformed.x += w * 0.09 * position.y * 3.0; transformed.z += w * 0.05 * position.y * 3.0; }`);
    };
    mat.customProgramCacheKey = () => "scd-sway";
    return mat;
  };
  const tm = sway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const tufts = new THREE.InstancedMesh(tg, tm, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
  spots.forEach(([x, z], i) => {
    const k = 0.8 + ((x * 13.7 + z * 7.3) % 1 + 1) % 1 * 0.9;
    q.setFromEuler(e.set(0, (x * 3.1 + z * 1.7) % 6.28, 0));
    tufts.setMatrixAt(i, m4.compose(p.set(x, 0, z), q, s.set(k, k * (0.8 + ((x + z) * 0.37 % 0.5)), k)));
    col.setHex(0x6fbf4a).offsetHSL((((x * 0.13 + z * 0.29) % 1) - 0.5) * 0.04, 0, (((x * 0.31 - z * 0.17) % 1)) * 0.06);
    tufts.setColorAt(i, col);
  });
  tufts.frustumCulled = false;   // spread over the whole town: one draw call either way
  scene.add(tufts);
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
  LOOK.grass={tufts,flowers};
}
