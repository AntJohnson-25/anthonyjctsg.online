// 2026-12-10 (user): "lets build the gamedb cousin multiplayer". Your real cousin plays your cousin.
//  - The kid whose summer it is (the HOST) taps their cousin -> "Play with my real cousin" -> a link (?cousin=CODE).
//  - The other kid opens it, picks their own player, and joins as the cousin (Nala or Elle) in the host's town.
//  - Each screen runs its own kid and sends where it is ~15 times a second; the other screen draws them.
//    On the host, cousin.js hands her to this file (S.cousin.driver = "net"); on the guest, the host's kid is drawn here.
//  - Money stays honest: each kid keeps their own save. The host's game holds the books: half of what you make together,
//    and paying back a loan, go to the cousin as a running total ("paid"). It goes over the link and into the cousin's
//    GameDB mailbox too, so it reaches them even if they left before bedtime. Lending goes the other way, live only
//    (the guest's money moves when the host says "got it").
//  - Story moments (dinner, the dance party, bedtime) run on the host; the guest gets a card for each and dances along.
import * as THREE from "three";
import { G } from "./ctx.js";
import { S, slot, save, startDay, visitAs, realSave, creditReal } from "./state.js";
import { Net, openMailbox } from "./net.js";
import { makeActor } from "./actors.js";
import { loadVehicle, makeVehicle, vehicleReady } from "./vehicles.js";
import { panel, h, btn, coin, toast, closeAll } from "./ui.js";
import { sfx } from "./audio.js";
import { addVehicles } from "./solid.js";

export const INVITE = typeof location !== "undefined" ? (new URLSearchParams(location.search).get("cousin") || "").toUpperCase() : "";
const RATE = 1 / 15;
const randId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
// each save has a private mailbox id (only ever sent to a cousin inside the sealed room)
function mailId(p) { if (!p.mailId) p.mailId = randId(); return p.mailId; }

// ---------------------------------------------------------------- drawing a kid from their updates (both sides)
// o = { a: actor, cartObj } ; pkt = { x, z, y, r, sp, d, p }
const CSEAT = { x: 0.34, z: -0.32 };
export function driveRemote(o, pkt, dt) {
  const a = o.a;
  if (!pkt) { a.update(dt, 0); return; }
  const p = a.root.position, k = Math.min(1, dt * 10);
  const far = Math.hypot(pkt.x - p.x, pkt.z - p.z) > 12;   // a jump (into the house, a teleport): snap
  p.x = far ? pkt.x : p.x + (pkt.x - p.x) * k; p.z = far ? pkt.z : p.z + (pkt.z - p.z) * k;
  const dr = Math.atan2(Math.sin(pkt.r - a.root.rotation.y), Math.cos(pkt.r - a.root.rotation.y));
  a.root.rotation.y += dr * (far ? 1 : k);
  // her golf cart under her while she drives
  if (pkt.d) {
    if (!o.cartObj) {
      if (!vehicleReady("golfcart")) loadVehicle("golfcart").catch(() => {});
      else { o.cartObj = new THREE.Group(); const v = makeVehicle("golfcart"); v.position.set(-CSEAT.x, 0, -CSEAT.z); o.cartObj.add(v); G.scene.add(o.cartObj); }
    }
    if (o.cartObj) { o.cartObj.visible = true; o.cartObj.position.set(p.x, 0, p.z); o.cartObj.rotation.y = a.root.rotation.y; }
    p.y = Math.max(0, 0.86 - 0.3 * (a.height || 1.7));
    pose(a, "seated");
    a.update(dt, 0);
    return;
  }
  if (o.cartObj) o.cartObj.visible = false;
  p.y = p.y + ((pkt.y || 0) - p.y) * k;
  pose(a, pkt.p || null);
  a.update(dt, pkt.p ? 0 : pkt.sp || 0);
}
function pose(a, id) {
  if (!a.hold || a.holding === id) return;
  if (id && !(a.has && a.has(id))) id = null;
  a.holding = id; a.hold(id);
}
// what this screen's kid is doing right now, in one small packet
function myPacket() {
  const pl = G.player; if (!pl) return null;
  return { x: +G.pos.x.toFixed(2), z: +G.pos.z.toFixed(2), y: +(pl.root.position.y || 0).toFixed(2), r: +pl.root.rotation.y.toFixed(3), sp: +(G.lastSpeed || 0).toFixed(2), d: G.driving ? 1 : 0, p: G.driving ? null : pl.holding || null };
}
// carts are solid (solid.js)
addVehicles((box) => { const c = V.host && V.host.cartObj; if (c && c.visible) box(c.position.x, c.position.z, c.rotation.y, 2.6, 1.4, c); });

