// Every non-hustle screen: title + profiles, new kid, dream pick, home, jars, the end-of-day recap, Summer Report,
// pause menu, sticker book, map, giving (shelter + garden), ice cream, the grown-ups screen and "time to rest".
import * as E from "./econ.js";
import { S, use, newProfile, save, earn, spend, sticker, tip, applySplit, interest, endDay, nextDay, startDay, emit, clockText, capacity } from "./state.js";
import { profiles, settings, store, deleteProfile } from "./save.js";
import { STOPS } from "./visits.js";
import { SPOTS, HOUSES, ROADS, CULS } from "./town.js";
import { panel, h, btn, coin, toast, confetti, closeAll } from "./ui.js";
import { speak, sfx, Music, unlockAudio } from "./audio.js";
import { openWorkbench, openShop } from "./hustles/yardsale.js";
import { openStandSpot } from "./hustles/lemonade.js";
import { film } from "./hustles/influencer.js";
import { G } from "./ctx.js";
import { HEROES } from "./bodies.js";
import { openSelect } from "./select.js";
import { friendsHere } from "./friends.js";
import { openBank, openInvest, openOnline, overnight as moneyNight } from "./money.js";
import { isTeen } from "./state.js";

const AVATARS = ["🦁", "🐼", "🦄", "🐸", "🐯", "🐙", "🦋", "🐬"];

// ---------------------------------------------------------------- title + profiles
export function titleScreen(onPlay) {
  closeAll();
  Music.scene("title");
  const p = panel({ cls: "title", noClose: true, say: false, modal: true });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "logo" }, h("div", { class: "sun" }, "☀️"), h("h1", null, "Summer ", h("span", null, "Cash"), " Dash"), h("p", null, "Lemonade · Yard sales · Odd jobs · ShineCam")));
    const row = h("div", { class: "profiles" });
    profiles().forEach((pr, i) => {
      if (pr) row.append(h("div", { class: "prof" },
        h("button", { class: "tap profbtn", onclick: () => { unlockAudio(); sfx.tap(); use(i); p.close(true); onPlay(); } },
          h("div", { class: "av" }, pr.hero ? h("span", { class: "avface" }, h("img", { class: "avhero", src: "assets/heroes/" + pr.hero + ".png", alt: "" })) : null, h("span", { class: "avan" }, pr.avatar)),
          h("div", { class: "pn" }, pr.name), h("small", null, "Day " + pr.day + (pr.dream ? " · " + E.DREAMS[pr.dream].icon : ""))),
        h("button", { class: "del", title: "Delete", onclick: () => confirmDelete(i, draw) }, "🗑️")));
      else row.append(h("div", { class: "prof" }, h("button", { class: "tap profbtn new", onclick: () => { unlockAudio(); newKid(i, () => { p.close(true); onPlay(); }); } }, h("div", { class: "av" }, "➕"), h("div", { class: "pn" }, "New player"))));
    });
    b.append(row);
    b.append(h("div", { class: "seal" }, h("img", { src: "assets/ctsg-seal-games.png", alt: "CTSG" })));
    b.append(h("div", { class: "gearhint" }, h("button", { class: "iconbtn gear", ...holdHandlers(() => grownups()) }, "⚙️"), h("small", null, "Grown-ups: hold for 3 seconds")));
  };
  draw();
  speak("Summer Cash Dash! Who's playing?", "title");
}
function confirmDelete(i, redraw) {
  const p = panel({ title: "Delete " + profiles()[i].name + "?", icon: "🗑️", say: false });
  p.body.append(h("p", null, "This erases their whole summer. Ask a grown-up first!"),
    h("div", { class: "row" }, btn("Keep it", () => p.close(), { icon: "✋", cls: "go" }), btn("Delete", () => { deleteProfile(i); p.close(); redraw(); }, { icon: "🗑️" })));
}
// 2026-12-10 (user): ages 4 to 13. "little" (4-6) gets helper mode; "teen" (13) gets the investing app.
export const AGES = [["little", "4 to 6", "🐣"], ["mid", "7 to 9", "🐥"], ["big", "10 to 12", "🦅"], ["teen", "13", "🚀"]];
function newKid(i, done) {
  let name = "", age = null, avatar = AVATARS[i * 2 % AVATARS.length], hero = null, p = null;
  // step 1: the 3D line-up (select.js); the title screen's panels hide behind it
  const ov = document.getElementById("overlays");
  const pickHero = () => { ov.style.visibility = "hidden"; openSelect(hero, (id) => { ov.style.visibility = ""; hero = id; details(); }); };
  // step 2: name, animal, age. The picked kid shows as a picture (standing, no name under it).
  const details = () => {
    if (!p || p.closed) p = panel({ title: "New player", icon: "✨", wide: true, sayKey: "newkid2", sayText: "What's your name? How old are you?" });
    draw();
  };
  const draw = () => {
    const b = p.clear();
    const inp = h("input", { class: "name", maxlength: 12, placeholder: "Your name", value: name });
    inp.addEventListener("input", () => { name = inp.value; });
    b.append(h("div", { class: "row picked" },
      h("button", { class: "tap heropick sel", title: "Pick someone else", onclick: () => { sfx.tap(); name = inp.value; pickHero(); } }, h("img", { src: "assets/heroes/" + hero + ".png", alt: "" })),
      h("div", null, h("label", null, "Name"), inp, h("button", { class: "linkbtn", onclick: () => { sfx.tap(); name = inp.value; pickHero(); } }, "🔄 Pick someone else"))));
    b.append(h("label", null, "Pick your animal"), h("div", { class: "row wrap" }, AVATARS.map((a) => h("button", { class: "tap avpick" + (a === avatar ? " sel" : ""), onclick: () => { avatar = a; name = inp.value; draw(); } }, a))));
    b.append(h("label", null, "How old are you?"), h("div", { class: "row wrap" },
      AGES.map(([k, label, icon]) => btn(label, () => { age = k; name = inp.value; draw(); }, { icon, cls: age === k ? "sel" : "" }))));
    b.append(btn("Let's go!", () => {
      name = (inp.value || "").trim() || "Player " + (i + 1);
      if (!age) { toast("Pick how old you are!", { icon: "🎂", say: true, key: "needage" }); return; }
      newProfile(i, name, age, avatar, hero); use(i); p.close(true); pickDream(true, done);
    }, { icon: "🚀", cls: "go" }));
  };
  pickHero();
}

