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
import { rhythmGame, memoryHost, memoryView } from "./evegames.js";
import * as E_ECON from "./econ.js";

export const DINNER = 19;   // 7 pm
const { GF, UF } = H.HOME;
G.scenePlaced = new Set();   // actors a scene is placing (friends.js / cousin.js leave them alone)

const kidAt = (u, v, yawH, y, pose) => {
  const w = H.toW(u, v), yaw = H.houseYaw(yawH);
  G.pose = pose; G.poseKeep = true;
  G.scenePlace = (p) => { G.pos.x = w.x; G.pos.z = w.z; G.yaw = yaw; p.root.position.set(w.x, y, w.z); p.root.rotation.y = yaw; if (p.body) p.body.rotation.x = 0; };
};
// (the pose is remembered even on a stand-in, so the real body takes it up when it lands: actors.js attachBody)
const holdOn = (a, k) => { if (!a) return; a.holding = k; if (a.hold) a.hold(k && a.has && a.has(k) ? k : null); };
const cousin = () => (G.cousinActor ? G.cousinActor() : null);
const ev = () => G.evening;

// ---------------------------------------------------------------- 7 pm: dinner time, head home
// "in" = inside the house, "yard" = at home outside (the front yard, the driveway, the treehouse out back), "out" = in town
export function whereAmI() {
  if (G.home) return "in";
  if (G.tree) return "yard";
  const d = H.homeDoorPos();
  return Math.hypot(d.x - G.pos.x, d.z - G.pos.z) < 16 ? "yard" : "out";
}
export function startEvening() {
  if (G.evening) return;
  // what Grandma Lou says depends on where you are (user, 2026-12-10: she said "head home" while you were inside)
  const where = whereAmI();
  G.evening = { step: "walk", t: 0, extras: [] };
  G.closeAllForEvening && G.closeAllForEvening();
  if (where === "in") toast("Dinner time! Come to the table. 🍝", { icon: "🍝", say: true, key: "dinner_home", ms: 4000 });
  else if (where === "yard") toast("Dinner time! Come on inside. 🍝", { icon: "🏠", say: true, key: "dinner_yard", ms: 4000 });
  else toast("Dinner time! Mom's calling you home. 🍝", { icon: "🏠", say: true, key: "dinner", ms: 4000 });
  if (G.home) return dinner();
  const d = H.homeDoorPos();
  G.guide = { x: d.x, z: d.z, id: "home", label: "Home" };
  // in the golf cart: you drive it home yourself (the arrow and the glowing trail show the way); on foot: walk home
  if (G.driving) { G.auto = null; toast("Drive the cart home! Follow the glowing arrows. 🛺", { icon: "🛺", ms: 3500 }); }
  else G.auto = G.roadPath ? G.roadPath(G.pos, d) : [d];
}
export function updateEvening(dt) {
  const E = ev(); if (!E) return;
  E.t += dt;
  if (E.step === "walk") {
    const d = H.homeDoorPos();
    if (G.home) return dinner();
    const near = Math.hypot(d.x - G.pos.x, d.z - G.pos.z);
    // driving: pull up near the house (the driveway or the front path, slowed down) and the cart parks itself;
    // you get longer to drive home than to walk (90 s) before Mom fetches you
    if (G.driving && ((near < 9 && Math.abs(G.vel || 0) < 2.5) || E.t > 90)) {
      G.auto = null; G.guide = null;
      G.parkCartHome && G.parkCartHome();
      H.walkIn(G);
    } else if (!G.driving && (near < 2.2 || E.t > 30)) {   // at the door (or it's taking too long: Mom fetches you)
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
  for (const k of ["mom", "dad"]) if (P[k]) { P[k].scripted = true; P[k].root.visible = true; G.scenePlaced.add(P[k]); }
  if (P.mom) { H.seatActor(P.mom, 0); holdOn(P.mom, "seated"); }
  if (P.dad) { H.seatActor(P.dad, 1); holdOn(P.dad, "seated"); }
  // the cousin takes the third chair (also if her body only lands after dinner has started)
  const seatCousin = () => {
    const c = cousin();
    if (!c || G.scenePlaced.has(c) || c.root.visible === false || !S.cousin || !S.cousin.arrived) return;
    G.scenePlaced.add(c); H.seatActor(c, 2); holdOn(c, "seated");
    if (eaters && !eaters.includes(c)) eaters.push(c);
  };
  let eaters = null;
  seatCousin();
  const c = cousin();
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
  // 2026-12-12 (user): "the dinner scene needs to be interactive: showing us at the table, bubbles near the person
  // speaking to us, then it comes to us, we select our answer for a brief dialogue. The family should all be seated at
  // the table eating and drinking." The camera looks at the table; each line is a speech bubble over whoever says it;
  // your turn = 2-3 answers in a small bar at the bottom (the table stays in view); your answer pops up over your head.
  G.view = H.roomShot(-0.35, 0.55, GF + 1.75, 1.6, -1.1, GF + 0.78, 56);   // (at the table's height, as if you'd pulled up a chair)
  speak("Supper's on the table, sugar!", "dinnertable");
  const me = G.player, mom = P.mom, dad = P.dad;
  const DR = E_ECON.DREAMS || {}, dream = S.dream && DR[S.dream] ? DR[S.dream].name : null;
  const script = [
    { who: mom, say: made > 0 ? `How was business today? You made $${made}! 🎉` : "How was your day, sweetie? ☀️",
      you: [["It was awesome! 🍋", { who: mom, say: "That's my little hustler! 😄" }],
        ["Kinda tiring... 😅", { who: mom, say: "Hard work pays off. Eat up! 🍝" }],
        ["I saved most of it! 🐷", { who: dad, say: "Smart! Pay yourself first. 💪" }]] },
    { who: dad, say: "Pass the garlic bread, boss! 🍞",
      you: [["Here you go, Dad! 🍞", { who: dad, say: "Thanks, boss! 😋" }],
        ["Only if you say please! 😜", { who: dad, say: "Pleeease? 😂" }]] },
    cz ? { who: "cz", say: "This spaghetti is SO good! 😋",
      you: [["Mom's the best cook! 👩‍🍳", { who: mom, say: "Aww, thank you, baby! ❤️" }],
        ["Race you to finish! 🏁", { who: "cz", say: "You're ON! 😆" }]] }
      : { who: mom, say: "Eat your veggies, sweetheart! 🥦",
        you: [["Okay, Mom! 🥦", { who: mom, say: "That's my baby! 💛" }],
          ["Do I have to? 🙈", { who: dad, say: "Yes! Veggies = muscles! 💪" }]] },
    { who: dad, say: "So what are you saving up for?",
      you: [[dream ? `My ${dream}! 🌟` : "Something BIG! 🌟", { who: dad, say: "Keep saving and you'll get there! 🙌" }],
        ["Something for Grandma Lou 💝", { who: mom, say: "That is SO sweet of you. 🥹" }],
        ["Not sure yet 🤔", { who: mom, say: "Saving now means choices later! 🐷" }]] }
  ];
  const bar = dinnerBar();
  E.bar = bar;
  // everyone eats and drinks: a bite or a sip every few seconds, out of step
  eaters = [mom, dad, cz ? c : null, me].filter(Boolean);
  const munch = setInterval(() => {
    if (ev() !== E || E.step !== "dinner") return clearInterval(munch);
    const a = eaters[Math.floor(Math.random() * eaters.length)];
    if (a && typeof a.arms === "function") a.arms("drink_stand", 1.25, 0.9, 4.2);   // (a stand-in's a.arms is its arm parts)
    seatCousin();
    if (a && a.emote && Math.random() < 0.3) a.emote(["😋", "🍝", "🥛"][Math.floor(Math.random() * 3)], 1.2);
  }, 1300);
  let k = 0;
  const W = (w) => (w === "cz" ? cousin() : w);   // (the cousin, looked up when she speaks)
  const live = () => ev() === E && E.step === "dinner";
  const next = () => {
    if (!live()) return;
    const L = script[k++];
    if (!L) {
      bar.show(null, [["Yum! All done 😋", () => { bar.close(); G.camFocus = null; G.view = null; afterDinner(); }]]);
      return;
    }
    bubble(W(L.who), L.say, 2.8);
    bar.show(nameOf(W(L.who), mom, dad, cousin(), cz) + ": " + L.say, null);
    setTimeout(() => {
      if (!live()) return;
      bar.show("Your turn! What do you say?", L.you.map(([txt, reply]) => [txt, () => {
        bubble(me, txt, 2.4); bar.show(null, null);
        setTimeout(() => {
          if (!live()) return;
          bubble(W(reply.who), reply.say, 2.4); bar.show(nameOf(W(reply.who), mom, dad, cousin(), cz) + ": " + reply.say, null);
          setTimeout(next, 2500);
        }, 1500);
      }]));
    }, 2400);
  };
  E.dinnerNext = next;   // (the boot check)
  setTimeout(next, 2600);   // (after the "Dinner time!" toast, which sits where the bar goes)
}
const nameOf = (a, mom, dad, c, cz) => (a === mom ? "Mom" : a === dad ? "Dad" : a === c ? cz : "");

// A speech bubble over someone's head: white rounded box, the words in it, a little tail. Gone after `secs`.
function bubble(a, text, secs = 2.6) {
  if (!a || !a.root) return;
  if (a.bubble && a.bubble.parent) a.bubble.parent.remove(a.bubble);
  a.bubble = null;
  const c = document.createElement("canvas"), x = c.getContext("2d"), F = 40;
  if (!x) return;
  x.font = `bold ${F}px system-ui, sans-serif`;
  const words = text.split(" "), lines = [];
  let ln = "";
  for (const w of words) { const t = ln ? ln + " " + w : w; if (x.measureText(t).width > 520 && ln) { lines.push(ln); ln = w; } else ln = t; }
  lines.push(ln);
  const tw = Math.max(...lines.map((l) => x.measureText(l).width || l.length * 20));
  c.width = Math.ceil(tw + 60); c.height = lines.length * (F + 10) + 60;
  x.font = `bold ${F}px system-ui, sans-serif`;
  const r = 28, w = c.width, hh = c.height - 22;
  x.fillStyle = "#ffffff"; x.strokeStyle = "#2b2d42"; x.lineWidth = 5;
  x.beginPath(); x.moveTo(r, 3); x.arcTo(w - 3, 3, w - 3, hh, r); x.arcTo(w - 3, hh, 3, hh, r);
  x.lineTo(w / 2 + 18, hh); x.lineTo(w / 2, c.height - 3); x.lineTo(w / 2 - 18, hh);
  x.arcTo(3, hh, 3, 3, r); x.arcTo(3, 3, w - 3, 3, r); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = "#2b2d42"; x.textAlign = "center"; x.textBaseline = "middle";
  lines.forEach((l, i) => x.fillText(l, w / 2, 30 + (F + 10) * i + F / 2));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  // (in the actor's parent, not on the body: a Meshy body's root is scaled, which would blow the bubble up and lift it
  // far over their head; seated people don't move, so a fixed spot over their head is fine)
  const k = 0.0034; sp.scale.set(c.width * k, c.height * k, 1);
  const host = a.root.parent || a.root, top = a.holding === "seated" || (a === G.player && G.pose === "seated") ? 1.45 : 1.95;
  sp.position.set(a.root.position.x, a.root.position.y + top + c.height * k / 2, a.root.position.z); sp.renderOrder = 10;
  host.add(sp); a.bubble = sp;
  setTimeout(() => { if (a.bubble === sp) a.bubble = null; host.remove(sp); tex.dispose(); sp.material.dispose(); }, secs * 1000);
}
G.sayBubble = bubble;   // (the boot check)
// The dinner bar: one line of what's being said, and your answers, docked at the bottom so the table stays in view.
function dinnerBar() {
  const el = h("div", { class: "dinnerbar" }), line = h("div", { class: "dline" }), row = h("div", { class: "row wrap dchoices" });
  el.append(line, row);
  el.style.display = "none";
  document.getElementById("overlays").append(el);
  return {
    el,
    show(text, choices) {
      line.textContent = text || ""; line.style.display = text ? "" : "none";
      row.innerHTML = "";
      for (const [t, fn] of choices || []) row.append(btn(t, () => { sfx.tap(); fn(); }, { cls: "go" }));
      el.style.display = text || (choices && choices.length) ? "" : "none";
    },
    close() { el.remove(); }
  };
}

// ---------------------------------------------------------------- after dinner: you choose (2026-12-10, user: "we should
// have the option to not play with our cousin after dinner")
const hasCousin = () => !!(S.cousin && S.cousin.arrived && cousin());
function afterDinner(done = {}) {
  const E = ev(); if (!E) return;
  E.step = "choose";
  const cz = hasCousin() ? cousinName() : null;
  const p = panel({ title: "What now?", icon: "🌙", noClose: true });
  p.body.append(h("p", { class: "center" }, "A little family time before bed. What do you want to do?"));
  const row = h("div", { class: "row wrap" });
  if (!done.dance) row.append(btn("Family dance party", () => { p.close(true); familyDance(); }, { icon: "💃", cls: "go" }));
  if (cz && !done.play) row.append(btn("Play a game with " + cz, () => { p.close(true); playTime(); }, { icon: "🎲", cls: "go" }));
  row.append(btn("Go to bed", () => {
    p.close(true);
    if (cz && !done.play) toast(`${cz}: "Okay! Maybe tomorrow! 😊"`, { icon: "🛏️" });
    bedtime();
  }, { icon: "🛏️" }));
  p.body.append(row);
}

// ---------------------------------------------------------------- dance party
// kind: "family" (the living room after dinner) | "cousin" | "friends" (out in town, round you)
// 2026-12-10 (user: "needs to be interactive"): a rhythm game (evegames.js). Each arrow you hit = your kid does that
// lane's move; a streak gets everyone cheering; your crew changes moves with the music.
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
  sticker("dance"); sfx.yay();
  // 2026-12-12 (user: "the dancing should be shown and not covered by the dance button game"): the camera frames the
  // whole ring from a little higher and further back, and the dance pad is a slim bar at the bottom
  // (aimed a little below the floor so the dancers sit in the top half of the screen, above the pad)
  if (inHouse) G.view = H.roomShot(1.05, -0.35, GF + 1.7, -1.1, 1.15, GF + 0.62, 74);
  else G.camFocus = { x: ctr.x, z: ctr.z, y: -1.4, dist: 9.5, pitch: 0.8 };
  const who = kind === "family" ? "Family dance party!" : kind === "friends" ? "Dance with your friends!" : "Dance with " + cousinName() + "!";
  speak("Now let's see them moves, baby!", "danceparty");
  const restore = () => {
    for (const s of saved) { G.scenePlaced.delete(s.a); s.a.scripted = s.scripted; s.a.root.position.copy(s.p); s.a.root.rotation.y = s.r; holdOn(s.a, null); }
    G.pose = null; G.poseKeep = false; G.scenePlace = null; G.camFocus = null; G.view = null;
  };
  let hits = 0;
  const game = rhythmGame({
    title: who, icon: "💃",
    onHit: (lane) => {
      G.pose = DANCES[lane % DANCES.length];
      // the crew switch it up every few hits, and someone reacts
      if (++hits % 3 === 0 && crew.length) { const a = crew[Math.floor(Math.random() * crew.length)]; holdOn(a, pickDance()); }
    },
    onStreak: (k) => { for (const a of crew) a.emote && a.emote(k >= 10 ? "🔥" : "👏", 1.4); if (k >= 10) G.pose = "dance_hiphop"; },
    onMiss: () => { const a = crew[Math.floor(Math.random() * crew.length)]; a && a.emote && Math.random() < 0.4 && a.emote("😄", 1.1); },
    done: (p, st) => {
      for (const a of crew) a.emote && a.emote(st.stars === 3 ? "🤩" : "👏", 2);
      const row = h("div", { class: "row wrap" });
      row.append(btn("Dance again", () => { p.close(true); if (inHouse) danceParty("family"); else { restore(); danceParty(kind, then); } }, { icon: "🔁" }));
      if (inHouse) {
        if (hasCousin()) row.append(btn("Play a game with " + cousinName(), () => { p.close(true); playTime(); }, { icon: "🎲", cls: "go" }));
        row.append(btn("Go to bed", () => { p.close(true); if (hasCousin()) toast(`${cousinName()}: "Okay! Maybe tomorrow! 😊"`, { icon: "🛏️" }); bedtime(); }, { icon: "🛏️", cls: hasCousin() ? "" : "go" }));
      } else row.append(btn("That was fun!", () => { p.close(true); restore(); then && then(); }, { icon: "👍", cls: "go" }));
      p.body.append(row);
    }
  });
  if (ev()) ev().game = game;
  return game;
}
function familyDance() { ev().step = "dance"; danceParty("family"); }

// ---------------------------------------------------------------- play time upstairs (with your cousin)
// 2026-12-10 (user: "needs to be interactive"): Money Match, a memory game on the rug (evegames.js). You take turns;
// your cousin plays her own (or your real cousin plays on their screen: coop.js sends the board).
function playTime() {
  const E = ev(); E.step = "play";
  if (E.game && E.game.stop) E.game.stop();
  if (G.home) { G.home.zone = "u"; G.home.y = UF; }
  const c = cousin();
  // the parents go back to their evening spots
  const P = H.familyParents(); for (const k in P) { holdOn(P[k], null); G.scenePlaced.delete(P[k]); } H.parentsHome();
  // the cards laid out on the rug, the two of you kneeling either side
  const grp = H.houseGroup(), g = new THREE.Group(), w = H.toW(0.6, 0.5);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.55), new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 0.7 }));
  board.position.set(w.x, UF + 0.02, w.z); board.rotation.y = H.houseYaw(0); g.add(board);
  if (grp) { grp.add(g); E.extras.push(g); }
  kidAt(0.6 - 0.75, 0.5, Math.PI / 2, UF, "kneel");
  if (c) { G.scenePlaced.add(c); H.placeActor(c, 0.6 + 0.75, 0.5, -Math.PI / 2, UF); holdOn(c, "kneel"); }
  speak("Y'all play a little game, then it's off to bed!", "playtime");
  const cz = cousinName();
  const p = panel({ title: "Money Match with " + cz, icon: "🎲", noClose: true });
  p.body.append(h("p", { class: "center fine" }, "Take turns flipping two cards. Find a pair and you go again!"));
  const box = h("div"); p.body.append(box);
  const render = memoryView(box, 0, (i) => M.flip(i, 0));
  const real = () => !!(G.netGuestName && G.netGuestName());
  const M = memoryHost({
    names: [S.name || "You", real() ? G.netGuestName() : cz], real,
    render, push: (st) => G.coopSendBoard && G.coopSendBoard(st),
    onPair: (who) => { if (who === 1) { c && c.emote && c.emote("😄", 1.5); } else { c && c.emote && c.emote("😮", 1.5); sfx.coin && sfx.coin(); } },
    onMiss: (who) => { if (who === 0 && c && c.emote && Math.random() < 0.5) c.emote("🤭", 1.2); },
    onDone: (st) => {
      const won = st.score[0] > st.score[1], tie = st.score[0] === st.score[1];
      if (won || tie) confetti(30);
      c && c.emote && c.emote(won ? "👏" : tie ? "🤝" : "🎉", 2);
      p.body.append(h("div", { class: "row wrap" },
        btn("Play again", () => { p.close(true); g.parent && g.parent.remove(g); playTime(); }, { icon: "🔁" }),
        btn("Time for bed", () => { p.close(true); g.visible = false; bedtime(); }, { icon: "🛏️", cls: "go" })));
    }
  });
  p.body.append(h("div", { class: "row wrap" }, btn("Stop and go to bed", () => { M.stopped = true; p.close(true); g.visible = false; bedtime(); }, { icon: "🛏️" })));
  E.game = { stop: () => { M.stopped = true; p.close(true); }, memory: M };
  M.start();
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
  if (E.game && E.game.stop) { E.game.stop(); E.game = null; }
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
  if (E.bar) E.bar.close();
  G.camFocus = null; G.view = null;
  G.evening = null;
}
// (the boot check walks the evening without clicking)
// your real cousin tapped a card on their screen (coop.js)
G.eveFlip = (i) => { const E = ev(); if (E && E.game && E.game.memory) E.game.memory.flip(i, 1); };
export const _steps = { dinner, afterDinner, familyDance, playTime, bedtime, endEvening };
