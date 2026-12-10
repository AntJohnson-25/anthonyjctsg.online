// Sunny Hollow's layout as plain data (no three.js), shared by the world builder, the map and the game state.
// X runs east, Z runs south. Roads are a 4x4 grid; the 3x3 blocks between them are 32 m square.
export const ROADS = [-60, -20, 20, 60];
export const ROAD_W = 8;
export const EDGE = 63;                    // the kid can walk to here
export const BLOCK = 32;

export const NEIGHBORS = {
  h1: "Mr. Patel", h2: "Ms. Rivera", h3: "The Nguyens", h4: "Mrs. Okafor", h5: "Mr. Brooks",
  h6: "Ms. Kim", h7: "Mr. Haddad", h8: "Ms. Larsen", h9: "Mrs. Garcia", h10: "Grandpa Joe"
};
export const NEIGHBOR_IDS = Object.keys(NEIGHBORS);

// Four house lots per residential block. face = which road the front door looks at.
function lots(cx, cz) {
  return [{ x: cx - 8, z: cz - 7, face: "n" }, { x: cx + 8, z: cz - 7, face: "n" }, { x: cx - 8, z: cz + 7, face: "s" }, { x: cx + 8, z: cz + 7, face: "s" }];
}
const NW = lots(-40, -40), W = lots(-40, 0), E = lots(40, 0);
// colours: wall, roof
export const HOUSES = [
  { id: "home", name: "Home", ...NW[0], wall: 0xffd36e, roof: 0xe0564b, big: true },
  { id: "grandma", name: "Grandma Lou", ...NW[1], wall: 0xc9e4ff, roof: 0x5a7bd8 },
  { id: "h1", ...NW[2], wall: 0xffc2d1, roof: 0x9b5de5 },
  { id: "h2", ...NW[3], wall: 0xd8f3dc, roof: 0x2d6a4f },
  { id: "h3", ...W[0], wall: 0xfff1c1, roof: 0xf08a24 },
  { id: "h4", ...W[1], wall: 0xe5d4ff, roof: 0x6a4c93 },
  { id: "h5", ...W[2], wall: 0xffe0cc, roof: 0xc1121f },
  { id: "h6", ...W[3], wall: 0xcaf0f8, roof: 0x0077b6 },
  { id: "h7", ...E[0], wall: 0xfde2e4, roof: 0xd1495b },
  { id: "h8", ...E[1], wall: 0xe9f5db, roof: 0x588157 },
  { id: "h9", ...E[2], wall: 0xfff3b0, roof: 0xe09f3e },
  { id: "h10", ...E[3], wall: 0xdee2ff, roof: 0x3a0ca3 }
].map((h) => ({ ...h, name: h.name || NEIGHBORS[h.id], ...front(h) }));

// The spot on the front path where you talk to whoever lives there.
function front(h) {
  const s = h.face === "n" ? -1 : 1;
  return { fx: h.x, fz: h.z + s * 5.5, sx: h.x + 3, sz: h.z + s * 5.3 };   // sx/sz = yard-sale table
}
export const house = (id) => HOUSES.find((h) => h.id === id);

// 2026-12-09: every house has a one-car garage on its inner side (towards the next-door house; the outer side is too
// close to the sidewalk), front flush with the house, a short driveway to the sidewalk. The yard jobs: roses in the
// front yard on the outer side, the back yard is the lawn to mow.
// s = which way the front faces along z, dir = the OUTER side along x (the garage is at -dir).
// Front yard: house front at h.z + s*3.5, sidewalk from h.z + s*6.7. Back yard: h.z - s*3.5 to the block's middle.
export function yard(h) {
  const s = h.face === "n" ? -1 : 1;
  const cx = [-40, 0, 40].reduce((a, b) => (Math.abs(b - h.x) < Math.abs(a - h.x) ? b : a));
  const dir = Math.sign(h.x - cx) || 1, hw = h.big ? 4.75 : 4;
  const gw = 2.6, gd = 5.4, gfz = h.z + s * 3.5;
  const gx = h.x - dir * (hw + gw / 2), gz = gfz - s * gd / 2;
  return { s, dir, cx, gx, gz, gw, gd, gh: 2.7, gfz, walk: h.z + s * 6.7 };
}

// Everything else you can walk up to. x/z = where you stand to use it.
export const SPOTS = {
  market: { name: "Corner Market", icon: "🛒", x: 0, z: -5.5 },
  toyswap: { name: "Toy Swap", icon: "🧸", x: -5.5, z: -1 },
  cards: { name: "Cards & Games", icon: "🃏", x: 5.5, z: -1 },
  fountain: { name: "Fountain", icon: "⛲", x: 0, z: 7 },
  antique: { name: "Miss Ruby's Antiques", icon: "🕰️", x: 9, z: 32.5 },
  flea: { name: "Flea Market", icon: "⛺", x: -6, z: 28 },
  sports: { name: "Coach Dan's Sports Swap", icon: "⚽", x: 27, z: 29 },
  skate: { name: "Skate ramp", icon: "🛹", x: 53, z: 29 },
  shelter: { name: "Happy Paws Shelter", icon: "🐾", x: -48, z: 30 },
  garden: { name: "Community Garden", icon: "🌻", x: -30, z: 28 },
  // dir: which way the counter (and the road the customers come from) is, along z
  stand_home: { name: "Lemonade spot: home", icon: "🍋", x: -43, z: -52.5, stand: "home", dir: -1 },
  stand_park: { name: "Lemonade spot: park", icon: "🍋", x: 6, z: -28, stand: "park", dir: 1 },
  stand_pool: { name: "Lemonade spot: pool", icon: "🍋", x: 34, z: -28, stand: "pool", dir: 1 },
  stand_field: { name: "Lemonade spot: ball field", icon: "🍋", x: 36, z: 28, stand: "field", dir: -1 }
};
export const PARK = { x: 0, z: -40 }, POOL = { x: 40, z: -42 }, FIELD = { x: 44, z: 44 }, SQUARE = { x: 0, z: 0 };
// 2026-12-10: the cabin's middle (treehouse.js; the trunk stands off its west wall, the ladder off the east porch). A bit
// south of the old spot so the posts stay clear of h1's back lawn (the mow job).
export const TREEHOUSE = { x: -50.5, z: -41.2 };
export const START = { x: -48, z: -55 };    // on the sidewalk outside home
