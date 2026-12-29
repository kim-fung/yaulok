/** The map: a grid of streets, with a harbour along the south. North is -z, and everything is in metres. */
export const COLS = 5;
export const ROWS = 5;
export const PITCH_X = 84;
export const PITCH_Z = 66;
/** Half the width of a road, from the middle to the kerb. */
export const HALF = 7.5;
export const PAVEMENT = 4;

export const streetX = (i: number) => (i - 2) * PITCH_X;
export const streetZ = (j: number) => (j - 2) * PITCH_Z;
export const EDGE = { minX: streetX(0) - HALF, maxX: streetX(COLS - 1) + HALF, minZ: streetZ(0) - HALF, maxZ: streetZ(ROWS - 1) + HALF };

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

/** Headings turn anticlockwise from +z, so each direction is a left turn from the one before. */
export const DIRS = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;
export const headingOf = (dir: number) => Math.atan2(DIRS[dir].x, DIRS[dir].z);
/** The left of someone travelling in a direction, which is the side traffic keeps to. */
export const leftOf = (dir: number) => DIRS[(dir + 1) % 4];

export interface Block { minX: number; maxX: number; minZ: number; maxZ: number }
export type Side = "n" | "s" | "e" | "w";

export const blocks: (Block & { i: number; j: number })[] = [];
for (let j = 0; j < ROWS - 1; j++) {
  for (let i = 0; i < COLS - 1; i++) {
    blocks.push({ i, j, minX: streetX(i) + HALF, maxX: streetX(i + 1) - HALF, minZ: streetZ(j) + HALF, maxZ: streetZ(j + 1) - HALF });
  }
}

/** A place beside the road. The normal points from the kerb into the road. */
export interface Spot { id: number; x: number; z: number; nx: number; nz: number }

export interface Landmark {
  name: string;
  zh: string;
  /** One character that stands for it on the map. */
  mark: string;
  color: string;
  block: [i: number, j: number] | "harbour";
  side: Side;
}

export const LANDMARKS: Landmark[] = [
  { name: "Flower Market", zh: "花墟", mark: "花", color: "#ff7eb6", block: [0, 0], side: "n" },
  { name: "Goldfish Street", zh: "金魚街", mark: "魚", color: "#ff9b3d", block: [1, 0], side: "s" },
  { name: "Cinema", zh: "戲院", mark: "戲", color: "#b98cff", block: [3, 0], side: "e" },
  { name: "Temple", zh: "天后廟", mark: "廟", color: "#ff5a4a", block: [2, 1], side: "w" },
  { name: "Mahjong Parlour", zh: "麻雀館", mark: "雀", color: "#5fe08a", block: [3, 2], side: "n" },
  { name: "Night Market", zh: "夜市", mark: "市", color: "#ffd84a", block: [1, 2], side: "w" },
  { name: "Dai Pai Dong", zh: "大排檔", mark: "檔", color: "#46d9c8", block: [1, 3], side: "n" },
  { name: "Ferry Pier", zh: "碼頭", mark: "船", color: "#6cb6ff", block: "harbour", side: "n" },
];

const NORMAL: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** A point on one side of a block, some metres along from its middle. */
function beside(block: Block, side: Side, along: number): Omit<Spot, "id"> {
  const [nx, nz] = NORMAL[side];
  const x = nx ? (nx > 0 ? block.maxX : block.minX) : (block.minX + block.maxX) / 2 + along;
  const z = nz ? (nz > 0 ? block.maxZ : block.minZ) : (block.minZ + block.maxZ) / 2 + along;
  return { x, z, nx, nz };
}

const harbour: Block = { minX: streetX(2) + HALF, maxX: streetX(3) - HALF, minZ: EDGE.maxZ, maxZ: EDGE.maxZ + 30 };

/** Where each landmark's passengers get off, in the same order as the landmarks. */
export const stops: Spot[] = LANDMARKS.map(({ block, side }, id) => {
  const place = block === "harbour" ? harbour : blocks.find((b) => b.i === block[0] && b.j === block[1])!;
  return { id, ...beside(place, side, 0) };
});

/** Places where passengers wait and police set up. */
export const spots: Spot[] = [];
for (const block of blocks) {
  for (const side of ["n", "e", "s", "w"] as const) {
    const along = side === "n" || side === "s" ? 18 : 13;
    for (const at of [-along, along]) spots.push({ id: spots.length, ...beside(block, side, at) });
  }
}

/** How far a point is from the nearest kerb, with the way back to the road if it is over it. */
export function kerb(x: number, z: number) {
  let distance = Infinity, nx = 0, nz = 0;
  const found = (d: number, ax: number, az: number) => { if (d < distance) [distance, nx, nz] = [d, ax, az]; };
  found(x - EDGE.minX, 1, 0);
  found(EDGE.maxX - x, -1, 0);
  found(z - EDGE.minZ, 0, 1);
  found(EDGE.maxZ - z, 0, -1);
  for (const b of blocks) {
    const dx = x - clamp(x, b.minX, b.maxX);
    const dz = z - clamp(z, b.minZ, b.maxZ);
    const d = Math.hypot(dx, dz);
    if (d > 0) {
      if (d < distance) found(d, dx / d, dz / d);
      continue;
    }
    // Already on the pavement, so leave by the nearest side
    const sides = [[x - b.minX, -1, 0], [b.maxX - x, 1, 0], [z - b.minZ, 0, -1], [b.maxZ - z, 0, 1]];
    const [depth, ax, az] = sides.reduce((a, c) => (c[0] < a[0] ? c : a));
    found(-depth, ax, az);
  }
  return { distance, nx, nz };
}

/** The direction of travel that has a spot on its left. */
export const dirBeside = ({ nx, nz }: Spot) => DIRS.findIndex((d) => d.x === nz && d.z === -nx);

/** The stretch of road beside a spot: where it starts, and the way to travel to have the spot on the left. */
export function roadBeside(spot: Spot) {
  const dir = dirBeside(spot);
  const { x, z } = DIRS[dir];
  const i = x ? Math.floor(spot.x / PITCH_X + 2) + (x < 0 ? 1 : 0) : Math.round(spot.x / PITCH_X + 2);
  const j = z ? Math.floor(spot.z / PITCH_Z + 2) + (z < 0 ? 1 : 0) : Math.round(spot.z / PITCH_Z + 2);
  return { i, j, dir };
}

export const isStreet = (i: number, j: number) => i >= 0 && j >= 0 && i < COLS && j < ROWS;
