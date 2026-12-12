// Yard-sale flipping, the arbitrage core: buy cheap at neighbours' yard sales (and the weekend flea market), clean or
// fix things up at home, then sell where that kind of thing is worth the most.
import * as E from "../econ.js";
import { S, earn, spend, sticker, tip, emit, save, capacity, kindness, newUid, venture, ventureMade } from "../state.js";
// The price at a shop; at home with a Yard Sale Team partner (friends.js), as much as the best shop pays today.
function priceAt(it, shopId) {
  const p = E.offer(it, shopId, S.daily.market);
  if (shopId !== "home" || !(venture() && venture().kind === "sale")) return p;
  let best = p;
  for (const s of ["toyswap", "cards", "antique", "sports"]) best = Math.max(best, E.offer(it, s, S.daily.market));
  return best;
}
import { house } from "../town.js";
import { panel, h, btn, coin, toast, profitCard, confetti } from "../ui.js";
import { G } from "../ctx.js";
import { sfx, speak } from "../audio.js";
import { hostGone } from "../npcs.js";

const def = (it) => E.itemDef(it.id);
const condTag = (it) => (it.cond !== "good" ? h("span", { class: "tag " + it.cond }, E.COND[it.cond].name) : null);
function itemFace(it) {
  const d = def(it);
  return h("div", { class: "ihead" }, h("span", { class: "ii" + (d.rare ? " rare" : "") }, d.icon), h("div", null, h("div", { class: "in" }, d.name, " ", condTag(it)), h("div", { class: "ic" }, E.CATS[d.cat].icon + " " + E.CATS[d.cat].name)));
}
// Which shop likes this category most (the free hint everyone gets).
function lovesShop(cat) {
  let best = null;
  for (const s of ["toyswap", "cards", "antique", "sports"]) if (!best || E.SHOPS[s].mult[cat] > E.SHOPS[best].mult[cat]) best = s;
  return best;
}
// The hint under a yard-sale price.
function dealHint(it) {
  const best = E.bestOffer(it, S.daily.market, S.day);
  const good = best.price >= it.price * 1.4 && best.price - it.price >= 2;
  const fixNote = it.cond !== "good" ? " (more after you " + (it.cond === "dusty" ? "clean" : "fix") + " it!)" : "";
  if (S.helper) return h("div", { class: "hint " + (good ? "good" : "meh") }, good ? "⬆️ Good deal!" : "🤔 Not a great deal", it.cond !== "good" ? " 🔧" : "");
  if (S.upgrades.guide) return h("div", { class: "hint " + (good ? "good" : "meh") }, "📖 ", E.SHOPS[best.shop].name, " pays about $" + best.price, fixNote);
  const s = lovesShop(def(it).cat);
  return h("div", { class: "hint" }, "💡 ", E.CATS[def(it).cat].name, " sell best at ", E.SHOPS[s].name, fixNote);
}

// ---------------------------------------------------------------- buying (neighbour yard sale or flea market)
export function openSale(houseId) {
  const flea = houseId === "flea";
  const items = flea ? S.daily.flea : S.daily.sales[houseId];
  const who = flea ? "Flea Market" : house(houseId).name;
  const p = panel({ title: flea ? "Flea Market: buy" : who + "'s yard sale", icon: flea ? "⛺" : "🏷️", wide: true, sayKey: flea ? "flea" : "yardsale", sayText: flea ? "Flea market! Look for good deals." : `${who}'s yard sale. Find something cheap you can sell for more!` });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" }, h("span", null, "Wallet: ", coin(S.wallet, true)), h("span", { class: "pill" }, "🎒 " + S.backpack.length + " / " + capacity())));
    const list = h("div", { class: "items" });
    items.forEach((it) => {
      if (it.sold) return;
      const row = h("div", { class: "item" }, itemFace(it),
        h("div", { class: "iprice" }, coin(it.price, true), dealHint(it)),
        h("div", { class: "ibtns" },
          btn("Buy", () => buy(it, items, houseId, draw), { icon: "🛍️", cls: S.wallet >= it.price ? "buy" : "buy no" }),
          it.haggled ? null : btn("Ask nicely", () => haggle(it, draw), { icon: "🙏", cls: "sm" })));
      list.append(row);
    });
    if (!list.children.length) list.append(h("p", { class: "say" }, "All sold out! Thanks! 👋"));
    b.append(list);
    if (!S.upgrades.guide && !S.helper) b.append(h("p", { class: "hint" }, "📖 A Price Guide book at Cards & Games shows what things are worth."));
  };
  draw();
}
function haggle(it, redraw) {
  it.haggled = true;
  if (Math.random() < 0.55 + 0.05 * kindness() && it.price > 1) {
    it.price = Math.max(1, Math.floor(it.price * 0.75));
    sfx.yay(); toast(`"Sure! You can have it for $${it.price}."`, { icon: "😊", say: true, key: "haggleyes" });
    tip("haggle", "Asking nicely for a lower price is called haggling!");
  } else { sfx.boop(); toast(`"Sorry, that's my best price."`, { icon: "🙂", say: true, key: "haggleno" }); }
  redraw();
}
function buy(it, items, houseId, redraw) {
  if (S.backpack.length >= capacity()) { bagFull(); return; }
  if (!spend(it.price, "flips")) return;
  it.sold = true;
  S.backpack.push({ uid: newUid(), id: it.id, worth: it.worth, cond: it.cond, paid: it.price });
  sfx.coin();
  if (def(it).rare) { sticker("goldteddy"); confetti(50); toast("WOW! The Golden Teddy! It's worth a LOT! ✨", { icon: "🧸", say: true, key: "goldteddy" }); }
  else toast("Got the " + def(it).name + "! Now sell it for more. 💰", { icon: def(it).icon, say: true, key: "gotitem" });
  emit("progress", "bought");
  // (2026-12-12) the neighbour stays out front while they still owe you a job: they're the one who pays you
  if (houseId !== "flea" && items.every((q) => q.sold) && !S.daily.jobs.some((jb) => jb.house === houseId && !jb.done)) hostGone(houseId);
  save(); G.refreshWorld(); redraw();
}

