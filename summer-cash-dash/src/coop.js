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
import { S, slot, save, startDay, visitAs, realSave, creditReal, spend } from "./state.js";
import { Net, openMailbox } from "./net.js";
import { makeActor } from "./actors.js";
import { loadVehicle, makeVehicle, vehicleReady } from "./vehicles.js";
import { panel, h, btn, coin, toast, closeAll } from "./ui.js";
import { sfx } from "./audio.js";
import { addVehicles } from "./solid.js";
import { remoteRide, remoteOff, ridePushed } from "./playground.js";
import { rhythmGame, memoryView } from "./evegames.js";
import { DANCES } from "./hustles/influencer.js";

export const INVITE = typeof location !== "undefined" ? (new URLSearchParams(location.search).get("cousin") || "").toUpperCase() : "";
// 2026-12-10 (user: "improve the latency"): 20 updates a second while moving, 4 when standing still, and right away when
// something changes (in/out of the cart, a new pose). Each update carries its velocity, so the other screen draws the kid
// where they are NOW (a short guess ahead), not where they were one network trip ago.
// 2026-12-12 (user: "if we can improve the latency when playing with the cousin"): 30 a second while moving (was 20);
// starting or stopping sends at once (standing still waited up to 1/4 s); and the guess ahead now covers the trip too.
const RATE = 1 / 30, IDLE_RATE = 1 / 4, PING_EVERY = 2;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const randId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
// each save has a private mailbox id (only ever sent to a cousin inside the sealed room)
function mailId(p) { if (!p.mailId) p.mailId = randId(); return p.mailId; }

