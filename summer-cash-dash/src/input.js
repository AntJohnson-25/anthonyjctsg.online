// Keyboard, touch and gamepad in one place.
//  - move: x (right) / y (forward), -1..1, camera-relative
//  - look: accumulated camera turn (radians) from right-side drags, mouse drags, the right stick or Q/E
//  - act / back / menu / phone: one-shot presses, read with take("act")
// Touch: a thumbstick appears wherever the left thumb lands (left 45% of the screen); a drag anywhere else turns
// the camera. Gamepad: left stick walks, right stick looks, A = act, B = back, Y = ShineCam, Menu = pause; inside a
// panel the D-pad / stick moves a focus ring between its buttons and A presses.
export const Input = {
  move: { x: 0, y: 0 }, look: 0, pitch: 0, zoom: 0, pressed: new Set(), touch: false, pad: false, keys: new Set(),
  take(k) { if (this.pressed.has(k)) { this.pressed.delete(k); return true; } return false; },
  clear() { this.pressed.clear(); },
  moving() { return Math.hypot(this.move.x, this.move.y) > 0.15; }
};
let canvas = null, stickEl = null, knobEl = null;
let stickId = null, sx = 0, sy = 0, stickV = { x: 0, y: 0 };
const lookIds = new Map();
let mouseDown = false, mx = 0, my = 0;
let overlayOpen = () => false, liveOpen = () => false, navAt = -1e9;

const KEYMAP = { KeyE: "act", Space: "act", Enter: "act", Escape: "back", KeyP: "menu", KeyF: "phone", KeyM: "map", KeyB: "bag", KeyJ: "jars", KeyV: "eyes", KeyX: "alt" };   // (alt: the ride's second button: jump off the swing, hands up)

export function initInput(cv, opts = {}) {
  canvas = cv; overlayOpen = opts.overlayOpen || overlayOpen; liveOpen = opts.liveOpen || liveOpen;
  stickEl = document.getElementById("stick"); knobEl = document.getElementById("knob");
  addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    Input.pad = false; Input.touch = false; document.body.classList.remove("using-touch", "using-pad");
    Input.keys.add(e.code);
    const k = KEYMAP[e.code];
    if (k && !e.repeat) {
      // inside a panel Enter/Space press the focused button natively
      if (overlayOpen() && (k === "act") && document.activeElement && document.activeElement.tagName === "BUTTON") return;
      Input.pressed.add(k);
      if (e.code === "Space" || e.code === "Enter") e.preventDefault();
    }
    if (e.code.startsWith("Arrow")) e.preventDefault();
  });
  addEventListener("keyup", (e) => Input.keys.delete(e.code));
  addEventListener("blur", () => { Input.keys.clear(); stickId = null; hideStick(); stickV.x = stickV.y = 0; });

  cv.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") {
      Input.touch = true; document.body.classList.add("using-touch");
      if (stickId === null && e.clientX < innerWidth * 0.45) {
        stickId = e.pointerId; sx = e.clientX; sy = e.clientY; showStick(sx, sy);
      } else lookIds.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.setPointerCapture(e.pointerId);
    } else { mouseDown = true; mx = e.clientX; my = e.clientY; }
  });
  cv.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") {
      if (e.pointerId === stickId) {
        let dx = e.clientX - sx, dy = e.clientY - sy;
        const R = 56, d = Math.hypot(dx, dy);
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        stickV.x = dx / R; stickV.y = -dy / R;
        knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (lookIds.has(e.pointerId)) {
        const p = lookIds.get(e.pointerId);
        Input.look -= (e.clientX - p.x) * 0.008; Input.pitch += (e.clientY - p.y) * 0.004;
        p.x = e.clientX; p.y = e.clientY;
      }
    } else if (mouseDown) {
      Input.look -= (e.clientX - mx) * 0.006; Input.pitch += (e.clientY - my) * 0.003;
      mx = e.clientX; my = e.clientY;
    }
  });
  const up = (e) => {
    if (e.pointerId === stickId) { stickId = null; stickV.x = stickV.y = 0; hideStick(); }
    lookIds.delete(e.pointerId);
    if (e.pointerType !== "touch") mouseDown = false;
  };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => { Input.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  // stop pinch-zoom / double-tap zoom on iPhone (it ignores user-scalable=no)
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("dblclick", (e) => e.preventDefault());
}
function showStick(x, y) { stickEl.style.display = "block"; stickEl.style.left = x + "px"; stickEl.style.top = y + "px"; knobEl.style.transform = "translate(0,0)"; }
function hideStick() { if (stickEl) stickEl.style.display = "none"; }

// ---------------------------------------------------------------- gamepad
let prevBtn = [], navCool = 0;
const DEAD = 0.22;
const axis = (v) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD));
function readPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}

