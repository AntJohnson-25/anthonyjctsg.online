// All the game's numbers and content in one place: items, buyers, lemonade, jobs, dreams, ShineCam, giving, stickers.
// Shape borrowed from Run It Up's data.js (goods with a min/max worth, places with a per-category multiplier),
// content is all kid-safe. Emoji are kept to Emoji 11 (2018) or older so old tablets draw them.
import { rand, randInt, pick, weighted, clamp } from "./util.js";

export const DAY_START = 8, DAY_END = 20;      // 8 am to 8 pm
export const DAY_SECONDS = 300;                // real seconds for a whole day (25 s per game hour)
export const SUMMER_DAYS = 30;   // 2026-12-10 round 3 (user): a full summer break, 30 days in weeks (was 14)
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const weekday = (day) => WEEKDAYS[(day - 1) % 7];
export const isWeekend = (day) => (day - 1) % 7 >= 5;
export const START_WALLET = 5;

// ---------------------------------------------------------------- weather
export const WEATHER = {
  sunny: { name: "Sunny", icon: "☀️", traffic: 1.15, thirst: 0.4 },
  hot: { name: "Super hot", icon: "🌞", traffic: 1.4, thirst: 1.0 },
  cloudy: { name: "Cloudy", icon: "⛅", traffic: 0.9, thirst: 0 },
  rainy: { name: "Rainy", icon: "🌧️", traffic: 0.55, thirst: -0.6 }
};
export const rollWeather = () => weighted({ sunny: 40, hot: 25, cloudy: 20, rainy: 15 });

// ---------------------------------------------------------------- yard-sale items
export const CATS = {
  toys: { name: "Toys", icon: "🧸" },
  cards: { name: "Cards & games", icon: "🃏" },
  vintage: { name: "Old & fancy", icon: "🕰️" },
  sports: { name: "Sports", icon: "⚽" },
  music: { name: "Music", icon: "🎸" },
  books: { name: "Books", icon: "📚" }
};
// worth = what it's really worth (hidden); fixable = can be broken and repaired
export const ITEMS = [
  { id: "teddy", name: "Teddy bear", icon: "🧸", cat: "toys", lo: 3, hi: 7 },
  { id: "train", name: "Toy train", icon: "🚂", cat: "toys", lo: 6, hi: 12, fixable: true },
  { id: "dino", name: "Dino toy", icon: "🦖", cat: "toys", lo: 3, hi: 6 },
  { id: "heli", name: "Toy helicopter", icon: "🚁", cat: "toys", lo: 5, hi: 10, fixable: true },
  { id: "puzzle", name: "Big puzzle", icon: "🧩", cat: "toys", lo: 2, hi: 5 },
  { id: "robot", name: "Old robot toy", icon: "🤖", cat: "vintage", lo: 10, hi: 22, fixable: true },
  { id: "tcards", name: "Trading cards", icon: "🃏", cat: "cards", lo: 3, hi: 10 },
  { id: "game", name: "Video game", icon: "🎮", cat: "cards", lo: 8, hi: 15 },
  { id: "dice", name: "Board game", icon: "🎲", cat: "cards", lo: 3, hi: 7 },
  { id: "comics", name: "Comic books", icon: "📚", cat: "books", lo: 3, hi: 8 },
  { id: "storybook", name: "Story books", icon: "📕", cat: "books", lo: 1, hi: 4 },
  { id: "lamp", name: "Cool lamp", icon: "💡", cat: "vintage", lo: 5, hi: 11, fixable: true },
  { id: "clock", name: "Old clock", icon: "🕰️", cat: "vintage", lo: 8, hi: 18, fixable: true },
  { id: "painting", name: "Painting", icon: "🖼️", cat: "vintage", lo: 6, hi: 16 },
  { id: "vase", name: "Fancy vase", icon: "🏺", cat: "vintage", lo: 6, hi: 14 },
  { id: "camera", name: "Old camera", icon: "📷", cat: "vintage", lo: 9, hi: 20, fixable: true },
  { id: "phone", name: "Old phone", icon: "☎️", cat: "vintage", lo: 5, hi: 12 },
  { id: "skateboard", name: "Skateboard", icon: "🛹", cat: "sports", lo: 9, hi: 18, fixable: true },
  { id: "soccer", name: "Soccer ball", icon: "⚽", cat: "sports", lo: 2, hi: 5 },
  { id: "basket", name: "Basketball", icon: "🏀", cat: "sports", lo: 3, hi: 6 },
  { id: "trophy", name: "Shiny trophy", icon: "🏆", cat: "sports", lo: 4, hi: 9 },
  { id: "skates", name: "Ice skates", icon: "⛸️", cat: "sports", lo: 6, hi: 12 },
  { id: "guitar", name: "Guitar", icon: "🎸", cat: "music", lo: 14, hi: 28, fixable: true },
  { id: "drum", name: "Drum", icon: "🥁", cat: "music", lo: 6, hi: 13, fixable: true },
  { id: "trumpet", name: "Trumpet", icon: "🎺", cat: "music", lo: 10, hi: 20 },
  { id: "radio", name: "Old radio", icon: "📻", cat: "music", lo: 7, hi: 16, fixable: true }
];
export const RARE = { id: "goldteddy", name: "Golden Teddy", icon: "🧸", cat: "toys", lo: 45, hi: 80, rare: true };
export const itemDef = (id) => (id === RARE.id ? RARE : ITEMS.find((i) => i.id === id));

