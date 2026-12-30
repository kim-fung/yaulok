import * as THREE from "three";
import { DRESSED, decalMaterial, minibus, tram, van } from "./bodies.ts";
import { ball, box, crop, lights, mats, merge, paint, shadow, shine, tube } from "./materials.ts";
import type { Place } from "./plan.ts";
import { SIGNS, faceOf, hang, materialOf } from "./signs.ts";
import { HK_FONT, canvasTexture } from "./textures.ts";

type Parts = THREE.BufferGeometry[];
interface Lists { solid: Parts; lit: Parts; /** Crops of the photographed shops. */ rooms: Parts; shade: Parts }
type Builder = (lists: Lists) => void;
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const FLOWERS = [0xc8486c, 0xc99a2c, 0xd8d4c8, 0x7c46a8, 0xc85a2c, 0xa8242e, 0xc884a0];

/** Part of one of the photographed shops, by its number and the share of the picture to show. */
function goods({ rooms }: Lists, shop: number, [u, v, w, h]: [number, number, number, number], g: THREE.BufferGeometry, bright = 0.9) {
  rooms.push(paint(crop(g, (shop % 4 + u) / 4, 1 - (Math.floor(shop / 4) + 1 - v) / 3, w / 4, h / 3), c(bright, bright, bright), true));
}

/** A lit window or doorway, brighter near its lamps, with bars across it. */
function window({ solid, lit }: Lists, w: number, h: number, x: number, y: number, z: number, color: THREE.Color, across = 3, down = 2, frame = 0x3a2c22) {
  const g = paint(new THREE.PlaneGeometry(w, h, 4, 4).translate(x, y, z + 0.03), color), { position, color: tint } = g.attributes;
  for (let i = 0; i < tint.count; i++) {
    const up = (position.getY(i) - y) / h + 0.5, side = Math.abs(position.getX(i) - x) / w;
    const k = (0.22 + 0.6 * up * up) * (1 - side * 0.7);
    tint.setXYZ(i, color.r * k, color.g * k, color.b * k);
  }
  lit.push(g);
  for (let i = 0; i <= across; i++) solid.push(box(0.07, h, 0.1, x - w / 2 + (w * i) / across, y, z + 0.05, frame));
  for (let i = 0; i <= down; i++) solid.push(box(w, 0.07, 0.1, x, y - h / 2 + (h * i) / down, z + 0.05, frame));
}

/** A bucket of cut flowers. */
function bunch(solid: Parts, x: number, y: number, z: number, color: number, seed: number) {
  solid.push(tube(0.1, 0.3, x, y - 0.1, z, [0x2c3a34, 0x4a4e50, 0x1f4a5a][seed % 3], 9, 0.14));
  const tone = new THREE.Color(color), petal = new THREE.Color();
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4 + seed, r = 0.05 * Math.sqrt(i + 0.4);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, py = y + 0.24 - r * 0.5 + ((i * 7 + seed) % 5) * 0.012;
    petal.copy(tone).offsetHSL(((i * 3 + seed) % 5) * 0.008 - 0.016, 0, ((i * 5 + seed) % 7) * 0.025 - 0.08);
    solid.push(paint(new THREE.IcosahedronGeometry(0.05, 0).scale(1, 0.72, 1).rotateY(a).translate(px, py, pz), petal));
    if (i % 3 === 0) solid.push(paint(new THREE.ConeGeometry(0.035, 0.24, 4).rotateZ(Math.cos(a) * -0.9).rotateX(Math.sin(a) * 0.9).translate(x + Math.cos(a) * 0.17, y + 0.12, z + Math.sin(a) * 0.17), 0x2f4a28));
  }
}

