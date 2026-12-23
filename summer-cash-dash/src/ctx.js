// Shared game handles, filled in by main.js, so modules can reach each other without import loops.

// A phone or tablet (a touch screen is the main pointer): Meshy textures are capped at 1024 px (bodies.js shortMips;
// ~17 vehicles + people at 2048 would crowd an iPhone's WebGL memory) and the pixel ratio at 1.3 (main.js).
const mm = (q) => { try { return typeof matchMedia === "function" && matchMedia(q).matches; } catch (e) { return false; } };
// 2026-12-22: an iPad with a keyboard or trackpad says it's a Mac with a mouse: a "Mac" with a touch screen is an iPad.
const ipad = (() => { try { return navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || navigator.userAgent || ""); } catch (e) { return false; } })();
export const MOBILE = ipad || (mm("(pointer: coarse)") && !mm("(pointer: fine)"));

export const G = {
  scene: null, camera: null, renderer: null,
  player: null,              // actor
  pos: { x: 0, z: 0 },       // player position
  yaw: 0,
  camYaw: 0.6, camPitch: 0.72, camDist: 12,
  playing: false,
  stand: null,               // open lemonade stand state
  guide: null,               // { x, z, label } where the arrow points
  auto: null,                // auto-walk waypoints
  boost: 0,                  // ice-cream speed boost seconds
  job: null,                 // a job out in the town (hustles/fieldjobs.js)
  lock: 0,                   // seconds the kid stands still (the handshake)
  // hooks main.js sets:
  refreshWorld: () => {},    // re-sync yard-sale tables, markers, gifts, dreams
  setGuide: () => {},
  endDay: () => {},
  hud: () => {}
};
