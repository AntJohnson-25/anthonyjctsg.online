// GameDB mailboxes — leave something for a friend who is not online. No server of ours, nothing to sign up for.
//
// Every player has a mailbox, named from their player id. A letter is left in it on the free public
// meeting points that keep messages for later (gamedb-relays.js):
//   - MQTT brokers: a "retained" message, handed to whoever subscribes to it later
//   - Nostr relays: a stored event (NIP-78 app data), replaced by the next one from the same sender
// Every sender has one slot in each mailbox, so a new letter replaces the last one. Letters are sealed
// with keys made from the owner's id: only someone who knows that id (a friend it was shared with) can
// find, read or write that mailbox; the meeting points see unreadable text under a hash. Raced across
// all of them like everything else: any one being down does not matter.
// (WebTorrent trackers keep nothing, so they are not used for mail.)
//
//   const mail = openMail({ app: 'my-game', onLetter: (from, body) => ... });
//   mail.watch(myId);                     // the letters waiting for me now, then new ones as they come
//   mail.send(friendId, myId, { ... });   // leave (or replace) my letter in a friend's mailbox
//
// syncBoards (below) builds friends leaderboards that keep themselves up to date on it.
// Zero dependencies.
import { sha256, sha256Hex, utf8, toHex } from './gamedb-hub.js';
import { publicKey, schnorrSign, fromHex } from './gamedb-id.js';
import { DEFAULT_RELAYS, MAIL_KIND, relayKind, mqttOpen, nostrOpen, concat, seal, unseal } from './gamedb-relays.js';

/** The meeting points that keep letters: the default ones less the trackers (checked by tests/check_mail.js). */
export const MAIL_RELAYS = DEFAULT_RELAYS.filter(s => relayKind(s).kind !== 'bt');
const MAX_LETTER = 60000; // characters of sealed text

/** A player's mailbox: { box (the topic, a hash), enc, mac }. */
export function mailKeys(app, ownerId) {
  const k = sha256(utf8(`gamedb-mail|${app}|${ownerId}`)), part = label => sha256(concat([utf8(label), k]));
  return { box: toHex(part('box')).slice(0, 32), enc: part('enc'), mac: part('mac') };
}
const slotOf = (app, fromId) => sha256Hex(`gamedb-mail-slot|${app}|${fromId}`).slice(0, 16);
// The Nostr key a sender writes into one mailbox with: the same every time for that pair (so the
// relay replaces the older letter), different for every pair (so relays cannot link the mailboxes).
function authorKey(app, box, fromId) {
  let sk = sha256(utf8(`gamedb-mail-author|${app}|${box}|${fromId}`));
  for (;;) { try { return { sk, pub: toHex(publicKey(sk)) }; } catch { sk = sha256(sk); } }
}
function letterEvent(author, box, slot, text, createdAt) {
  const tags = [['d', `gdbm/${box}/${slot}`], ['x', box]];
  const id = toHex(sha256(utf8(JSON.stringify([0, author.pub, createdAt, MAIL_KIND, tags, text]))));
  return { id, pubkey: author.pub, created_at: createdAt, kind: MAIL_KIND, tags, content: text, sig: toHex(schnorrSign(fromHex(id), author.sk)) };
}

// ── post offices: one per meeting point, all the same shape { put(letter), watch(box), close() } ──
// onLetter(box, slot, text) for every letter seen in a watched mailbox (stored ones first).

function mqttPost(url, { WS, onLetter, onClose }) {
  return mqttOpen(url, { WS, onClose, onMessage: (topic, text) => { const p = topic.split('/'); if (p.length === 3 && p[0] === 'gdbm') onLetter(p[1], p[2], text); } })
    .then(l => ({ put: e => l.publish(`gdbm/${e.box}/${e.slot}`, e.text, true), watch: box => l.subscribe(`gdbm/${box}/+`), close: () => l.close() }));
}
function nostrPost(url, { WS, onLetter, onClose }) {
  return nostrOpen(url, { WS, onClose, sign: null, onMessage: (box, text, ev) => {
    const d = ev && ev.kind === MAIL_KIND && ev.tags.find(t => Array.isArray(t) && t[0] === 'd');
    const p = d && typeof d[1] === 'string' ? d[1].split('/') : [];
    if (p.length === 3 && p[0] === 'gdbm' && p[1] === box) onLetter(box, p[2], text);
  } }).then(l => ({ put: e => l.put(e.event), watch: box => l.subscribe(box, { stored: true }), close: () => l.close() }));
}

/**
 * Mailboxes that live inside one process, for tests: pass `post: memoryPost()` to openMail (or
 * syncBoards). It keeps letters the way the real meeting points do. post.down = true loses everything sent.
 */
