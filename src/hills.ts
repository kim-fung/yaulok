import * as THREE from "three";
import { box, city, cover, lights, mats, merge, paint, shadow, tube, waves } from "./materials.ts";
import { DIRS, HALF, clamp, leftOf, seeded, type Place } from "./plan.ts";
import { bumps, scan } from "./scans.ts";
import { HK_FONT, canvasTexture } from "./textures.ts";

const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** How far the tunnel's walls and roof are from the middle of the road. */
const WALL = 9.4;
const ROOF = 7.2;

/** Grassy ground, with a corner wherever these lines cross. Squares can be left out. */
export function land(random: () => number, xs: number[], zs: number[], height: (x: number, z: number) => number, without: (corners: THREE.Vector3[]) => boolean = () => false) {
  const at: THREE.Vector3[] = [], colors: number[] = [], index: number[] = [], wide = xs.length;
  const low = new THREE.Color(0x8cb878), high = new THREE.Color(0xa4c084), bare = new THREE.Color(0xb0b48c), shade = new THREE.Color();
  for (const z of zs) for (const x of xs) {
    const h = height(x, z);
    at.push(new THREE.Vector3(x, h, z));
    shade.copy(low).lerp(high, clamp(h / 60, 0, 1)).lerp(bare, h > 45 || h < -1 ? 0.6 : 0.15 * random());
    colors.push(shade.r, shade.g, shade.b);
  }
  for (let b = 0; b < zs.length - 1; b++) for (let a = 0; a < wide - 1; a++) {
    const n = b * wide + a;
    if (!without([n, n + 1, n + wide, n + wide + 1].map((c) => at[c]))) index.push(n, n + wide, n + 1, n + 1, n + wide, n + wide + 1);
  }
  const ground = new THREE.BufferGeometry().setFromPoints(at).setIndex(index);
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.setAttribute("uv", new THREE.Float32BufferAttribute(at.flatMap(({ x, z }) => [x / 6, z / 6]), 2));
  ground.computeVertexNormals();
  return new THREE.Mesh(ground, city({ vertexColors: true, map: scan("grass", "#566038"), normalMap: bumps("grass"), roughnessMap: bumps("grass"), roughness: 1.1 }, { aged: 0.7, packed: "scan" }));
}

export interface Tree { x: number; y: number; z: number; size: number }
/** Each tree is a photograph on three crossed cards, lit from above like the ground around it. They can be split into square patches, so that those out of sight aren't drawn. */
export function forest(root: THREE.Group, trees: Tree[], patchSize = Infinity) {
  const cards = [0, 1, 2, 3].map((view) => merge([0, 1, 2, 3, 4, 5].map((n) => {
    const g = paint(new THREE.PlaneGeometry(5.2, 5.2).translate(0, 2.55, 0).rotateY((n * Math.PI) / 3 + 0.3), 0xffffff, true), { uv, normal } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, ((view % 2) + uv.getX(i) * 0.99 + 0.005) / 2, 1 - (Math.floor(view / 2) + 0.995 - uv.getY(i) * 0.99) / 2);
      normal.setXYZ(i, normal.getX(i) * 0.12, 0.99, normal.getZ(i) * 0.12);
    }
    return g;
  })));
  const leaves = city({ map: scan("trees", "rgba(60,72,40,0)"), alphaTest: 0.35, alphaToCoverage: true, roughness: 0.9 }, { aged: 0.3, card: true });
  const seat = new THREE.Object3D(), tint = new THREE.Color();
  return cards.flatMap((card, view) => {
    // The lowest, widest tree does for bushes, so it is the rarest
    const mine = trees.filter((_, n) => [0, 1, 3, 0, 1, 3, 2][n % 7] === view), patches = new Map<string, (Tree & { n: number })[]>();
    mine.forEach((tree, n) => {
      const key = `${Math.floor(tree.x / patchSize)} ${Math.floor(tree.z / patchSize)}`;
      if (!patches.has(key)) patches.set(key, []);
      patches.get(key)!.push({ ...tree, n });
    });
    return [...patches.values()].map((patch) => {
      const woods = new THREE.InstancedMesh(card, leaves, patch.length);
      patch.forEach(({ x, y, z, size, n }, i) => {
        const wide = size * 1.75;
        seat.position.set(x, y - 0.25, z);
        seat.rotation.y = n * 2.4;
        seat.scale.set(wide, wide * (0.9 + (n % 5) * 0.08), wide);
        seat.updateMatrix();
        woods.setMatrixAt(i, seat.matrix);
        woods.setColorAt(i, tint.setHSL(0.235 + (n % 7) * 0.012, 0.32, 0.5 + (n % 5) * 0.05));
      });
      root.add(woods);
      return woods;
    });
  });
}

