/** What only Hong Kong Island has: tram tracks and the wires over them, and the road up through the woods to the Peak. */
import * as THREE from "three";
import { forest, land, type Tree } from "./hills.ts";
import { box, city, cover, merge, paint, shadow, tube } from "./materials.ts";
import { DIRS, HALF, leftOf, seeded, type Place } from "./plan.ts";
import { tramLine } from "./traffic.ts";

type Parts = THREE.BufferGeometry[];
const { smoothstep } = THREE.MathUtils;

/** Half the distance between the rails, and how high the wire is. */
const GAUGE = 0.535;
const WIRE = 5.62;
const POLE = 0x2f5a46;

export function buildIsland(
  root: THREE.Group, place: Place, { props, lit, concrete, shadows }: Record<"props" | "lit" | "concrete" | "shadows", Parts>,
  drape: (g: THREE.BufferGeometry) => THREE.BufferGeometry, lampAt: (x: number, z: number, nx: number, nz: number) => void,
) {
  const random = seeded(64), { high, xs, zs, edge } = place, top = zs[4] + HALF;
  const isBlock = (x: number, z: number) => place.blocks.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);

  // Tracks, set in a strip of concrete. Trams keep to the level streets
  const line = tramLine(place);
  /** A flat band that keeps this far to the left of the line all the way round. */
  function band(off: number, wide: number, y: number, color: THREE.ColorRepresentation) {
    const at: number[] = [], index: number[] = [];
    line.forEach(({ x, z, heading }, n) => {
      for (const out of [off + wide / 2, off - wide / 2]) at.push(x + Math.cos(heading) * out, y, z - Math.sin(heading) * out);
      const a = n * 2, b = ((n + 1) % line.length) * 2;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    });
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(at.map((_, i) => Number(i % 3 === 1)), 3));
    return paint(g, color);
  }
  root.add(
    new THREE.Mesh(band(0, 1.86, 0.013, 0x4d4b47), city({ vertexColors: true, roughness: 0.9 }, { wet: 0.9, aged: 0.6 })),
    new THREE.Mesh(merge([-1, 1].flatMap((side) => [band(side * (GAUGE - 0.06), 0.05, 0.021, 0x0c0c0c), band(side * GAUGE, 0.075, 0.022, 0x7d8286)])), city({ vertexColors: true, roughness: 0.62, metalness: 0.35 }, { wet: 0.3 })),
  );

  // Wires follow the tracks, held up by others strung between poles
  const wire = (a: { x: number; z: number }, b: { x: number; z: number }, y: number, thick = 0.018) => {
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    if (long > 0.01) props.push(box(thick, thick, long, 0, y, 0, 0x0e0f10).rotateY(Math.atan2(b.x - a.x, b.z - a.z)).translate((a.x + b.x) / 2, 0, (a.z + b.z) / 2));
  };
  line.forEach((at, n) => wire(at, line[(n + 1) % line.length], WIRE));
  for (const road of place.roads.filter(({ j, dir }) => dir === 1 && j < 2)) {
    // By the harbour, only the ends of the road have tracks
    if (road.j === 0 && road.i % 3) continue;
    for (let along = 17; along < place.lengthOf(road) - 14; along += 25) {
      const x = xs[road.i] + along, z = zs[road.j], north = z - HALF - 0.4, south = z + HALF + 0.4;
      if (place.stops.some((s) => Math.abs(s.x - x) < 3 && Math.abs(s.z - z) < 9)) continue;
      for (const [at, inward] of [[north, 1], [south, -1]]) {
        props.push(tube(0.1, 6.9, x, 3.45, at, POLE, 9, 0.075), tube(0.16, 0.7, x, 0.5, at, 0x2a4f3e, 9, 0.13), box(0.05, 0.05, 1.5, x, 6.5, at + inward * 0.75, POLE));
        shadows.push(shadow(0.9, 0.9, x, at, 0.18));
      }
      wire({ x, z: north }, { x, z: south }, 6.2, 0.022);
      for (const out of [-2.2, 2.2]) props.push(box(0.02, 6.2 - WIRE, 0.02, x, (6.2 + WIRE) / 2, z + out, 0x0e0f10));
    }
  }

  // The wooded hillside. It falls away below the road along the top, so that the whole city shows from there
  const isView = (x: number, z: number) => x > xs[0] && x < xs[3] && z < zs[5];
  function height(x: number, z: number) {
    const { distance } = place.kerb(x, z);
    // Kept just under roads and pavements, which are laid on top
    if (distance > -1 || (z > top && isBlock(x, z))) return high(z) - 0.7;
    const rough = 0.6 + 0.25 * Math.sin(x * 0.019 + 0.7) * Math.cos(z * 0.021) + 0.15 * Math.sin(x * 0.051 - z * 0.043);
    const wild = isView(x, z) ? smoothstep(-distance, 4, 44) * -17 : smoothstep(-distance, 7, 170) * (52 + 30 * smoothstep(z, 520, 760));
    // Behind the city, it stays level for the buildings
    return high(z) - 0.12 + rough * wild * smoothstep(z, top + 20, top + 90);
  }
  // In larger squares further from the roads, and smaller ones where a slope starts and ends, so that it curves
  const across: number[] = [], down: number[] = [];
  for (let x = -550; x <= 550; x += Math.abs(x + 5) < 200 ? 10 : 25) across.push(x);
  for (let z = edge.minZ - 6; z < 860; z += place.slopes!.some(({ from, to }) => Math.abs(z - from - 4) < 8 || Math.abs(z - to + 4) < 8) ? 2.5 : z > 480 ? 25 : 10) down.push(z);
  root.add(land(random, across, down, height, (corners) => corners.every(({ x, z }) => x > edge.minX - 20 && x < edge.maxX + 20 && z < top)));

  // The road up has a path and a stone wall on either side
  const PIECE = 2, laid = new Set<string>();
  for (const road of place.roads.filter(({ j, dir }) => j > 4 || (j === 4 && dir === 0))) {
    const d = DIRS[road.dir], side = leftOf(road.dir), long = place.lengthOf(road);
    const at = (along: number, out: number) => [xs[road.i] + d.x * along + side.x * out, zs[road.j] + d.z * along + side.z * out] as const;
    /** A length of something beside the road, unless it would be in another road or a block, or this far down the map. */
    const piece = (along: number, out: number, wide: number, tall: number, y: number, color: number, clear: number, size: number, from: number) => {
      const [x, z] = at(along, out), key = `${Math.round(x)},${Math.round(z)},${tall}`;
      if (z < from || place.kerb(x, z).distance > -clear || isBlock(x, z) || laid.has(key)) return;
      laid.add(key);
      concrete.push(drape(cover(new THREE.BoxGeometry(d.x ? PIECE + 0.02 : wide, tall, d.x ? wide : PIECE + 0.02).translate(x, y, z), color, size)));
    };
    for (let along = -HALF - 3; along < long + HALF + 3; along += PIECE) for (const kerb of [-1, 1]) {
      piece(along, kerb * (HALF + 1.25), 2.5, 0.5, -0.09, 0xa9a498, 1.1, 3, top + 25);
      piece(along, kerb * (HALF + 0.1), 0.2, 0.18, 0.092, 0xb4afa3, 0.05, 2.5, top + 1);
      piece(along, kerb * (HALF + 2.7), 0.42, 1.5, 0.28, 0x8f8b7e, 2.5, 2.2, top + 25);
    }
    for (let along = 26; along < long - 14; along += 34) {
      const [x, z] = at(along, HALF + 0.5);
      if (z > top + 22 && !place.stops.some((s) => Math.hypot(s.x - x, s.z - z) < 12) && !isBlock(x, z)) lampAt(x, z, -side.x, -side.z);
    }
  }

  // Woods, but none that would block the view
  const trees: Tree[] = [];
  for (let n = 0; n < 5200; n++) {
    const x = -480 + random() * 960, z = top + 26 + random() * 520, away = -place.kerb(x, z).distance, view = isView(x, z);
    if (away < 6 || isBlock(x, z) || (z < top + 50 && Math.abs(x) > 180) || (view && z > zs[5] - 58) || random() > 1.12 - smoothstep(away, 40, 300)) continue;
    trees.push({ x, y: height(x, z), z, size: view ? 0.6 + random() * 0.4 : 0.75 + random() * 0.85 });
  }
  // Behind the houses at the top
  for (const b of place.blocks) if (b.j > 4) for (let n = 0; n < 10; n++) {
    const z = b.maxZ - 24 + random() * 5;
    trees.push({ x: b.minX + 22 + random() * (b.maxX - b.minX - 44), y: high(z), z, size: 0.5 + random() * 0.4 });
  }
  for (const { x, y, z, size } of trees.slice(0, 900)) shadows.push(shadow(3 * size, 3 * size, x, z, y - high(z) + 0.1));
  const woods = forest(root, trees, 210);

  // Coin telescopes along the wall, looking out over the harbour
  for (const x of [-120, -104, -66, -40, -24]) {
    const z = zs[5] - HALF - 1.9, y = high(z) + 0.16;
    props.push(tube(0.09, 1.2, x, y + 0.6, z, 0x3a4a52, 10, 0.07), paint(new THREE.CylinderGeometry(0.1, 0.13, 0.62, 12).rotateX(Math.PI / 2 + 0.12).translate(x, y + 1.32, z), 0x8d9aa2), box(0.2, 0.26, 0.2, x, y + 1.05, z, 0x3a4a52));
    lit.push(box(0.07, 0.04, 0.01, x, y + 1.08, z + 0.105, new THREE.Color(0.3, 1.2, 0.5)));
  }
  return woods;
}