export const COND = {
  good: { name: "", factor: 1 },
  dusty: { name: "Dusty", factor: 0.7, fix: 0, fixName: "Clean it" },
  broken: { name: "Broken", factor: 0.4, fix: 3, fixName: "Fix it" }
};

// One yard-sale item instance. worth stays hidden; the kid sees price (and hints).
export function rollItem(rareChance = 0.02) {
  const def = Math.random() < rareChance ? RARE : pick(ITEMS);
  let cond = "good";
  const r = Math.random();
  if (r < 0.25) cond = "dusty"; else if (r < 0.4 && def.fixable) cond = "broken";
  const worth = randInt(def.lo, def.hi);
  const cf = COND[cond].factor;
  const overpriced = Math.random() < 0.15;
  const price = Math.max(1, Math.round(worth * cf * (overpriced ? rand(0.9, 1.2) : rand(0.3, 0.7))));
  return { id: def.id, worth, cond, price, haggled: false, sold: false };
}

// ---------------------------------------------------------------- buyers
// mult = how much this buyer pays per category, times the item's worth.
export const SHOPS = {
  toyswap: { name: "Toy Swap", owner: "Penny", icon: "🧸", mult: { toys: 1.45, sports: 1.0, cards: 0.85, books: 0.7, vintage: 0.6, music: 0.6 } },
  cards: { name: "Cards & Games", owner: "Dex", icon: "🃏", mult: { cards: 1.5, books: 1.25, toys: 0.8, vintage: 0.6, sports: 0.6, music: 0.6 } },
  antique: { name: "Miss Ruby's Antiques", owner: "Miss Ruby", icon: "🕰️", mult: { vintage: 1.55, music: 1.3, books: 1.0, toys: 0.6, cards: 0.6, sports: 0.6 } },
  sports: { name: "Coach Dan's Sports Swap", owner: "Coach Dan", icon: "⚽", mult: { sports: 1.5, music: 0.8, toys: 0.85, cards: 0.6, books: 0.5, vintage: 0.6 } },
  flea: { name: "Flea Market", owner: "Flea Market", icon: "⛺", weekendOnly: true, mult: { toys: 1.1, cards: 1.1, vintage: 1.15, sports: 1.1, music: 1.15, books: 1.1 } },
  home: { name: "My Yard Sale", owner: "you", icon: "🏷️", mult: { toys: 0.85, cards: 0.85, vintage: 0.85, sports: 0.85, music: 0.85, books: 0.85 } }
};
export const SHOP_IDS = Object.keys(SHOPS);

