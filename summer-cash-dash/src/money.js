// 2026-12-10 (user change list): the grown-up money tools.
//   Bank CDs (any age): lock Save-jar money for a few nights for a bigger bonus than the piggy bank.
//   Sprout Invest (teens; a grown-up opens and approves): an index fund + three single companies, prices move every
//     night; buy with dollars (fractional shares), auto-invest the same amount every morning = dollar-cost averaging.
//   Bidaroo (any age; a grown-up posts it): sell a backpack find online; bids come in overnight, the site keeps a fee
//     and you pay shipping.
// overnight() runs at bedtime (screens.js overnight) and returns the lines for the "Good night" screen.
import * as E from "./econ.js";
import { S, on, save, sticker, tip, emit, isTeen, capacity } from "./state.js";
import { settings } from "./save.js";
import { panel, h, btn, coin, toast, confetti } from "./ui.js";
import { sfx } from "./audio.js";
import { G } from "./ctx.js";

const money = (n) => "$" + (Math.round(n * 100) / 100).toFixed(n % 1 ? 2 : 0);
const pct = (n) => (n >= 0 ? "+" : "") + (n * 100).toFixed(1) + "%";
const little = () => S.age === "little";

// A grown-up's OK (the brokerage + online listings): a small panel with an "approve" button.
function grownupOK(text, onYes) {
  if (settings().askGrownup === false) return onYes();
  const p = panel({ title: "Ask your grown-up", icon: "👪", say: false });
  p.body.append(h("p", { class: "center" }, text),
    h("div", { class: "row" }, btn("Grown-up says OK", () => { p.close(true); sfx.yay(); onYes(); }, { icon: "✅", cls: "go" }), btn("Not now", () => p.close(), { icon: "✋" })));
}

// ================================================================ the bank: CDs
export function openBank() {
  const p = panel({ title: E.BANK.name, icon: E.BANK.icon, wide: true, sayKey: "bank", sayText: "Welcome to the bank! A CD keeps your savings safe for a few nights, and pays you extra for waiting." });
  let amt = 0, term = E.CD_TERMS[0];
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" }, h("span", null, "🐷 Save jar: ", coin(S.jars.save, true)), h("span", { class: "pill" }, "🏦 In CDs: " + money(S.cds.reduce((n, c) => n + c.amt, 0)))));
    b.append(h("div", { class: "explain" },
      h("b", null, "What's a CD? "), little()
        ? "You give the bank some of your savings for a few nights. When the nights are up, you get it ALL back, plus extra money for waiting!"
        : "A CD (certificate of deposit) locks some savings at the bank for a set number of nights. Wait the whole time and the bank pays you a bonus, bigger than the piggy bank's. Need it early? You get your money back, but no bonus."));
    // open CDs
    if (S.cds.length) {
      const list = h("div", { class: "items" });
      for (const c of S.cds) {
        const done = c.nights - c.left, back = E.cdPayout(c.amt, c);
        list.append(h("div", { class: "item" }, h("span", { class: "ii" }, "🏦"),
          h("div", null, h("b", null, money(c.amt) + " for " + c.nights + " nights"), h("div", { class: "thermo sm" }, h("div", { class: "fill", style: { width: done / c.nights * 100 + "%" } }), h("span", null, c.left + " night" + (c.left === 1 ? "" : "s") + " to go")),
            h("small", null, "You'll get " + money(back) + " back (+" + money(back - c.amt) + ")")),
          btn("Take it out early", () => breakCD(c, draw), { icon: "🔓", cls: "sm" })));
      }
      b.append(list);
    }
    // a new CD
    b.append(h("h3", null, "Open a new CD"));
    if (S.jars.save < E.BANK.min) { b.append(h("p", { class: "hint" }, `You need at least $${E.BANK.min} in your Save jar 🐷 to open a CD.`)); return; }
    const opts = [10, 25, 50].filter((n) => n <= S.jars.save);
    if (!opts.includes(S.jars.save)) opts.push(S.jars.save);
    if (!amt || amt > S.jars.save) amt = opts[0];
    b.append(h("p", { class: "hint" }, "How much?"), h("div", { class: "row wrap" }, opts.map((n) => btn(n === S.jars.save ? "All $" + n : "$" + n, () => { amt = n; draw(); }, { cls: "sm" + (amt === n ? " sel" : "") }))));
    b.append(h("p", { class: "hint" }, "For how long?"), h("div", { class: "row wrap" }, E.CD_TERMS.map((t) =>
      btn(t.nights + " nights", () => { term = t; draw(); }, { icon: t.icon, cls: "sm" + (term === t ? " sel" : ""), sub: "+" + Math.round(t.bonus * 100) + "%" }))));
    const back = E.cdPayout(amt, term);
    b.append(h("div", { class: "cdsum" }, "Put in ", coin(amt, true), " → after ", h("b", null, term.nights + " nights"), " get ", coin(back, true), h("small", null, " (that's " + money(back - amt) + " extra!)")));
    b.append(btn("Open my CD", () => {
      if (S.jars.save < amt) return;
      S.jars.save -= amt;
      S.cds.push({ amt, nights: term.nights, left: term.nights, bonus: term.bonus, day: S.day });
      sticker("cd"); sfx.coin(); confetti(30);
      toast(`Your $${amt} is safe at the bank. Come back in ${term.nights} nights for $${back}!`, { icon: "🏦", ms: 4500 });
      tip("cd", "Waiting longer can earn you more. Banks pay you for letting them keep your money!");
      save(); G.hud(); draw();
    }, { icon: "🏦", cls: "go" }));
    b.append(h("p", { class: "fine" }, "Money in a CD doesn't count toward your dream until it comes back to your Save jar."));
  };
  draw();
}
function breakCD(c, redraw) {
  const p = panel({ title: "Take it out early?", icon: "🔓", say: false });
  p.body.append(h("p", null, `You'll get your ${money(c.amt)} back right now, but NOT the bonus (${money(E.cdPayout(c.amt, c) - c.amt)}). Wait ${c.left} more night${c.left === 1 ? "" : "s"} to get it.`),
    h("div", { class: "row" }, btn("Keep waiting", () => p.close(), { icon: "⏳", cls: "go" }), btn("Take it out", () => {
      S.cds = S.cds.filter((q) => q !== c); S.jars.save += c.amt; sfx.coin(); save(); G.hud(); p.close(true); redraw();
      tip("cdearly", "Taking money out of a CD early means giving up the bonus. Patience pays!");
    }, { icon: "🔓" })));
}

