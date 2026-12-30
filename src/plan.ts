/** The maps. Each is a set of straight streets, with north at -z and everything in metres. */

/** Half the width of a road, from the middle to the kerb. */
export const HALF = 7.5;
export const PAVEMENT = 4;

export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** A landmark in the middle of a sentence. Streets go without "the". */
export const the = (name: string) => (name.endsWith("Street") ? name : `the ${name}`);

/** Headings turn anticlockwise from +z, so each direction is a left turn from the one before. */
export const DIRS = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;
export const headingOf = (dir: number) => Math.atan2(DIRS[dir].x, DIRS[dir].z);
/** The left of someone travelling in a direction, which is the side traffic keeps to. */
export const leftOf = (dir: number) => DIRS[(dir + 1) % 4];

export interface Block { minX: number; maxX: number; minZ: number; maxZ: number }
export type Side = "n" | "s" | "e" | "w";
/** One direction along the road between two neighbouring junctions. */
export interface Road { i: number; j: number; dir: number }

/** A place beside the road. The normal points from the kerb into the road, and the road is the one that has it on its left. */
export interface Spot { id: number; x: number; z: number; nx: number; nz: number; road: Road }

export interface Landmark {
  name: string;
  zh: string;
  /** One character that stands for it on the map. */
  mark: string;
  color: string;
  /** Where it is: the middle of one side of a block, or some metres along the left of a road. */
  at: { block: [i: number, j: number]; side: Side } | (Road & { along: number });
}

export type PlaceId = "kowloon" | "hills";
interface Plan {
  id: PlaceId;
  name: string;
  zh: string;
  xs: number[];
  zs: number[];
  /** Every road, by the junction at its northern or western end. South and east only. */
  roads: Road[];
  fast?: (road: Road) => boolean;
  landmarks: Landmark[];
  /** Extra waiting places outside the built-up blocks. */
  laybys?: (Road & { along: number })[];
  /** Junction the shift starts at, heading north from just past it. */
  start: [i: number, j: number];
  /** Where the first passengers want to go. */
  first: number;
  tunnel?: { x: number; from: number; to: number };
  /** Seconds in a shift, and how many groups wait at once. */
  shift: number;
  queues: number;
  cars: number;
  /** Metres of travel for each dollar of fare. */
  perDollar: number;
  /** Least distance that most passengers want to go. */
  far: number;
  patience: number;
  /** Takings needed for each rank above the first. */
  ranks: [number, number, number, number];
}

const NORMAL: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SPREAD = 2000;

export type Place = ReturnType<typeof lay>;