// ---------------------------------------------------------------- drawing a kid from their updates (both sides)
// o = { a: actor, cartObj } ; pkt = { n, x, z, y, r, sp, vx, vz, vr, d, p, c: [x, z, yaw] parked cart, at: arrival ms }
const CSEAT = { x: 0.34, z: -0.32 };
const wrap = (r) => Math.atan2(Math.sin(r), Math.cos(r));
const AHEAD = 0.35;   // guess ahead at most this long (s); past that the update is stale: hold still
// Each kid has their OWN golf cart (user, 2026-12-10): under them while they drive, parked where they left it otherwise.
function showCart(o, x, z, yaw) {
  if (!o.cartObj) {
    if (!vehicleReady("golfcart")) { loadVehicle("golfcart").catch(() => {}); return; }
    o.cartObj = new THREE.Group(); const v = makeVehicle("golfcart"); v.position.set(-CSEAT.x, 0, -CSEAT.z); o.cartObj.add(v); G.scene.add(o.cartObj);
  }
  o.cartObj.visible = true; o.cartObj.position.set(x, 0, z); o.cartObj.rotation.y = yaw;
}
export function driveRemote(o, pkt, dt) {
  const a = o.a;
  if (!pkt) { a.update(dt, 0); return; }
  // how old the update is = time since it arrived + the trip over (half the measured round trip, up to 0.2 s)
  const p = a.root.position, since = pkt.at ? (now() - pkt.at) / 1000 : 0, trip = Math.min(0.2, (LINK.rtt || 0) / 2000);
  const fresh = since < AHEAD, ah = Math.min(since + trip, AHEAD + trip);
  if (Array.isArray(pkt.rd) && remoteRide(o, pkt.rd, Math.min(since + trip, 0.6), dt)) return;
  remoteOff(o);
  const vx = fresh ? pkt.vx || 0 : 0, vz = fresh ? pkt.vz || 0 : 0, vr = fresh ? pkt.vr || 0 : 0;
  // where they are now = the last update + its velocity x how old it is
  const tx = pkt.x + (pkt.vx || 0) * ah, tz = pkt.z + (pkt.vz || 0) * ah, tr = pkt.r + (pkt.vr || 0) * ah;
  const err = Math.hypot(tx - p.x, tz - p.z);
  if (err > 6) { p.x = tx; p.z = tz; a.root.rotation.y = tr; }   // a jump (into the house, a teleport): snap
  else {
    // move with them (no trailing behind), then close the small gap smoothly
    p.x += vx * dt; p.z += vz * dt; a.root.rotation.y += vr * dt;
    const k = 1 - Math.exp(-dt * 12);
    p.x += (tx - p.x) * k; p.z += (tz - p.z) * k;
    a.root.rotation.y += wrap(tr - a.root.rotation.y) * k;
  }
  if (pkt.d) {   // their cart under them while they drive
    showCart(o, p.x, p.z, a.root.rotation.y);
    p.y = Math.max(0, 0.86 - 0.3 * (a.height || 1.7));
    pose(a, "seated");
    a.update(dt, 0);
    return;
  }
  // out of it: their cart stays parked where they left it (on both screens)
  if (pkt.c) showCart(o, pkt.c[0], pkt.c[1], pkt.c[2]);
  else if (o.cartObj) o.cartObj.visible = false;
  // the treehouse (2026-12-10): on the ladder, the same climb clips as on their own screen
  const tp = pkt.tp || null;
  if (tp !== o.tp) { treePhase(a, tp); o.tp = tp; }
  p.y = p.y + ((pkt.y || 0) - p.y) * Math.min(1, dt * 15);
  if (tp === "up" || tp === "down" || tp === "over") { a.update(dt, 0); return; }
  pose(a, pkt.p || null);
  a.update(dt, pkt.p || !fresh ? 0 : pkt.sp || 0);
}
// (treehouse.js: the ladder loop runs backwards going down; the body turns to face the rungs; "climb_over" hauls over the top)
function treePhase(a, tp) {
  if (!a.hold) return;
  const lad = a.has && a.has("ladder_climb") ? "ladder_climb" : null;
  if (tp === "up" || tp === "down") {
    a.holding = "ladder_climb"; a.hold(lad, tp === "up" ? 1.35 : -1.35);
    if (a.body) a.body.rotation.y = Math.PI;
    return;
  }
  if (a.body) a.body.rotation.y = 0;
  if (a.holding === "ladder_climb") { a.holding = null; a.hold(null); }
  if (tp === "over" && a.play) a.play("climb_over", 1.15, 3.35, { from: 1.55, flat: true });
}
// a newer update than the one we have? (updates can arrive out of order; a restart counts from 1 again)
function newer(m, old) {
  m.at = now();
  return !old || !m.n || !old.n || m.n > old.n || old.n - m.n > 1000;
}
// round-trip time to the other screen, for the panels and the checks
const LINK = { rtt: 0, lane: "" };
const laneName = (l) => (l === "relay" ? "slow lane (through the meeting points)" : l ? "direct" : "");
export function linkText() {
  if (!LINK.rtt) return "📶 Measuring the connection...";
  return `📶 Connection: ${Math.round(LINK.rtt)} ms${LINK.lane ? ", " + laneName(LINK.lane) : ""}`;
}
function gotPong(m) { const r = now() - m.k; if (r >= 0 && r < 20000) LINK.rtt = LINK.rtt ? LINK.rtt * 0.7 + r * 0.3 : r; }
function pose(a, id) {
  if (!a.hold || a.holding === id) return;
  if (id && !(a.has && a.has(id))) id = null;
  a.holding = id; a.hold(id);
}
// what this screen's kid is doing right now, in one small packet
const ME = { n: 0, x: 0, z: 0, r: 0, t: 0, key: "", pingT: 0 };
function myPacket() {
  const pl = G.player; if (!pl) return null;
  const t = now() / 1000, gap = t - ME.t, r = pl.root.rotation.y;
  // velocity since the last update (0 after a long quiet spell or a jump)
  let vx = 0, vz = 0, vr = 0;
  if (ME.t && gap > 0.01 && gap < 0.6) {
    vx = (G.pos.x - ME.x) / gap; vz = (G.pos.z - ME.z) / gap; vr = wrap(r - ME.r) / gap;
    if (Math.hypot(vx, vz) > 25) vx = vz = 0;
    if (Math.abs(vr) > 12) vr = 0;
  }
  ME.x = G.pos.x; ME.z = G.pos.z; ME.r = r; ME.t = t;
  const pk = { n: ++ME.n, x: +G.pos.x.toFixed(2), z: +G.pos.z.toFixed(2), y: +(pl.root.position.y || 0).toFixed(2), r: +r.toFixed(3), sp: +(G.lastSpeed || 0).toFixed(2),
    vx: +vx.toFixed(2), vz: +vz.toFixed(2), vr: +vr.toFixed(2), d: G.driving ? 1 : 0, p: G.driving ? null : pl.holding || null };
  if (!G.driving && G.cart) pk.c = [+G.cart.x.toFixed(2), +G.cart.z.toFixed(2), +G.cart.yaw.toFixed(3)];
  if (G.ride && G.ride.net) { const rd = G.ride.net(); if (rd) pk.rd = rd; }   // on the swings...: which seat, the angle, the speed
  if (G.tree) pk.tp = G.tree.ph;   // up the treehouse ladder / up there
  return pk;
}
// time for the next update? fast while moving, slow standing still, now when something changed
function sendDue(dt, st, extra) {
  const pl = G.player;
  const moving = !!G.ride || (G.tree && G.tree.ph !== "in") || (G.lastSpeed || 0) > 0.05 || (G.driving && Math.abs(G.vel || 0) > 0.05) || (pl && Math.abs(wrap(pl.root.rotation.y - ME.r)) > 0.02);
  const key = extra + "|" + (moving ? "m" : "s") + "|" + (G.tree ? G.tree.ph : "") + "|" + (G.ride ? G.ride.kind : "") + "|" + (G.driving ? "d" : "w") + "|" + ((pl && pl.holding) || "") + "|" + (G.cart ? G.cart.x.toFixed(1) + "," + G.cart.z.toFixed(1) : "");
  st.sendT -= dt;
  if (key !== ME.key) { ME.key = key; st.sendT = 0; }
  if (st.sendT > 0) return false;
  st.sendT = moving ? RATE : IDLE_RATE;
  return true;
}
function pingDue(dt, to) {
  ME.pingT -= dt; if (ME.pingT > 0) return;
  ME.pingT = PING_EVERY;
  Net.send({ t: "pg", k: now(), ln: Net.lane() }, to);
}
// carts are solid (solid.js)
addVehicles((box) => { const c = V.host && V.host.cartObj; if (c && c.visible) box(c.position.x, c.position.z, c.rotation.y, 2.6, 1.4, c); });