// ================================================================ Sprout Invest (teens)
function initInvest() {
  const px = {}, hist = {};
  // a few weeks of made-up history so the chart isn't empty on day one
  for (const id of E.FUND_IDS) {
    let p = E.FUNDS[id].start; const hh = [];
    for (let d = 0; d < 20; d++) { hh.push(+p.toFixed(2)); p *= Math.exp(E.marketMove(id, Math.random() < 0.08)); }
    px[id] = +p.toFixed(2); hh.push(px[id]); hist[id] = hh;
  }
  // buys = absolute day numbers (shifted[id] + the index in hist), so dropping old history doesn't move the dots
  return { open: true, hold: {}, cost: {}, buys: {}, shifted: {}, px, hist, auto: 0, autoFund: "SHIX", news: [], day0: S.day, put: 0 };
}
export function openInvest() {
  if (!isTeen()) return;
  const I = S.invest;
  const p = panel({ title: E.BROKER.name, icon: E.BROKER.icon, wide: true, cls: "investpanel", sayKey: "invest", sayText: "Sprout Invest. Your grown-up manages this account with you." });
  if (!I || !I.open) {
    p.body.append(h("div", { class: "phone" },
      h("div", { class: "bigicon" }, "🌱"),
      h("p", null, h("b", null, "Grow your money like a plant!")),
      h("p", null, "Investing means buying a tiny piece of a company. When the company does well, your piece can be worth more. When it has a bad day, it can be worth less."),
      h("p", null, "Kids can't open their own account. A grown-up opens a ", h("b", null, "custodial account"), " for you: it's yours, and they help manage it."),
      h("p", { class: "fine" }, "Sprout Invest is pretend. Everything here is made up for the game.")),
      btn("Ask a grown-up to open it", () => grownupOK("Open a pretend custodial investing account for " + S.name + "?", () => { S.invest = initInvest(); save(); p.close(true); openInvest(); toast("Account open! Try buying $1 of the index fund.", { icon: "🌱" }); }), { icon: "👪", cls: "go" }));
    return;
  }
  let sel = "SHIX";
  const draw = () => {
    const b = p.clear();
    const value = E.FUND_IDS.reduce((n, id) => n + (I.hold[id] || 0) * I.px[id], 0);
    const gain = value - E.FUND_IDS.reduce((n, id) => n + (I.cost[id] || 0), 0);
    b.append(h("div", { class: "phone invest" },
      h("div", { class: "row spread" }, h("span", null, "📊 My investments: ", h("b", { class: "big" }, money(value))), h("span", { class: "pill " + (gain >= 0 ? "up" : "down") }, (gain >= 0 ? "⬆️ " : "⬇️ ") + money(Math.abs(gain)))),
      h("small", null, "👪 Managed with your grown-up · Wallet: " + money(S.wallet))));
    if (I.news.length) b.append(h("div", { class: "news" }, h("b", null, "📰 Today's news"), ...I.news.map((n) => h("div", null, n))));
    // fund tabs
    b.append(h("div", { class: "row wrap" }, E.FUND_IDS.map((id) => {
      const F = E.FUNDS[id], hh = I.hist[id], ch = hh.length > 1 ? hh[hh.length - 1] / hh[hh.length - 2] - 1 : 0;
      return btn(F.short, () => { sel = id; draw(); }, { icon: F.icon, cls: "sm" + (sel === id ? " sel" : ""), sub: money(I.px[id]) + " " + (ch >= 0 ? "▲" : "▼") + Math.abs(ch * 100).toFixed(1) + "%" });
    })));
    const F = E.FUNDS[sel];
    b.append(h("div", { class: "fundhead" }, h("b", null, F.icon + " " + F.name), h("small", null, " · " + F.note + (F.kind === "index" ? " (if one has a bad day, the others help)" : " (big ups and downs)"))));
    b.append(chart(sel));
    const sh = I.hold[sel] || 0, cost = I.cost[sel] || 0, val = sh * I.px[sel];
    b.append(h("div", { class: "row spread" },
      h("span", null, "You own ", h("b", null, sh.toFixed(3) + " shares"), " = ", h("b", null, money(val))),
      sh > 0 ? h("span", { class: val >= cost ? "up" : "down" }, (val >= cost ? "⬆️ " : "⬇️ ") + pct(cost ? val / cost - 1 : 0) + " (paid " + money(cost) + ")") : h("span", null, "")));
    b.append(h("div", { class: "row wrap" },
      ...[1, 5, 10].map((n) => btn("Buy $" + n, () => buy(sel, n, draw), { icon: "🛒", cls: "sm " + (S.wallet >= n ? "buy" : "buy no") })),
      sh > 0 ? btn("Sell it all", () => sellAll(sel, draw), { icon: "💰", cls: "sm" }) : null));
    // auto-invest = dollar-cost averaging
    b.append(h("h3", null, "📅 Auto-invest (every morning)"),
      h("p", { class: "hint" }, "Put the same amount into the index fund every morning, no matter what the price is. That's called ", h("b", null, "dollar-cost averaging"), ": when the price is low, your dollars buy MORE shares."),
      h("div", { class: "row wrap" }, [0, 1, 2, 5].map((n) => btn(n ? "$" + n + " a day" : "Off", () => {
        if (n === I.auto) return;
        const set = () => { I.auto = n; I.autoFund = "SHIX"; if (n) sticker("dca"); save(); draw(); };
        if (n) grownupOK(`Put $${n} from ${S.name}'s wallet into the index fund every morning?`, set); else set();
      }, { cls: "sm" + (I.auto === n ? " sel" : "") }))));
    if (I.put) b.append(h("p", { class: "fine" }, "So far you've put in " + money(I.put) + " altogether."));
    b.append(h("p", { class: "fine" }, "Prices change every night. Index funds usually grow slowly over a long time; single companies jump around a lot. Pretend app: no real money or real companies."));
  };
  draw();
}
// The price line for one fund (the last 30 nights), with a dot on every day you bought. Tap or drag for the price.
function chart(id) {
  const I = S.invest, hh = I.hist[id].slice(-30), off = (I.shifted[id] || 0) + I.hist[id].length - hh.length;
  const W = 560, H = 170, pad = { l: 8, r: 52, t: 12, b: 20 };
  const cv = h("canvas", { width: W * 2, height: H * 2, class: "investchart" });
  const read = h("div", { class: "chartread" }, "Price, last " + hh.length + " days · tap the line");
  const g = cv.getContext("2d"); g.scale(2, 2);
  const lo = Math.min(...hh) * 0.98, hi = Math.max(...hh) * 1.02;
  const X = (i) => pad.l + i / Math.max(1, hh.length - 1) * (W - pad.l - pad.r), Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const draw = (hi2) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    // recessive baseline + the first price as a dashed reference
    g.strokeStyle = "#e6e8ee"; g.lineWidth = 1; g.beginPath(); g.moveTo(pad.l, H - pad.b + 0.5); g.lineTo(W - pad.r, H - pad.b + 0.5); g.stroke();
    g.setLineDash([4, 4]); g.beginPath(); g.moveTo(pad.l, Y(hh[0])); g.lineTo(W - pad.r, Y(hh[0])); g.stroke(); g.setLineDash([]);
    // the price line: 2px, the game's blue
    g.strokeStyle = "#3a86ff"; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
    hh.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke();
    // buy days: 8px pink dots with a 2px white ring
    for (const d of I.buys[id] || []) { const i = d - off; if (i < 0 || i >= hh.length) continue; g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(i), Y(hh[i]), 6, 0, 7); g.fill(); g.fillStyle = "#ff006e"; g.beginPath(); g.arc(X(i), Y(hh[i]), 4, 0, 7); g.fill(); }
    // the latest price, labelled at the end (text in ink, not the line colour)
    const last = hh.length - 1;
    g.fillStyle = "#3a86ff"; g.beginPath(); g.arc(X(last), Y(hh[last]), 4, 0, 7); g.fill();
    g.fillStyle = "#2b2d42"; g.font = "bold 13px Trebuchet MS, sans-serif"; g.textBaseline = "middle"; g.fillText(money(hh[last]), X(last) + 8, Y(hh[last]));
    g.fillStyle = "#6c757d"; g.font = "11px Trebuchet MS, sans-serif"; g.textBaseline = "alphabetic"; g.fillText(hh.length + " days ago", pad.l, H - 5); g.fillText("today", W - pad.r - 30, H - 5);
    if (hi2 !== undefined) { g.strokeStyle = "#adb5bd"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(hi2), pad.t); g.lineTo(X(hi2), H - pad.b); g.stroke(); g.fillStyle = "#2b2d42"; g.beginPath(); g.arc(X(hi2), Y(hh[hi2]), 4, 0, 7); g.fill(); }
  };
  const pick = (e) => {
    const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(hh.length - 1, Math.round((mx - pad.l) / (W - pad.l - pad.r) * (hh.length - 1))));
    const ago = hh.length - 1 - i, bought = (I.buys[id] || []).includes(i + off);
    read.textContent = (ago ? ago + " day" + (ago > 1 ? "s" : "") + " ago" : "Today") + ": " + money(hh[i]) + (bought ? " · you bought 🛒" : "");
    draw(i);
  };
  cv.addEventListener("pointerdown", pick); cv.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "mouse") pick(e); });
  cv.addEventListener("pointerleave", () => { read.textContent = "Price, last " + hh.length + " days · tap the line"; draw(); });
  draw();
  return h("div", { class: "chartbox" }, h("div", { class: "charttitle" }, E.FUNDS[id].short + ": price per share"), cv, read);
}
function buyShares(id, n) {
  const I = S.invest;
  S.wallet -= n;
  if (S.today) S.today.spent.invest = (S.today.spent.invest || 0) + n;   // shows on the day's recap
  I.hold[id] = (I.hold[id] || 0) + n / I.px[id];
  I.cost[id] = (I.cost[id] || 0) + n;
  I.put += n;
  const day = (I.shifted[id] || 0) + I.hist[id].length - 1;
  (I.buys[id] = I.buys[id] || []).includes(day) || I.buys[id].push(day);
  emit("money", -n);
}
function buy(id, n, redraw) {
  if (S.wallet < n) { toast("Not enough money in your wallet!", { icon: "👛" }); return; }
  grownupOK(`Buy ${money(n)} of ${E.FUNDS[id].name} for ${S.name}?`, () => {
    if (S.wallet < n) return;
    buyShares(id, n);
    sticker("invest"); sfx.coin();
    toast(`You bought ${(n / S.invest.px[id]).toFixed(3)} shares of ${E.FUNDS[id].short}!`, { icon: E.FUNDS[id].icon });
    tip(E.FUNDS[id].kind === "index" ? "index" : "stock", E.FUNDS[id].kind === "index"
      ? "An index fund is like a fruit basket: a little of everything. If one fruit goes bad, the basket is still mostly good!"
      : "One company can go up or down a LOT. That's why lots of people mostly buy index funds.");
    save(); redraw();
  });
}
function sellAll(id, redraw) {
  const I = S.invest, sh = I.hold[id] || 0, val = Math.round(sh * I.px[id] * 100) / 100, cost = I.cost[id] || 0;
  grownupOK(`Sell all of ${S.name}'s ${E.FUNDS[id].short} for ${money(val)}?`, () => {
    I.hold[id] = 0; I.cost[id] = 0;
    const whole = Math.floor(val);
    S.wallet += whole; emit("money", whole);
    S.today.earned.invest = (S.today.earned.invest || 0) + whole;
    sfx.coin();
    toast(val >= cost ? `Sold for ${money(whole)}. You made ${money(whole - cost)}!` : `Sold for ${money(whole)}. That's ${money(cost - whole)} less than you paid.`, { icon: "💰", ms: 4000 });
    if (val < cost) tip("panic", "Prices go up and down. Many investors wait out the down days instead of selling. Selling low locks in the loss!");
    save(); redraw();
  });
}

