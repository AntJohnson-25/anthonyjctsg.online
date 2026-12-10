// ShineCam: a made-up, kid-safe video app (no chat, no comments, no real platforms or brands). Film at the right
// spot with a tap-to-the-beat mini-game, views and followers arrive overnight, today's TREND gets extra views,
// follower milestones bring pretend sponsors (daily pay) and fans for the lemonade stand.
import * as E from "../econ.js";
import { S, sticker, tip, emit, save } from "../state.js";
import { panel, h, btn, toast, pop } from "../ui.js";
import { playRhythm } from "../minigames.js";
import { G } from "../ctx.js";
import { speak } from "../audio.js";
import { phoneInHand, makeTripod } from "../props.js";

const SPOT_FOR = { dance: "fountain", pets: "shelter", skate: "skate", unbox: "home", lemonade: "stand" };

export function openShineCam() {
  const p = panel({ title: "ShineCam", icon: "📱", wide: true, sayKey: "shinecam", sayText: `ShineCam. You have ${S.followers} followers. Today everyone loves ${E.TOPICS[S.daily.trend].name}!` });
  const b = p.body;
  const left = E.VIDEOS_PER_DAY - S.videosToday.length;
  b.append(h("div", { class: "phone" },
    h("div", { class: "row spread" }, h("span", { class: "big" }, "⭐ " + S.followers + " followers"), h("span", { class: "pill" }, "🎬 " + left + " videos left today")),
    h("div", { class: "trend" }, "🔥 Trending today: ", h("b", null, E.TOPICS[S.daily.trend].icon + " " + E.TOPICS[S.daily.trend].name), h("small", null, " (trend videos get way more views!)"))));
  const list = h("div", { class: "topics" });
  for (const id of E.TOPIC_IDS) {
    const T = E.TOPICS[id];
    const here = canFilmHere(id);
    list.append(h("div", { class: "topic" + (id === S.daily.trend ? " hot" : "") }, h("span", { class: "ti" }, T.icon), h("div", null, h("b", null, T.name), h("small", null, "Film " + T.where)),
      here ? btn("Film now!", () => { p.close(true); film(id); }, { icon: "🎬", cls: "go", disabled: left <= 0 })
        : btn("Show me", () => { p.close(); G.setGuide(SPOT_FOR[id] === "stand" ? "stand_home" : SPOT_FOR[id]); }, { icon: "📍", cls: "sm" })));
  }
  b.append(list);
  // sponsors
  const sp = h("div", { class: "sponsors" }, h("h3", null, "🤝 Sponsors"));
  for (const s of E.SPONSORS) {
    const got = S.sponsors.includes(s.id);
    sp.append(h("div", { class: "spon" + (got ? " got" : "") }, h("span", null, s.icon + " " + s.name), h("small", null, got ? `Pays you $${s.daily} every day ✅` : `At ${s.at} followers: $${s.bonus} + $${s.daily}/day`)));
  }
  b.append(sp);
  if (S.videosToday.length) b.append(h("p", { class: "hint" }, "🌙 Your videos from today get their views overnight."));
  b.append(h("p", { class: "fine" }, "ShineCam is a pretend app in this game. Real video apps need a grown-up's OK!"));
}

// Is the kid standing where this topic can be filmed (or has the puppy / treehouse)?
export function canFilmHere(id) {
  const near = G.nearId;
  if (id === "pets" && S.dreamsOwned.includes("puppy")) return true;
  if (near === "treehouse" && id === S.daily.trend) return true;
  if (id === "lemonade") return !!G.stand;
  return near === SPOT_FOR[id];
}

// 2026-12-10 round 3 (user): "cellphone not visible when recording with a friend, make sure it's visible for the character
// alone as well." With a buddy (your partner or your cousin) close by: you hold the phone up and film them dancing.
// Alone: your phone goes on a little tripod in front of you and you dance for it.
export const DANCES = ["dance_hh", "dance_robot", "dance_wave", "dance_house", "dance_hiphop"];
const pickDance = () => DANCES[Math.floor(Math.random() * DANCES.length)];
export function startFilmScene() {
  stopFilmScene();
  const kid = G.player; if (!kid || G.driving) return;
  const buddy = (G.cousinNear && G.cousinNear()) || (G.partnerNear && G.partnerNear()) || null;
  if (buddy) {
    G.filming = { buddy, dance: pickDance() };
    phoneInHand(kid, true, "film");
    G.pose = "device"; G.poseEnd = stopFilmScene;
  } else {
    const tp = makeTripod();
    const k = 2.2;
    tp.position.set(G.pos.x + Math.sin(G.yaw) * k, G.home ? G.home.y : 0, G.pos.z + Math.cos(G.yaw) * k);
    tp.rotation.y = G.yaw + Math.PI;   // the lens looks back at the kid
    G.scene.add(tp);
    G.filming = { tripod: tp, dance: pickDance() };
    G.pose = G.filming.dance; G.poseEnd = stopFilmScene;
  }
}
export function stopFilmScene() {
  const f = G.filming; if (!f) return;
  G.filming = null;
  if (f.tripod) G.scene.remove(f.tripod);
  if (G.player) phoneInHand(G.player, false);
  if (G.poseEnd === stopFilmScene) { G.pose = null; G.poseEnd = null; }
}

export function film(topic) {
  if (S.videosToday.length >= E.VIDEOS_PER_DAY) { toast("That's enough videos for today! Try again tomorrow. 🌙", { icon: "📱", say: true, key: "enoughvids" }); return; }
  let rare = false;
  if (topic === "unbox") {
    if (!S.backpack.length) { toast("Find something at a yard sale to unbox first!", { icon: "📦", say: true, key: "unboxfirst" }); return; }
    rare = S.backpack.some((it) => E.itemDef(it.id).rare);
  }
  const T = E.TOPICS[topic];
  startFilmScene();
  playRhythm(T.icon, {
    title: "Filming: " + T.name, icon: "🎬", doneLabel: "Post it!", doneIcon: "📤", onEnd: stopFilmScene,
    onDone: (stars) => {
      S.videosToday.push({ topic, stars, rare });
      S.totals.videos++;
      sticker("firstvideo");
      if (topic === S.daily.trend) { sticker("trend"); tip("trend", "Making what lots of people want right now is called following a trend!"); }
      const likes = stars * 6 + Math.round(Math.random() * 8) + (topic === S.daily.trend ? 15 : 0);
      pop("❤️ +" + likes + " likes!", "gain");
      toast("Posted! Your views and followers show up overnight. 🌙", { icon: "📤", say: true, key: "posted" });
      emit("progress", "video");
      save();
    }
  });
}