/** Each is built facing +z, with the kerb at z = 0 and the pavement behind it. */
const BUILDERS: Builder[] = [
  // Flower Market: stepped racks of buckets under canvas awnings
  ({ solid, lit, shade }) => {
    [-6.6, -2.2, 2.2, 6.6].forEach((x, n) => {
      const canvas = n % 2 ? 0x2f5e46 : 0x8a4660;
      solid.push(paint(new THREE.BoxGeometry(4, 0.04, 2.7).rotateX(0.14).translate(x, 3, -2.7), canvas), box(4, 0.22, 0.03, x, 2.7, -1.37, canvas));
      for (const at of [-1.95, 1.95]) solid.push(tube(0.03, 2.9, x + at, 1.45, -1.4, 0x8a8e8c, 7));
      shade.push(shadow(4.6, 3, x, -2.2, 0.06));
      for (let step = 0; step < 3; step++) {
        solid.push(box(3.8, 0.04, 0.6, x, 0.46 + step * 0.35, -1.6 - step * 0.6, 0x6a563e), box(3.8, 0.4 + step * 0.35, 0.04, x, 0.23 + step * 0.17, -1.32 - step * 0.6, 0x54452f));
        for (let i = 0; i < 9; i++) bunch(solid, x - 1.7 + i * 0.425, 0.74 + step * 0.35, -1.6 - step * 0.6, FLOWERS[(Math.floor(i / 2) + step * 3 + n * 2) % 7], i + step * 9 + n * 27);
      }
      for (const at of [-1, 1]) lit.push(ball(0.09, x + at, 2.55, -1.9, c(2.6, 2.2, 1.5), 8));
    });
  },  // Goldfish Street: walls of water-filled bags
  ({ solid, lit }) => {
    for (const x of [-6, -2, 2, 6]) {
      solid.push(box(3.6, 2.8, 0.12, x, 1.7, -3.2, 0x2a4450), box(3.7, 0.1, 1.8, x, 3.2, -2.5, 0x2b6f8a));
      for (let row = 0; row < 5; row++) for (let i = 0; i < 8; i++) {
        const y = 0.65 + row * 0.5, at = x - 1.55 + i * 0.44;
        lit.push(ball(0.17, at, y, -3, (i + row) % 3 ? c(0.3, 0.55, 0.62) : c(0.42, 0.62, 0.6), 4), ball(0.07, at + 0.03, y - 0.03, -2.86, c(1.5, 0.45, 0.08), 3));
      }
      solid.push(box(3.4, 0.6, 0.8, x, 0.45, -1.8, 0x39505a));
      lit.push(box(3.2, 0.3, 0.6, x, 0.82, -1.8, c(0.15, 0.5, 0.62)));
    }
  },
  // Cinema: a marquee ringed with bulbs
  ({ solid, lit }) => {
    solid.push(box(17, 1.5, 3.2, 0, 4.5, -2, 0x5a1420), box(17, 4, 0.2, 0, 2, -3.8, 0x2a1018));
    for (let x = -8.4; x <= 8.4; x += 0.6) for (const y of [3.85, 5.15]) lit.push(ball(0.09, x, y, -0.35, c(1.7, 1.25, 0.6), 3));
    for (let x = -8; x <= 8; x += 1.6) lit.push(box(0.9, 0.05, 0.9, x, 3.72, -2, c(1, 0.8, 0.5)));
    [0xb8402a, 0x2a6a9a, 0xc99a2a, 0x6a3a8a].forEach((color, i) => {
      solid.push(box(1.9, 2.7, 0.1, -6 + i * 4, 1.9, -3.6, 0xd9b45a));
      const at = -6 + i * 4, tone = new THREE.Color(color);
      // A poster: a glowing sky, hills, a figure and a block of title
      const sheet = paint(new THREE.PlaneGeometry(1.7, 2.5, 1, 4).translate(at, 1.9, -3.52), tone), { position, color: tint } = sheet.attributes;
      for (let k = 0; k < tint.count; k++) { const up = (position.getY(k) - 0.65) / 2.5; tint.setXYZ(k, tone.r * (0.15 + up * 0.8), tone.g * (0.15 + up * 0.6), tone.b * (0.2 + up * 0.5)); }
      lit.push(sheet, box(1.3, 0.2, 0.01, at, 1.05, -3.51, c(0.7, 0.62, 0.4)), box(0.9, 0.06, 0.01, at, 0.85, -3.51, c(0.5, 0.5, 0.48)));
      solid.push(paint(new THREE.SphereGeometry(0.2, 12, 10).scale(1, 1.2, 0.1).translate(at - 0.15, 2.25, -3.5), 0x14100e), paint(new THREE.SphereGeometry(0.42, 12, 8).scale(1, 1.3, 0.05).translate(at - 0.15, 1.6, -3.5), 0x181210));
    });
  },
  // Temple: green tiles, red columns and lanterns
  ({ solid, lit, ...more }) => {
    solid.push(box(19, 0.5, 13, 0, 0.25, -11, 0x8d877c), box(15, 4.2, 8, 0, 2.6, -12.5, 0x7c2a20));
    for (const [w, y, z, d] of [[18, 5, -11.5, 12], [12, 7, -12.5, 8]]) {
      for (const side of [1, -1]) solid.push(paint(new THREE.BoxGeometry(w, 0.22, d * 0.56).rotateX(side * 0.46).translate(0, y + 0.55, z + (side * d) / 4), 0x2f7a5a));
      ribs(solid, w, d, y, z, 0x2a6248);
      solid.push(box(w * 0.92, 0.45, 0.5, 0, y + 1.85, z, 0x9c7a34));
      for (const end of [-1, 1]) solid.push(paint(new THREE.ConeGeometry(0.35, 1.5, 5).rotateZ(end * -0.9).translate(end * w * 0.48, y + 2.1, z), 0xc99a3a));
    }
    solid.push(box(11, 1.9, 7, 0, 5.8, -12.5, 0x8a2a1f));
    for (const x of [-7, -3.5, 3.5, 7]) {
      solid.push(tube(0.28, 4, x, 2.4, -6.8, 0xb83224, 10));
      lit.push(paint(new THREE.SphereGeometry(0.5, 10, 8).scale(1, 0.85, 1).translate(x, 3.6, -5.9), c(1.5, 0.22, 0.1)));
      solid.push(tube(0.2, 0.12, x, 4.05, -5.9, 0xd9b03a), tube(0.05, 0.5, x, 2.95, -5.9, 0xd9b03a));
    }
    window({ solid, lit, ...more }, 3.4, 3.2, 0, 2.1, -8.46, c(1.5, 0.8, 0.3), 2, 1, 0x5a1a12);
    // The altar, seen through the doorway
    solid.push(box(2.2, 0.9, 0.05, 0, 0.95, -8.38, 0x3a120c), ball(0.3, 0, 1.75, -8.36, 0x8a6a2a, 10), box(0.7, 0.9, 0.05, 0, 1.4, -8.37, 0x7a5a22), box(4.4, 0.7, 0.1, 0, 4.05, -8.4, 0x1c2a22), box(4, 0.45, 0.02, 0, 4.05, -8.33, 0xb08c3c));
    for (const x of [-4.4, 4.4]) window({ solid, lit, ...more }, 2.4, 1.6, x, 2.7, -8.46, c(0.9, 0.5, 0.2), 6, 3, 0x2f5a46);
    more.shade.push(shadow(20, 3, 0, -5, 0.06), shadow(2.4, 2.4, 0, -3.4, 0.52));
    solid.push(tube(0.75, 0.9, 0, 0.95, -3.4, 0x8a6a2a, 12, 0.95));
    for (let i = 0; i < 9; i++) {
      const x = Math.sin(i * 2.4) * 0.5, z = -3.4 + Math.cos(i * 2.4) * 0.5;
      solid.push(tube(0.025, 0.8, x, 1.7, z, 0xb8402a, 4));
      lit.push(ball(0.045, x, 2.12, z, c(2, 0.6, 0.15), 3));
    }
  },
  // Mahjong Parlour: giant tiles over the door
  ({ solid, lit, ...more }) => {
    solid.push(box(15, 0.3, 2.4, 0, 3.7, -2.6, 0x174a2c));
    for (let i = 0; i < 5; i++) {
      const x = -6 + i * 3;
      solid.push(box(2.3, 3, 0.7, x, 5.7, -1.5, 0x1f8a4c), box(2.3, 3, 0.4, x, 5.7, -1.1, 0xf4efdc));
    }
    for (let x = -7.3; x < 7.4; x += 0.5) lit.push(ball(0.07, x, 3.5, -1.4, x % 1 ? c(0.3, 1.6, 0.6) : c(1.6, 0.3, 0.2), 3));
    goods({ solid, lit, ...more }, 9, [0.52, 0.02, 0.46, 0.75], new THREE.PlaneGeometry(4, 2.7).translate(0, 1.55, -3.8));
  },
  // Night Market: rows of striped canopies under strings of bulbs
  ({ solid, lit, ...more }) => {
    solid.push(box(20.6, 0.06, 14, 0, 0.18, -11, 0x3a3634));
    for (const z of [-2.6, -7.2, -11.6]) for (let i = 0; i < 6; i++) {
      const x = -8.6 + i * 3.45;
      for (let s = 0; s < 6; s++) solid.push(paint(new THREE.BoxGeometry(0.52, 0.06, 2.5).rotateX(0.16).translate(x - 1.3 + s * 0.52, 2.75, z), s % 2 ? 0xe9e4d6 : [0xc0342a, 0x2a5ab0, 0xc0342a, 0x2f8a5a][i % 4]));
      for (const [px, pz] of [[-1.4, 1.1], [1.4, 1.1]]) solid.push(tube(0.035, 2.6, x + px, 1.4, z + pz, 0x9a9a94, 4));
      solid.push(box(2.8, 0.8, 1.2, x, 0.6, z, 0x3d342c), box(2.9, 0.62, 0.03, x, 0.62, z + 0.62, [0x7c2a24, 0x2c4468, 0x35543f][(i + 1) % 3]));
      // Goods laid out on a slope, more hung up behind, and clothes on a rail
      const n = (i * 5 + Math.round(-z)) % 6;
      goods({ solid, lit, ...more }, [3, 6, 2, 7, 4, 5][n], ([[0.1, 0.16, 0.8, 0.42], [0.16, 0.3, 0.68, 0.36], [0.14, 0.3, 0.3, 0.3], [0.06, 0.02, 0.88, 0.32], [0.05, 0.3, 0.6, 0.36], [0.05, 0.28, 0.9, 0.2]] as [number, number, number, number][])[n], new THREE.PlaneGeometry(2.8, 1.15).rotateX(-0.95).translate(x, 1.22, z + 0.16));
      goods({ solid, lit, ...more }, [2, 4, 6, 2, 7, 4][n], [0.16, 0.44, 0.66, 0.34], new THREE.PlaneGeometry(2.8, 1).translate(x, 2, z - 0.62), 0.75);
      for (let g = 0; g < 7; g++) if ((g + i) % 3) solid.push(paint(new THREE.CapsuleGeometry(0.13, 0.3, 2, 7).scale(1.2, 1, 0.22).rotateY(0.5).translate(x - 1.1 + g * 0.36, 2.2, z + 0.95), new THREE.Color(FLOWERS[(g * 3 + i) % 7]).multiplyScalar(0.7)));
      more.shade.push(shadow(3.3, 1.9, x, z, 0.09));
      lit.push(ball(0.08, x, 2.42, z + 0.3, c(3.2, 2.4, 1.3), 8));
    }
    for (const z of [-4.8, -9.4]) for (let x = -9.6; x < 10; x += 0.9) lit.push(ball(0.075, x, 4.2 - Math.sin(((x + 9.6) / 19.2) * Math.PI) * 0.5, z, [c(1.8, 0.5, 0.3), c(1.7, 1.4, 0.5), c(0.4, 1.4, 0.8), c(0.5, 0.8, 1.8)][Math.abs(Math.round(x / 0.9)) % 4], 3));
  },
  // Dai Pai Dong: green tin kitchens and folding tables
  ({ solid, lit, ...more }) => {
    for (const x of [-5.6, 5.6]) {
      solid.push(box(5, 2.3, 1.8, x, 1.3, -2.9, 0x1f6a4a), box(5.6, 0.12, 3.4, x, 2.75, -2.3, 0x2f8a62), box(4.6, 0.1, 0.8, x, 1.2, -1.7, 0xb9b9b0));
      goods({ solid, lit, ...more }, x < 0 ? 9 : 1, x < 0 ? [0.03, 0.28, 0.46, 0.3] : [0.03, 0.3, 0.62, 0.55], new THREE.PlaneGeometry(4.6, 1.15).translate(x, 1.9, -1.97));
      more.shade.push(shadow(6, 3, x, -2.4, 0.06));
      for (let i = 0; i < 4; i++) solid.push(tube(0.26, 0.2, x - 1.6 + i * 1.05, 1.36, -1.7, 0x7a7d80, 10, 0.34));
      for (const at of [-1.5, 1.5]) lit.push(ball(0.16, x + at, 2.5, -1.3, c(1.8, 1.3, 0.6), 4));
    }
    for (const [x, z] of [[-1.6, -1.5], [1.6, -2.7], [-1.4, -3.3], [8.9, -1.2], [-8.9, -1.2]]) {
      more.shade.push(shadow(2.6, 2.4, x, z, 0.06));
      for (let k = 0; k < 4; k++) solid.push(tube(0.05, 0.07, x + Math.sin(k * 1.57 + 0.5) * 0.32, 0.91, z + Math.cos(k * 1.57 + 0.5) * 0.32, 0xd8d6cc, 10, 0.09));
      solid.push(tube(0.55, 0.05, x, 0.85, z, 0xb8aa86, 24), tube(0.05, 0.7, x, 0.5, z, 0x777777, 5));
      for (let i = 0; i < 4; i++) solid.push(tube(0.17, 0.42, x + Math.sin(i * 1.57 + 0.5) * 0.85, 0.37, z + Math.cos(i * 1.57 + 0.5) * 0.85, i % 2 ? 0xc0342a : 0x2a5ab0, 8));
    }
  },
  // Ferry Pier: white arcades, a clock tower and a green and white ferry
  ({ solid, lit, ...more }) => {
    solid.push(box(18, 5, 11, 0, 2.6, -15, 0xe4dfd0), box(19, 0.5, 12.5, 0, 5.3, -15, 0x2f6a55), box(20, 1, 14, 0, -0.4, -15.5, 0x5a564e));
    for (let i = 0; i < 6; i++) window({ solid, lit, ...more }, 2.1, 3.1, -7.5 + i * 3, 1.75, -9.5, c(0.85, 0.66, 0.4), 2, 3, 0x2a4a3c);
    for (let i = 0; i <= 6; i++) solid.push(box(0.4, 4.9, 0.3, -9 + i * 3, 2.55, -9.4, 0xc4bda8));
    solid.push(box(18.4, 0.3, 0.5, 0, 4.2, -9.3, 0xc4bda8), box(18, 0.5, 0.2, 0, 0.35, -9.42, 0x8a8474));
    solid.push(box(3.4, 13, 3.4, 0, 6.5, -12, 0xd9cdb4), box(4, 0.5, 4, 0, 13.2, -12, 0xe9e2cc), paint(new THREE.ConeGeometry(2.7, 3, 4).rotateY(Math.PI / 4).translate(0, 15, -12), 0x2f6a55));
    lit.push(paint(new THREE.CylinderGeometry(1.2, 1.2, 0.1, 20).rotateX(Math.PI / 2).translate(0, 10.8, -10.27), c(1.25, 1.15, 0.85)));
    solid.push(box(0.1, 0.85, 0.06, 0, 11.15, -10.18, 0x222222), box(0.65, 0.1, 0.06, 0.28, 10.8, -10.18, 0x222222));
    solid.push(box(26, 2.4, 7, -24, -0.2, -20, 0x1f5a40), box(22, 2.3, 6, -24, 2.1, -20, 0xe9e6da), box(19, 2, 5.4, -24, 4.3, -20, 0xe9e6da), box(20, 0.25, 6.2, -24, 5.5, -20, 0x1f5a40), tube(0.8, 2.6, -24, 6.8, -20, 0x1c1c1c, 12));
    for (let i = 0; i < 10; i++) for (const y of [2.2, 4.4]) if (y < 3 || (i && i < 9)) lit.push(box(1.3, 0.8, 0.1, -33.5 + i * 2.1, y, y < 3 ? -16.96 : -17.26, c(1.15, 0.88, 0.5)));
  },
];

