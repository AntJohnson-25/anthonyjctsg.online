// Summer Cash Dash: boot, the game loop, the player, camera, places you can use, the guide arrow + auto-walk,
// the day clock and the HUD.
import * as THREE from "three";
import {STOPS,busStops,enterStore,leaveStore,chooseStop,visitingShop,visitGoal,visitAction,stepVisit,drawVisit,enterBus,doorWalk} from "./visits.js";
import * as E from "./econ.js";
import { G, MOBILE } from "./ctx.js";
import { buildWorld, collide, updateWorld, setSky, marker, setBubble, showSale, showFlea, showGift, showDream, world } from "./world.js";
import { initNpcs, updateNpcs, setHosts, showFleaSellers, setPuppy, npcs, KEEPER_BODY } from "./npcs.js";
import { makeActor, makeHero, upgradeActors, SHIRTS } from "./actors.js";
import { heroDef, loadBody, bodyModel, loadTown, PARENTS, TOWN } from "./bodies.js";
import { Batch, GEO, vcMat } from "./batch.js";
import { Input, initInput, pollInput } from "./input.js";
import { S, on, save, startDay, clockText } from "./state.js";
import { settings, store } from "./save.js";
import { HOUSES, SPOTS, ROADS, START, TREEHOUSE, house, yard, cul as culArea } from "./town.js";
import { h, btn, panel, toast, anyPanel, blocking, closeTop, closeAll } from "./ui.js";
import { loadAudio, unlockAudio, Music, speak, sfx } from "./audio.js";
import { Mini } from "./minigames.js";
import { currentGoal } from "./goals.js";
import { openJob, jobAt, grandmaJob } from "./hustles/jobs.js";
import { openMarket, openStandSpot, updateStand, closeStand, cocoaDay, standWord } from "./hustles/lemonade.js";
import { openSale, openShop, openBackpack } from "./hustles/yardsale.js";
import { openShineCam, film } from "./hustles/influencer.js";
import * as SC from "./screens.js";
import { clamp, lerp } from "./util.js";
import { findPath } from "./path.js";
import { LOOK, setQuality, setupRenderer, followSun, dropShadows, grassLevel, makePost } from "./look.js";
import { makeVehicle, vehicleReady, initVehicleEnv } from "./vehicles.js";
import { initStreets, loadStreets, updateStreets } from "./streets.js";
import { navFrame } from "./nav.js";
import { initHomeTrail, updateHomeTrail } from "./hometrail.js";
import { initFieldJobs, updateFieldJobs, jobSpots, cancelFieldJob } from "./hustles/fieldjobs.js";
import { initDreamPlay, updateDreamPlay, dreamSpots, syncDreamPlay, stopFun, openMyDreams } from "./dreamplay.js";
import { playSpots, updatePlayground } from "./playground.js";
import { openLaptop } from "./laptop.js";
import { TH, startClimb, startDown, stepTree, clampInside } from "./treehouse.js";
import { placeFriends, updateFriends, friendSpots, friendSpot } from "./friends.js";
import { sticker, isTeen } from "./state.js";
import { HOME, enterHome, leaveHome, walkIn, stepHome, settleHome, homeWalkTarget, homeView, homeSpots, homeDoorPos, homeY, insideFootprint, setBedroom, placeParents, updateParents, getUp, homeCam } from "./home.js";
import { openOnline, openBank, openInvest } from "./money.js";
import { openWorkbench } from "./hustles/yardsale.js";
// round 3 (2026-12-10): the cousin, the evening (dinner, dance, play time, bunk beds), sick days, chores, the pool
import { hooks } from "./state.js";
import { ensureCousin, cousinDay, updateCousin, cousinSpot, cousinEarnHook, cousinShare, loanWeek, cousinArrives } from "./cousin.js";
import { startEvening, updateEvening, danceParty, DINNER, whereAmI } from "./evening.js";
import { heldStep, updateHomeLife, homeLifeSpots, allChoresDone, choresMenu, openFridge, cookWithMom, sitWithDad } from "./homelife.js";
import { rollSick, sickMorning, updateSick, sickSpeed, isSick, choreSpots, offerChores, choreDone, clearChores, poolSpot, clampPool, swimLift } from "./life.js";
import { toW as homeToW } from "./home.js";
import { solidFrame, avoid, addVehicles } from "./solid.js";
import { initDucks, updateDucks, nearPond, feedDucks } from "./ducks.js";
import { INVITE, joinVisit, beginVisit, placeHost, visiting, hostSpot, leaveVisit, updateCoop, checkMailbox, hostNewDay } from "./coop.js";
// your cart while you drive it is solid to everyone else (parked, it's a world collider: CART_COL)
addVehicles((box) => { if (G.driving && player) box(G.pos.x, G.pos.z, G.yaw, 2.6, 1.4, player.root); });
hooks.earn = cousinEarnHook; hooks.share = cousinShare; hooks.week = loanWeek;
G.danceParty = danceParty;
G.uiTicks = new Set();

// ---------------------------------------------------------------- renderer + scene
const canvas = document.getElementById("game");
// Graphics: "fancy" (Run It Up-style shadows + materials), "fast", or "auto" (fancy, drops shadows on a slow device)
const GFX = settings().gfx || "auto";
setQuality(GFX === "fast" ? "fast" : "fancy");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: "high-performance" });
setupRenderer(renderer);
initVehicleEnv(renderer);
// 2026-12-22: a governor instead of one switch. "Auto" starts in the middle; every 3 s of play it looks at the frame rate:
// smooth (54+) = one step nicer (up to the finishing pass: bloom + grading), under 27 = one step lighter, for good.
// "Fancy" = the top step always; "fast" = the bottom look.
// dev only: ?norender=1 runs the game without drawing it (two copies side by side in the two-player check)
G.noRender = new URLSearchParams(location.search).get("norender") === "1";
const scene = new THREE.Scene();
const PR = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.3 : 1.5);
const STEPS = [   // [pixel ratio, finishing pass, grass, shadow map every n frames (0 = no shadows)]
  [PR, true, 1, 2], [PR, false, 1, 2], [Math.min(PR, 1), false, 0.7, 2], [0.85, false, 0.45, 3], [0.72, false, 0.25, 4], [0.62, false, 0.12, 0]
];
const KEPT = GFX === "auto" && Number.isInteger(settings().gfxStep) ? clamp(settings().gfxStep, MOBILE ? 1 : 0, 5) : null;
const AQ = { i: GFX === "fancy" ? 0 : GFX === "fast" ? 4 : KEPT ?? (MOBILE ? 2 : 1), auto: GFX === "auto", t: 0, f: [], good: 0, need: KEPT === null ? 2 : 30, fell: false, fps: 0, steps: 6 };
let post = null;
function setStep(i) {
  AQ.i = i; const [pr, fx, grass, sh] = STEPS[i];
  G.prCap = pr; grassLevel(GFX === "fast" ? 0 : grass); LOOK.shadowEvery = (sh || 2) + (MOBILE ? 1 : 0); if (!sh) dropShadows();
  if (fx && !post) { try { post = makePost(renderer); } catch (e) { console.warn("[Summer Cash Dash] finishing pass off: " + e.message); } }
  G.fx = fx && !!post; resize();
}
// Every 2 s: the usual frame time (the median, so a hiccup while a neighbour loads doesn't count). Too slow = a lighter
// step (two when it's really slow); smooth for a while = a nicer one. The step it settles on is remembered (gfxStep).
// 2026-12-22 (user: "a bit heavy and slow and she has an ipad"): it used to act only under 27 a second.
const SLOW = MOBILE ? 46 : 34;
function autoQuality() {
  const t = performance.now(), ms = t - (AQ.last || t); AQ.last = t;
  if (!G.playing || G.noRender || G.covered || document.hidden || ms > 400) { AQ.f.length = 0; return; }
  if (ms > 0) AQ.f.push(ms);
  AQ.t += ms / 1000; if (AQ.t < 2 || AQ.f.length < 12) return;
  const f = AQ.f.sort((x, y) => x - y), fps = 1000 / f[f.length >> 1]; AQ.t = 0; AQ.f = []; AQ.fps = fps;
  if (!AQ.auto || (AQ.wait = (AQ.wait || 0) + 1) < 2) return;   // (the first look after a change is still settling)
  const last = STEPS.length - 1, thirty = (v) => v > 27 && v < 33;
  if (settings().gfxCap) { if (thirty(fps)) return; if (fps > 40) { delete settings().gfxCap; store(); } }
  if (fps < SLOW) {
    AQ.good = 0; if (AQ.from === undefined) { AQ.from = AQ.i; AQ.was = fps; }
    if (AQ.i < last) { AQ.fell = true; AQ.wait = 0; setStep(Math.min(last, AQ.i + (fps < 24 ? 2 : 1))); }
    // still exactly 30 at the lightest: the tablet itself holds it there (iPad Low Power Mode), so keep the nicer picture
    else if (thirty(fps) && thirty(AQ.was)) { AQ.auto = false; setStep(AQ.from); settings().gfxStep = AQ.from; settings().gfxCap = true; store(); return; }
    else return;
  } else if (fps > 56 && !AQ.fell && AQ.i > (MOBILE ? 1 : 0) && ++AQ.good >= AQ.need) { AQ.good = AQ.wait = 0; setStep(AQ.i - 1); }
  else return;
  settings().gfxStep = AQ.i; store();
}
const draw = (sc, cam) => { if (G.fx && post) post.render(sc, cam); else renderer.render(sc, cam); };
const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 330);
G.scene = scene; G.camera = camera; G.renderer = renderer;
function resize() {
  const w = innerWidth, hh = innerHeight;
  // phones/tablets: 1.3 (a 3x phone screen at 1.5 is ~2x the pixels for little gain at arm's length)
  renderer.setPixelRatio(G.prCap || PR);
  renderer.setSize(w, hh, false);
  camera.aspect = w / hh; camera.fov = w < hh ? 68 : 55; camera.updateProjectionMatrix();
  // closer on the kid (2026-12-08: was 14 / 12); pinch / wheel still zooms -5..+6 from here
  G.camDist = w < hh ? 10.5 : 9;
}
addEventListener("resize", resize); resize();

