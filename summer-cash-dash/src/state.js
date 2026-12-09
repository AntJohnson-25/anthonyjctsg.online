// The current kid's save (S) and everything that changes it: money in and out, jars, days, stickers.
// UI listens through on("money" | "sticker" | "toast" | "day" | ...).
import * as E from "./econ.js";
import { NEIGHBOR_IDS, START } from "./town.js";
import { pick, shuffle, randInt, uid, chance } from "./util.js";
import { profiles, setProfile, settings, store } from "./save.js";

export let S = null;          // current profile
export let slot = -1;

const subs = {};
export const on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
export const emit = (ev, a, b) => { for (const fn of subs[ev] || []) { try { fn(a, b); } catch (e) { console.error(e); } } };

export function newProfile(i, name, age, avatar, hero) {
  const p = {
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
  setProfile(i, p);
  return p;
}
export function use(i) { slot = i; S = profiles()[i]; return S; }
export function save() { if (S && slot >= 0) { profiles()[slot] = S; store(); } }

export const capacity = () => (S.upgrades.bigwagon ? 12 : S.upgrades.wagon ? 8 : 4);
export const kindness = () => Object.keys(S.gives).length;

// ---------------------------------------------------------------- money
// kind: jobs | lemonade | flips | shine | sponsor | gift
export function earn(n, kind) {
  if (n <= 0) return;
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
  const jobTypes = Object.keys(E.JOBS);
  const jobs = [];
  for (let k = nSales; k < nSales + 4; k++) jobs.push({ house: houses[k], type: pick(jobTypes), done: false });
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
  for (const v of S.videosToday) { const vv = E.videoViews(v, S.followers, S.daily.trend); views += vv; }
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
  r.earned = { ...S.today.earned };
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
export function nextDay() {
  S.day += 1;
  const summerOver = S.day > E.SUMMER_DAYS && !S.summerDone;
  if (summerOver) { S.summerDone = true; sticker("summer"); }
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