/** Lines of round tiles down both slopes of a roof. */
function ribs(solid: Parts, w: number, d: number, y: number, z: number, color: number) {
  for (const side of [1, -1]) for (let x = -w / 2 + 0.2; x < w / 2; x += 0.42) solid.push(paint(new THREE.CylinderGeometry(0.07, 0.07, d * 0.56, 5).rotateX(Math.PI / 2 + side * 0.46).translate(x, y + 0.67, z + (side * d) / 4), color));
}

/** Where the minibuses at the terminus wait for their next run. */
const PARKED = [-7, -3.6, -0.2];

/** A tiled roof with upturned ends. */
const roof = (solid: Parts, w: number, d: number, y: number, z: number, color: number) => {
  for (const side of [1, -1]) solid.push(paint(new THREE.BoxGeometry(w, 0.22, d * 0.56).rotateX(side * 0.46).translate(0, y + 0.55, z + (side * d) / 4), color));
  ribs(solid, w, d, y, z, new THREE.Color(color).multiplyScalar(0.8).getHex());
  solid.push(box(w * 0.92, 0.4, 0.45, 0, y + 0.55 + d * 0.13, z, 0x9c7a34));
};

const HILL_BUILDERS: Builder[] = [
  // MTR Station: a glass entrance with a glowing red roundel
  ({ solid, lit, ...more }) => {
    solid.push(box(19, 0.4, 12, 0, 5.4, -10.5, 0xd4d8da), box(18, 5.2, 0.3, 0, 2.6, -16, 0x9aa4aa), box(6, 0.9, 4, 0, 0.45, -10, 0x4a5054));
    for (let i = 0; i < 7; i++) solid.push(box(0.16, 5.2, 0.16, -9 + i * 3, 2.6, -4.8, 0x8a9498));
    lit.push(box(17.6, 0.08, 10.5, 0, 5.15, -10.5, c(0.75, 0.85, 0.9)));
    window({ solid, lit, ...more }, 17, 4.4, 0, 2.5, -15.82, c(0.8, 1, 1.05), 8, 2, 0x6a7276);
    for (const x of [-6.4, 6.4]) goods({ solid, lit, ...more }, x < 0 ? 4 : 2, [0.02, 0.02, 0.96, 0.9], new THREE.PlaneGeometry(4.6, 2.6).translate(x, 1.7, -15.6));
    lit.push(paint(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 28).rotateX(Math.PI / 2).translate(0, 7.4, -4.8), c(1.5, 0.12, 0.1)));
    for (const x of [-0.55, 0, 0.55]) lit.push(box(0.16, 1.5, 0.36, x, 7.4, -4.8, c(1.3, 1.2, 1.1)));
    lit.push(box(1.7, 0.16, 0.36, 0, 7.4, -4.8, c(1.3, 1.2, 1.1)));
  },
  // Hospital: a white canopy, a lit cross and a waiting ambulance
  ({ solid, lit, ...more }) => {
    solid.push(box(16, 0.5, 3.4, 0, 4.4, -2.2, 0xe6eaec), box(16, 4, 0.2, 0, 2, -3.85, 0xc4ced4));
    window({ solid, lit, ...more }, 9, 3.2, 0, 1.7, -3.72, c(0.7, 0.85, 0.9), 6, 1, 0x6a7276);
    lit.push(box(2.4, 0.7, 0.3, -6, 6.4, -1, c(1.6, 0.16, 0.14)), box(0.7, 2.4, 0.3, -6, 6.4, -1, c(1.6, 0.16, 0.14)));
    for (const x of [-7.5, 7.5]) solid.push(tube(0.14, 4.4, x, 2.2, -0.8, 0xb4bcc0));
    solid.push(box(3.9, 0.16, 1.896, 5, 0.92, -1.9, 0xc4242a), box(0.24, 0.1, 1.1, 5.7, 2.02, -1.9, 0x2a2c30));
    more.shade.push(shadow(5.6, 2.6, 5, -1.9, 0.03));
    for (const at of [-0.36, 0.36]) lit.push(box(0.2, 0.12, 0.34, 5.7, 2.1, -1.9 + at, c(0.2, 0.5, 1.8)));
  },
  // Wet Market: vegetables and fish under red lamps
  ({ solid, lit, ...more }) => {
    for (const x of [-6.6, -2.2, 2.2, 6.6]) {
      solid.push(box(4.1, 0.1, 2.8, x, 3.1, -2.6, 0x2f7a4a), box(3.8, 0.8, 1.4, x, 0.55, -2.2, 0x6b7a78));
      goods({ solid, lit, ...more }, Math.abs(x) > 4 ? 3 : 7, [0.05, 0.05, 0.9, 0.5], new THREE.PlaneGeometry(3.9, 1.7).rotateX(-0.5).translate(x, 1.6, -3.1));
      more.shade.push(shadow(4.6, 3, x, -2.3, 0.06));
      for (let i = 0; i < 18; i++) solid.push(ball(0.13, x - 1.6 + (i % 9) * 0.4, 1.05, -1.9 - Math.floor(i / 9) * 0.5, [0x4f8a34, 0x7ab04a, 0xd9582a, 0xe9e4d0, 0x8a3a6a, 0xc9ccd2][(Math.floor(i / 3) + Math.round(x + 7)) % 6], 4));
      for (const at of [-1.1, 0, 1.1]) lit.push(paint(new THREE.ConeGeometry(0.3, 0.32, 10).translate(x + at, 2.45, -1.9), c(1.5, 0.2, 0.12)));
    }
  },
  // Country Park: a timber shelter and a barbecue
  ({ solid, lit }) => {
    roof(solid, 9, 6, 3, -8, 0x5a4a34);
    for (const x of [-3.6, 3.6]) for (const z of [-5.8, -10.2]) solid.push(tube(0.18, 3.2, x, 1.6, z, 0x6a5238));
    solid.push(box(4, 0.14, 1.2, 0, 0.9, -8, 0x7a6040), box(4, 0.12, 0.45, 0, 0.5, -6.8, 0x7a6040), box(4, 0.12, 0.45, 0, 0.5, -9.2, 0x7a6040), box(3.4, 1.7, 0.16, -7.4, 1.9, -3, 0x5a3f24));
    lit.push(ball(0.2, 0, 2.8, -8, c(1.7, 1.2, 0.6)), box(3, 1.3, 0.05, -7.4, 1.95, -2.88, c(0.36, 0.5, 0.26)));
    solid.push(tube(0.8, 0.6, 7, 0.4, -5, 0x5d5a54, 10));
    for (let i = 0; i < 7; i++) lit.push(ball(0.13, 7 + Math.sin(i * 2.4) * 0.45, 0.76, -5 + Math.cos(i * 2.4) * 0.45, c(2, 0.5, 0.1), 3));
  },
  // Seafood Pier: a floating restaurant, strung with lights
  ({ solid, lit, ...more }) => {
    solid.push(box(4, 0.3, 22, 0, -0.1, -11, 0x6a5a44), box(26, 1.8, 11, 0, -0.4, -27, 0x7a1f1a), box(23, 3.6, 9, 0, 2.3, -27, 0xa8382a), box(17, 3.2, 7, 0, 6.6, -27, 0xa8382a));
    for (const [w, d, y] of [[26, 12, 4], [20, 10, 8]]) roof(solid, w, d, y, -27, 0x2f7a5a);
    for (let i = 0; i < 8; i++) window({ solid, lit, ...more }, 2, 2.1, -9.6 + i * 2.75, 2.3, -22.48, c(1.5, 1, 0.45), 4, 2, 0x4a1812);
    for (let i = 0; i < 6; i++) window({ solid, lit, ...more }, 2, 1.8, -7 + i * 2.8, 6.6, -23.48, c(1.5, 1, 0.45), 4, 2, 0x4a1812);
    for (let i = 0; i <= 36; i++) lit.push(ball(0.13, -13 + i * 0.72, 4.35, -20.9, i % 2 ? c(1.8, 1.3, 0.5) : c(1.7, 0.3, 0.2), 3));
    for (let z = -3; z > -21; z -= 3) for (const x of [-1.9, 1.9]) {
      solid.push(tube(0.06, 1.1, x, 0.6, z, 0x4a3c2c, 5));
      lit.push(ball(0.12, x, 1.25, z, c(1.7, 1.25, 0.6), 4));
    }
  },
  // Monastery: a gate, a stair of lanterns and a pagoda
  ({ solid, lit }) => {
    for (const x of [-4.5, 4.5]) solid.push(box(0.9, 5.4, 0.9, x, 2.7, -3.4, 0xa8382a));
    solid.push(box(11, 0.7, 0.7, 0, 5, -3.4, 0xa8382a));
    roof(solid, 13, 3.4, 5.6, -3.4, 0x2f7a5a);
    for (let i = 0; i < 9; i++) solid.push(box(5, 0.35, 1.5, 0, i * 0.3, -5.5 - i * 1.4, 0x8d877c));
    for (let i = 0; i < 5; i++) for (const x of [-3, 3]) {
      solid.push(tube(0.16, 1, x, 0.6 + i * 0.6, -5.5 - i * 2.8, 0x8d877c, 6));
      lit.push(ball(0.28, x, 1.3 + i * 0.6, -5.5 - i * 2.8, c(1.6, 0.85, 0.3), 5));
    }
    for (let level = 0; level < 6; level++) {
      const r = 4 - level * 0.45, y = 3.5 + level * 3.1;
      solid.push(tube(r * 0.78, 2.6, 0, y + 1.2, -23, 0xb8442f, 8), paint(new THREE.CylinderGeometry(r * 0.5, r * 1.25, 0.8, 8).translate(0, y + 2.9, -23), 0x2f7a5a));
      // Arched windows on every side, and lines of tiles down each roof
      for (let k = 0; k < 8; k++) {
        const angle = (k + 0.5) * (Math.PI / 4), out = r * 0.78 * Math.cos(Math.PI / 8) + 0.02, turn = (g: THREE.BufferGeometry) => g.rotateY(angle).translate(Math.sin(angle) * out, y + 1.1, -23 + Math.cos(angle) * out);
        lit.push(paint(turn(new THREE.PlaneGeometry(r * 0.24, 1.2)), c(0.9, 0.52, 0.2)));
        for (const at of [-0.13, 0, 0.13]) solid.push(paint(turn(new THREE.BoxGeometry(0.05, 1.25, 0.06).translate(at * r, 0, 0.02)), 0x4a1812));
        solid.push(paint(turn(new THREE.BoxGeometry(r * 0.6, 0.12, 0.1).translate(0, 0.72, 0)), 0x9c7a34));
        for (let t = -3; t <= 3; t++) solid.push(paint(new THREE.CylinderGeometry(0.05, 0.05, Math.hypot(0.8, r * 0.7), 4).rotateX(Math.PI / 2 + Math.atan2(0.8, r * 0.7)).translate(t * r * 0.1, y + 2.93, r * 0.82).rotateY(angle).translate(0, 0, -23), 0x24563e));
      }
    }
    solid.push(paint(new THREE.ConeGeometry(0.3, 3, 6).translate(0, 23.6, -23), 0xd9b03a), box(10, 5, 10, 0, 1, -23, 0x7a756a));
  },
  // Walled Village: grey brick walls, a gatehouse and couplets
  ({ solid, lit, ...more }) => {
    solid.push(box(20.6, 4.2, 0.9, 0, 2.1, -5.4, 0x7a7c7a), box(6.4, 6, 3, 0, 3, -5.6, 0x6e706e), box(2.4, 3.2, 3.2, 0, 1.6, -5.5, 0x1a1614));
    roof(solid, 8, 4.6, 6, -5.6, 0x4a4f50);
    for (let i = 0; i < 12; i++) solid.push(box(0.9, 0.5, 1, -9.8 + i * 1.78, 4.45, -5.4, 0x7a7c7a));
    for (const x of [-1.7, 1.7]) {
      lit.push(box(0.5, 2.6, 0.06, x, 2, -4.02, c(0.85, 0.09, 0.07)), paint(new THREE.SphereGeometry(0.42, 10, 8).scale(1, 0.85, 1).translate(x * 1.6, 4, -3.6), c(1.5, 0.22, 0.1)));
    }
    window({ solid, lit, ...more }, 2, 2.7, 0, 1.4, -3.9, c(0.8, 0.46, 0.18), 2, 1, 0x2c1a12);
    // Courses of brick
    for (let row = 0; row < 10; row++) solid.push(box(20.64, 0.025, 0.94, 0, 0.4 + row * 0.4, -5.4, 0x565856));
    for (const x of [-7, -3.8, 4, 7.2]) solid.push(box(3, 5.4, 6, x, 2.7, -11, 0x86837a));
  },
  // Terminus: a long shelter, a tea kiosk and parked minibuses
  ({ solid, lit, ...more }) => {
    solid.push(box(20, 0.3, 4.2, 0, 3.6, -2.4, 0x3f7a5a));
    for (const x of [-9, -3, 3, 9]) solid.push(tube(0.12, 3.5, x, 1.75, -3.6, 0xc9c4b4));
    lit.push(box(18, 0.07, 0.3, 0, 3.4, -2.4, c(1.1, 1.2, 1.1)));
    goods({ solid, lit, ...more }, 4, [0.05, 0.3, 0.6, 0.45], new THREE.PlaneGeometry(2.8, 1.4).translate(7.2, 1.9, -7.97));
    solid.push(box(3, 0.1, 0.5, 7.2, 1.15, -7.8, 0xb0aca0));
    solid.push(box(3.6, 2.8, 2.6, 7.2, 1.5, -9.3, 0x2f6a8a), box(4.2, 0.15, 3.8, 7.2, 3, -8.9, 0xc0342a));
    for (const x of PARKED) more.shade.push(shadow(2.8, 7.5, x, -11, 0.07));
  },
];

