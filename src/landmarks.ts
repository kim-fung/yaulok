import * as THREE from "three";
import { ball, box, lights, mats, merge, paint, shine, tube } from "./materials.ts";
import { LANDMARKS, stops } from "./plan.ts";
import { HK_FONT, canvasTexture, panelSign } from "./textures.ts";

type Parts = THREE.BufferGeometry[];
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const FLOWERS = [0xff5a8a, 0xffc93a, 0xffffff, 0xb05aff, 0xff7a3a, 0xff3a4a, 0xf7a8d0];

/** Each is built facing +z, with the kerb at z = 0 and the pavement behind it. */
const BUILDERS: ((solid: Parts, lit: Parts) => void)[] = [
  // Flower Market: stepped racks of buckets under pink awnings
  (solid, lit) => {
    for (const x of [-6.6, -2.2, 2.2, 6.6]) {
      solid.push(box(4, 0.1, 2.6, x, 3, -2.7, x % 4 > 0 ? 0xe05a92 : 0x3f9a5e));
      for (let step = 0; step < 3; step++) {
        solid.push(box(3.8, 0.35 + step * 0.35, 0.6, x, 0.3 + step * 0.17, -1.6 - step * 0.6, 0x6b5a46));
        for (let i = 0; i < 7; i++) {
          const at = x - 1.65 + i * 0.55, y = 0.75 + step * 0.36;
          solid.push(ball(0.24, at, y + 0.12, -1.6 - step * 0.6, FLOWERS[(i + step * 3 + Math.round(x)) % 7 < 0 ? 0 : (i + step * 3 + Math.round(x) + 7) % 7], 4), tube(0.13, 0.3, at, y - 0.1, -1.6 - step * 0.6, 0x2f6a3a, 6));
        }
      }
      for (const at of [-1, 1]) lit.push(ball(0.13, x + at, 2.7, -1.9, c(1.4, 1.2, 0.9), 4));
    }
  },
  // Goldfish Street: walls of water-filled bags
  (solid, lit) => {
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
  (solid, lit) => {
    solid.push(box(17, 1.5, 3.2, 0, 4.5, -2, 0x5a1420), box(17, 4, 0.2, 0, 2, -3.8, 0x2a1018));
    for (let x = -8.4; x <= 8.4; x += 0.6) for (const y of [3.85, 5.15]) lit.push(ball(0.09, x, y, -0.35, c(1.7, 1.25, 0.6), 3));
    for (let x = -8; x <= 8; x += 1.6) lit.push(box(0.9, 0.05, 0.9, x, 3.72, -2, c(1, 0.8, 0.5)));
    [0xb8402a, 0x2a6a9a, 0xc99a2a, 0x6a3a8a].forEach((color, i) => {
      solid.push(box(1.9, 2.7, 0.1, -6 + i * 4, 1.9, -3.6, 0xd9b45a));
      lit.push(box(1.7, 2.5, 0.12, -6 + i * 4, 1.9, -3.58, new THREE.Color(color).multiplyScalar(0.6)), ball(0.35, -6.2 + i * 4, 2.2, -3.52, c(0.6, 0.42, 0.3), 5));
    });
  },
  // Temple: green tiles, red columns and lanterns
  (solid, lit) => {
    solid.push(box(19, 0.5, 13, 0, 0.25, -11, 0x8d877c), box(15, 4.2, 8, 0, 2.6, -12.5, 0x9a2f22));
    for (const [w, y, z, d] of [[18, 5, -11.5, 12], [12, 7, -12.5, 8]]) {
      for (const side of [1, -1]) solid.push(paint(new THREE.BoxGeometry(w, 0.22, d * 0.56).rotateX(side * 0.46).translate(0, y + 0.55, z + (side * d) / 4), 0x2f7a5a));
      solid.push(box(w * 0.92, 0.45, 0.5, 0, y + 1.85, z, 0xc99a3a));
      for (const end of [-1, 1]) solid.push(paint(new THREE.ConeGeometry(0.35, 1.5, 5).rotateZ(end * -0.9).translate(end * w * 0.48, y + 2.1, z), 0xc99a3a));
    }
    solid.push(box(11, 1.9, 7, 0, 5.8, -12.5, 0x8a2a1f));
    for (const x of [-7, -3.5, 3.5, 7]) {
      solid.push(tube(0.28, 4, x, 2.4, -6.8, 0xb83224, 10));
      lit.push(paint(new THREE.SphereGeometry(0.5, 10, 8).scale(1, 0.85, 1).translate(x, 3.6, -5.9), c(1.5, 0.22, 0.1)));
      solid.push(tube(0.2, 0.12, x, 4.05, -5.9, 0xd9b03a), tube(0.05, 0.5, x, 2.95, -5.9, 0xd9b03a));
    }
    lit.push(box(3, 3, 0.1, 0, 2.2, -8.4, c(1.1, 0.62, 0.22)));
    solid.push(tube(0.75, 0.9, 0, 0.95, -3.4, 0x8a6a2a, 12, 0.95));
    for (let i = 0; i < 9; i++) {
      const x = Math.sin(i * 2.4) * 0.5, z = -3.4 + Math.cos(i * 2.4) * 0.5;
      solid.push(tube(0.025, 0.8, x, 1.7, z, 0xb8402a, 4));
      lit.push(ball(0.045, x, 2.12, z, c(2, 0.6, 0.15), 3));
    }
  },
  // Mahjong Parlour: giant tiles over the door
  (solid, lit) => {
    solid.push(box(15, 0.3, 2.4, 0, 3.7, -2.6, 0x174a2c));
    for (let i = 0; i < 5; i++) {
      const x = -6 + i * 3;
      solid.push(box(2.3, 3, 0.7, x, 5.7, -1.5, 0x1f8a4c), box(2.3, 3, 0.4, x, 5.7, -1.1, 0xf4efdc));
    }
    for (let x = -7.3; x < 7.4; x += 0.5) lit.push(ball(0.07, x, 3.5, -1.4, x % 1 ? c(0.3, 1.6, 0.6) : c(1.6, 0.3, 0.2), 3));
    lit.push(box(3, 2.6, 0.1, 0, 1.6, -3.85, c(1.1, 0.8, 0.4)));
  },
  // Night Market: rows of striped canopies under strings of bulbs
  (solid, lit) => {
    solid.push(box(20.6, 0.06, 14, 0, 0.18, -11, 0x3a3634));
    for (const z of [-2.6, -7.2, -11.6]) for (let i = 0; i < 6; i++) {
      const x = -8.6 + i * 3.45;
      for (let s = 0; s < 6; s++) solid.push(paint(new THREE.BoxGeometry(0.52, 0.06, 2.5).rotateX(0.16).translate(x - 1.3 + s * 0.52, 2.75, z), s % 2 ? 0xe9e4d6 : [0xc0342a, 0x2a5ab0, 0xc0342a, 0x2f8a5a][i % 4]));
      for (const [px, pz] of [[-1.4, 1.1], [1.4, 1.1]]) solid.push(tube(0.035, 2.6, x + px, 1.4, z + pz, 0x9a9a94, 4));
      solid.push(box(2.8, 0.8, 1.2, x, 0.6, z, 0x54463a));
      for (let g = 0; g < 9; g++) solid.push(box(0.24, 0.2 + (g % 3) * 0.1, 0.5, x - 1.15 + g * 0.29, 1.1, z + 0.1, FLOWERS[(g * 5 + i) % 7]));
      lit.push(ball(0.15, x, 2.35, z + 0.2, c(1.8, 1.35, 0.7), 4));
    }
    for (const z of [-4.8, -9.4]) for (let x = -9.6; x < 10; x += 0.9) lit.push(ball(0.075, x, 4.2 - Math.sin(((x + 9.6) / 19.2) * Math.PI) * 0.5, z, [c(1.8, 0.5, 0.3), c(1.7, 1.4, 0.5), c(0.4, 1.4, 0.8), c(0.5, 0.8, 1.8)][Math.abs(Math.round(x / 0.9)) % 4], 3));
  },
  // Dai Pai Dong: green tin kitchens and folding tables
  (solid, lit) => {
    for (const x of [-5.6, 5.6]) {
      solid.push(box(5, 2.3, 1.8, x, 1.3, -2.9, 0x1f6a4a), box(5.6, 0.12, 3.4, x, 2.75, -2.3, 0x2f8a62), box(4.6, 0.1, 0.8, x, 1.2, -1.7, 0xb9b9b0));
      lit.push(box(4.4, 0.9, 0.1, x, 1.85, -1.97, c(1.1, 0.78, 0.38)));
      for (let i = 0; i < 4; i++) solid.push(tube(0.26, 0.2, x - 1.6 + i * 1.05, 1.36, -1.7, 0x7a7d80, 10, 0.34));
      for (const at of [-1.5, 1.5]) lit.push(ball(0.16, x + at, 2.5, -1.3, c(1.8, 1.3, 0.6), 4));
    }
    for (const [x, z] of [[-1.6, -1.5], [1.6, -2.7], [-1.4, -3.3], [8.9, -1.2], [-8.9, -1.2]]) {
      solid.push(tube(0.55, 0.05, x, 0.85, z, 0xd8c9a0, 12), tube(0.05, 0.7, x, 0.5, z, 0x777777, 5));
      for (let i = 0; i < 4; i++) solid.push(tube(0.17, 0.42, x + Math.sin(i * 1.57 + 0.5) * 0.85, 0.37, z + Math.cos(i * 1.57 + 0.5) * 0.85, i % 2 ? 0xc0342a : 0x2a5ab0, 8));
    }
  },
  // Ferry Pier: white arcades, a clock tower and a green and white ferry
  (solid, lit) => {
    solid.push(box(18, 5, 11, 0, 2.6, -15, 0xe4dfd0), box(19, 0.5, 12.5, 0, 5.3, -15, 0x2f6a55), box(20, 1, 14, 0, -0.4, -15.5, 0x5a564e));
    for (let i = 0; i < 6; i++) lit.push(box(2, 3, 0.1, -7.5 + i * 3, 1.8, -9.46, c(0.5, 0.37, 0.2)));
    solid.push(box(3.4, 13, 3.4, 0, 6.5, -12, 0xd9cdb4), box(4, 0.5, 4, 0, 13.2, -12, 0xe9e2cc), paint(new THREE.ConeGeometry(2.7, 3, 4).rotateY(Math.PI / 4).translate(0, 15, -12), 0x2f6a55));
    lit.push(paint(new THREE.CylinderGeometry(1.2, 1.2, 0.1, 20).rotateX(Math.PI / 2).translate(0, 10.8, -10.27), c(1.25, 1.15, 0.85)));
    solid.push(box(0.1, 0.85, 0.06, 0, 11.15, -10.18, 0x222222), box(0.65, 0.1, 0.06, 0.28, 10.8, -10.18, 0x222222));
    solid.push(box(26, 2.4, 7, -24, -0.2, -20, 0x1f5a40), box(22, 2.3, 6, -24, 2.1, -20, 0xe9e6da), box(19, 2, 5.4, -24, 4.3, -20, 0xe9e6da), box(20, 0.25, 6.2, -24, 5.5, -20, 0x1f5a40), tube(0.8, 2.6, -24, 6.8, -20, 0x1c1c1c, 12));
    for (let i = 0; i < 10; i++) for (const y of [2.2, 4.4]) if (y < 3 || (i && i < 9)) lit.push(box(1.3, 0.8, 0.1, -33.5 + i * 2.1, y, y < 3 ? -16.96 : -17.26, c(1.15, 0.88, 0.5)));
  },
];

export interface LandmarkView { update(wanted: number, time: number): void }

export function buildLandmarks(scene: THREE.Scene, props: Parts, lit: Parts): LandmarkView[] {
  const beamMap = canvasTexture(8, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,0.85)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
  });
  return LANDMARKS.map((landmark, i) => {
    const { x, z, nx, nz } = stops[i];
    const turn = Math.atan2(nx, nz);
    const solid: Parts = [], glowing: Parts = [];
    BUILDERS[i](solid, glowing);
    for (const [from, to] of [[solid, props], [glowing, lit]]) to.push(merge(from).rotateY(turn).translate(x, 0.12, z));
    lights.add(x - nx * 1.5, z - nz * 1.5, 24, landmark.color, 0.6);
    lights.add(x - nx * 7, z - nz * 7, 14, "#ffc27a", 0.4);

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = turn;

    // A large sign over the road, readable from both ends of the street
    const sign = new THREE.MeshBasicMaterial({ map: panelSign(1024, 384, landmark.zh, landmark.name.toUpperCase(), landmark.color, "#0d0a14") });
    sign.color.setScalar(1.4);
    const plate = new THREE.PlaneGeometry(8, 3);
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(plate, sign);
      mesh.rotation.y = (side * Math.PI) / 2;
      mesh.position.set(side * 0.2, 8.4, 2.2);
      group.add(mesh);
    }
    const frame = new THREE.Mesh(merge([box(0.34, 3.2, 8.2, 0, 8.4, 2.2, 0x1c191c), box(0.16, 0.16, 9.4, 0, 10.3, 1.6, 0x55504c), tube(0.12, 10.3, 0, 5.15, -0.6, 0x55504c)]), mats.props);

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
    scene.add(group);

    return {
      update(wanted: number, time: number) {
        const pulse = 0.75 + 0.25 * Math.sin(time * 4);
        bay.opacity = wanted ? 0.75 * pulse + 0.2 : 0.16;
        beam.opacity = 0.3 * pulse;
        column.visible = wanted > 0;
      },
    };
  });
}