function lay(plan: Plan) {
  const { xs, zs } = plan;
  const has = new Set(plan.roads.map((r) => `${r.i},${r.j},${r.dir}`));
  /** Whether a road leaves a junction in a direction. */
  const link = (i: number, j: number, dir: number) => {
    const d = DIRS[dir];
    return dir < 2 ? has.has(`${i},${j},${dir}`) : has.has(`${i + d.x},${j + d.z},${dir - 2}`);
  };
  const lengthOf = ({ i, j, dir }: Road) => Math.abs(DIRS[dir].x ? xs[i + DIRS[dir].x] - xs[i] : zs[j + DIRS[dir].z] - zs[j]);
  const fastRoad = (road: Road) => Boolean(plan.fast?.(road.dir < 2 ? road : { i: road.i + DIRS[road.dir].x, j: road.j + DIRS[road.dir].z, dir: road.dir - 2 }));
  const ways = (i: number, j: number) => [0, 1, 2, 3].filter((dir) => link(i, j, dir));
  /** Only real crossings have traffic lights, not bends. */
  const lights = xs.map((_, i) => zs.map((_, j) => ways(i, j).length > 2));

  // The road surface, as one rectangle for each road
  const surface = plan.roads.map(({ i, j, dir }): Block => ({
    minX: xs[i] - HALF, maxX: xs[i + DIRS[dir].x] + HALF, minZ: zs[j] - HALF, maxZ: zs[j + DIRS[dir].z] + HALF,
  }));
  const quick = surface.filter((_, n) => fastRoad(plan.roads[n]));
  const inside = (b: Block, x: number, z: number) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;

  // Everything else is solid. Splitting it along the kerbs leaves only rectangles
  const cuts = (list: number[]) => [list[0] - SPREAD, ...list.flatMap((v) => [v - HALF, v + HALF]), list[list.length - 1] + SPREAD];
  const cx = cuts(xs), cz = cuts(zs);
  const solids: Block[] = [];
  for (let a = 0; a < cx.length - 1; a++) for (let b = 0; b < cz.length - 1; b++) {
    const cell = { minX: cx[a], maxX: cx[a + 1], minZ: cz[b], maxZ: cz[b + 1] };
    if (!surface.some((s) => inside(s, (cell.minX + cell.maxX) / 2, (cell.minZ + cell.maxZ) / 2))) solids.push(cell);
  }

  /** The roads and solid ground around each small square of the map, worked out once. No point on a road is over 11 m from a kerb. */
  const nearby = new Map<number, { roads: Block[]; ground: Block[] }>();
  function around(x: number, z: number) {
    const a = Math.floor(x / 12), b = Math.floor(z / 12), key = a * 100003 + b;
    let found = nearby.get(key);
    if (!found) {
      const touching = (reach: number) => (s: Block) => s.minX < a * 12 + 12 + reach && s.maxX > a * 12 - reach && s.minZ < b * 12 + 12 + reach && s.maxZ > b * 12 - reach;
      nearby.set(key, (found = { roads: surface.filter(touching(0)), ground: solids.filter(touching(12)) }));
    }
    return found;
  }

  /** How far a point is from the nearest kerb, with the way back to the road. Negative once it is over the kerb. */
  function kerb(x: number, z: number) {
    let distance = Infinity, nx = 0, nz = 0;
    const { roads, ground } = around(x, z);
    const on = roads.some((s) => inside(s, x, z));
    for (const b of on ? ground : surface) {
      const dx = x - clamp(x, b.minX, b.maxX), dz = z - clamp(z, b.minZ, b.maxZ);
      const d = Math.hypot(dx, dz);
      if (d < distance) [distance, nx, nz] = [d, dx, dz];
    }
    const size = distance || 1;
    return on ? { distance, nx: nx / size, nz: nz / size } : { distance: -distance, nx: -nx / size, nz: -nz / size };
  }

  /** Blocks with streets on all four sides. */
  const blocks: (Block & { i: number; j: number })[] = [];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (link(i, j, 0) && link(i, j, 1) && link(i + 1, j, 0) && link(i, j + 1, 1)) {
      blocks.push({ i, j, minX: xs[i] + HALF, maxX: xs[i + 1] - HALF, minZ: zs[j] + HALF, maxZ: zs[j + 1] - HALF });
    }
  }

  function beside(block: Block & { i: number; j: number }, side: Side, along: number, id: number): Spot {
    const [nx, nz] = NORMAL[side];
    const x = nx ? (nx > 0 ? block.maxX : block.minX) : (block.minX + block.maxX) / 2 + along;
    const z = nz ? (nz > 0 ? block.maxZ : block.minZ) : (block.minZ + block.maxZ) / 2 + along;
    // With traffic on the left, each side of a block is passed in only one direction
    const road = { n: { i: 1, j: 0, dir: 3 }, s: { i: 0, j: 1, dir: 1 }, e: { i: 1, j: 1, dir: 2 }, w: { i: 0, j: 0, dir: 0 } }[side];
    return { id, x, z, nx, nz, road: { i: block.i + road.i, j: block.j + road.j, dir: road.dir } };
  }
  function along({ i, j, dir, along }: Road & { along: number }, id: number): Spot {
    const d = DIRS[dir], left = leftOf(dir);
    return { id, x: xs[i] + d.x * along + left.x * HALF, z: zs[j] + d.z * along + left.z * HALF, nx: -left.x || 0, nz: -left.z || 0, road: { i, j, dir } };
  }

  /** Where each landmark's passengers get off, in the same order as the landmarks. */
  const stops = plan.landmarks.map(({ at }, id) => ("side" in at ? beside(blocks.find((b) => b.i === at.block[0] && b.j === at.block[1])!, at.side, 0, id) : along(at, id)));
  /** Places where passengers wait and police set up. */
  const spots: Spot[] = [];
  for (const block of blocks) for (const side of ["n", "e", "s", "w"] as const) {
    const out = side === "n" || side === "s" ? 18 : 13;
    for (const at of [-out, out]) spots.push(beside(block, side, at, spots.length));
  }
  for (const at of plan.laybys ?? []) spots.push(along(at, spots.length));

  const [si, sj] = plan.start;
  const start = { x: xs[si] - 5.2, z: zs[sj] - HALF - 6 };
  const firstSpot = spots.filter((s) => s.nx === 1 && s.x === xs[si] - HALF && s.z < start.z - 15).reduce((a, b) => (b.z > a.z ? b : a));

  return {
    ...plan, link, lengthOf, lights, solids, surface, blocks, stops, spots, kerb, start, firstSpot, beside, along,
    isFastRoad: fastRoad,
    isFast: (x: number, z: number) => quick.some((s) => inside(s, x, z)),
    inTunnel: (x: number, z: number, margin = 0) => Boolean(plan.tunnel && Math.abs(x - plan.tunnel.x) < 12 && z < plan.tunnel.from - margin && z > plan.tunnel.to + margin),
    edge: { minX: xs[0] - HALF, maxX: xs[xs.length - 1] + HALF, minZ: zs[0] - HALF, maxZ: zs[zs.length - 1] + HALF },
  };
}

