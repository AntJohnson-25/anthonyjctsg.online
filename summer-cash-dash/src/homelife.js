// 2026-12-14 (user, from their daughter): "she wants the ability to open the fridge, help mom cook, clean. She also
// wants the ability to sit down on the couch with dad to watch the news."
//
//  - The fridge: tap it and the big door swings open on the lit shelves. Grab a free snack (an apple, juice, cheese,
//    yogurt, milk, or Mom's lemonade): you get a little burst of energy, and the lesson that a snack from home costs
//    nothing while the same thing from the truck costs money.
//  - Help Mom cook (once a day; pancakes in the morning, grilled cheese at lunch, spaghetti for supper): get the food
//    from the fridge, wash your hands at the sink, chop at the board, then swap places with Mom and stir the pot (tap
//    when the needle is in the green), then serve it at the table and taste it. Cooking at home vs eating out.
//  - Cleaning: Mom's chores are now three, once a day each: tidy the living room (life.js), wash the dishes (scrub each
//    plate at the sink till it shines) and sweep the kitchen (a broom in your hands, five crumb piles to sweep up).
//  - The couch with Dad: sit down beside him on the sofa; the camera looks over your shoulders at the TV, which shows
//    the real Sunny Hollow News (today, tomorrow, what's hot, the ShineCam trend) with a ticker; Dad chats about it in
//    speech bubbles. Share popcorn, high five, or get up (push the stick to get up too).
//
// While you're doing one of these, G.homeHold keeps you at the spot with the right pose (main.js movePlayer); pushing
// the stick lets go (and stops a timed step, which you can start again).
import * as THREE from "three";
import { G } from "./ctx.js";
import * as E from "./econ.js";
import { S, earn, sticker, tip, save } from "./state.js";
import * as H from "./home.js";
import { panel, h, btn, toast, confetti } from "./ui.js";
import { sfx } from "./audio.js";
import { choreDone, startChores } from "./life.js";

const GF = 0.47;
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const parents = () => H.familyParents();
const say = (a, text, secs = 3) => { if (a && G.sayBubble) G.sayBubble(a, text, secs); };
let task = null;   // the one thing going on: { kind: "fridge" | "cook" | "dishes" | "sweep" | "couch", ... }
let bar = null;    // the bottom bar (the dinner bar's look)
const extras = []; // meshes this module put in the house

// ---------------------------------------------------------------- holding the kid at a spot (main.js)
// hold = { u, v, yaw, pose, y, onLeave }: stand (or sit) there in the house frame, playing the pose
function holdAt(u, v, yawH, pose, y = GF, onLeave = null) {
  G.homeHold = { u, v, yaw: yawH, pose, y, onLeave };
  G.pose = pose; G.poseKeep = true;
  if (G.home) G.home.path = null;
}
function letGo() {
  const hh = G.homeHold; if (!hh) return;
  G.homeHold = null; G.pose = null; G.poseKeep = false;
  if (G.home) G.home.y = GF;
  if (hh.onLeave) hh.onLeave();
}
// main.js movePlayer: true = the kid is held here this frame (stand still); pushing the stick lets go
export function heldStep(manual) {
  const hh = G.homeHold; if (!hh) return false;
  if (!G.home || G.evening) { letGo(); return false; }
  if (manual) { letGo(); return false; }
  const w = H.toW(hh.u, hh.v);
  G.pos.x = w.x; G.pos.z = w.z; G.yaw = H.yawHouse(hh.yaw); G.home.y = hh.y;
  return true;
}

// ---------------------------------------------------------------- the bar along the bottom
function showBar(text, choices, extra) {
  if (!bar) {
    const el = h("div", { class: "dinnerbar homebar" }), line = h("div", { class: "dline" }), slot = h("div", { class: "hslot" }), row = h("div", { class: "row wrap dchoices" });
    el.append(line, slot, row); document.getElementById("overlays").append(el);
    bar = { el, line, slot, row };
  }
  bar.line.textContent = text || ""; bar.line.style.display = text ? "" : "none";
  bar.slot.innerHTML = ""; if (extra) bar.slot.append(extra);
  bar.row.innerHTML = "";
  for (const [t, fn, cls] of choices || []) bar.row.append(btn(t, () => { sfx.tap(); fn(); }, { cls: cls || "go" }));
}
function hideBar() { if (bar) { bar.el.remove(); bar = null; } }
export const homeBarUp = () => !!bar;