// ================================================================= HOST: your summer, your real cousin visiting
const H = { guest: null, pkt: null, sendT: 0, asks: {}, got: {} };
G.coopStats = () => ({ guestSent: V.sent, guestTicks: V.ticks, hostGot: H.got });
G.netCousin = () => (H.guest ? H.pkt : null);
export const hostingCousin = () => !!H.guest;
G.netWallet = () => (H.guest ? H.guest.wallet : 0);

export function inviteCousinPanel() {
  const c = S.cousin, d = { nala: "Nala", elle: "Elle" }[c.id] || "your cousin";
  const p = panel({ title: "Play with my real cousin", icon: "📲", wide: true });
  if (!Net.enabled) {
    p.body.append(h("p", { class: "center" }, "Two-player works when the game is played online, at anthonyjctsg.online."));
    return;
  }
  p.body.append(h("p", { class: "center" }, `Send this link to your cousin. They open it, pick their player, and come play as ${d} in YOUR town!`));
  const status = h("p", { class: "center fine" }, Net.inRoom() ? "" : "Opening your game...");
  const linkBox = h("div", { class: "center" });
  p.body.append(linkBox, status,
    h("p", { class: "fine" }, "🤝 When you work together, half the money is theirs (it goes to their own game). 💵 Borrowing from them is real: they say yes or no."));
  const show = () => {
    const link = Net.link();
    linkBox.replaceChildren(h("p", { class: "say center" }, "Code: ", h("b", null, Net.code)),
      h("div", { class: "row wrap" },
        btn("Copy link", () => { navigator.clipboard && navigator.clipboard.writeText(link).then(() => toast("Link copied! Send it to your cousin.", { icon: "📋" }), () => {}); }, { icon: "📋", cls: "go" }),
        navigator.share ? btn("Share", () => navigator.share({ title: "Summer Cash Dash", text: `Come play as ${d} in my Summer Cash Dash town!`, url: link }).catch(() => {}), { icon: "📤" }) : null,
        btn("Stop", () => { endHosting("You closed the game to your cousin."); p.close(true); }, { icon: "✋" })));
    status.textContent = H.guest ? `${H.guest.name} is playing as ${d}! 🎉` : "Waiting for your cousin to open the link...";
  };
  if (Net.inRoom()) { show(); return; }
  Net.create(S.name, slot).then((ok) => { if (ok) show(); else status.textContent = "Couldn't open the game to your cousin. Check the internet and try again."; });
}
function endHosting(reason) {
  Net.leave();
  dropGuest(reason);
}
function dropGuest(reason) {
  if (!H.guest) return;
  const n = H.guest.name; H.guest = null; H.pkt = null;
  if (S && S.cousin) { S.cousin.driver = "ai"; save(); }
  G.cousinBack && G.cousinBack();   // cousin.js: she stands next to you again
  toast(reason || `${n} left. Your cousin is back to doing her own thing.`, { icon: "👋" });
}
function welcome(from) {
  const c = S.cousin;
  Net.send({ t: "welcome", host: S.name, hero: S.hero, mail: mailId(S), cousin: c.id, day: S.day, time: S.time, daily: S.daily, ...myPacket(), owed: c.loan ? c.loan.owed : 0, paid: (c.net && c.net.paid) || 0 }, from);
}
function hostMsg(m, from) {
  const c = S && S.cousin; if (!c) return;
  if (m.t === "hi") {
    // the same cousin coming back keeps their running total; someone new starts at 0
    if (!c.net || c.net.mail !== m.mail) c.net = { mail: m.mail, paid: 0 };
    c.net.name = String(m.name || "Cousin").slice(0, 16);
    H.guest = { id: from, name: c.net.name, wallet: m.wallet | 0 };
    c.driver = "net"; save();
    welcome(from);
    sfx.yay && sfx.yay();
    toast(`${H.guest.name} joined! They're playing as your cousin. 🎉`, { icon: "📲", ms: 5000 });
    return;
  }
  H.got[m.t] = (H.got[m.t] || 0) + 1;
  if (!H.guest || from !== H.guest.id) return;
  if (m.t === "s") { H.pkt = m; if (typeof m.w === "number") H.guest.wallet = m.w; return; }
  if (m.t === "lend") {   // they said yes: the money is yours, and you owe them
    const a = H.asks[m.id]; if (!a) return;
    delete H.asks[m.id];
    G.loanFromNet && G.loanFromNet(a.n);
    Net.send({ t: "lent", id: m.id }, from);
    return;
  }
  if (m.t === "nolend") { delete H.asks[m.id]; toast(`${H.guest.name} said: "Not right now!"`, { icon: "🙅" }); return; }
  if (m.t === "dance") { G.danceParty && !G.evening && G.danceParty("cousin"); return; }
}
// cousin.js asks the real cousin for a loan
export function askLoan(n) {
  if (!H.guest) return false;
  const id = randId().slice(0, 8);
  H.asks[id] = { n };
  Net.send({ t: "ask", n, id }, H.guest.id);
  toast(`Asked ${H.guest.name} for $${n}...`, { icon: "💵" });
  return true;
}
// the running total for the cousin (half of what you made together + loan paybacks): live, and in their mailbox
export async function sendLedger() {
  const c = S.cousin; if (!c || !c.net) return;
  const body = { paid: c.net.paid, owed: c.loan ? c.loan.owed : 0, name: S.name };
  if (H.guest) Net.send({ t: "ledger", ...body }, H.guest.id);
  try { const mb = await openMailbox(() => {}); if (mb) mb.send(c.net.mail, mailId(S), body); } catch (e) { console.warn("mailbox:", e.message); }
}
export const guestName = () => (H.guest ? H.guest.name : null);