// ---------------------------------------------------------------- dreams
export function pickDream(first, done) {
  const p = panel({ title: first ? "What's your summer dream?" : "Pick your next dream!", icon: "🌟", noClose: first, wide: true, sayKey: "dream", sayText: "What do you want to save up for?" });
  const grid = h("div", { class: "grid" });
  for (const id in E.DREAMS) {
    if (S.dreamsOwned.includes(id)) continue;
    const d = E.DREAMS[id];
    grid.append(h("button", { class: "tap card dream", onclick: () => { sfx.yay(); S.dream = id; save(); p.close(true); if (first) intro(done); else { G.hud(); done && done(); } } },
      h("div", { class: "ci" }, d.icon), h("div", { class: "cn" }, d.name), h("div", { class: "cs" }, coin(d.cost)), h("small", null, d.perk)));
  }
  if (!grid.children.length) { p.body.append(h("p", { class: "say" }, "You got EVERY dream! You're a superstar! 🌟"), btn("Yay!", () => { p.close(true); done && done(); }, { cls: "go" })); return; }
  p.body.append(grid);
}
function intro(done) {
  const d = E.DREAMS[S.dream];
  const p = panel({ title: "Summer break!", icon: "🏖️", noClose: true, sayKey: "intro", sayText: `It's summer break! You have ${E.SUMMER_DAYS} days to earn money for ${d.name}. Put money in your piggy bank to save for it!` });
  p.body.append(h("div", { class: "big center" }, "☀️ " + E.SUMMER_DAYS + " days of summer! ☀️"),
    h("p", null, "Earn money with ", h("b", null, "odd jobs"), ", a ", h("b", null, "lemonade stand"), ", ", h("b", null, "yard-sale flips"), " and ", h("b", null, "ShineCam videos"), "."),
    h("p", null, "Save in your piggy bank 🐷 for ", h("b", null, d.icon + " " + d.name), " (", coin(d.cost), ")."),
    btn("Start summer!", () => { p.close(true); done(); }, { icon: "☀️", cls: "go" }));
}
export function buyDream() {
  const d = E.DREAMS[S.dream];
  if (!d || S.jars.save < d.cost) return;
  S.jars.save -= d.cost;
  S.dreamsOwned.push(S.dream);
  sticker("dream");
  confetti(90); sfx.yay();
  const got = S.dream; S.dream = null; save();
  G.refreshWorld();
  const p = panel({ title: "You got " + d.name + "!", icon: d.icon, noClose: true, sayKey: "gotdream", sayText: `Hooray! You saved up and got ${d.name}! ${d.perk}` });
  // 2026-12-12 (user): got it early? The summer keeps going: explore, earn and save for the next dream till day 30
  const left = E.SUMMER_DAYS - S.day;
  p.body.append(h("div", { class: "bigicon" }, d.icon), h("p", { class: "big center" }, "You saved up for it! 🎉"), h("p", { class: "center" }, d.perk),
    left > 0 ? h("p", { class: "center" }, "And there are still ", h("b", null, left + " days"), " of summer left to explore, earn and save for your next dream!") : "",
    // 2026-12-12 (user): "we should have the option to enjoy it": play with it now (pick the next dream first)
    h("div", { class: "row" },
      btn("Try it now!", () => { p.close(true); pickDream(false, () => G.enjoyDream && G.enjoyDream(got)); }, { icon: "▶️", cls: "go" }),
      btn("Pick my next dream", () => { p.close(true); pickDream(false); }, { icon: "🌟" })));
  tip("dream", "Saving a little every day adds up to something big!");
  return got;
}

// 2026-12-12 (user: "once the summer saving goal is met we should be able to obtain our goal, even if we have days
// left in the summer"): the moment the piggy bank reaches the dream's price, any day, offer it straight away. "Keep
// saving" waits till tomorrow to ask again; the 🐷 bar at the top says "Tap to get it!" meanwhile.
export function dreamReady() {
  const d = S.dream && E.DREAMS[S.dream];
  if (!d || S.jars.save < d.cost) return;
  if (S.daily) S.daily.dreamAsk = S.dream;
  save();
  confetti(40); sfx.yay();
  const p = panel({ title: "You did it!", icon: d.icon, noClose: true, sayKey: "dreamready", sayText: `You saved enough for ${d.name}! Do you want to get it now?` });
  p.body.append(h("div", { class: "bigicon" }, d.icon),
    h("p", { class: "big center" }, "You saved $" + S.jars.save + " for " + d.name + "!"),
    h("p", { class: "center" }, "It costs $" + d.cost + ". Get it now and enjoy it for the rest of summer" + (S.jars.save > d.cost ? ", with $" + (S.jars.save - d.cost) + " left in your piggy bank." : ".")),
    h("div", { class: "row" },
      btn("Get it now!", () => { p.close(true); buyDream(); }, { icon: d.icon, cls: "go big" }),
      btn("Keep saving", () => p.close(true), { icon: "🐷" })));
}

