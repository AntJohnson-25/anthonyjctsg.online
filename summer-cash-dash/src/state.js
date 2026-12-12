// The current kid's save (S) and everything that changes it: money in and out, jars, days, stickers.
// UI listens through on("money" | "sticker" | "toast" | "day" | ...).
import * as E from "./econ.js";
import { NEIGHBOR_IDS, START } from "./town.js";
import { pick, shuffle, randInt, uid, chance } from "./util.js";
import { profiles, setProfile, settings, store } from "./save.js";

export let S = null;          // current profile
export let slot = -1;

const subs = {};
// round 3: other modules plug in here without an import loop (cousin.js: earn, share, week)
export const hooks = {};
export const on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
export const emit = (ev, a, b) => { for (const fn of subs[ev] || []) { try { fn(a, b); } catch (e) { console.error(e); } } };

export function newProfile(i, name, age, avatar, hero) {
  const p = {
    // age: "little" 4-6, "mid" 7-9, "big" 10-12, "teen" 13 (2026-12-10: the game is for 4 to 13)
    v: 1, name, age, avatar, hero: hero || "kid_f", helper: age === "little",
    day: 1, time: E.DAY_START, started: false,
    wallet: E.START_WALLET, jars: { save: 0, give: 0 },
    totals: { earned: 0, saved: 0, given: 0, interest: 0, cups: 0, flips: 0, flipProfit: 0, videos: 0 },
    today: null, daily: null, forecast: "sunny",
    dream: null, dreamsOwned: [], supplies: { lemons: 0, sugar: 0, cups: 0, ice: 0, cocoa: 0, cookies: 0, pitcher: 0 },
    upgrades: {}, recipe: 3, price: 2, drink: "lemonade",
    backpack: [], followers: 0, videosToday: [], sponsors: [], stickers: [], gives: {},
    pos: { x: START.x, z: START.z, yaw: 0 },          // facing home (+z); the camera sits behind, over the road
    tutorial: 0, summerDone: false, seenTips: {}
  };
  ensure(p);
  setProfile(i, p);
  return p;
}
// 2026-12-10 additions (older saves get them on load): bank CDs, the teen investing account, online listings, friends.
function ensure(p) {
  if (!p) return p;
  p.cds = p.cds || [];                 // [{ amt, nights, left, bonus, day }]
  p.invest = p.invest || null;         // Sprout Invest (teens): opened by a grown-up, see money.js
  p.listings = p.listings || [];       // Bidaroo: [{ item, start, day }]
  p.friends = p.friends || {};         // friend id -> how many ventures together
  p.lastNight = p.lastNight || null;   // what happened overnight (for the morning screen)
  // 2026-12-10 round 3: the weekly production report ("each week is a month"): where this week started, past weeks
  p.weeks = p.weeks || [];
  p.weekStart = p.weekStart || weekSnap(p);
  // 2026-12-12: playing with your dreams (dreamplay.js): best course times, paintings, the puppy's name
  p.fun = p.fun || { best: {}, art: [], fetches: 0, tricks: 0 };
  return p;
}
export function use(i) { slot = i; S = ensure(profiles()[i]); return S; }
export function save() { if (S && slot >= 0) { profiles()[slot] = S; store(); } }
// 2026-12-10 cousin two-player (coop.js): a visiting cousin plays in a stand-in save for the host's day (never stored);
// only their wallet changes, in their real save.
let realSlot = -1;
export function visitAs(tmp) { realSlot = slot; slot = -1; S = ensure(tmp); }
export function realSave() { return realSlot >= 0 ? profiles()[realSlot] : S; }
export function creditReal(n) {
  const p = realSave(); if (!p) return;
  p.wallet = Math.max(0, p.wallet + n);
  if (realSlot >= 0) store(); else save();
}

// 4 things, +2 for the big backpack, +4 for a wagon, +4 more for the big wagon (econ.js UPGRADES .bag)
export const capacity = () => E.BAG_BASE + E.BAG_UPS.reduce((n, id) => n + (S.upgrades[id] ? E.UPGRADES[id].bag : 0), 0);
export const kindness = () => Object.keys(S.gives).length;
// 2026-12-10 (user: "when a teen is selected, introduce a brokerage account"): the teen age (13) or a teen character
export const isTeen = (p = S) => !!p && (p.age === "teen" || /^teen_/.test(p.hero || ""));
// today's joint venture with a friend (friends.js), or null
export const venture = () => (S && S.today && S.today.venture) || null;
// money the venture's business made (split at bedtime)
export function ventureMade(kind, n) { const v = venture(); if (v && v.kind === kind && n > 0) v.made += n; }

