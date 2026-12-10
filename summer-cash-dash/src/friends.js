// 2026-12-10 (user): "add friends, where joint business ventures are introduced." Three kids hang out around town
// each day (the park, the pool, the skate ramp, the fountain, the garden; never wearing the player's own body). Walk up
// and tap 👋 to hang out: pick a business to run together today. Both chip in; what the business makes today is split
// the way you agreed at bedtime (state.js endDay). Chip in more = keep a bigger share: that's what owning more means.
import * as E from "./econ.js";
import { S, save, spend, sticker, tip, venture } from "./state.js";
import { makeActor } from "./actors.js";
import { panel, h, btn, coin, toast, confetti } from "./ui.js";
import { sfx } from "./audio.js";
import { G } from "./ctx.js";

export const friendsHere = [];   // [{ f, a, x, z, where }]

// Today's three friends and where they hang out (the same all day; a new mix every day).
export function placeFriends() {
  for (const o of friendsHere) G.scene.remove(o.a.root);
  friendsHere.length = 0;
  const mine = (S.hero || "") + "_t";
  const pool = E.FRIENDS.filter((f) => f.body !== mine);
  let seed = S.day * 7919 + S.name.length * 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots = E.HANGOUTS.slice().sort(() => rnd() - 0.5);
  pool.slice(0, 3).forEach((f, i) => {
    const sp = spots[i], a = makeActor({ body: f.body, kid: true });
    a.root.position.set(sp.x, 0, sp.z); a.root.rotation.y = rnd() * 6.28;
    G.scene.add(a.root);
    friendsHere.push({ f, a, x: sp.x, z: sp.z, where: sp.where, waved: false });
  });
}
export function updateFriends(dt) {
  for (const o of friendsHere) {
    const dx = G.pos.x - o.x, dz = G.pos.z - o.z, d2 = dx * dx + dz * dz;
    if (d2 < 49) o.a.root.rotation.y = Math.atan2(dx, dz);
    if (d2 < 16 && !o.waved) { o.waved = true; o.a.emote("👋", 1.8); }
    if (d2 > 144) o.waved = false;
    o.a.update(dt, 0);
  }
}
// For the map + the guide arrow.
export const friendSpot = (id) => { const o = friendsHere.find((q) => q.f.id === id); return o ? { x: o.x, z: o.z + 1.2, label: o.f.name } : null; };
// The 👋 spots main.js lists among the things you can use.
export function friendSpots() { return friendsHere.map((o) => ({ id: "friend_" + o.f.id, x: o.x, z: o.z, icon: "👋", label: "Hang out with " + o.f.name, act: () => openFriend(o), r: 2.4 })); }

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
  toast(`You and ${f.name} are partners today: ${V.name}! ${id === "lemon" ? "The lemonade supplies are in your stand box." : ""}`, { icon: "🤝", ms: 4500 });
  tip("partner", "Business partners share the work AND the money. Agreeing on the split first keeps everyone happy!");
  const o = friendsHere.find((q) => q.f.id === f.id); if (o) o.a.emote("🤝", 2.2);
  save(); G.hud();
}