// what the host is up to, for the guest's goal card
function hostAct() {
  if (G.evening) return "eve:" + (G.evening.step || "walk");
  if (G.stand) return "stand";
  if (G.job) return "job";
  if (G.saleOpen) return "sale";
  if (G.home) return "home";
  if (G.swim) return "swim";
  if (G.filming) return "film";
  return "";
}
function hostTick(dt) {
  if (!H.guest) return;
  H.sendT -= dt; if (H.sendT > 0) return; H.sendT = RATE;
  const pk = myPacket(); if (!pk) return;
  const c = S.cousin;
  Net.send({ t: "h", ...pk, time: +S.time.toFixed(3), day: S.day, act: hostAct(), w: G.cousinWorkingNow ? (G.cousinWorkingNow() ? 1 : 0) : 0, owed: c.loan ? c.loan.owed : 0 }, H.guest.id);
}
// a new day on the host: the guest's town follows
export function hostNewDay() { if (H.guest) Net.send({ t: "day", day: S.day, time: S.time, daily: S.daily }, H.guest.id); }

// ================================================================= GUEST: playing as the cousin in their town
const V = { sent: 0, ticks: 0, on: false, host: null, hostPkt: null, hostName: "", hostMail: "", act: "", sendT: 0, card: null, wasW: false, owed: 0, quitting: false };
export const visiting = () => V.on;
G.visitInfo = () => (V.on ? V : null);

