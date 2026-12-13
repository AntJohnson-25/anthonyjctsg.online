// Two-player cousins over a link, peer to peer, with GameDB (F:\ICM Workspace\01-Projects\gamedb). No game server:
// the kid who sends the link hosts the room in their own browser; the cousin connects straight to it over WebRTC.
// The handshake goes through free public meeting points, sealed with the room code (net/gamedb-p2p.js).
// Same wrapper shape as Third Coast Brawl's race-a-friend (its src/net.js).
//   Net.send(data[, toPlayerId])   Net.on.msg = (data, from) => ...
// Mailboxes (net/gamedb-mail.js): money for a cousin who has gone offline waits in their mailbox (coop.js).
// Copies of the GameDB files live in src/net/ (re-copy them after GameDB changes).
const APP = "summer-cash-dash";
const MODES = { visit: { minPlayers: 1, maxPlayers: 2 } };
export const Net = {
  lib: null, kit: null, host: null, client: null, session: null, room: null, code: "",
  on: {},   // joined(), left(reason), room(room), msg(data, from), error(message), dropped(), back(), slow()
  enabled: typeof RTCPeerConnection !== "undefined" && typeof location !== "undefined" && /^https?:$/.test(location.protocol),
  slowSaid: false
};
const N = Net;
function emit(name, a, b) { if (N.on[name]) { try { N.on[name](a, b); } catch (e) { console.error(e); } } }
function say(e, fallback) { return e && e.name === "GameClientError" && e.message ? e.message.charAt(0).toUpperCase() + e.message.slice(1) : fallback; }

async function lib() {
  if (!N.lib) {
    const m = await Promise.all([import("./net/gamedb.js"), import("./net/gamedb-kit.js"), import("./net/gamedb-p2p.js")]);
    N.lib = { GameDB: m[0].GameDB, GameKit: m[1].GameKit, hostRoom: m[2].hostRoom, joinRoom: m[2].joinRoom, deviceIdentity: m[2].deviceIdentity };
  }
  return N.lib;
}
// Each save slot has its own device key (so two kids on one tablet are two different cousins).
let identSlot = null;
export async function identity(slot) {
  const L = await lib();
  if (!N.ident || identSlot !== slot) { N.ident = L.deviceIdentity(undefined, "scd" + slot); identSlot = slot; }
  return N.ident;
}
function openKit(L) { if (!N.kit) N.kit = new L.GameKit(L.GameDB.open({ name: "scd" })); return N.kit; }

function setRoom(room) { N.room = room; N.code = room.code; emit("room", room); }
async function adopt(client, room, host) {
  N.client = client; N.host = host || null; N.session = client.me;
  let away = false;
  client.on("room", (e) => { if (N.client === client && N.room && e.room.code === N.room.code) setRoom(e.room); });
  client.on("relay", (m) => { if (N.client === client && m.data && typeof m.data === "object") emit("msg", m.data, m.from); });
  client.on("close", () => { if (N.client === client && !N.host) { away = true; emit("dropped"); } });
  client.on("open", (s) => {
    if (N.client !== client) return;
    N.session = s;
    const back = (r) => { if (N.client !== client) return; setRoom(r); if (away) { away = false; emit("back"); } slowNote(client); };
    if (N.code && s.room && s.room.code === N.code) back(s.room);
    else if (N.code) client.joinRoom(N.code).then(back, () => { if (N.client === client) exit("The game is no longer open."); });
  });
  client.on("lost", () => { if (N.client === client) exit("Lost the connection."); });
  client.on("kicked", () => { if (N.client === client) exit("You joined from another tab."); });
  setRoom(room);
  emit("joined");
  slowNote(client);
  return true;
}
function slowNote(client) { if (client.lane === "relay" && !N.slowSaid) { N.slowSaid = true; emit("slow"); } }
function exit(reason) {
  const c = N.client, h = N.host;
  N.client = null; N.host = null; N.session = null; N.room = null; N.code = ""; N.slowSaid = false;
  try { if (h) h.close(); else if (c) c.close(); } catch (e) {}
  emit("left", reason || "");
}
async function go(fn) {
  if (!N.enabled) return false;
  try {
    const L = await lib();
    if (N.room) exit();
    return await fn(L);
  } catch (e) { console.error(e); emit("error", say(e, "Couldn't connect. Try again.")); return false; }
}

/** Open a room on this device (the kid who sends the link). `code` is only for tests. */
Net.create = (name, slot, code) => go(async (L) => {
  const kit = openKit(L), ident = await identity(slot);
  const opts = { app: APP, name, profile: "scd" + slot, identity: ident, db: kit.db, kit, modes: MODES, mode: "visit", log: () => {}, maxMessagesPerSecond: 60 };
  if (code) opts.code = code;
  const host = await L.hostRoom(opts);
  return adopt(host.client, host.room, host);
});
/** Join the room in a cousin's link (?cousin=CODE). No handoff: if the host goes, the visit ends. */
Net.join = (code, name, slot) => go(async (L) => {
  const ident = await identity(slot);
  const r = await L.joinRoom({ app: APP, name, profile: "scd" + slot, identity: ident, code: String(code).toUpperCase() });
  return adopt(r.client, r.room, null);
});
Net.leave = () => { if (N.room) exit(); };
Net.inRoom = () => !!N.room;
/** How this screen reaches the room: "direct" (WebRTC), "relay" (the slow lane through the meeting points), "host". */
Net.lane = () => (N.client ? N.client.lane : null);
Net.myId = () => (N.session ? N.session.playerId : null);
Net.isHost = () => !!N.host;
/** The other players connected right now: [{ id, name }]. */
Net.others = () => (N.room ? N.room.players.filter((p) => p.connected !== false && p.id !== Net.myId()).map((p) => ({ id: p.id, name: p.name || "Cousin" })) : []);
Net.send = (data, to) => { if (N.client) N.client.relay(data, to).catch(() => { /* a lost update is replaced by the next one */ }); };
/** Where a kid is, many times a second: on GameDB's fast lane (unordered, never resent, 2026-12-12), so one lost
 * update doesn't hold up the ones behind it. Falls back to Net.send's lane by itself (older GameDB, slow lane). */
Net.sendFast = (data, to) => {
  if (!N.client) return;
  if (typeof N.client.relayFast !== "function") { Net.send(data, to); return; }
  N.client.relayFast(data, to).catch(() => {});
};
Net.link = () => (N.code ? location.origin + location.pathname + "?cousin=" + N.code : "");

// ---------------------------------------------------------------- mailboxes
let mail = null, mailWatch = null;
export async function openMailbox(onLetter) {
  if (!N.enabled) return null;
  if (!mail) {
    const M = await import("./net/gamedb-mail.js");
    mail = M.openMail({ app: APP, onLetter: (from, body) => { try { mailWatch && mailWatch(from, body); } catch (e) { console.error(e); } }, log: () => {} });
  }
  mailWatch = onLetter;
  return mail;
}
