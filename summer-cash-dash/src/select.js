// 2026-12-10 (user): "clean up the character selection, the current Run It Up character selection is ideal, the kids
// will just walk and stand idle, no attribute list needed." A 3D line-up like Run It Up's hero select: every kid
// standing idle in a sunny back yard; tap one and they walk to the front, the rest step back into a row behind.
// No names, no stats. Bodies are the slim townsfolk copies (bodies.js <id>_t, ~0.8 MB each, loaded one by one).
// The game's own renderer draws this scene instead of the town while it's open (main.js frame -> G.sel).
import * as THREE from "three";
import { HEROES, loadBody, bodyModel, heroDef } from "./bodies.js";
import { makeHero } from "./actors.js";
import { G } from "./ctx.js";
import { h } from "./ui.js";
import { sfx, speak } from "./audio.js";

let built = null;
function build() {
  const S = new THREE.Scene();
  // sky: a soft summer gradient behind everything
  const c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#5fb4ff"); gr.addColorStop(0.55, "#bfe6ff"); gr.addColorStop(1, "#fff3d6");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const sky = new THREE.CanvasTexture(c); sky.colorSpace = THREE.SRGBColorSpace;
  S.background = sky;
  S.add(new THREE.HemisphereLight(0xeaf6ff, 0x6a9a4a, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.0); sun.position.set(4, 9, 7); S.add(sun);
  const rim = new THREE.DirectionalLight(0xffd6e8, 0.6); rim.position.set(-5, 4, -6); S.add(rim);
  // lawn + a path of stepping stones + a white picket fence + a couple of round trees + a lemonade stand
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x8fd16a, roughness: 0.95 }));
  lawn.rotation.x = -Math.PI / 2; S.add(lawn);
  const stone = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, roughness: 0.9 });
  for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), stone); s.position.set(Math.sin(k) * 0.3, 0.02, 2.2 + k * 0.95); S.add(s); }
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const picket = new THREE.BoxGeometry(0.14, 1.2, 0.06), rail = new THREE.BoxGeometry(14, 0.1, 0.05);
  for (let x = -7; x <= 7; x += 0.32) { const p = new THREE.Mesh(picket, white); p.position.set(x, 0.6, -3.2); S.add(p); }
  for (const y of [0.35, 0.9]) { const r = new THREE.Mesh(rail, white); r.position.set(0, y, -3.25); S.add(r); }
  const leaf = new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.9, flatShading: true }), bark = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 1 });
  for (const [x, z, s] of [[-6.2, -5, 1.6], [6.4, -5.5, 1.9], [-9, -2, 1.3], [9.5, -1.5, 1.4]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.24 * s, 2.2 * s, 10), bark); t.position.set(x, 1.1 * s, z); S.add(t);
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4 * s, 1), leaf); l.position.set(x, 2.6 * s, z); S.add(l);
  }
  const stand = new THREE.Group();
  const yel = new THREE.MeshStandardMaterial({ color: 0xffd60a, roughness: 0.6 }), wood = new THREE.MeshStandardMaterial({ color: 0xfff3b0, roughness: 0.7 });
  const box = (w, hh, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); b.position.set(x, y, z); stand.add(b); };
  box(2.2, 1.05, 0.9, wood, 0, 0.52, 0); box(2.4, 0.08, 1.1, white, 0, 1.08, 0); box(2.3, 0.45, 0.08, yel, 0, 2.3, -0.4);
  for (const s of [-1, 1]) box(0.08, 1.3, 0.08, white, s * 1.05, 1.7, -0.4);
  stand.position.set(-4.6, 0, -1.6); stand.rotation.y = 0.35; S.add(stand);
  // a soft ring under the picked kid
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 64), new THREE.MeshBasicMaterial({ color: 0xff006e, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; S.add(ring);
  const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  return { scene: S, cam, ring, actors: {}, camPos: new THREE.Vector3(0, 1.7, 11), look: new THREE.Vector3(0, 1.0, 0) };
}

// Where each kid stands: nobody picked, one row; picked, the chosen one out front and the rest in a row behind.
function slots(pick) {
  const out = {}, n = HEROES.length;
  if (!pick) { HEROES.forEach((x, i) => { out[x.id] = [(i - (n - 1) / 2) * 1.35, 0]; }); return out; }
  let k = 0;
  HEROES.forEach((x) => { out[x.id] = x.id === pick ? [0, 1.5] : [(k++ - (n - 2) / 2) * 1.5, -1.1]; });
  return out;
}
const turnTo = (cur, want, k) => { const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)); return cur + d * Math.min(1, k); };
const _v = new THREE.Vector3();

