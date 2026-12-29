import * as THREE from "three";
import { DRESSED, decalMaterial, minibus, van } from "./bodies.ts";
import { ball, box, crop, lights, mats, merge, paint, shadow, shine, tube } from "./materials.ts";
import type { Place } from "./plan.ts";
import { HK_FONT, canvasTexture, panelSign } from "./textures.ts";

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

export interface LandmarkView { update(wanted: number, time: number): void }

export function buildLandmarks(root: THREE.Group, place: Place, { props, lit, rooms, shadows }: Record<"props" | "lit" | "rooms" | "shadows", Parts>): LandmarkView[] {
  const beamMap = canvasTexture(8, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,0.85)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
  });
  const builders = place.id === "kowloon" ? BUILDERS : HILL_BUILDERS;
  return place.landmarks.map((landmark, i) => {
    const { x, z, nx, nz } = place.stops[i];
    const turn = Math.atan2(nx, nz);
    const made: Lists = { solid: [], lit: [], rooms: [], shade: [] };
    builders[i](made);
    // Paint fades outdoors
    for (const { attributes: { color } } of made.solid) for (let k = 0; k < color.count; k++) {
      const [r, g, b] = [color.getX(k), color.getY(k), color.getZ(k)], grey = r * 0.3 + g * 0.59 + b * 0.11, faded = 0.92 / (1 + grey * 0.6);
      color.setXYZ(k, (r * 0.84 + grey * 0.16) * faded, (g * 0.84 + grey * 0.16) * faded, (b * 0.84 + grey * 0.16) * faded);
    }
    for (const [from, to] of [[made.solid, props], [made.lit, lit], [made.rooms, rooms], [made.shade, shadows]]) if (from.length) to.push(merge(from).rotateY(turn).translate(x, 0.12, z));
    lights.add(x - nx * 1.5, z - nz * 1.5, 22, landmark.color, 0.3);
    lights.add(x - nx * 6, z - nz * 6, 14, "#ffd09a", 0.5);
    // Vehicles waiting there: minibuses at the terminus and an ambulance at the hospital
    const [look, spots] = landmark.mark === "總" ? [minibus(false), PARKED.map((at) => [at, -11, 0])] : landmark.zh === "醫院" ? [van(), [[5, -1.9, Math.PI / 2]]] : [];
    if (look && spots) {
      const seat = new THREE.Matrix4(), place = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0.13, z);
      for (const [part, material] of [...DRESSED.filter(([name]) => name !== "lit"), ["decal", decalMaterial()]] as const) {
        const mesh = new THREE.InstancedMesh(merge(look[part]), material, spots.length);
        spots.forEach(([px, pz, way], n) => mesh.setMatrixAt(n, seat.makeRotationY(way).setPosition(px, 0, pz).premultiply(place)));
        // White paint in full sun would lose its shape
        if (part === "paint" && spots.length === 1) mesh.setColorAt(0, new THREE.Color(0.55, 0.55, 0.54));
        root.add(mesh);
      }
    }
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = turn;

    // A large sign over the road, readable from both ends of the street
    const sign = new THREE.MeshBasicMaterial({ map: panelSign(1024, 384, landmark.zh, landmark.name.toUpperCase(), landmark.color, "#0d0a14") });
    sign.color.setScalar(1.05);
    const plate = new THREE.PlaneGeometry(8, 3);
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(plate, sign);
      mesh.rotation.y = (side * Math.PI) / 2;
      mesh.position.set(side * 0.2, 8.4, 2.2);
      group.add(mesh);
    }
    const frame = new THREE.Mesh(merge([box(0.34, 3.2, 8.2, 0, 8.4, 2.2, 0x1c191c), box(0.16, 0.16, 9.4, 0, 10.3, 1.6, 0x55504c), tube(0.12, 10.3, 0, 5.15, -0.6, 0x55504c)]), mats.fixed);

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