// A fresh day's market: every buyer's mood per category drifts a little, one buyer has a "hot" category.
export function rollMarket() {
  const drift = {};
  for (const s of SHOP_IDS) { drift[s] = {}; for (const c in CATS) drift[s][c] = +rand(0.88, 1.12).toFixed(2); }
  const hotShop = pick(["toyswap", "cards", "antique", "sports"]);
  const bestCats = Object.entries(SHOPS[hotShop].mult).sort((a, b) => b[1] - a[1]).slice(0, 2).map((e) => e[0]);
  return { drift, hot: { shop: hotShop, cat: pick(bestCats) } };
}
export function itemValue(it) {
  // a fixed / cleaned item is "good"
  return it.worth * COND[it.cond].factor;
}
export function offer(it, shopId, market) {
  const def = itemDef(it.id), shop = SHOPS[shopId];
  let m = shop.mult[def.cat] || 0.6;
  if (market) {
    m *= (market.drift[shopId] && market.drift[shopId][def.cat]) || 1;
    if (market.hot && market.hot.shop === shopId && market.hot.cat === def.cat) m *= 1.35;
  }
  if (def.rare && shopId !== "home") m = Math.max(m, 1.2);
  return Math.max(1, Math.round(itemValue(it) * m));
}
// Best place to sell (ignores the flea market on weekdays). Returns { shop, price }.
export function bestOffer(it, market, day) {
  let best = null;
  for (const s of SHOP_IDS) {
    if (SHOPS[s].weekendOnly && !isWeekend(day)) continue;
    const p = offer(it, s, market);
    if (!best || p > best.price) best = { shop: s, price: p };
  }
  return best;
}

// ---------------------------------------------------------------- lemonade
export const SUPPLIES = {
  lemons: { name: "Lemons", icon: "🍋", pack: 4, cost: 2, unit: "lemons" },
  sugar: { name: "Sugar", icon: "🍬", pack: 4, cost: 2, unit: "scoops" },
  cups: { name: "Cups", icon: "🥤", pack: 10, cost: 1, unit: "cups" },
  ice: { name: "Ice", icon: "❄️", pack: 10, cost: 1, unit: "cups of ice" },
  cocoa: { name: "Cocoa mix", icon: "☕", pack: 8, cost: 2, unit: "cups of cocoa" },
  cookies: { name: "Cookies", icon: "🍪", pack: 6, cost: 3, unit: "cookies" }
};
export const KIT = { name: "Lemonade kit", icon: "🍋", cost: 6, gives: { lemons: 4, sugar: 4, cups: 20 }, note: "Enough for 16 cups" };
export const UPGRADES = {
  sign: { name: "Big bright sign", icon: "📣", cost: 8, note: "More people stop by" },
  umbrella: { name: "Shade umbrella", icon: "⛱️", cost: 12, note: "Happier customers on hot days" },
  cooler: { name: "Cooler", icon: "📦", cost: 10, note: "Ice lasts overnight" },
  guide: { name: "Price Guide book", icon: "📖", cost: 5, note: "Shows what yard-sale stuff is worth", shop: "cards" },
  // 2026-12-10 (user: "a way to increase the capacity of our backpack"): each one adds room (state.js capacity: 4 to 14)
  bigbag: { name: "Big backpack", icon: "🎒", cost: 8, note: "+2 things (carry 6)", bag: 2 },
  wagon: { name: "Wagon", icon: "🛒", cost: 20, note: "+4 things", bag: 4 },
  bigwagon: { name: "Big wagon", icon: "🛒", cost: 45, note: "+4 more things", needs: "wagon", bag: 4 }
};
export const BAG_BASE = 4, BAG_UPS = ["bigbag", "wagon", "bigwagon"];
export const PITCHER = { lemons: 2, sugar: 1, cups: 8 };   // one pitcher = 8 servings
export const STAND_SPOTS = {
  home: { name: "Your front yard", base: 5 },
  park: { name: "The park", base: 9, kids: true },
  pool: { name: "The pool", base: 9, pool: true },
  field: { name: "The ball field", base: 8, evening: true }
};
// customers per game hour
export function standTraffic(spotId, weather, hour, ctx) {
  const sp = STAND_SPOTS[spotId], w = WEATHER[weather];
  let n = sp.base * w.traffic;
  if (sp.pool) n *= weather === "hot" ? 1.5 : weather === "rainy" ? 0.25 : 1;
  if (sp.evening) n *= hour >= 16 ? 1.5 : 0.7;
  const midday = 1 - Math.abs(hour - 14) / 8;     // busiest mid-afternoon
  n *= 0.6 + 0.6 * clamp(midday, 0, 1);
  if (ctx.sign) n *= 1.25;
  n *= 1 + Math.min(ctx.followers / 400, 0.6);     // fans come to the stand
  n *= 1 + 0.04 * (ctx.kindness || 0);
  return n;
}
export function idealRecipe(spotId, weather) {
  let r = weather === "hot" ? 2 : 3;
  if (STAND_SPOTS[spotId].kids) r += 1;
  return r;
}
// One customer's decision. Returns { buy, tip, cookie, mood: emoji, say }.
export function customer(price, drink, spotId, weather, recipe, ctx) {
  const w = WEATHER[weather];
  let max = 2.6 + (drink === "cocoa" ? -w.thirst * 0.8 : w.thirst) + rand(-0.9, 0.9);
  let say = "";
  if (drink === "lemonade") {
    const off = Math.abs(recipe - idealRecipe(spotId, weather));
    if (off === 0) max += 0.8; else if (off >= 2) { max -= 1; say = recipe > idealRecipe(spotId, weather) ? "Too sweet!" : "Too sour!"; }
    if (ctx.ice > 0 && weather !== "rainy") max += 0.5;
  }
  if (ctx.umbrella && weather === "hot") max += 0.4;
  max += 0.05 * (ctx.kindness || 0);
  if (price <= max) {
    const tip = max - price > 1.6 && Math.random() < 0.3 ? 1 : 0;
    return { buy: true, tip, cookie: ctx.cookies > 0 && Math.random() < 0.35, mood: tip ? "🤩" : "😋", say: tip ? "Keep the change!" : pick(["Yum!", "So good!", "Thanks!", "Refreshing!"]) };
  }
  return { buy: false, mood: say ? "😖" : "😐", say: say || pick(["Too pricey for me", "Hmm, maybe later", "That costs a lot!"]) };
}

