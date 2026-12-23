// Controller support (Xbox and PlayStation, browser Gamepad API, standard mapping).
//   Play    left stick move (click: sprint) · right stick look (click: strike) · LT aim · RT fire · X reload / search
//           A jump / climb / vault · B crouch, held: dive roll · Y next gun · LB held: weapon wheel (right stick picks)
//           RB grenade · D-pad: left swaps shoulder, right shoulder throw, down turns round, up last gun
//           View scores · Menu pause
//   Menus   D-pad or left stick moves · A selects · B back · left / right changes a setting · right stick scrolls
// The last input used wins: a key, a click or a moved mouse hands control back. With a pad there is no pointer
// lock to wait for. Aim help: the stick slows on an enemy and follows them a little; pulling LT near one settles on them.
globalThis.SP = globalThis.SP || {};
(function (SP) {
  "use strict";
  const $ = function (id) { return document.getElementById(id); };
  const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const PS = { A: "✕", B: "○", X: "□", Y: "△", LB: "L1", RB: "R1", LT: "L2", RT: "R2", Menu: "Options", View: "Create", L3: "L3", R3: "R3" };
  const DEAD = 0.16, FIRST = 0.36, AGAIN = 0.11, HOLD = 0.24;
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const P = { on: false, ps: false, mx: 0, mz: 0, fire: false, aim: false, wheel: false, scores: false, sprint: false, sens: 1, assist: true, buzz: true, host: null };
  let was = [], device = null, focus = null, root = null, navDir = "", navT = 0, crouchT = -1, spin = 0, snap = null, last = null, wasAim = false;

  // host (main.js): state() -> "play" | "menu" | "none" · pause() · hint() -> the prompt that is up ("vaultHint"...)
  //   targets() -> [{ id, yaw, pitch, d, r }]: enemies in plain sight, as angles from the crosshair · back() -> B in a menu
  P.init = function (host) {
    P.host = host;
    try { const s = JSON.parse(localStorage.getItem("mb.pad") || "{}"); if (s.sens) P.sens = s.sens; if (s.assist === false) P.assist = false; if (s.buzz === false) P.buzz = false; } catch (e) { /* storage unavailable */ }
    const other = function (e) {
      if (!e.isTrusted || !P.on) return;
      setOn(false);
      // The mouse was never captured for a pad player: stop at the pause screen, where Resume captures it.
      if (host.state() === "play" && !SP.Input.locked && !SP.Input.touch) host.pause();
    };
    addEventListener("keydown", other, true); addEventListener("mousedown", other, true); addEventListener("touchstart", other, true);
    addEventListener("mousemove", function (e) { if (e.isTrusted && P.on && host.state() === "menu" && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) setOn(false); }, true);
    addEventListener("blur", function () { if (P.on && host.state() === "play") host.pause(); });
  };
  P.save = function () { try { localStorage.setItem("mb.pad", JSON.stringify({ sens: P.sens, assist: P.assist, buzz: P.buzz })); } catch (e) { /* ignore */ } };

  // Prompts: "{LT} · AIM" -> the names on the pad in hand.
  P.key = function (k) { return (P.ps && PS[k]) || k; };
  P.text = function (s) { return String(s).replace(/{([A-Za-z0-9]+)}/g, function (m, k) { return /^\d+$/.test(k) ? m : P.key(k); }); };
  function setOn(v) {
    if (P.on === v) return;
    P.on = v;
    document.body.classList.toggle("using-pad", v);
    if (!v) { mark(null); release(); }
    SP.fillStrings();
    if (P.host.changed) P.host.changed(v);
  }
  function release() { P.mx = P.mz = 0; P.fire = P.aim = P.wheel = P.scores = P.sprint = false; crouchT = -1; snap = null; wasAim = false; spin = 0; }

  // --- reading the device
  const sony = function (id) { return !/xbox|xinput|045e/i.test(id) && /054c|dualsense|dualshock|playstation|wireless controller/i.test(id); };
  // A DualShock the browser left in raw order, rebuilt into the standard layout.
  function raw(g) {
    const b = function (i) { return g.buttons[i] || { pressed: false, value: 0 }; }, buttons = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(b);
    const hat = g.axes.length > 9 ? g.axes[9] : 2, dir = Math.abs(hat) > 1.05 ? -1 : Math.round((hat + 1) * 3.5) % 8;
    const on = function () { const v = Array.prototype.indexOf.call(arguments, dir) >= 0; return { pressed: v, value: v ? 1 : 0 }; };
    buttons.push(on(7, 0, 1), on(3, 4, 5), on(5, 6, 7), on(1, 2, 3));
    return { buttons: buttons, axes: [g.axes[0], g.axes[1], g.axes[2], g.axes.length > 5 ? g.axes[5] : g.axes[3]], vibrationActuator: g.vibrationActuator };
  }
  function read() {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return null;
    const list = Array.from(navigator.getGamepads()).filter(function (g) { return g && g.connected && g.buttons.length >= 10; });
    const g = list.find(function (x) { return x.mapping === "standard"; }) || list[0];
    if (!g) return null;
    const ps = sony(g.id || "");
    if (ps !== P.ps) { P.ps = ps; if (P.on) { SP.fillStrings(); if (P.host.changed) P.host.changed(true); } }
    return g.mapping === "standard" || !ps ? g : raw(g);
  }
  function stick(x, y) {
    x = x || 0; y = y || 0;
    const m = Math.hypot(x, y);
    if (m < DEAD) return [0, 0];
    const k = Math.min(1, (m - DEAD) / (0.96 - DEAD)) / m;
    return [x * k, y * k];
  }
  P.rumble = function (ms, strong, weak) {
    const v = P.on && P.buzz && device && device.vibrationActuator;
    if (!v || !v.playEffect) return;
    try { const r = v.playEffect("dual-rumble", { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }); if (r && r.catch) r.catch(function () {}); } catch (e) { /* no motors */ }
  };

  P.poll = function (dt) {
    const g = read();
    if (!g) {
      if (device) { device = null; was = []; const play = P.on && P.host.state() === "play"; setOn(false); if (play) P.host.pause(); }
      return;
    }
    device = g;
    const now = [];
    for (let i = 0; i < 16; i++) now[i] = !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.35));
    const hit = function (i) { return now[i] && !was[i]; };
    const L = stick(g.axes[0], g.axes[1]), R = stick(g.axes[2], g.axes[3]), state = P.host.state();
    if (!P.on) {
      if (!(now.some(Boolean) || L[0] || L[1] || R[0] || R[1])) { was = now; return; }
      setOn(true);
      if (state !== "play") { was = now; return; }   // the first press in a menu only wakes the pad up
    }
    if (state === "play") play(now, hit, L, R, dt);
    else { release(); if (state === "menu") menu(now, hit, L, R, dt); else mark(null); }
    was = now;
  };

  // --- in a match
  function play(now, hit, L, R, dt) {
    const I = SP.Input, hint = P.host.hint();
    mark(null); root = null;
    if (hit(B.MENU)) { release(); P.host.pause(); return; }
    P.mx = L[0]; P.mz = -L[1];
    const m = Math.hypot(P.mx, P.mz);
    if (hit(B.L3)) P.sprint = !P.sprint;
    P.fire = now[B.RT]; if (hit(B.RT)) I.firePressed = true;
    P.aim = now[B.LT]; P.wheel = now[B.LB]; P.scores = now[B.VIEW];
    if (m < 0.35 || P.mz < 0.25 || P.aim) P.sprint = false;
    if (hit(B.A)) { if (hint === "climbHint" || hint === "vaultHint") I.use = true; else I.jump = true; }
    if (hit(B.X)) { if (hint === "lootHint") I.use = true; else I.reload = true; }
    if (hit(B.Y)) I.next = 1;
    if (hit(B.RB)) I.sel = P.host.gun() === 5 ? P.host.lastGun() : 5;
    if (hit(B.R3)) I.melee = true;
    if (hit(B.UP)) I.sel = P.host.lastGun();
    if (hit(B.LEFT)) I.side = true;
    if (hit(B.RIGHT)) I.grab = true;
    if (hit(B.DOWN)) I.flip = true;
    // B: a tap crouches when it's let go, held it's the dive roll. On a ladder it lets go at once.
    if (hit(B.B)) { if (hint === "letGo") I.jump = true; else crouchT = 0; }
    if (crouchT >= 0) { crouchT += dt; if (crouchT > HOLD) { I.roll = true; crouchT = -1; } else if (!now[B.B]) { I.crouch = true; crouchT = -1; } }
    if (P.wheel) { I.lookX = R[0] * 0.3; I.lookY = R[1] * 0.3; snap = null; return; }
    look(R, dt, m);
  }
  function look(R, dt, moving) {
    const I = SP.Input, m = Math.hypot(R[0], R[1]), zoom = I.zoomSens || 1, list = P.assist ? P.host.targets() : [];
    // Fine near the middle; a full push winds up over a third of a second.
    spin = m > 0.92 ? Math.min(1, spin + dt * 3) : Math.max(0, spin - dt * 6);
    let best = null, slow = 1;
    list.forEach(function (q) {
      const off = Math.hypot(q.yaw * Math.cos(q.pitch), q.pitch), s = off - q.r;
      if (s < 0.075 && (!best || off < best.off)) best = { q: q, off: off, s: s };
    });
    if (best) slow = 0.42 + 0.58 * clamp(best.s / 0.075, 0, 1);
    let dx = 0, dy = 0;
    if (m) {
      const k = (0.22 * m + 0.78 * m * m * m) / m * P.sens * zoom * slow * dt;
      dx = R[0] * k * (2.9 + spin * 1.7); dy = R[1] * k * 2.0 * (I.invert ? -1 : 1);
    }
    // Follow a target that moves across the sight (only while the player is doing something with a stick).
    if (best && last && last.id === best.q.id && (m > 0.05 || moving > 0.2)) {
      const f = P.aim ? 0.62 : 0.42;
      dx += clamp(best.q.yaw - last.yaw + last.dx, -0.05, 0.05) * f; dy -= clamp(best.q.pitch - last.pitch - last.dy, -0.03, 0.03) * f * 0.7;
    }
    // Sights up near someone: settle on the chest over a tenth of a second.
    if (P.aim && !wasAim) { let c = null; list.forEach(function (q) { const o = Math.hypot(q.yaw, q.pitch); if (o < 0.17 && (!c || o < c.o)) c = { id: q.id, o: o }; }); snap = c ? { id: c.id, t: 0.14 } : null; }
    wasAim = P.aim;
    if (snap) {
      const q = list.find(function (k) { return k.id === snap.id; });
      snap.t -= dt;
      if (!q || snap.t <= 0 || !P.aim || m > 0.7) snap = null;
      else { const k = Math.min(1, dt * 16); dx += q.yaw * k; dy -= q.pitch * k; }
    }
    I.lookX += dx; I.lookY += dy;
    last = best ? { id: best.q.id, yaw: best.q.yaw, pitch: best.q.pitch, dx: dx, dy: dy } : null;
  }

  // --- menus: a focus ring over whatever screen is up
  const SCREENS = ["landing", "controls", "pause", "final", "menu"];
  function screen() { return SCREENS.map($).find(function (e) { return e && !e.hidden; }) || null; }
  const spots = function (el) { return Array.from(el.querySelectorAll("button, input")).filter(function (b) { return !b.disabled && b.getClientRects().length; }); };
  function mark(el) {
    if (focus === el) return;
    if (focus) focus.classList.remove("pad-focus");
    focus = el;
    if (el) { el.classList.add("pad-focus"); el.scrollIntoView({ block: "nearest" }); }
  }
  function menu(now, hit, L, R, dt) {
    const el = screen();
    if (!el) { mark(null); return; }
    const list = spots(el);
    if (el !== root || !list.includes(focus)) { root = el; mark({ menu: $("btnPlay"), pause: $("pResume"), final: $("fAgain"), controls: $("ctlBack") }[el.id] || list[0] || null); }
    if (R[1]) { const sc = el.id === "controls" ? $("ctlBody") : el.querySelector(".card") || el; sc.scrollTop += R[1] * 900 * dt; el.scrollTop += R[1] * 900 * dt; }
    if (el.id === "landing") { if (hit(B.A) || hit(B.MENU)) el.click(); return; }
    if (el.id === "controls" && (hit(B.LB) || hit(B.RB))) { const t = Array.from($("ctlTabs").querySelectorAll("button")), i = t.findIndex(function (b) { return b.classList.contains("on"); }); t[(i + (hit(B.RB) ? 1 : t.length - 1)) % t.length].click(); return; }
    if (hit(B.B) || (hit(B.MENU) && el.id === "pause")) { P.host.back(el.id); return; }
    if (hit(B.MENU) && el.id !== "controls") { ({ menu: $("btnPlay"), final: $("fAgain") }[el.id]).click(); return; }
    if (!focus) return;
    const range = focus.type === "range";
    if (hit(B.A)) { if (!range) focus.click(); return; }
    const dir = now[B.UP] || L[1] < -0.6 ? "up" : now[B.DOWN] || L[1] > 0.6 ? "down" : now[B.LEFT] || L[0] < -0.6 ? "left" : now[B.RIGHT] || L[0] > 0.6 ? "right" : "";
    if (!dir) { navDir = ""; return; }
    if (dir !== navDir) { navDir = dir; navT = FIRST; } else { navT -= dt; if (navT > 0) return; navT = AGAIN; }
    if (dir === "left" || dir === "right") {
      if (range) { focus.value = +focus.value + (dir === "left" ? -1 : 1) * focus.step; focus.dispatchEvent(new Event("input")); return; }
      if (focus.closest(".row")) { focus.click(); return; }
    }
    move(list, dir);
  }
  function move(list, dir) {
    const a = focus.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2, tall = dir === "up" || dir === "down";
    let best = null, score = 1e9;
    for (const b of list) {
      if (b === focus) continue;
      const r = b.getBoundingClientRect(), dx = (r.left + r.right) / 2 - ax, dy = (r.top + r.bottom) / 2 - ay;
      const along = dir === "up" ? -dy : dir === "down" ? dy : dir === "left" ? -dx : dx;
      if (along < 4) continue;
      const gap = tall ? Math.max(0, r.left - a.right, a.left - r.right) : Math.max(0, r.top - a.bottom, a.top - r.bottom);
      if (!tall && gap) continue;                                  // left / right stay on their own row
      const s = along + gap * 2.4 + (tall ? Math.abs(dx) : Math.abs(dy)) * 0.12;
      if (s < score) { score = s; best = b; }
    }
    if (best) mark(best);
  }
  SP.Pad = P;
})(globalThis.SP);