buildWorld(scene);
setStep(AQ.i);
G.quality = AQ; G.setStep = setStep;
initNpcs();
initStreets();

// ---------------------------------------------------------------- the player + rides
let player = null;
// who should be themselves first: your cousin, Grandma, Mom and Dad, then the shopkeepers
const homeFirst = () => [S.cousin && S.cousin.id + "_t", "elder_f_t", PARENTS.mom, PARENTS.dad, ...Object.values(KEEPER_BODY)].filter((id) => TOWN[id]);
const rides = {};
function makePlayer() {
  if (player) scene.remove(player.root);
  const i = Math.max(0, ["🦁", "🐼", "🦄", "🐸", "🐯", "🐙", "🦋", "🐬"].indexOf(S.avatar));
  // the player's own character (bodies.js), or a stand-in figure if it couldn't load
  const def = heroDef(S.hero || "kid_f"), M = def && bodyModel(def.id);
  player = M ? makeHero(def, M) : makeActor({ kid: true, shirt: SHIRTS[i % SHIRTS.length], skin: S.skin, hair: S.hair, style: S.style });
  G.player = player;
  player.root.userData.bodyId = S.hero || "kid_f"; player.root.userData.person = true; player.root.userData.me = true;   // nobody else wears your body (actors.js)
  scene.add(player.root);
  // bike + cart ride under the kid (shown once that dream is owned): the Meshy e-bike and golf cart (vehicles.js);
  // a simple block stand-in until the file has loaded
  const b = new Batch();
  for (const z of [-0.55, 0.55]) b.add(GEO.cyl, 0.04, 0.36, z, 0.36, 0.08, 0.36, 0x222222, 0, 0, Math.PI / 2);
  b.add(GEO.box, 0, 0.36, 0, 0.08, 0.08, 1.1, 0xff006e); b.add(GEO.box, 0, 0.36, 0.45, 0.08, 0.6, 0.08, 0xff006e); b.add(GEO.box, 0, 0.95, 0.45, 0.6, 0.06, 0.06, 0x333333);
  rides.bike = new THREE.Group(); rides.bike.add(b.build(vcMat())); player.root.add(rides.bike);
  const k = new Batch();
  k.box(0, 0.15, 0, 1.3, 0.45, 2.1, 0xf1f1f1); k.box(0, 0.6, -0.5, 0.9, 0.6, 0.15, 0x222222);
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) k.add(GEO.cyl, x, 0.28, z, 0.28, 0.25, 0.28, 0x222222, 0, 0, Math.PI / 2);
  rides.kart = new THREE.Group(); rides.kart.add(k.build(vcMat())); player.root.add(rides.kart);
  for (const id of ["ebike", "golfcart"]) if (vehicleReady(id)) meshyRide(id);
  syncRides();
}
// Where the kid sits on each Meshy ride, in the ride's frame (nose +z): x across (+ = the kid's left), z along.
// 2026-12-09: golf cart measured from the GLB: seat cushion top ~0.75 up, centred ~0.3 behind the middle; the wheel is
// on +x (the kid's left), so the kid sits there.
const RIDE = { golfcart: { g: "kart", x: 0.34, z: -0.32 }, ebike: { g: "bike", x: 0, z: -0.12 } };
function meshyRide(id) {
  const R = RIDE[id], grp = rides[R.g];
  if (!grp || grp.userData.meshy) return;
  grp.userData.meshy = true;
  for (const ch of [...grp.children]) grp.remove(ch);
  const v = makeVehicle(id);
  // the ride sits under the kid with the seat where the kid is (the kid stays at the group's origin)
  v.position.set(-R.x, 0, -R.z);
  grp.add(v);
}
// 2026-12-09 (user: "like Run It Up, make the golf cart drivable"): the golf cart is parked (home's driveway to begin
// with); walk up and tap 🛺 to get in, drive it (it speeds up, coasts, and turns like a cart, not on the spot), stop
// and tap 🚶 to get out: it stays parked wherever you left it. The e-bike is still just ridden while walking.
const CART_COL = { c: true, x: 0, z: 0, r: 1.15, off: true };
function homeCart() {
  const h = house("home"), Y = yard(h);
  return { x: Y.gx, z: (Y.gfz + Y.walk) / 2 + Y.s * 0.6, yaw: Y.s > 0 ? 0 : Math.PI };
}
// 2026-12-10 (user: "both cousins need their own golf cart"): a real cousin visiting gets their own cart, parked beside
// the host's in the driveway (the side away from the house if it's clear, else the house side). Both screens draw both
// carts (coop.js sends each kid's parked cart).
function cousinCart() {
  const c = homeCart(), Y = yard(house("home"));
  for (const side of [-1, 1]) {
    const s = { x: c.x + Y.dir * side * 2.3, z: c.z, yaw: c.yaw }, t = { x: s.x, z: s.z };
    collide(t, 0.9);
    if (Math.hypot(t.x - s.x, t.z - s.z) < 0.05) return s;
  }
  return { x: c.x + Y.dir * 2.3, z: c.z, yaw: c.yaw };
}
G.cousinCart = cousinCart; G.homeCart = homeCart;   // (boot check)
// 2026-12-09 (user): every kid has a golf cart from day 1; the "kart" dream now makes it a turbo cart (faster)
function cartOwned() { return true; }
const turboCart = () => S.dreamsOwned.includes("kart");
// 2026-12-12 (user: "when i purchased the summer goal bike, i wasnt able to get off of it and walk and run"): the bike
// works like the cart now. Ride it, stop and tap 🚶 to get off (it stays parked right there), walk up and tap 🚲 to ride
// again. It starts out parked on the front path at home; getting in the cart parks it where you were.
const bikeOwned = () => S.dreamsOwned.includes("bike");
function homeBike() {
  const d = homeDoorPos(), c = homeCart();
  const p = { x: d.x + (c.x - d.x) * 0.5, z: d.z + (c.z - d.z) * 0.5, yaw: c.yaw };
  collide(p, 0.5); return p;
}
function hopOnBike() {
  if (!bikeOwned() || G.driving || G.biking) return;
  if (G.bike && Math.hypot(G.bike.x - G.pos.x, G.bike.z - G.pos.z) < 3) { G.pos.x = G.bike.x; G.pos.z = G.bike.z; G.yaw = G.bike.yaw; }
  G.biking = true; G.bike = null; G.auto = null;
  sfx.tap(); syncRides();
  toast("Ride! Stop and tap 🚶 to get off and walk.", { icon: "🚲" });
}
function getOffBike() {
  if (!G.biking) return;
  G.biking = false; G.bike = { x: G.pos.x, z: G.pos.z, yaw: G.yaw };
  G.pos.x += Math.cos(G.yaw) * 0.85; G.pos.z -= Math.sin(G.yaw) * 0.85;   // step off to the side
  collide(G.pos, 0.4);
  sfx.tap(); syncRides();
}
G.hopOnBike = hopOnBike; G.getOffBike = getOffBike;
function enterCart() {
  if (!G.cart) return;
  if (G.biking) { G.biking = false; G.bike = { x: G.pos.x, z: G.pos.z, yaw: G.yaw }; }   // the bike stays parked here
  G.driving = true; G.vel = 0;
  G.pos.x = G.cart.x; G.pos.z = G.cart.z; G.yaw = G.cart.yaw; G.auto = null;
  sfx.tap(); syncRides();
  toast("Vroom! Steer where you want to go. Stop and tap 🚶 to get out.", { icon: "🛺" });
}
function exitCart() {
  G.cart = { x: G.pos.x, z: G.pos.z, yaw: G.yaw };
  G.driving = false; G.vel = 0;
  // step out on the driver's side (the kid's left = the cart's +x)
  G.pos.x += Math.cos(G.yaw) * 1.35; G.pos.z -= Math.sin(G.yaw) * 1.35;
  collide(G.pos, 0.4);
  sfx.tap(); syncRides();
}
// dinner time in the cart: park it in your own driveway and hop out at the front path (evening.js)
G.parkCartHome = () => {
  if (!G.driving) return;
  G.driving = false; G.vel = 0;
  G.cart = visiting() ? cousinCart() : homeCart();
  const d = homeDoorPos(); G.pos.x = d.x; G.pos.z = d.z;
  sfx.tap(); syncRides();
};
G.syncVisitRide=()=>{syncRides();nearest=null;hud.act.style.display="none"};
function syncRides() {
  if (!player) return;
  if (!cartOwned()) G.driving = false;
  if (cartOwned() && !G.cart) {
    G.cart = visiting() ? cousinCart() : homeCart();
    // tell them once they're out in the town (the title screen may still be up)
    const hint = setInterval(() => { if (G.playing && !anyPanel()) { clearInterval(hint); if (!G.driving) toast("Your golf cart is parked in the driveway! Walk up and tap 🛺 to drive.", { icon: "🛺" }); } }, 4000);
  }
  if (!bikeOwned()) { G.biking = false; G.bike = null; }
  else if (!G.biking && !G.bike) G.bike = homeBike();
  const kart = cartOwned() && !!G.driving, bike = !kart && !!G.biking && !G.tree && !G.home && !G.inStore;   // no bike up a ladder or indoors
  rides.kart.visible = cartOwned();
  // parked: the bike stands in the town where you left it; riding: under the kid
  if (bikeOwned() && !G.biking && G.bike) {
    if (rides.bike.parent !== scene) scene.add(rides.bike);
    rides.bike.visible = true; rides.bike.position.set(G.bike.x, 0, G.bike.z); rides.bike.rotation.y = G.bike.yaw;
  } else {
    if (rides.bike.parent !== player.root) { player.root.add(rides.bike); rides.bike.rotation.y = 0; rides.bike.position.x = rides.bike.position.z = 0; }
    rides.bike.visible = bike;
  }
  // parked: the cart lives in the scene (and blocks the way); driving: under the kid
  if (!world.colliders.includes(CART_COL)) world.colliders.push(CART_COL);
  CART_COL.off = !cartOwned() || !!G.driving;
  if (cartOwned() && !G.driving) {
    if (rides.kart.parent !== scene) scene.add(rides.kart);
    rides.kart.position.set(G.cart.x, 0, G.cart.z); rides.kart.rotation.y = G.cart.yaw;
    CART_COL.x = G.cart.x; CART_COL.z = G.cart.z;
  } else if (rides.kart.parent !== player.root) { player.root.add(rides.kart); rides.kart.rotation.y = 0; rides.kart.position.x = rides.kart.position.z = 0; }
  // the kid sits lower in a kart and higher on a bike; the ride itself stays on the ground
  // a real character sits (the Mixamo "seated" clip) with the hips at seat height; the stand-in just moves
  const hero = !!player.hero;
  if (player.hold && !G.tree) { player.holding = kart || bike ? "seated" : null; player.hold(player.holding); }
  // in the cart: the seated clip's hips sit ~0.3 x height off the ground; lift them onto the 0.75 seat cushion
  // (was -0.05: the kid sank into the seat and flickered through the cart as it moved)
  const lift = hero ? (kart ? Math.max(0, 0.86 - 0.3 * (player.height || 1.8)) : bike ? 0.35 : 0) : kart ? 0.3 : bike ? 0.35 : 0;
  player.root.userData.lift = lift;
  if (rides.kart.parent === player.root) rides.kart.position.y = -lift;
  if (rides.bike.parent === player.root) rides.bike.position.y = -lift;
}
const speedNow = () => (G.swim ? 2.2 : (G.driving ? (turboCart() ? 9.2 : 6.8) : G.biking && !G.home && !G.inStore ? 6.8 : 4.6) * (G.boost > 0 ? 1.35 : 1)) * sickSpeed();

