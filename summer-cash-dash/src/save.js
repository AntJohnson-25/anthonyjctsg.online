// Three save profiles + device settings in one localStorage key (no other game uses it).
const KEY = "summerCashDash.v1";

export const DEFAULT_SETTINGS = {
  readAloud: true,          // speak prompts (Grandma Lou's recorded lines, else the device voice)
  granny: true,             // Grandma Lou narrates (granny.js); off = the device voice only
  tips: true,               // short money tips
  split: [70, 20, 10],      // spend / save / give, percent
  limitMin: 0,              // play-time limit, 0 = off
  musicVol: 0.6,
  musicOn: true,
  gfx: "auto"               // graphics: auto | fancy | fast (look.js)
};

let db = null;
export function load() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { db = null; }
  if (!db || !Array.isArray(db.profiles)) db = { profiles: [null, null, null], settings: {} };
  db.settings = Object.assign({}, DEFAULT_SETTINGS, db.settings || {});
  while (db.profiles.length < 3) db.profiles.push(null);
  return db;
}
export function store() {
  if (!db) return;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn("[save] " + e.message); }
}
export const settings = () => load().settings;
export const profiles = () => load().profiles;
export function setProfile(i, p) { load().profiles[i] = p; store(); }
export function deleteProfile(i) { load().profiles[i] = null; store(); }
