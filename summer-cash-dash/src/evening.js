// 2026-12-10 round 3 (user): "the character heads home when it's late because it's dinner time, then the family can dance
// together (this is a kids game)... the cousins should have a bunk bed, and they should be able to play for a little
// before bed time." At 7 pm (or when you go to bed after 5): Mom calls you home -> you walk home -> dinner at the
// kitchen table with Mom, Dad (and your cousin) -> a family dance party in the living room -> play time on your bedroom
// rug with your cousin -> the bunk beds -> the day's recap.
// danceParty() is shared: the family, your cousin, or your friends out in town.
import * as THREE from "three";
import { G } from "./ctx.js";
import { S, sticker, save } from "./state.js";
import * as H from "./home.js";
import { DANCES } from "./hustles/influencer.js";
import { panel, h, btn, toast, confetti } from "./ui.js";
import { sfx, speak } from "./audio.js";
import { cousinName } from "./cousin.js";

export const DINNER = 19;   // 7 pm
const GF = 0.47, UF = 2.62;
G.scenePlaced = new Set();   // actors a scene is placing (friends.js / cousin.js leave them alone)

const kidAt = (u, v, yawH, y, pose) => {
  const w = H.toW(u, v), yaw = H.houseYaw(yawH);
  G.pose = pose; G.poseKeep = true;
  G.scenePlace = (p) => { G.pos.x = w.x; G.pos.z = w.z; G.yaw = yaw; p.root.position.set(w.x, y, w.z); p.root.rotation.y = yaw; if (p.body) p.body.rotation.x = 0; };
};
const holdOn = (a, k) => { if (a && a.hold) { a.holding = k; a.hold(k && a.has && a.has(k) ? k : null); } };
const cousin = () => (G.cousinActor ? G.cousinActor() : null);
const ev = () => G.evening;

// ---------------------------------------------------------------- 7 pm: dinner time, head home
export function startEvening() {
  if (G.evening) return;
  G.evening = { step: "walk", t: 0, extras: [] };
  G.closeAllForEvening && G.closeAllForEvening();
  toast("Dinner time! Mom's calling you home. 🍝", { icon: "🏠", say: true, key: "dinner", ms: 4000 });
  if (G.home) return dinner();
  const d = H.homeDoorPos();
  G.auto = G.roadPath ? G.roadPath(G.pos, d) : [d];
  G.guide = { x: d.x, z: d.z, id: "home", label: "Home" };
}
export function updateEvening(dt) {
  const E = ev(); if (!E) return;
  E.t += dt;
  if (E.step === "walk") {
    const d = H.homeDoorPos();
    if (G.home) return dinner();
    if (Math.hypot(d.x - G.pos.x, d.z - G.pos.z) < 2.2 || E.t > 30) {   // at the door (or it's taking too long: Mom fetches you)
      G.auto = null; G.guide = null;
      if (E.t > 30) { G.pos.x = d.x; G.pos.z = d.z; }
      H.walkIn(G);
    } else if (!G.auto && !G.driving && E.t - (E.rp || 0) > 3) { E.rp = E.t; G.auto = G.roadPath ? G.roadPath(G.pos, d) : [d]; }
  }
}