// ---------------------------------------------------------------- little meshes
const MAT = {};
const mat = (c, o) => { const k = c + (o ? JSON.stringify(o) : ""); return MAT[k] || (MAT[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o })); };
function put(m, u, v, y) { const w = H.toW(u, v); m.position.set(w.x, y, w.z); const g = H.houseGroup(); if (g) g.add(m); extras.push(m); m.castShadow = true; return m; }
function drop(m) { if (!m) return; m.parent && m.parent.remove(m); const i = extras.indexOf(m); if (i >= 0) extras.splice(i, 1); }
function plate(dirty) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.02, 24), mat(0xffffff, { roughness: 0.3 })));
  if (dirty) for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.025 + Math.random() * 0.02, 8, 6), mat([0xc0392b, 0x8d6e63, 0xf2c46d][k % 3])); s.scale.y = 0.35; s.position.set((Math.random() - 0.5) * 0.14, 0.012, (Math.random() - 0.5) * 0.14); s.name = "mess"; g.add(s); }
  return g;
}
// bubbles / dust puffs: little spheres that drift up and fade
const puffs = [];
function puff(u, v, y, col = 0xffffff, n = 5) {
  for (let k = 0; k < n; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.03 + Math.random() * 0.03, 10, 8), new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.85, roughness: 0.2 }));
    put(m, u + (Math.random() - 0.5) * 0.3, v + (Math.random() - 0.5) * 0.3, y);
    puffs.push({ m, t: 0, vy: 0.3 + Math.random() * 0.4, vx: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.3 });
  }
}

// ---------------------------------------------------------------- the fridge
function fridge(k) { if (H.HOME.fridge) H.HOME.fridge.open(k); }
const SNACKS = [
  ["🍎", "An apple", 1, "Crunchy!"], ["🧃", "A juice box", 2, "Slurp!"], ["🧀", "A cheese stick", 1, "Cheesy!"],
  ["🥛", "A glass of milk", 1, "Got milk!"], ["🍓", "A yogurt cup", 2, "Mmm, strawberry!"], ["🍋", "Mom's lemonade", 1, "Sweet and sour!"]
];
export function openFridge() {
  if (task) return;
  task = { kind: "fridge" };
  holdAt(3.3, -1.6, Math.PI / 2, null, GF, () => { if (task && task.kind === "fridge") endTask(); });
  fridge(1); sfx.tap();
  const p = panel({ title: "The fridge", icon: "🧊", onClose: () => { fridge(0); letGo(); endTask(); } });
  task.panel = p;   // (closed some other way, e.g. the game closing every panel: updateHomeLife lets go)
  p.body.append(h("p", { class: "center" }, "What do you want? Snacks from home are free!"));
  const row = h("div", { class: "row wrap" });
  for (const [icon, name, price, yum] of SNACKS) row.append(btn(name, () => {
    task.eating = true; p.close(true); fridge(0);
    const pl = G.player;
    G.pose = icon === "🧃" || icon === "🥛" || icon === "🍋" ? "drink_stand" : null;
    if (pl && pl.emote) pl.emote(icon, 2.2);
    setTimeout(() => { if (pl && pl.emote) pl.emote("😋", 1.6); }, 1800);
    setTimeout(() => { if (task && task.kind === "fridge") { letGo(); endTask(); } }, 2600);
    G.boost = Math.max(G.boost || 0, 25); sfx.yay();
    toast(`${yum} A snack gives you energy: you walk faster for a bit! ⚡`, { icon });
    sticker("snack");
    tip("homesnack", `That snack was free at home. From the truck or the store it costs about $${price + 1}. Snacks from home save money!`);
  }, { icon }));
  p.body.append(row);
}

