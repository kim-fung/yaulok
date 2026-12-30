import * as THREE from "three";
import { buildLandmarks } from "./landmarks.ts";
import { ball, box, city, cover, crop, distant, isShared, lights, mats, merge, pack, paint, shadow, shine, spread, tube, waves } from "./materials.ts";
import { buildHills } from "./hills.ts";
import { buildIsland } from "./island.ts";
import { DIRS, HALF, PAVEMENT, headingOf, leftOf, seeded, type Block, type Place, type Side } from "./plan.ts";
import type { Sight, Solid } from "./sight.ts";
import { greenAt } from "./traffic.ts";
import reliefs from "./relief.json";
import { bumps, scan } from "./scans.ts";
import { SIGNS, faceOf, hang, isSign, signMaterial, type Sign } from "./signs.ts";
import { fittings, lookText, roadText, shopNames, skyline, yellowBox } from "./textures.ts";

const FLOOR = 3.1;
const BAY = 3.1;
/** Landmarks with no shops beneath them, and the colour of the wall there. */
const FRONTS: Record<string, number> = { Hospital: 0xc2c6c4, Cinema: 0x4a3638, "Mahjong Parlour": 0x5d6a5c, "Tea House": 0x4a2a1e };
/** Upper floors jut out over the pavement, as they do on old Hong Kong shophouses. */
const JUT = 2;
const SHOP = 4.2;
/** The top of the lowest building in town. */
const LOWEST = SHOP + 5 * FLOOR;

/** The three photographed building fronts, each eight bays by eight floors. */
const STYLES = ["old", "tile", "apartment"] as const;
type Style = (typeof STYLES)[number];
const PALETTE: Record<Style, number[]> = {
  old: [0xc4b69c, 0xa9b3a8, 0xc3a08c, 0xa8adb0, 0xcbbf9c, 0xae9484, 0xd0ccc0],
  tile: [0xc2a09a, 0xa3b2ac, 0xd0c8b8, 0xa89a8c, 0x9aa4b0, 0xd8d5cc],
  apartment: [0xd4ccbc, 0xb6bdb4, 0xc8ac9c, 0xb9bcc2, 0xd6c6aa],
};
/** The parts of each front that stick out, by bay: left, bottom, width, height and depth. */
const RELIEF = Object.fromEntries(STYLES.map((style) => {
  const bays: number[][][] = Array.from({ length: 64 }, () => []);
  for (const [bay, ...part] of reliefs[style]) bays[bay].push(part);
  return [style, bays];
})) as Record<Style, number[][][]>;
const AWNINGS = [0x2c5a40, 0x8a3228, 0x2f4a74, 0x8f7030, 0x55514a, 0x35605e];
interface Lot { x: number; z: number; /** Out towards the road, and along the kerb. */ nx: number; nz: number; /** How high its floor is. */ y?: number }

const NORMALS: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** Landmarks that take the place of buildings, rather than standing in front of them. */
const OPEN = ["廟", "市", "鐵", "圍", "總", "電", "梯", "學", "山"];

/** Materials of the place before. Freeing them straight away would have the same shaders built again for the next. */
const retired = new Set<THREE.Material>();

