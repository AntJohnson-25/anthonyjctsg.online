// 2026-12-10 (user): "add friends, where joint business ventures are introduced." Three kids hang out around town
// each day (the park, the pool, the skate ramp, the fountain, the garden; never wearing the player's own body). Walk up
// and tap 👋 to hang out: pick a business to run together today. Both chip in; what the business makes today is split
// the way you agreed at bedtime (state.js endDay). Chip in more = keep a bigger share: that's what owning more means.
import { navStep } from "./nav.js";
import * as E from "./econ.js";
import { S, save, spend, sticker, tip, venture } from "./state.js";
import { makeActor } from "./actors.js";
import { partnerPlan } from "./hustles/fieldjobs.js";
import { house } from "./town.js";
import { panel, h, btn, coin, toast, confetti } from "./ui.js";
import { sfx } from "./audio.js";
import { G } from "./ctx.js";
import { avoid } from "./solid.js";
import { bodiesInUse, baseBody } from "./actors.js";

export const friendsHere = [];   // [{ f, a, x, z, where }]
G.friendRoots = () => friendsHere.map((o) => o.a.root);   // select.js hides them while the line-up is on the lawn

// Today's three friends and where they hang out (the same all day; a new mix every day).
export function placeFriends() {
  for (const o of friendsHere) G.scene.remove(o.a.root);
  friendsHere.length = 0;
  const mine = (S.hero || "") + "_t";
  // nobody on the map twice (2026-12-10): not your body, not your cousin's
  const used = bodiesInUse(); used.add(baseBody(mine));
  const pool = E.FRIENDS.filter((f) => !used.has(baseBody(f.body)));
  let seed = S.day * 7919 + S.name.length * 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots = E.HANGOUTS.slice().sort(() => rnd() - 0.5);
  // (2026-12-10: five friends now, three out each day: who is out changes day to day)
  pool.sort(() => rnd() - 0.5).slice(0, 3).forEach((f, i) => {
    const sp = spots[i], a = makeActor({ body: f.body, kid: true });
    a.root.position.set(sp.x, 0, sp.z); a.root.rotation.y = rnd() * 6.28;
    G.scene.add(a.root);
    friendsHere.push({ f, a, x: sp.x, z: sp.z, where: sp.where, waved: false, me: {} });
  });
  trail.length = 0;
}
// ---------------------------------------------------------------- today's partner comes along and works with you
// 2026-12-10 (user, play test): "the friend doesn't follow us, and they need to work alongside us." Once you team up,
// your partner leaves their hangout and walks with you: along the path you walked (a breadcrumb trail, so they never cut
// through a house), a step behind. At work they take their own spot: behind the lemonade counter next to you, a side of
// the car to scrub, a rose bush to weed (fieldjobs.js partnerPlan), at your yard-sale table, dancing in your video.
const trail = [];
let lastAt = null;
const isPartner = (o) => { const v = venture(); return !!(v && v.friend === o.f.id); };
// a point `back` metres behind the kid along the path they walked
function behind(back) {
  let need = back, px = G.pos.x, pz = G.pos.z;
  for (let i = trail.length - 1; i >= 0; i--) {
    const t = trail[i], d = Math.hypot(t.x - px, t.z - pz);
    if (d >= need) { const k = need / d; return { x: px + (t.x - px) * k, z: pz + (t.z - pz) * k }; }
    need -= d; px = t.x; pz = t.z;
  }
  return { x: px, z: pz };
}
// beside the kid, a step to their left, facing the way they face
const beside = (k = 1.15) => ({ x: G.pos.x + Math.cos(G.yaw) * k - Math.sin(G.yaw) * 0.3, z: G.pos.z - Math.sin(G.yaw) * k - Math.cos(G.yaw) * 0.3 });
const FILM = [{ x: 0, z: 3 }, { x: 53, z: 33 }];
function partnerGoal(o) {
  const v = venture(), me = o.me;
  if (G.filming && G.filming.buddy === o) return filmSpot();
  // lemonade: behind the counter, next to the kid, serving (same arms as the kid's)
  if (G.stand && v.kind === "lemonade") {
    const c = G.stand.counter;
    return { x: G.stand.x + 0.95, z: G.stand.z - c.dir * 0.05, face: { x: G.stand.x + 0.95, z: c.z + c.dir * 3 }, hold: "bartend" };
  }
  if (G.job) { const p = partnerPlan(G.job, me, o.f.name, o.a); if (p && !p.beside) return p; if (p) return { ...beside(), face: null, carry: p.carry, side: true }; }
  // the yard sale team: at your front door, calling buyers over from the street
  if (v.kind === "sale") {
    const hs = house("home");
    if (Math.hypot(hs.fx - G.pos.x, hs.fz - G.pos.z) < 4) {
      const ox = hs.fx - hs.x, oz = hs.fz - hs.z, ol = Math.hypot(ox, oz) || 1;
      const at = { x: hs.fx + oz / ol * 1.6 + ox / ol * 0.8, z: hs.fz - ox / ol * 1.6 + oz / ol * 0.8 };
      return { ...at, face: { x: at.x + ox / ol * 5, z: at.z + oz / ol * 5 }, work: (dt) => { me.call = (me.call || 0) + dt; if (me.call > 6) { me.call = 0; o.a.emote("🏷️", 1.6); } } };
    }
  }
  // filming together: dancing next to the kid at a film spot
  if (v.kind === "shine" && FILM.some((f) => Math.hypot(f.x - G.pos.x, f.z - G.pos.z) < 4)) return { ...beside(1.3), face: { x: G.pos.x + Math.sin(G.yaw) * 4, z: G.pos.z + Math.cos(G.yaw) * 4 }, hold: "dance_hiphop" };
  return null;
}
// 2026-12-10 round 3 (user): "cellphone not visible when recording with a friend." Filming with a buddy (your partner or
// your cousin): they dance a couple of steps in front of you, you hold the phone up (influencer.js startFilmScene).
export function filmSpot() {
  const f = G.filming, k = 2.3;
  const at = { x: G.pos.x + Math.sin(G.yaw) * k, z: G.pos.z + Math.cos(G.yaw) * k };
  return { ...at, face: { x: G.pos.x, z: G.pos.z }, hold: f.dance };
}
// record where the kid walks (not while up the treehouse ladder, in the house or driving): followers walk this path
function recordTrail() {
  const here = { x: G.pos.x, z: G.pos.z };
  if (!G.tree && !G.home && !G.driving) {
    const l = trail[trail.length - 1];
    if (!l || Math.hypot(l.x - here.x, l.z - here.z) > 0.3) { trail.push(here); if (trail.length > 400) trail.shift(); }
  }
}
// The partner and (round 3) the cousin walk with the kid: goalFn(o) = a work spot or null (then a step behind on the path)
const POOLSIDE = { x: 37.6, z: -35.4 };   // swimming: wait at the pool side (life.js)
export function followStep(o, dt, goalFn = partnerGoal, back = 1.7) { return updatePartner(o, dt, goalFn, back); }
function updatePartner(o, dt, goalFn = partnerGoal, back = 1.7) {
  const a = o.a, p = a.root.position;
  const here = { x: G.pos.x, z: G.pos.z };
  // the kid jumped (a ride, a new day, the map's quick travel): catch up by appearing just behind them
  const far = Math.hypot(p.x - G.pos.x, p.z - G.pos.z);
  if (far > 22 && !G.tree && !G.home) { trail.length = 0; trail.push(here); const b = { x: G.pos.x - Math.sin(G.yaw) * 1.8, z: G.pos.z - Math.cos(G.yaw) * 1.8 }; p.set(b.x, 0, b.z); }
  const away = G.tree || G.home || G.swim;   // up the treehouse / in the house / in the pool: wait outside where the kid went in
  const goal = away ? null : goalFn(o);
  // up the treehouse: wait at the foot of the ladder (the last place the kid walked); driving: stay put, catch up after
  let to = goal || (G.swim ? POOLSIDE : away ? trail[trail.length - 1] : G.driving ? null : behind(back));
  let speed = 0;
  if (to) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    // close the gap: faster when far behind, and settle once there
    const settle = goal && !goal.side ? 0.2 : 0.35;   // (0.2: a nudge from someone beside them still counts as there)
    if (d > settle) {
      const want = Math.min(4.2, d * 2.2 + 0.4), st = Math.min(d, want * dt);
      // heading for a work spot (a rose bush, a side of the car, the shelf): the smart route round the house, the
      // car, the fence (nav.js, from Run It Up), and walls are solid; on your trail they walk where you walked
      const routed = goal && !goal.side ? navStep(o, p, to) : to, rx = routed.x - p.x, rz = routed.z - p.z, rd = Math.hypot(rx, rz) || 1;
      p.x += rx / rd * Math.min(rd, st); p.z += rz / rd * Math.min(rd, st); speed = want;
      if (!G.driving) avoid(p, 0.33, a.root, { statics: !!(goal && !goal.side && !goal.through), pets: false });   // round people, animals, carts, the truck
      a.root.rotation.y = turnTo(a.root.rotation.y, Math.atan2(rx, rz), dt * 10);
    }
  }
  const arrived = goal && speed === 0;
  if (speed === 0) {
    const f = goal && goal.face ? goal.face : { x: G.pos.x, z: G.pos.z };
    if (!(goal && goal.side)) a.root.rotation.y = turnTo(a.root.rotation.y, Math.atan2(f.x - p.x, f.z - p.z), dt * 6);
    else a.root.rotation.y = turnTo(a.root.rotation.y, G.yaw, dt * 6);
  }
  // what their hands are doing
  const hold = arrived && goal.hold ? goal.hold : null;
  if (a.hold && hold !== o.holding) { o.holding = hold; a.hold(hold && a.has && a.has(hold) ? hold : null); }
  const carry = !!(goal && goal.carry);
  if (a.carry && carry !== o.carrying) { o.carrying = carry; a.carry(carry ? { idle: "box_idle", walk: "box_walk", speed: 1.8 } : null); }
  if (arrived && goal.work) goal.work(dt);
  o.x = p.x; o.z = p.z;
  a.update(dt, hold ? 0 : speed);
}
const turnTo = (cur, want, k) => { const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)); return cur + d * Math.min(1, k); };

