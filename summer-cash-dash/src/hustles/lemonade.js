// Lemonade stand: buy supplies at the Corner Market, open a stand at one of four spots, set a price (and a recipe for
// older kids), watch customers walk up. Hot days = rush; rainy days = switch to hot cocoa.
import * as E from "../econ.js";
import { S, earn, spend, sticker, tip, emit, save, kindness, venture, ventureMade } from "../state.js";
import { SPOTS } from "../town.js";
import { panel, h, btn, coin, toast, pop, profitCard } from "../ui.js";
import { showStand } from "../world.js";
import { spawnCustomer, clearCustomers } from "../npcs.js";
import { G } from "../ctx.js";
import { sfx, speak } from "../audio.js";

// ---------------------------------------------------------------- Corner Market
export function openMarket() {
  const p = panel({ title: "Corner Market", icon: "🛒", wide: true, sayKey: "market", sayText: "Corner Market. What would you like to buy?" });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "walletline" }, "Your wallet: ", coin(S.wallet, true)));
    b.append(h("h3", null, "🍋 Lemonade stuff"));
    const grid = h("div", { class: "grid" });
    grid.append(card(E.KIT.icon, E.KIT.name, E.KIT.note, E.KIT.cost, () => {
      if (!spend(E.KIT.cost, "supplies")) return;
      for (const k in E.KIT.gives) S.supplies[k] += E.KIT.gives[k];
      buyFx(); emit("progress", "supplies"); draw();
    }, "kit"));
    for (const id of ["lemons", "sugar", "cups", "ice", "cocoa", "cookies"]) {
      const s = E.SUPPLIES[id];
      if (S.helper && (id === "ice" || id === "cookies")) continue;
      grid.append(card(s.icon, s.name, `${s.pack} ${s.unit} · you have ${S.supplies[id]}`, s.cost, () => {
        if (!spend(s.cost, "supplies")) return;
        S.supplies[id] += s.pack; buyFx(); emit("progress", "supplies"); draw();
      }));
    }
    b.append(grid);
    b.append(h("p", { class: "hint" }, "One pitcher = 2 lemons + 1 scoop of sugar = 8 cups.", S.daily.weather === "rainy" || S.forecast === "rainy" ? " Rainy days? People love hot cocoa! ☕" : ""));
    b.append(h("h3", null, "⭐ Upgrades"));
    const g2 = h("div", { class: "grid" });
    for (const id of ["sign", "umbrella", "cooler", "bigbag", "wagon", "bigwagon"]) {
      const u = E.UPGRADES[id];
      if (u.needs && !S.upgrades[u.needs]) continue;
      if (S.upgrades[id]) { g2.append(h("div", { class: "card owned" }, h("div", { class: "ci" }, u.icon), h("div", { class: "cn" }, u.name), h("div", { class: "cs" }, "✅ You have it"))); continue; }
      g2.append(card(u.icon, u.name, u.note, u.cost, () => { if (!spend(u.cost, "upgrades")) return; S.upgrades[id] = true; buyFx(); toast("You got a " + u.name + "!", { icon: u.icon, say: true, key: "upgrade" }); draw(); }));
    }
    b.append(g2);
  };
  draw();
}
function buyFx() { sfx.coin(); save(); }
export function card(icon, name, sub, cost, onBuy, cls) {
  const can = S.wallet >= cost;
  return h("div", { class: "card " + (cls || "") }, h("div", { class: "ci" }, icon), h("div", { class: "cn" }, name), h("div", { class: "cs" }, sub),
    btn("Buy " + "$" + cost, onBuy, { cls: can ? "buy" : "buy no", icon: "🛍️" }));
}

// ---------------------------------------------------------------- how many cups can we pour?
export function cupsAvailable(drink = S.drink) {
  const s = S.supplies;
  if (drink === "cocoa") return Math.min(s.cocoa, s.cups);
  const pitchers = Math.min(Math.floor(s.lemons / E.PITCHER.lemons), Math.floor(s.sugar / E.PITCHER.sugar));
  return Math.min(s.pitcher + pitchers * E.PITCHER.cups, s.cups);
}
function pour(drink) {
  const s = S.supplies;
  if (drink === "cocoa") { s.cocoa--; s.cups--; return; }
  if (s.pitcher <= 0) { s.lemons -= E.PITCHER.lemons; s.sugar -= E.PITCHER.sugar; s.pitcher = E.PITCHER.cups; }
  s.pitcher--; s.cups--;
  if (s.ice > 0) s.ice--;
}