/** Where the trams in the depot stand. */
const DEPOT = [-6.2, 0, 6.2];

const ISLAND_BUILDERS: Builder[] = [
  // Tram Depot: three tall doors with a tram behind each
  ({ solid, lit, shade }) => {
    solid.push(box(20.6, 0.1, 17, 0, 0.02, -13, 0x5a5751), box(20.6, 7.4, 0.4, 0, 3.7, -21, 0x5c6a60), box(20.8, 0.35, 16.6, 0, 7.4, -13, 0x4e5a54), box(20.6, 1.7, 0.5, 0, 6.5, -4.9, 0x2f6a4c), box(20.8, 0.3, 0.8, 0, 7.5, -4.9, 0xd8d0b4));
    for (const x of [-9.9, -3.1, 3.1, 9.9]) solid.push(box(0.8, 5.8, 0.8, x, 2.9, -4.9, 0xb8ab8c), box(1, 0.4, 1, x, 5.6, -4.9, 0xd8d0b4), box(0.4, 7.2, 16, x, 3.6, -13, 0x74776c));
    for (const x of DEPOT) {
      for (const side of [-0.53, 0.53]) solid.push(box(0.08, 0.05, 20, x + side, 0.08, -10.5, 0x8d9498));
      solid.push(box(5.4, 0.12, 0.5, x, 5.55, -4.9, 0x244f3a));
      lit.push(box(0.16, 0.08, 12, x + 1.8, 7.1, -12.5, c(1.3, 1.45, 1.35)), ball(0.16, x, 5.3, -4.4, c(2.2, 1.7, 0.9)));
      shade.push(shadow(2.8, 9.6, x, -10, 0.09));
    }
  },
  // Big Wheel: glowing cabins over the harbour
  ({ solid, lit }) => {
    const R = 17, up = 20.5, back = -15;
    solid.push(box(30, 1, 13, 0, -0.4, back, 0x8d8a82), box(6.5, 2.6, 3, 9.5, 1.4, back + 4.6, 0xd6dadc), box(7, 0.2, 3.6, 9.5, 2.8, back + 4.6, 0x3a6a8a));
    lit.push(box(5.6, 1.1, 0.06, 9.5, 1.6, back + 6.12, c(0.3, 0.38, 0.46)));
    for (const near of [-0.75, 0.75]) {
      for (const side of [-1, 1]) solid.push(paint(new THREE.CylinderGeometry(0.3, 0.42, Math.hypot(up, 8.5), 10).rotateZ(side * Math.atan2(8.5, up)).translate(side * 4.25, up / 2, back + near * 3), 0xc9ced2));
      solid.push(paint(new THREE.TorusGeometry(R, 0.11, 6, 72).translate(0, up, back + near), 0xdfe3e6), paint(new THREE.TorusGeometry(R - 1.3, 0.07, 5, 60).translate(0, up, back + near), 0xc3c9cd));
      lit.push(paint(new THREE.TorusGeometry(R - 0.45, 0.075, 5, 90).translate(0, up, back + near * 1.15), c(0.5, 1.3, 2.3)));
    }
    solid.push(paint(new THREE.CylinderGeometry(0.9, 0.9, 5.2, 18).rotateX(Math.PI / 2).translate(0, up, back), 0xaab1b6));
    lit.push(paint(new THREE.CylinderGeometry(0.7, 0.7, 5.3, 18).rotateX(Math.PI / 2).translate(0, up, back), c(1.1, 1.5, 2)));
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      for (const near of [-0.75, 0.75]) solid.push(paint(new THREE.CylinderGeometry(0.035, 0.035, R - 0.8, 4).translate(0, (R + 0.8) / 2, 0).rotateZ(-a).translate(0, up, back + near), 0xb9c0c4));
      if (i % 2) continue;
      // Cabins hang level, just outside the rim
      const x = Math.sin(a) * (R + 0.9), y = up + Math.cos(a) * (R + 0.9) - 0.5;
      solid.push(paint(new THREE.SphereGeometry(0.95, 12, 8).translate(x, y, back), 0x22343e), box(1.5, 0.14, 1.5, x, y + 0.92, back, 0xe4e7e9), box(1.5, 0.3, 1.5, x, y - 0.72, back, [0xe4e7e9, 0x3a6a8a][(i / 2) % 2]));
      lit.push(box(1.1, 0.12, 1.1, x, y + 0.8, back, c(1.6, 1.4, 1)), paint(new THREE.CylinderGeometry(0.96, 0.96, 0.26, 12, 1, true).translate(x, y + 0.1, back), c(0.55, 0.5, 0.38)));
    }
    for (let i = 0; i <= 8; i++) lit.push(ball(0.11, -9 + i * 1.6, 3.2 - Math.sin((i / 8) * Math.PI) * 0.5, back + 5.6, i % 2 ? c(1.8, 1.4, 0.7) : c(0.6, 1.3, 1.8), 4));
  },
  // Dried Fish Street: baskets of sea cucumbers and scallops, below rows of split fish
  ({ solid, lit, shade }) => {
    [-6.6, -2.2, 2.2, 6.6].forEach((x, n) => {
      const canvas = [0xb0482c, 0xd0a64a][n % 2];
      solid.push(paint(new THREE.BoxGeometry(4.1, 0.05, 2.6).rotateX(0.16).translate(x, 3.05, -2.6), canvas), box(4.1, 0.24, 0.03, x, 2.74, -1.33, canvas));
      for (const at of [-1.95, 1.95]) solid.push(tube(0.035, 2.9, x + at, 1.45, -1.4, 0x8a8e8c, 7));
      shade.push(shadow(4.6, 3, x, -2.2, 0.06));
      for (let step = 0; step < 3; step++) {
        const y = 0.7 + step * 0.36, z = -1.7 - step * 0.7;
        solid.push(box(3.9, 0.1, 0.72, x, y - 0.1, z, 0x7a5c3c), box(3.9, y - 0.1, 0.05, x, y / 2 - 0.05, z + 0.34, 0x5c452e));
        for (let i = 0; i < 5; i++) {
          const at = x - 1.52 + i * 0.76, tone = new THREE.Color([0xc89a52, 0x4a3a2e, 0xe0c48a, 0x9a5a34, 0xd8b070, 0x6a4a36][(i + step * 2 + n) % 6]);
          solid.push(tube(0.3, 0.16, at, y, z, 0x9c7a4a, 14, 0.34), paint(new THREE.SphereGeometry(0.29, 12, 6, 0, 7, 0, 1.4).scale(1, 0.5, 1).translate(at, y + 0.05, z), tone));
          for (let k = 0; k < 9; k++) {
            const r = 0.07 * Math.sqrt(k);
            solid.push(paint(new THREE.IcosahedronGeometry(0.055, 0).scale(1.5, 0.7, 1).rotateY(k * 1.9).translate(at + Math.cos(k * 2.4) * r, y + 0.2 - k * 0.008, z + Math.sin(k * 2.4) * r), tone.clone().offsetHSL(0, 0, (k % 3) * 0.03 - 0.03)));
          }
        }
      }
      solid.push(box(3.9, 0.03, 0.03, x, 2.5, -1.75, 0x8a8e8c));
      for (let i = 0; i < 8; i++) {
        const at = x - 1.7 + i * 0.48;
        solid.push(paint(new THREE.SphereGeometry(0.2, 8, 6).scale(0.62, 1.5, 0.1).rotateY(Math.sin(i * 2.1) * 0.5).translate(at, 2.14, -1.75), [0xc9a468, 0xb58a50, 0xd8bc88][(i + n) % 3]), paint(new THREE.ConeGeometry(0.09, 0.16, 4).scale(1, 1, 0.15).translate(at, 1.8, -1.75), 0xa87c46));
      }
      for (const at of [-1, 1]) lit.push(ball(0.1, x + at, 2.62, -2, c(2.8, 2.1, 1.2), 8));
    });
  },
  // Tea House: carved screens, stacks of bamboo steamers and red lanterns
  ({ solid, lit, ...more }) => {
    solid.push(box(17, 0.35, 2.6, 0, 4.1, -2.7, 0x1f4a36), box(15.4, 1, 0.16, 0, 3.55, -3.72, 0x3a120c), box(14.8, 0.72, 0.04, 0, 3.55, -3.62, 0xb08c3c));
    for (const x of [-7.9, -2.4, 2.4, 7.9]) solid.push(tube(0.2, 3.9, x, 1.95, -2, 0x8a2418, 12), tube(0.28, 0.24, x, 0.12, -2, 0x8d877c, 12));
    for (const x of [-5.15, 5.15]) {
      window({ solid, lit, ...more }, 4.6, 2.1, x, 2, -3.7, c(1.5, 0.95, 0.42), 8, 5, 0x3a1c12);
      solid.push(box(4.8, 0.9, 0.1, x, 0.5, -3.66, 0x5a2418), box(3, 0.9, 1, x, 0.48, -2.9, 0x8d9294));
      [6, 8, 5].forEach((tall, k) => { for (let i = 0; i < tall; i++) solid.push(tube(0.38, 0.13, x + k - 1, 1 + i * 0.15, -2.9, i % 2 ? 0xc79a5c : 0xb58548, 16)); });
    }
    window({ solid, lit, ...more }, 3.6, 2.9, 0, 1.5, -3.7, c(1.7, 1.15, 0.55), 2, 1, 0x3a1c12);
    for (const x of [-5.2, -1, 1, 5.2]) {
      lit.push(paint(new THREE.SphereGeometry(0.42, 12, 9).scale(1, 0.86, 1).translate(x, 3.1, -1.5), c(1.6, 0.24, 0.1)));
      solid.push(tube(0.16, 0.1, x, 3.48, -1.5, 0xd9b03a), tube(0.16, 0.1, x, 2.73, -1.5, 0xd9b03a), tube(0.04, 0.4, x, 2.5, -1.5, 0xd9b03a, 5));
    }
    more.shade.push(shadow(17, 3, 0, -2.6, 0.06));
  },
  // Cat Street: tables of old vases, clocks and brass, under tarpaulins
  ({ solid, lit, shade }) => {
    [-6.9, -2.3, 2.3, 6.9].forEach((x, n) => {
      solid.push(paint(new THREE.BoxGeometry(4, 0.05, 2.5).rotateX(0.12).translate(x, 2.95, -2.5), [0x2c5a40, 0x35506e, 0x2c5a40, 0x7a3428][n]), box(3.8, 0.08, 1.7, x, 0.86, -2.4, 0x7a2430), box(3.8, 0.66, 0.05, x, 0.52, -1.56, 0x6a1c28), box(3.8, 2, 0.1, x, 1.3, -3.6, 0x4a3626));
      for (const at of [-1.9, 1.9]) for (const z of [-1.4, -3.5]) solid.push(tube(0.035, 2.9, x + at, 1.45, z, 0x8a8e8c, 6));
      for (const y of [1.5, 2]) solid.push(box(3.7, 0.05, 0.36, x, y, -3.4, 0x5a4230));
      shade.push(shadow(4.5, 2.8, x, -2.4, 0.06));
      for (let i = 0; i < 15; i++) {
        const row = i % 3, at = x - 1.65 + Math.floor(i / 3) * 0.82 + row * 0.12, z = row ? -3.4 : -2.1, y = [0.9, 1.53, 2.03][row], kind = (i * 7 + n * 3) % 5;
        const turned = (points: [number, number][], color: number) => solid.push(paint(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), 12).translate(at, y, z), color));
        if (kind === 0) turned([[0.05, 0], [0.11, 0.1], [0.12, 0.2], [0.05, 0.31], [0.07, 0.36]], 0x2f5a9a);
        else if (kind === 1) turned([[0.08, 0], [0.14, 0.09], [0.13, 0.17], [0.07, 0.22]], 0xd8d6cc);
        else if (kind === 2) solid.push(box(0.24, 0.34, 0.14, at, y + 0.17, z, 0x5c3420), paint(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 14).rotateX(Math.PI / 2).translate(at, y + 0.2, z + 0.075), 0xe4dcc0));
        else if (kind === 3) solid.push(ball(0.11, at, y + 0.12, z, 0xb08a3a, 8), ball(0.07, at, y + 0.27, z, 0xb08a3a));
        else turned([[0.13, 0], [0.13, 0.03], [0.03, 0.05], [0.03, 0.26], [0.09, 0.3], [0.05, 0.38]], 0x9a7a34);
      }
      for (const at of [-1.1, 1.1]) lit.push(ball(0.085, x + at, 2.6, -2.2, c(3, 2.3, 1.3), 8));
    });
  },
  // Escalator: a covered way that climbs off up the hill
  ({ solid, lit }) => {
    const RISE = 0.42, LONG = 27, up = (z: number) => Math.max(0, -4 - z) * RISE;
    /** Something that runs the whole way up. */
    const run = (w: number, h: number, x: number, y: number, color: number) => solid.push(paint(new THREE.BoxGeometry(w, h, Math.hypot(LONG, LONG * RISE)).rotateX(Math.atan(RISE)).translate(x, y + (LONG / 2) * RISE, -4 - LONG / 2), color));
    run(5.6, 0.4, 0, 0, 0x6f7478);
    run(6.4, 0.16, 0, 3.7, 0xd3d8da);
    for (const x of [-1.5, 1.5]) {
      run(1.7, 0.1, x, 0.26, 0x2a2c2e);
      for (const side of [-0.98, 0.98]) { run(0.14, 0.9, x + side, 0.6, 0xaab2b6); run(0.18, 0.09, x + side, 1.1, 0x141516); }
      for (let z = -4; z > -4 - LONG; z -= 0.42) solid.push(box(1.5, 0.05, 0.05, x, 0.36 + up(z), z, 0xc9a23a));
    }
    for (const x of [-3, 3]) {
      run(0.1, 0.12, x, 1.3, 0x3a6a5c);
      run(0.05, 0.9, x, 0.75, 0x35504a);
      for (let z = -4; z >= -4 - LONG; z -= 3) {
        solid.push(box(0.16, 3.7, 0.16, x, 1.85 + up(z), z, 0x3f8a74), box(0.5, up(z) + 0.1, 0.5, x * 0.8, up(z) / 2 - 0.1, z, 0x9a9890));
        if (up(z)) lit.push(box(0.12, 0.06, 1.7, x * 0.55, 3.5 + up(z), z, c(1.5, 1.7, 1.55)));
      }
    }
    solid.push(box(6.8, 1, 0.4, 0, 4.1, -3.8, 0x1f6a55), box(8, 0.12, 4, 0, 0.02, -3, 0x8d8a82));
    lit.push(box(6.2, 0.66, 0.05, 0, 4.1, -3.57, c(0.2, 0.62, 0.5)));
    // Three arrows pointing up
    for (const x of [-1.8, 0, 1.8]) lit.push(paint(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x, 4.05, -3.5), c(2, 2, 1.7)));
    for (const x of [-7.5, 7.5]) {
      solid.push(tube(0.75, 0.6, x, 0.3, -4.5, 0x8d877c, 12));
      for (let i = 0; i < 26; i++) solid.push(paint(new THREE.IcosahedronGeometry(0.34, 0).translate(x + Math.sin(i * 2.4) * 0.18 * i ** 0.5, 0.9 + (i % 7) * 0.2, -4.5 + Math.cos(i * 2.4) * 0.18 * i ** 0.5), [0x35542c, 0x456a38, 0x2c4626][i % 3]));
    }
  },
  // University: red brick, white arches and a clock tower
  ({ solid, lit, ...more }) => {
    const BRICK = 0x8a4030, STONE = 0xd2c8b2;
    solid.push(box(20.4, 0.3, 13, 0, 0.1, -11, 0x9a9486), box(20, 8.4, 8, 0, 4.3, -13, BRICK), box(20.4, 0.5, 8.4, 0, 8.7, -13, STONE), box(20.2, 0.3, 0.4, 0, 4.4, -8.9, STONE), box(20.2, 0.5, 0.3, 0, 0.45, -8.95, STONE));
    for (const x of [-8.6, -6.1, -3.6, 3.6, 6.1, 8.6]) {
      window({ solid, lit, ...more }, 1.5, 2.2, x, 6.4, -8.98, c(1.1, 0.85, 0.5), 2, 3, 0xcfc6b2);
      window({ solid, lit, ...more }, 1.7, 2.6, x, 2, -8.98, c(0.9, 0.68, 0.4), 2, 2, 0xcfc6b2);
      for (const y of [3.3, 7.5]) solid.push(paint(new THREE.TorusGeometry(0.86, 0.14, 6, 14, Math.PI).translate(x, y, -8.94), STONE));
      for (const side of [-1.05, 1.05]) solid.push(box(0.24, 3.3, 0.24, x + side, 1.75, -8.9, STONE));
    }
    solid.push(box(4.4, 15.5, 4.4, 0, 7.8, -9.6, BRICK), box(4.8, 0.4, 4.8, 0, 9.4, -9.6, STONE), box(4.8, 0.5, 4.8, 0, 15.5, -9.6, STONE), paint(new THREE.SphereGeometry(2, 18, 10, 0, 7, 0, 1.6).translate(0, 15.7, -9.6), 0x4f7a68), tube(0.08, 1.8, 0, 18.4, -9.6, 0xd9b03a));
    for (const x of [-2, 2]) for (const z of [-7.6, -11.6]) solid.push(box(0.6, 15.4, 0.6, x, 7.8, z, STONE));
    lit.push(paint(new THREE.CylinderGeometry(1.25, 1.25, 0.1, 24).rotateX(Math.PI / 2).translate(0, 12.6, -7.36), c(1.4, 1.3, 1)));
    solid.push(box(0.12, 0.85, 0.05, 0, 12.95, -7.28, 0x1c1c1c), box(0.6, 0.12, 0.05, 0.25, 12.6, -7.28, 0x1c1c1c), paint(new THREE.TorusGeometry(1.3, 0.14, 6, 28).translate(0, 12.6, -7.34), STONE));
    window({ solid, lit, ...more }, 2.2, 3.6, 0, 2.2, -7.38, c(1.5, 1.05, 0.55), 2, 3, 0x3a2418);
    for (let i = 0; i < 4; i++) solid.push(box(5 - i * 0.5, 0.14, 1.6 - i * 0.35, 0, 0.2 + i * 0.13, -6.7, 0xb4ab98));
    // Royal palms
    for (const x of [-7.6, -4.2, 4.2, 7.6]) {
      solid.push(tube(0.2, 6.6, x, 3.4, -5.4, 0x9a9484, 10, 0.13), tube(0.14, 1.1, x, 7.1, -5.4, 0x5f8a4a, 8, 0.1));
      for (let k = 0; k < 11; k++) solid.push(paint(new THREE.ConeGeometry(0.3, 2.7, 4).scale(1, 1, 0.12).translate(0, 1.3, 0).rotateX(1.15 + (k % 3) * 0.28).rotateY(k * 0.571).translate(x, 7.6, -5.4), [0x3f6a34, 0x4f7c3e, 0x35582c][k % 3]));
    }
  },
  // The Peak: a tower shaped like a wok, high above the city
  ({ solid, lit, ...more }) => {
    solid.push(box(20.6, 0.3, 17, 0, 0.1, -13, 0xb4aea0), box(13, 5.6, 9, 0, 2.9, -13.5, 0xbfc4c6), box(13.6, 0.4, 9.6, 0, 5.9, -13.5, 0xd8dcde), box(6.4, 7, 4.6, 0, 9, -13.5, 0x2c3a42));
    for (const x of [-4.4, 0, 4.4]) window({ solid, lit, ...more }, 3.6, 4, x, 2.6, -8.98, c(1.1, 1.05, 0.85), 3, 2, 0x5a6266);
    for (const x of [-4.4, 4.4]) solid.push(box(2.4, 7, 6, x, 9, -13.5, 0xb3babd), box(0.1, 6.6, 0.1, x, 9, -10.45, 0x6a7276));
    for (let i = 0; i < 4; i++) lit.push(box(5.8, 0.12, 0.1, 0, 7 + i * 1.5, -11, c(0.7, 0.9, 1.1)));
    // The bowl, turned up at both ends
    const bowl = new THREE.BoxGeometry(23, 3.4, 9.6, 28, 3, 1), { position } = bowl.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), part = position.getY(i) / 3.4 + 0.5, curve = (x / 11.5) ** 2;
      position.setXYZ(i, x * (0.78 + 0.22 * part), 12.2 + part * 3.4 + curve * (2.6 - part * 0.9), -13.5 + position.getZ(i) * (0.9 + part * 0.1));
    }
    bowl.computeVertexNormals();
    solid.push(paint(bowl, 0xd6dadc), box(5, 1.8, 4, 0, 16.3, -13.5, 0xb3babd), tube(0.07, 5, 0, 19, -13.5, 0x8d9498));
    for (let x = -9; x <= 9; x += 1.5) {
      const lift = (x / 11.5) ** 2 * 2.1;
      for (const [z, turn] of [[-8.72, 0], [-18.28, Math.PI]]) lit.push(paint(new THREE.PlaneGeometry(1.3, 1.1).rotateY(turn).translate(x, 14 + lift, z), c(1.25, 1.05, 0.7)));
      solid.push(tube(0.04, 1.1, x, 16.1 + lift, -8.9, 0x9aa2a6, 5));
    }
    lit.push(ball(0.18, 0, 21.5, -13.5, c(3, 0.25, 0.15)));
    for (const x of [-8.6, 8.6]) {
      solid.push(tube(0.08, 3.6, x, 1.8, -5.2, 0x2c3a3a), box(2, 0.5, 0.7, x, 0.5, -5.2, 0x6a5238));
      lit.push(ball(0.26, x, 3.7, -5.2, c(1.9, 1.6, 1.05), 8));
    }
  },
];