// ---------------------------------------------------------------- help Mom cook
const RECIPES = {
  pancakes: { icon: "🥞", name: "pancakes", food: "eggs, milk and butter", chop: "Slice the strawberries", stir: "Mix the batter", out: 4, eatOut: 9 },
  cheese: { icon: "🥪", name: "grilled cheese", food: "bread, butter and cheese", chop: "Cut the tomatoes", stir: "Stir the tomato soup", out: 3, eatOut: 10 },
  spaghetti: { icon: "🍝", name: "spaghetti", food: "tomatoes, onions and noodles", chop: "Chop the onions", stir: "Stir the sauce", out: 3, eatOut: 12 }
};
const recipeNow = () => (S.time < 11 ? "pancakes" : S.time < 15 ? "cheese" : "spaghetti");
const cookedToday = () => !!(S.today && S.today.cooked);
function momTo(u, v, yawH, pose) {
  const m = parents().mom; if (!m) return;
  m.home = { ...m.home, u, v, yaw: yawH, hold: pose };
  const w = H.toW(u, v); m.root.position.set(w.x, GF, w.z); m.root.rotation.y = H.yawHouse(yawH);
  m.holding = undefined;
}
const momBack = () => momTo(3.0, -2.2, Math.PI, "bartend");
export function cookWithMom() {
  if (task) return;
  const mom = parents().mom;
  if (cookedToday()) { say(mom, "We already cooked today! Thank you, chef! 💖"); toast(`Mom: "We already cooked today. Thank you, chef!" 💖`, { icon: "👩" }); return; }
  const key = recipeNow(), R = RECIPES[key];
  const p = panel({ title: "Help Mom cook", icon: "🍳" });
  p.body.append(h("p", { class: "say" }, `Mom: "Let's make ${R.name} ${R.icon} together! First, get the ${R.food} out of the fridge."`),
    btn("Let's cook!", () => { p.close(true); task = { kind: "cook", key, step: "fridge" }; sfx.yay(); say(mom, "Yay, my little chef! 👩‍🍳"); stepHint(); }, { icon: "👩‍🍳", cls: "go" }));
}
const COOK_HINT = { fridge: ["🧊", "Get the food from the fridge"], wash: ["🧼", "Wash your hands at the sink"], chop: ["🔪", ""], stir: ["🥄", ""], serve: ["🍽️", "Serve it at the table"] };
function stepHint() {
  const t = task, R = RECIPES[t.key], [icon, txt] = COOK_HINT[t.step];
  toast(t.step === "chop" ? R.chop + " on the chopping board" : t.step === "stir" ? R.stir + " at the stove" : txt, { icon });
}
function cookSpots() {
  const t = task, R = RECIPES[t.key], L = [];
  const add = (id, u, v, icon, label, act, r = 0.75) => { const w = H.toW(u, v); L.push({ id, x: w.x, z: w.z, icon, label, act, r }); };
  if (t.step === "fridge") add("ckfridge", 3.3, -1.6, "🧊", "Get the " + R.food, cookFridge);
  if (t.step === "wash") add("ckwash", 1.5, -2.2, "🧼", "Wash my hands", cookWash);
  if (t.step === "chop") add("ckchop", 2.3, -2.15, "🔪", R.chop, cookChop);
  if (t.step === "stir") add("ckstir", 3.0, -2.0, "🥄", R.stir, cookStir);
  if (t.step === "serve") add("ckserve", 1.6, -0.05, "🍽️", "Serve it at the table", cookServe, 1.0);
  add("ckstop", 0.3, -1.6, "✋", "Stop cooking", () => { endTask(); toast("Maybe later! 👩‍🍳", { icon: "👩" }); }, 0.6);
  return L;
}
function cookFridge() {
  const t = task; fridge(1); holdAt(3.3, -1.6, Math.PI / 2, null);
  setTimeout(() => {
    fridge(0); if (task !== t) return;
    // a little crate of the food in your arms
    const crate = new THREE.Group();
    crate.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.24), mat(0xd4a373)));
    for (const [x, c] of [[-0.09, 0xd62828], [0, 0xffd60a], [0.09, 0xffffff]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(c)); b.position.set(x, 0.1, 0); crate.add(b); }
    crate.position.set(0, 1.0, 0.42); G.player.root.add(crate); t.crate = crate;
    if (G.player.carry) G.player.carry({ idle: "box_idle", walk: "box_walk", speed: 1.8 });
    letGo(); t.step = "wash"; stepHint();
  }, 1100);
}
function dropCrate(t) { if (t.crate) { t.crate.parent && t.crate.parent.remove(t.crate); t.crate = null; if (G.player && G.player.carry) G.player.carry(null); } }
function cookWash() {
  const t = task; dropCrate(t);
  // the food goes on the counter by the board
  const food = new THREE.Group();
  for (const [x, c] of [[-0.1, 0xd62828], [0.02, 0xffd60a], [0.14, 0xf1f3f5]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(c)); b.position.set(x, 0.05, 0); food.add(b); }
  t.food = put(food, 2.05, -2.95, GF + 0.91);
  holdAt(1.5, -2.25, Math.PI, "bartend", GF, hideBar);
  let n = 0;
  const scrub = () => {
    n++; puff(1.5, -2.85, GF + 0.95, 0xffffff, 4); sfx.tap();
    if (n < 4) showBar("Scrub-a-dub! 🫧 " + n + " / 4", [["🧼 Scrub!", scrub]]);
    else { hideBar(); G.homeHold.onLeave = null; letGo(); G.player.emote && G.player.emote("✨", 1.4); t.step = "chop"; stepHint(); }
  };
  showBar("Wash your hands: tap Scrub! 🫧", [["🧼 Scrub!", scrub]]);
}
function cookChop() {
  const t = task, R = RECIPES[t.key];
  holdAt(2.35, -2.25, Math.PI, "bartend", GF, hideBar);
  say(parents().mom, "Careful with the knife, chef! 🔪", 2.6);
  let n = 0;
  const chop = () => {
    n++; sfx.tap();
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.035), mat(t.key === "pancakes" ? 0xe63946 : t.key === "cheese" ? 0xd62828 : 0xf8edeb));
    put(bit, 2.45 - 0.13 + Math.random() * 0.26, -2.93 + (Math.random() - 0.5) * 0.16, GF + 0.94); (t.bits || (t.bits = [])).push(bit);
    if (n < 8) showBar(R.chop + ": " + n + " / 8", [["🔪 Chop!", chop]]);
    else { hideBar(); G.homeHold.onLeave = null; letGo(); t.step = "stir"; momTo(2.3, -2.2, Math.PI, "bartend"); say(parents().mom, "Your turn at the stove! 🥄", 2.8); stepHint(); }
  };
  showBar(R.chop + ": tap Chop! 🔪", [["🔪 Chop!", chop]]);
}
function cookStir() {
  const t = task, R = RECIPES[t.key];
  holdAt(3.0, -2.25, Math.PI, "bartend", GF, () => { t.stir = null; hideBar(); });
  // the needle swings across a meter; tap when it's in the green: 3 good stirs
  const meter = h("div", { class: "stirmeter" }), zone = h("div", { class: "stirzone" }), needle = h("div", { class: "stirneedle" });
  meter.append(zone, needle);
  t.stir = { x: 0, dir: 1, hits: 0, needle, speed: 0.9 };
  const go = () => {
    const s = t.stir; if (!s) return;
    if (s.x > 0.38 && s.x < 0.62) {
      s.hits++; sfx.yay(); puff(3.0, -2.84, GF + 1.1, 0xf1f3f5, 3); s.speed += 0.25;
      if (s.hits >= 3) { t.stir = null; hideBar(); G.homeHold.onLeave = null; letGo(); momBack(); t.step = "serve"; say(parents().mom, "Smells yummy! Let's eat! 😋", 2.8); stepHint(); return; }
    } else { G.player.emote && G.player.emote("💦", 1); }
    showBar(R.stir + ": tap when it's in the green! " + "🟢".repeat(s.hits) + "⚪".repeat(3 - s.hits), [["🥄 Stir!", go]], meter);
  };
  showBar(R.stir + ": tap when it's in the green! ⚪⚪⚪", [["🥄 Stir!", go]], meter);
}
function cookServe() {
  const t = task, R = RECIPES[t.key];
  for (const b of t.bits || []) drop(b); t.bits = null; drop(t.food);
  // the dish in the middle of the table
  const dish = new THREE.Group(), pl = plate(false); dish.add(pl);
  if (t.key === "pancakes") { for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 20), mat(0xd9a05b)); c.position.y = 0.02 + k * 0.027; dish.add(c); } const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.04), mat(0xfff3b0)); b.position.y = 0.1; dish.add(b); }
  else if (t.key === "cheese") { for (const x of [-0.05, 0.05]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.1), mat(0xe0a458)); s.position.set(x, 0.03, 0); s.rotation.y = x * 4; dish.add(s); } }
  else { const pa = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf2c46d)); pa.scale.y = 0.45; dish.add(pa); const sa = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xc0392b)); sa.scale.y = 0.5; sa.position.y = 0.03; dish.add(sa); }
  put(dish, 1.6, -0.75, GF + 0.8); t.dish = dish;
  holdAt(1.6, -0.05, Math.PI, null);
  const pl2 = G.player;
  showBar(`You made ${R.name}! ${R.icon}`, [["😋 Taste it!", () => {
    hideBar(); sfx.yay(); confetti(30);
    pl2.emote && pl2.emote("😋", 2); const mom = parents().mom; mom && mom.emote && mom.emote("💖", 2);
    say(mom, "Best " + R.name + " ever! Thank you, chef! 💖", 3);
    S.today.cooked = t.key; S.totals.cooked = (S.totals.cooked || 0) + 1; sticker("chef"); save();
    toast(`Home-made ${R.name}: about $${R.out} a plate. At a restaurant: about $${R.eatOut}! Cooking at home saves money. 🏠`, { icon: R.icon, ms: 6000 });
    tip("cookhome", "Cooking at home costs a lot less than eating out. That's money your family can save!");
    const d = t.dish; setTimeout(() => drop(d), 20000);
    t.dish = null; letGo(); endTask();
  }]]);
}