// Join the room, wait for the host's hello. Resolves with it (or null).
export async function joinVisit(code) {
  const real = S;
  const hello = new Promise((res) => {
    const timer = setTimeout(() => res(null), 30000);
    Net.on.msg = (m, from) => { if (m.t === "welcome") { clearTimeout(timer); res({ m, from }); } };
  });
  const ok = await Net.join(code, real.name, slot);
  if (!ok) return null;
  Net.send({ t: "hi", name: real.name, mail: mailId(real), wallet: real.wallet });
  save();   // (keeps the new mailbox id)
  return hello;
}
// Turn this screen into the visit: a stand-in save for the host's day (nothing of it is kept), your money in your real save.
export function beginVisit(w) {
  const { m, from } = w;
  V.on = true; V.hostId = from; V.hostName = m.host; V.hostMail = m.mail; V.hostHero = m.hero; V.owed = m.owed || 0;
  const real = realSave();
  real.visits = real.visits || {};
  const rec = real.visits[V.hostMail] || (real.visits[V.hostMail] = { name: m.host, credited: 0 });
  rec.name = m.host;
  const tmp = JSON.parse(JSON.stringify(real));
  tmp.hero = m.cousin; tmp.cousin = null; tmp.day = m.day; tmp.started = true; tmp.tutorial = 99;
  visitAs(tmp);
  startDay();
  S.daily = m.daily; S.time = m.time; S.day = m.day;
  S.pos = { x: m.x + 1.5, z: m.z + 1.5, yaw: m.r || 0 };
  creditTo(V.hostMail, m.paid || 0, m.host);
  Net.on.msg = guestMsg;
  Net.on.left = () => { if (V.on && !V.quitting) hostGone(); };
  Net.on.dropped = () => toast(`Lost ${V.hostName} for a moment... reconnecting.`, { icon: "📶" });
  Net.on.back = () => toast(`Back with ${V.hostName}!`, { icon: "📶" });
  Net.on.slow = () => toast("The connection is slow: things may jump a little.", { icon: "🐢" });
}
// called once the player exists (main.js): draw the host's kid
export function placeHost() {
  if (V.host) G.scene.remove(V.host.a.root);
  const a = makeActor({ body: (V.hostHero || "kid_f") + "_t", kid: true });
  a.root.position.set(S.pos.x - 1.5, 0, S.pos.z - 1.5);
  G.scene.add(a.root);
  V.host = { a, cartObj: null };
}
// money from the host's running total (live or from the mailbox): credit only what's new
function creditTo(hostMail, paid, name) {
  const real = realSave(); if (!real) return;
  real.visits = real.visits || {};
  const rec = real.visits[hostMail] || (real.visits[hostMail] = { name: name || "Your cousin", credited: 0 });
  const n = Math.floor(paid - rec.credited);
  if (n <= 0) return;
  rec.credited += n;
  creditReal(n);
  if (V.on) { S.wallet += n; G.hud && G.hud(); }
  sfx.coin && sfx.coin();
  toast(`+$${n} from ${rec.name}: your half, and money paid back! 💵`, { icon: "🤝", ms: 4500 });
}
function guestMsg(m, from) {
  if (from !== V.hostId) return;
  if (m.t === "h") {
    V.hostPkt = m; V.owed = m.owed || 0;
    if (typeof m.time === "number") S.time = m.time;
    if (m.act !== V.act) { V.act = m.act; actCard(); }
    if (!!m.w !== V.wasW) { V.wasW = !!m.w; if (m.w) toast(`Working with ${V.hostName}! Half of what you make together is yours. 🤝`, { icon: "💪", ms: 4000 }); }
    return;
  }
  if (m.t === "day") { S.day = m.day; S.time = m.time; S.daily = m.daily; G.visitNewDay && G.visitNewDay(); closeCard(); toast(`Day ${m.day} with ${V.hostName}! ☀️`, { icon: "☀️" }); return; }
  if (m.t === "ledger") { V.owed = m.owed || 0; creditTo(V.hostMail, m.paid, V.hostName); return; }
  if (m.t === "ask") { lendPanel(m); return; }
  if (m.t === "lent") {   // the host got it: now the money leaves your real save
    const a = V.lends && V.lends[m.id]; if (!a) return;
    delete V.lends[m.id];
    creditReal(-a.n); S.wallet -= a.n; G.hud && G.hud();
    toast(`You lent ${V.hostName} $${a.n}. They pay it back with interest! 📈`, { icon: "💵" });
  }
}
function lendPanel(m) {
  const real = realSave();
  const p = panel({ title: `${V.hostName} wants to borrow $${m.n}`, icon: "💵", noClose: true });
  p.body.append(h("p", { class: "say center" }, `"Can I borrow $${m.n}? I'll pay you back, plus $1 for every $10, every week!"`),
    h("p", { class: "center" }, "That extra is called ", h("b", null, "interest"), ". Your wallet: ", coin(real.wallet, true)));
  const row = h("div", { class: "row wrap" });
  row.append(btn("Lend it", () => {
    p.close(true);
    if (real.wallet < m.n) { Net.send({ t: "nolend", id: m.id }, V.hostId); toast("You don't have that much!", { icon: "👛" }); return; }
    V.lends = V.lends || {}; V.lends[m.id] = { n: m.n };
    Net.send({ t: "lend", id: m.id }, V.hostId);
  }, { icon: "🤝", cls: "go", disabled: real.wallet < m.n }));
  row.append(btn("Not now", () => { p.close(true); Net.send({ t: "nolend", id: m.id }, V.hostId); }, { icon: "🙅" }));
  p.body.append(row);
}
// story moments on the host: a card on this screen (and dance along)
function closeCard() { if (V.card) { V.card.close(true); V.card = null; } G.pose = null; G.poseKeep = false; }
function actCard() {
  const a = V.act;
  if (!a.startsWith("eve:")) { if (V.card) closeCard(); return; }
  const step = a.slice(4);
  const T = {
    walk: ["🏠", "Time to go home!", `It's almost dinner time at ${V.hostName}'s house.`],
    dinner: ["🍝", "Dinner time!", `Spaghetti with ${V.hostName}'s family. Yum!`],
    dance: ["💃", "Family dance party!", "Everybody dance!"],
    play: ["🎲", "Play time!", `A board game with ${V.hostName} before bed.`],
    bed: ["🛏️", "Good night!", `Bunk beds at ${V.hostName}'s house. See you in the morning!`]
  }[step] || ["🏠", "Family time!", ""];
  if (V.card) V.card.close(true);
  const p = panel({ title: T[1], icon: T[0], noClose: true });
  p.body.append(h("div", { class: "bigicon" }, T[0]), h("p", { class: "center" }, T[2]),
    V.owed ? h("p", { class: "center fine" }, `${V.hostName} owes you $${V.owed}.`) : null);
  V.card = p;
  G.pose = step === "dance" ? "dance_wave" : null; G.poseKeep = !!G.pose;
}
function hostGone() {
  V.on = false;
  const p = panel({ title: `${V.hostName}'s game closed`, icon: "👋", noClose: true });
  p.body.append(h("p", { class: "center" }, "Your money is saved in your own game. Anything still owed to you comes to your mailbox."),
    btn("OK", () => { location.replace(location.pathname); }, { icon: "✅", cls: "go" }));
}
export function leaveVisit() {
  V.quitting = true; Net.leave();
  location.replace(location.pathname);
}
// the 👋 spot next to the host's kid
export function hostSpot() {
  if (!V.on || !V.host || G.driving) return null;
  const p = V.host.a.root.position;
  return { id: "cousinhost", x: p.x, z: p.z, icon: "👋", label: "Talk to " + V.hostName, act: talkHost, r: 1.8 };
}
G.coopHostSpot = () => (V.host ? { x: V.host.a.root.position.x, z: V.host.a.root.position.z, label: V.hostName } : null);
function talkHost() {
  const p = panel({ title: V.hostName, icon: "👋" });
  p.body.append(h("p", { class: "center" }, `You're visiting ${V.hostName}'s town for the summer!`),
    h("p", null, "🤝 Stay close while they work a job, a stand or a sale: half the money is yours."),
    V.owed ? h("p", { class: "center" }, `${V.hostName} owes you `, coin(V.owed, true), ".") : null,
    h("p", { class: "center" }, "Your money: ", coin(realSave().wallet, true)));
  p.body.append(h("div", { class: "row wrap" },
    btn("Dance together", () => { p.close(true); Net.send({ t: "dance" }, V.hostId); }, { icon: "💃", cls: "go" }),
    btn("Go back to my game", () => { p.close(true); leaveVisit(); }, { icon: "🚪" })));
}
// the goal card while visiting
export function visitGoal() {
  const a = V.act, n = V.hostName;
  if (a === "stand") return { icon: "🍋", text: `Help ${n} at the lemonade stand!`, target: "cousinhost" };
  if (a === "job") return { icon: "🧽", text: `Help ${n} with the job!`, target: "cousinhost" };
  if (a === "sale") return { icon: "🏷️", text: `Help ${n} sell!`, target: "cousinhost" };
  if (a === "home") return { icon: "🏠", text: `${n} went inside. Wait outside, or explore!`, target: null };
  return { icon: "👋", text: `Stay with ${n} and help out!`, target: "cousinhost" };
}
function guestTick(dt) {
  V.ticks++;
  if (V.host) driveRemote(V.host, V.hostPkt, dt);
  // inside the house the host is out of sight here
  if (V.host) V.host.a.root.visible = V.act !== "home";
  V.sendT -= dt; if (V.sendT > 0) return; V.sendT = RATE;
  const pk = myPacket(); if (!pk) return;
  // working at the host's stand: you serve too
  Net.send({ t: "s", ...pk, w: realSave().wallet }, V.hostId); V.sent = (V.sent || 0) + 1;
}

// ================================================================= every frame + the mailbox at start-up
export function updateCoop(dt) {
  if (V.on) guestTick(dt); else hostTick(dt);
}
// Any save that has visited a cousin checks its mailbox when the game starts (money that came while you were away).
export function checkMailbox() {
  const real = realSave();
  if (!real || !real.mailId || !real.visits || !Object.keys(real.visits).length) return;
  openMailbox((from, body) => { if (body && typeof body.paid === "number" && real.visits[from]) { V.owed = body.owed || 0; creditTo(from, body.paid, body.name); } })
    .then((mb) => { if (mb) mb.watch(real.mailId); }).catch(() => {});
}
// the host side's room events
Net.on.msg = (m, from) => { if (!V.on) hostMsg(m, from); };
Net.on.room = (room) => { if (!V.on && H.guest && !room.players.some((p) => p.id === H.guest.id && p.connected !== false)) dropGuest(); };
Net.on.left = (why) => { if (!V.on && H.guest) dropGuest(why ? `${why} Your cousin is back to doing her own thing.` : null); };
Net.on.error = (msg) => toast(msg, { icon: "📶" });