// 2026-12-12 (user): "a pivot of the lemonade stand to hot cocoa when it's raining outside. The voice should follow suit
// along with a cocoa stand." Rainy days: the stand is a hot cocoa stand (its own look, ☕ marker, Granny's cocoa lines).
export const cocoaDay = () => !!(S.daily && S.daily.weather === "rainy");
export const standWord = () => (cocoaDay() ? "Hot cocoa stand" : "Lemonade stand");

// ---------------------------------------------------------------- set up a stand
export function openStandSpot(spotKey) {
  const sp = SPOTS[spotKey], spotId = sp.stand;
  if (G.stand) { if (G.stand.spot === spotId) openLive(); else toast("You already have a stand open!", { icon: "🍋" }); return; }
  // 2026-12-12 (user: "purchase items from the store to replenish our lemonade stand"): back from the Corner Market,
  // your stand is still set up: open it again (another spot? the one you left closes first)
  if (G.standAway) {
    if (G.standAway.spot === spotId) { resumeStand(); return; }
    closeStand();
  }
  const rain = cocoaDay();
  if (rain && !S.drinkPicked) S.drink = "cocoa";
  const p = panel({ title: rain ? "Hot cocoa stand" : "Lemonade stand", icon: rain ? "☕" : "🍋", wide: true, sayKey: rain ? "cocoasetup" : "standsetup", sayText: rain ? "Set up a hot cocoa stand here?" : "Set up your lemonade stand here?" });
  const draw = () => {
    const b = p.clear();
    const W = E.WEATHER[S.daily.weather];
    b.append(h("div", { class: "row spread" }, h("div", null, h("b", null, E.STAND_SPOTS[spotId].name)), h("div", { class: "pill" }, W.icon + " " + W.name)));
    const cupsL = cupsAvailable("lemonade"), cupsC = cupsAvailable("cocoa");
    if (cupsL === 0 && cupsC === 0) {
      b.append(h("p", { class: "say" }, rain ? "It's raining: hot cocoa weather! You need cocoa mix and cups first. Get them at the Corner Market. 🛒" : "You need lemons, sugar and cups first! Get them at the Corner Market. 🛒"),
        btn("Show me the Corner Market", () => { p.close(); G.setGuide("market"); }, { icon: "📍", cls: "go" }));
      return;
    }
    // drink (a rainy day always offers hot cocoa, even before you have the mix)
    if (cupsC > 0 || rain) {
      b.append(h("div", { class: "row" }, h("span", null, "Sell: "),
        btn("Lemonade", () => { S.drink = "lemonade"; S.drinkPicked = true; draw(); }, { icon: "🍋", cls: S.drink === "lemonade" ? "sel" : "" }),
        btn("Hot cocoa", () => { S.drink = "cocoa"; S.drinkPicked = true; draw(); }, { icon: "☕", cls: S.drink === "cocoa" ? "sel" : "" })));
    } else S.drink = "lemonade";
    if (S.drink === "cocoa" && cupsC === 0) b.append(h("p", { class: "say" }, "You need hot cocoa mix and cups! Get them at the Corner Market. ☕"),
      btn("Show me the Corner Market", () => { p.close(); G.setGuide("market"); }, { icon: "📍", cls: "sm" }));
    const cups = cupsAvailable();
    b.append(h("p", null, "You can make ", h("b", null, cups), " cups.", cups === 0 ? " (Get more supplies!)" : ""));
    // price
    b.append(priceRow(draw));
    // recipe for big kids
    if (!S.helper && S.drink === "lemonade") {
      const lab = ["Super sour", "Sour", "Just right", "Sweet", "Super sweet"];
      b.append(h("div", { class: "row" }, h("span", null, "Recipe: "),
        btn("", () => { S.recipe = Math.max(1, S.recipe - 1); draw(); }, { icon: "🍋", cls: "sm" }),
        h("span", { class: "pill" }, lab[S.recipe - 1]),
        btn("", () => { S.recipe = Math.min(5, S.recipe + 1); draw(); }, { icon: "🍬", cls: "sm" })));
      b.append(h("p", { class: "hint" }, "Tip: hot days want it a bit sour. Kids at the park like it sweeter."));
    }
    b.append(btn("Open my stand!", () => { if (cups > 0) { p.close(true); openStand(spotId); } }, { icon: "🎉", cls: "go", disabled: cups === 0 }));
  };
  draw();
}
function priceRow(redraw) {
  const faces = ["🤩", "😀", "🙂", "😐", "😬", "😱"];
  return h("div", { class: "row price" }, h("span", null, "Price per cup: "),
    btn("", () => { S.price = Math.max(1, S.price - 1); redraw(); }, { icon: "➖", cls: "sm" }),
    coin(S.price, true),
    btn("", () => { S.price = Math.min(6, S.price + 1); redraw(); }, { icon: "➕", cls: "sm" }),
    h("span", { class: "face", title: "How customers feel about the price" }, faces[S.price - 1]));
}