// ================================================================= HOST: your summer, your real cousin visiting
const H = { guest: null, pkt: null, sendT: 0, asks: {}, got: {} };
G.coopStats = () => ({ guestSent: V.sent, guestTicks: V.ticks, hostGot: H.got, rtt: Math.round(LINK.rtt), lane: LINK.lane, sentN: ME.n });
// the other player's ride right now: [kind, seat] (playground.js: that seat is taken)
G.rideOther = () => { const p = V.on ? V.hostPkt : H.guest ? H.pkt : null; return p && Array.isArray(p.rd) ? p.rd : null; };
G.rideSend = (k, s) => { if (V.on) Net.send({ t: "rp", k, s }, V.hostId); };   // your push on the seesaw: the host's screen moves it
G.netCousin = () => (H.guest ? H.pkt : null);
export const hostingCousin = () => !!H.guest;
G.netWallet = () => (H.guest ? H.guest.wallet : 0);

export function inviteCousinPanel() {
  const c = S.cousin, d = { nala: "Nala", elle: "Elle", jay: "Jay" }[c.id] || "your cousin";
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
    status.textContent = H.guest ? `${H.guest.name} is playing as ${d}! 🎉 ${linkText()}` : "Waiting for your cousin to open the link...";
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
  if (H.awayT) { clearTimeout(H.awayT); H.awayT = null; }
  const n = H.guest.name; H.guest = null; H.pkt = null;
  if (S && S.cousin) { S.cousin.driver = "ai"; save(); }
  G.cousinBack && G.cousinBack();   // cousin.js: she stands next to you again
  toast(reason || `${n} left. Your cousin is back to doing her own thing.`, { icon: "👋" });
}
function welcome(from) {
  const c = S.cousin;
  Net.send({ t: "welcome", host: S.name, hero: S.hero, mail: mailId(S), cousin: c.id, day: S.day, time: S.time, daily: S.daily, ...myPacket(), owed: c.loan ? c.loan.owed : 0, paid: (c.net && c.net.paid) || 0, dreams: S.dreamsOwned }, from);
}
function hostMsg(m, from) {
  const c = S && S.cousin; if (!c) return;
  if (m.t === "hi") {
    if (m.again && H.guest && H.guest.id === from) return;   // back after a blip, and we never let go: nothing to do
    // the same cousin coming back keeps their running total; someone new starts at 0
    if (!c.net || c.net.mail !== m.mail) c.net = { mail: m.mail, paid: 0 };
    c.net.name = String(m.name || "Cousin").slice(0, 16);
    H.guest = { id: from, name: c.net.name, wallet: m.wallet | 0 }; H.pkt = null;
    c.driver = "net"; save();
    welcome(from);
    sfx.yay && sfx.yay();
    toast(`${H.guest.name} joined! They're playing as your cousin. 🎉`, { icon: "📲", ms: 5000 });
    return;
  }
  H.got[m.t] = (H.got[m.t] || 0) + 1;
  if (!H.guest || from !== H.guest.id) return;
  if (m.t === "s") { if (!newer(m, H.pkt)) return; H.pkt = m; if (typeof m.w === "number") H.guest.wallet = m.w; return; }
  if (m.t === "pg") { if (m.ln) LINK.lane = m.ln; Net.send({ t: "po", k: m.k }, from); return; }
  if (m.t === "po") { gotPong(m); return; }
  if (m.t === "lend") {   // they said yes: the money is yours, and you owe them
    const a = H.asks[m.id]; if (!a) return;
    delete H.asks[m.id];
    G.loanFromNet && G.loanFromNet(a.n);
    Net.send({ t: "lent", id: m.id }, from);
    return;
  }
  if (m.t === "nolend") { delete H.asks[m.id]; toast(`${H.guest.name} said: "Not right now!"`, { icon: "🙅" }); return; }
  if (m.t === "dance") { G.danceParty && !G.evening && G.danceParty("cousin"); return; }
  if (m.t === "rp") { ridePushed(m.k, m.s | 0); return; }
  if (treatMsg(m)) return;
  if (m.t === "mmflip") { G.eveFlip && G.eveFlip(m.i | 0); return; }   // their Money Match tap (evening.js)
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
G.netGuestName = guestName;
// the Money Match board, to the real cousin's screen
G.coopSendBoard = (st) => { if (H.guest) Net.send({ t: "mm", st }, H.guest.id); };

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
  pingDue(dt, H.guest.id);
  const act = hostAct(), w = G.cousinWorkingNow ? (G.cousinWorkingNow() ? 1 : 0) : 0;
  if (!sendDue(dt, H, act + w)) return;
  const pk = myPacket(); if (!pk) return;
  const c = S.cousin;
  Net.sendFast({ t: "h", ...pk, time: +S.time.toFixed(3), day: S.day, act, w, owed: c.loan ? c.loan.owed : 0 }, H.guest.id);
}
// a new day on the host: the guest's town follows
export function hostNewDay() { if (H.guest) Net.send({ t: "day", day: S.day, time: S.time, daily: S.daily, dreams: S.dreamsOwned }, H.guest.id); }

