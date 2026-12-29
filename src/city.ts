import * as THREE from "three";
import { buildLandmarks } from "./landmarks.ts";
import { ball, box, city, crop, isShared, lights, mats, merge, paint, tube } from "./materials.ts";
import { buildHills } from "./hills.ts";
import { DIRS, HALF, PAVEMENT, headingOf, leftOf, seeded, type Block, type Place, type Side } from "./plan.ts";
import { greenAt } from "./traffic.ts";
import { TALL_SIGNS, WIDE_SIGNS, facadeTextures, grainTexture, hkShops, roadText, signAtlas, skyline, yellowBox, type FacadeStyle } from "./textures.ts";

const FLOOR = 3.1;
const BAY = 3.1;
/** Upper floors jut out over the pavement, as they do on old Hong Kong shophouses. */
const JUT = 2;
const SHOP = 4.2;

const STYLES: FacadeStyle[] = ["old", "tile", "apartment"];
const PALETTE: Record<string, number[]> = {
  old: [0xc9b79a, 0x9fb3a6, 0xc99a86, 0xa9b4bd, 0xd0c39a, 0xb58f7c],
  tile: [0xc98a8a, 0x8fb0a8, 0xd2c6b2, 0xa88f7e, 0x8a9ab0],
  apartment: [0xd8cdb8, 0xb7c4b8, 0xcfa894, 0xbfc3cc, 0xe0c7a4],
};
const AWNINGS = [0x2f7a4a, 0xb33327, 0x2b5aa0, 0xc98a1f, 0x6a4a8a, 0x3a8a88];

const WASHING = [0xd8d4c8, 0x5a7fa8, 0xb85a4a, 0x7a9a6a, 0xd8b04a, 0x44505e];

interface Lot { x: number; z: number; /** Out towards the road, and along the kerb. */ nx: number; nz: number }

const NORMALS: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** Landmarks that take the place of buildings, rather than standing in front of them. */
const OPEN = ["廟", "市", "鐵", "圍", "總"];