// ---------------------------------------------------------------- the open stand
export function openStand(spotId) {
  const spotKey = Object.keys(SPOTS).find((k) => SPOTS[k].stand === spotId);
  const sp = SPOTS[spotKey];
  showStand(spotId, true, S.upgrades, S.drink);
  G.pos.x = sp.x; G.pos.z = sp.z; G.yaw = sp.dir > 0 ? 0 : Math.PI;
  G.stand = { spot: spotId, sold: 0, earned: 0, cookies: 0, tips: 0, acc: 0.9, x: sp.x, z: sp.z, counter: { x: sp.x, z: sp.z + sp.dir * 1.3, dir: sp.dir } };
  G.refreshWorld();
  speak("Your stand is open! Watch the customers.", S.drink === "cocoa" ? "cocoaopen" : "standopen");
  openLive();
  emit("progress", "stand");
}
function openLive() {
  if (G.stand.live && !G.stand.live.closed) return;
  const mine = G.stand;
  const p = panel({ title: S.drink === "cocoa" ? "Hot cocoa stand" : "Lemonade stand", icon: S.drink === "cocoa" ? "☕" : "🍋", live: true, cls: "livebar", say: false, onClose: () => { if (G.stand === mine) closeStand(); } });
  G.stand.live = p;
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" },
      h("span", { class: "pill" }, "🥤 Sold ", h("b", null, G.stand.sold)),
      h("span", { class: "pill" }, "Made ", coin(G.stand.earned)),
      h("span", { class: "pill" }, "Left: ", h("b", null, cupsAvailable()))));
    b.append(priceRow(draw));
    if (cupsAvailable() === 0) b.append(h("p", { class: "say" }, "Sold out! Walk to the Corner Market for more. Your stand will wait for you. 🛒"),
      btn("Show me the Corner Market", () => G.setGuide("market"), { icon: "📍", cls: "sm go" }));
    b.append(h("div", { class: "row" },
      btn("Film it", () => import("./influencer.js").then((m) => m.film("lemonade")), { icon: "📸", cls: "sm" }),
      btn("Close stand", () => p.close(), { icon: "🚪", cls: "sm" })));
  };
  G.stand.redraw = draw;
  draw();
}
// Walked away (to the Corner Market for more, say): the stand stays set up, nobody comes, it waits for you till the
// evening. Come back and tap it to open it again.
function standAway(st) {
  G.stand = null; G.standAway = st;
  if (st.live && !st.live.closed) st.live.close(true);
  clearCustomers(); G.refreshWorld(); save();
  toast("Your stand will wait for you here. Come back and tap it to open again!", { icon: S.drink === "cocoa" ? "☕" : "🍋", say: true, key: "standwait" });
}
function resumeStand() {
  const st = G.standAway; G.standAway = null; G.stand = st;
  const sp = SPOTS[Object.keys(SPOTS).find((k) => SPOTS[k].stand === st.spot)];
  G.pos.x = sp.x; G.pos.z = sp.z; G.yaw = sp.dir > 0 ? 0 : Math.PI;
  showStand(st.spot, true, S.upgrades, S.drink);
  G.refreshWorld();
  if (cupsAvailable() === 0) toast("Still no " + (S.drink === "cocoa" ? "cocoa" : "lemonade") + " to sell! Get more at the Corner Market.", { icon: "🛒" });
  else speak("Your stand is open! Watch the customers.", S.drink === "cocoa" ? "cocoaopen" : "standopen");
  openLive();
}
export function closeStand() {
  const st = G.stand || G.standAway; if (!st) return;
  G.stand = null; G.standAway = null;
  if (st.live && !st.live.closed) st.live.close(true);
  showStand(st.spot, false);
  clearCustomers();
  G.refreshWorld();
  if (st.sold > 0) {
    const cost = Math.round(st.sold * (S.drink === "cocoa" ? 0.35 : 0.3));
    profitCard(cost, st.earned, `You sold ${st.sold} cups!`);
    tip("profit", "Profit is the money you keep after paying for your supplies!");
  } else toast("Stand closed.", { icon: "🍋" });
  save();
}