// Open the line-up. pick = the id picked so far (or null). onDone(id) when they tap "That's me!".
export function openSelect(pick, onDone) {
  if (!built) built = build();
  const B = built;
  B.pick = pick || null;
  const bar = h("div", { class: "selbar" });
  const title = h("div", { class: "seltitle" }, "Who do you want to be?");
  const hint = h("div", { class: "selhint" }, "Tap a kid!");
  const go = h("button", { class: "btn go selgo", disabled: !B.pick }, h("span", { class: "bi" }, "👍"), h("span", { class: "bl" }, "That's me!"));
  const loading = h("div", { class: "selload" }, "☀️ Getting everyone ready…");
  bar.append(go);
  const ui = h("div", { class: "selui" }, title, hint, loading, bar);
  document.body.append(ui);
  speak("Pick who you want to be!", "newkid");
  const choose = (id) => { if (!id || id === B.pick) return; B.pick = id; sfx.tap(); go.disabled = false; hint.textContent = "Tap another kid to swap, or tap That's me!"; for (const k in B.actors) B.actors[k].settled = false; };
  // the line-up arrives one kid at a time (each body file streams in)
  (async () => {
    for (const x of HEROES) {
      if (B.actors[x.id]) continue;
      try {
        const id = x.id + "_t";
        await loadBody(id);
        const a = makeHero(heroDef(id), bodyModel(id));
        const sl = slots(B.pick)[x.id];
        a.root.position.set(sl[0], 0, sl[1]); a.root.rotation.y = 0;
        B.scene.add(a.root); B.actors[x.id] = a;
      } catch (e) { console.warn("[Summer Cash Dash] select " + x.id + ": " + e.message); }
    }
    loading.remove();
  })();
  const onTap = (e) => {
    if (e.target !== G.renderer.domElement) return;
    const r = G.renderer.domElement.getBoundingClientRect();
    let best = null, bd = 1e9;
    for (const id in B.actors) {
      const a = B.actors[id];
      _v.set(a.root.position.x, a.height * 0.55, a.root.position.z).project(B.cam);
      const sx = (_v.x + 1) / 2 * r.width, sy = (1 - _v.y) / 2 * r.height;
      const d = Math.abs(sx - (e.clientX - r.left)) + Math.abs(sy - (e.clientY - r.top)) * 0.35;
      if (d < bd) { bd = d; best = id; }
    }
    if (best && bd < Math.max(60, r.width * 0.09)) choose(best);
  };
  addEventListener("pointerdown", onTap);
  go.addEventListener("click", () => { if (!B.pick) return; close(); onDone(B.pick); });
  function close() { removeEventListener("pointerdown", onTap); ui.remove(); G.sel = null; }
  G.sel = { scene: B.scene, cam: B.cam, update: (dt) => update(B, dt), close };
  return G.sel;
}

function update(B, dt) {
  const w = innerWidth, hh = innerHeight, tall = w / hh < 0.8;
  B.cam.aspect = w / hh; B.cam.updateProjectionMatrix();
  const sl = slots(B.pick);
  for (const id in B.actors) {
    const a = B.actors[id], [gx, gz] = sl[id], p = a.root.position;
    const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz);
    let sp = 0;
    if (d > 0.03) {
      sp = Math.min(1.6, d * 2.6 + 0.5);
      const st = Math.min(d, sp * dt);
      p.x += dx / d * st; p.z += dz / d * st;
      a.root.rotation.y = turnTo(a.root.rotation.y, Math.atan2(dx, dz), dt * 8);
    } else { p.x = gx; p.z = gz; a.root.rotation.y = turnTo(a.root.rotation.y, 0, dt * 5); }
    a.update(dt, sp);
  }
  if (B.pick && B.actors[B.pick]) { B.ring.visible = true; const p = B.actors[B.pick].root.position; B.ring.position.set(p.x, 0.02, p.z); B.ring.rotation.z += dt * 0.6; }
  else B.ring.visible = false;
  // framed so the row fits on a phone held upright; a little closer once someone's picked
  const want = B.pick ? _v.set(0, 1.5, tall ? 10.5 : 6.8) : _v.set(0, 1.5, tall ? 14.5 : 8.2);
  B.camPos.lerp(want, Math.min(1, dt * 1.8));
  B.look.lerp(_v.set(0, B.pick ? 1.0 : 1.05, B.pick ? 0.6 : 0), Math.min(1, dt * 1.8));
  B.cam.position.copy(B.camPos); B.cam.lookAt(B.look);
}