export function buildCity(scene: THREE.Scene, place: Place) {
  const { blocks, stops, landmarks: marked, edge: EDGE, xs, zs } = place;
  const kowloon = place.id === "kowloon", island = place.id === "island", { high } = place;
  /** Whether a block has only village houses, as in the country. */
  const isVillage = ({ j }: { j: number }) => (place.id === "hills" ? j < 2 : island && j > 4);
  const root = new THREE.Group();
  scene.add(root);
  lights.reset(place);
  const random = seeded(2047);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const between = (low: number, high: number) => low + random() * (high - low);

  const walls: Record<Style, THREE.BufferGeometry[]> = { old: [], tile: [], apartment: [] };
  const concrete: THREE.BufferGeometry[] = [];
  const rooms: THREE.BufferGeometry[] = [];
  const shutters: THREE.BufferGeometry[] = [];
  const names: THREE.BufferGeometry[] = [];
  const shadows: THREE.BufferGeometry[] = [];
  const details: THREE.BufferGeometry[] = [];  const props: THREE.BufferGeometry[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  /** Lays a shape made for level ground over the ground as it is. */
  function drape(geometry: THREE.BufferGeometry) {
    if (!place.slopes) return geometry;
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i), grade = place.grade(z), long = Math.hypot(1, grade);
      position.setY(i, position.getY(i) + high(z));
      if (grade && normal.getY(i) > 0.5) normal.setXYZ(i, 0, 1 / long, -grade / long);
    }
    return geometry;
  }
  /** How many pieces something this long down the map needs, to follow the ground. */
  const cuts = (length: number) => (place.slopes ? Math.ceil(length / 2) : 1);
  /** Lifts things made for level ground, all together, to the height of the ground here. */
  function stand(z: number, parts: THREE.BufferGeometry[]) {
    for (const part of parts) part.translate(0, high(z), 0);
    return parts;
  }
  /** The lowest and highest ground along the front of a building. */
  const span = (z: number, nx: number, w: number) => (Math.abs(nx) > 0.5 ? [high(z - w / 2), high(z + w / 2)] : [high(z), high(z)]);

  /** A shape made facing +z at the origin, moved to a point beside the road and turned to face it. */
  const face = (geometry: THREE.BufferGeometry, { x, z, nx, nz, y = 0 }: Lot, along = 0, out = 0) =>
    geometry.rotateY(Math.atan2(nx, nz)).translate(x + nz * along + nx * out, y, z - nx * along + nz * out);

  /** One upright side of a building, facing the way its lot does, from the bottom of the upper floors. */
  function facade(style: Style, lot: Lot, w: number, floors: number, base: number, out: number, color: number, deep = true) {
    const across = Math.max(1, Math.round(w / BAY)), first = Math.floor(random() * 8), low = Math.floor(random() * 8);
    const wide = w / across;
    walls[style].push(paint(face(crop(new THREE.PlaneGeometry(w, floors * FLOOR).translate(0, base + (floors * FLOOR) / 2, 0), first / 8, low / 8, across / 8, floors / 8), lot, 0, out), color, true));
    if (!deep) return;
    for (let floor = 0; floor < Math.min(floors, 10); floor++) for (let bay = 0; bay < across; bay++) {
      const col = (first + bay) % 8, row = (low + floor) % 8;
      for (const [x, y, pw, ph, depth] of RELIEF[style][row * 8 + col]) {
        const stretch = wide / BAY, g = new THREE.BoxGeometry(pw * stretch, ph, depth), { uv } = g.attributes;
        const u = (col + x / BAY) / 8, v = (row + y / FLOOR) / 8, du = pw / BAY / 8, dv = ph / FLOOR / 8;
        // The front shows its part of the picture, the sides repeat its edge, and the top and bottom are its rim
        for (let i = 0; i < uv.count; i++) {
          const side = Math.floor(i / 4), s = uv.getX(i), t = uv.getY(i);
          if (side < 2) uv.setXY(i, u + (side ? s : 1 - s) * Math.min(du, 0.018) + (side ? 0 : du - Math.min(du, 0.018)), v + t * dv);
          else uv.setXY(i, u + s * du, side < 4 ? v + t * Math.min(dv, 0.004) : v + t * dv);
        }
        // Its back is against the wall
        for (const name of ["position", "normal", "uv"]) { const { array, itemSize } = g.attributes[name]; g.setAttribute(name, new THREE.BufferAttribute(array.slice(0, 20 * itemSize), itemSize)); }
        g.setIndex([...g.index!.array.slice(0, 30)]);
        g.translate((bay + 0.5) * wide - w / 2 + (x + pw / 2 - BAY / 2) * stretch, base + floor * FLOOR + y + ph / 2, depth / 2);
        walls[style].push(paint(face(g, lot, 0, out), color, true));
      }
    }
  }

  /** The inside of a shop, whose photograph is laid over a real room so that it shifts as you pass. */
  function room(lot: Lot, along: number, out: number, w: number, shop: number, bright: number) {
    const DEEP = 1.15, AWAY = 7, EYE = 1.6, H = 3.04, W = 5.4;
    const col = shop % 4, row = Math.floor(shop / 4);
    const sides = [
      new THREE.PlaneGeometry(W, H, 4, 3).translate(0, H / 2, -DEEP), new THREE.PlaneGeometry(W, DEEP, 4, 5).rotateX(-Math.PI / 2).translate(0, 0, -DEEP / 2), new THREE.PlaneGeometry(W, DEEP, 4, 5).rotateX(Math.PI / 2).translate(0, H, -DEEP / 2),
      new THREE.PlaneGeometry(DEEP, H, 5, 3).rotateY(Math.PI / 2).translate(-W / 2, H / 2, -DEEP / 2), new THREE.PlaneGeometry(DEEP, H, 5, 3).rotateY(-Math.PI / 2).translate(W / 2, H / 2, -DEEP / 2),
    ];
    for (const g of sides) {
      const { position, uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) {
        const near = AWAY / (AWAY - position.getZ(i));
        const u = THREE.MathUtils.clamp((position.getX(i) * near) / W + 0.5, 0.004, 0.996), v = THREE.MathUtils.clamp((EYE + (position.getY(i) - EYE) * near) / H, 0.004, 0.996);
        uv.setXY(i, (col + u) / 4, 1 - (row + 1 - v) / 3);
      }
      rooms.push(paint(face(g.scale(w / W, 2.95 / H, 1).translate(0, 0.2, 0), lot, along, out), new THREE.Color(bright, bright, bright), true));
    }
  }

  let lastShop = 0;
  /** A shop between two pillars, with its name above it. */
  function shopFront(of: Lot, along: number, out: number, w: number) {
    // On a hill, each shop is level with the top end of its own front
    const [low, y] = span(of.z - of.nx * along, of.nx, w), lot = { ...of, y }, under = (of.y ?? 0) - y;
    const roll = random();
    let shop = roll < 0.1 ? 10 : roll < 0.2 ? 11 : (lastShop + 1 + Math.floor(random() * 9)) % 10;
    if (shop < 10) lastShop = shop;
    const wide = w - 0.5;
    // Some landmarks have their own front, which takes up the whole ground floor
    const [px, pz] = [lot.x + lot.nz * along, lot.z - lot.nx * along];
    const front = place.landmarks.find(({ name }, n) => name in FRONTS && Math.hypot(stops[n].x - px, stops[n].z - pz) < 7 + w / 2);
    if (front) {
      concrete.push(cover(face(new THREE.BoxGeometry(w, 4.25, 0.3).translate(0, 2.13, -0.15), lot, along, out), FRONTS[front.name]));
      return;
    }
    const add = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: THREE.ColorRepresentation, keep = false, on: Lot = lot) => list.push(paint(face(g, on, along, out), color, keep));
    /** Where something stands on the pavement, this far from the middle of the shop. */
    const loose = (at: number): Lot => ({ ...lot, y: high(lot.z - lot.nx * (along + at)) });
    if (under > 0.05) concrete.push(cover(face(new THREE.BoxGeometry(w, under, 0.2).translate(0, 4.22 + under / 2, -0.12), lot, along, out), 0x8f8a80));
    if (y - low > 0.05) {
      // The wall below its floor, and a step up from the lower end
      const drop = y - low;
      concrete.push(cover(face(new THREE.BoxGeometry(w, drop + 0.2, 0.34).translate(0, (0.16 - drop) / 2, 0.02), lot, along, out), 0x9d978a));
      concrete.push(cover(face(new THREE.BoxGeometry(1.5, drop / 2 + 0.2, 0.4).translate(0, 0.08 - drop * 0.75, 0.36), lot, along, out), 0xa9a498));
    }
    for (const side of [-1, 1]) concrete.push(cover(face(new THREE.BoxGeometry(0.26, 3.1, 0.3).translate(side * (w / 2 - 0.13), 1.65, -0.02), lot, along, out), 0xb9b2a4, 2));
    concrete.push(cover(face(new THREE.BoxGeometry(w, 1.1, 0.2).translate(0, 3.7, -0.12), lot, along, out), 0x8f8a80));
    if (shop === 10) {
      const u = 2 / 4;
      add(shutters, crop(new THREE.PlaneGeometry(wide, 2.95).translate(0, 1.67, -0.12), u + 0.003, 0.003, 0.244, 0.327), 0xffffff, true);
    } else room(lot, along, out - 0.02, wide, shop, shop === 11 ? 0.62 : [0.8, 0.85, 0.86, 0.85, 0.9, 0.85, 0.8, 0.85, 0.78, 0.82][shop]);
    // Its name, on a light box or a painted board
    const pick = shop + (random() < 0.5 ? 0 : 12), board = 0.92;
    add(props, new THREE.BoxGeometry(w - 0.12, board, 0.3).translate(0, 3.68, 0.1), 0x2b2a29);
    add(names, crop(new THREE.PlaneGeometry(w - 0.2, board - 0.08).translate(0, 3.68, 0.256), (pick % 2) / 2, 1 - (Math.floor(pick / 2) + 1) / 12, 0.5, 1 / 12), 0xffffff, true);
    add(props, new THREE.BoxGeometry(wide, 0.09, 0.24).translate(0, 3.17, 0.02), 0x6d6f70);
    add(concrete, cover(new THREE.BoxGeometry(wide + 0.1, 0.07, 0.36).translate(0, 0.18, 0.05), 0xa9a498), 0xa9a498, true);
    shadows.push(face(shadow(w + 0.4, 1.3, 0, 0, 0.176), { ...lot, y: 0 }, along, out + 0.15));
    if (shop < 10) lights.add(lot.x + lot.nz * along + lot.nx * (out + 1.4), lot.z - lot.nx * along + lot.nz * (out + 1.4), 5.5, ["#eef6ea", "#ffd9a0", "#f2f8ff", "#ffd090", "#eef6ff", "#ffcf9a", "#f4f6ff", "#ffdca8", "#eaf2ff", "#ffe2b4"][shop], 0.3);
    if (random() < 0.34) {
      const color = pick % 2 ? AWNINGS[pick % 6] : AWNINGS[(pick * 5 + 1) % 6];
      add(props, new THREE.BoxGeometry(w - 0.3, 0.03, 1.5).rotateX(0.3).translate(0, 3.12, 0.95), color);
      add(props, new THREE.BoxGeometry(w - 0.3, 0.22, 0.02).translate(0, 2.8, 1.66), color);
      for (const side of [-1, 1]) add(props, new THREE.CylinderGeometry(0.018, 0.018, 1.55, 6).rotateX(Math.PI / 2 + 0.3).translate(side * (w / 2 - 0.3), 3.06, 0.95), 0x8f9294);
    }
    // Things left outside
    const stuff = random();
    if (stuff < 0.3 && shop < 10) for (let i = 0; i < 2 + Math.floor(random() * 4); i++) {
      // Each pair is a stack
      const x = (i < 2 ? -1 : 1) * (wide / 2 - 0.35 - Math.floor(i / 2) * 0.12), bh = 0.36;
      add(props, new THREE.BoxGeometry(between(0.36, 0.55), bh, between(0.3, 0.42)).rotateY(between(-0.2, 0.2)).translate(x, 0.17 + bh / 2 + (i % 2) * 0.36, 0.45), shop === 3 || shop === 7 ? [0xd8d4c8, 0x3a6a8a, 0x4a7a54][i % 3] : [0xa88458, 0x9a774c, 0xb08e62][i % 3], false, loose(x));
    } else if (stuff < 0.42) {
      for (const lean of [-1, 1]) add(props, new THREE.CylinderGeometry(0.13, 0.11, 0.3, 12).translate(lean * (wide / 2 - 0.1), 0.32, 0.42), 0x6b4334, false, loose(lean * (wide / 2 - 0.1)));
      for (const lean of [-1, 1]) for (let i = 0; i < 7; i++) add(props, new THREE.ConeGeometry(0.05, between(0.5, 0.8), 4).rotateZ(Math.sin(i * 2.4) * 0.5).rotateX(Math.cos(i * 2.4) * 0.5).translate(lean * (wide / 2 - 0.1) + Math.sin(i * 2.4) * -0.12, 0.72, 0.42 + Math.cos(i * 2.4) * 0.12), [0x33502a, 0x415f33][i % 2], false, loose(lean * (wide / 2 - 0.1)));
    }
  }
  const hung: { x: number; z: number; sign: Sign }[] = [];
  /** Hangs a sign over the road, picking a design that no other sign nearby is using. */
  function addSign(kind: "wide" | "tall" | "shaped", lot: Lot, along: number, y: number, size: number) {
    const x = lot.x + lot.nz * along, z = lot.z - lot.nx * along, designs = SIGNS.filter((s) => s.kind === kind), first = Math.floor(random() * designs.length);
    const near = (sign: Sign) => Math.min(1000, ...hung.filter((s) => s.sign === sign).map((s) => Math.hypot(s.x - x, s.z - z)));
    const order = designs.map((_, n) => designs[(first + n) % designs.length]);
    const sign = order.find((s) => near(s) > 60) ?? order.reduce((a, b) => (near(b) > near(a) ? b : a));
    hung.push({ x, z, sign });
    const w = kind === "tall" ? size * sign.ratio : size, h = kind === "tall" ? size : size / sign.ratio;
    const out = -JUT + 0.35 + w / 2;
    for (const side of [1, -1]) signs.push(face(faceOf(sign, w, h, side).translate(side * 0.151, y, 0), lot, along, out));
    for (const part of hang(sign, w, h, random)) props.push(face(part.translate(0, y, 0), lot, along, out));
    lights.add(x + lot.nx * (out + 0.5), z + lot.nz * (out + 0.5), kind === "wide" ? 13 : 9, sign.color, sign.power);
  }
  /** One building. The lot is where the middle of its front meets the kerb. */
  function building(lot: Lot, w: number, depth: number, { plain = false, corner = 0, village = false } = {}) {
    const style = village ? "tile" : pick(STYLES);
    const color = village ? pick([0xd8d4c8, 0xcfc3b0, 0xb9c0bc, 0xd2b8a4]) : pick(PALETTE[style]);
    const tower = random() < (island ? 0.26 : 0.16);
    const floors = village ? 3 : tower ? 14 + Math.floor(random() * 8) : 5 + Math.floor(random() * 6);
    const h = floors * FLOOR;
    const at = (out: number) => [lot.x + lot.nx * out, lot.z + lot.nz * out] as const;
    const sideways = Math.abs(lot.nx) > 0.5;
    /** The lot of one of the building's other sides. */
    const flank = (side: number, back: number): Lot => ({ x: lot.x + lot.nz * side * (w / 2) - lot.nx * back, z: lot.z - lot.nx * side * (w / 2) - lot.nz * back, nx: lot.nz * side, nz: -lot.nx * side, y: lot.y });

    // Upper floors
    const deep = depth + PAVEMENT - JUT;
    const [ux, uz] = at(-JUT - deep / 2);
    facade(style, lot, w, floors, SHOP, -JUT, color);
    for (const side of [-1, 1]) facade(style, flank(side, JUT + deep / 2), deep, floors, SHOP, 0, color, side === corner);
    facade(style, { x: ux - lot.nx * (deep / 2), z: uz - lot.nz * (deep / 2), nx: -lot.nx, nz: -lot.nz, y: lot.y }, w, floors, SHOP, 0, color, false);
    const slab = (y: number, thick: number, tone: number, spare = 0) => concrete.push(cover(new THREE.BoxGeometry((sideways ? deep : w) + spare, thick, (sideways ? w : deep) + spare).translate(ux, y + (lot.y ?? 0), uz), tone));
    slab(SHOP + 0.05, 0.2, 0x9a958a, 0.06);
    // The roof has a wall round its edge, with tanks, sheds and aerials behind
    const top = SHOP + h;
    slab(top + 0.05, 0.1, 0x6f6b64);
    for (const [out, along, bw, bd] of [[-JUT - 0.1, 0, w, 0.2], [-JUT - deep + 0.1, 0, w, 0.2], [-JUT - deep / 2, w / 2 - 0.1, 0.2, deep], [-JUT - deep / 2, 0.1 - w / 2, 0.2, deep]]) concrete.push(cover(face(new THREE.BoxGeometry(bw, 1.1, bd).translate(0, top + 0.55, 0), lot, along, out), 0xa39e92));
    const roomAt = between(-w / 4, w / 4);
    concrete.push(cover(face(new THREE.BoxGeometry(3, 2.6, 3).translate(0, top + 1.3, 0), lot, roomAt, -JUT - 5), 0x928d82));
    props.push(paint(face(new THREE.CylinderGeometry(0.7, 0.7, 1.3, 12).translate(0, top + 3.2, 0), lot, roomAt, -JUT - 5), 0x8d9698));
    for (let i = 0; i < 3; i++) {
      const along = between(-w / 2 + 1, w / 2 - 1), tall = between(1.8, 3.4), back = -JUT - between(1, 4);
      props.push(paint(face(new THREE.CylinderGeometry(0.025, 0.025, tall, 5).translate(0, top + tall / 2, 0), lot, along, back), 0x5e6060));
      for (let bar = 0; bar < 4; bar++) props.push(paint(face(new THREE.BoxGeometry(0.9 - bar * 0.14, 0.02, 0.02).translate(0, top + tall - 0.1 - bar * 0.16, 0), lot, along, back), 0x5e6060));
    }

    // Ground floor
    const shops = Math.max(1, Math.round(w / 5.6));
    if (village) {
      facade(style, lot, w, 1, SHOP - FLOOR, -PAVEMENT, color);
      concrete.push(cover(face(new THREE.BoxGeometry(w, SHOP - FLOOR, 0.3).translate(0, (SHOP - FLOOR) / 2, 0), lot, 0, -PAVEMENT - 0.1), 0x8d877a));
    } else for (let i = 0; i < shops; i++) shopFront(lot, ((i + 0.5) / shops - 0.5) * w, -PAVEMENT, w / shops);
    for (const side of [-1, 1]) {
      // The side of a building on a corner has shops too
      const isOpen = side === corner && !village, from = isOpen ? PAVEMENT + 2.2 : PAVEMENT, end = PAVEMENT + depth;
      const spans = isOpen ? [[PAVEMENT, from]] : [[PAVEMENT, end]];
      for (const [a, b] of spans) concrete.push(cover(face(new THREE.PlaneGeometry(b - a, SHOP).translate(0, SHOP / 2, 0), flank(side, (a + b) / 2)), village ? color : 0x9c968a));
      if (isOpen) for (const k of [0, 1]) shopFront(flank(side, from + ((k + 0.5) * (end - from)) / 2), 0, 0, (end - from) / 2);
    }
    // Lamps under the overhang light the pavement
    if (!village) for (const k of [-0.3, 0.3]) lit.push(paint(face(new THREE.BoxGeometry(1.2, 0.05, 0.1).translate(0, SHOP - 0.09, 0), lot, k * w, -JUT - 1), new THREE.Color(0.8, 0.86, 0.8)));
    if (plain || village) return;
    const edge = w / 2 - 0.8;
    if (random() < 0.75) addSign("wide", lot, between(-edge * 0.5, edge * 0.5), between(7.4, 10.5), between(5.2, 8.2));
    if (h > 20 && random() < 0.55) addSign("wide", lot, between(-edge, edge) * 0.8, between(14.5, 18.5), between(6, 9.5));
    for (const side of [-1, 1]) {
      const roll = random();
      if (roll < 0.53) addSign("tall", lot, side * edge, between(8.5, 13), between(5, 8.5));
      else if (roll < 0.67) addSign("shaped", lot, side * edge, between(8, 11.5), between(2.8, 3.8));
    }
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
      const z = start.z - start.nx * middle, lot = { ...start, x: start.x + start.nz * middle, z, y: span(z, start.nx, w)[1] };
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
    const village = isVillage(block);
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
  } else if (island) {
    // The harbour is to the north, and roads lead up to the Peak through gaps in the south side
    const top = zs[4] + HALF;
    row({ x: 0, z: top, nx: 0, nz: -1 }, across + 40, 16, xs.filter((_, i) => place.link(i, 4, 0)).map((x): [number, number] => [-x - 12.5, -x + 12.5]).sort((a, b) => a[0] - b[0]));
    for (const side of [1, -1]) row({ x: side > 0 ? EDGE.minX : EDGE.maxX, z: (EDGE.minZ + top) / 2, nx: side, nz: 0 }, top - EDGE.minZ, 16, []);
    // The city carries on both ways, though nobody can drive there
    for (const side of [-1, 1]) for (let x = 232; x < 440; x += between(30, 40)) for (let z = EDGE.minZ + 14; z < 190; z += between(22, 30)) {
      const w = between(12, 18), d = between(12, 18), floors = Math.floor(between(8, random() < 0.3 ? 30 : 15)), style = pick(STYLES), color = pick(PALETTE[style]), y = high(z);
      for (const [dx, dz, nx, nz, long] of [[0, d / 2, 0, 1, w], [0, -d / 2, 0, -1, w], [w / 2, 0, 1, 0, d], [-w / 2, 0, -1, 0, d]]) facade(style, { x: side * x + dx, z: z + dz, nx, nz, y }, long, floors, 0, 0, color, false);
      concrete.push(cover(new THREE.BoxGeometry(w + 0.3, 1, d + 0.3).translate(side * x, y + floors * FLOOR + 0.4, z), 0x8f8a80));
    }
  } else {
    row({ x: 0, z: -HALF, nx: 0, nz: 1 }, 183, 16, [[-HALF - 5, HALF + 5]]);
    row({ x: 0, z: 132 + HALF, nx: 0, nz: -1 }, 223, 16, []);
    row({ x: -84 - HALF, z: 66, nx: 1, nz: 0 }, 147, 16, []);
    row({ x: 84 + HALF, z: 66, nx: -1, nz: 0 }, 147, 16, []);
  }

  // Ground
  const asphalt = city({ map: scan("asphalt", "#3a3b3d"), normalMap: bumps("asphalt"), roughnessMap: bumps("asphalt"), roughness: 1.05 }, { wet: 1, aged: 0.55, packed: "scan" });
  const road = new THREE.Mesh(merge(place.surface.map((s) => {
    const g = new THREE.PlaneGeometry(s.maxX - s.minX + 1, s.maxZ - s.minZ + 1, 1, cuts(s.maxZ - s.minZ)).rotateX(-Math.PI / 2).translate((s.minX + s.maxX) / 2, 0, (s.minZ + s.maxZ) / 2);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 4.6, position.getZ(i) / 4.6);
    return drape(g);
  })), asphalt);
  const paving = city({ map: scan("paving", "#8b8883"), normalMap: bumps("paving"), roughnessMap: bumps("paving"), roughness: 1, vertexColors: true }, { wet: 0.6, aged: 0.5, packed: "scan" });
  const slab = (minX: number, maxX: number, minZ: number, maxZ: number) => drape(cover(new THREE.BoxGeometry(maxX - minX, 0.16, maxZ - minZ, 1, 1, cuts(maxZ - minZ)).translate((minX + maxX) / 2, 0.08, (minZ + maxZ) / 2), 0xffffff, 3));
  const pavements = blocks.map((b) => slab(b.minX, b.maxX, b.minZ, b.maxZ));
  /** The stretches of pavement between the roads that lead up from the top of the city. */
  const tops = island ? [[EDGE.minX - 24, EDGE.minX], [xs[0] + HALF, xs[3] - HALF], [xs[3] + HALF, EDGE.maxX + 24]] : [];
  if (island) {
    const top = zs[4] + HALF;
    pavements.push(slab(EDGE.minX - 24, EDGE.minX, EDGE.minZ, top), slab(EDGE.maxX, EDGE.maxX + 24, EDGE.minZ, top), slab(EDGE.minX - 24, EDGE.maxX + 24, EDGE.minZ - 9, EDGE.minZ), ...tops.map(([from, to]) => slab(from, to, top, top + 24)));
  } else if (!kowloon) pavements.push(slab(-116, 116, -32, -HALF), slab(-116, -91.5, -HALF, 139.5), slab(91.5, 116, -HALF, 139.5), slab(-116, 116, 139.5, 164));
  else pavements.push(slab(EDGE.minX - 30, EDGE.maxX + 30, EDGE.minZ - 24, EDGE.minZ), slab(EDGE.minX - 24, EDGE.minX, EDGE.minZ, EDGE.maxZ), slab(EDGE.maxX, EDGE.maxX + 24, EDGE.minZ, EDGE.maxZ), slab(EDGE.minX - 24, EDGE.maxX + 24, EDGE.maxZ, EDGE.maxZ + 9));
  const footpaths = new THREE.Mesh(pack(merge(pavements)), paving);
  // The ground is mostly hidden, so it is drawn after everything standing on it
  road.renderOrder = footpaths.renderOrder = 1;
  root.add(road, footpaths);

  /** One square of the picture of things set into the ground, lying flat. */
  const fitting = (n: number, w: number, d: number, x: number, z: number, y = 0.012, turn = 0) => details.push(crop(new THREE.PlaneGeometry(w, d), n / 4 + 0.001, 0, 0.248, 1).rotateX(-Math.PI / 2).rotateY(turn).translate(x, y, z));
  /** Kerbstones, with dirt gathered in the gutter below them. */
  const kerbstones = (x0: number, z0: number, x1: number, z1: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0), alongX = z0 === z1;
    const pieces = alongX ? 1 : cuts(long);
    concrete.push(cover(drape(new THREE.BoxGeometry(alongX ? long : 0.2, 0.18, alongX ? 0.2 : long, 1, 1, pieces).translate((x0 + x1) / 2, 0.092, (z0 + z1) / 2)), 0xb4afa3, 2.5));
    shadows.push(new THREE.PlaneGeometry(alongX ? long : 1.5, alongX ? 1.5 : long, 1, pieces).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.008, (z0 + z1) / 2));
  };
  const railing = (x: number, z: number, length: number, alongX: boolean) => {
    const at = (along: number) => [x + (alongX ? along : 0), z + (alongX ? 0 : along)] as const;
    const steel = 0x8d9694, bars: THREE.BufferGeometry[] = [];
    for (const y of [0.32, 1.1]) bars.push(box(alongX ? length : 0.05, 0.05, alongX ? 0.05 : length, x, y + 0.12, z, steel));
    for (let along = -length / 2; along <= length / 2 + 0.01; along += length / 3) bars.push(tube(0.038, 1.2, at(along)[0], 0.75, at(along)[1], steel, 8));
    for (let along = -length / 2 + 0.17; along < length / 2; along += 0.17) bars.push(box(0.018, 0.78, 0.018, at(along)[0], 0.83, at(along)[1], steel));
    props.push(...stand(z, bars));
  };
  for (const b of blocks) {
    kerbstones(b.minX, b.minZ + 0.08, b.maxX, b.minZ + 0.08);
    kerbstones(b.minX, b.maxZ - 0.08, b.maxX, b.maxZ - 0.08);
    kerbstones(b.minX + 0.08, b.minZ, b.minX + 0.08, b.maxZ);
    kerbstones(b.maxX - 0.08, b.minZ, b.maxX - 0.08, b.maxZ);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx > 0 ? b.maxX : b.minX, z = sz > 0 ? b.maxZ : b.minZ;
      railing(x - sx * 5.6, z - sz * 0.42, 4.6, true);
      railing(x - sx * 0.42, z - sz * 5.6, 4.6, false);
      fitting(2, 1.6, 0.8, x - sx * 2, z - sz * 0.62, 0.166);
      fitting(2, 0.8, 1.6, x - sx * 0.62, z - sz * 2, 0.166);
      // An orange litter bin
      const [bx, bz] = [x - sx * 9.2, z - sz * 0.75];
      props.push(...stand(bz, [tube(0.24, 0.72, bx, 0.52, bz, 0xb8571c, 16, 0.27), ball(0.27, bx, 0.9, bz, 0xb8571c, 8), box(0.3, 0.12, 0.56, bx, 0.92, bz, 0x15110e)]));
      shadows.push(shadow(1, 1, bx, bz, 0.18));
    }
  }
  if (kowloon) {
    kerbstones(EDGE.minX, EDGE.minZ - 0.08, EDGE.maxX, EDGE.minZ - 0.08);
    kerbstones(EDGE.minX, EDGE.maxZ + 0.08, EDGE.maxX, EDGE.maxZ + 0.08);
    kerbstones(EDGE.minX - 0.08, EDGE.minZ, EDGE.minX - 0.08, EDGE.maxZ);
    kerbstones(EDGE.maxX + 0.08, EDGE.minZ, EDGE.maxX + 0.08, EDGE.maxZ);
  }
  if (island) {
    const top = zs[4] + HALF;
    kerbstones(EDGE.minX, EDGE.minZ - 0.08, EDGE.maxX, EDGE.minZ - 0.08);
    for (const x of [EDGE.minX - 0.08, EDGE.maxX + 0.08]) kerbstones(x, EDGE.minZ, x, top);
    for (const [from, to] of tops) kerbstones(Math.max(from, EDGE.minX), top + 0.08, Math.min(to, EDGE.maxX), top + 0.08);
  }
  // Road markings
  const marks: THREE.BufferGeometry[] = [];
  const mark = (w: number, d: number, x: number, z: number, color = 0xd4d2c9) => marks.push(paint(drape(new THREE.PlaneGeometry(w, d, 1, cuts(d)).rotateX(-Math.PI / 2).translate(x, 0.015, z)), color));
  const texts: THREE.BufferGeometry[] = [];
  const looks: THREE.BufferGeometry[] = [];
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
    for (const out of [-0.13, 0.13]) line(to - from, 0.12, (from + to) / 2, out);
    for (let along = from + between(2, 9); along < to; along += between(14, 30)) {
      const [x, z] = at(along, pick([-4.6, -2.1, 2.1, 4.6]) + between(-0.3, 0.3));
      if (random() < 0.45) fitting(0, 0.76, 0.76, x, z, 0.014, random() * 6);
      else { const [a, b] = [between(1.6, 5.5), between(0.8, 2)]; fitting(3, d.x ? a : b, d.x ? b : a, x, z, 0.01); }
    }
    for (let along = from + 6; along < to; along += 17) for (const out of [-1, 1]) {
      const [x, z] = at(along, out * (HALF - 0.36));
      fitting(1, 0.62, 0.62, x, z, 0.014, d.x ? 0 : Math.PI / 2);
    }
    for (let along = from + 2; along < to; along += place.isFastRoad(road) ? 9 : 5) for (const out of [-3.9, 3.9]) line(2, 0.11, along, out);
    // Each end has a stop line, a pair of signals and a warning, for the traffic arriving there
    ends.forEach(([i, j], end) => {
      if (!place.lights[i][j]) return;
      const along = end ? to : from, out = end ? 1 : -1;
      line(0.35, HALF - 0.3, along + out * 0.6, (out * HALF) / 2);
      const [x, z] = at(along + out * 1.2, out * (HALF + 0.6));
      const dir = end ? road.dir : road.dir + 2;
      posts.push({ x, z, i, j, dir });
      for (const kerb of [-1, 1]) {
        const [lx, lz] = at(along + out * 1.38, kerb * (HALF - 1.1));
        looks.push(new THREE.PlaneGeometry(1.7, 0.85).rotateX(-Math.PI / 2).rotateY(Math.atan2(side.x * -kerb, side.z * -kerb) + Math.PI).translate(lx, 0.016, lz));
      }
      const [tx, tz] = at(along - out * 12, out * 2.1);
      texts.push(new THREE.PlaneGeometry(2.4, 4.8).rotateX(-Math.PI / 2).rotateY(headingOf(dir) + Math.PI).translate(tx, 0.018, tz));
    });
  }
  root.add(
    new THREE.Mesh(merge(marks), city({ vertexColors: true, roughness: 0.7 }, { wet: 0.32, worn: 0.21 })),
    new THREE.Mesh(merge(texts.map(drape)), city({ map: roadText("慢", "SLOW"), alphaTest: 0.5, roughness: 0.7 }, { wet: 0.32, worn: 0.24 })),
    new THREE.Mesh(merge(looks.map(drape)), city({ map: lookText(), alphaTest: 0.5, roughness: 0.7 }, { wet: 0.5, worn: 0.26 })),
    new THREE.Mesh(merge(boxes.map(drape)), city({ map: yellowBox(), alphaTest: 0.4, roughness: 0.7 }, { wet: 0.5, worn: 0.32 })),
    new THREE.Mesh(merge(details.map(drape)), city({ map: fittings(), alphaTest: 0.5, roughness: 0.95 }, { wet: 0.7 })),
  );
  // Traffic lights
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial(), posts.length * 2);
  lamps.frustumCulled = false;
  const seat = new THREE.Matrix4();
  posts.forEach(({ x, z, dir }, n) => {
    const heading = (dir * Math.PI) / 2;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const turned = (g: THREE.BufferGeometry, color: number) => props.push(paint(g.rotateY(heading + Math.PI).translate(x, high(z), z), color));
    turned(new THREE.CylinderGeometry(0.055, 0.055, 3.4, 10).translate(0, 1.75, -0.1), 0x9aa09e);
    turned(new THREE.BoxGeometry(0.5, 1.14, 0.03).translate(0, 3, 0), 0xc9c9c4);
    turned(new THREE.BoxGeometry(0.52, 1.16, 0.02).translate(0, 3, -0.02), 0x1c1e1f);
    turned(new THREE.BoxGeometry(0.46, 1.1, 0.04).translate(0, 3, 0.004), 0x0d0e0f);
    turned(new THREE.BoxGeometry(0.3, 0.92, 0.17).translate(0, 3, 0.09), 0x141516);
    // A yellow box with a button for people crossing
    turned(new THREE.BoxGeometry(0.13, 0.24, 0.12).translate(0, 1.2, 0), 0xb8902c);
    for (const y of [3.3, 3, 2.7]) turned(new THREE.CylinderGeometry(0.125, 0.125, 0.2, 14, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.25), 0x101112);
    turned(new THREE.SphereGeometry(0.1, 10, 7).translate(0, 3, 0.15), 0x241a08);
    shadows.push(shadow(0.7, 0.7, x, z, 0.18));
    [3.3, 2.7].forEach((y, k) => lamps.setMatrixAt(n * 2 + k, seat.makeTranslation(x - fx * 0.15, high(z) + y, z - fz * 0.15)));
  });
  let frames = 0;
  const shown = new Int8Array(posts.length).fill(-1);
  const colors = { red: new THREE.Color(6, 0.42, 0.24), green: new THREE.Color(0.3, 5, 2.2), off: new THREE.Color(0.05, 0.05, 0.05) };
  // A soft glow in front of whichever is lit, so signals stand out from the shops behind them
  const halo = new THREE.Points(new THREE.BufferGeometry(), shine(new THREE.PointsMaterial({ map: mats.glow, size: 1.5, vertexColors: true })));
  const [haloAt, haloTint] = [0, 1].map(() => new THREE.BufferAttribute(new Float32Array(posts.length * 3), 3));
  halo.geometry.setAttribute("position", haloAt).setAttribute("color", haloTint);
  halo.frustumCulled = false;
  root.add(lamps, halo);

  // Street lamps
  const lampAt = (x: number, z: number, nx: number, nz: number) => {
    shadows.push(shadow(0.9, 0.9, x, z, 0.18));
    props.push(...stand(z, [tube(0.1, 8, x, 4, z, 0x7d8482, 10, 0.055), tube(0.15, 0.9, x, 0.6, z, 0x747b79, 10, 0.13), box(Math.abs(nx) * 2.2 + 0.08, 0.08, Math.abs(nz) * 2.2 + 0.08, x + nx, 8, z + nz, 0x6c7274)]));
    lit.push(...stand(z, [box(0.35 + Math.abs(nx) * 0.5, 0.09, 0.35 + Math.abs(nz) * 0.5, x + nx * 2, 7.92, z + nz * 2, new THREE.Color(2.6, 1.75, 0.85))]));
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

  let woods: THREE.InstancedMesh[] = [];
  if (kowloon) buildHarbour(EDGE.maxZ, 1, stops[7].x);
  else if (island) {
    buildHarbour(EDGE.minZ, -1, stops[1].x);
    woods = buildIsland(root, place, { props, lit, concrete, shadows }, drape, lampAt);
  } else woods = buildHills(root, place, { props, lit, concrete, shadows });

  const landmarks = buildLandmarks(root, place, { props, lit, rooms, shadows });

  /** Which side of which block something belongs to, and whether it is up among the roofs. */
  const areaOf = ({ x, y, z }: THREE.Vector3) => {
    const b = blocks.findIndex((b) => x > b.minX - HALF && x < b.maxX + HALF && z > b.minZ - HALF && z < b.maxZ + HALF);
    if (b < 0) return `${Math.floor(x / 60)} ${Math.floor(z / 60)}`;
    const { minX, maxX, minZ, maxZ } = blocks[b], sides = [x - minX, maxX - x, z - minZ, maxZ - z];
    return `${b} ${sides.indexOf(Math.min(...sides))} ${y - high(z) > LOWEST}`;
  };
  const parted: THREE.Mesh[] = [];
  const divide = (parts: THREE.BufferGeometry[], material: THREE.Material) => parted.push(...spread(parts, material, areaOf));
  for (const style of STYLES) {
    const facing = scan(`walls-${style}-facing`, "rgb(128,128,255)", { color: false });
    const material = city({
      map: scan(`walls-${style}`, "#c9c6be"), normalMap: facing, roughnessMap: facing, emissiveMap: scan(`walls-${style}-glow`, "#000"), emissive: 0xffffff, emissiveIntensity: 0.6, vertexColors: true,
    }, { aged: 0.3, packed: "front" });
    divide(walls[style], material);
  }
  const inside = scan("shops", "#8a7c66"), { map, glow } = shopNames();
  divide(rooms, new THREE.MeshBasicMaterial({ map: inside, vertexColors: true }));
  divide(signs, signMaterial);
  divide(props, mats.fixed);
  divide(concrete, mats.concrete);
  const extents = parted.map((mesh) => {
    mesh.frustumCulled = false;
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox!;
  });
  for (const patch of woods) {
    patch.frustumCulled = false;
    patch.computeBoundingBox();
    parted.push(patch);
    extents.push(patch.boundingBox!);
  }
  root.add(
    ...parted.filter((mesh) => !mesh.parent),
    new THREE.Mesh(merge(names), city({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.62, vertexColors: true, roughness: 0.45 })),
    new THREE.Mesh(merge(lit), mats.lit), new THREE.Mesh(merge(shadows.map(drape)), mats.shadow),
  );
  if (shutters.length) root.add(new THREE.Mesh(merge(shutters), city({ map: inside, emissiveMap: inside, emissive: 0xffffff, emissiveIntensity: 0.05, vertexColors: true, roughness: 0.6 }, { aged: 0.3 })));
  lights.texture.needsUpdate = true;

  /** Water beyond a promenade, with towers on the far side. The railing leaves a gap for whatever is built out over it. */
  function buildHarbour(quay: number, out: number, gate: number) {
    const water = new THREE.Mesh(cover(new THREE.PlaneGeometry(1000, 300).rotateX(-Math.PI / 2).translate(0, -1.4, quay + out * 157), 0x0e1a22, 11), waves());
    const far = new THREE.Mesh(new THREE.PlaneGeometry(760, 150), distant(new THREE.MeshBasicMaterial({ map: skyline(), alphaTest: 0.5 })));
    far.position.set(0, 72, quay + out * 290);
    far.rotation.y = out > 0 ? Math.PI : 0;
    root.add(water, far);
    for (let x = EDGE.minX - 20; x < EDGE.maxX + 20; x += 2.4) {
      if (Math.abs(x - gate) < 9) continue;
      props.push(tube(0.05, 1.1, x, 0.7, quay + out * 8.6, 0x9aa7a4, 5));
      if (Math.round(x / 2.4) % 6 === 0) {
        props.push(tube(0.07, 4, x, 2, quay + out * 7.8, 0x2c3a3a));
        lit.push(ball(0.24, x, 4.1, quay + out * 7.8, new THREE.Color(1.3, 1.15, 0.8)));
        lights.add(x, quay + out * 6.5, 10, "#ffd9a0", 0.4);
      }
    }
    for (const y of [0.7, 1.2]) for (const [from, to] of [[EDGE.minX - 20, gate - 9], [gate + 9, EDGE.maxX + 20]]) props.push(box(to - from, 0.06, 0.06, (from + to) / 2, y, quay + out * 8.6, 0x9aa7a4));
  }

  /** The buildings of each block, which close it off up to the height of the lowest. A landmark with no building leaves a gap, which splits the block in two. Walls have no backs, so neither half hides anything from someone who could look in through the gap. */
  const solids = blocks.flatMap((b): Solid[] => {
    const spare = PAVEMENT + 1.5, x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
    const gaps = (["n", "s", "e", "w"] as const).filter((side) => gapsFor(b, side).length);
    const whole = new THREE.Box3(new THREE.Vector3(b.minX + spare, -1, b.minZ + spare), new THREE.Vector3(b.maxX - spare, high(b.minZ) + (isVillage(b) ? SHOP + 3 * FLOOR : LOWEST), b.maxZ - spare));
    if (!gaps.length) return [{ box: whole }];
    if (gaps.length > 1) return [];
    const [first, second] = [whole.clone(), whole.clone()];
    if (NORMALS[gaps[0]][0]) {
      [first.max.z, second.min.z] = [z - 11, z + 11];
      return [{ box: first, from: (_, at) => at < z - 11 }, { box: second, from: (_, at) => at > z + 11 }];
    }
    [first.max.x, second.min.x] = [x - 11, x + 11];
    return [{ box: first, from: (at) => at < x - 11 }, { box: second, from: (at) => at > x + 11 }];
  });

  return {
    landmarks,
    solids,
    /** Frees everything that belongs only to this place. */
    dispose() {
      root.removeFromParent();
      root.traverse((object) => {
        if (object instanceof THREE.Points) {
          object.geometry.dispose();
          object.material.dispose();
        }
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        if (object instanceof THREE.InstancedMesh) object.dispose();
        const material = object.material as THREE.MeshStandardMaterial;
        if (isShared(material) || isSign(material)) return;
        for (const map of [material.map, material.emissiveMap]) if (!map?.userData.shared) map?.dispose();
        retired.add(material);
      });
    },
    update(time: number, sight: Sight) {
      if (++frames === 3) {
        for (const material of retired) material.dispose();
        retired.clear();
      }
      parted.forEach((mesh, n) => { mesh.visible = sight.sees(extents[n]); });
      let changed = false;
      posts.forEach(({ i, j, dir }, n) => {
        const green = Number(greenAt(place, i, j, dir, time));
        if (shown[n] === green) return;
        shown[n] = green;
        lamps.setColorAt(n * 2, green ? colors.off : colors.red);
        lamps.setColorAt(n * 2 + 1, green ? colors.green : colors.off);
        const { x, z } = posts[n], heading = (dir * Math.PI) / 2, tint = green ? colors.green : colors.red;
        haloAt.setXYZ(n, x - Math.sin(heading) * 0.4, high(z) + (green ? 2.7 : 3.3), z - Math.cos(heading) * 0.4);
        haloTint.setXYZ(n, tint.r * 0.13, tint.g * 0.13, tint.b * 0.13);
        changed = true;
      });
      if (changed && lamps.instanceColor) lamps.instanceColor.needsUpdate = haloAt.needsUpdate = haloTint.needsUpdate = true;
    },
  };
}