// ---------------------------------------------------------------- home
export function openHome() {
  const p = panel({ title: "Home", icon: "🏠", wide: true, sayKey: "home", sayText: "You're home! What do you want to do?" });
  const late = S.time >= 17;
  const grid = h("div", { class: "grid" });
  const tile = (icon, name, sub, fn, cls) => grid.append(h("button", { class: "tap card " + (cls || ""), onclick: () => { sfx.tap(); fn(); } }, h("div", { class: "ci" }, icon), h("div", { class: "cn" }, name), sub ? h("small", null, sub) : null));
  tile("🐷", "My jars", "Save · Spend · Give", () => { p.close(true); openJars(); });
  if (S.dreamsOwned.length) tile("🌟", "My dreams", "Play with what you saved for", () => { p.close(true); G.openMyDreams && G.openMyDreams(); });
  tile("📺", "TV news", "Weather + what's hot", () => { p.close(true); tvNews(); });
  tile("🔨", "Workbench", "Clean + fix things", () => { p.close(true); openWorkbench(); });
  tile("🏷️", "My yard sale", "Sell from your yard", () => { p.close(true); openShop("home"); });
  // 2026-12-10: selling online (a grown-up posts it), the bank's CDs, and (teens) the investing app
  tile("💻", "Sell online", "Bidaroo, with a grown-up", () => { p.close(true); openOnline(); });
  tile("🏦", "The bank", "CDs grow your savings", () => { p.close(true); openBank(); });
  if (isTeen()) tile("🌱", "Sprout Invest", "Investing, with a grown-up", () => { p.close(true); openInvest(); });
  if (S.backpack.length && S.videosToday.length < E.VIDEOS_PER_DAY) tile("📦", "Film an unboxing", "ShineCam video", () => { p.close(true); film("unbox"); });
  tile("🛏️", "Go to bed", late ? "End the day" : "It's still early!", () => { p.close(true); confirmBed(); }, late ? "hot" : "");
  p.body.append(grid);
}
// 2026-12-10: the laptop on the desk in your room (home.js): the online things in one place
export function openComputer() {
  const p = panel({ title: "My computer", icon: "💻", wide: true });
  const grid = h("div", { class: "grid" });
  const tile = (icon, name, sub, fn) => grid.append(h("button", { class: "tap card", onclick: () => { sfx.tap(); p.close(true); fn(); } }, h("div", { class: "ci" }, icon), h("div", { class: "cn" }, name), h("small", null, sub)));
  tile("🏷️", "Bidaroo", "Sell online, with a grown-up", openOnline);
  tile("🏦", "The bank", "Your CDs", openBank);
  if (isTeen()) tile("🌱", "Sprout Invest", "Investing, with a grown-up", openInvest);
  tile("📺", "Sunny Hollow News", "Weather + what's hot", tvNews);
  p.body.append(grid);
}
export function confirmBed() {
  if (S.time >= 17) { G.endDay(); return; }
  const p = panel({ title: "Go to bed already?", icon: "🛏️", sayKey: "bed" });
  p.body.append(h("p", null, "It's only " + clockText() + ". You can still earn money today!"),
    h("div", { class: "row" }, btn("Keep playing", () => p.close(), { icon: "☀️", cls: "go" }), btn("Sleep now", () => { p.close(true); G.endDay(); }, { icon: "😴" })));
}
G.tvNews = () => tvNews();   // (homelife.js: the news panel from the sofa)
export function tvNews() {
  const W = E.WEATHER[S.daily.weather], F = E.WEATHER[S.forecast], hot = S.daily.market.hot;
  const text = `Today is ${W.name}. Tomorrow will be ${F.name}. ${E.SHOPS[hot.shop].name} really wants ${E.CATS[hot.cat].name} today. On ShineCam, everyone loves ${E.TOPICS[S.daily.trend].name}!`;
  const p = panel({ title: "Sunny Hollow News", icon: "📺", sayKey: "tv", sayText: text });
  p.body.append(h("div", { class: "news" },
    h("div", null, "Today: ", h("b", null, W.icon + " " + W.name), S.daily.weather === "hot" ? " Lemonade weather!" : S.daily.weather === "rainy" ? " Hot cocoa weather!" : ""),
    h("div", null, "Tomorrow: ", h("b", null, F.icon + " " + F.name)),
    h("div", null, "🔥 ", E.SHOPS[hot.shop].name, " really wants ", h("b", null, E.CATS[hot.cat].icon + " " + E.CATS[hot.cat].name)),
    h("div", null, "📱 ShineCam trend: ", h("b", null, E.TOPICS[S.daily.trend].icon + " " + E.TOPICS[S.daily.trend].name)),
    E.isWeekend(S.day) ? h("div", null, "⛺ The Flea Market is open today!") : h("div", null, "⛺ Flea Market opens on the weekend.")));
}

// The treehouse bookshelf: one short money idea a day (matched to the kid's age)
// (the last field = Grandma Lou's clip for that page, granny.js book_*)
const BOOK = [
  ["🐷", "Pay yourself first", "When you earn money, put some in your Save jar before you spend any. Future you says thanks!", "book_payfirst"],
  ["🌱", "Money can grow", "Savings in the piggy bank or a bank CD earn interest: money that grows while you sleep.", "book_grow"],
  ["🧺", "Don't put all your eggs in one basket", "An index fund owns a little of lots of companies. If one has a bad day, the others help.", "book_eggs"],
  ["📅", "Little and often", "Putting in the same small amount every day adds up, and you don't have to guess the best day.", "book_little"],
  ["🤝", "Partners share", "Business partners agree on the split BEFORE they start. Then everyone's happy at the end.", "book_partners"],
  ["💻", "Watch the fees", "Selling online reaches more buyers, but fees and shipping come out of what you get.", "book_fees"],
  ["🏷️", "Buy low, sell high", "Buy something cheap, fix it up, sell it where it's worth the most. That's profit!", "book_buylow"],
  ["💝", "Giving feels good", "Sharing some of what you earn helps your whole town, and neighbors remember.", "book_giving"]
];
export function moneyBook() {
  const [icon, title, text, key] = BOOK[(S.day + S.totals.videos) % BOOK.length];
  const p = panel({ title, icon, sayKey: key, sayText: title + ". " + text });
  p.body.append(h("div", { class: "bigicon" }, icon), h("p", { class: "center big" }, text), btn("Cool!", () => p.close(), { icon: "👍", cls: "go" }));
}