// ================================================================= GUEST: playing as the cousin in their town
const V = { sent: 0, ticks: 0, on: false, host: null, hostPkt: null, hostName: "", hostMail: "", act: "", sendT: 0, card: null, wasW: false, owed: 0, quitting: false };
export const visiting = () => V.on;
G.visitInfo = () => (V.on ? V : null);

// What a visit shows: the host's dreams (treehouse, art: their town), plus your own rides (bike, turbo cart).
const hostDreams = (theirs, mine) => [...new Set([...(theirs || []), ...(mine || []).filter((d) => d === "bike" || d === "kart")])];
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
  tmp.dreamsOwned = hostDreams(m.dreams, real.dreamsOwned);   // the host's town (their treehouse), your own rides
  visitAs(tmp);
  startDay();
  S.daily = m.daily; S.time = m.time; S.day = m.day;
  S.pos = { x: m.x + 1.5, z: m.z + 1.5, yaw: m.r || 0 };
  creditTo(V.hostMail, m.paid || 0, m.host);
  Net.on.msg = guestMsg;
  Net.on.left = () => { if (V.on && !V.quitting) hostGone(); };
  Net.on.dropped = () => toast(`Lost ${V.hostName} for a moment... reconnecting.`, { icon: "📶" });
  // back: say hello again, so the host takes our updates even if it had given up on us
  Net.on.back = () => { Net.send({ t: "hi", name: realSave().name, mail: mailId(realSave()), wallet: realSave().wallet, again: 1 }); toast(`Back with ${V.hostName}!`, { icon: "📶" }); };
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
  if (m.t === "pg") { Net.send({ t: "po", k: m.k }, from); return; }
  if (m.t === "po") { gotPong(m); return; }
  if (m.t === "h") {
    if (!newer(m, V.hostPkt)) return;
    V.hostPkt = m; V.owed = m.owed || 0;
    if (typeof m.time === "number") S.time = m.time;
    if (m.act !== V.act) { V.act = m.act; actCard(); }
    if (!!m.w !== V.wasW) { V.wasW = !!m.w; if (m.w) toast(`Working with ${V.hostName}! Half of what you make together is yours. 🤝`, { icon: "💪", ms: 4000 }); }
    return;
  }
  if (m.t === "day") { S.day = m.day; S.time = m.time; S.daily = m.daily; if (m.dreams) S.dreamsOwned = hostDreams(m.dreams, realSave().dreamsOwned); G.visitNewDay && G.visitNewDay(); closeCard(); toast(`Day ${m.day} with ${V.hostName}! ☀️`, { icon: "☀️" }); return; }
  if (treatMsg(m)) return;
  if (m.t === "mm") { V.lastBoard = m.st; V.board && V.board(m.st); return; }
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
  // 2026-12-10: the dance party and play time are games on this screen too
  if (step === "dance") {
    const game = rhythmGame({
      title: `Dance party at ${V.hostName}'s!`, icon: "💃",
      onHit: (lane) => { G.pose = DANCES[lane % DANCES.length]; G.poseKeep = true; },
      done: (p) => p.body.append(btn("That was fun!", () => p.close(true), { icon: "👍", cls: "go" }))
    });
    G.pose = "dance_wave"; G.poseKeep = true;
    V.card = { close: () => game.stop() };
    return;
  }
  if (step === "play") {
    const p = panel({ title: `Money Match with ${V.hostName}`, icon: "🎲", noClose: true });
    p.body.append(h("p", { class: "center fine" }, "Take turns flipping two cards. Find a pair and you go again!"));
    const box = h("div"); p.body.append(box);
    V.board = memoryView(box, 1, (i) => Net.send({ t: "mmflip", i }, V.hostId));
    if (V.lastBoard) V.board(V.lastBoard);
    V.card = { close: () => { V.board = null; V.lastBoard = null; p.close(true); } };
    G.pose = null; G.poseKeep = false;
    return;
  }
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
// one kid on the treehouse ladder at a time (both screens): the other kid's climb, from their updates
G.otherOnLadder = () => { const p = V.on ? V.hostPkt : H.pkt; return !!(p && (p.tp === "up" || p.tp === "down" || p.tp === "over" || p.tp === "down0")); };
G.coopHostSpot = () => (V.host ? { x: V.host.a.root.position.x, z: V.host.a.root.position.z, label: V.hostName } : null);
function talkHost() {
  const p = panel({ title: V.hostName, icon: "👋" });
  p.body.append(h("p", { class: "center" }, `You're visiting ${V.hostName}'s town for the summer!`),
    h("p", null, "🤝 Stay close while they work a job, a stand or a sale: half the money is yours."),
    V.owed ? h("p", { class: "center" }, `${V.hostName} owes you `, coin(V.owed, true), ".") : null,
    h("p", { class: "center" }, "Your money: ", coin(realSave().wallet, true)),
    h("p", { class: "center fine" }, linkText()));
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
  LINK.lane = Net.lane() || LINK.lane;
  pingDue(dt, V.hostId);
  if (!sendDue(dt, V, "")) return;
  const pk = myPacket(); if (!pk) return;
  // working at the host's stand: you serve too
  Net.sendFast({ t: "s", ...pk, w: realSave().wallet }, V.hostId); V.sent = (V.sent || 0) + 1;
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
// A cousin whose link blips (a phone switching towers, a busy tablet) gets 20 s to come back before she's the AI again.
// (Before 2026-12-10 one blip dropped them for good: their updates were ignored even after the link came back.)
const GRACE = 20;
Net.on.room = (room) => {
  if (V.on || !H.guest) return;
  const here = room.players.some((p) => p.id === H.guest.id && p.connected !== false);
  if (here) { if (H.awayT) { clearTimeout(H.awayT); H.awayT = null; toast(`${H.guest.name} is back!`, { icon: "📶" }); } return; }
  if (H.awayT) return;
  toast(`Lost ${H.guest.name} for a moment... waiting for them.`, { icon: "📶" });
  H.awayT = setTimeout(() => { H.awayT = null; dropGuest(); }, GRACE * 1000);
};
Net.on.left = (why) => { if (!V.on && H.guest) dropGuest(why ? `${why} Your cousin is back to doing her own thing.` : null); };
Net.on.error = (msg) => toast(msg, { icon: "📶" });

// ================================================================= treats + the pool, together (2026-12-10, user: "cousins need to
// be able to be a part of everything the character does from ice cream truck to swimming, ice cream we should be able to
// treat them and vice versa")
// Money you spend while visiting is your REAL money (your own save), not the stand-in save's.
G.pay = (n, cat) => {
  if (!V.on) return spend(n, cat);
  const real = realSave();
  if (real.wallet < n) { toast("Not enough money in your wallet!", { icon: "👛", say: true, key: "broke" }); return false; }
  creditReal(-n); S.wallet -= n; G.hud && G.hud();
  return true;
};
// the other kid (a real cousin on either side), if they're connected
const otherId = () => (V.on ? V.hostId : H.guest ? H.guest.id : null);
const otherName = () => (V.on ? V.hostName : H.guest ? H.guest.name : "");
export const realOther = () => !!otherId();
// you bought them a cone: it shows up on their screen as a sugar rush
export function sendTreat() { const to = otherId(); if (to) Net.send({ t: "treat", from: V.on ? realSave().name : S.name }, to); }
// ask them to buy you one: they say yes or no on their screen
export function askTreat() {
  const to = otherId(); if (!to) return false;
  Net.send({ t: "treatask", from: V.on ? realSave().name : S.name }, to);
  toast(`Asked ${otherName()} for an ice cream... 🍦`, { icon: "🍦" });
  return true;
}
function treatMsg(m) {
  if (m.t === "treat") { G.iceRush && G.iceRush(m.from || otherName()); return true; }
  if (m.t === "treatno") { toast(`${otherName()}: "Not right now!" 😅`, { icon: "🍦" }); return true; }
  if (m.t === "treatask") {
    const who = m.from || otherName();
    const p = panel({ title: `${who} wants an ice cream!`, icon: "🍦", noClose: true });
    p.body.append(h("p", { class: "center say" }, `"Will you treat me to an ice cream? Please? 🍦"`),
      h("p", { class: "center" }, "A cone costs ", coin(2, true), "."),
      h("div", { class: "row wrap" },
        btn("Treat them!", () => { p.close(true); if (!G.pay(2, "treats")) { Net.send({ t: "treatno" }, otherId()); return; } sendTreat(); sfx.yay && sfx.yay(); toast(`You treated ${who} to ice cream! 💖`, { icon: "🍦" }); }, { icon: "🍦", cls: "go" }),
        btn("Not now", () => { p.close(true); Net.send({ t: "treatno" }, otherId()); }, { icon: "🙅" })));
    return true;
  }
  return false;
}