// ---------------------------------------------------------------- odd jobs
export const JOBS = {
  carwash: { name: "Wash the car", icon: "🧽", pay: 4 },
  mow: { name: "Mow the lawn", icon: "🌱", pay: 5 },
  water: { name: "Water the roses", icon: "🌹", pay: 3 },
  dogwalk: { name: "Walk the dog", icon: "🐕", pay: 4 },
  garage: { name: "Tidy the garage", icon: "📦", pay: 5 }   // 2026-12-09
};

// ---------------------------------------------------------------- dreams
export const DREAMS = {
  bike: { name: "A bike", icon: "🚲", cost: 150, perk: "Ride around town faster!" },
  art: { name: "Art studio", icon: "🎨", cost: 200, perk: "Fixing yard-sale finds is free" },
  puppy: { name: "A puppy", icon: "🐶", cost: 250, perk: "Your puppy follows you and stars in pet videos" },
  treehouse: { name: "A treehouse", icon: "🌳", cost: 300, perk: "Film videos in your treehouse" },
  // (id stays "kart" so old saves keep it; the ride is the Meshy golf cart)
  // 2026-12-09: everyone has a plain golf cart now (main.js); this dream turbo-charges it
  kart: { name: "Turbo golf cart", icon: "⛳", cost: 400, perk: "Your golf cart zooms way faster!" }
};