/** The country beyond the town: hills, a reservoir, the tunnel and the highway's fittings. */
export function buildHills(root: THREE.Group, place: Place, { props, lit, concrete, shadows }: Record<"props" | "lit" | "concrete" | "shadows", THREE.BufferGeometry[]>) {
  const random = seeded(88);
  const tunnel = place.tunnel!;
  const lake = (x: number, z: number) => Math.hypot((x - 205) / 150, (z + 262) / 118);

  function height(x: number, z: number) {
    if (place.blocks.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)) return -0.12;
    const away = Math.max(0, -place.kerb(x, z).distance);
    const rough = 0.55 + 0.25 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) + 0.2 * Math.sin(x * 0.047 - z * 0.039);
    let h = smooth(14, 150, away) * 78 * rough;
    // The ridge that the tunnel goes through
    const ridge = smooth(170, 60, Math.abs(z - (tunnel.from + tunnel.to) / 2)) * smooth(240, 40, Math.abs(x)) * 58;
    const deep = Math.min(tunnel.from - z, z - tunnel.to);
    // Over the tunnel it starts hidden behind the walls around each mouth, which are 19 m high
    if (deep > 0 && Math.abs(x) < 22) return Math.max(14, ridge * smooth(0, 75, deep));
    h += ridge * smooth(6, 45, away);
    h += smooth(260, 620, Math.hypot(x - 165, z + 345)) * 60 * rough * smooth(40, 280, away);
    const wet = smooth(1.12, 0.86, lake(x, z)) * smooth(6, 20, away);
    return h * (1 - wet) - 5 * wet - 0.12;
  }

  const minX = -560, minZ = -1300, step = 12, wide = 122, deep = 142;
  const lines = (from: number, count: number) => Array.from({ length: count + 1 }, (_, n) => from + n * step);
  const over = ({ x, z }: THREE.Vector3) => Math.abs(x) < 15 && z < tunnel.from + step && z > tunnel.to - step;
  // Leaves a hole where the ground would hang down into the tunnel, behind the walls around its mouths
  root.add(land(random, lines(minX, wide), lines(minZ, deep), height, (corners) => corners.some(over) && Math.min(...corners.map(({ y }) => y)) < ROOF + 2));
  root.add(new THREE.Mesh(cover(new THREE.PlaneGeometry(330, 262).rotateX(-Math.PI / 2).translate(205, -1.7, -262), 0x14242a, 11), waves()));

  // Tunnel
  const length = tunnel.from - tunnel.to, middle = (tunnel.from + tunnel.to) / 2;
  const tiles = canvasTexture(1024, 512, (ctx) => {
    const random = seeded(3);
    ctx.fillStyle = "#b9b4a4";
    ctx.fillRect(0, 0, 1024, 512);
    // Small tiles, no two quite alike, turning black with soot towards the top and the road
    for (let x = 0; x < 1024; x += 16) for (let y = 0; y < 512; y += 16) {
      const tone = 168 + random() * 26;
      ctx.fillStyle = y > 296 && y < 330 ? `rgb(${tone * 0.24} ${tone * 0.5} ${tone * 0.44})` : `rgb(${tone} ${tone * 0.98} ${tone * 0.9})`;
      ctx.fillRect(x + 1, y + 1, 14, 14);
    }
    const soot = ctx.createLinearGradient(0, 0, 0, 512);
    for (const [at, dark] of [[0, 0.75], [0.3, 0.2], [0.7, 0.1], [0.9, 0.42], [1, 0.8]]) soot.addColorStop(at, `rgba(20,17,14,${dark})`);
    ctx.fillStyle = soot;
    ctx.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 160; i++) {
      const y = random() * 200, h = 60 + random() * 240, g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "rgba(28,22,16,0.16)");
      g.addColorStop(1, "rgba(28,22,16,0)");
      ctx.fillStyle = g;
      ctx.fillRect(random() * 1024, y, 1 + random() * 7, h);
    }
  });
  tiles.repeat.set(length / 14, 1);
  const lining = city({ map: tiles, roughness: 0.42 });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, ROOF), lining);
    wall.position.set(side * WALL, ROOF / 2, middle);
    wall.rotation.y = -side * (Math.PI / 2);
    root.add(wall);
    concrete.push(cover(new THREE.BoxGeometry(WALL - HALF, 0.3, length).translate(side * (WALL + HALF) / 2, 0.15, middle), 0x8a857a));
    // Cables, a handrail and a water main run the whole way
    for (const [y, r] of [[5.3, 0.05], [5.45, 0.035], [5.6, 0.05]]) props.push(paint(new THREE.CylinderGeometry(r, r, length, 6).rotateX(Math.PI / 2).translate(side * (WALL - 0.16), y, middle), 0x25262a));
    props.push(box(0.3, 0.05, length, side * (WALL - 0.16), 5.2, middle, 0x54585a), box(0.05, 0.05, length, side * (WALL - 0.14), 1.3, middle, 0x8c9294), paint(new THREE.CylinderGeometry(0.11, 0.11, length, 10).rotateX(Math.PI / 2).translate(side * (WALL - 0.18), 4.5, middle), 0x7c2018));
    for (let z = tunnel.from - 10; z > tunnel.to; z -= 24) {
      props.push(box(0.22, 1.1, 0.8, side * (WALL - 0.12), 1.5, z, 0xa82018), box(0.02, 0.9, 0.62, side * (WALL - 0.24), 1.5, z, 0xc8c8c0));
      lit.push(box(0.08, 0.32, 0.8, side * (WALL - 0.1), 3.1, z - 8, new THREE.Color(0.1, 0.75, 0.34)), box(0.09, 0.1, 0.4, side * (WALL - 0.1), 3.1, z - 8, new THREE.Color(0.9, 1, 0.9)));
    }
  }
  concrete.push(cover(new THREE.BoxGeometry(WALL * 2, 0.4, length).translate(0, ROOF + 0.2, middle), 0x68645c));
  // Jet fans hang from the roof
  for (let z = tunnel.from - 30; z > tunnel.to; z -= 48) for (const x of [-1.2, 1.2]) props.push(paint(new THREE.CylinderGeometry(0.55, 0.55, 3, 16, 1, true).rotateX(Math.PI / 2).translate(x, ROOF - 0.75, z), 0x6e7476), paint(new THREE.CylinderGeometry(0.5, 0.5, 2.6, 16).rotateX(Math.PI / 2).translate(x, ROOF - 0.75, z), 0x101010));
  for (let z = tunnel.from - 4; z > tunnel.to; z -= 6) {
    for (const x of [-4.5, 4.5]) { lit.push(box(0.22, 0.05, 2.6, x, ROOF - 0.12, z, new THREE.Color(3, 2.1, 1.1))); props.push(box(0.36, 0.1, 2.8, x, ROOF - 0.04, z, 0x3a3c3e)); }
    lights.add(0, z, 13, "#ffb45e", 0.3);
  }
  for (const [z, face] of [[tunnel.from, 1], [tunnel.to, -1]]) {
    // Paving in front of the walls, where the ground is left out
    for (const side of [-1, 1]) concrete.push(cover(new THREE.BoxGeometry(34, 19, 1.4).translate(side * (WALL + 17), 9.4, z), 0xb0aa9c, 6), cover(new THREE.BoxGeometry(30, 0.2, 24).translate(side * (HALF + 15), -0.06, z + face * 11), 0x8a857a));
    concrete.push(cover(new THREE.BoxGeometry(WALL * 2 + 0.2, 19 - ROOF, 1.4).translate(0, ROOF + (19 - ROOF) / 2, z), 0xb0aa9c, 6), cover(new THREE.BoxGeometry(WALL * 2 + 2, 0.6, 2.2).translate(0, ROOF + 0.3, z), 0xcfc8b8));
    for (let x = -24; x <= 24; x += 6) if (Math.abs(x) > WALL + 1) concrete.push(cover(new THREE.BoxGeometry(0.8, 18.6, 0.5).translate(x, 9.3, z + face * 0.9), 0xa09a8c, 6));
    concrete.push(cover(new THREE.BoxGeometry(52, 0.6, 2).translate(0, 19, z), 0xc4bdae));    const name = new THREE.MeshBasicMaterial({
      map: canvasTexture(1024, 160, (ctx) => {
        ctx.fillStyle = "#2c3a34";
        ctx.fillRect(0, 0, 1024, 160);
        ctx.fillStyle = "#e6dfc8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `bold 92px ${HK_FONT}`;
        ctx.fillText("獅嶺隧道", 330, 84);
        ctx.font = "bold 46px Arial, sans-serif";
        ctx.fillText("LION RIDGE TUNNEL", 760, 84);
      }),
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.2), name);
    sign.position.set(0, ROOF + 2.6, z + face * 0.75);
    sign.rotation.y = face > 0 ? 0 : Math.PI;
    root.add(sign);
  }

  // Barriers, lamps and trees along the highway
  const trees: Tree[] = [];
  for (const road of place.roads.filter(place.isFastRoad)) {
    const d = DIRS[road.dir], side = leftOf(road.dir), length = place.lengthOf(road);
    const at = (along: number, out: number) => [place.xs[road.i] + d.x * along + side.x * out, place.zs[road.j] + d.z * along + side.z * out] as const;
    let lamp = 0;
    for (let along = 13; along < length - 12; along += 6) for (const out of [-1, 1]) {
      const [x, z] = at(along, out * (HALF + 0.5));
      if (place.inTunnel(x, z, -6)) continue;
      const open = [...place.stops, ...place.spots].some((s) => Math.hypot(s.x - x, s.z - z) < 11);
      if (!open) props.push(box(d.x ? 6 : 0.1, 0.32, d.x ? 0.1 : 6, x, 0.75, z, 0x9aa0a2), box(0.12, 0.8, 0.12, x, 0.4, z, 0x70767a));
      if (out > 0 && ++lamp % 7 === 1) {
        const [hx, hz] = at(along, HALF - 1.6), [px, pz] = at(along, HALF + 1);
        props.push(tube(0.1, 9, px, 4.5, pz, 0x6c7274, 7, 0.06), box(d.x ? 0.09 : 2.7, 0.09, d.x ? 2.7 : 0.09, (px + hx) / 2, 9, (pz + hz) / 2, 0x6c7274));
        lit.push(box(0.6, 0.09, 0.6, hx, 8.92, hz, new THREE.Color(1.6, 1.05, 0.5)));
        lights.add(hx, hz, 19, "#ffa850", 0.4);
      }
    }
    for (let along = 8; along < length; along += 3.4) for (const out of [-1, 1]) {
      const [x, z] = at(along + random() * 3, out * (HALF + 6 + random() ** 1.6 * 46));
      const clear = -place.kerb(x, z).distance;
      if (clear < 5 || lake(x, z) < 1.1 || place.inTunnel(x, z, -14) || place.stops.some((s) => Math.hypot(s.x - x, s.z - z) < 25)) continue;
      trees.push({ x, y: height(x, z), z, size: 0.75 + random() * 0.9 });
    }
  }
  for (const b of place.blocks) if (b.j < 2) for (let n = 0; n < 16; n++) trees.push({ x: b.minX + 20 + random() * (b.maxX - b.minX - 40), y: 0, z: b.minZ + 20 + random() * (b.maxZ - b.minZ - 40), size: 0.6 + random() * 0.5 });
  // Woods on the slopes, further from the road
  for (let n = 0; n < 5200; n++) {
    const x = -420 + random() * 1160, z = -1180 + random() * 1140;
    const away = -place.kerb(x, z).distance;
    if (away < 34 || lake(x, z) < 1.12 || place.inTunnel(x, z, -14) || random() > smooth(330, 60, away) + 0.12) continue;
    trees.push({ x, y: height(x, z), z, size: 0.8 + random() * 0.8 });
  }
  for (const { x, y, z, size } of trees.slice(0, 900)) shadows.push(shadow(3 * size, 3 * size, x, z, y + 0.1));
  const woods = forest(root, trees);
  // Direction signs on gantries over the road
  const gantry = (x: number, z: number, turn: number, zh: string, en: string) => {
    const board = new THREE.MeshBasicMaterial({
      map: canvasTexture(768, 256, (ctx) => {
        ctx.fillStyle = "#0d5a3a";
        ctx.fillRect(0, 0, 768, 256);
        ctx.strokeStyle = ctx.fillStyle = "#f4f7f0";
        ctx.lineWidth = 8;
        ctx.strokeRect(12, 12, 744, 232);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `bold 104px ${HK_FONT}`;
        ctx.fillText(zh, 384, 92);
        ctx.font = "bold 54px Arial, sans-serif";
        ctx.fillText(en, 384, 194, 700);
      }),
    });
    board.color.setScalar(0.85);
    const group = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.2), board);
    face.position.set(-3.6, 7.2, 0.1);
    group.add(face, new THREE.Mesh(merge([box(6.8, 2.4, 0.12, -3.6, 7.2, 0, 0x50565a), box(18, 0.25, 0.25, 0, 8.6, -0.1, 0x7a8084), box(0.3, 8.7, 0.3, -9, 4.35, -0.1, 0x7a8084), box(0.3, 8.7, 0.3, 9, 4.35, -0.1, 0x7a8084)]), mats.fixed));
    group.position.set(x, 0, z);
    group.rotation.y = turn;
    root.add(group);
  };
  gantry(0, -46, 0, "新界", "New Territories");
  gantry(0, -300, Math.PI, "九龍", "Kowloon");
  gantry(28, -420, -Math.PI / 2, "圍村 總站", "Village, Terminus");
  gantry(330, -700, 0, "總站", "Terminus");
  gantry(330, -470, Math.PI, "獅嶺隧道", "Lion Ridge Tunnel");
  return woods;
}