// ---------------------------------------------------------------- dinner at the kitchen table
function dinner() {
  const E = ev(); E.step = "dinner";
  G.auto = null; G.guide = null;
  if (G.home) { G.home.path = null; G.home.zone = "g"; G.home.y = GF; }
  const P = H.familyParents();
  for (const k of ["mom", "dad"]) if (P[k]) { P[k].scripted = true; G.scenePlaced.add(P[k]); }
  if (P.mom) { H.seatActor(P.mom, 0); holdOn(P.mom, "seated"); }
  if (P.dad) { H.seatActor(P.dad, 1); holdOn(P.dad, "seated"); }
  const c = cousin();
  if (c && c.root.visible !== false && S.cousin && S.cousin.arrived) { G.scenePlaced.add(c); H.seatActor(c, 2); holdOn(c, "seated"); }
  const s = H.SEATS[3];
  kidAt(s.u, s.v, s.yaw, GF + 0.06, "seated");
  // spaghetti night: a plate of pasta and a glass of milk at each place, garlic bread in the middle
  const g = new THREE.Group(), grp = H.houseGroup();
  const pasta = new THREE.MeshStandardMaterial({ color: 0xf2c46d, roughness: 0.8 }), sauce = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), milk = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.3, transparent: true, opacity: 0.92 });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4, w = H.toW(1.6 + Math.sin(a) * 0.4, -1.1 + Math.cos(a) * 0.4);
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.02, 24), plate); pl.position.set(w.x, GF + 0.805, w.z);
    const pa = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), pasta); pa.scale.y = 0.45; pa.position.set(w.x, GF + 0.815, w.z);
    const sa = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), sauce); sa.scale.y = 0.5; sa.position.set(w.x, GF + 0.85, w.z);
    const gw = H.toW(1.6 + Math.sin(a + 0.5) * 0.45, -1.1 + Math.cos(a + 0.5) * 0.45);
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 14), milk); gl.position.set(gw.x, GF + 0.86, gw.z);
    g.add(pl, pa, sa, gl);
  }
  if (grp) { grp.add(g); E.extras.push(g); }
  const made = S.wallet - (S.today ? S.today.startWallet : S.wallet);
  const cz = S.cousin && S.cousin.arrived ? cousinName() : null;
  const lines = [
    made > 0 ? `Mom: "How was business today? You made $${made}! 🎉"` : `Mom: "Every business has slow days. Tomorrow's a new day! ☀️"`,
    `Dad: "Pass the garlic bread, boss! 🍞"`,
    cz ? `${cz}: "This spaghetti is SO good! 😋"` : `Mom: "Eat your veggies, sweetheart! 🥦"`
  ];
  const p = panel({ title: "Family dinner", icon: "🍝", noClose: true, sayKey: "dinnertable", sayText: "Supper's on the table, sugar!" });
  p.body.append(...lines.map((l) => h("p", { class: "say" }, l)),
    btn("Yum! All done", () => { p.close(true); familyDance(); }, { icon: "😋", cls: "go" }));
  const emo = setInterval(() => { if (ev() !== E || E.step !== "dinner") return clearInterval(emo); const all = [P.mom, P.dad, c].filter(Boolean); const a = all[Math.floor(Math.random() * all.length)]; a && a.emote && a.emote(["😋", "😄", "🍝"][Math.floor(Math.random() * 3)], 1.4); }, 2200);
}