// ---------------------------------------------------------------- jars
export function openJars() {
  const p = panel({ title: "My money jars", icon: "🐷", wide: true, sayKey: "jars", sayText: "Your money jars. Spend, save, and give." });
  const draw = () => {
    const b = p.clear();
    const d = S.dream && E.DREAMS[S.dream];
    b.append(h("div", { class: "jars" },
      jar("🛍️", "Spend", S.wallet, "Money in your wallet"),
      jar("🐷", "Save", S.jars.save, d ? "For " + d.icon + " " + d.name : "Your piggy bank"),
      jar("💝", "Give", S.jars.give, "For the shelter + garden")));
    if (d) {
      const pct = Math.min(100, Math.round(S.jars.save / d.cost * 100));
      b.append(h("div", { class: "thermo big" }, h("div", { class: "fill", style: { width: pct + "%" } }), h("span", null, d.icon + " $" + S.jars.save + " / $" + d.cost)));
      if (S.jars.save >= d.cost) b.append(btn("Get " + d.name + "!", () => { p.close(true); buyDream(); }, { icon: d.icon, cls: "go big" }));
    } else b.append(btn("Pick a dream", () => { p.close(true); pickDream(false); }, { icon: "🌟", cls: "go" }));
    b.append(h("p", { class: "hint" }, "Move money from your wallet:"));
    b.append(h("div", { class: "row wrap" },
      btn("$1 to Save", () => move("save", 1), { icon: "🐷", cls: "sm", disabled: S.wallet < 1 }),
      btn("$5 to Save", () => move("save", 5), { icon: "🐷", cls: "sm", disabled: S.wallet < 5 }),
      btn("$1 to Give", () => move("give", 1), { icon: "💝", cls: "sm", disabled: S.wallet < 1 }),
      btn("$5 to Give", () => move("give", 5), { icon: "💝", cls: "sm", disabled: S.wallet < 5 })));
    b.append(h("p", { class: "fine" }, "🐷 Money in the piggy bank grows a little every night!"));
    b.append(h("div", { class: "row wrap" },
      btn("The bank: CDs", () => { p.close(true); openBank(); }, { icon: "🏦", cls: "sm", sub: S.cds.length ? S.cds.length + " open" : "" }),
      isTeen() ? btn("Sprout Invest", () => { p.close(true); openInvest(); }, { icon: "🌱", cls: "sm" }) : null));
  };
  const move = (to, n) => { if (S.wallet < n) return; S.wallet -= n; S.jars[to] += n; if (to === "save") S.totals.saved += n; sfx.coin(); save(); G.hud(); draw(); };
  draw();
}
function jar(icon, name, n, sub) { return h("div", { class: "jar" }, h("div", { class: "ji" }, icon), h("div", { class: "jn" }, name), coin(n, true), h("small", null, sub)); }