// ---------------------------------------------------------------- ShineCam (made-up video app)
export const TOPICS = {
  lemonade: { name: "Lemonade", icon: "🍋", where: "at your open lemonade stand" },
  dance: { name: "Dance", icon: "💃", where: "by the fountain in the town square" },
  pets: { name: "Pet tricks", icon: "🐾", where: "at Happy Paws Shelter" },
  unbox: { name: "Unboxing", icon: "📦", where: "at home, with something in your backpack" },
  skate: { name: "Skate tricks", icon: "🛹", where: "at the skate ramp by the ball field" }
};
export const TOPIC_IDS = Object.keys(TOPICS);
export const VIDEOS_PER_DAY = 3;
export const SPONSORS = [
  { id: "fizzy", name: "Fizzy Pop", icon: "🥤", at: 25, bonus: 10, daily: 1 },
  { id: "zoomies", name: "Zoomies Sneakers", icon: "👟", at: 100, bonus: 20, daily: 2 },
  { id: "crunchy", name: "Crunchy Munchies", icon: "🍿", at: 250, bonus: 35, daily: 3 },
  { id: "skykite", name: "SkyHigh Kites", icon: "🎈", at: 600, bonus: 60, daily: 5 }
];
// Overnight views for one video. stars 1-3.
export function videoViews(v, followers, trend) {
  let views = v.stars * 18 * (v.topic === trend ? 2.5 : 1) * (1 + followers / 150) * rand(0.75, 1.3);
  if (v.rare) views *= 2;
  return Math.round(views);
}
export const followersFromViews = (views) => Math.max(1, Math.round(views / 7));

// ---------------------------------------------------------------- giving
export const GIVE = [
  { id: "dogbeds", where: "shelter", name: "Comfy dog beds", icon: "🐕", cost: 10, thanks: "The shelter dogs have cozy beds now!" },
  { id: "cattower", where: "shelter", name: "Kitty climbing tower", icon: "🐈", cost: 20, thanks: "The kitties love their new tower!" },
  { id: "dogpark", where: "shelter", name: "Doggy play yard", icon: "🐾", cost: 35, thanks: "The dogs can run and play outside!" },
  { id: "flowers", where: "garden", name: "Flowers all over town", icon: "🌷", cost: 10, thanks: "Sunny Hollow is blooming!" },
  { id: "veggies", where: "garden", name: "Veggie beds for neighbors", icon: "🥕", cost: 20, thanks: "Fresh veggies for everyone!" },
  { id: "slide", where: "garden", name: "Big slide for the park", icon: "🎢", cost: 30, thanks: "There's a giant slide in the park now!" }
];

// ---------------------------------------------------------------- the bank: CDs (2026-12-10, any age)
// A CD (certificate of deposit) locks money from the Save jar for some nights and pays a bigger bonus at the end than
// the piggy bank would (piggy: 5% a night, so ~16% over 3 nights, ~28% over 5, ~41% over 7). Taking it out early
// gets the money back with no bonus. Shown with plain words for the little ones.
export const BANK = { name: "Sunny Hollow Bank", icon: "🏦", min: 10 };
export const CD_TERMS = [
  { nights: 3, bonus: 0.2, icon: "🥉" },
  { nights: 5, bonus: 0.35, icon: "🥈" },
  { nights: 7, bonus: 0.55, icon: "🥇" }
];
export const cdPayout = (amt, term) => Math.round(amt * (1 + term.bonus));

// ---------------------------------------------------------------- investing (2026-12-10, teens, a grown-up manages it)
// "Sprout Invest": a pretend app for a custodial brokerage account. One index fund (a tiny piece of 500 companies) and
// three single companies (the ShineCam sponsors). Prices move every night: the index a little (it tends to grow),
// the single companies a lot. mu/sd = the average and the spread of one night's change.
export const BROKER = { name: "Sprout Invest", icon: "🌱" };
export const FUNDS = {
  SHIX: { name: "Sunny Hollow 500 Index", short: "Index fund", icon: "🧺", kind: "index", mu: 0.004, sd: 0.012, start: 20, note: "A tiny piece of 500 companies at once" },
  FIZZ: { name: "Fizzy Pop", short: "Fizzy Pop", icon: "🥤", kind: "stock", mu: 0.003, sd: 0.045, start: 12, note: "One soda company" },
  ZOOM: { name: "Zoomies Sneakers", short: "Zoomies", icon: "👟", kind: "stock", mu: 0.003, sd: 0.05, start: 30, note: "One sneaker company" },
  KITE: { name: "SkyHigh Kites", short: "SkyHigh", icon: "🎈", kind: "stock", mu: 0.002, sd: 0.06, start: 8, note: "One kite company" }
};
export const FUND_IDS = Object.keys(FUNDS);
// Little news stories for a big move (who, what): shown in the app the next morning.
export const NEWS = {
  up: { FIZZ: "Fizzy Pop's new watermelon flavor is a hit!", ZOOM: "Everyone wants the new Zoomies light-up sneakers!", KITE: "A windy week: kites are flying off the shelves!", SHIX: "Lots of companies had a good day." },
  down: { FIZZ: "A Fizzy Pop factory had a broken machine.", ZOOM: "A Zoomies shoe got bad reviews.", KITE: "No wind all week: nobody is buying kites.", SHIX: "The whole market had a grumpy day. It happens!" }
};
// one normal random number (Box-Muller)
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// One night for one fund. dip = today the whole market dipped (about 1 night in 10).
export function marketMove(id, dip) {
  const F = FUNDS[id];
  let r = F.mu + F.sd * gauss();
  if (dip) r -= F.kind === "index" ? 0.035 : 0.05;
  return Math.max(-0.25, Math.min(0.3, r));
}