// ---------------------------------------------------------------- cleaning: Mom's chores (tidy is life.js)
const dishesDone = () => !!(S.today && S.today.dishes), sweepDone = () => !!(S.today && S.today.sweep);
export const allChoresDone = () => choreDone() && dishesDone() && sweepDone();
export function choresMenu() {
  if (task) return;
  const p = panel({ title: "Chores for Mom", icon: "🧹", sayKey: "chores", sayText: "Your mama's got a little job for you, sugar. Tidy up and earn a few dollars!" });
  p.body.append(h("p", { class: "say" }, `Mom: "Want to help me keep the house clean? I'll pay you for each one!"`));
  const row = h("div", { class: "row wrap" });
  const one = (done, icon, name, pay, go) => row.append(done ? btn(name + " ✓", () => {}, { icon: "✅" }) : btn(name + " (" + pay + ")", () => { p.close(true); go(); }, { icon, cls: "go" }));
  one(choreDone(), "🧸", "Tidy the living room", "$5-10", () => startChores(rnd(5, 10)));
  one(dishesDone(), "🍽️", "Wash the dishes", "$3-5", startDishes);
  one(sweepDone(), "🧹", "Sweep the kitchen", "$3-5", startSweep);
  p.body.append(row);
}
function payChore(kind, pay, what) {
  earn(pay, "chores"); S.totals.chores = (S.totals.chores || 0) + 1; S.today[kind] = true;
  sticker("chores"); sticker(kind === "dishes" ? "dishes" : "sweep"); confetti(30); sfx.yay();
  toast(`${what} Mom paid you $${pay}. 💖`, { icon: kind === "dishes" ? "🍽️" : "🧹", say: true, key: "choresdone" });
  tip("chores", "Chores help the family, and a little petty cash for helping adds up!");
  const mom = parents().mom; mom && mom.emote && mom.emote("💖", 2);
  save(); G.hud && G.hud();
}
// the dishes: four dirty plates by the sink; scrub each (4 taps) and it goes on the drying rack, clean
function startDishes() {
  const pay = rnd(3, 5), plates = [];
  for (let k = 0; k < 4; k++) { const p = plate(true); put(p, 2.0, -2.88, GF + 0.93 + k * 0.025); plates.push(p); }
  const rack = new THREE.Group();
  rack.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.28), mat(0xced4da)));
  for (let k = 0; k < 6; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.12, 0.28), mat(0xadb5bd)); w.position.set(-0.18 + k * 0.07, 0.06, 0); rack.add(w); }
  put(rack, 0.95, -2.8, GF + 0.9);
  task = { kind: "dishes", pay, plates, rack, done: 0 };
  toast("Wash the dirty dishes at the sink 🧽", { icon: "🍽️" });
}
function dishSpots() { const w = H.toW(1.5, -2.2); return [{ id: "dishes", x: w.x, z: w.z, icon: "🧽", label: "Wash the dishes", act: washDishes, r: 0.8 }]; }
function washDishes() {
  const t = task; holdAt(1.5, -2.25, Math.PI, "bartend", GF, () => hideBar());
  let n = 0;
  const next = () => {
    const pl = t.plates[t.done]; if (!pl) return;
    // the plate in the sink
    const w = H.toW(1.5, -2.95); pl.position.set(w.x, GF + 0.86, w.z);
    showBar("Plate " + (t.done + 1) + " of 4: scrub it clean! 🫧", [["🧽 Scrub!", scrub]]);
  };
  const scrub = () => {
    const pl = t.plates[t.done]; if (!pl) return;
    n++; sfx.tap(); puff(1.5, -2.9, GF + 0.92, 0xffffff, 4);
    const mess = pl.children.filter((c) => c.name === "mess" && c.visible); if (mess.length) mess[0].visible = false;
    if (n >= 4) {
      n = 0;
      for (const c of pl.children) if (c.name === "mess") c.visible = false;
      // onto the drying rack, standing up
      const w = H.toW(0.95 - 0.15 + t.done * 0.1, -2.8); pl.position.set(w.x, GF + 1.03, w.z); pl.rotation.set(0, H.yawHouse(Math.PI / 2), Math.PI / 2);
      t.done++;
      if (t.done >= 4) {
        hideBar(); const hh = G.homeHold; if (hh) hh.onLeave = null; letGo();
        G.player.emote && G.player.emote("✨", 1.6);
        payChore("dishes", t.pay, "Sparkly clean dishes!");
        const keep = [...t.plates, t.rack]; setTimeout(() => keep.forEach(drop), 15000);
        task = null; return;
      }
      sfx.yay();
    }
    if (t.done < 4) showBar("Plate " + (t.done + 1) + " of 4: " + "🫧".repeat(n) + " scrub!", [["🧽 Scrub!", scrub]]);
  };
  next();
}
// sweeping: a broom in your hands, crumb piles round the kitchen floor
const PILES = [[0.4, -2.2], [0.35, -0.65], [3.15, -0.75], [3.3, -1.25], [2.2, -2.3]];
function startSweep() {
  const pay = rnd(3, 5);
  const piles = PILES.map(([u, v]) => {
    const g = new THREE.Group();
    for (let k = 0; k < 9; k++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.03 + Math.random() * 0.025, 8, 6), mat([0x8d6e63, 0xa1887f, 0xd7ccc8, 0x6d4c41][k % 4])); c.scale.y = 0.5; c.position.set((Math.random() - 0.5) * 0.3, 0.01, (Math.random() - 0.5) * 0.3); g.add(c); }
    put(g, u, v, GF + 0.005); return { g, u, v, done: false };
  });
  // the broom: a wooden handle and a straw head, in front of the kid
  const broom = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 10), mat(0xa47148)); stick.position.y = 0.58; broom.add(stick);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), mat(0xe9c46a)); head.position.y = 0.06; broom.add(head);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.07), mat(0xe63946)); band.position.y = 0.15; broom.add(band);
  broom.position.set(0.18, 0.02, 0.38); broom.rotation.x = -0.35; G.player.root.add(broom);
  task = { kind: "sweep", pay, piles, broom, t: 0, sweeping: 0 };
  toast("Sweep up the crumbs on the kitchen floor 🧹", { icon: "🧹" });
}
function sweepSpots() {
  const L = [];
  for (const p of task.piles) if (!p.done) { const w = H.toW(p.u, p.v); L.push({ id: "pile" + p.u, x: w.x, z: w.z, icon: "🧹", label: "Sweep it up", act: () => sweepPile(p), r: 0.75 }); }
  return L;
}
function sweepPile(p) {
  const t = task; if (t.sweeping) return;
  t.sweeping = 1.1; t.pile = p; sfx.tap();
  puff(p.u, p.v, GF + 0.05, 0xd7ccc8, 6);
}
function sweepTick(dt) {
  const t = task;
  t.t += dt;
  if (t.broom) { t.broom.rotation.z = t.sweeping > 0 ? Math.sin(t.t * 18) * 0.45 : Math.sin(t.t * 2) * 0.05; }
  if (t.sweeping > 0) {
    t.sweeping -= dt;
    const p = t.pile; if (p) p.g.scale.setScalar(Math.max(0.05, t.sweeping / 1.1));
    if (t.sweeping <= 0 && p) {
      p.done = true; drop(p.g); t.pile = null; t.sweeping = 0;
      const left = t.piles.filter((q) => !q.done).length;
      if (left) toast(left + " more to sweep!", { icon: "🧹", ms: 1600 });
      else { if (t.broom) t.broom.parent && t.broom.parent.remove(t.broom); payChore("sweep", t.pay, "The kitchen floor is spotless!"); task = null; }
    }
  }
}