// ---------------------------------------------------------------- dance party
// kind: "family" (the living room after dinner) | "cousin" | "friends" (out in town, round you)
const pickDance = () => DANCES[Math.floor(Math.random() * DANCES.length)];
export function danceParty(kind = "cousin", then) {
  const inHouse = kind === "family";
  const crew = [];
  if (inHouse) { const P = H.familyParents(); if (P.mom) crew.push(P.mom); if (P.dad) crew.push(P.dad); }
  const c = cousin();
  if (c && S.cousin && S.cousin.arrived && (inHouse || Math.hypot(c.root.position.x - G.pos.x, c.root.position.z - G.pos.z) < 12)) crew.push(c);
  if (kind === "friends" && G.friendsNear) for (const a of G.friendsNear(12)) crew.push(a);
  if (!crew.length && !inHouse) { toast("Nobody's here to dance with!", { icon: "💃" }); return; }
  // a ring round the middle of the living room (in the house), or just in front of you (outside: you stay put)
  const n = crew.length + 1, R = inHouse ? 1.15 : 1.9;
  const ctr = inHouse ? H.toW(-0.9, 0.9) : { x: G.pos.x + Math.sin(G.yaw) * R, z: G.pos.z + Math.cos(G.yaw) * R };
  const myAng = inHouse ? H.houseYaw(0) : G.yaw + Math.PI;   // your slot in the ring
  const saved = crew.map((a) => ({ a, p: a.root.position.clone(), r: a.root.rotation.y, scripted: a.scripted }));
  crew.forEach((a, i) => {
    const ang = ((i + 1) / n) * Math.PI * 2 + myAng;
    G.scenePlaced.add(a); a.scripted = true;
    a.root.position.set(ctr.x + Math.sin(ang) * R, inHouse ? GF : a.root.position.y, ctr.z + Math.cos(ang) * R);
    a.root.rotation.y = ang + Math.PI;
    holdOn(a, pickDance());
  });
  // you: in the ring too (the empty slot), facing the middle
  const mx = inHouse ? ctr.x + Math.sin(myAng) * R : G.pos.x, mz = inHouse ? ctr.z + Math.cos(myAng) * R : G.pos.z;
  const my = inHouse ? GF : (G.player ? G.player.root.position.y : 0), yawC = Math.atan2(ctr.x - mx, ctr.z - mz);
  G.pose = pickDance(); G.poseKeep = true;
  G.scenePlace = (p) => { G.pos.x = mx; G.pos.z = mz; G.yaw = yawC; p.root.position.set(mx, my, mz); p.root.rotation.y = yawC; if (p.body) p.body.rotation.x = 0; };
  sticker("dance"); sfx.yay(); confetti(30);
  const who = kind === "family" ? "Family dance party!" : kind === "friends" ? "Dance with your friends!" : "Dance with " + cousinName() + "!";
  const p = panel({ title: who, icon: "💃", noClose: true, sayKey: "danceparty", sayText: "Now let's see them moves, baby!" });
  p.body.append(h("p", { class: "center" }, "Everybody dance! 🎶"),
    h("div", { class: "row wrap" },
      btn("New moves", () => { crew.forEach((a) => holdOn(a, pickDance())); G.pose = pickDance(); sfx.tap(); }, { icon: "🔀" }),
      btn(inHouse ? (S.cousin && S.cousin.arrived ? "Play time with " + cousinName() : "Time for bed") : "That was fun!", () => {
        p.close(true);
        if (inHouse) { (S.cousin && S.cousin.arrived ? playTime : bedtime)(); return; }
        // out in town: everyone back to what they were doing
        for (const s of saved) { G.scenePlaced.delete(s.a); s.a.scripted = s.scripted; s.a.root.position.copy(s.p); s.a.root.rotation.y = s.r; holdOn(s.a, null); }
        G.pose = null; G.poseKeep = false; G.scenePlace = null;
        then && then();
      }, { icon: inHouse ? "🎲" : "👍", cls: "go" })));
}
function familyDance() { ev().step = "dance"; danceParty("family"); }