// ---------------------------------------------------------------- guide arrow + beacon
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffbe0b }));
arrow.visible = false; scene.add(arrow);
const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 14, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffbe0b, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
beacon.visible = false; scene.add(beacon);
// glowing arrows on the street to the front door once it's getting late (hometrail.js)
initHomeTrail(scene, (a, b) => roadPath(a, b));
// the car wash + dog walk out in the town (their own arrows, spots and the handshake)
initFieldJobs(scene);
// playing with your dreams: the Bike Trail, the Turbo Lap, puppy playtime, painting (2026-12-12)
initDreamPlay(scene);

// Where an id is: house ids, SPOTS keys, "sale" / "job" (nearest), "stand".
G.resolve = (id) => {
  if (!S || !S.daily) return null;
  if (id === "sale") {
    let best = null;
    for (const hid in S.daily.sales) if (S.daily.sales[hid].some((it) => !it.sold)) { const hs = house(hid), t = { x: hs.sx, z: hs.sz + (hs.face === "n" ? -1.4 : 1.4), label: hs.name + "'s yard sale" }; if (!best || dist(t) < dist(best)) best = t; }
    return best;
  }
  if (id === "job") {
    let best = null;
    for (const j of S.daily.jobs) if (!j.done) { const hs = house(j.house), t = { x: hs.fx, z: hs.fz, label: hs.name }; if (!best || dist(t) < dist(best)) best = t; }
    return best || (grandmaJob() ? G.resolve("grandma") : null);
  }
  if (id === "stand") id = "stand_home";
  if (id === "flea" && !E.isWeekend(S.day)) return { ...SPOTS.flea, label: "Flea Market (weekends)" };
  const hs = house(id); if (hs) return { x: hs.fx, z: hs.fz, label: hs.name };
  if(id.startsWith("stop") && STOPS[id.slice(4)]){
    const [name,x,z]=STOPS[id.slice(4)];return {x,z,label:name+" bus stop"};
  }
  const sp = SPOTS[id]; if (sp) return { x: sp.x, z: sp.z, label: sp.name };
  if (id === "treehouse") return { x: TH.base.x, z: TH.base.z, label: "Treehouse" };
  if (id.startsWith("friend_")) return friendSpot(id.slice(7));
  if (id === "cousinhost") return G.coopHostSpot && G.coopHostSpot();   // your cousin's kid (two-player: coop.js)
  return null;
};
const dist = (t) => Math.hypot(t.x - G.pos.x, t.z - G.pos.z);
G.setGuide = (id, auto) => {
  const t = G.resolve(id);
  if (!t) { toast(id === "sale" ? "No yard sales left today. Try tomorrow!" : "Nothing like that right now.", { icon: "🗺️", say: true, key: id === "sale" ? "nosales" : "nothing" }); return; }
  leaveStore();
  G.guide = { ...t, id };
  G.auto = auto ? (findPath(G.pos, t) || roadPath(G.pos, t)) : null;
  speak((auto ? "Let's go to " : "Follow the arrow to ") + t.label + "!", "letsgo");
  toast((auto ? "Walking to " : "Follow the arrow to ") + t.label, { icon: "➡️" });
};
// A route along the road grid (and round the square's buildings) so auto-walk never runs into a house.
G.roadPath = (from, to) => roadPath(from, to);
// 2026-12-12: to or from a cul-de-sac: down its street to the ring road, then the town's road grid
function roadPath(from, to) {
  const cf = culOf(from), ct = culOf(to);
  if (!cf && !ct) return gridPath(from, to);
  if (cf && ct && cf === ct) return [{ x: from.x, z: cf.z }, { x: to.x, z: cf.z }, { x: to.x, z: to.z }];
  const mouth = (c) => ({ x: c.dir < 0 ? c.x1 + 2 : c.x0 - 2, z: c.z });
  const pts = [];
  if (cf) pts.push({ x: from.x, z: cf.z }, mouth(cf));
  pts.push(...gridPath(cf ? mouth(cf) : from, ct ? mouth(ct) : to));
  if (ct) pts.push({ x: to.x, z: ct.z }, { x: to.x, z: to.z });
  return pts;
}
const culOf = (p) => { const a = culArea(p.x, p.z); return a && (Math.abs(p.x) > 61 || Math.abs(p.z) > 61) ? a.cul : null; };
function gridPath(from, to) {
  const inSq = (p) => Math.abs(p.x) < 15 && Math.abs(p.z) < 15;
  const sqSide = (p) => (p.x < -1 ? -1 : 1);
  const snap = (p) => {
    if (inSq(p)) return { x: sqSide(p) * 6, z: 20, axis: "h", r: 20 };
    let best = null;
    for (const r of ROADS) {
      const v = { x: r, z: clamp(p.z, -60, 60), axis: "v", r }, hz = { x: clamp(p.x, -60, 60), z: r, axis: "h", r };
      for (const q of [v, hz]) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (!best || d < best.d) best = { ...q, d }; }
    }
    return best;
  };
  const inter = (a, t) => {
    let best = null;
    for (const r of ROADS) {
      const q = a.axis === "v" ? { x: a.r, z: r } : { x: r, z: a.r };
      const c = Math.abs(q.x - a.x) + Math.abs(q.z - a.z) + Math.abs(q.x - t.x) + Math.abs(q.z - t.z);
      if (!best || c < best.c) best = { ...q, c };
    }
    return { x: best.x, z: best.z };
  };
  const pts = [];
  if (inSq(from)) pts.push({ x: sqSide(from) * 6, z: from.z });
  const a = snap(from), b = snap(to);
  pts.push({ x: a.x, z: a.z });
  if (!(a.axis === b.axis && a.r === b.r)) {
    const ia = inter(a, b), ib = inter(b, ia);
    pts.push(ia);
    if (ia.x !== ib.x && ia.z !== ib.z) pts.push({ x: ia.x, z: ib.z });
    pts.push(ib);
  }
  pts.push({ x: b.x, z: b.z });
  if (inSq(to)) pts.push({ x: sqSide(to) * 6, z: to.z });
  pts.push({ x: to.x, z: to.z });
  return pts;
}

// ---------------------------------------------------------------- markers over places
const RING = { sale: "#fb8500", job: "#e63946", shop: "#2a9d8f", film: "#ff006e", stand: "#ffbe0b", home: "#3a86ff", give: "#8ac926" };
for (const hs of HOUSES) marker("h_" + hs.id, "🏠", hs.fx, 7.4, hs.z, RING.home);
for (const id of ["market", "toyswap", "cards", "antique", "sports", "flea"]) marker(id, SPOTS[id].icon, SPOTS[id].x, 5.6, SPOTS[id].z - (id === "market" ? 1.5 : 0), RING.shop);
marker("fountain", "📸", 0, 5.2, 3, RING.film); marker("skate", "📸", 53, 4.4, 33, RING.film);
marker("shelter", "🐾", -48, 6.8, 33, RING.give); marker("garden", "🌻", -30, 3.4, 30, RING.give);
for (const k in SPOTS) if (SPOTS[k].stand) marker(k, "🍋", SPOTS[k].x, 3.2, SPOTS[k].z, RING.stand).scale.set(1.25, 1.25, 1);
marker("treehouse", "🌳", TH.base.x, 6.4, TH.base.z, RING.film);
busStops();
initDucks();
const CAT_COL = { toys: 0xff8fab, cards: 0x3a86ff, vintage: 0x9d4edd, sports: 0x8ac926, music: 0xfb8500, books: 0xffd60a };