export function pollInput(dt) {
  // keyboard
  const K = Input.keys;
  let kx = (K.has("KeyD") || K.has("ArrowRight") ? 1 : 0) - (K.has("KeyA") || K.has("ArrowLeft") ? 1 : 0);
  let ky = (K.has("KeyW") || K.has("ArrowUp") ? 1 : 0) - (K.has("KeyS") || K.has("ArrowDown") ? 1 : 0);
  if (K.has("KeyQ")) Input.look += dt * 2.2;
  if (K.has("KeyR")) Input.look -= dt * 2.2;
  let x = kx, y = ky;
  if (stickV.x || stickV.y) { x = stickV.x; y = stickV.y; }
  // gamepad
  const p = readPad();
  if (p) {
    const b = p.buttons.map((q) => q.pressed || q.value > 0.5);
    const lx = axis(p.axes[0] || 0), ly = axis(p.axes[1] || 0), rx = axis(p.axes[2] || 0), ry = axis(p.axes[3] || 0);
    const any = b.some((v) => v) || lx || ly || rx || ry;
    if (any && !Input.pad) { Input.pad = true; document.body.classList.add("using-pad"); }
    const edge = (i) => b[i] && !prevBtn[i];
    if (overlayOpen()) {
      navCool -= dt;
      let dir = null;
      if (b[12] || ly < -0.5) dir = "up"; else if (b[13] || ly > 0.5) dir = "down"; else if (b[14] || lx < -0.5) dir = "left"; else if (b[15] || lx > 0.5) dir = "right";
      if (dir && navCool <= 0) { padNav(dir); navCool = 0.2; } else if (!dir) navCool = 0;
      if (edge(0)) { const f = document.querySelector(".pad-focus"); if (f && f.isConnected) f.click(); else Input.pressed.add("act"); }
      if (edge(1)) Input.pressed.add("back");
    } else {
      if (lx || ly) { x = lx; y = -ly; }
      Input.look -= rx * dt * 2.6; Input.pitch += ry * dt * 1.2;
      // a bar that leaves you walking (the bike trail, the puppy): the D-pad picks its buttons, A presses the picked one
      const live = liveOpen(), dir = b[12] ? "up" : b[13] ? "down" : b[14] ? "left" : b[15] ? "right" : null, f = document.querySelector(".pad-focus");
      navCool -= dt;
      if (live && dir) { if (navCool <= 0) { padNav(dir); navCool = 0.2; navAt = performance.now(); } } else navCool = 0;
      if (edge(0)) { if (live && f && f.isConnected && performance.now() - navAt < 4000) { f.click(); navAt = performance.now(); } else Input.pressed.add("act"); }
      if (edge(1)) Input.pressed.add("back");
      if (edge(11)) Input.pressed.add("eyes");
      if (edge(3)) Input.pressed.add("phone");
      if (edge(2)) { Input.pressed.add("bag"); Input.pressed.add("alt"); }
      if (edge(12) && !live) Input.pressed.add("map");
    }
    if (edge(9) || edge(8)) Input.pressed.add("menu");
    prevBtn = b;
  }
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  Input.move.x = x; Input.move.y = y;
}

// Move the focus ring to the nearest button in a direction, inside the top-most panel.
export function padNav(dir) {
  const layers = document.querySelectorAll(".overlay");
  const top = layers[layers.length - 1];
  if (!top) return;
  const btns = [...top.querySelectorAll("button:not([disabled]), .tap")].filter((b) => b.offsetParent !== null);
  if (!btns.length) return;
  let cur = document.querySelector(".pad-focus");
  if (!cur || !top.contains(cur)) { focus(btns[0]); return; }
  const r0 = cur.getBoundingClientRect(), c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
  let best = null, bestScore = 1e9;
  for (const b of btns) {
    if (b === cur) continue;
    const r = b.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const dx = c.x - c0.x, dy = c.y - c0.y;
    const ok = dir === "up" ? dy < -4 : dir === "down" ? dy > 4 : dir === "left" ? dx < -4 : dx > 4;
    if (!ok) continue;
    const main = dir === "up" || dir === "down" ? Math.abs(dy) : Math.abs(dx);
    const side = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
    const score = main + side * 2.5;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  if (best) focus(best);
}
function focus(b) {
  document.querySelectorAll(".pad-focus").forEach((e) => e.classList.remove("pad-focus"));
  b.classList.add("pad-focus");
  b.scrollIntoView({ block: "nearest" });
  if (b.focus) b.focus({ preventScroll: true });
}
export function padFocusFirst() {
  if (!Input.pad) return;
  setTimeout(() => padNav("down"), 30);
}
