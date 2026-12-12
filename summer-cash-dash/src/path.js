// "Take me there": A* over a 1 m grid of the town, built from the same colliders the player bumps into,
// then smoothed into a few straight legs.
import { world } from "./world.js";
import { OUTER as EDGE, walkable } from "./town.js";

const N = EDGE * 2 + 1, OFF = EDGE, R = 0.6;
const idx = (i, j) => j * N + i;
const cell = (v) => Math.round(v + OFF);

function blockedGrid() {
  const g = new Uint8Array(N * N);
  // (2026-12-12: the grid now reaches the cul-de-sacs; everything else past the ring road is off limits)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!walkable(i - OFF, j - OFF)) g[idx(i, j)] = 1;
  for (const c of world.colliders) {
    if (c.off) continue;
    const x0 = c.c ? c.x - c.r : c.x0, x1 = c.c ? c.x + c.r : c.x1, z0 = c.c ? c.z - c.r : c.z0, z1 = c.c ? c.z + c.r : c.z1;
    for (let i = Math.max(0, cell(x0 - R) - 1); i <= Math.min(N - 1, cell(x1 + R) + 1); i++)
      for (let j = Math.max(0, cell(z0 - R) - 1); j <= Math.min(N - 1, cell(z1 + R) + 1); j++) {
        const x = i - OFF, z = j - OFF;
        let hit;
        if (c.c) hit = Math.hypot(x - c.x, z - c.z) < c.r + R;
        else { const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); hit = Math.hypot(x - nx, z - nz) < R; }
        if (hit) g[idx(i, j)] = 1;
      }
  }
  return g;
}
// nearest free cell to a point
function free(g, x, z) {
  const ci = cell(x), cj = cell(z);
  for (let r = 0; r < 8; r++)
    for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      const i = ci + di, j = cj + dj;
      if (i >= 0 && j >= 0 && i < N && j < N && !g[idx(i, j)]) return [i, j];
    }
  return [ci, cj];
}
function sight(g, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d * 2);
  for (let k = 1; k < n; k++) {
    const t = k / n, i = cell(a.x + (b.x - a.x) * t), j = cell(a.z + (b.z - a.z) * t);
    if (g[idx(i, j)]) return false;
  }
  return true;
}

export function findPath(from, to) {
  const g = blockedGrid();
  const [si, sj] = free(g, from.x, from.z), [ti, tj] = free(g, to.x, to.z);
  const start = idx(si, sj), goal = idx(ti, tj);
  const gs = new Float32Array(N * N).fill(Infinity), came = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  const heap = [];   // [f, id]
  const push = (f, id) => { heap.push([f, id]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const hf = (i, j) => Math.hypot(i - ti, j - tj);
  gs[start] = 0; push(hf(si, sj), start);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let found = false, guard = 0;
  while (heap.length && guard++ < 40000) {
    const [, id] = pop();
    if (closed[id]) continue;
    if (id === goal) { found = true; break; }
    closed[id] = 1;
    const i = id % N, j = (id / N) | 0;
    for (const [di, dj, w] of D) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const nid = idx(ni, nj);
      if (g[nid] || closed[nid]) continue;
      if (di && dj && (g[idx(i + di, j)] || g[idx(i, j + dj)])) continue;   // no corner cutting
      const ng = gs[id] + w;
      if (ng < gs[nid]) { gs[nid] = ng; came[nid] = id; push(ng + hf(ni, nj), nid); }
    }
  }
  if (!found) return null;
  const raw = [];
  for (let id = goal; id !== -1; id = came[id]) raw.push({ x: (id % N) - OFF, z: ((id / N) | 0) - OFF });
  raw.reverse();
  raw.push({ x: to.x, z: to.z });
  // smooth: keep a point only when the straight line to the next one is blocked
  const out = [];
  let a = { x: from.x, z: from.z };
  let k = 0;
  while (k < raw.length - 1) {
    let far = k + 1;
    for (let m = raw.length - 1; m > k; m--) if (sight(g, a, raw[m])) { far = m; break; }
    out.push(raw[far]); a = raw[far]; k = far;
  }
  return out;
}