G.refreshWorld = () => {
  if (!S || !S.daily) return;
  const M = world.markers;
  for (const hs of HOUSES) {
    const m = M["h_" + hs.id];
    if (hs.id === "home") { setBubble(m, "🏠", RING.home); m.visible = true; m.position.set(hs.fx, 7.6, hs.z); m.userData.baseY = 7.6; continue; }
    if (hs.id === "grandma") { const j = grandmaJob(); m.visible = !!j; if (j) setBubble(m, "❗", RING.job); continue; }
    const sale = S.daily.sales[hs.id], live = sale && sale.some((it) => !it.sold), job = jobAt(hs.id);
    showSale(hs.id, live ? sale : null, live ? sale.map((it) => CAT_COL[E.itemDef(it.id).cat]) : []);
    if (live) { setBubble(m, "🏷️", RING.sale); m.visible = true; m.position.x = hs.sx; m.position.z = hs.sz; m.userData.baseY = 3.6; }
    else if (job) { setBubble(m, "❗", RING.job); m.visible = true; m.position.x = hs.fx; m.position.z = hs.z; m.userData.baseY = 6.6; }
    else m.visible = false;
  }
  const wk = E.isWeekend(S.day);
  showFlea(wk); showFleaSellers(wk); M.flea.visible = wk;
  for (const gv of E.GIVE) showGift(gv.id, !!S.gives[gv.id]);
  showDream("treehouse", S.dreamsOwned.includes("treehouse")); showDream("art", S.dreamsOwned.includes("art"));
  M.treehouse.visible = S.dreamsOwned.includes("treehouse") && !G.tree;
  setPuppy(S.dreamsOwned.includes("puppy"));
  syncDreamPlay();
  // rainy days: the stand markers turn to ☕ (hot cocoa stands)
  const sIcon = cocoaDay() ? "☕" : "🍋";
  for (const k in SPOTS) if (SPOTS[k].stand) {
    if ((M[k].userData.icon || "🍋") !== sIcon) {
      const old = M[k]; world.scene.remove(old); if (old.material) { old.material.map && old.material.map.dispose(); old.material.dispose(); }
      marker(k, sIcon, SPOTS[k].x, 3.2, SPOTS[k].z, RING.stand).scale.set(1.25, 1.25, 1); world.markers[k].userData.icon = sIcon;
    }
    M[k].visible = !G.stand;
  }
  syncRides();
  G.hud();
};

// ---------------------------------------------------------------- what you can use right here
function interactables() {
  const L = [];
  const add = (id, x, z, icon, label, act, r = 2.6) => L.push({ id, x, z, icon, label, act, r });
  // inside the house: only the things in there (home.js)
  if (G.evening || G.cutscene) return L;   // a scene is running (evening.js / the cousin's arrival)
  // visiting a cousin's town (two-player): talk to them, and drive your cart. Their town's money stays theirs.
  if (visiting()) {
    // the host's treehouse: climb up (and down) too (2026-12-10)
    if (G.swim) return [poolSpot()];   // your cousin's pool too (2026-12-10)
    if (G.tree) { if (G.tree.ph === "in" && !G.otherOnLadder()) add("thdown", TH.top.x, TH.top.z, "⬇️", "Climb down", () => startDown(G, player), 0.9); return L; }
    if (S.dreamsOwned.includes("treehouse") && !G.driving && !G.otherOnLadder()) add("thclimb", TH.base.x, TH.base.z, "🌳", "Climb up to the treehouse", () => startClimb(G, player), 1.8);
    const hz = hostSpot(); if (hz) L.push(hz);
    if (!G.driving && G.cart) add("cart", G.cart.x, G.cart.z, "🛺", "Drive the golf cart", enterCart, 2.3);
    if (bikeOwned() && !G.driving && !G.biking && G.bike) add("bike", G.bike.x, G.bike.z, "🚲", "Ride my bike", hopOnBike, 1.8);
    // the ice cream truck and the pool, with your cousin (you pay from your own save: coop.js G.pay)
    if (npcs.truck && !G.driving) add("icecream", npcs.truck.x, npcs.truck.z, "🍦", "Ice cream!", SC.iceCream, 3.8);
    { const pz = poolSpot(); if (pz && !G.driving) L.push(pz); }
    L.push(...playSpots());   // the playground works for both of you
    return L;
  }
  if (G.swim) return [poolSpot()];
  if (G.home) {
    const life = homeLifeSpots(); if (life) return life;   // fridge / cooking / dishes / sweeping / the couch (homelife.js)
    const hs = homeSpots(G, HOME_ACTS);
    for (const s of choreSpots()) hs.push(s);
    // Mom's chores: once a day, petty cash for tidying (life.js)
    if (G.home.zone === "g" && !allChoresDone() && !choreSpots().length) { const w = homeToW(-0.9, 0.9); hs.push({ id: "chores", x: w.x, z: w.z, icon: "🧹", label: "Chores for Mom", act: choresMenu, r: 1.3 }); }
    return hs;
  }
  // up in the treehouse: only the things up there
  if (G.tree) {
    if (G.tree.ph !== "in") return L;
    add("treehouse", TH.tripod.x - 0.5, TH.tripod.z + 0.45, "🎬", "Film in your treehouse", () => film(S.daily.trend), 0.9);
    add("thjars", TH.x + 1.2, TH.cab.z1 - 0.55, "🐷", "Check my money", SC.openJars, 0.85);
    add("thbook", TH.shelf.x + 0.55, TH.shelf.z + 0.43, "📚", "Read a money book", SC.moneyBook, 0.8);
    add("thscope", TH.scope.x, TH.scope.z - 0.6, "🔭", "Look through the telescope", treeScope, 0.75);
    if (!((G.cousinOnLadder && G.cousinOnLadder()) || G.otherOnLadder())) add("thdown", TH.top.x, TH.top.z, "⬇️", "Climb down", () => startDown(G, player), 0.9);   // (wait for your cousin to get off the ladder)
    return L;
  }
  // a job out in the town: its spots (scrub a side, get paid, give the dog back) and not the client's usual door
  const busy = G.job ? G.job.client.houseId : null;
  for (const s of jobSpots()) L.push(s);
  for (const s of friendSpots()) L.push(s);
  for (const s of dreamSpots()) L.push(s);   // play with your dreams (dreamplay.js)
  L.push(...playSpots());   // swings, slides, seesaw, merry-go-round (playground.js)
  const cz = cousinSpot(); if (cz && !G.stand && !G.job) L.push(cz);
  const pz = poolSpot(); if (pz) L.push(pz);
  if (cartOwned() && !G.driving && G.cart) add("cart", G.cart.x, G.cart.z, "🛺", "Drive the golf cart", enterCart, 2.3);
  if (bikeOwned() && !G.driving && !G.biking && G.bike) add("bike", G.bike.x, G.bike.z, "🚲", "Ride my bike", hopOnBike, 1.8);
  for (const hs of HOUSES) {
    if (hs.id === busy) continue;
    // 2026-12-10: the house is walk-in now (walk through the door, or tap this to go in)
    if (hs.id === "home") { add("home", hs.fx, hs.fz, "🏠", "Go inside", () => walkIn(G)); continue; }
    if (hs.id === "grandma") { add("grandma", hs.fx + 1, hs.fz, "👵", "Grandma Lou", () => openJob("grandma")); continue; }
    const sale = S.daily.sales[hs.id];
    if (sale && sale.some((it) => !it.sold)) add(hs.id, hs.sx, hs.sz, "🏷️", "Yard sale", () => openSale(hs.id), 2.8);
    else if (jobAt(hs.id)) add(hs.id, hs.fx, hs.fz, E.JOBS[jobAt(hs.id).type].icon, "Job: " + E.JOBS[jobAt(hs.id).type].name, () => openJob(hs.id));
  }
  for(const id of ["market","toyswap","cards","antique","sports","shelter"]){
    const sp=SPOTS[id];
    add(id,sp.x,sp.z,sp.icon,"Enter "+sp.name,()=>{if(G.driving)exitCart();goInStore(id)},3);
  }
  // 2026-12-12 (user): the parked school bus is walk-in: climb aboard from either side (visits.js enterBus).
  if(Math.abs(G.pos.x-40)<6.6&&Math.abs(G.pos.z-22.6)<2.72)
    add("stop0",G.pos.x,G.pos.z,"🚌","Get on the bus",()=>{if(G.driving)exitCart();enterBus()});
  STOPS.forEach(([name,x,z],i)=>add("stop"+i,x,z,"🚌","Ride the bus • "+name,()=>{
    if(G.driving)exitCart();
    chooseStop(i);
  },i===0?3:1.86));
  add("flea", SPOTS.flea.x, SPOTS.flea.z, "⛺", "Flea Market", fleaMenu, 3.2);
  // 2026-12-12 (user): feed the ducks from the pond's bank (ducks.js). Free, a handful at a time.
  if (!G.driving && !G.job && nearPond(G.pos.x, G.pos.z)) add("ducks", G.pos.x, G.pos.z, "🌾", "Feed the ducks", feedTheDucks, 1);
  add("fountain", SPOTS.fountain.x, SPOTS.fountain.z, "💃", "Film a dance", () => film("dance"), 3);
  add("skate", SPOTS.skate.x, SPOTS.skate.z, "🛹", "Film skate tricks", () => film("skate"), 3);
  add("garden", SPOTS.garden.x, SPOTS.garden.z, "🌻", "Community Garden", () => SC.openGive("garden"), 3);
  { const mine = G.stand || G.standAway, ic = cocoaDay() ? "☕" : "🍋";
    for (const k in SPOTS) if (SPOTS[k].stand && (!G.stand || G.stand.spot === SPOTS[k].stand)) add(k, SPOTS[k].x, SPOTS[k].z, ic, mine && mine.spot === SPOTS[k].stand ? (G.standAway ? "Open my stand again" : "My stand") : standWord(), () => openStandSpot(k), 2.2); }
  if (npcs.truck) add("icecream", npcs.truck.x, npcs.truck.z, "🍦", "Ice cream!", SC.iceCream, 3.8);
  if (S.dreamsOwned.includes("treehouse") && !G.driving && !G.otherOnLadder() && !(G.cousinOnLadder && G.cousinOnLadder())) add("thclimb", TH.base.x, TH.base.z, "🌳", "Climb up to the treehouse", () => { startClimb(G, player); sticker("treeclimb"); }, 1.8);
  return L;
}
// what the things in the house open (home.js homeSpots)
const HOME_ACTS = {
  openHome: SC.openHome, tv: SC.tvNews, workbench: openWorkbench, jars: SC.openJars, book: SC.moneyBook, computer: openLaptop,
  bed: () => (S.time >= 17 ? startEvening() : SC.confirmBed()), online: openOnline, bank: openBank, invest: openInvest, isTeen, player: () => player,
  couch: sitWithDad, fridge: openFridge, cook: cookWithMom
};
// The telescope: what you can see from up here (a little fun, and a money thought to take home)
function treeScope() {
  const sights = [["🍦", "The ice cream truck is driving around town!"], ["🏊", "Kids are splashing at the pool. Hot days = lemonade days!"],
    ["🏷️", "You can spot a yard sale from up here!"], ["⛲", "Someone is dancing at the fountain. ShineCam!"], ["🐾", "The shelter dogs are playing outside."]];
  const [icon, text] = sights[Math.floor(Math.random() * sights.length)];
  toast(text, { icon, ms: 4000 });
}
function fleaMenu() {
  if (!E.isWeekend(S.day)) { toast("The Flea Market is open on Saturday and Sunday!", { icon: "⛺", say: true, key: "fleaclosed" }); return; }
  const q = panel({ title: "Flea Market", icon: "⛺", sayKey: "flea", sayText: "Flea market! Buy or sell?" });
  q.body.append(h("div", { class: "row" }, btn("Buy stuff", () => { q.close(true); openSale("flea"); }, { icon: "🛍️", cls: "go" }), btn("Sell stuff", () => { q.close(true); openShop("flea"); }, { icon: "💰", cls: "go" })));
}

