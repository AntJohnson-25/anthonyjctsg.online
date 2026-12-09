// Merge many simple shapes into vertex-coloured meshes: the whole town draws in a handful of draw calls, which keeps
// cheap tablets smooth. Every shape also carries a surface kind (SURF: grass, asphalt, siding, shingles...) that the
// town material (look.js) turns into fine detail in the shader, the way Run It Up's textured streets read up close.
// new Batch({ cell: 34 }) splits the result into square chunks so the camera and the sun's shadow pass can skip
// the parts of town that are off screen.
import * as THREE from "three";
import { townMaterial } from "./look.js";

export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),          // origin at the bottom centre
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0),
  cone: new THREE.ConeGeometry(1, 1, 10).translate(0, 0.5, 0),
  pyr: new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),   // square pyramid (hip roof)
  ico: new THREE.IcosahedronGeometry(1, 0),
  ico1: new THREE.IcosahedronGeometry(1, 1),
  ball: new THREE.SphereGeometry(1, 10, 8),
  wedge: (() => {                                                       // ramp: a box whose top slopes up toward +x
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) < 0 && p.getY(i) > 0.5) p.setY(i, 0.02);
    g.computeVertexNormals();
    return g;
  })()
};
// Leaf clumps: an icosphere with its vertices pushed in and out a little, so trees read as lumpy foliage, not gems.
GEO.leaf = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.13 * Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3 - v.y * 2.1);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  return g;
})();

// Surface kinds (look.js draws them): plain paint, grass, asphalt, concrete slabs, lap siding, roof shingles, wood,
// plaza pavers, stone, leaves, stucco, bark, water, sand, brick.
export const SURF = { paint: 0, grass: 1, asphalt: 2, concrete: 3, siding: 4, shingle: 5, wood: 6, paver: 7, stone: 8, leaf: 9, stucco: 10, bark: 11, water: 12, sand: 13, brick: 14 };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color();
const chunk = () => ({ pos: [], nor: [], col: [], srf: [], idx: [], n: 0 });

export class Batch {
  constructor(o = {}) { this.cell = o.cell || 0; this.ch = {}; this.k = 0; }
  // the surface kind for the shapes added after this (SURF.*); returns the batch so calls chain
  as(kind) { this.k = kind; return this; }
  // Add a shape. y is the bottom for box/cyl/cone/pyr (they sit on their base), the centre for ico/ball.
  add(geo, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) {
    // flat ground (flat()) goes in its own meshes that take shadows but never cast them
    const key = (this.cell ? Math.floor(x / this.cell) + "," + Math.floor(z / this.cell) : "0") + (this.ground ? "g" : "");
    const C = this.ch[key] || (this.ch[key] = chunk());
    _e.set(rx, ry, rz, "YXZ"); _q.setFromEuler(_e);     // tilt in the shape's own frame first, then turn it (yaw)
    _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
    _nm.getNormalMatrix(_m);
    _c.set(color);
    const p = geo.attributes.position, nn = geo.attributes.normal, base = C.n, k = this.k;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(_m); C.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(nn, i).applyMatrix3(_nm).normalize(); C.nor.push(_n.x, _n.y, _n.z);
      C.col.push(_c.r, _c.g, _c.b); C.srf.push(k);
    }
    if (geo.index) { const ix = geo.index.array; for (let i = 0; i < ix.length; i++) C.idx.push(ix[i] + base); }
    else for (let i = 0; i < p.count; i++) C.idx.push(base + i);
    C.n += p.count;
    return this;
  }
  box(x, y, z, w, h, d, color, ry = 0) { return this.add(GEO.box, x, y, z, w, h, d, color, ry); }
  // flat patch on the ground (roads, paths): a thin slab whose top is at y
  flat(x, z, w, d, color, y = 0.02) { this.ground = true; this.add(GEO.box, x, y - 0.04, z, w, 0.04, d, color); this.ground = false; return this; }
  build(material) {
    const mat = material || townMaterial();
    const meshes = Object.entries(this.ch).filter(([, C]) => C.n).map(([key, C]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(C.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(C.nor, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(C.col, 3));
      g.setAttribute("surf", new THREE.Float32BufferAttribute(C.srf, 1));
      g.setIndex(C.n > 65535 ? new THREE.Uint32BufferAttribute(C.idx, 1) : new THREE.Uint16BufferAttribute(C.idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = !key.endsWith("g"); mesh.receiveShadow = true;
      return mesh;
    });
    this.ch = {};
    if (meshes.length === 1) return meshes[0];
    const grp = new THREE.Group();
    for (const m of meshes) grp.add(m);
    return grp;
  }
}
// The town material (shared): detail-shaded vertex colours. Kept as a function for the older call sites.
export const vcMat = () => townMaterial();