// ---------------------------------------------------------------- selling online (2026-12-10, a grown-up posts it)
// "Bidaroo": a pretend auction website. Online reaches more buyers than town shops (collectors pay more), but the site
// keeps a fee and you pay to ship it. A grown-up posts the listing; it sells (or not) overnight.
export const ONLINE = { name: "Bidaroo", icon: "💻", fee: 0.1, ship: 2, max: 3 };
// The highest bid that comes in overnight for one listing (null = nobody bid that much).
// shop = today's best shop price (what the safe/fair/risky buttons are priced from): online collectors pay about that
// to half again more, so "fair" (90% of it) almost always sells and "risky" (126%) about half the time
export function onlineBid(it, start, shop = 0) {
  const base = Math.max(shop, it.worth * (COND[it.cond] ? COND[it.cond].factor : 1));
  const top = base * rand(0.95, 1.5) * (itemDef(it.id).rare ? 1.2 : 1);
  if (start > top) return null;
  return Math.max(start, Math.round(start + (top - start) * rand(0.45, 0.95)));
}

// ---------------------------------------------------------------- friends + joint ventures (2026-12-10)
// Three of these are in town each day (never the body the player is wearing). Team up on a business for the day:
// both chip in, and what the business makes is split the way you agreed (more chipped in = a bigger share).
export const FRIENDS = [
  { id: "maya", name: "Maya", body: "kid_f_t", icon: "👧", likes: "lemonade" },
  // 2026-12-12 (user): the two kids from the Spot Kick soccer game (shared library kid_m3 = 10, curly hair, yellow
  // tee; kid_m2 = 12, red cap, green hoodie, keeper gloves). Leo was the player's kid_m body (a twin when you play him).
  { id: "leo", name: "Leo", body: "kid_m3_t", icon: "👦", likes: "cars" },
  { id: "mateo", name: "Mateo", body: "kid_m2_t", icon: "🧢", likes: "yard sales" },
  { id: "jada", name: "Jada", body: "teen_f_t", icon: "👩", likes: "videos" },
  { id: "marcus", name: "Marcus", body: "teen_m_t", icon: "🧑", likes: "yard sales" },
  { id: "zoe", name: "Zoe", body: "kid_f3_t", icon: "👧", likes: "videos" }   // 2026-12-10
];
export const HANGOUTS = [
  { x: -1, z: -34, where: "the park" }, { x: 39, z: -25.5, where: "the pool" },   // clear of the park + pool lemonade spots' markers { x: 49.5, z: 31.5, where: "the skate ramp" },
  { x: -3, z: 9.5, where: "the fountain" }, { x: -26.5, z: 31.5, where: "the garden" }
];
export const VENTURES = {
  lemon: { name: "Lemonade Partners", icon: "🍋", chip: 3, does: "Run a lemonade stand together. Your share of the money buys lemons, sugar and cups (16 cups), and your friend brings their friends: half again as many customers today!", split: "what the stand makes today" },
  wash: { name: "Odd Job Crew", icon: "🧽", chip: 2, does: "Do odd jobs as a team. Two kids get it done better, so every neighbor pays a $3 bonus today!", split: "what the jobs pay today" },
  sale: { name: "Yard Sale Team", icon: "🏷️", chip: 2, does: "Hold your yard sale together. Your friend's family comes to shop, so your yard sale pays as much as the best shop in town today!", split: "the profit from your yard sale today" },
  collab: { name: "ShineCam Collab", icon: "📱", chip: 0, does: "Film together! Today's videos reach your friend's fans too: twice the views. Nothing to split: you share the spotlight.", split: null }
};