// ---------------------------------------------------------------- HUD
const $ = (id) => document.getElementById(id);
const hud = { wallet: $("h-wallet"), save: $("h-save"), dream: $("h-dream"), fill: $("h-fill"), day: $("h-day"), clock: $("h-clock"), wx: $("h-wx"), bag: $("h-bag"), goal: $("goal"), goalT: $("goal-text"), name: $("h-name"), act: $("action"), actI: $("action-icon"), actL: $("action-label") };
let lastGoalKey = "";
G.hud = () => {
  if (!S) return;
  hud.name.textContent = S.avatar + " " + S.name;
  hud.wallet.textContent = "$" + S.wallet;
  hud.save.textContent = "$" + S.jars.save;
  const d = S.dream && E.DREAMS[S.dream];
  hud.dream.textContent = d ? d.icon + " $" + S.jars.save + " / $" + d.cost : "🌟 Pick a dream!";
  hud.fill.style.width = d ? Math.min(100, S.jars.save / d.cost * 100) + "%" : "0%";
  const ready = !!(d && S.jars.save >= d.cost);
  hud.fill.parentElement.classList.toggle("ready", ready);
  if (ready) hud.dream.textContent = d.icon + " Tap to get it!";
  // saved enough: offer the dream now, once a day, at a calm moment (not mid-job, in a store, a scene or a game)
  if (ready && G.playing && S.daily && S.daily.dreamAsk !== S.dream && !blocking() && !Mini.active && !G.inStore && !G.cutscene && !G.evening && !G.job && !G.fun && !G.stand && !G.ending && !visiting()) SC.dreamReady();
  hud.day.textContent = "Day " + S.day + " · " + E.weekday(S.day).slice(0, 3);
  hud.clock.textContent = clockText();
  hud.wx.textContent = E.WEATHER[S.daily ? S.daily.weather : "sunny"].icon;
  hud.bag.textContent = S.backpack.length ? S.backpack.length : "";
  const g = visitGoal() || currentGoal();
  $("goal-show").style.display=G.inStore?"none":"";
  $("goal-walk").style.display=G.inStore?"none":"";
  const key = g ? g.text : "";
  if (key !== lastGoalKey) {
    lastGoalKey = key;
    hud.goal.style.display = g ? "" : "none";
    if (g) { hud.goalT.textContent = g.icon + " " + g.text; hud.goal.dataset.target = g.target || ""; if (g.late && !G.saidLate) { G.saidLate = true; speak(g.text, "late"); } }
  }
};
$("goal-show").addEventListener("click", () => { const t = hud.goal.dataset.target; if (t) G.setGuide(t, false); });
$("goal-walk").addEventListener("click", () => { const t = hud.goal.dataset.target; if (t) G.setGuide(t, true); });
$("b-map").addEventListener("click", () => { sfx.tap(); if (!blocking()) SC.openMap(); });
$("b-bag").addEventListener("click", () => { sfx.tap(); if (!blocking()) openBackpack(); });
$("b-phone").addEventListener("click", () => { sfx.tap(); if (!blocking()) openShineCam(); });
$("b-eyes").addEventListener("click", () => { sfx.tap(); if (!blocking()) toggleEyes(); });
$("b-jars").addEventListener("click", () => { sfx.tap(); if (!blocking()) SC.openJars(); });
$("b-pause").addEventListener("click", () => { sfx.tap(); if (!blocking()) SC.pauseMenu(); });
$("h-dreambox").addEventListener("click", () => { sfx.tap(); if (blocking()) return; const d = S && S.dream && E.DREAMS[S.dream]; if (d && S.jars.save >= d.cost) SC.dreamReady(); else SC.openJars(); });
hud.act.addEventListener("click", () => { if (nearest && !blocking()) { sfx.tap(); nearest.act(); } });

on("money", (n) => { if (n > 0) { sfx.coin(); } G.hud(); hud.wallet.parentElement.classList.remove("bump"); void hud.wallet.offsetWidth; hud.wallet.parentElement.classList.add("bump"); });
on("toast", (t, o) => toast(t, o));
on("tip", (t, id) => toast(t, { icon: "💡", say: true, key: id && "tip_" + id, ms: 5000, cls: "tip" }));
on("sticker", (id) => { const st = E.STICKERS[id]; toast("New sticker: " + st.name + "!", { icon: st.icon, cls: "sticker" }); });
on("progress", () => G.hud());

// ---------------------------------------------------------------- day flow
let warnedLate = false;
function onDayStart() {
  warnedLate = false; G.saidLate = false;
  ensureCousin();
  cousinDay();     // your cousin first, then the friends (nobody on the map twice: actors.js)
  hostNewDay();    // (your real cousin's screen follows: coop.js)
  setHosts(S.daily);
  placeFriends();
  // the kid's own room upstairs (a girl's or a boy's room, their name over the bed), Mom + Dad downstairs
  const hd = heroDef(S.hero || "kid_f");
  ensureCousin();
  setBedroom(hd ? hd.sex : "f", S.name, true);   // bunk beds: your cousin sleeps up top
  placeParents();
  G.refreshWorld();
  setSky(S.time, S.daily.weather);
  const W = E.WEATHER[S.daily.weather];
  toast(`Day ${S.day}: ${E.weekday(S.day)}, ${W.name} ${W.icon}`, { icon: "☀️", say: true, key: "day_" + S.daily.weather, ms: 4000 });
  if (E.isWeekend(S.day)) setTimeout(() => toast("It's the weekend! The Flea Market and the pool are open. ⛺🏊", { icon: "⛺" }), 1500);
  if (!S.cousin.arrived) setTimeout(() => { if (G.playing && !S.cousin.arrived && !G.cutscene) cousinArrives(); }, 2500);
  else if (rollSick()) setTimeout(() => sickMorning(() => { walkIn(G); S.time = DINNER; startEvening(); }), 1200);
}
// Bedtime goes through the evening first (evening.js): dinner, the dance party, play time, the bunk beds. Then the
// recap. (Going to bed early, before 5, still skips straight to it.)
G.endDay = () => {
  if (G.ending) return;
  if (!G.evening && S.time >= 17) { startEvening(); return; }
  finishDayNow();
};
G.finishDay = (after) => { after && after(); finishDayNow(); };
G.closeAllForEvening = () => {
  leaveStore();
  stopFun(); closeStand(); closeAll(); cancelFieldJob(); clearChores();
  if (G.tree) leaveTree();
  // (2026-12-12, user: "if we are in the golf cart headed home we should be allowed to guide the cart home and not be
  // thrown out of the cart": the cart stays; evening.js lets you drive home and parks it in the driveway for you)
  if (G.swim) { G.swim = false; G.pose = null; G.poseKeep = false; }
};
function finishDayNow() {
  if (G.ending) return;
  G.ending = true;
  stopFun(); closeStand(); closeAll(); cancelFieldJob(); clearChores(); leaveTree(); G.swim = false;
  G.auto = null; G.guide = null;
  G.pos.x = START.x; G.pos.z = START.z; G.yaw = 0;
  S.pos = { x: START.x, z: START.z, yaw: 0 };
  G.camYaw = Math.PI;
  SC.recap(() => { G.ending = false; onDayStart(); });
}
G.quit = () => { if (visiting()) { leaveVisit(); return; } closeStand(); cancelFieldJob(); G.playing = false; S.pos = herePos(); leaveTree(); save(); SC.titleScreen(startGame); };
// Where to save the kid: up in the treehouse (or on its ladder) counts as the foot of the ladder.
function herePos() { return G.tree ? { x: TH.base.x, z: TH.base.z, yaw: Math.PI / 2 } : G.home ? homeDoorPos() : { x: G.pos.x, z: G.pos.z, yaw: G.yaw }; }
// Back on the ground at once (bedtime, quitting): no climb, the roof back on. (Out of the house too.)
function leaveTree() {
  leaveStore();
  if (G.home) { leaveHome(G, player, true); syncRides(); if (player) player.root.position.y = 0; }
  if (!G.tree) return;
  G.tree = null; G.pos.x = TH.base.x; G.pos.z = TH.base.z;
  if (player) { if (player.hold) { player.holding = null; player.hold(null); } if (player.body) player.body.rotation.y = 0; player.root.position.y = 0; }
  if (world.dyn.treehouseRoof) world.dyn.treehouseRoof.visible = true;
}
G.playSecs = 0;
G.resetTimer = () => { G.playSecs = 0; };