// ---------------------------------------------------------------- money
// kind: jobs | lemonade | flips | shine | sponsor | gift
export function earn(n, kind) {
  if (n <= 0) return;
  if (kind === "jobs") S.totals.jobs = (S.totals.jobs || 0) + 1;
  if (hooks.earn) hooks.earn(n, kind);
  S.wallet += n;
  S.today.earned[kind] = (S.today.earned[kind] || 0) + n;
  S.totals.earned += n;
  emit("money", n);
}
export function spend(n, kind) {
  if (S.wallet < n) { emit("toast", "Not enough money in your wallet!", { say: true, key: "broke", icon: "👛" }); return false; }
  S.wallet -= n;
  S.today.spent[kind] = (S.today.spent[kind] || 0) + n;
  emit("money", -n);
  return true;
}
export function sticker(id) {
  if (S.stickers.includes(id)) return false;
  S.stickers.push(id);
  emit("sticker", id);
  return true;
}
// One short money tip, once per profile, if the grown-ups left tips on.
export function tip(id, text) {
  if (!settings().tips || S.seenTips[id]) return;
  S.seenTips[id] = 1;
  emit("tip", text, id);
}

// ---------------------------------------------------------------- days
export function startDay() {
  const day = S.day;
  const weather = day === 1 ? "sunny" : S.forecast || E.rollWeather();
  S.forecast = E.rollWeather();
  S.time = E.DAY_START;
  const weekend = E.isWeekend(day);
  // yard sales + jobs at different houses
  const houses = shuffle(NEIGHBOR_IDS.slice());
  const nSales = day === 1 ? 2 : weekend ? randInt(3, 4) : randInt(2, 3);
  const sales = {};
  for (let k = 0; k < nSales; k++) {
    const items = [];
    const n = randInt(3, 5);
    for (let j = 0; j < n; j++) items.push(E.rollItem(day >= 3 ? 0.025 : 0));
    sales[houses[k]] = items;
  }
  // 2026-12-12 (user: "we need more tidy jobs"): six jobs a day now (eighteen houses), tidying the garage twice as
  // likely as any other, and always at least one garage job, out in a cul-de-sac when one of those has a job
  const jobTypes = [...Object.keys(E.JOBS), "garage"];
  const jobs = [];
  for (let k = nSales; k < Math.min(houses.length, nSales + 6); k++) jobs.push({ house: houses[k], type: pick(jobTypes), done: false });
  if (!jobs.some((jb) => jb.type === "garage") && jobs.length) {
    const far = jobs.find((jb) => +jb.house.slice(1) >= 11) || jobs[0];
    far.type = "garage";
  }
  const flea = [];
  if (weekend) for (let j = 0; j < 6; j++) { const it = E.rollItem(0.04); it.price = Math.max(1, Math.round(it.price * 0.9)); flea.push(it); }
  S.daily = { weather, market: E.rollMarket(), sales, jobs, trend: pick(E.TOPIC_IDS), flea, grandmaJobs: 0, icecream: false };
  if (!S.upgrades.cooler) S.supplies.ice = 0;        // ice melts overnight
  S.today = { earned: {}, spent: {}, startWallet: S.wallet, cups: 0 };
  S.videosToday = [];
  S.started = true;
  emit("day", day);
  save();
}