// ================================================================ Bidaroo (sell online)
export function openOnline() {
  const O = E.ONLINE;
  const p = panel({ title: O.name, icon: O.icon, wide: true, sayKey: "online", sayText: "Bidaroo! A grown-up can post your things online, where lots more people can buy them." });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "explain" }, little()
      ? "Your grown-up puts your thing on a website. People far away bid on it tonight. The website keeps a little, and sending it costs $" + O.ship + "."
      : `Online, way more buyers see your stuff (collectors pay more!). But ${O.name} keeps ${Math.round(O.fee * 100)}% as a fee and shipping costs $${O.ship}. Bids come in overnight. Set your starting price too high and nobody bids.`));
    if (S.listings.length) {
      b.append(h("h3", null, "📦 Listed tonight"));
      for (const L of S.listings) { const d = E.itemDef(L.item.id); b.append(h("div", { class: "item" }, h("span", { class: "ii" }, d.icon), h("div", null, h("b", null, d.name), h("small", null, " · starting bid " + money(L.start))), h("span", { class: "pill" }, "⏳ tonight"))); }
    }
    if (S.listings.length >= O.max) { b.append(h("p", { class: "hint" }, `That's ${O.max} things listed: wait for tonight's bids!`)); return; }
    if (!S.backpack.length) { b.append(h("p", { class: "say" }, "Your backpack is empty. Find things at 🏷️ yard sales first!")); return; }
    b.append(h("h3", null, "🎒 List something"));
    for (const it of S.backpack) {
      const d = E.itemDef(it.id), shop = E.bestOffer(it, S.daily.market, S.day).price;
      const sug = Math.max(1, Math.round(shop * 0.9));
      const row = h("div", { class: "item" }, h("span", { class: "ii" }, d.icon), h("div", null, h("b", null, d.name), h("small", null, " · paid " + money(it.paid) + " · best shop ~" + money(shop))));
      const starts = [Math.max(1, Math.round(sug * 0.7)), sug, Math.round(sug * 1.4)];
      row.append(h("div", { class: "ibtns" }, starts.map((s, k) => btn("Start $" + s, () => list(it, s, draw), { cls: "sm " + (k === 1 ? "go" : ""), sub: ["safe", "fair", "risky"][k] }))));
      b.append(row);
    }
  };
  const list = (it, start, redraw) => grownupOK(`Post ${S.name}'s ${E.itemDef(it.id).name} on ${O.name} with a $${start} starting bid?`, () => {
    S.backpack = S.backpack.filter((q) => q !== it);
    S.listings.push({ item: it, start, day: S.day });
    sfx.coin(); toast("Posted! Check the bids in the morning. 🌙", { icon: O.icon });
    tip("online", "Selling online reaches lots more buyers, but there are fees and shipping to pay. Count them before you set a price!");
    save(); G.hud(); redraw();
  });
  draw();
}