async function startGame() {
  // a cousin's link (?cousin=CODE): join their town as their cousin (coop.js), once
  if (INVITE && !G.visitTried) {
    G.visitTried = true;
    const p = panel({ title: "Joining your cousin...", icon: "📲", noClose: true });
    p.body.append(h("p", { class: "center" }, "Finding your cousin's game. This can take a few seconds."));
    const w = await joinVisit(INVITE);
    p.close(true);
    if (w) return startVisit(w);
    toast("Couldn't find your cousin's game. Ask them to open it again and send a new link!", { icon: "📶", ms: 6000 });
  }
  checkMailbox();   // money a cousin sent while you were away (coop.js)
  // the character file is ~1 MB: load it (with the shared clips) before the day starts
  const load = document.getElementById("loading");
  if (load) load.style.display = "";
  try { await loadBody(S.hero || "kid_f"); } catch (e) { console.warn("character:", e.message); }
  if (load) load.style.display = "none";
  makePlayer();
  // the townsfolk bodies (~6 MB) arrive in the background; Grandma and the shopkeepers first. Until each one lands,
  // the people wearing it are stand-in figures.
  if (!G.townLoading) {
    G.townLoading = true;
    loadTown(upgradeActors, homeFirst());
    // the Meshy vehicles (~10 MB) alongside: a ride the kid owns first
    const mine = S.dreamsOwned.includes("bike") ? ["golfcart", "ebike"] : ["golfcart"];   // everyone has the cart
    loadStreets(mine, (id) => { meshyRide(id); syncRides(); });
  }
  const go = () => {
    if (!S.started || !S.daily) startDay();
    G.pos.x = S.pos.x; G.pos.z = S.pos.z; G.yaw = S.pos.yaw || 0;
    G.camYaw = G.yaw + Math.PI;
    G.playing = true; G.playSecs = 0;
    Music.scene("play");
    document.body.classList.add("playing");
    onDayStart();
  };
  // testing: ?treehouse=1 gives this player the treehouse dream (to try the ladder without saving up $300 first)
  if (new URLSearchParams(location.search).get("treehouse") === "1" && !S.dreamsOwned.includes("treehouse")) { S.dreamsOwned.push("treehouse"); if (S.dream === "treehouse") S.dream = null; save(); }
  if (!S.dream && S.dreamsOwned.length < Object.keys(E.DREAMS).length) SC.pickDream(false, go); else go();
}

// Playing as the cousin in someone else's town (coop.js): their day, their weather, their clock; your money.
async function startVisit(w) {
  beginVisit(w);
  try { await loadBody(S.hero); } catch (e) { console.warn("character:", e.message); }
  G.cart = null; G.driving = false;   // your own cart, parked beside your cousin's (cousinCart)
  makePlayer();
  if (!G.townLoading) { G.townLoading = true; loadTown(upgradeActors, homeFirst()); loadStreets(["golfcart"], (id) => { meshyRide(id); syncRides(); }); }
  if (!G.cart) syncRides();
  G.pos.x = S.pos.x; G.pos.z = S.pos.z; G.yaw = S.pos.yaw || 0; G.camYaw = G.yaw + Math.PI;
  G.playing = true; G.playSecs = 0;
  Music.scene("play");
  document.body.classList.add("playing");
  visitDay();
  placeHost();
  const v = G.visitInfo();
  toast(`You're ${heroDef(S.hero) ? heroDef(S.hero).name : "the cousin"} in ${v.hostName}'s town! Stay close and help out. 🤝`, { icon: "📲", ms: 6000 });
}
function visitDay() { setHosts(S.daily); G.refreshWorld(); setSky(S.time, S.daily.weather); }
G.visitNewDay = visitDay;

// ---------------------------------------------------------------- the loop
let nearest = null, last = performance.now(), saveT = 0, hudT = 0;
const clock = { warned: false };
function frame(now) {
  requestAnimationFrame(frame);
  for (const f of G.uiTicks) f(now);   // UI games that animate (evegames.js) ride the game's own frame
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  // the character line-up (select.js) has the screen to itself while it's open
  // (it stands on the home lawn in the real town: keep the town ticking and the sun's shadows round the lawn)
  if (G.sel) { G.sel.update(dt); updateWorld(dt, G.sel.cam); updateDucks(dt, G.sel.cam); followSun(world.sunDir, G.sel.at.x, G.sel.at.z, dt); draw(G.sel.scene, G.sel.cam); return; }
  pollInput(dt);
  if (G.playing && S && S.daily) {
    solidFrame();   // everything solid this frame (solid.js)
    navFrame(performance.now());   // the smart-route grid follows the colliders (nav.js)
    // (the dinner talk is a bar, not a panel, but it holds the scene like one: the kid stays in their chair)
    const block = blocking() || Mini.active || (G.evening && G.evening.step === "dinner");
    if (!block) {
      // back / menu / shortcuts
      if (G.ride) { if (Input.take("back")) G.ride.off(); Input.take("bag"); } else Input.take("alt");
      if(G.inStore && Input.take("back"))leaveStore();
      else if (Input.take("menu") || Input.take("back")) SC.pauseMenu();
      if (Input.take("phone")) openShineCam();
      if (Input.take("map")) SC.openMap();
      if (Input.take("bag")) openBackpack();
      if(visitingShop()){
        stepVisit(dt);
        showAction(visitAction());
      }else movePlayer(dt);
      // clock
      if (!G.ending && !visiting()) {   // (visiting: the clock is your cousin's, coop.js)
        S.time += dt * (E.DAY_END - E.DAY_START) / E.DAY_SECONDS;
        if (S.time >= 18.5 && !warnedLate) {
          warnedLate = true;
          // already home (inside, the yard, the treehouse): "stay close", not "head home" (user, 2026-12-10)
          if (whereAmI() === "out") toast("It's getting late! Head home soon. 🏠", { icon: "🌙", say: true, key: "late" });
          else toast("Dinner's at 7! Stay close to the house. 🍝", { icon: "🌙", say: true, key: "late_home" });
        }
        // 7 pm: Mom calls you home for dinner (evening.js); the clock stops at 8 while the evening plays out
        if (S.time >= DINNER && !G.evening) { G.endRide(); startEvening(); }
        if (S.time >= E.DAY_END) { S.time = E.DAY_END; if (!G.evening) G.endDay(); }
      }
      updateStand(dt);
      G.playSecs += dt;
      const lim = settings().limitMin;
      if (lim && G.playSecs > lim * 60 && !anyPanel()) { closeStand(); S.pos = herePos(); SC.timeUp(() => { G.playSecs = 0; }); }
      if (G.boost > 0) G.boost -= dt;
    } else {
      if (Input.take("back")) { if (Mini.onBack) Mini.onBack(); else if (!Mini.active) closeTop(); }
      Input.take("menu"); Input.take("phone"); Input.take("map"); Input.take("bag");
      if (G.stand && !blocking()) updateStand(dt);
      // a scene's pose plays under its panel too (filming, dinner, dance time): G.pose
      if (G.pose && player.hold && player.holding !== G.pose && player.has && player.has(G.pose)) { player.holding = G.pose; player.hold(G.pose); }
      if (G.scenePlace) G.scenePlace(player);   // a scene that seats / lays the kid somewhere (evening.js)
      player.update(dt, 0);
      if (blocking() || (G.evening && G.evening.step === "dinner")) hud.act.style.display = "none";   // (not during a mini-game, which may use it)
    }
    updateNpcs(dt);
    updateFriends(dt);
    updateCousin(dt);
    updateCoop(dt);
    updateEvening(dt);
    updateHomeLife(dt);
    updateSick(dt);
    updateParents(G, dt);
    updateStreets(dt);
    updateGuide(dt);
    updateHomeTrail(dt);
    updateFieldJobs(dt);
    updateDreamPlay(dt);
    updatePlayground(dt);
    setSky(S.time, S.daily.weather);
    saveT += dt; if (saveT > 15) { saveT = 0; S.pos = herePos(); save(); }
    hudT += dt; if (hudT > 0.3) { hudT = 0; G.hud(); }
  } else if (!G.playing) {
    // title: slow orbit over the town
    G.camYaw += dt * 0.05; G.pos.x = 0; G.pos.z = -10;
    Input.take("back");
  }
  updateCamera(dt);
  homeView(G, dt);   // the front door, which floor to draw
  { const shut = G.townShut = !!HOME.shut && !visitingShop();   // indoors with the door shut: skip the whole town (smooth on small tablets)
    if (world.town.visible === shut) { world.town.visible = !shut; if (LOOK.flowers) LOOK.flowers.visible = !shut; }
    if (LOOK.grass) LOOK.grass.visible = !shut && LOOK.grass.geometry.instanceCount > 0; }
  LOOK.pane.value = G.home && G.home.y > 2 ? HOME.UF + 1.25 : HOME.GF + 1.25;
  if (G.home) { world.hemi.intensity = Math.max(1.35, world.hemi.intensity * 1.25); world.hemi.groundColor.setHex(0xd9c7ae); world.hemi.color.lerp(_white, 0.6); }   // light bounces round a room
  else world.hemi.groundColor.setHex(0x5f8f45);
  updateWorld(dt, camera);
  updateDucks(dt, camera);
  followSun(world.sunDir, G.pos.x, G.pos.z, dt);
  autoQuality();
  if (!G.noRender && !G.covered) {   // (covered: the laptop's screen fills everything)
    if(visitingShop())drawVisit(renderer,camera.aspect);
    else draw(scene, camera);
  }
}