// ---------------------------------------------------------------- the couch with Dad
const SEG = 4.5;   // seconds per news story
function newsStories() {
  const W = E.WEATHER[S.daily.weather], F = E.WEATHER[S.forecast], hot = S.daily.market.hot, tr = E.TOPICS[S.daily.trend];
  const sell = S.forecast === "hot" ? "Lemonade weather, boss! Make extra cups tomorrow. 🍋" : S.forecast === "rainy" ? "Rain tomorrow: hot cocoa day! ☕" : "Nice day tomorrow. Good for yard sales!";
  return [
    { icon: W.icon, head: "TODAY", text: W.name, dad: S.daily.weather === "hot" ? "Hot one today! People will want lemonade. 🍋" : S.daily.weather === "rainy" ? "Rainy day. Hot cocoa sells on days like this! ☕" : "Nice weather to be out and about!" },
    { icon: F.icon, head: "TOMORROW", text: F.name, dad: sell },
    { icon: E.CATS[hot.cat].icon, head: "WHAT'S HOT", text: E.SHOPS[hot.shop].name + " wants " + E.CATS[hot.cat].name, dad: "If you find " + E.CATS[hot.cat].name.toLowerCase() + " cheap, " + E.SHOPS[hot.shop].name + " pays more today!" },
    { icon: tr.icon, head: "SHINECAM", text: "Everyone loves " + tr.name, dad: "Make a " + tr.name.toLowerCase() + " video and you might get lots of views! 📱" },
    { icon: "⛺", head: "FLEA MARKET", text: E.isWeekend(S.day) ? "Open today!" : "Opens on the weekend", dad: E.isWeekend(S.day) ? "Flea market's open! Lots of buyers there today." : "The flea market is on the weekend. Save something good to sell!" }
  ];
}
let tvCanvas = null, tvTex = null;
function drawTv(t, stories) {
  const w = 512, hh = 288;
  if (!tvCanvas) { tvCanvas = document.createElement("canvas"); tvCanvas.width = w; tvCanvas.height = hh; tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace; }
  const g = tvCanvas.getContext("2d"); if (!g || !g.fillRect) return;
  const k = Math.floor(t / SEG) % stories.length, s = stories[k];
  const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, "#4cc9f0"); gr.addColorStop(1, "#4361ee"); g.fillStyle = gr; g.fillRect(0, 0, w, hh);
  g.fillStyle = "#e63946"; g.fillRect(0, 0, w, 40); g.fillStyle = "#fff"; g.font = "bold 24px 'Trebuchet MS',sans-serif"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText("📺 SUNNY HOLLOW NEWS", 14, 21); g.textAlign = "right"; g.fillText("LIVE", w - 16, 21);
  g.textAlign = "center"; g.font = "110px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif"; g.fillText(s.icon, 120, 150);
  g.fillStyle = "#ffd166"; g.font = "bold 30px 'Trebuchet MS',sans-serif"; g.textAlign = "left"; g.fillText(s.head, 220, 115);
  g.fillStyle = "#fff"; g.font = "bold 30px 'Trebuchet MS',sans-serif";
  const words = s.text.split(" "); let line = "", y = 160;
  for (const wd of words) { if (g.measureText(line + wd).width > 270) { g.fillText(line, 220, y); line = ""; y += 36; } line += wd + " "; }
  g.fillText(line, 220, y);
  // the ticker
  g.fillStyle = "#1d3557"; g.fillRect(0, hh - 40, w, 40); g.fillStyle = "#fff"; g.font = "bold 20px sans-serif"; g.textAlign = "left";
  const tick = stories.map((q) => q.head + ": " + q.text).join("   •   ") + "   •   ";
  const tw = g.measureText(tick).width || 1, x = -((t * 70) % tw);
  g.fillText(tick, x, hh - 20); g.fillText(tick, x + tw, hh - 20);
  tvTex.needsUpdate = true;
}
export function sitWithDad() {
  if (task) return;
  const P = parents(), dad = P.dad;
  const stories = newsStories();
  task = { kind: "couch", t: 0, seg: -1, stories, camYaw: G.camYaw };
  // seated on the left cushion (Dad has the middle), facing the TV on the right wall
  holdAt(1.95, 0.88, Math.PI / 2, "seated", GF + 0.06, () => { if (task && task.kind === "couch") endTask(); });
  // the camera over your shoulders: behind the sofa, looking at the TV
  const c = H.toW(2.9, 1.25), back = H.toW(-1, 0), o = H.toW(0, 0);
  G.camYaw = Math.atan2(back.x - o.x, back.z - o.z);
  G.camFocus = { x: c.x, z: c.z, y: GF + 0.7, dist: 4.4, pitch: 0.42 };
  if (H.HOME.tv) { drawTv(0, stories); if (tvTex) { H.HOME.tv.material.map = tvTex; H.HOME.tv.material.needsUpdate = true; } }
  dad && dad.emote && dad.emote("😄", 1.6);
  say(dad, "Hey, buddy! Come watch the news with me. 📺", 2.8);
  sticker("couchnews");
  couchBar();
}
function couchBar() {
  showBar("Watching Sunny Hollow News with Dad 📺", [
    ["🍿 Share popcorn", popcorn], ["✋ High five", () => { const d = parents().dad; d && d.emote && d.emote("✋", 1.4); G.player.emote && G.player.emote("✋", 1.4); sfx.yay(); }],
    ["📋 The news", () => { G.tvNews && G.tvNews(); }, ""], ["🚶 Get up", () => { letGo(); }, ""]
  ]);
}
function popcorn() {
  const t = task; if (!t || t.kind !== "couch") return;
  if (!t.pop) {
    const g = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.09, 0.1, 20, 1, true), mat(0xe63946, { side: THREE.DoubleSide })); bowl.position.y = 0.05; g.add(bowl);
    for (let k = 0; k < 14; k++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(k % 4 ? 0xfff8e1 : 0xffe082)); p.position.set((Math.random() - 0.5) * 0.2, 0.09 + Math.random() * 0.04, (Math.random() - 0.5) * 0.2); g.add(p); }
    t.pop = put(g, 3.15, 1.25, GF + 0.46);
  }
  sfx.tap();
  G.player.emote && G.player.emote("🍿", 1.8);
  const d = parents().dad; setTimeout(() => { d && d.emote && d.emote("🍿", 1.8); }, 700);
}
function couchTick(dt) {
  const t = task;
  t.t += dt;
  if (Math.floor(t.t * 8) !== Math.floor((t.t - dt) * 8)) drawTv(t.t, t.stories);
  const seg = Math.floor(t.t / SEG) % t.stories.length;
  if (seg !== t.seg && t.t > 2.5) { t.seg = seg; say(parents().dad, t.stories[seg].dad, 3.6); }
}
function endCouch(t) {
  if (H.HOME.tv && H.HOME.tvTex0) { H.HOME.tv.material.map = H.HOME.tvTex0; H.HOME.tv.material.needsUpdate = true; }
  G.camFocus = null; if (t.camYaw !== undefined) G.camYaw = t.camYaw;
  if (t.pop) { const p = t.pop; setTimeout(() => drop(p), 8000); }
}

