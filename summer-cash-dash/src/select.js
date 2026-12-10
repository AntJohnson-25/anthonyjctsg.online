// 2026-12-10 (user): "clean up the character selection, the current Run It Up character selection is ideal, the kids
// will just walk and stand idle, no attribute list needed." A 3D line-up like Run It Up's hero select: tap a kid and
// they walk to the front, the rest step back into a row behind. No names, no stats. Bodies are the slim townsfolk
// copies (bodies.js <id>_t, ~0.8 MB each, loaded one by one).
// Later 2026-12-10 (user): "make the background the neighborhood." The line-up stands on the front lawn of the home
// house in the real town (the world is built before the title screen), the house and the street's other houses and
// trees behind them, a sunny morning sky. main.js frame() draws the town from this camera while G.sel is set.
import * as THREE from "three";
import { HEROES, loadBody, bodyModel, heroDef } from "./bodies.js";
import { makeHero } from "./actors.js";
import { house } from "./town.js";
import { world, setSky } from "./world.js";
import { G } from "./ctx.js";
import { h } from "./ui.js";
import { sfx, speak } from "./audio.js";

let built = null;
function build() {
  // the home house's front lawn: local +z points out of the front door toward the street (where the camera stands)
  const hs = house("home");
  const ox = hs.fx - hs.x, oz = hs.fz - hs.z, ol = Math.hypot(ox, oz) || 1;
  const out = { x: ox / ol, z: oz / ol };
  const grp = new THREE.Group();
  // on the front sidewalk (5 m out, the kids stood in the bushes and behind the porch posts)
  grp.position.set(hs.x + out.x * 7.6, 0, hs.z + out.z * 7.6);
  grp.rotation.y = Math.atan2(out.x, out.z);
  grp.visible = false;
  G.scene.add(grp);
  // a soft ring under the picked kid
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 64), new THREE.MeshBasicMaterial({ color: 0xff006e, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; ring.visible = false; grp.add(ring);
  const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  grp.add(cam);
  return { grp, scene: G.scene, cam, ring, actors: {}, camPos: new THREE.Vector3(0, 1.5, 8.2), look: new THREE.Vector3(0, 1.05, 0), hidden: [] };
}

// Where each kid stands (in the lawn's own frame): nobody picked, one row; picked, the chosen one out front and the
// rest in a row behind.
function slots(pick) {
  const out = {}, n = HEROES.length;
  if (!pick) { HEROES.forEach((x, i) => { out[x.id] = [(i - (n - 1) / 2) * 1.35, 0]; }); return out; }
  let k = 0;
  HEROES.forEach((x) => { out[x.id] = x.id === pick ? [0, 1.5] : [(k++ - (n - 2) / 2) * 1.5, -1.1]; });
  return out;
}
const turnTo = (cur, want, k) => { const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)); return cur + d * Math.min(1, k); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// Open the line-up. pick = the id picked so far (or null). onDone(id) when they tap "That's me!".
export function openSelect(pick, onDone) {
  if (!built) built = build();
  const B = built;
  B.pick = pick || null;
  B.grp.visible = true;
  // a sunny morning, and nothing from a saved game in the shot: the player, today's friends, the floating markers
  setSky(10, "sunny");
  B.hidden = [];
  const hide = (o) => { if (o && o.visible) { o.visible = false; B.hidden.push(o); } };
  if (G.player) hide(G.player.root);
  for (const id in world.markers) hide(world.markers[id]);
  for (const o of (G.friendRoots ? G.friendRoots() : [])) hide(o);
  const bar = h("div", { class: "selbar" });
  const title = h("div", { class: "seltitle" }, "Who do you want to be?");
  const hint = h("div", { class: "selhint" }, "Tap a kid!");
  const go = h("button", { class: "btn go selgo", disabled: !B.pick }, h("span", { class: "bi" }, "👍"), h("span", { class: "bl" }, "That's me!"));
  const loading = h("div", { class: "selload" }, "☀️ Getting everyone ready…");
  bar.append(go);
  const ui = h("div", { class: "selui" }, title, hint, loading, bar);
  document.body.append(ui);
  speak("Pick who you want to be!", "newkid");
  const choose = (id) => { if (!id || id === B.pick) return; B.pick = id; sfx.tap(); go.disabled = false; hint.textContent = "Tap another kid to swap, or tap That's me!"; };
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
        a.root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        B.grp.add(a.root); B.actors[x.id] = a;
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
      _v.set(0, a.height * 0.55, 0); a.root.localToWorld(_v); _v.project(B.cam);
      const sx = (_v.x + 1) / 2 * r.width, sy = (1 - _v.y) / 2 * r.height;
      const d = Math.abs(sx - (e.clientX - r.left)) + Math.abs(sy - (e.clientY - r.top)) * 0.35;
      if (d < bd) { bd = d; best = id; }
    }
    if (best && bd < Math.max(60, r.width * 0.09)) choose(best);
  };
  addEventListener("pointerdown", onTap);
  go.addEventListener("click", () => { if (!B.pick) return; close(); onDone(B.pick); });
  function close() {
    removeEventListener("pointerdown", onTap); ui.remove(); G.sel = null;
    B.grp.visible = false;
    for (const o of B.hidden) o.visible = true;
    B.hidden = [];
  }
  // at = the lawn's middle in the town, for the sun's shadow box (main.js followSun)
  G.sel = { scene: B.scene, cam: B.cam, at: B.grp.position, update: (dt) => update(B, dt), close };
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
  if (B.pick && B.actors[B.pick]) { B.ring.visible = true; const p = B.actors[B.pick].root.position; B.ring.position.set(p.x, 0.04, p.z); B.ring.rotation.z += dt * 0.6; }
  else B.ring.visible = false;
  // framed so the row fits on a phone held upright; a little closer once someone's picked. A touch off to one side
  // so the street and the neighbours' houses show past the home house.
  const want = B.pick ? _v.set(0.8, 1.5, tall ? 10.5 : 6.8) : _v.set(1.2, 1.6, tall ? 14.5 : 8.4);
  B.camPos.lerp(want, Math.min(1, dt * 1.8));
  B.look.lerp(_v.set(0, B.pick ? 1.0 : 1.1, B.pick ? 0.6 : 0), Math.min(1, dt * 1.8));
  B.cam.position.copy(B.camPos);
  B.grp.updateMatrixWorld(true);
  _w.copy(B.look); B.grp.localToWorld(_w); B.cam.lookAt(_w);
}