export function updateFriends(dt) {
  recordTrail();
  for (const o of friendsHere) {
    if (G.scenePlaced && G.scenePlaced.has(o.a)) { o.a.update(dt, 0); continue; }   // a dance party has them (evening.js)
    if (isPartner(o)) { updatePartner(o, dt); continue; }
    const dx = G.pos.x - o.x, dz = G.pos.z - o.z, d2 = dx * dx + dz * dz;
    if (d2 < 49) o.a.root.rotation.y = Math.atan2(dx, dz);
    if (d2 < 16 && !o.waved) { o.waved = true; o.a.emote("👋", 1.8); }
    if (d2 > 144) o.waved = false;
    o.a.update(dt, 0);
  }
}
// today's partner if they're with you (within 8 m), else null
export const partnerNear = () => friendsHere.find((o) => isPartner(o) && Math.hypot(o.a.root.position.x - G.pos.x, o.a.root.position.z - G.pos.z) < 8) || null;
G.partnerNear = partnerNear;
// round 3: friends near you (dance time), as actors
G.friendsNear = (r = 10) => friendsHere.filter((o) => Math.hypot(o.a.root.position.x - G.pos.x, o.a.root.position.z - G.pos.z) < r).map((o) => o.a);
// For the map + the guide arrow.
export const friendSpot = (id) => { const o = friendsHere.find((q) => q.f.id === id); return o ? { x: o.x, z: o.z + 1.2, label: o.f.name } : null; };
// The 👋 spots main.js lists among the things you can use.
// (not today's partner: they're always next to you, so their 👋 would take over the action button)
export function friendSpots() { return friendsHere.filter((o) => !isPartner(o)).map((o) => ({ id: "friend_" + o.f.id, x: o.x, z: o.z, icon: "👋", label: "Hang out with " + o.f.name, act: () => openFriend(o), r: 2.4 })); }