// ---------------------------------------------------------------- the frame + the spots + stopping
function endTask() {
  const t = task; if (!t) return;
  task = null; hideBar();
  if (G.homeHold) { G.homeHold.onLeave = null; letGo(); }
  if (t.kind === "couch") endCouch(t);
  if (t.kind === "cook") { dropCrate(t); for (const b of t.bits || []) drop(b); drop(t.food); momBack(); }
  if (t.kind === "dishes") { for (const p of t.plates) drop(p); drop(t.rack); }
  if (t.kind === "sweep") { for (const p of t.piles) drop(p.g); if (t.broom) t.broom.parent && t.broom.parent.remove(t.broom); }
  fridge(0);
}
export const homeTask = () => task;
// called every frame (main.js)
export function updateHomeLife(dt) {
  if (H.HOME.fridge) H.HOME.fridge.update(dt);
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]; p.t += dt;
    p.m.position.y += p.vy * dt; p.m.position.x += p.vx * dt; p.m.position.z += p.vz * dt; p.m.material.opacity = Math.max(0, 0.85 * (1 - p.t / 1.1));
    if (p.t > 1.1) { drop(p.m); p.m.material.dispose(); puffs.splice(i, 1); }
  }
  // held at a spot under a panel too (the fridge's snack list, the news panel from the sofa): main.js only walks the kid
  // when no panel is up, so put them there here as well
  const hh = G.homeHold;
  if (hh && G.home && !G.evening && G.player) {
    const w = H.toW(hh.u, hh.v); G.pos.x = w.x; G.pos.z = w.z; G.yaw = H.yawHouse(hh.yaw); G.home.y = hh.y;
    G.player.root.position.set(w.x, (G.player.root.userData.lift || 0) + hh.y, w.z); G.player.root.rotation.y = G.yaw;
  }
  if (!task) return;
  // dinner time or out of the door: stop whatever it was (a half-done chore comes back tomorrow)
  if (!G.home || G.evening) { endTask(); return; }
  if (task.kind === "fridge" && task.panel && task.panel.closed && !task.eating) { endTask(); return; }
  if (task.kind === "couch") couchTick(dt);
  if (task.kind === "sweep") sweepTick(dt);
  if (task && task.kind === "cook" && task.stir) {
    const s = task.stir; s.x += s.dir * s.speed * dt;
    if (s.x > 1) { s.x = 1; s.dir = -1; } else if (s.x < 0) { s.x = 0; s.dir = 1; }
    if (s.needle && s.needle.style) s.needle.style.left = (s.x * 100).toFixed(1) + "%";
  }
}
// the things to tap in the house while a task is on (main.js merges them; null = the normal spots)
export function homeLifeSpots() {
  if (!task || task.kind === "fridge" || task.kind === "couch") return task ? [] : null;
  if (G.homeHold || (G.home && G.home.zone !== "g")) return [];
  if (task.kind === "cook") return cookSpots();
  if (task.kind === "dishes") return dishSpots();
  if (task.kind === "sweep") return sweepSpots();
  return null;
}
G.homeLife = { openFridge, cookWithMom, choresMenu, sitWithDad, endTask: () => endTask() };   // (the boot check)