// ================================================================ overnight + morning
// Bedtime: CDs count down (and pay off), online listings get their bids, the market moves. Returns screen lines.
export function overnight() {
  const lines = [];
  // CDs
  for (const c of S.cds.slice()) {
    c.left -= 1;
    if (c.left <= 0) {
      const back = E.cdPayout(c.amt, c);
      S.cds = S.cds.filter((q) => q !== c);
      S.jars.save += back; S.totals.interest += back - c.amt;
      lines.push({ icon: "🏦", text: `Your ${c.nights}-night CD is done! $${c.amt} came back as $${back} (+$${back - c.amt}) into your Save jar.`, big: true });
      sticker("cdpaid");
    } else lines.push({ icon: "🏦", text: `CD: ${c.left} more night${c.left === 1 ? "" : "s"}, then $${E.cdPayout(c.amt, c)}.` });
  }
  // Bidaroo
  for (const L of S.listings.slice()) {
    const d = E.itemDef(L.item.id), bid = E.onlineBid(L.item, L.start, E.bestOffer(L.item, S.daily.market, S.day).price);
    S.listings = S.listings.filter((q) => q !== L);
    if (bid) {
      const fee = Math.max(1, Math.round(bid * E.ONLINE.fee)), net = Math.max(0, bid - fee - E.ONLINE.ship);
      S.wallet += net; S.totals.earned += net; S.totals.flips++; S.totals.flipProfit += net - L.item.paid;
      lines.push({ icon: "💻", text: `${d.icon} ${d.name} sold on ${E.ONLINE.name} for $${bid}! Fee -$${fee}, shipping -$${E.ONLINE.ship}: you got $${net} (you paid $${L.item.paid}).`, big: true });
      sticker("online");
    } else {
      // nobody bid: it comes back (or stays listed if the backpack's full)
      if (S.backpack.length < capacity()) { S.backpack.push(L.item); lines.push({ icon: "💻", text: `Nobody bid $${L.start} for the ${d.name}. It's back in your backpack: try a lower starting price.` }); }
      else { S.listings.push({ ...L, start: Math.max(1, Math.round(L.start * 0.8)) }); lines.push({ icon: "💻", text: `No bids on the ${d.name}. Your grown-up lowered the price and listed it again.` }); }
    }
  }
  // the market (teens' accounts)
  const I = S.invest;
  if (I && I.open) {
    const dip = Math.random() < 0.1;
    I.news = [];
    let before = 0, after = 0;
    for (const id of E.FUND_IDS) {
      const r = E.marketMove(id, dip);
      before += (I.hold[id] || 0) * I.px[id];
      I.px[id] = Math.max(0.5, +(I.px[id] * Math.exp(r)).toFixed(2));
      after += (I.hold[id] || 0) * I.px[id];
      I.hist[id].push(I.px[id]); if (I.hist[id].length > 60) { I.hist[id].shift(); I.shifted[id] = (I.shifted[id] || 0) + 1; }
      if (Math.abs(r) > (E.FUNDS[id].kind === "index" ? 0.02 : 0.05)) I.news.push(E.FUNDS[id].icon + " " + E.NEWS[r > 0 ? "up" : "down"][id] + " (" + pct(Math.exp(r) - 1) + ")");
    }
    if (dip) I.news.unshift("📉 A dip day: almost everything went down a bit. Don't panic: dips happen!");
    if (before > 0.01) lines.push({ icon: "🌱", text: `Your investments: ${money(before)} → ${money(after)} (${pct(after / before - 1)})` + (after < before ? ". Down days happen. Patience!" : ".") });
  }
  S.lastNight = lines;
  return lines;
}
// Morning: auto-invest (dollar-cost averaging) before the day starts.
on("day", () => {
  const I = S && S.invest;
  if (!I || !I.open || !I.auto || !isTeen()) return;
  if (S.wallet < I.auto) { setTimeout(() => toast(`Auto-invest skipped: you need $${I.auto} in your wallet.`, { icon: "📅" }), 2500); return; }
  buyShares(I.autoFund, I.auto);
  setTimeout(() => toast(`📅 Auto-invest: $${I.auto} into the index fund at ${money(I.px[I.autoFund])} a share.`, { icon: "🌱" }), 2500);
  save();
});