export function buildCity(scene: THREE.Scene, place: Place) {
  const { blocks, stops, landmarks: marked, edge: EDGE, xs, zs } = place;
  const kowloon = place.id === "kowloon";
  const root = new THREE.Group();
  scene.add(root);
  lights.reset(place);
  const random = seeded(2047);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const between = (low: number, high: number) => low + random() * (high - low);

  const walls: Record<string, THREE.BufferGeometry[]> = { old: [], tile: [], apartment: [] };
  const shopFronts: THREE.BufferGeometry[] = [];
  const props: THREE.BufferGeometry[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  /** A shape made facing +z at the origin, moved to a point beside the road and turned to face it. */
  const face = (geometry: THREE.BufferGeometry, { x, z, nx, nz }: Lot, along = 0, out = 0) =>
    geometry.rotateY(Math.atan2(nx, nz)).translate(x + nz * along + nx * out, 0, z - nx * along + nz * out);

  function facade(style: string, w: number, h: number, d: number, color: number) {
    const g = new THREE.BoxGeometry(w, h, d);
    const { uv } = g.attributes;
    const shift = Math.floor(random() * 8) / 8, rise = Math.floor(random() * 8) / 8;
    for (let i = 0; i < uv.count; i++) {
      const side = Math.floor(i / 4);
      if (side === 2 || side === 3) uv.setXY(i, 0.004, 0.004);
      else {
        const across = Math.max(1, Math.round((side < 2 ? d : w) / BAY));
        uv.setXY(i, shift + (uv.getX(i) * across) / 8, rise + (uv.getY(i) * Math.round(h / FLOOR)) / 8);
      }
    }
    walls[style].push(paint(g, color, true));
  }

  function wideSign(lot: Lot, along: number, y: number, w: number) {
    const i = Math.floor(random() * WIDE_SIGNS.length);
    const h = w / 2;
    const middle = -JUT + 0.3 + w / 2;
    for (const turn of [1, -1]) {
      const g = crop(new THREE.PlaneGeometry(w, h), (i % 4) / 4, i < 4 ? 0.75 : 0.5, 0.25, 0.25);
      signs.push(paint(face(g.rotateY((turn * Math.PI) / 2).translate(turn * 0.16, y, 0), lot, along, middle), 0xffffff, true));
    }
    props.push(paint(face(new THREE.BoxGeometry(0.28, h + 0.1, w + 0.1).translate(0, y, 0), lot, along, middle), 0x24201f));
    for (const bar of [h / 2 + 0.35, -h / 2 - 0.2]) props.push(paint(face(new THREE.BoxGeometry(0.1, 0.1, w + 0.6).translate(0, y + bar, 0), lot, along, middle - 0.3), 0x4a4a4a));
    lights.add(lot.x + lot.nz * along + lot.nx * 2.5, lot.z - lot.nx * along + lot.nz * 2.5, 17, WIDE_SIGNS[i].color, 0.34);
  }

  function tallSign(lot: Lot, along: number, y: number, h: number) {
    const i = Math.floor(random() * TALL_SIGNS.length);
    const w = h / 4;
    const middle = -JUT + 0.3 + w / 2;
    for (const turn of [1, -1]) {
      const g = crop(new THREE.PlaneGeometry(w, h), i / 16, 0, 1 / 16, 0.5);
      signs.push(paint(face(g.rotateY((turn * Math.PI) / 2).translate(turn * 0.14, y, 0), lot, along, middle), 0xffffff, true));
    }
    props.push(paint(face(new THREE.BoxGeometry(0.24, h + 0.1, w + 0.08).translate(0, y, 0), lot, along, middle), 0x24201f));
    lights.add(lot.x + lot.nz * along + lot.nx, lot.z - lot.nx * along + lot.nz, 11, TALL_SIGNS[i].color, 0.32);
  }

  let lastShop = 0;
  /** One building. The lot is where the middle of its front meets the kerb. */
  function building(lot: Lot, w: number, depth: number, { plain = false, corner = 0, village = false } = {}) {
    const style = village ? "tile" : pick(STYLES);
    const color = pick(PALETTE[style]);
    const tower = random() < 0.16;
    const floors = village ? 3 : tower ? 14 + Math.floor(random() * 8) : 5 + Math.floor(random() * 6);
    const h = floors * FLOOR;
    const back = PAVEMENT + depth / 2;
    const at = (out: number) => [lot.x + lot.nx * out, lot.z + lot.nz * out] as const;
    const sideways = Math.abs(lot.nx) > 0.5;

    // Upper floors
    const deep = depth + PAVEMENT - JUT;
    const [ux, uz] = at(-JUT - deep / 2);
    facade(style, sideways ? deep : w, h, sideways ? w : deep, color);
    walls[style].at(-1)!.translate(ux, SHOP + h / 2, uz);
    // Ground floor
    const [gx, gz] = at(-back);
    props.push(box(sideways ? depth : w, SHOP, sideways ? w : depth, gx, SHOP / 2, gz, 0x4d4842));
    const shops = Math.max(1, Math.round(w / 6));
    if (village) {
      const g = new THREE.PlaneGeometry(w - 0.3, SHOP - 0.4).translate(0, SHOP / 2, 0);
      const { uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.375, 0.25 + uv.getY(i) * 0.125);
      walls[style].push(paint(face(g, lot, 0, -PAVEMENT + 0.06), color, true));
    } else for (let i = 0; i < shops; i++) {
      const along = ((i + 0.5) / shops - 0.5) * w;
      // Never the same shop twice in a row
      const n = random() < 0.12 ? 7 : (lastShop + 1 + Math.floor(random() * 6)) % 7;
      if (n < 7) lastShop = n;
      const g = crop(new THREE.PlaneGeometry(w / shops, SHOP - 0.1).translate(0, SHOP / 2, 0), (n % 2) / 2, 1 - (Math.floor(n / 2) + 1) / 4, 0.5, 0.25);
      shopFronts.push(paint(face(g, lot, along, -PAVEMENT + 0.06), 0xffffff, true));
      if (n < 7) lights.add(lot.x + lot.nz * along - lot.nx * 2.4, lot.z - lot.nx * along - lot.nz * 2.4, 7, ["#fff0d0", "#ffd9a0", "#e8f4ff"][n % 3], 0.2);
      if (random() < 0.5) props.push(paint(face(new THREE.BoxGeometry(w / shops - 0.4, 0.08, 1.7).rotateX(0.25).translate(0, 3.35, 0), lot, along, -PAVEMENT + 0.9), pick(AWNINGS)));
    }
    if (corner && !village) {
      // The side of a building on a corner has shops too
      const side: Lot = { x: lot.x + lot.nz * corner * (w / 2), z: lot.z - lot.nx * corner * (w / 2), nx: lot.nz * corner, nz: -lot.nx * corner };
      for (const back of [PAVEMENT + 3, PAVEMENT + 9]) {
        const n = Math.floor(random() * 7);
        const g = crop(new THREE.PlaneGeometry(5.9, SHOP - 0.1).translate(0, SHOP / 2, 0), (n % 2) / 2, 1 - (Math.floor(n / 2) + 1) / 4, 0.5, 0.25);
        shopFronts.push(paint(face(g, side, corner * back, 0.06), 0xffffff, true));
      }
    }

    // Balconies, cooling units and washing give the fronts some depth
    for (let floor = 0; floor < Math.min(floors, 9); floor++) {
      const y = SHOP + floor * FLOOR;
      if (style === "old") props.push(paint(face(new THREE.BoxGeometry(w - 0.2, 0.16, 0.5).translate(0, y + 0.1, 0), lot, 0, -JUT + 0.2), 0x7d766b));
      for (let bay = 0; bay < Math.round(w / BAY); bay++) {
        const along = ((bay + 0.5) / Math.round(w / BAY) - 0.5) * w;
        const roll = random();
        if (roll < 0.34) props.push(paint(face(new THREE.BoxGeometry(0.85, 0.55, 0.5).translate(0.7, y + 0.75, 0), lot, along, -JUT + 0.25), 0xb9b8b0));
        else if (roll < 0.44) {
          props.push(paint(face(new THREE.BoxGeometry(2, 0.05, 0.05).translate(0, y + 2.1, 0), lot, along, -JUT + 1.1), 0x8a7a5a));
          for (const shift of [-0.7, -0.1, 0.5]) props.push(paint(face(new THREE.BoxGeometry(0.45, 0.7, 0.03).translate(shift, y + 1.75, 0), lot, along, -JUT + 1.1), pick(WASHING)));
        }
      }
    }
    const [rx, rz] = at(-JUT - 5);
    props.push(box(2.6, 2.4, 2.6, rx, SHOP + h + 1.2, rz, 0x6f6a62));

    if (plain || village) return;
    const edge = w / 2 - 0.8;
    if (random() < 0.75) wideSign(lot, between(-edge * 0.5, edge * 0.5), between(7.6, 11), between(5, 8));
    if (h > 20 && random() < 0.55) wideSign(lot, between(-edge, edge) * 0.8, between(15, 19), between(6, 9.5));
    for (const side of [-1, 1]) if (random() < 0.62) tallSign(lot, side * edge, between(8.5, 13), between(5, 8.5));
  }

  /** Fills one side of a block with buildings, leaving gaps for landmarks that need the room. */
  function row(start: Lot, length: number, depth: number, gaps: [from: number, to: number][], { plain = false, corners = false, village = false } = {}) {
    let from = -length / 2;
    while (from < length / 2 - 0.1) {
      const gap = gaps.find(([a, b]) => from >= a - 0.1 && from < b);
      if (gap) {
        from = gap[1];
        continue;
      }
      const limit = Math.min(length / 2, ...gaps.filter(([a]) => a > from).map(([a]) => a));
      let w = Math.min(between(9.5, 14.5), limit - from);
      if (limit - from - w < 7) w = limit - from;
      const middle = from + w / 2;
      const lot = { ...start, x: start.x + start.nz * middle, z: start.z - start.nx * middle };
      const first = from <= -length / 2 + 0.1, last = from + w >= length / 2 - 0.1;
      building(lot, w, depth, { plain, village, corner: corners ? (first ? -1 : last ? 1 : 0) : 0 });
      from += w;
    }
  }

  const gapsFor = (block: Block & { i: number; j: number }, side: Side): [number, number][] =>
    marked.some(({ at, mark }) => "side" in at && at.block[0] === block.i && at.block[1] === block.j && at.side === side && OPEN.includes(mark)) ? [[-10.5, 10.5]] : [];

  const DEPTH = 12;
  for (const block of blocks) {
    const cx = (block.minX + block.maxX) / 2, cz = (block.minZ + block.maxZ) / 2;
    const w = block.maxX - block.minX, d = block.maxZ - block.minZ;
    // North of the tunnel there are only village houses
    const village = !kowloon && block.j < 2;
    for (const side of ["n", "s", "e", "w"] as const) {
      const [nx, nz] = NORMALS[side];
      const lot = { x: nx ? (nx > 0 ? block.maxX : block.minX) : cx, z: nz ? (nz > 0 ? block.maxZ : block.minZ) : cz, nx, nz };
      if (nz) row(lot, w - 2 * PAVEMENT, DEPTH, gapsFor(block, side), { corners: true, village });
      else row(lot, d - 2 * (PAVEMENT + DEPTH), DEPTH, gapsFor(block, side), { village });
    }
  }
  const across = EDGE.maxX - EDGE.minX, down = EDGE.maxZ - EDGE.minZ;
  if (kowloon) {
    row({ x: 0, z: EDGE.minZ, nx: 0, nz: 1 }, across + 40, 16, []);
    row({ x: EDGE.minX, z: 0, nx: 1, nz: 0 }, down, 16, []);
    row({ x: EDGE.maxX, z: 0, nx: -1, nz: 0 }, down, 16, []);
  } else {
    row({ x: 0, z: -HALF, nx: 0, nz: 1 }, 183, 16, [[-HALF - 5, HALF + 5]]);
    row({ x: 0, z: 132 + HALF, nx: 0, nz: -1 }, 223, 16, []);
    row({ x: -84 - HALF, z: 66, nx: 1, nz: 0 }, 147, 16, []);
    row({ x: 84 + HALF, z: 66, nx: -1, nz: 0 }, 147, 16, []);
  }

  // Ground
  const asphalt = city({ map: grainTexture("#3b3c40", ["#303135", "#46474b", "#38393d", "#4c4d52"], 9000, 1.6), roughness: 0.5 }, { wet: 1 });
  const road = new THREE.Mesh(merge(place.surface.map((s) => {
    const g = new THREE.PlaneGeometry(s.maxX - s.minX + 1, s.maxZ - s.minZ + 1).rotateX(-Math.PI / 2).translate((s.minX + s.maxX) / 2, 0, (s.minZ + s.maxZ) / 2);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 12, position.getZ(i) / 12);
    return g;
  })), asphalt);
  const paving = city({
    vertexColors: true, roughness: 0.6,
    map: grainTexture("#8d877e", ["#827c73", "#98928a", "#878178"], 5000, 2, (ctx) => {
      ctx.fillStyle = "rgba(40,36,32,0.4)";
      for (let i = 0; i < 512; i += 64) {
        ctx.fillRect(i, 0, 2, 512);
        ctx.fillRect(0, i, 512, 2);
      }
    }),
  }, { wet: 0.55 });
  const slab = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const g = new THREE.BoxGeometry(maxX - minX, 0.16, maxZ - minZ).translate((minX + maxX) / 2, 0.08, (minZ + maxZ) / 2);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 5, position.getZ(i) / 5);
    return paint(g, 0xffffff, true);
  };
  const pavements = blocks.map((b) => slab(b.minX, b.maxX, b.minZ, b.maxZ));
  if (!kowloon) pavements.push(slab(-116, 116, -32, -HALF), slab(-116, -91.5, -HALF, 139.5), slab(91.5, 116, -HALF, 139.5), slab(-116, 116, 139.5, 164));
  else pavements.push(slab(EDGE.minX - 30, EDGE.maxX + 30, EDGE.minZ - 24, EDGE.minZ), slab(EDGE.minX - 24, EDGE.minX, EDGE.minZ, EDGE.maxZ), slab(EDGE.maxX, EDGE.maxX + 24, EDGE.minZ, EDGE.maxZ), slab(EDGE.minX - 24, EDGE.maxX + 24, EDGE.maxZ, EDGE.maxZ + 9));
  root.add(road, new THREE.Mesh(merge(pavements), paving));

  // Road markings
  const marks: THREE.BufferGeometry[] = [];
  const mark = (w: number, d: number, x: number, z: number, color = 0xc9c7bf) => marks.push(paint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.015, z), color));
  const texts: THREE.BufferGeometry[] = [];
  const boxes: THREE.BufferGeometry[] = [];
  const posts: { x: number; z: number; i: number; j: number; dir: number }[] = [];
  xs.forEach((x, i) => zs.forEach((z, j) => {
    if (place.lights[i][j]) boxes.push(new THREE.PlaneGeometry(HALF * 2 - 0.6, HALF * 2 - 0.6).rotateX(-Math.PI / 2).translate(x, 0.02, z));
  }));
  for (const road of place.roads) {
    const d = DIRS[road.dir], side = leftOf(road.dir);
    const ends = [[road.i, road.j], [road.i + d.x, road.j + d.z]];
    const from = HALF + 2, to = place.lengthOf(road) - HALF - 2;
    const at = (along: number, out: number) => [xs[road.i] + d.x * along + side.x * out, zs[road.j] + d.z * along + side.z * out] as const;
    /** A line with a length along the road and a width across it. */
    const line = (length: number, width: number, along: number, out: number, color?: number) => mark(d.x ? length : width, d.x ? width : length, ...at(along, out), color);
    for (const out of [-0.14, 0.14]) line(to - from, 0.1, (from + to) / 2, out, 0xb8902a);
    for (let along = from + 2; along < to; along += place.isFastRoad(road) ? 9 : 5) for (const out of [-3.9, 3.9]) line(2, 0.11, along, out);
    // Each end has a stop line, a pair of signals and a warning, for the traffic arriving there
    ends.forEach(([i, j], end) => {
      if (!place.lights[i][j]) return;
      const along = end ? to : from, out = end ? 1 : -1;
      line(0.35, HALF - 0.3, along + out * 0.6, (out * HALF) / 2);
      const [x, z] = at(along + out * 1.2, out * (HALF + 0.6));
      const dir = end ? road.dir : road.dir + 2;
      posts.push({ x, z, i, j, dir });
      const [tx, tz] = at(along - out * 12, out * 2.1);
      texts.push(new THREE.PlaneGeometry(2.4, 4.8).rotateX(-Math.PI / 2).rotateY(headingOf(dir) + Math.PI).translate(tx, 0.018, tz));
    });
  }  root.add(
    new THREE.Mesh(merge(marks), city({ vertexColors: true, roughness: 0.5 }, { wet: 0.4 })),
    new THREE.Mesh(merge(texts), city({ map: roadText("慢", "SLOW"), alphaTest: 0.5, roughness: 0.5 }, { wet: 0.4 })),
    new THREE.Mesh(merge(boxes), city({ map: yellowBox(), alphaTest: 0.4, roughness: 0.5 }, { wet: 0.4 })),
  );

  // Traffic lights
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial(), posts.length * 2);
  lamps.frustumCulled = false;
  const seat = new THREE.Matrix4();
  posts.forEach(({ x, z, dir }, n) => {
    const heading = (dir * Math.PI) / 2;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    props.push(tube(0.07, 3.6, x, 1.8, z, 0xd8d4c4), box(0.42, 1.15, 0.42, x, 3.7, z, 0x16181a));
    [4, 3.4].forEach((y, k) => lamps.setMatrixAt(n * 2 + k, seat.makeTranslation(x - fx * 0.2, y, z - fz * 0.2)));
  });
  const shown = new Int8Array(posts.length).fill(-1);
  const colors = { red: new THREE.Color(5, 0.35, 0.2), green: new THREE.Color(0.2, 3.4, 1.5), off: new THREE.Color(0.05, 0.05, 0.05) };
  root.add(lamps);

  // Street lamps
  const lampAt = (x: number, z: number, nx: number, nz: number) => {
    props.push(tube(0.09, 8, x, 4, z, 0x6c7274, 7, 0.06), box(Math.abs(nx) * 2.2 + 0.08, 0.08, Math.abs(nz) * 2.2 + 0.08, x + nx, 8, z + nz, 0x6c7274));
    lit.push(box(0.35 + Math.abs(nx) * 0.5, 0.09, 0.35 + Math.abs(nz) * 0.5, x + nx * 2, 7.92, z + nz * 2, new THREE.Color(1.5, 1.05, 0.55)));
    lights.add(x + nx * 2.4, z + nz * 2.4, 14, "#ffa850", 0.24);
  };
  for (const b of blocks) {
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    for (const at of [-28, 9]) {
      lampAt(cx + at, b.minZ + 0.5, 0, -1);
      lampAt(cx - at, b.maxZ - 0.5, 0, 1);
    }
    lampAt(b.maxX - 0.5, cz - 20, 1, 0);
    lampAt(b.minX + 0.5, cz + 20, -1, 0);
  }

  if (kowloon) buildHarbour();
  else buildHills(root, place, props, lit);

  const landmarks = buildLandmarks(root, place, props, lit);

  for (const [i, style] of STYLES.entries()) {
    const { map, glow, rough } = facadeTextures(style, 40 + i);
    const material = city({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.6, roughnessMap: rough, metalnessMap: rough, roughness: 1, metalness: 1, vertexColors: true });
    root.add(new THREE.Mesh(merge(walls[style]), material));
  }
  const { map, glow } = hkShops();
  const neon = new THREE.MeshBasicMaterial({ map: signAtlas(), vertexColors: true });
  neon.color.setScalar(1.35);
  root.add(
    new THREE.Mesh(merge(shopFronts), city({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.5, vertexColors: true })),
    new THREE.Mesh(merge(signs), neon), new THREE.Mesh(merge(props), mats.props), new THREE.Mesh(merge(lit), mats.lit),
  );
  lights.texture.needsUpdate = true;

  function buildHarbour() {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1000, 300).rotateX(-Math.PI / 2).translate(0, -1.4, EDGE.maxZ + 157), city({ color: 0x0b1626, roughness: 0.12, metalness: 0.2 }, { wet: 1.4 }));
    const far = new THREE.Mesh(new THREE.PlaneGeometry(760, 150), new THREE.MeshBasicMaterial({ map: skyline(), alphaTest: 0.5, fog: false }));
    (far.material as THREE.MeshBasicMaterial).color.setScalar(1.25);
    far.position.set(0, 72, EDGE.maxZ + 290);
    far.rotation.y = Math.PI;
    root.add(water, far);
    for (let x = EDGE.minX - 20; x < EDGE.maxX + 20; x += 2.4) {
      if (Math.abs(x - stops[7].x) < 9) continue;
      props.push(tube(0.05, 1.1, x, 0.7, EDGE.maxZ + 8.6, 0x9aa7a4, 5));
      if (Math.round(x / 2.4) % 6 === 0) {
        props.push(tube(0.07, 4, x, 2, EDGE.maxZ + 7.8, 0x2c3a3a));
        lit.push(ball(0.24, x, 4.1, EDGE.maxZ + 7.8, new THREE.Color(1.3, 1.15, 0.8)));
        lights.add(x, EDGE.maxZ + 6.5, 10, "#ffd9a0", 0.4);
      }
    }
    for (const y of [0.7, 1.2]) props.push(box(stops[7].x - 9 - EDGE.minX + 20, 0.06, 0.06, (EDGE.minX - 20 + stops[7].x - 9) / 2, y, EDGE.maxZ + 8.6, 0x9aa7a4), box(EDGE.maxX + 20 - stops[7].x - 9, 0.06, 0.06, (EDGE.maxX + 20 + stops[7].x + 9) / 2, y, EDGE.maxZ + 8.6, 0x9aa7a4));
  }

  return {
    landmarks,
    /** Frees everything that belongs only to this place. */
    dispose() {
      root.removeFromParent();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.MeshStandardMaterial;
        if (isShared(material)) return;
        for (const map of [material.map, material.emissiveMap, material.roughnessMap]) map?.dispose();
        material.dispose();
      });
    },
    update(time: number) {
      let changed = false;
      posts.forEach(({ i, j, dir }, n) => {
        const green = Number(greenAt(place, i, j, dir, time));
        if (shown[n] === green) return;
        shown[n] = green;
        lamps.setColorAt(n * 2, green ? colors.off : colors.red);
        lamps.setColorAt(n * 2 + 1, green ? colors.green : colors.off);
        changed = true;
      });
      if (changed && lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
    },
  };
}