// ---------------------------------------------------------------- selling
export function openShop(shopId) {
  const shop = E.SHOPS[shopId];
  const p = panel({ title: shop.name, icon: shop.icon, wide: true, sayKey: "shop", sayText: shop.name + ". What would you like to sell?" });
  const loves = Object.entries(shop.mult).filter(([, m]) => m >= 1.25).map(([c]) => E.CATS[c].icon + " " + E.CATS[c].name);
  const hot = S.daily.market.hot;
  const draw = () => {
    const b = p.clear();
    if (shopId === "home" && venture() && venture().kind === "sale") b.append(h("p", { class: "hot" }, "🤝 Yard Sale Team: your friend's family is here, so you get the best shop price today!"));
    else if (shopId === "home") b.append(h("p", { class: "say" }, "Sell anything from your front yard. Shops pay more for the things they love!"));
    else if (loves.length && shopId !== "flea") b.append(h("p", { class: "say" }, `${shop.owner}: "I love ${loves.join(" and ")}!"`));
    if (hot.shop === shopId) b.append(h("p", { class: "hot" }, "🔥 Today " + shop.owner + " REALLY wants " + E.CATS[hot.cat].name + "!"));
    if (shopId === "cards" && !S.upgrades.guide && !S.helper) {
      const u = E.UPGRADES.guide;
      b.append(h("div", { class: "card wide" }, h("span", { class: "ci" }, u.icon), h("div", null, h("b", null, u.name), " · ", u.note),
        btn("Buy $" + u.cost, () => { if (spend(u.cost, "upgrades")) { S.upgrades.guide = true; sfx.coin(); toast("Now you can see what yard-sale things are worth!", { icon: "📖", say: true, key: "guide" }); save(); draw(); } }, { cls: "buy" })));
    }
    if (!S.backpack.length) { b.append(h("p", { class: "say" }, "Your backpack is empty. Find yard sales with a 🏷️ sign!"), btn("Show me a yard sale", () => { p.close(); G.setGuide("sale"); }, { icon: "📍", cls: "go" })); return; }
    const list = h("div", { class: "items" });
    for (const it of S.backpack) {
      const price = priceAt(it, shopId);
      list.append(h("div", { class: "item" }, itemFace(it), h("div", { class: "iprice" }, h("small", null, "You paid $" + it.paid), h("div", { class: price > it.paid ? "up" : "down" }, price > it.paid ? "⬆️ +" + (price - it.paid) : "⬇️ " + (price - it.paid))),
        h("div", { class: "ibtns" }, btn("Sell $" + price, () => sell(it, price, shopId, draw), { icon: "💰", cls: "go" }))));
    }
    b.append(list);
  };
  draw();
}
function sell(it, price, shopId, redraw) {
  S.backpack = S.backpack.filter((q) => q !== it);
  earn(price, "flips");
  if (shopId === "home") ventureMade("sale", Math.max(0, price - it.paid));
  sfx.coin();
  profitCard(it.paid, price, def(it).name);
  S.totals.flips++; S.totals.flipProfit += price - it.paid;
  if (price > it.paid) sticker("firstflip");
  if (price - it.paid >= 10) sticker("bigflip");
  if (shopId === "flea") sticker("weekend");
  tip("flip", "Buy low, sell high! Buying something cheap and selling it for more is called flipping.");
  emit("progress", "sold");
  save(); redraw();
}