const HELLO = {
  lemonade: ["I'm SO thirsty. Wanna sell lemonade?", "My grandma has the best lemonade recipe!"],
  cars: ["I can wash a car in five minutes flat!", "Neighbors keep asking me to help out."],
  videos: ["My ShineCam has a bunch of fans!", "Let's make a video together!"],
  "yard sales": ["I found a cool old radio at a yard sale!", "My family LOVES yard sales."]
};
function openFriend(o) {
  const f = o.f, v = venture();
  const times = S.friends[f.id] || 0;
  const p = panel({ title: f.name, icon: f.icon, wide: true, sayKey: "friend", sayText: `Hi! It's ${f.name}! Want to start a business together today?` });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" }, h("span", { class: "say" }, `"${HELLO[f.likes][(S.day + f.id.length) % 2]}"`), h("span", { class: "pill" }, "💛".repeat(Math.min(5, 1 + times)) + (times ? " · " + times + " together" : ""))));
    if (v) {
      const F = E.FRIENDS.find((q) => q.id === v.friend), Vn = E.VENTURES[v.id];
      if (v.friend === f.id) {
        b.append(h("div", { class: "venture on" }, h("div", { class: "vi" }, Vn.icon), h("div", null, h("b", null, "Today: " + Vn.name), h("p", null, Vn.does),
          Vn.split ? h("p", null, "So far the business made ", coin(v.made, true), ". You keep ", h("b", null, v.mine + "%"), ", " + f.name + " gets ", h("b", null, (100 - v.mine) + "%"), " at bedtime.") : null)));
        b.append(btn(goLabel(v.id), () => { p.close(true); G.setGuide(goTo(v.id), true); }, { icon: "📍", cls: "go" }));
      } else b.append(h("p", { class: "hint" }, `You're already partners with ${F ? F.name : "a friend"} today. Team up with ${f.name} tomorrow!`));
      return;
    }
    b.append(h("h3", null, "🤝 Start a business together today?"));
    const grid = h("div", { class: "grid" });
    for (const id in E.VENTURES) {
      const V = E.VENTURES[id];
      grid.append(h("button", { class: "tap card venture" + (f.likes === { lemon: "lemonade", wash: "cars", sale: "yard sales", collab: "videos" }[id] ? " hot" : ""), onclick: () => { sfx.tap(); deal(f, id, p); } },
        h("div", { class: "ci" }, V.icon), h("div", { class: "cn" }, V.name), h("small", null, V.does)));
    }
    b.append(grid);
    b.append(h("p", { class: "fine" }, "Partners each put something in, do the work together, and share what they make. Only one business a day!"));
    // round 3 (user): "friends dance time"
    b.append(btn("Dance together!", () => { p.close(true); G.danceParty && G.danceParty("friends"); }, { icon: "💃" }));
  };
  draw();
}
const goTo = (id) => ({ lemon: "stand_home", wash: "job", sale: "home", collab: "fountain" }[id]);
const goLabel = (id) => ({ lemon: "Go set up the stand", wash: "Find a job", sale: "Go home to sell", collab: "Go film" }[id]);