export interface LandmarkView { update(wanted: number, time: number): void }

export function buildLandmarks(root: THREE.Group, place: Place, { props, lit, rooms, shadows }: Record<"props" | "lit" | "rooms" | "shadows", Parts>): LandmarkView[] {
  const beamMap = canvasTexture(8, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,0.85)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
  });
  const builders = { kowloon: BUILDERS, hills: HILL_BUILDERS, island: ISLAND_BUILDERS }[place.id];
  return place.landmarks.map((landmark, i) => {
    const { x, z, nx, nz } = place.stops[i];
    const turn = Math.atan2(nx, nz), y = place.high(z);
    const made: Lists = { solid: [], lit: [], rooms: [], shade: [] };
    builders[i](made);
    // Paint fades outdoors
    for (const { attributes: { color } } of made.solid) for (let k = 0; k < color.count; k++) {
      const [r, g, b] = [color.getX(k), color.getY(k), color.getZ(k)], grey = r * 0.3 + g * 0.59 + b * 0.11, faded = 0.92 / (1 + grey * 0.6);
      color.setXYZ(k, (r * 0.84 + grey * 0.16) * faded, (g * 0.84 + grey * 0.16) * faded, (b * 0.84 + grey * 0.16) * faded);
    }
    // Shadows are laid on the ground later, along with all the others
    for (const [from, to] of [[made.solid, props], [made.lit, lit], [made.rooms, rooms], [made.shade, shadows]]) if (from.length) to.push(merge(from).rotateY(turn).translate(x, 0.12 + (to === shadows ? 0 : y), z));
    lights.add(x - nx * 1.5, z - nz * 1.5, 22, landmark.color, 0.3);
    lights.add(x - nx * 6, z - nz * 6, 14, "#ffd09a", 0.5);
    // Vehicles waiting there: minibuses at the terminus, trams in the depot and an ambulance at the hospital
    const [look, spots] = landmark.mark === "總" ? [minibus(false), PARKED.map((at) => [at, -11, 0])] : landmark.mark === "電" ? [tram(), DEPOT.map((at) => [at, -10, 0])] : landmark.zh === "醫院" ? [van(), [[5, -1.9, Math.PI / 2]]] : [];
    if (look && spots) {
      const seat = new THREE.Matrix4(), place = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y + 0.13, z);
      for (const [part, material] of [...DRESSED.filter(([name]) => name !== "lit"), ["decal", decalMaterial()]] as const) {
        const mesh = new THREE.InstancedMesh(merge(look[part]), material, spots.length);
        spots.forEach(([px, pz, way], n) => mesh.setMatrixAt(n, seat.makeRotationY(way).setPosition(px, 0, pz).premultiply(place)));
        // White paint in full sun would lose its shape
        if (part === "paint" && spots.length === 1) mesh.setColorAt(0, new THREE.Color(0.55, 0.55, 0.54));
        if (part === "paint" && landmark.mark === "電") spots.forEach((_, n) => mesh.setColorAt(n, new THREE.Color([0x11563a, 0x8f1f1c][n % 2])));
        root.add(mesh);
      }
    }
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = turn;

    // A large sign over the road, readable from both ends of the street
    const sign = SIGNS.find(({ kind, name }) => kind === "landmark" && name === landmark.zh)!, W = 8, H = W / sign.ratio;
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(faceOf(sign, W, H, side), materialOf(sign));
      mesh.position.set(side * 0.151, 8.4, 2.2);
      group.add(mesh);
    }
    const steel = hang(sign, W, H, () => 0.5).map((part) => part.translate(0, 8.4, 2.2));
    const frame = new THREE.Mesh(merge([...steel, tube(0.13, 12.4, 0, 6.2, -2.3, 0x4a4743, 10, 0.1)]), mats.fixed);
    // A painted bay marks where to stop
    const bay = shine(new THREE.MeshBasicMaterial({
      color: landmark.color,
      map: canvasTexture(1024, 256, (ctx) => {
        ctx.strokeStyle = ctx.fillStyle = "#fff";
        ctx.lineWidth = 16;
        ctx.strokeRect(12, 12, 1000, 232);
        ctx.globalAlpha = 0.16;
        ctx.fillRect(12, 12, 1000, 232);
        ctx.globalAlpha = 1;
        ctx.font = `bold 170px ${HK_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const at of [170, 512, 854]) ctx.fillText(landmark.mark, at, 136);
      }),
    }));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(17, 4.2).rotateX(-Math.PI / 2), bay);
    ground.position.set(0, 0.035, 2.4);
    const beam = shine(new THREE.MeshBasicMaterial({ color: landmark.color, map: beamMap, side: THREE.DoubleSide }));
    const column = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 46, 20, 1, true).translate(0, 23, 0), beam);
    column.position.z = 2.4;
    group.add(frame, ground, column);

    if (landmark.mark === "雀") {
      const faces = canvasTexture(1280, 320, (ctx) => {
        ctx.fillStyle = "#f4efdc";
        ctx.fillRect(0, 0, 1280, 320);
        ctx.font = `900 190px ${HK_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        (["東", "中", "發", "南", "北"]).forEach((tile, n) => {
          ctx.fillStyle = tile === "中" ? "#d1201a" : tile === "發" ? "#13803c" : "#1a2c66";
          ctx.fillText(tile, 128 + n * 256, 165);
        });
      });
      const material = new THREE.MeshBasicMaterial({ map: faces });
      material.color.setScalar(1.05);
      for (let n = 0; n < 5; n++) {
        const g = new THREE.PlaneGeometry(2.1, 2.7);
        const { uv } = g.attributes;
        for (let k = 0; k < uv.count; k++) uv.setX(k, (n + uv.getX(k)) / 5);
        const tile = new THREE.Mesh(g, material);
        tile.position.set(-6 + n * 3, 5.82, -0.88);
        group.add(tile);
      }
    }
    root.add(group);

    return {
      update(wanted: number, time: number) {
        const pulse = 0.75 + 0.25 * Math.sin(time * 4);
        bay.opacity = wanted ? 0.75 * pulse + 0.2 : 0.16;
        beam.opacity = 0.17 * pulse;
        column.visible = wanted > 0;
      },
    };
  });
}