export function memoryPost() {
  const letters = new Map(), offices = new Set(); // box -> Map(slot -> text)
  const later = (o, box, slot, text) => setTimeout(() => { if (offices.has(o)) o.onLetter(box, slot, text); }, 0);
  const factory = ({ onLetter }) => {
    const me = { boxes: new Set(), onLetter }; offices.add(me);
    return Promise.resolve({
      put(e) {
        if (factory.down) return;
        let m = letters.get(e.box); if (!m) letters.set(e.box, (m = new Map())); m.set(e.slot, e.text);
        for (const o of offices) if (o.boxes.has(e.box)) later(o, e.box, e.slot, e.text);
      },
      watch(box) { me.boxes.add(box); for (const [slot, text] of letters.get(box) || []) later(me, box, slot, text); },
      close() { offices.delete(me); },
    });
  };
  factory.letters = letters; factory.down = false;
  return factory;
}

/**
 * Open the mailboxes. onLetter(fromId, body, { to, at }) is called once per new letter in a watched
 * mailbox (the stored ones when it is first watched, then new ones as they are left).
 * onUp() is called each time a meeting point comes up (they keep being dialled until they do).
 * Returns { watch(ownerId), send(toId, fromId, body), close(), relaysUp(), ready, settled }:
 *   send returns how many meeting points the letter went out on right now; if that is 0 it waits
 *   and goes out as soon as one connects (while the page stays open).
 *   ready resolves (true) once the first meeting point is up, or (false) when none could be reached
 *   on the first try; settled resolves with how many connected on the first try.
 */
export function openMail({ app, relays = MAIL_RELAYS, WS = globalThis.WebSocket, post = null, onLetter = () => {}, onUp = () => {}, log = () => {}, retryMs = 5000 }) {
  if (typeof app !== 'string' || !app) throw new Error('openMail needs an app name');
  const watched = new Map(), outbox = new Map(), newest = new Map(), authors = new Map(), links = new Set();
  let closed = false, isUp = null;
  const ready = new Promise(res => { isUp = res; });
  const got = (box, slot, text) => {
    const keys = watched.get(box);
    if (closed || !keys || typeof text !== 'string' || !text || text.length > MAX_LETTER) return;
    const m = unseal(keys, text);
    if (!m || m.v !== 1 || typeof m.from !== 'string' || !m.from || m.from.length > 64 || typeof m.at !== 'number' || slot !== slotOf(app, m.from)) return;
    const k = box + '/' + slot;
    if ((newest.get(k) || 0) >= m.at) return; // the same letter from another meeting point, or an older copy
    newest.set(k, m.at);
    try { onLetter(m.from, m.body, { to: keys.owner, at: m.at }); } catch (e) { console.error(e); }
  };
  // (post: one memoryPost, or several to stand for several meeting points.)
  const offices = post ? [].concat(post).map((p, i) => ['memory' + i, p]) : relays.map(spec => {
    const { kind, url } = relayKind(spec);
    return kind === 'mqtt' ? [spec, o => mqttPost(url, o)] : kind === 'nostr' ? [spec, o => nostrPost(url, o)] : null;
  }).filter(Boolean);
  // Every meeting point is dialled again and again (5 s, 10 s ... up to a minute apart) until it is up,
  // and again whenever it drops: a page that was busy loading can see its first tries time out.
  const first = new Set(offices.map(o => o[0])); let firstUp = 0, settle;
  const settled = new Promise(res => { settle = res; });
  const firstDone = (spec, ok) => { if (!first.delete(spec)) return; if (ok) firstUp++; if (!first.size) { settle(firstUp); isUp(firstUp > 0); } };
  const retry = (spec, open, wait) => { if (!closed) setTimeout(() => dial(spec, open, Math.min(wait * 2, 12 * retryMs)), wait); };
  const dial = (spec, open, wait = retryMs) => {
    if (closed) return;
    open({ WS, onLetter: got, onClose: () => {
      for (const l of links) if (l.spec === spec) links.delete(l);
      retry(spec, open, retryMs);
    } }).then(link => {
      if (closed) { link.close(); return; }
      link.spec = spec; links.add(link);
      for (const box of watched.keys()) link.watch(box);
      for (const e of outbox.values()) link.put(e);
      isUp(true); firstDone(spec, true);
      try { onUp(); } catch (e) { console.error(e); }
    }, e => { log('gamedb-mail: meeting point unavailable', spec, e && e.message); firstDone(spec, false); retry(spec, open, wait); });
  };
  if (post || WS) for (const [spec, open] of offices) dial(spec, open); else first.clear();
  if (!first.size) { settle(0); isUp(false); }
  return {
    ready, settled, relaysUp: () => links.size,
    watch(ownerId) {
      const keys = { ...mailKeys(app, ownerId), owner: ownerId };
      if (closed || watched.has(keys.box)) return;
      watched.set(keys.box, keys); for (const l of links) l.watch(keys.box);
    },
    send(toId, fromId, body) {
      if (closed) return 0;
      const keys = mailKeys(app, toId), slot = slotOf(app, fromId), k = keys.box + '/' + slot, prev = outbox.get(k);
      const at = Math.max(Date.now(), prev ? prev.at + 1 : 0);
      const text = seal(keys, { v: 1, from: fromId, at, body });
      if (text.length > MAX_LETTER) throw new Error(`letter is ${text.length} characters; the limit is ${MAX_LETTER}`);
      let author = authors.get(k); if (!author) authors.set(k, (author = authorKey(app, keys.box, fromId)));
      const e = { box: keys.box, slot, at, text, event: letterEvent(author, keys.box, slot, text, Math.max(Math.floor(at / 1000), prev ? prev.event.created_at + 1 : 0)) };
      outbox.set(k, e);
      for (const l of links) l.put(e);
      return links.size;
    },
    close() { closed = true; for (const l of links) l.close(); links.clear(); isUp(false); },
  };
}

