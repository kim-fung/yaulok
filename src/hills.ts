import * as THREE from "three";
import { box, city, lights, mats, merge, paint, tube } from "./materials.ts";
import { DIRS, HALF, clamp, leftOf, seeded, type Place } from "./plan.ts";
import { HK_FONT, canvasTexture, grainTexture } from "./textures.ts";

const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** How far the tunnel's walls and roof are from the middle of the road. */
const WALL = 9.4;
const ROOF = 7.2;

/** The country beyond the town: hills, a reservoir, the tunnel and the highway's fittings. */
export function buildHills(root: THREE.Group, place: Place, props: THREE.BufferGeometry[], lit: THREE.BufferGeometry[]) {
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
  const heights: number[] = [];
  const points: number[] = [], colors: number[] = [], index: number[] = [];
  const low = new THREE.Color(0x4c6438), high = new THREE.Color(0x6c7a48), bare = new THREE.Color(0x857a62), shade = new THREE.Color();
  for (let b = 0; b <= deep; b++) for (let a = 0; a <= wide; a++) {
    const x = minX + a * step, z = minZ + b * step;
    const h = height(x, z);
    heights.push(h);
    points.push(x, h, z);
    shade.copy(low).lerp(high, clamp(h / 60, 0, 1)).lerp(bare, h > 45 || h < -1 ? 0.6 : 0.15 * random());
    colors.push(shade.r, shade.g, shade.b);
  }
  const over = (n: number) => Math.abs(points[n * 3]) < 15 && points[n * 3 + 2] < tunnel.from + step && points[n * 3 + 2] > tunnel.to - step;
  for (let b = 0; b < deep; b++) for (let a = 0; a < wide; a++) {
    const n = b * (wide + 1) + a;
    const corners = [n, n + 1, n + wide + 1, n + wide + 2];
    // Leaves a hole where the ground would hang down into the tunnel, behind the walls around its mouths
    if (corners.some(over) && Math.min(...corners.map((c) => heights[c])) < ROOF + 2) continue;
    index.push(n, n + wide + 1, n + 1, n + 1, n + wide + 1, n + wide + 2);
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.setAttribute("uv", new THREE.Float32BufferAttribute(points.flatMap((_, i) => (i % 3 ? [] : [points[i] / 14, points[i + 2] / 14])), 2));
  ground.setIndex(index);
  ground.computeVertexNormals();
  root.add(new THREE.Mesh(ground, city({ vertexColors: true, map: grainTexture("#c9c9c0", ["#a9aa9c", "#dcdccf", "#8f9280"], 9000, 3) })));
  root.add(new THREE.Mesh(new THREE.PlaneGeometry(330, 262).rotateX(-Math.PI / 2).translate(205, -1.7, -262), city({ color: 0x0c1a24, roughness: 0.1, metalness: 0.2 }, { wet: 1.4 })));

  // Tunnel
  const length = tunnel.from - tunnel.to, middle = (tunnel.from + tunnel.to) / 2;
  const tiles = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#cfc9b6";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#2f7a68";
    ctx.fillRect(0, 150, 256, 16);
    ctx.fillStyle = "rgba(40,36,30,0.35)";
    for (let i = 0; i < 256; i += 32) {
      ctx.fillRect(i, 0, 2, 256);
      ctx.fillRect(0, i, 256, 2);
    }
  });
  tiles.repeat.set(length / 7, 1);
  const lining = city({ map: tiles, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, ROOF), lining);
    wall.position.set(side * WALL, ROOF / 2, middle);
    wall.rotation.y = -side * (Math.PI / 2);
    root.add(wall);
    props.push(box(WALL - HALF, 0.2, length, side * (WALL + HALF) / 2, 0.1, middle, 0x5a564e));
  }
  props.push(box(WALL * 2, 0.4, length, 0, ROOF + 0.2, middle, 0x3c3a36));
  for (let z = tunnel.from - 4; z > tunnel.to; z -= 9) {
    for (const x of [-4.5, 4.5]) lit.push(box(0.35, 0.08, 4, x, ROOF - 0.08, z, new THREE.Color(1.5, 0.95, 0.4)));
    lights.add(0, z, 15, "#ffa040", 0.34);
  }
  for (const [z, face] of [[tunnel.from, 1], [tunnel.to, -1]]) {
    // Paving in front of the walls, where the ground is left out
    for (const side of [-1, 1]) props.push(box(34, 19, 1.4, side * (WALL + 17), 9.4, z, 0x8a8478), box(30, 0.2, 24, side * (HALF + 15), -0.06, z + face * 11, 0x5a564e));
    props.push(box(WALL * 2 + 0.2, 19 - ROOF, 1.4, 0, ROOF + (19 - ROOF) / 2, z, 0x8a8478), box(WALL * 2 + 2, 0.6, 2.2, 0, ROOF + 0.3, z, 0xa49d8e));
    const name = new THREE.MeshBasicMaterial({
      map: canvasTexture(1024, 160, (ctx) => {
        ctx.fillStyle = "#8a8478";
        ctx.fillRect(0, 0, 1024, 160);
        ctx.fillStyle = "#f7f0da";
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
  const trees: { x: number; y: number; z: number; size: number }[] = [];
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
  const leaf = (r: number, x: number, y: number, z: number, color: number) => paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.8, 1).translate(x, y, z), color);
  const tree = merge([tube(0.22, 3.4, 0, 1.6, 0, 0x4a3c2e, 6, 0.14), leaf(2, 0, 4.6, 0, 0x35522b), leaf(1.4, 1.3, 3.9, 0.5, 0x2c4725), leaf(1.5, -1.1, 4.1, -0.6, 0x3e5c31)]);
  const forest = new THREE.InstancedMesh(tree, mats.props, trees.length);
  const seat = new THREE.Object3D();
  trees.forEach(({ x, y, z, size }, n) => {
    seat.position.set(x, y - 0.2, z);
    seat.rotation.y = n * 2.4;
    seat.scale.set(size, size * (0.9 + (n % 5) * 0.08), size);
    seat.updateMatrix();
    forest.setMatrixAt(n, seat.matrix);
  });
  forest.frustumCulled = false;
  root.add(forest);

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
    group.add(face, new THREE.Mesh(merge([box(6.8, 2.4, 0.12, -3.6, 7.2, 0, 0x50565a), box(18, 0.25, 0.25, 0, 8.6, -0.1, 0x7a8084), box(0.3, 8.7, 0.3, -9, 4.35, -0.1, 0x7a8084), box(0.3, 8.7, 0.3, 9, 4.35, -0.1, 0x7a8084)]), mats.props));
    group.position.set(x, 0, z);
    group.rotation.y = turn;
    root.add(group);
  };
  gantry(0, -46, 0, "新界", "New Territories");
  gantry(0, -300, Math.PI, "九龍", "Kowloon");
  gantry(28, -420, -Math.PI / 2, "圍村 總站", "Village, Terminus");
  gantry(330, -700, 0, "總站", "Terminus");
  gantry(330, -470, Math.PI, "獅嶺隧道", "Lion Ridge Tunnel");
}