// ---------------------------------------------------------------- play time upstairs (with your cousin)
function playTime() {
  const E = ev(); E.step = "play";
  if (G.home) { G.home.zone = "u"; G.home.y = UF; }
  const c = cousin();
  // the parents go back to their evening spots
  const P = H.familyParents(); for (const k in P) { holdOn(P[k], null); G.scenePlaced.delete(P[k]); } H.parentsHome();
  // a board game on the rug, the two of you kneeling either side
  const grp = H.houseGroup(), g = new THREE.Group(), w = H.toW(0.6, 0.5);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.55), new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 0.7 }));
  board.position.set(w.x, UF + 0.02, w.z); board.rotation.y = H.houseYaw(0); g.add(board);
  const cols = [0xe63946, 0x3a86ff, 0xffbe0b, 0x2ec4b6];
  cols.forEach((col, i) => { const pc = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 12), new THREE.MeshStandardMaterial({ color: col })); pc.position.set(w.x + (i % 2 ? 0.12 : -0.12), UF + 0.07, w.z + (i > 1 ? 0.12 : -0.12)); g.add(pc); });
  const die = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xffffff })); die.position.set(w.x + 0.2, UF + 0.05, w.z + 0.25); g.add(die);
  if (grp) { grp.add(g); E.extras.push(g); }
  kidAt(0.6 - 0.75, 0.5, Math.PI / 2, UF, "kneel");
  if (c) { G.scenePlaced.add(c); H.placeActor(c, 0.6 + 0.75, 0.5, -Math.PI / 2, UF); holdOn(c, "kneel"); }
  const p = panel({ title: "Play time with " + cousinName(), icon: "🎲", noClose: true, sayKey: "playtime", sayText: "Y'all play a little game, then it's off to bed!" });
  p.body.append(h("p", { class: "center" }, "Roll the dice! 🎲"),
    btn("Roll!", () => { const n = 1 + Math.floor(Math.random() * 6); toast("You rolled a " + n + "! " + (n >= 5 ? "🎉" : ""), { icon: "🎲" }); if (c && c.emote) c.emote(n >= 5 ? "😮" : "😄", 1.4); die.rotation.set(Math.random() * 6, Math.random() * 6, 0); sfx.tap(); }, { icon: "🎲" }),
    btn("Time for bed", () => { p.close(true); g.visible = false; bedtime(); }, { icon: "🛏️", cls: "go" }));
}
function boardTex() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
  const cols = ["#ffbe0b", "#ff006e", "#3a86ff", "#2ecc71"];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i === 0 || j === 0 || i === 7 || j === 7) ? cols[(i + j) % 4] : "#fffdf5"; x.fillRect(i * 16, j * 16, 16, 16); }
  x.font = "bold 22px sans-serif"; x.fillStyle = "#2b2d42"; x.textAlign = "center"; x.fillText("$$$", 64, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- bedtime: bunk beds (you below, your cousin up top)
function bedtime() {
  const E = ev(); E.step = "bed";
  const P = H.familyParents(); for (const k in P) { holdOn(P[k], null); G.scenePlaced.delete(P[k]); } H.parentsHome();
  if (G.home) { G.home.zone = "u"; G.home.y = UF; G.home.path = null; }
  G.pose = null; G.poseKeep = false;
  const pl = G.player;
  H.lieDown(G, pl);
  G.scenePlace = (p) => { p.root.position.set(G.pos.x, G.home ? G.home.y : UF, G.pos.z); p.root.rotation.y = G.yaw; };
  const c = cousin();
  if (c && S.cousin && S.cousin.arrived) { G.scenePlaced.add(c); holdOn(c, null); H.layTopBunk(c); }
  const p = panel({ title: "Good night!", icon: "😴", noClose: true, sayKey: "goodnight", sayText: "Night night, sugar. Sweet dreams." });
  p.body.append(h("p", { class: "center" }, c && S.cousin && S.cousin.arrived ? `${cousinName()}: "Night! Same business tomorrow? 😴"` : "Sweet dreams! 🌙"),
    btn("Sleep", () => { p.close(true); endEvening(); }, { icon: "😴", cls: "go" }));
}
function endEvening() {
  const E = ev();
  G.finishDay && G.finishDay(() => cleanup(E));
}
export function cleanup(E = ev()) {
  if (!E) return;
  for (const g of E.extras) g.parent && g.parent.remove(g);
  const c = cousin(); if (c) { H.upTopBunk(c); holdOn(c, null); }
  if (G.home && G.home.lying && G.player) H.getUp(G, G.player);
  const P = H.familyParents(); for (const k in P) holdOn(P[k], null);
  H.parentsHome();
  G.scenePlaced.clear();
  G.pose = null; G.poseKeep = false; G.scenePlace = null;
  G.evening = null;
}
// (the boot check walks the evening without clicking)
export const _steps = { dinner, familyDance, playTime, bedtime, endEvening };