// ---------------------------------------------------------------- stickers
export const STICKERS = {
  firstjob: { icon: "🧽", name: "Hard worker" },
  firstcup: { icon: "🍋", name: "First cup sold" },
  hundredcups: { icon: "🥤", name: "100 cups sold" },
  firstflip: { icon: "🏷️", name: "First flip" },
  bigflip: { icon: "💰", name: "Made $10 on one flip" },
  goldteddy: { icon: "✨", name: "Found the Golden Teddy" },
  firstvideo: { icon: "📸", name: "First video" },
  trend: { icon: "🔥", name: "Rode the trend" },
  sponsor: { icon: "🤝", name: "Got a sponsor" },
  give: { icon: "💝", name: "First gift" },
  givemore: { icon: "🌈", name: "Gave to 3 projects" },
  save50: { icon: "🐷", name: "$50 in the piggy bank" },
  dream: { icon: "🌟", name: "Got a dream" },
  icecream: { icon: "🍦", name: "Ice cream break" },
  ducks: { icon: "🦆", name: "Fed the ducks" },
  summer: { icon: "🏖️", name: "Finished summer break" },
  weekend: { icon: "⛺", name: "Flea market day" },
  // 2026-12-22: the playground
  swinghigh: { icon: "🎠", name: "Swung up to the leaves" },
  swingjump: { icon: "🦘", name: "Jumped off the swing" },
  slide: { icon: "🛝", name: "Down the slide" },
  bigslide: { icon: "🎢", name: "Rode the giant slide" },
  seesaw: { icon: "⚖️", name: "Seesaw team" },
  merry: { icon: "🎡", name: "Ten times round" },
  // the laptop
  laptop: { icon: "💻", name: "Logged on" },
  gamer: { icon: "🕹️", name: "First game star" },
  arcade: { icon: "👾", name: "Every star in the arcade" },
  words: { icon: "🔤", name: "Word whiz" },
  doodle: { icon: "🖍️", name: "Laptop artist" },
  dj: { icon: "🎹", name: "Made a beat" },
  scam: { icon: "🛡️", name: "Caught 3 tricks" },
  // 2026-12-10
  partner: { icon: "🤝", name: "Business partners" },
  cd: { icon: "🏦", name: "Opened a bank CD" },
  cdpaid: { icon: "💎", name: "A CD paid off" },
  online: { icon: "💻", name: "Sold something online" },
  invest: { icon: "🌱", name: "First investment" },
  dca: { icon: "📅", name: "Auto-invest is on" },
  treeclimb: { icon: "🌳", name: "Climbed to the treehouse" },
  // 2026-12-10 round 3
  borrow: { icon: "💵", name: "Borrowed from your cousin" },
  chores: { icon: "🧹", name: "Did your chores" },
  swim: { icon: "🏊", name: "Pool day" },
  dance: { icon: "💃", name: "Family dance party" },
  sickday: { icon: "🤒", name: "Rested on a sick day" },
  // 2026-12-12: playing with your dreams (dreamplay.js)
  biketrail: { icon: "🚲", name: "Rode the Bike Trail" },
  turbolap: { icon: "🏁", name: "Raced a Turbo Lap" },
  puppyplay: { icon: "🎾", name: "Puppy best friends" },
  painter: { icon: "🎨", name: "Little artist" },
  // 2026-12-14: life at home (homelife.js)
  snack: { icon: "🧊", name: "Raided the fridge" },
  chef: { icon: "👩‍🍳", name: "Cooked with Mom" },
  dishes: { icon: "🍽️", name: "Washed the dishes" },
  sweep: { icon: "🧹", name: "Swept the kitchen" },
  couchnews: { icon: "🛋️", name: "Watched the news with Dad" }
};