// (the market's shelves sell straight off the shelf too: visits.js)
export function buySupply(id) {
  const s = E.SUPPLIES[id]; if (!s) return false;
  if (!spend(s.cost, "supplies")) return false;
  S.supplies[id] += s.pack; buyFx(); emit("progress", "supplies");
  toast("Bought " + s.name.toLowerCase() + ": +" + s.pack + " " + s.unit + " (you have " + S.supplies[id] + ")", { icon: s.icon });
  if (G.standAway) toast("Now head back to your stand! 🍋", { icon: "📍" });
  return true;
}
export function updateStand(dt) {
  const st = G.stand; if (!st) return;
  // walked away?
  if (Math.hypot(G.pos.x - st.x, G.pos.z - st.z) > 6) { standAway(st); return; }
  const hour = S.time;
  const ctx = { sign: S.upgrades.sign, umbrella: S.upgrades.umbrella, followers: S.followers, kindness: kindness(), ice: S.supplies.ice, cookies: S.supplies.cookies };
  // lemonade partners (friends.js): the friend brings their friends, half again as many customers
  const partner = venture() && venture().kind === "lemonade" ? 1.5 : 1;
  const perHour = E.standTraffic(st.spot, S.daily.weather, hour, ctx) * (S.drink === "cocoa" ? (S.daily.weather === "rainy" ? 2.2 : 0.6) : 1) * partner;
  st.acc += perHour * dt * (12 / E.DAY_SECONDS);
  if (st.acc >= 1 && cupsAvailable() > 0) {
    st.acc -= 1;
    const drink = S.drink;
    spawnCustomer(st.counter, () => {
      if (!G.stand || cupsAvailable(drink) === 0) return { buy: false, mood: "😢", say: "Sold out!" };
      const r = E.customer(S.price, drink, st.spot, S.daily.weather, S.helper ? E.idealRecipe(st.spot, S.daily.weather) : S.recipe, { ...ctx, ice: S.supplies.ice, cookies: S.supplies.cookies });
      r.drink = drink;   // the cup they walk off with (npcs.js giveCup)
      if (r.buy) {
        pour(drink);
        const n = S.price + r.tip;
        earn(n, "lemonade"); st.sold++; st.earned += n; S.totals.cups++;
        if (r.cookie) { S.supplies.cookies--; earn(1, "lemonade"); st.earned += 1; }
        ventureMade("lemonade", n + (r.cookie ? 1 : 0));
        sfx.coin(); pop("+$" + (n + (r.cookie ? 1 : 0)) + (r.tip ? " tip!" : r.cookie ? " 🍪" : ""), "gain");
        sticker("firstcup"); if (S.totals.cups >= 100) sticker("hundredcups");
        // sold out: the stand stays put while you restock at the Corner Market (closing is up to you)
        if (cupsAvailable() === 0) { toast("Sold out! Get more at the Corner Market. Your stand will wait! 🛒", { icon: "🥤", say: true, key: drink === "cocoa" ? "cocoaout" : "restock", ms: 5000 }); G.setGuide && G.setGuide("market"); }
      } else if (r.say) pop(r.say, "say");
      if (st.redraw) st.redraw();
      return r;
    });
  }
  if (st.acc > 3) st.acc = 3;
}