const _f = new THREE.Vector3(), _white = new THREE.Color(0xffffff);
function movePlayer(dt) {
  G.camYaw += Input.look; Input.look = 0;
  if (G.ride) G.inPitch = clamp((G.inPitch ?? 0.12) + Input.pitch, -0.35, 1);
  else if (G.home || (G.tree && G.tree.ph === "in")) G.inPitch = clamp((G.inPitch ?? 0.12) + Input.pitch, -0.6, 0.75);
  else G.camPitch = clamp(G.camPitch + Input.pitch, 0.35, 1.25);
  Input.pitch = 0;
  if (Input.zoom) { G.zoom = clamp((G.zoom || 0) + Input.zoom, -5, 6); Input.zoom = 0; }
  let mx = Input.move.x, my = Input.move.y;
  if (G.cutscene) mx = my = 0;   // the cousin's arrival plays out by itself
  // shaking hands: stand still for it
  if (G.lock > 0) { G.lock -= dt; mx = my = 0; }
  const indoor = !!G.home || !!(G.tree && G.tree.ph === "in") || !!G.ride;
  if (Input.take("eyes") && indoor) toggleEyes();
  if (indoor !== G.eyesBtn) { G.eyesBtn = indoor; $("b-eyes").style.display = indoor ? "" : "none"; }
  if (G.ride) return stepRide(dt, mx, my);
  if (indoor && G.eyes && Math.abs(mx) > 0.15) { G.camYaw -= mx * dt * 2.3; mx = 0; if (Math.abs(my) < 0.15) G.yaw = G.camYaw + Math.PI; }   // through your eyes: left / right turns you
  const manual = Math.hypot(mx, my) > 0.15;
  if (indoor && !G.eyes && (manual || (G.home && G.home.path))) {   // the camera swings round behind you as you walk
    const d = Math.atan2(Math.sin(G.yaw + Math.PI - G.camYaw), Math.cos(G.yaw + Math.PI - G.camYaw));
    G.camYaw += (Math.abs(d) > 2.5 && manual ? 0 : d) * Math.min(1, dt * (G.home && G.home.path ? 3 : 1.5));
  }
  let vx = 0, vz = 0, sp = 0;
  if (G.driving) { driveCart(dt, mx, my, manual); return afterMove(dt, Math.abs(G.vel)); }
  // the treehouse ladder: the climb drives the kid (no walking until they're up)
  if (G.tree && G.tree.ph !== "in") { const s = stepTree(G, player, dt); return afterMove(dt, s); }
  // lying in bed: stay put; push the stick to get up
  if (G.home && G.home.lying) { if (manual) getUp(G, player); else return afterMove(dt, 0); }
  // at the fridge, the sink, the stove or on the sofa with Dad (homelife.js): stay put; push the stick to step away
  if (heldStep(manual)) return afterMove(dt, 0);
  const hw = G.home && G.home.path && !manual ? homeWalkTarget(G) : null;
  if (manual) {
    G.auto = null; if (G.home) G.home.path = null;
    const fx = -Math.sin(G.camYaw), fz = -Math.cos(G.camYaw), rx = Math.cos(G.camYaw), rz = -Math.sin(G.camYaw);
    vx = rx * mx + fx * my; vz = rz * mx + fz * my;
    const m = Math.min(1, Math.hypot(mx, my));
    sp = (G.tree ? 2.4 : G.home ? 2.8 : speedNow()) * m;
    const l = Math.hypot(vx, vz); vx /= l; vz /= l;
  } else if (hw) {
    // the house's ⬆️ / ⬇️ / 🚪 buttons walk you there (up or down the stairs, out of the door)
    const dx = hw.x - G.pos.x, dz = hw.z - G.pos.z, d = Math.hypot(dx, dz) || 1;
    vx = dx / d; vz = dz / d; sp = Math.min(2.6, d / dt);
  } else if (G.auto && G.auto.length && !G.tree && !G.home) {
    const t = G.auto[0], dx = t.x - G.pos.x, dz = t.z - G.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.7) { G.auto.shift(); if (!G.auto.length) G.auto = null; }
    else { vx = dx / d; vz = dz / d; sp = speedNow(); }
  }
  if (sp > 0) {
    const ox = G.pos.x, oz = G.pos.z;
    G.pos.x += vx * sp * dt; G.pos.z += vz * sp * dt;
    if (G.tree) clampInside(G.pos);
    else if (G.swim) clampPool(G.pos);
    else if (G.home) { if (!stepHome(G, ox, oz, dt)) leaveHome(G, player, false); }
    else {
      collide(G.pos, 0.4);
      avoid(G.pos, 0.4, player.root, { statics: false });   // people, animals, the truck, traffic (2026-12-10)
      // through the front door: inside the house
      if (!G.driving && insideFootprint(G.pos.x, G.pos.z)) enterHome(G);
      // through a store's front door: inside the store (2026-12-12; not while a job, stand or auto-walk is going)
      if (!G.driving && !G.auto && !G.job && !G.fun && !G.stand) { const sid = doorWalk(G.pos, vx, vz); if (sid) goInStore(sid); }
    }
    // stuck on auto-walk (something in the way): skip to the next point
    if (G.auto && Math.hypot(G.pos.x - ox, G.pos.z - oz) < sp * dt * 0.2) { G.stuck = (G.stuck || 0) + dt; if (G.stuck > 0.8) { G.stuck = 0; G.auto.shift(); } } else G.stuck = 0;
    const want = Math.atan2(vx, vz);
    let dy = want - G.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    G.yaw += dy * Math.min(1, dt * 12);
  } else if (G.home) settleHome(G, dt);
  afterMove(dt, sp);
}
// Driving the golf cart: the stick picks the way to go (camera-relative, like walking); the cart speeds up and slows
// down (no instant top speed), and turns only while rolling, at a cart's turning rate. Auto-walk drives it too.
function driveCart(dt, mx, my, manual) {
  let want = null, m = 0;
  if (manual) {
    G.auto = null;
    const fx = -Math.sin(G.camYaw), fz = -Math.cos(G.camYaw), rx = Math.cos(G.camYaw), rz = -Math.sin(G.camYaw);
    const vx = rx * mx + fx * my, vz = rz * mx + fz * my;
    want = Math.atan2(vx, vz); m = Math.min(1, Math.hypot(mx, my));
  } else if (G.auto && G.auto.length) {
    const t = G.auto[0], dx = t.x - G.pos.x, dz = t.z - G.pos.z, d = Math.hypot(dx, dz);
    if (d < 1.4) { G.auto.shift(); if (!G.auto.length) G.auto = null; }
    else { want = Math.atan2(dx, dz); m = 1; }
  }
  const top = speedNow() * m;
  let dy = 0;
  if (want !== null) { dy = want - G.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; }
  // a sharp turn-around slows it down first
  const target = want === null ? 0 : top * (Math.abs(dy) > 1.6 ? 0.35 : 1);
  const rate = target > G.vel ? 6 : want === null ? 7 : 11;
  G.vel += Math.sign(target - G.vel) * Math.min(Math.abs(target - G.vel), rate * dt);
  const turn = 2.6 * Math.min(1, G.vel / 2.2) * dt;
  G.yaw += Math.max(-turn, Math.min(turn, dy));
  if (G.vel > 0.01) {
    const ox = G.pos.x, oz = G.pos.z, step = G.vel * dt;
    G.pos.x += Math.sin(G.yaw) * step; G.pos.z += Math.cos(G.yaw) * step;
    collide(G.pos, 0.85);
    avoid(G.pos, 0.85, player.root, { statics: false });
    // hit something: lose most of the speed
    if (Math.hypot(G.pos.x - ox, G.pos.z - oz) < step * 0.5) G.vel *= 0.4;
  }
}
function toggleEyes(on = !G.eyes) { G.eyes = on; if (!G.eyesHint) { G.eyesHint = true; toast(on ? "You're looking through your own eyes now! 👀" : "Camera behind you", { icon: "👀" }); } }
G.toggleEyes = toggleEyes;
G.home0 = homeToW; G.goIn = (z) => { enterHome(G); G.home.zone = z; G.home.y = z === "u" ? HOME.UF : HOME.GF; };   // (tools/shots-extra.mjs)
// On a swing, a slide, the balloon... (playground.js startRide): the ride says where the kid is, which clip they hold, where
// the hands go, what the big button does and where the camera sits.
function stepRide(dt, mx, my) {
  const R = G.ride; R.t += dt; R.step(dt, mx, my);
  if (G.ride !== R) return afterMove(dt, 0);
  const w = R.pose(player), clip = (w && w.hold) || w || null;
  if (clip !== player.holding && player.hold) { player.holding = clip; player.hold(clip && player.has && player.has(clip) ? clip : null, (w && w.rate) || 1); }
  G.pos.x = player.root.position.x; G.pos.z = player.root.position.z; G.yaw = player.root.rotation.y; G.lastSpeed = 0;
  player.update(dt, 0); R.after(player);
  G.view = R.view(player);
  showAction(R.action());
}
function afterMove(dt, sp) {
  if (!!G.tree !== !!G.treeWas) {   // onto / off the ladder: the bike goes / comes back, the 🌳 marker hides / shows
    G.treeWas = !!G.tree; syncRides();
    world.markers.treehouse.visible = !G.tree && S.dreamsOwned.includes("treehouse");
  }
  if (!!G.home !== !!G.homeWas) {   // in / out of the house: no bike indoors; a hint the first time
    G.homeWas = !!G.home; syncRides(); G.auto = null;
    if (G.home && G.homeHint) { G.homeHint = false; toast("Welcome home! Your room is upstairs: walk up the stairs or tap ⬆️.", { icon: "🏠", ms: 5000 }); }
  }
  if (HOME.doorBar) HOME.doorBar.off = !G.driving;   // the cart doesn't fit through the front door
  G.lastSpeed = sp;
  // swimming (life.js): swim when moving, tread water when still, the body down in the water
  if (G.swim) { G.pose = sp > 0.2 ? "swim" : "tread"; G.poseKeep = true; }
  player.root.position.set(G.pos.x, (player.root.userData.lift || 0) + (G.tree ? G.tree.y : 0) + homeY(G) + swimLift(dt, sp > 0.2), G.pos.z);
  player.root.rotation.y = G.yaw;
  // (2026-12-22: the treehouse keeps its roof on: you look round it at your own eye level now, treeCam)
  if (world.dyn.treehouseRoof && !world.dyn.treehouseRoof.visible) world.dyn.treehouseRoof.visible = true;
  // working the lemonade stand: Run It Up's bartending loop while standing at it (seated on a ride stays seated)
  // (on the ladder the climb clip is held: leave it alone)
  if (player.hold && !(G.tree && G.tree.ph !== "in")) {
    const riding = !!G.driving || (rides.bike.visible && rides.bike.parent === player.root);
    // G.pose (round 3): a clip some scene wants held (filming, dance time, dinner, swimming, feeling sick); walking off drops
    // the standing ones (G.poseKeep keeps it while moving, e.g. swimming)
    if (G.pose && sp > 0.2 && !G.poseKeep) { G.pose = null; G.poseEnd && G.poseEnd(); G.poseEnd = null; }
    const want = riding ? "seated" : G.pose && player.has && player.has(G.pose) ? G.pose : G.stand && sp === 0 && player.has && player.has("bartend") ? "bartend" : isSick() && sp === 0 && player.has && player.has("sad_idle") ? "sad_idle" : null;
    if (want !== player.holding) { player.holding = want; player.hold(want); }
  }
  player.update(dt, sp);
  // nearest thing to use
  let best = null, bd = 1e9;
  for (const it of interactables()) { const d = Math.hypot(it.x - G.pos.x, it.z - G.pos.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  // in the cart and (nearly) stopped, with nothing else to tap: get out here
  if (!best && G.driving && G.vel < 0.6) best = { id: "getout", icon: "🚶", label: "Get out", act: exitCart };
  // on the bike and stopped, with nothing else to tap (and not racing the trail): get off and walk
  if (!best && G.biking && !G.driving && sp < 0.3 && !G.fun && !G.home && !G.tree && !G.inStore) best = { id: "getoffbike", icon: "🚶", label: "Get off bike", act: getOffBike };
  if (G.lock > 0) best = null;
  showAction(best);
}
let duckT = 0;
function feedTheDucks() {
  const now = performance.now();
  if (now - duckT < 1100) return;
  duckT = now;
  // face the water and toss
  G.yaw = Math.atan2(-7 - G.pos.x, -46 - G.pos.z); player.root.rotation.y = G.yaw;
  feedDucks(G.pos.x, G.pos.z);
  if (G.cousinFeedDucks) G.cousinFeedDucks(G.pos.x, G.pos.z);   // your cousin comes up beside you and feeds them too
  if (player.has && player.has("waving")) player.play("waving", 1.8, 1.1);   // (no throw clip: a quick wave reads as the toss)
  if (S.daily.duckFed !== true) {
    S.daily.duckFed = true;
    toast("The ducks love it! Duck seed, peas and oats are better for them than bread.", { icon: "🦆", ms: 5000 });
    sticker("ducks");
  } else player.emote && player.emote("🦆", 1.2);
}
// A store's menu from the counter (or straight away while a field job / stand is running, the old shortcut).
function goInStore(id){
  const trade=()=>id==="market"?openMarket():id==="shelter"?SC.openGive(id):openShop(id);
  if(G.job||G.fun||G.stand)trade();
  else enterStore(id,trade);
}
function showAction(best){
  nearest = best; G.nearId = best ? best.id : null;
  hud.act.classList.toggle("now", !!(best && best.hot)); hud.act.classList.toggle("wait", !!(best && best.hot === false));
  if (best) { hud.act.style.display = ""; hud.actI.textContent = best.icon; hud.actL.textContent = best.label; } else hud.act.style.display = "none";
  if (Input.take("act") && best) { sfx.tap(); best.act(); }
}
function updateGuide(dt) {
  const g = G.guide;
  if (!g) { arrow.visible = beacon.visible = false; return; }
  const d = Math.hypot(g.x - G.pos.x, g.z - G.pos.z);
  // arrived: auto-walk goes all the way to the spot; walking yourself, close enough counts
  if (d < 1.2 || (!G.auto && d < 2.4)) { G.guide = null; G.auto = null; arrow.visible = beacon.visible = false; sfx.yay(); return; }
  const aim = G.auto && G.auto.length ? G.auto[0] : g;
  arrow.visible = true; beacon.visible = true;
  arrow.position.set(G.pos.x, (player.height || 1.7) + 1.1 + Math.sin(performance.now() / 200) * 0.1, G.pos.z);
  arrow.lookAt(aim.x, arrow.position.y, aim.z);
  beacon.position.set(g.x, 7, g.z);
  beacon.material.opacity = 0.18 + Math.sin(performance.now() / 300) * 0.08;
}
const _t = new THREE.Vector3(), _look = new THREE.Vector3();
let hadView = null;
// 2026-12-22: the direct view. A scene's own shot (G.view: the laptop, dinner, the swings) or the indoor camera (home.js
// homeCam, treeCam): real eye level, close clipping, a wider lens indoors. True = it had the camera this frame.
const treeV = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 68, k: 10, eyes: false };
function treeCam() {   // up in the treehouse: the same, inside the cabin and its porch
  const T = G.tree; if (!T || T.ph !== "in") return null;
  const b = G.pos.x > TH.cab.x1 - 0.1 ? { x0: TH.cab.x1 - 1.2, x1: TH.deck.x1 + 0.6, z0: TH.deck.z0 - 0.3, z1: TH.deck.z1 + 0.3 } : TH.cab, hg = player.height || 1.6, y = T.y + hg * 0.95, pit = clamp(G.inPitch ?? 0.12, -0.6, 0.75);
  const dx = Math.sin(G.camYaw), dz = Math.cos(G.camYaw);
  let d = 0; if (!G.eyes) while (d < 2.3) { const x = G.pos.x + dx * (d + 0.1), z = G.pos.z + dz * (d + 0.1); if (x < b.x0 + 0.2 || x > b.x1 - 0.2 || z < b.z0 + 0.2 || z > b.z1 - 0.2) break; d += 0.1; }
  treeV.eyes = d < 0.75; if (treeV.eyes) d = 0.05;
  treeV.pos.set(G.pos.x + dx * d, y + Math.sin(pit) * d, G.pos.z + dz * d); treeV.look.set(G.pos.x - dx * 1.6, y - 0.1 - Math.sin(pit) * 1.6, G.pos.z - dz * 1.6);
  return treeV;
}
function directView(dt) {
  const V = !G.playing || visitingShop() ? null : G.view || homeCam(G, player, dt) || treeCam();
  const fov = V ? V.fov || 60 : 55, near = V ? 0.07 : 0.3;
  if (camera.near !== near || Math.abs(camera.fov - fov) > 0.05) { camera.near = near; camera.fov = V && !hadView ? fov : lerp(camera.fov, fov, Math.min(1, dt * 6)); camera.updateProjectionMatrix(); }
  if (player && player.body) { const hide = !!(V && V.eyes); if (player.body.userData.eyesHide !== hide) { player.body.userData.eyesHide = hide; player.body.visible = !hide; } }
  if (!V) { hadView = null; return false; }
  const cut = !hadView || V.cut && hadView !== V || (V.eyes && !hadView.wasEyes), k = cut ? 1 : Math.min(1, dt * (V.k || 6));
  camera.position.lerp(V.pos, V.eyes ? 1 : k); _look.lerp(V.look, V.eyes ? Math.max(k, Math.min(1, dt * 18)) : k);
  hadView = V; V.wasEyes = V.eyes;
  camera.lookAt(_look);
  return true;
}
function updateCamera(dt) {
  if (directView(dt)) return;
  // up in the treehouse: closer, and looking down into the room over the walls
  // in the house: the same close look-down view (the roof and the near walls drop away, home.js homeView)
  const up = (G.tree ? G.tree.y : 0) + (G.home ? Math.min(homeY(G), HOME.UF) : 0), inTree = false;
  // tidying a garage (its roof is lifted off): the same close, look-down view while you're in it or on the driveway
  const Yg = G.job && G.job.type === "garage" && G.job.Y;
  const inGarage = !!(Yg && Math.abs(G.pos.x - Yg.gx) < Yg.gw / 2 + 1.5 && Math.abs(G.pos.z - Yg.gz) < Yg.gd / 2 + 2.5);
  G.camK = lerp(G.camK || 0, inTree || inGarage ? 1 : 0, Math.min(1, dt * 3));
  // ...from the open door's side, so you look at the front of the shelf, not over the back wall
  if (inGarage) { const want = Yg.s > 0 ? 0 : Math.PI, d = Math.atan2(Math.sin(want - G.camYaw), Math.cos(want - G.camYaw)); G.camYaw += d * Math.min(1, dt * 2.5); }
  const dist = lerp(G.camDist + (G.zoom || 0), 6.2 + Math.max(-1.5, Math.min(2, (G.zoom || 0) * 0.4)), G.camK), p = Math.max(G.camPitch, 0.95 * G.camK);
  _t.set(G.pos.x, 1.4 + up, G.pos.z);
  // a scene can point the camera somewhere else (evening.js: the dinner table, the dance ring)
  const F = G.camFocus;
  let dd = dist, pp = p;
  if (F) { _t.set(F.x, F.y, F.z); dd = F.dist || dist; pp = F.pitch || p; }
  const cx = _t.x + Math.sin(G.camYaw) * Math.cos(pp) * dd, cy = _t.y + Math.sin(pp) * dd, cz = _t.z + Math.cos(G.camYaw) * Math.cos(pp) * dd;
  const k = G.playing ? Math.min(1, dt * 8) : 1;
  camera.position.x = lerp(camera.position.x, cx, k); camera.position.y = lerp(camera.position.y, cy, k); camera.position.z = lerp(camera.position.z, cz, k);
  if (!G.playing) camera.position.set(Math.sin(G.camYaw) * 70, 45, Math.cos(G.camYaw) * 70 - 10);
  camera.lookAt(G.playing ? _t : _f.set(0, 0, -10));
}

// ---------------------------------------------------------------- boot
initInput(canvas, { overlayOpen: () => blocking() && !Mini.active, liveOpen: () => anyPanel() && !blocking() });
addEventListener("pointerdown", () => unlockAudio(), { once: true });
addEventListener("keydown", () => unlockAudio(), { once: true });
addEventListener("pagehide", () => { if (G.playing && S) { S.pos = herePos(); save(); } });
document.addEventListener("visibilitychange", () => { if (document.hidden && G.playing && S) { S.pos = herePos(); save(); } });
setSky(11, "sunny");
loadAudio().finally(() => { const ld = document.getElementById("loading"); if (ld) ld.remove(); SC.titleScreen(startGame); });
requestAnimationFrame(frame);
// for testing in the console
window.SCD = { G, get S() { return S; }, E, start: startGame, frame, openJob, enterCart, exitCart, Input, TH, climb: () => startClimb(G, player), down: () => startDown(G, player) };