// ---------------------------------------------------------------- end of day
export function recap(done) {
  const r = endDay();
  const p = panel({ title: "Day " + r.day + " is done!", icon: "🌙", noClose: true, wide: true, sayKey: "recap", sayText: `Day ${r.day} is done! You earned $${r.totalEarned} today.` });
  const LBL = { jobs: ["🧽", "Odd jobs"], lemonade: ["🍋", "Lemonade"], flips: ["🏷️", "Flips"], sponsor: ["🤝", "Sponsors"], gift: ["💝", "Gifts"], shine: ["📱", "ShineCam"], invest: ["🌱", "Sold investments"] };
  const SL = { supplies: ["🍋", "Supplies"], upgrades: ["⭐", "Upgrades"], flips: ["🏷️", "Yard-sale buys"], fixing: ["🔧", "Fixing"], treats: ["🍦", "Treats"],
    chipin: ["🤝", "Chipped in (business)"], invest: ["🌱", "Invested"], partner: ["🤝", (r.partner ? r.partner.name + "'s" : "Partner's") + " share"], cousin: ["👧", (r.cousin ? r.cousin.name + "'s" : "Cousin's") + " half"] };
  LBL.chores = ["🧹", "Chores for Mom"];
  const b = p.body;
  const rows = h("div", { class: "recap" });
  for (const k in r.earned) if (r.earned[k]) rows.append(h("div", { class: "rr" }, h("span", null, LBL[k] ? LBL[k][0] + " " + LBL[k][1] : k), h("span", { class: "plus" }, "+$" + r.earned[k])));
  for (const k in r.spent) if (r.spent[k]) rows.append(h("div", { class: "rr" }, h("span", null, SL[k] ? SL[k][0] + " " + SL[k][1] : k), h("span", { class: "minus" }, "-$" + r.spent[k])));
  if (!rows.children.length) rows.append(h("div", { class: "rr" }, "A quiet day! Tomorrow's a new chance. ☀️"));
  b.append(rows);
  b.append(h("div", { class: "rtotal" }, r.profit >= 0 ? "Today you made " : "Today you spent ", coin(Math.abs(r.profit), true), r.profit > 0 ? " 🎉" : ""));
  if (r.views) b.append(h("div", { class: "shine" }, `📱 Your videos got ${r.views} views! +${r.followersGained} followers (now ${r.followers})`));
  for (const sp of r.newSponsors) b.append(h("div", { class: "shine big" }, `🤝 ${sp.icon} ${sp.name} wants to sponsor you! +$${sp.bonus}, then $${sp.daily} every day`));
  // a joint venture with a friend: what the business made and how it was split
  if (r.partner) {
    const P = r.partner;
    b.append(h("div", { class: "venture on" }, h("div", { class: "vi" }, P.icon),
      P.kind === "shine" ? h("div", null, h("b", null, P.ventureName + " with " + P.name), h("p", null, "Your videos reached " + P.name + "'s fans too!"))
        : h("div", null, h("b", null, P.ventureName + " with " + P.name), h("p", null, "The business made ", coin(P.made, true), ". You keep ", h("b", null, P.mine + "%"), " and ", P.name, " gets ", coin(P.share, true), "."))));
    if (P.kind !== "shine") tip("split", "Partners split the money the way they agreed. A fair deal means your friend will want to team up again!");
  }
  // round 3: working with your cousin, split 50/50
  if (r.cousin) {
    const C = r.cousin;
    b.append(h("div", { class: "venture on" }, h("div", { class: "vi" }, "👧"),
      h("div", null, h("b", null, "Teamwork with " + C.name), h("p", null, "You two made ", coin(C.made, true), " together. Split 50/50, ", C.name, " gets ", coin(C.share, true), "."))));
    tip("cousinsplit", "Working together, you split the money evenly. Half each is fair when you both do the work!");
  }
  b.append(btn("Next", () => { p.close(true); splitScreen(r, done); }, { icon: "➡️", cls: "go" }));
  if (r.profit > 0) sfx.yay();
}
function splitScreen(r, done) {
  const total = r.toSplit;
  if (total <= 0) return overnight(done);
  const sp = settings().split;
  let save = Math.round(total * sp[1] / 100), give = Math.round(total * sp[2] / 100);
  if (save + give > total) give = Math.max(0, total - save);
  const p = panel({ title: "Split your money!", icon: "🐷", noClose: true, wide: true, sayKey: "split", sayText: `You made $${total} today. How much goes in each jar?` });
  const draw = () => {
    const b = p.clear();
    const spend = total - save - give;
    b.append(h("p", { class: "center" }, "You made ", coin(total, true), " today. Where should it go?"));
    const col = (icon, name, val, set, can) => h("div", { class: "jar" }, h("div", { class: "ji" }, icon), h("div", { class: "jn" }, name), coin(val, true),
      set ? h("div", { class: "row" }, btn("", () => { set(-1); }, { icon: "➖", cls: "sm", disabled: val <= 0 }), btn("", () => { set(1); }, { icon: "➕", cls: "sm", disabled: !can })) : h("small", null, "the rest"));
    b.append(h("div", { class: "jars" },
      col("🛍️", "Spend", spend, null),
      col("🐷", "Save", save, (d) => { save = Math.max(0, save + d); draw(); }, spend > 0),
      col("💝", "Give", give, (d) => { give = Math.max(0, give + d); draw(); }, spend > 0)));
    b.append(h("div", { class: "row" }, btn("Use my usual split", () => { save = Math.round(total * sp[1] / 100); give = Math.round(total * sp[2] / 100); if (save + give > total) give = Math.max(0, total - save); draw(); }, { icon: "🔁", cls: "sm" })));
    b.append(btn("Done", () => { applySplit(save, give); p.close(true); if (give > 0) tip("give", "Giving helps your whole town. Visit the shelter or garden to use your Give jar!"); overnight(done); }, { icon: "✅", cls: "go" }));
  };
  draw();
}
function overnight(done) {
  const n = interest();
  const night = moneyNight();   // CDs, online bids, the market (money.js)
  const p = panel({ title: "Good night! 😴", icon: "🌙", noClose: true, wide: night.length > 1, sayKey: n ? "piggy" : "night", sayText: n ? `While you slept, your piggy bank grew by $${n}!` : "Good night!" });
  const b = p.body;
  if (n) { b.append(h("div", { class: "big center" }, "🐷 Your piggy bank grew ", coin(n, true), "!")); tip("interest", "When you leave money saved, it can grow. That's called interest!"); }
  else if (S.jars.save > 0) b.append(h("p", { class: "center" }, "Save $10 or more and your piggy bank will start to grow every night! 🐷"));
  if (night.length) b.append(h("div", { class: "nightlist" }, night.map((l) => h("div", { class: "nl" + (l.big ? " big" : "") }, h("span", null, l.icon), h("span", null, l.text)))));
  if (night.some((l) => l.big)) { confetti(40); sfx.yay(); }
  G.hud();
  const F = E.WEATHER[S.forecast];
  b.append(h("p", { class: "center" }, "Tomorrow: " + F.icon + " " + F.name + (S.forecast === "hot" ? " (lemonade day!)" : S.forecast === "rainy" ? " (hot cocoa day!)" : "")));
  const d = S.dream && E.DREAMS[S.dream];
  if (d) b.append(h("div", { class: "thermo" }, h("div", { class: "fill", style: { width: Math.min(100, S.jars.save / d.cost * 100) + "%" } }), h("span", null, d.icon + " $" + S.jars.save + " / $" + d.cost)));
  b.append(btn("Wake up!", () => {
    p.close(true);
    const summerOver = nextDay();
    const go = () => { if (summerOver) summerReport(() => { startDay(); done(); }); else { startDay(); done(); } };
    if (S.pendingWeek) { const w = S.pendingWeek; S.pendingWeek = null; weekReport(w, go); } else go();
  }, { icon: "☀️", cls: "go" }));
}
// 2026-12-10 round 3 (user): "each week is a month and we get a weekly production report." What your businesses made this
// week, and how it compares with last week (an arrow per line).
export function weekReport(w, done) {
  const prev = S.weeks[S.weeks.indexOf(w) - 1] || null;
  const p = panel({ title: "Week " + w.week + " production report", icon: "📊", noClose: true, wide: true, sayKey: "weekly",
    sayText: `Week ${w.week} is in the books! You earned $${w.earned} this week.` });
  const arrow = (k) => !prev ? "" : w[k] > prev[k] ? " ⬆️" : w[k] < prev[k] ? " ⬇️" : " ➡️";
  const row = (icon, name, k, money) => h("div", { class: "rr" }, h("span", null, icon + " " + name), h("b", null, (money ? "$" : "") + w[k] + arrow(k)));
  p.body.append(h("p", { class: "center" }, `Days ${w.from} to ${w.to}` + (prev ? " (arrows: compared with last week)" : "")),
    h("div", { class: "recap" },
      row("💰", "Earned", "earned", true),
      row("🥤", "Cups of lemonade", "cups"),
      row("🧽", "Jobs done", "jobs"),
      row("🧹", "Chores at home", "chores"),
      row("🏷️", "Yard-sale flips", "flips"),
      row("📱", "Videos posted", "videos"),
      row("🐷", "Put in savings", "saved", true),
      row("🌱", "Interest earned", "interest", true),
      row("💝", "Given", "given", true)),
    h("div", { class: "rtotal" }, "Piggy bank now: ", coin(w.piggy, true)));
  // a loan from your cousin: this week's interest (the intro to interest)
  if (w.loanInterest) p.body.append(h("div", { class: "venture on" }, h("div", { class: "vi" }, "💵"),
    h("div", null, h("b", null, "Interest on your loan: +$" + w.loanInterest), h("p", null, "You owe your cousin ", coin(w.loanOwed, true), " now. Pay it back soon so it stops growing!"))));
  const best = [["cups", "Lemonade was your big seller!"], ["jobs", "Odd jobs paid the most bills!"], ["flips", "You're a flipping pro!"], ["videos", "ShineCam star of the week!"]]
    .sort((a, b) => (w[b[0]] || 0) - (w[a[0]] || 0))[0];
  if (w.earned > 0) p.body.append(h("p", { class: "say center" }, "⭐ " + best[1]));
  tip("weekly", "Businesses look at their numbers every month to see what's working. Do more of what earns the most!");
  p.body.append(btn("Next", () => { p.close(true); done(); }, { icon: "➡️", cls: "go" }));
}
export function summerReport(done) {
  const t = S.totals;
  // (the bars doubled with the 30-day summer, 2026-12-10)
  const stars = [t.earned >= 600, t.saved >= 200, t.given >= 40, S.dreamsOwned.length > 0, S.followers >= 150].filter(Boolean).length;
  confetti(100); sfx.yay();
  const p = panel({ title: "Summer Report", icon: "🏖️", noClose: true, wide: true, sayKey: "report", sayText: `Summer break is over! You earned $${t.earned}, saved $${t.saved}, and gave $${t.given}. You got ${stars} stars!` });
  p.body.append(h("div", { class: "stars big center" }, "⭐".repeat(stars) + "☆".repeat(5 - stars)),
    h("div", { class: "recap" },
      h("div", { class: "rr" }, h("span", null, "💰 Earned"), h("b", null, "$" + t.earned)),
      h("div", { class: "rr" }, h("span", null, "🐷 Saved"), h("b", null, "$" + t.saved)),
      h("div", { class: "rr" }, h("span", null, "🐷 Piggy bank grew"), h("b", null, "$" + t.interest)),
      h("div", { class: "rr" }, h("span", null, "💝 Given"), h("b", null, "$" + t.given)),
      h("div", { class: "rr" }, h("span", null, "🥤 Cups sold"), h("b", null, t.cups)),
      h("div", { class: "rr" }, h("span", null, "🏷️ Flips"), h("b", null, t.flips + " (+$" + t.flipProfit + ")")),
      h("div", { class: "rr" }, h("span", null, "📱 Followers"), h("b", null, S.followers)),
      h("div", { class: "rr" }, h("span", null, "🌟 Dreams"), h("b", null, S.dreamsOwned.map((d) => E.DREAMS[d].icon).join(" ") || "Still saving!"))),
    h("p", { class: "center" }, "You can keep playing as long as you like!"),
    btn("Keep playing!", () => { p.close(true); done(); }, { icon: "☀️", cls: "go" }));
}