// The deal: who puts in what, and how the money is split.
function deal(f, id, parent) {
  const V = E.VENTURES[id];
  const p = panel({ title: V.name + " with " + f.name, icon: V.icon, wide: true, sayKey: "deal", sayText: "How do you want to split it?" });
  const b = p.body;
  b.append(h("p", null, V.does));
  if (!V.split) {
    b.append(h("p", null, h("b", null, "Nothing to buy and nothing to split."), " You'll both get more fans!"),
      btn("Let's do it!", () => start(f, id, 0, 100, [p, parent]), { icon: "🤝", cls: "go" }));
    return;
  }
  b.append(h("p", { class: "hint" }, "To start, the business needs ", coin(V.chip * 2, true), ". Then you split " + V.split + "."));
  const opts = [
    { you: V.chip, mine: 50, icon: "⚖️", label: "We both put in $" + V.chip, sub: "Split it 50 / 50" },
    { you: V.chip * 2, mine: 75, icon: "💪", label: "I put in all $" + V.chip * 2, sub: "I keep 75%, " + f.name + " gets 25%" }
  ];
  b.append(h("div", { class: "row wrap" }, opts.map((o) => btn(o.label, () => {
    if (S.wallet < o.you) { toast(`You need $${o.you} in your wallet for that.`, { icon: "👛" }); return; }
    start(f, id, o.you, o.mine, [p, parent]);
  }, { icon: o.icon, sub: o.sub, cls: S.wallet >= o.you ? "go" : "buy no" }))));
  b.append(h("p", { class: "fine" }, "💡 Whoever puts in more money owns more of the business, so they keep a bigger share. That's fair!"));
}
function start(f, id, you, mine, panels) {
  const V = E.VENTURES[id];
  if (you && !spend(you, "chipin")) return;
  S.today.venture = { id, friend: f.id, kind: { lemon: "lemonade", wash: "jobs", sale: "sale", collab: "shine" }[id], mine, you, made: 0, day: S.day };
  // the lemonade partners' chip-in buys a lemonade kit (16 cups' worth)
  if (id === "lemon") for (const k in E.KIT.gives) S.supplies[k] += E.KIT.gives[k];
  for (const p of panels) p.close(true);
  sticker("partner"); confetti(40); sfx.yay();
  toast(`You and ${f.name} are partners today: ${V.name}! ${id === "lemon" ? "The lemonade supplies are in your stand box." : ""}`, { icon: "🤝", ms: 4500, say: !!S.seenTips.partner, key: "venture" });   // the first time, her partner tip speaks instead
  tip("partner", "Business partners share the work AND the money. Agreeing on the split first keeps everyone happy!");
  const o = friendsHere.find((q) => q.f.id === f.id); if (o) o.a.emote("🤝", 2.2);
  save(); G.hud();
}