/** All the roads of a full grid between two pairs of streets. */
const grid = (i0: number, i1: number, j0: number, j1: number): Road[] => {
  const roads: Road[] = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    if (i < i1) roads.push({ i, j, dir: 1 });
    if (j < j1) roads.push({ i, j, dir: 0 });
  }
  return roads;
};

const HIGHWAY: Road[] = [{ i: 1, j: 2, dir: 0 }, { i: 1, j: 2, dir: 1 }, { i: 2, j: 2, dir: 1 }, { i: 3, j: 2, dir: 1 }, { i: 4, j: 1, dir: 0 }];

export const PLACES: Record<PlaceId, Place> = {
  kowloon: lay({
    id: "kowloon", name: "Kowloon", zh: "九龍",
    xs: [-168, -84, 0, 84, 168], zs: [-132, -66, 0, 66, 132], roads: grid(0, 4, 0, 4),
    landmarks: [
      { name: "Flower Market", zh: "花墟", mark: "花", color: "#ff7eb6", at: { block: [0, 0], side: "n" } },
      { name: "Goldfish Street", zh: "金魚街", mark: "魚", color: "#ff9b3d", at: { block: [1, 0], side: "s" } },
      { name: "Cinema", zh: "戲院", mark: "戲", color: "#b98cff", at: { block: [3, 0], side: "e" } },
      { name: "Temple", zh: "天后廟", mark: "廟", color: "#ff5a4a", at: { block: [2, 1], side: "w" } },
      { name: "Mahjong Parlour", zh: "麻雀館", mark: "雀", color: "#5fe08a", at: { block: [3, 2], side: "n" } },
      { name: "Night Market", zh: "夜市", mark: "市", color: "#ffd84a", at: { block: [1, 2], side: "w" } },
      { name: "Dai Pai Dong", zh: "大排檔", mark: "檔", color: "#46d9c8", at: { block: [1, 3], side: "n" } },
      { name: "Ferry Pier", zh: "碼頭", mark: "船", color: "#6cb6ff", at: { i: 3, j: 4, dir: 3, along: 42 } },
    ],
    start: [2, 3], first: 5, shift: 180, queues: 12, cars: 32, perDollar: 20, far: 90, patience: 45, ranks: [300, 600, 950, 1300],
  }),
  hills: lay({
    id: "hills", name: "New Territories", zh: "新界",
    xs: [-84, 0, 84, 246, 330, 414], zs: [-826, -760, -420, 0, 66, 132],
    roads: [...grid(0, 2, 3, 5), ...HIGHWAY, ...grid(3, 5, 0, 1)],
    fast: (road) => HIGHWAY.some((h) => h.i === road.i && h.j === road.j && h.dir === road.dir),
    landmarks: [
      { name: "MTR Station", zh: "地鐵站", mark: "鐵", color: "#ff5a4a", at: { block: [0, 3], side: "e" } },
      { name: "Hospital", zh: "醫院", mark: "醫", color: "#7ad0ff", at: { block: [1, 4], side: "e" } },
      { name: "Wet Market", zh: "街市", mark: "街", color: "#5fe08a", at: { block: [0, 4], side: "s" } },
      { name: "Country Park", zh: "郊野公園", mark: "郊", color: "#b4e05a", at: { i: 2, j: 2, dir: 1, along: 50 } },
      { name: "Seafood Pier", zh: "海鮮艇", mark: "海", color: "#46d9c8", at: { i: 3, j: 2, dir: 3, along: 70 } },
      { name: "Monastery", zh: "寺院", mark: "寺", color: "#ffb84a", at: { i: 4, j: 2, dir: 2, along: 170 } },
      { name: "Walled Village", zh: "圍村", mark: "圍", color: "#ff8ab8", at: { block: [3, 0], side: "w" } },
      { name: "Terminus", zh: "總站", mark: "總", color: "#b98cff", at: { block: [4, 0], side: "n" } },
    ],
    laybys: [
      { i: 1, j: 3, dir: 2, along: 330 }, { i: 1, j: 2, dir: 0, along: 60 }, { i: 2, j: 2, dir: 1, along: 115 },
      { i: 4, j: 2, dir: 2, along: 90 }, { i: 4, j: 1, dir: 0, along: 110 }, { i: 4, j: 1, dir: 0, along: 240 },
    ],
    start: [1, 5], first: 0, tunnel: { x: 0, from: -80, to: -270 },
    shift: 300, queues: 14, cars: 40, perDollar: 38, far: 420, patience: 95, ranks: [450, 900, 1400, 2000],
  }),
};