// ---------------------------------------------------------------- pause, stickers, map
export function pauseMenu() {
  const p = panel({ title: "Paused", icon: "⏸️", sayKey: "paused", sayText: "Paused." });
  p.body.append(
    btn("Keep playing", () => p.close(), { icon: "▶️", cls: "go" }),
    btn("Sticker book", () => { p.close(true); stickerBook(); }, { icon: "📒" }),
    btn("Money jars", () => { p.close(true); openJars(); }, { icon: "🐷" }),
    btn(settings().musicOn ? "Music: on" : "Music: off", (e) => { const on = Music.toggle(); e.currentTarget.querySelector(".bl").firstChild.textContent = on ? "Music: on" : "Music: off"; }, { icon: "🎵" }),
    btn("Save and quit", () => { save(); p.close(true); G.quit(); }, { icon: "🏠" }),
    h("div", { class: "gearhint" }, h("button", { class: "iconbtn gear", ...holdHandlers(() => grownups()) }, "⚙️"), h("small", null, "Grown-ups: hold for 3 seconds")));
}
export function stickerBook() {
  const p = panel({ title: "Sticker book", icon: "📒", wide: true, sayKey: "stickers", sayText: `You have ${S.stickers.length} stickers!` });
  const grid = h("div", { class: "stickers" });
  for (const id in E.STICKERS) {
    const st = E.STICKERS[id], got = S.stickers.includes(id);
    grid.append(h("div", { class: "sticker" + (got ? " got" : "") }, h("div", { class: "si" }, got ? st.icon : "❔"), h("small", null, got ? st.name : "???")));
  }
  p.body.append(grid);
}
const MAP_PLACES = () => [
  ...STOPS.map(([name],i)=>["stop"+i,"🚌","Bus • "+name]),
  ["home", "🏠", "Home"], ["grandma", "👵", "Grandma Lou"], ["market", "🛒", "Corner Market"], ["toyswap", "🧸", "Toy Swap"], ["cards", "🃏", "Cards & Games"],
  ["antique", "🕰️", "Miss Ruby's Antiques"], ["sports", "⚽", "Sports Swap"], ["flea", "⛺", "Flea Market"], ["fountain", "⛲", "Fountain"],
  ["skate", "🛹", "Skate ramp"], ["shelter", "🐾", "Animal Shelter"], ["garden", "🌻", "Community Garden"],
  ["stand_park", "🍋", "Park"], ["stand_pool", "🏊", "Pool"], ["stand_field", "⚾", "Ball field"], ["sale", "🏷️", "Nearest yard sale"], ["job", "❗", "Nearest job"],
  ...friendsHere.map((o) => ["friend_" + o.f.id, o.f.icon, o.f.name + " (friend)"])
];
export function openMap() {
  const p = panel({ title: "Map", icon: "🗺️", wide: true, cls: "mappanel", sayKey: "map", sayText: "Map. Tap a place and follow the arrow!" });
  const S2 = 300, cv = h("canvas", { width: S2, height: S2, class: "mapcv" });
  const g = cv.getContext("2d");
  // (2026-12-12: wide enough for the cul-de-sacs out past the ring road)
  const k = S2 / 236, X = (x) => (x + 118) * k, Z = (z) => (z + 118) * k;
  g.fillStyle = "#95d5b2"; g.fillRect(0, 0, S2, S2);
  g.fillStyle = "#6c757d"; for (const r of ROADS) { g.fillRect(X(-68), Z(r - 4), 136 * k, 8 * k); g.fillRect(X(r - 4), Z(-68), 8 * k, 136 * k); }
  for (const c of CULS) { g.fillRect(X(Math.min(c.x0, c.x1) - 3), Z(c.z - 4), (Math.abs(c.x1 - c.x0) + 6) * k, 8 * k); g.beginPath(); g.arc(X(c.bulb.x), Z(c.bulb.z), c.bulb.r * k, 0, 7); g.fill(); }
  g.fillStyle = "#f3e3c3"; g.fillRect(X(-14), Z(-14), 28 * k, 28 * k);
  g.fillStyle = "#48cae4"; g.fillRect(X(32), Z(-46), 16 * k, 9 * k);
  for (const hs of HOUSES) { g.fillStyle = "#" + hs.roof.toString(16).padStart(6, "0"); g.fillRect(X(hs.x - 4), Z(hs.z - 3.5), 8 * k, 7 * k); }
  g.font = "16px 'Segoe UI Emoji','Apple Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  const where = (id) => G.resolve(id);
  for (const [id, icon] of MAP_PLACES()) { const t = where(id); if (t) g.fillText(icon, X(t.x), Z(t.z)); }
  g.fillStyle = "#ff006e"; g.beginPath(); g.arc(X(G.pos.x), Z(G.pos.z), 6, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
  cv.addEventListener("click", (e) => {
    const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * S2, mz = (e.clientY - r.top) / r.height * S2;
    let best = null, bd = 1e9;
    for (const [id] of MAP_PLACES()) { const t = where(id); if (!t) continue; const d = Math.hypot(X(t.x) - mx, Z(t.z) - mz); if (d < bd) { bd = d; best = id; } }
    if (best && bd < 30) { p.close(true); G.setGuide(best, true); }
  });
  const list = h("div", { class: "maplist" });
  for (const [id, icon, name] of MAP_PLACES()) {
    if (!where(id)) continue;
    list.append(btn(name, () => { p.close(true); G.setGuide(id, true); }, { icon, cls: "sm" }));
  }
  p.body.append(h("div", { class: "mapwrap" }, cv, list));
}

// ---------------------------------------------------------------- giving
export function openGive(where) {
  const title = where === "shelter" ? "Happy Paws Shelter" : "Community Garden";
  const p = panel({ title, icon: where === "shelter" ? "🐾" : "🌻", wide: true, sayKey: "give", sayText: title + ". Use your Give jar to help!" });
  const draw = () => {
    const b = p.clear();
    b.append(h("div", { class: "row spread" }, h("span", null, "💝 Give jar: ", coin(S.jars.give, true)), S.wallet > 0 ? btn("Put $1 from wallet in", () => { S.wallet--; S.jars.give++; sfx.coin(); G.hud(); draw(); }, { icon: "➕", cls: "sm" }) : null));
    for (const gv of E.GIVE.filter((q) => q.where === where)) {
      const done = S.gives[gv.id];
      const have = Math.min(gv.cost, S.jars.give);
      b.append(h("div", { class: "item" + (done ? " owned" : "") }, h("span", { class: "ii" }, gv.icon), h("div", null, h("b", null, gv.name), h("div", { class: "thermo sm" }, h("div", { class: "fill", style: { width: (done ? 100 : have / gv.cost * 100) + "%" } }), h("span", null, done ? "Done! 💖" : "$" + gv.cost))),
        done ? null : btn("Give $" + gv.cost, () => {
          if (S.jars.give < gv.cost) { toast(`You need $${gv.cost} in your Give jar. Keep saving for it!`, { icon: "💝", say: true, key: "needgive" }); return; }
          S.jars.give -= gv.cost; S.totals.given += gv.cost; S.gives[gv.id] = true;
          sticker("give"); if (Object.keys(S.gives).length >= 3) sticker("givemore");
          confetti(50); sfx.yay(); toast(gv.thanks, { icon: gv.icon, say: true, key: "thanks", ms: 4500 });
          tip("kind", "Neighbors notice when you help! People are a little nicer to you now.");
          save(); G.refreshWorld(); draw();
        }, { icon: "💝", cls: S.jars.give >= gv.cost ? "go" : "buy no" })));
    }
    if (where === "shelter") b.append(btn("Film pet tricks", () => { p.close(true); film("pets"); }, { icon: "🎬", disabled: S.videosToday.length >= E.VIDEOS_PER_DAY }));
  };
  draw();
}

// ---------------------------------------------------------------- ice cream
// 2026-12-10 (user): "ice cream we should be able to treat them and vice versa". With your cousin by you (the AI one,
// or your real cousin on their own screen): treat them too, or ask them to treat you.
export function iceCream() {
  const cz = G.cousinIce ? G.cousinIce() : null;   // { name, real } (cousin.js / coop.js)
  const p = panel({ title: "Ice cream truck!", icon: "🍦", sayKey: "icecream", sayText: "Ice cream! Two dollars." });
  p.body.append(h("p", null, "A treat costs ", coin(2), ". It gives you a sugar rush: you'll run super fast for a bit!"));
  const row = h("div", { class: "row wrap" });
  row.append(btn("Yes please!", () => { if (!G.pay(2, "treats")) return; p.close(true); G.iceRush(null); }, { icon: "🍦", cls: "go" }));
  if (cz) {
    row.append(btn(`Treat ${cz.name} too ($4)`, () => {
      if (!G.pay(4, "treats")) return;
      p.close(true); G.iceRush(null); G.treatCousin();
      toast(`You treated ${cz.name}! Sharing is sweet. 💖`, { icon: "🍦" });
    }, { icon: "💖" }));
    row.append(btn(`Ask ${cz.name} to treat you`, () => { p.close(true); G.askCousinTreat(); }, { icon: "🙏" }));
  }
  row.append(btn("No thanks", () => p.close(), { icon: "👋" }));
  p.body.append(row);
}
// a cone in your hand: the sugar rush. from = who bought it (null: you did)
G.iceRush = (from) => {
  sfx.yay(); G.boost = 40; sticker("icecream");
  G.player && G.player.emote("🍦", 2.5); G.player && G.player.cheer && G.player.cheer(1.2);
  if (from) toast(`${from} treated you to ice cream! Sugar rush! 🍦💨`, { icon: "🍦", ms: 4000 });
  else toast("Yum! Sugar rush! 🍦💨", { icon: "🍦", say: true, key: "yum" });
};

// ---------------------------------------------------------------- grown-ups
export function holdHandlers(fn) {
  let t = null;
  const start = (e) => { e.preventDefault(); e.currentTarget.classList.add("holding"); t = setTimeout(() => { t = null; fn(); }, 3000); };
  const stop = (e) => { e.currentTarget.classList.remove("holding"); if (t) { clearTimeout(t); t = null; } };
  return { onpointerdown: start, onpointerup: stop, onpointerleave: stop, onpointercancel: stop, oncontextmenu: (e) => e.preventDefault() };
}
export function grownups() {
  const st = settings();
  const p = panel({ title: "Grown-ups", icon: "⚙️", wide: true, say: false });
  const draw = () => {
    const b = p.clear();
    const tog = (label, key) => btn(label + ": " + (st[key] ? "on" : "off"), () => { st[key] = !st[key]; store(); draw(); }, { cls: "sm" + (st[key] ? " sel" : "") });
    b.append(h("h3", null, "Play time"), h("div", { class: "row wrap" }, [0, 15, 20, 30, 45, 60].map((m) => btn(m ? m + " min" : "No limit", () => { st.limitMin = m; store(); G.resetTimer(); draw(); }, { cls: "sm" + (st.limitMin === m ? " sel" : "") }))));
    b.append(h("h3", null, "Help"), h("div", { class: "row wrap" }, tog("Grandma Lou talks", "readAloud"), tog("Money tips", "tips"), tog("Music", "musicOn")));
    // 2026-12-10: investing trades + online listings ask a grown-up first (on unless switched off here)
    const ask = st.askGrownup !== false;
    b.append(h("h3", null, "Investing + selling online"), h("div", { class: "row wrap" },
      btn("Ask a grown-up first: " + (ask ? "on" : "off"), () => { st.askGrownup = !ask; store(); draw(); }, { cls: "sm" + (ask ? " sel" : "") })),
      h("p", { class: "fine" }, "Sprout Invest (teens, 13) and Bidaroo are pretend. With this on, every trade and listing shows a \"Grown-up says OK\" button."));
    const gfx = st.gfx || "auto";
    b.append(h("h3", null, "Graphics"), h("div", { class: "row wrap" }, [["auto", "Auto"], ["fancy", "Fancy (shadows)"], ["fast", "Fast (older tablets)"]].map(([k, label]) =>
      btn(label, () => { if (gfx === k) return; st.gfx = k; delete st.gfxStep; store(); if (S) save(); location.reload(); }, { cls: "sm" + (gfx === k ? " sel" : "") }))),
      h("p", { class: "fine" }, "Changing this reloads the game (your save is kept). Auto makes the picture lighter by itself on a slow device, and remembers it."));
    { const Q = G.quality; if (Q && Q.fps) b.append(h("p", { class: "fine" }, `This device right now: ${Math.round(Q.fps)} frames a second, picture level ${Q.steps - Q.i} of ${Q.steps}.`)); }
    b.append(h("h3", null, "Usual jar split (spend / save / give)"), h("div", { class: "row wrap" }, [[70, 20, 10], [60, 30, 10], [50, 40, 10], [50, 30, 20], [80, 10, 10]].map((s) => btn(s.join(" / "), () => { st.split = s; store(); draw(); }, { cls: "sm" + (st.split.join() === s.join() ? " sel" : "") }))));
    if (S) b.append(h("h3", null, "This player: " + S.name), h("div", { class: "row wrap" },
      btn("Helper mode: " + (S.helper ? "on" : "off"), () => { S.helper = !S.helper; save(); draw(); }, { cls: "sm" + (S.helper ? " sel" : "") })),
      h("div", { class: "row wrap" }, AGES.map(([k, label]) => btn("Age " + label, () => { S.age = k; save(); draw(); }, { cls: "sm" + (S.age === k ? " sel" : "") }))),
      h("p", { class: "fine" }, "Helper mode (for little ones): green ⬆️ arrows on good deals, no lemonade recipe, fewer choices."));
    b.append(h("h3", null, "About"), h("p", { class: "fine" }, "For kids 4 to 13. No ads, no accounts, no chat, nothing sent anywhere. Saves stay on this device. ShineCam, Bidaroo, Sprout Invest and every brand in the game are pretend; real social media, selling and investing need a grown-up. Summer Cash Dash teaches earning, profit (buy low, sell high), saving with interest, bank CDs, business partners, giving, and (for teens) index investing and dollar-cost averaging."));
    b.append(btn("Done", () => p.close(), { icon: "✅", cls: "go" }));
  };
  draw();
}
export function timeUp(onContinue) {
  const p = panel({ title: "Time to rest!", icon: "🌙", noClose: true, sayKey: "rest", sayText: "Great playing today! Time to take a rest." });
  p.body.append(h("div", { class: "bigicon" }, "😴"), h("p", { class: "center big" }, "Great playing today!"), h("p", { class: "center" }, "Your game is saved."),
    h("div", { class: "gearhint" }, h("button", { class: "iconbtn gear", ...holdHandlers(() => { p.close(true); onContinue(); }) }, "⚙️"), h("small", null, "Grown-ups: hold 3 seconds for more time")));
  save();
}
export { capacity, SPOTS, earn };