// Called at bedtime: returns everything the recap screens need and moves the day on.
export function endDay() {
  const r = { day: S.day, earned: { ...S.today.earned }, spent: { ...S.today.spent } };
  // ShineCam overnight
  let views = 0, gained = 0;
  const collab = venture() && venture().kind === "shine";   // a ShineCam collab: the friend's fans watch too
  for (const v of S.videosToday) { const vv = E.videoViews(v, S.followers, S.daily.trend) * (collab ? 2 : 1); views += vv; }
  if (views) { gained = E.followersFromViews(views); S.followers += gained; }
  r.views = views; r.followersGained = gained; r.followers = S.followers;
  // sponsors: newly reached + daily pay
  r.newSponsors = [];
  let sponsorPay = 0;
  for (const sp of E.SPONSORS) {
    if (S.followers >= sp.at && !S.sponsors.includes(sp.id)) { S.sponsors.push(sp.id); r.newSponsors.push(sp); sponsorPay += sp.bonus; }
    else if (S.sponsors.includes(sp.id)) sponsorPay += sp.daily;
  }
  if (sponsorPay) earn(sponsorPay, "sponsor");
  if (r.newSponsors.length) sticker("sponsor");
  r.sponsorPay = sponsorPay;
  // a joint venture: the friend gets their share of what the business made today
  const v = venture();
  if (v) {
    const F = E.FRIENDS.find((f) => f.id === v.friend);
    const share = v.kind === "shine" ? 0 : Math.min(S.wallet, Math.round(v.made * (100 - v.mine) / 100));
    if (share > 0) { S.wallet -= share; S.today.spent.partner = (S.today.spent.partner || 0) + share; }
    S.friends[v.friend] = (S.friends[v.friend] || 0) + 1;
    r.partner = { name: F ? F.name : "Your friend", icon: F ? F.icon : "🤝", made: v.made, share, mine: v.mine, ventureName: E.VENTURES[v.id].name, kind: v.kind };
    if (v.made > 0 || v.kind === "shine") sticker("partner");
  }
  // the cousin's half of what you made together today (cousin.js)
  r.cousin = hooks.share ? hooks.share() : null;
  r.earned = { ...S.today.earned };
  r.spent = { ...S.today.spent };   // again: the partner's / cousin's share was just added
  r.totalEarned = Object.values(S.today.earned).reduce((a, b) => a + b, 0);
  r.totalSpent = Object.values(S.today.spent).reduce((a, b) => a + b, 0);
  r.profit = S.wallet - S.today.startWallet;
  r.toSplit = Math.max(0, Math.min(S.wallet, r.profit));
  return r;
}
// Jar split chosen on the recap: amounts move out of the wallet.
export function applySplit(toSave, toGive) {
  toSave = Math.max(0, Math.min(toSave, S.wallet));
  S.wallet -= toSave; S.jars.save += toSave; S.totals.saved += toSave;
  toGive = Math.max(0, Math.min(toGive, S.wallet));
  S.wallet -= toGive; S.jars.give += toGive;
  if (S.jars.save >= 50) sticker("save50");
}
// The piggy bank grows a little every night (5%, at least $1 once there's $10 in it).
export function interest() {
  const s = S.jars.save;
  const n = s >= 10 ? Math.max(1, Math.floor(s * 0.05)) : 0;
  S.jars.save += n; S.totals.interest += n;
  return n;
}
// ---------------------------------------------------------------- weeks
// What the totals were at the start of the week (the report is the difference).
function weekSnap(p) {
  const t = p.totals;
  return { day: p.day, earned: t.earned, saved: t.saved, given: t.given, interest: t.interest, cups: t.cups, flips: t.flips,
    flipProfit: t.flipProfit, videos: t.videos, jobs: t.jobs || 0, chores: t.chores || 0, piggy: p.jars.save, followers: p.followers };
}
export const weekOf = (day) => Math.floor((day - 1) / 7) + 1;
// Close the week: its numbers go in S.weeks and S.pendingWeek (the morning shows the report, screens.js weekReport).
function closeWeek() {
  const a = S.weekStart, b = weekSnap(S), r = { week: weekOf(a.day), from: a.day, to: S.day - 1 };
  for (const k of ["earned", "saved", "given", "interest", "cups", "flips", "flipProfit", "videos", "jobs", "chores", "followers"]) r[k] = (b[k] || 0) - (a[k] || 0);
  r.piggy = b.piggy;
  r.loanInterest = hooks.week ? hooks.week() : 0;   // a week's interest on a loan from the cousin
  r.loanOwed = S.cousin && S.cousin.loan ? S.cousin.loan.owed : 0;
  S.weeks.push(r);
  S.pendingWeek = r;
  S.weekStart = weekSnap(S);
}
export function nextDay() {
  S.day += 1;
  const summerOver = S.day > E.SUMMER_DAYS && !S.summerDone;
  if (summerOver) { S.summerDone = true; sticker("summer"); }
  // a new week (days 8, 15, 22, 29) or the end of summer (after day 30): the production report
  if ((S.day - 1) % 7 === 0 || summerOver) closeWeek();
  S.started = false;
  save();
  return summerOver;
}
export function hour() { return S.time; }
export function clockText(t = S.time) {
  const h = Math.floor(t), m = Math.floor((t - h) * 60 / 15) * 15;
  const h12 = ((h + 11) % 12) + 1;
  return h12 + ":" + String(m).padStart(2, "0") + (h < 12 ? " am" : " pm");
}
export const newUid = uid;
export const rollChance = chance;