// ───────────────────────── friends boards that keep themselves up to date ─────────────────────────
// Every friend gets a letter with this player's boards (their best n, with the player's own entry)
// whenever they change, and the letters waiting here are merged in when the game opens, then new
// ones as they arrive. Friends are kept in the same database (gk_mail_friends). Scores are taken on
// trust, the same as the kit's challenge links: this is for friends, not for prizes.

const FRIENDS_SCHEMA = 'CREATE TABLE IF NOT EXISTS gk_mail_friends (id TEXT PRIMARY KEY, added TIMESTAMP NOT NULL, sent TEXT, sent_at TIMESTAMP)';
/** An unchanged letter is left again after this long anyway (a meeting point may have lost it). */
export const RESEND_MS = 86400000;

/**
 * Keep friends leaderboards in step through the mailboxes.
 *   kit     a GameKit;  app: the game's name;  boards: the board ids to keep in step;  self: this player's id
 *   onChange({ from, merged }) after a friend's letter was merged (redraw the board)
 *   maxFriends (50): friends beyond this are not written to;  n (8): entries per board in a letter
 * Returns {
 *   addFriend(id)   someone to keep in step with (e.g. whoever sent the challenge link that was opened);
 *                   whoever writes to this player becomes a friend too. Returns true if they were new.
 *   changed()       call after this player's scores or name changed: friends are written to
 *   friends()       the friends' ids, newest first
 *   close(), mail
 * }
 * Boards that existed before this (scores that came by challenge links): everyone already on them
 * becomes a friend the first time, so those friends start getting letters too.
 */
export function syncBoards({ kit, app, boards, self, n = 8, maxFriends = 50, relays, WS, post, retryMs, onChange = () => {}, log = () => {}, now = Date.now }) {
  const db = kit.db;
  if (!Array.isArray(boards) || !boards.length) throw new Error('syncBoards needs the board ids');
  if (typeof self !== 'string' || !self) throw new Error('syncBoards needs this player\'s id');
  db.exec(FRIENDS_SCHEMA);
  const isId = id => typeof id === 'string' && id.length > 0 && id.length <= 64 && id !== self;
  const count = () => db.get('SELECT COUNT(*) AS n FROM gk_mail_friends').n;
  const add = id => {
    if (!isId(id) || db.get('SELECT id FROM gk_mail_friends WHERE id = ?', [id]) || count() >= maxFriends) return false;
    db.run('INSERT INTO gk_mail_friends (id, added) VALUES (?, ?) ON CONFLICT DO NOTHING', [id, now()]);
    return true;
  };
  const friends = () => db.query('SELECT id FROM gk_mail_friends ORDER BY added DESC LIMIT ?', [maxFriends]).map(r => r.id);
  if (count() === 0) {
    const seen = new Set();
    for (const b of boards) for (const r of db.query('SELECT player_id FROM gk_scores WHERE board = ?', [b])) if (isId(r.player_id)) seen.add(r.player_id);
    for (const id of seen) add(id);
  }
  let closed = false;
  // Write to these friends if what they last got from here is different (or old); force = write anyway.
  const sendTo = (ids, force = false) => {
    if (closed) return 0;
    const card = kit.shareBoards(boards, self, n);
    if (!card) return 0; // nothing to tell until this player has a score
    const h = sha256Hex(JSON.stringify(card)).slice(0, 16), t = now(); let sent = 0;
    for (const id of ids) {
      const row = db.get('SELECT sent, sent_at FROM gk_mail_friends WHERE id = ?', [id]);
      if (!row || (!force && row.sent === h && t - (row.sent_at || 0) < RESEND_MS)) continue;
      // Marked as sent only once it went out somewhere; otherwise the next start tries again.
      if (mail.send(id, self, card) > 0) db.run('UPDATE gk_mail_friends SET sent = ?, sent_at = ? WHERE id = ?', [h, t, id]);
      sent++;
    }
    return sent;
  };
  // Each time a meeting point comes up, friends who have not had this player's latest boards get them
  // (once it has gone out somewhere, the others pick it up from the outbox as they connect).
  const mail = openMail({ app, relays, WS, post, log, retryMs, onUp: () => sendTo(friends()), onLetter: (from, body) => {
    if (closed || !isId(from) || !body || body.from !== from) return; // (a letter only speaks for its sender)
    const r = kit.acceptBoards(body, { self });
    if (!r) return;
    if (add(from)) sendTo([from], true); // a new friend: they get this player's boards back straight away
    try { onChange({ from, merged: r.merged }); } catch (e) { console.error(e); }
  } });
  mail.watch(self);
  return {
    mail,
    addFriend(id) { const fresh = add(id); if (fresh) sendTo([id], true); return fresh; },
    changed: () => sendTo(friends()),
    friends,
    close() { closed = true; mail.close(); },
  };
}
