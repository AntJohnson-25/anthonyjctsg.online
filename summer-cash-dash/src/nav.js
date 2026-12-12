// Smart routes on foot, from Run It Up (src/nav.js, v49/v50: "the smartest route ... cops and the people we are fighting
// tend to get trapped behind barriers or benches"). 2026-12-12 (user): "the npcs need the smart route that's in Run It
// Up applied to this game, we have characters walking into walls over and over."
//
// A 0.5 m grid over the town: the world's solid colliders (world.js world.colliders: houses, fences, stands, the
// treehouse, a job's props), grown by a body's radius. path() is A* (8-way, no corner cutting) with the corners pulled
// tight, so a route is a few points round whatever is in the way. step() asks for a route only when the straight line
// is blocked and follows the farthest route point it can see, exactly like Run It Up's navStep.
// The grid is rebuilt when the colliders change (a stand opens, a job's rose bushes go in, the flea market's tables).
import { world } from "./world.js";
import { OUTER, walkable } from "./town.js";

const CELL = 0.5, RAD = 0.35;
let W = 0, H = 0, X0 = 0, Z0 = 0, solid = null, g, from, seen, shut, stamp = 0, sig = "";
const ix = (x) => Math.floor((x - X0) / CELL), iz = (z) => Math.floor((z - Z0) / CELL);
const cx = (i) => X0 + (i + 0.5) * CELL, cz = (k) => Z0 + (k + 0.5) * CELL;
const inside = (i, k) => i >= 0 && k >= 0 && i < W && k < H;
const blocked = (i, k) => !inside(i, k) || solid[k * W + i] === 1;