// ---------------------------------------------------------------- workbench at home
export function openWorkbench() {
  const p = panel({ title: "Workbench", icon: "🔨", sayKey: "workbench", sayText: "Workbench. Clean or fix your stuff to make it worth more!" });
  const draw = () => {
    const b = p.clear();
    const todo = S.backpack.filter((it) => it.cond !== "good");
    if (!todo.length) { b.append(h("p", { class: "say" }, "Nothing to fix right now. Look for Dusty or Broken things at yard sales, they're cheap!")); return; }
    for (const it of todo) {
      const c = E.COND[it.cond];
      const cost = S.dreamsOwned.includes("art") ? 0 : c.fix;
      const before = E.bestOffer(it, S.daily.market, S.day).price;
      b.append(h("div", { class: "item" }, itemFace(it), h("div", { class: "iprice" }, h("small", null, "Worth now ~$" + before)),
        btn(c.fixName + (cost ? " $" + cost : " (free)"), () => {
          if (cost && !spend(cost, "fixing")) return;
          it.cond = "good"; sfx.yay();
          const after = E.bestOffer(it, S.daily.market, S.day).price;
          toast(`Good as new! Now worth about $${after}. ✨`, { icon: "🔧", say: true, key: "fixed" });
          tip("fixup", "Fixing things up makes them worth more. That's adding value!");
          save(); draw();
        }, { icon: it.cond === "dusty" ? "🧽" : "🔧", cls: "go" })));
    }
  };
  draw();
}

// ---------------------------------------------------------------- backpack
// 2026-12-10 (user: "a way to increase the capacity of our backpack"): when it's full, offer the next bigger bag right
// there (the Corner Market sells the same ones), and remind them about selling online.
function bagFull() {
  const next = E.BAG_UPS.find((id) => !S.upgrades[id] && (!E.UPGRADES[id].needs || S.upgrades[E.UPGRADES[id].needs]));
  const p = panel({ title: "Your backpack is full!", icon: "🎒", sayKey: "bagfull", sayText: "Your backpack is full! Sell something, or get a bigger bag." });
  p.body.append(h("p", null, "You're carrying " + S.backpack.length + " things. Sell something first, list it online from home 💻, or carry more:"));
  if (next) p.body.append(bagCard(next, () => p.close(true)));
  else p.body.append(h("p", { class: "hint" }, "You've got the biggest wagon there is! 🛒"));
}
export function bagCard(id, after) {
  const u = E.UPGRADES[id];
  return h("div", { class: "card wide" }, h("span", { class: "ci" }, u.icon), h("div", null, h("b", null, u.name), h("div", null, h("small", null, "Carry " + (capacity() + u.bag) + " things instead of " + capacity()))),
    btn("Buy $" + u.cost, () => {
      if (!spend(u.cost, "upgrades")) return;
      S.upgrades[id] = true; sfx.yay();
      toast(`${u.name}! Now you can carry ${capacity()} things.`, { icon: u.icon, say: true, key: "upgrade" });
      save(); G.hud(); after && after();
    }, { cls: S.wallet >= u.cost ? "buy" : "buy no" }));
}

export function openBackpack() {
  const p = panel({ title: "Backpack", icon: "🎒", sayKey: "backpack", sayText: "Your backpack." });
  const b = p.body;
  b.append(h("div", { class: "pill" }, S.backpack.length + " / " + capacity() + " things"));
  const next = E.BAG_UPS.find((id) => !S.upgrades[id] && (!E.UPGRADES[id].needs || S.upgrades[E.UPGRADES[id].needs]));
  if (next) b.append(bagCard(next, () => { p.close(true); openBackpack(); }));
  if (!S.backpack.length) { b.append(h("p", { class: "say" }, "Empty! Look for 🏷️ yard sales around town.")); return; }
  for (const it of S.backpack) {
    const best = E.bestOffer(it, S.daily.market, S.day);
    const know = S.helper || S.upgrades.guide;
    b.append(h("div", { class: "item" }, itemFace(it), h("div", { class: "iprice" }, h("small", null, "Paid $" + it.paid)),
      h("div", null, h("div", { class: "hint" }, know ? "Best: " + E.SHOPS[best.shop].name + (S.helper ? "" : " ~$" + best.price) : "💡 Try " + E.SHOPS[lovesShop(def(it).cat)].name),
        btn("Show me", () => { p.close(); G.setGuide(know ? best.shop : lovesShop(def(it).cat)); }, { icon: "📍", cls: "sm" }))));
  }
}
