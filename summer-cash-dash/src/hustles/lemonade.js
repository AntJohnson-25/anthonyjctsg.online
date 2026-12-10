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

// ---------------------------------------------------------------- set up a stand
export function openStandSpot(spotKey) {
  const sp = SPOTS[spotKey], spotId = sp.stand;
  if (G.stand) { if (G.stand.spot === spotId) openLive(); else toast("You already have a stand open!", { icon: "🍋" }); return; }
  const p = panel({ title: "Lemonade stand", icon: "🍋", wide: true, sayKey: "standsetup", sayText: "Set up your lemonade stand here?" });
  if (S.supplies.cocoa > 0 && S.daily.weather === "rainy" && !S.drinkPicked) S.drink = "cocoa";
  const draw = () => {
    const b = p.clear();
    const W = E.WEATHER[S.daily.weather];
    b.append(h("div", { class: "row spread" }, h("div", null, h("b", null, E.STAND_SPOTS[spotId].name)), h("div", { class: "pill" }, W.icon + " " + W.name)));
    const cupsL = cupsAvailable("lemonade"), cupsC = cupsAvailable("cocoa");
    if (cupsL === 0 && cupsC === 0) {
      b.append(h("p", { class: "say" }, "You need lemons, sugar and cups first! Get them at the Corner Market. 🛒"),
        btn("Show me the Corner Market", () => { p.close(); G.setGuide("market"); }, { icon: "📍", cls: "go" }));
      return;
    }
    // drink
    if (cupsC > 0) {
      b.append(h("div", { class: "row" }, h("span", null, "Sell: "),
        btn("Lemonade", () => { S.drink = "lemonade"; S.drinkPicked = true; draw(); }, { icon: "🍋", cls: S.drink === "lemonade" ? "sel" : "" }),
        btn("Hot cocoa", () => { S.drink = "cocoa"; S.drinkPicked = true; draw(); }, { icon: "☕", cls: S.drink === "cocoa" ? "sel" : "" })));
    } else S.drink = "lemonade";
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
  showStand(spotId, true, S.upgrades);
  G.pos.x = sp.x; G.pos.z = sp.z; G.yaw = sp.dir > 0 ? 0 : Math.PI;
  G.stand = { spot: spotId, sold: 0, earned: 0, cookies: 0, tips: 0, acc: 0.9, x: sp.x, z: sp.z, counter: { x: sp.x, z: sp.z + sp.dir * 1.3, dir: sp.dir } };
  G.refreshWorld();
  speak("Your stand is open! Watch the customers.", "standopen");
  openLive();
  emit("progress", "stand");
}
function openLive() {
  if (G.stand.live && !G.stand.live.closed) return;
  const p = panel({ title: S.drink === "cocoa" ? "Hot cocoa stand" : "Lemonade stand", icon: S.drink === "cocoa" ? "☕" : "🍋", live: true, cls: "livebar", say: false, onClose: () => closeStand() });
  G.stand.live = p;
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" },
      h("span", { class: "pill" }, "🥤 Sold ", h("b", null, G.stand.sold)),
      h("span", { class: "pill" }, "Made ", coin(G.stand.earned)),
      h("span", { class: "pill" }, "Left: ", h("b", null, cupsAvailable()))));
    b.append(priceRow(draw));
    b.append(h("div", { class: "row" },
      btn("Film it", () => import("./influencer.js").then((m) => m.film("lemonade")), { icon: "📸", cls: "sm" }),
      btn("Close stand", () => p.close(), { icon: "🚪", cls: "sm" })));
  };
  G.stand.redraw = draw;
  draw();
}
export function closeStand() {
  const st = G.stand; if (!st) return;
  G.stand = null;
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

export function updateStand(dt) {
  const st = G.stand; if (!st) return;
  // walked away?
  if (Math.hypot(G.pos.x - st.x, G.pos.z - st.z) > 6) { toast("You left your stand, so it closed.", { icon: "🍋" }); closeStand(); return; }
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
        if (cupsAvailable() === 0) { toast("Sold out! Great job! 🎉", { icon: "🥤", say: true, key: "soldout" }); setTimeout(() => G.stand && closeStand(), 2500); }
      } else if (r.say) pop(r.say, "say");
      if (st.redraw) st.redraw();
      return r;
    });
  }
  if (st.acc > 3) st.acc = 3;
}