// what the grid was built from: the number of colliders that are on, and a few of their coordinates
function signature() {
  let n = 0, s = 0;
  for (const c of world.colliders) if (!c.off) { n++; s += c.c ? c.x * 3.1 + c.z * 1.7 + c.r : c.x0 * 1.3 + c.z1 * 2.9 + c.x1 - c.z0; }
  return n + ":" + s.toFixed(2);
}
function build() {
  const E = OUTER;
  X0 = -E; Z0 = -E; W = Math.ceil(2 * E / CELL); H = W;
  const N = W * H;
  if (!solid || solid.length !== N) { solid = new Uint8Array(N); g = new Float32Array(N); from = new Int32Array(N); seen = new Uint32Array(N); shut = new Uint32Array(N); }
  else solid.fill(0);
  // off the edge of town (past the ring road, except the cul-de-sacs): nobody walks there
  for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) if (!walkable(cx(i), cz(k))) solid[k * W + i] = 1;
  for (const c of world.colliders) {
    if (c.off) continue;
    if (c.c) {
      const r = c.r + RAD, i0 = Math.max(0, ix(c.x - r)), i1 = Math.min(W - 1, ix(c.x + r)), k0 = Math.max(0, iz(c.z - r)), k1 = Math.min(H - 1, iz(c.z + r));
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if ((cx(i) - c.x) ** 2 + (cz(k) - c.z) ** 2 < r * r) solid[k * W + i] = 1;
    } else {
      const i0 = Math.max(0, ix(c.x0 - RAD)), i1 = Math.min(W - 1, ix(c.x1 + RAD)), k0 = Math.max(0, iz(c.z0 - RAD)), k1 = Math.min(H - 1, iz(c.z1 + RAD));
      for (let k = k0; k <= k1; k++) solid.fill(1, k * W + i0, k * W + i1 + 1);
    }
  }
}
// rebuild at most twice a second, and only when something changed
let checkT = 0;
export function navFrame(now) {
  if (solid && now - checkT < 500) return;
  checkT = now;
  const s = signature();
  if (s !== sig || !solid) { sig = s; build(); }
}
export function lineClear(ax, az, bx, bz, skip = 0.4) {
  if (!solid) return true;
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25);
  for (let s = 1; s < n; s++) {
    const t = s / n;
    if (t * d < skip) continue;
    if (blocked(ix(ax + (bx - ax) * t), iz(az + (bz - az) * t))) return false;
  }
  return true;
}
export const free = (x, z) => !solid || !blocked(ix(x), iz(z));
function nearestFree(x, z) {
  const i = ix(x), k = iz(z);
  if (inside(i, k) && !blocked(i, k)) return [i, k];
  for (let r = 1; r <= 8; r++) {
    let best = null, bd = Infinity;
    for (let dk = -r; dk <= r; dk++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dk)) !== r) continue;
      const a = i + di, b = k + dk;
      if (!inside(a, b) || blocked(a, b)) continue;
      const dd = (cx(a) - x) ** 2 + (cz(b) - z) ** 2;
      if (dd < bd) { bd = dd; best = [a, b]; }
    }
    if (best) return best;
  }
  return null;
}
let hi = new Int32Array(2048), hf = new Float32Array(2048), hn = 0;
function push(i, f) {
  if (hn === hi.length) { const a = new Int32Array(hn * 2); a.set(hi); hi = a; const b = new Float32Array(hn * 2); b.set(hf); hf = b; }
  let c = hn++;
  while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= f) break; hi[c] = hi[p]; hf[c] = hf[p]; c = p; }
  hi[c] = i; hf[c] = f;
}
function pop() {
  const top = hi[0], li = hi[--hn], lf = hf[hn];
  let c = 0;
  for (;;) {
    let m = 2 * c + 1;
    if (m >= hn) break;
    if (m + 1 < hn && hf[m + 1] < hf[m]) m++;
    if (hf[m] >= lf) break;
    hi[c] = hi[m]; hf[c] = hf[m]; c = m;
  }
  hi[c] = li; hf[c] = lf;
  return top;
}
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DK = [0, 0, 1, -1, 1, -1, 1, -1], DC = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
// A* from a to b: the pulled-tight route [{x, z}, ...] ending at b (or the free spot nearest it), or null.
export function path(ax, az, bx, bz, budget = 12000) {
  if (!solid) return null;
  const s = nearestFree(ax, az), e = nearestFree(bx, bz);
  if (!s || !e) return null;
  const S = s[1] * W + s[0], E = e[1] * W + e[0];
  if (++stamp >= 0xffffffff) { stamp = 1; seen.fill(0); shut.fill(0); }
  const h = (i, k) => { const dx = Math.abs(i - e[0]), dk = Math.abs(k - e[1]); return dx + dk + (Math.SQRT2 - 2) * Math.min(dx, dk); };
  hn = 0;
  g[S] = 0; from[S] = -1; seen[S] = stamp; push(S, h(s[0], s[1]));
  let got = false, n = 0;
  while (hn && n++ < budget) {
    const c = pop();
    if (shut[c] === stamp) continue;
    shut[c] = stamp;
    if (c === E) { got = true; break; }
    const ci = c % W, ck = (c - ci) / W;
    for (let d = 0; d < 8; d++) {
      const ni = ci + DI[d], nk = ck + DK[d];
      if (blocked(ni, nk)) continue;
      if (d >= 4 && (blocked(ci + DI[d], ck) || blocked(ci, ck + DK[d]))) continue;   // no cutting a corner
      const nI = nk * W + ni, ng = g[c] + DC[d];
      if (shut[nI] === stamp || (seen[nI] === stamp && g[nI] <= ng)) continue;
      seen[nI] = stamp; g[nI] = ng; from[nI] = c;
      push(nI, ng + h(ni, nk));
    }
  }
  if (!got) return null;
  const cells = [];
  for (let c = E; c !== -1; c = from[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map((c) => { const i = c % W; return { x: cx(i), z: cz((c - i) / W) }; });
  pts[pts.length - 1] = blocked(ix(bx), iz(bz)) ? pts[pts.length - 1] : { x: bx, z: bz };
  const out = [];
  let at = { x: ax, z: az }, j = 0;
  while (j < pts.length - 1) {
    let k = pts.length - 1;
    while (k > j + 1 && !lineClear(at.x, at.z, pts[k].x, pts[k].z, 0.3)) k--;
    out.push(pts[k]); at = pts[k]; j = k;
  }
  if (!out.length) out.push(pts[pts.length - 1]);
  return out;
}
// Where a walker at p ({x, z}) should head next on the way to t. o = the walker's own memory (o.nav holds its route).
// The straight line when it's clear; otherwise the farthest point of its A* route it can see. Routes are re-asked
// every half second or so (or when the target moves), the way Run It Up does it.
export function navStep(o, p, t, now = performance.now() / 1000) {
  if (!solid) return t;
  if (Math.hypot(t.x - p.x, t.z - p.z) < 1.0 || lineClear(p.x, p.z, t.x, t.z)) { o.nav = null; return t; }
  let R = o.nav;
  if (!R || now > R.until || now < R.t0 || Math.hypot(R.tx - t.x, R.tz - t.z) > 1.5 || !R.pts.length) {
    const pts = path(p.x, p.z, t.x, t.z);
    R = o.nav = { pts: pts || [], t0: now, until: now + (pts ? 0.45 + Math.random() * 0.25 : 1.0), tx: t.x, tz: t.z };
  }
  while (R.pts.length > 1 && Math.hypot(R.pts[0].x - p.x, R.pts[0].z - p.z) < 0.4) R.pts.shift();
  if (!R.pts.length) return t;
  let w = R.pts[0];
  for (let i = 1; i < Math.min(R.pts.length, 6); i++) { if (lineClear(p.x, p.z, R.pts[i].x, R.pts[i].z)) w = R.pts[i]; else break; }
  return w;
}
// (the boot check)
export const navInfo = () => ({ W, H, built: !!solid, sig });
