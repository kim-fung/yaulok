import * as THREE from "three";
import { city, mats, merge, paint, sendOnly } from "./materials.ts";
import { PAVEMENT, seeded, type Place } from "./plan.ts";
import type { Sight } from "./sight.ts";
import type { Group } from "./sim.ts";

const MOST = 260;
const colors = (list: number[]) => list.map((c) => new THREE.Color(c));
const SHIRTS = colors([0x9c4236, 0x34537d, 0xc8c2b4, 0x46684f, 0x97803f, 0x5e4a6e, 0x343b45, 0xa87a88, 0x4e7c86, 0xd8d5cc, 0x1f2226]);
const SKIN = colors([0xc99878, 0xb58566, 0xd6aa8a]);
const HAIR = colors([0x120f0d, 0x1e1611, 0x120f0d, 0x66605b]);
const LEGS = colors([0x1c2028, 0x2f3a50, 0x4e463b, 0x18181a, 0x6a6458]);
const BROLLIES = colors([0x7c1c20, 0x24406f, 0x8a8f94, 0x2a5a42, 0x16161a, 0x9a5a74]);
const BAGS = colors([0xb8261e, 0x2a2622, 0xd8d6d0, 0x5a4634]);
const DARK = new THREE.Color(1, 1, 1);

const white = (g: THREE.BufferGeometry) => paint(g, 0xffffff);
const turned = (points: [number, number][], sides = 14) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
const PARTS = {
  body: white(turned([[0, 0.8], [0.16, 0.81], [0.175, 0.9], [0.155, 1.06], [0.18, 1.26], [0.185, 1.36], [0.15, 1.42], [0.06, 1.455]]).scale(1.12, 1, 0.72)),
  head: merge([
    white(turned([[0.052, 1.4], [0.05, 1.5]], 10)), white(new THREE.SphereGeometry(0.1, 10, 8).scale(0.86, 1.2, 0.98).translate(0, 1.6, 0.012)),
    white(new THREE.ConeGeometry(0.016, 0.045, 5).translate(0, 1.595, 0.11)), ...[-1, 1].map((side) => white(new THREE.SphereGeometry(0.022, 6, 5).scale(0.5, 1, 0.8).translate(side * 0.088, 1.59, 0))),
    ...[-1, 1].flatMap((side) => [paint(new THREE.SphereGeometry(0.011, 6, 5).translate(side * 0.033, 1.612, 0.097), 0x1a1410), paint(new THREE.BoxGeometry(0.034, 0.006, 0.012).translate(side * 0.034, 1.638, 0.1), 0x3a2a20)]),
    paint(new THREE.BoxGeometry(0.04, 0.007, 0.012).translate(0, 1.55, 0.097), 0x9a5040),
  ]),
  hair: white(new THREE.SphereGeometry(0.111, 10, 6, 0, 7, 0, 1.72).scale(0.93, 1.14, 1.04).rotateX(-0.2).translate(0, 1.622, -0.012)),
  /** Longer hair, for some. */
  mane: white(new THREE.CapsuleGeometry(0.088, 0.12, 4, 10).scale(1.02, 1, 0.55).translate(0, 1.53, -0.065)),
  leg: merge([white(turned([[0.052, -0.76], [0.06, -0.6], [0.07, -0.38], [0.088, -0.08], [0.085, 0.02]], 10)), paint(new THREE.CapsuleGeometry(0.044, 0.14, 3, 8).rotateX(Math.PI / 2).scale(1, 0.85, 1).translate(0, -0.79, 0.045), 0x3a3a3a)]),
  arm: white(new THREE.CapsuleGeometry(0.05, 0.24, 3, 8).translate(0, -0.14, 0)),
  hand: merge([white(turned([[0.026, -0.52], [0.034, -0.4], [0.038, -0.24]], 8)), white(new THREE.SphereGeometry(0.036, 7, 6).scale(0.7, 1.35, 1).translate(0, -0.55, 0.005))]),
  bag: merge([white(new THREE.BoxGeometry(0.1, 0.26, 0.24).translate(0, -0.78, 0)), white(new THREE.BoxGeometry(0.012, 0.13, 0.13).translate(0, -0.6, 0))]),
  brolly: merge([
    white(new THREE.SphereGeometry(0.62, 8, 4, 0, 7, 0, 1.12).scale(1, 0.6, 1).translate(0.12, 1.72, 0.1)), paint(new THREE.CylinderGeometry(0.009, 0.009, 0.86, 5).translate(0.12, 1.7, 0.1), 0x555555),
  ]),
  blob: new THREE.PlaneGeometry(0.85, 0.7).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
};
type Part = keyof typeof PARTS;
const LIMBS: Part[] = ["leg", "arm", "hand"];
interface Stroller { x: number; z: number; dx: number; dz: number; from: number; length: number; pace: number; seed: number }
interface Walker { from: THREE.Vector3; to: THREE.Vector3; t: number; length: number; seed: number; away: boolean }

/** Everyone on foot, drawn together. */
export class People {
  private meshes: Record<Part, THREE.InstancedMesh>;
  private counts = { people: 0, limbs: 0, brolly: 0, mane: 0, bag: 0 };
  private seat = new THREE.Object3D();
  private limb = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private sight?: Sight;
  private strollers: Stroller[] = [];
  private walkers: Walker[] = [];

  constructor(scene: THREE.Scene) {
    const material = city({ vertexColors: true });
    this.meshes = Object.fromEntries(Object.entries(PARTS).map(([name, geometry]) => {
      const mesh = new THREE.InstancedMesh(geometry, name === "blob" ? mats.shadow : material, LIMBS.includes(name as Part) ? MOST * 2 : MOST);
      mesh.frustumCulled = false;
      mesh.setColorAt(0, SHIRTS[0]);
      scene.add(mesh);
      return [name, mesh];
    })) as unknown as typeof this.meshes;
  }

  /** Fills the pavements of a place. */
  populate({ blocks }: Place) {
    this.strollers = [];
    const random = seeded(5);
    for (const b of blocks) {
      for (let i = 0; i < 9; i++) {
        const flat = random() < 0.6, near = random() < 0.5;
        const inset = PAVEMENT * (0.35 + random() * 0.45);
        const length = (flat ? b.maxX - b.minX : b.maxZ - b.minZ) - 3;
        const way = random() < 0.5 ? 1 : -1;
        this.strollers.push({
          x: flat ? (way > 0 ? b.minX + 1.5 : b.maxX - 1.5) : near ? b.minX + inset : b.maxX - inset,
          z: flat ? (near ? b.minZ + inset : b.maxZ - inset) : way > 0 ? b.minZ + 1.5 : b.maxZ - 1.5,
          dx: flat ? way : 0, dz: flat ? 0 : way, from: random() * length, length, pace: 0.9 + random() * 0.7, seed: Math.floor(random() * 1000),
        });
      }
    }
  }

  clear() {
    this.walkers = [];
  }

  /** Someone crossing between the pavement and the bus. */
  walk(from: THREE.Vector3, to: THREE.Vector3, seed: number, away: boolean) {
    this.walkers.push({ from, to, t: 0, length: away ? 2.6 : 0.42, seed, away });
  }

  update(groups: Group[], near: THREE.Vector3, time: number, dt: number, sight: Sight) {
    this.sight = sight;
    this.counts = { people: 0, limbs: 0, brolly: 0, mane: 0, bag: 0 };
    for (const s of this.strollers) {
      // Out and back along the pavement, so nobody appears or vanishes
      const along = (s.from + time * s.pace) % (s.length * 2);
      const back = along > s.length;
      const at = back ? s.length * 2 - along : along;
      const x = s.x + s.dx * at, z = s.z + s.dz * at;
      if (Math.abs(x - near.x) + Math.abs(z - near.z) > 130) continue;
      this.person(x, z, Math.atan2(s.dx, s.dz) + (back ? Math.PI : 0), s.seed, time * s.pace * 5, 0, s.seed % 5 < 2);
    }
    for (const { spot, people, id } of groups) {
      people.forEach((person, i) => {
        const along = (i - (people.length - 1) / 2) * 0.75;
        const back = 0.7 + (i % 2) * 0.55;
        this.person(spot.x + spot.nz * along - spot.nx * back, spot.z - spot.nx * along - spot.nz * back, Math.atan2(spot.nx, spot.nz), person.id, 0, i === 0 || (id + i) % 3 === 0 ? 1 + Math.sin(time * 9 + i) * 0.35 : 0, false);
      });
    }
    this.walkers = this.walkers.filter((w) => {
      w.t += dt / w.length;
      if (w.t >= 1) return false;
      const x = THREE.MathUtils.lerp(w.from.x, w.to.x, w.t), z = THREE.MathUtils.lerp(w.from.z, w.to.z, w.t);
      const size = w.away ? Math.min(1, (1 - w.t) * 6) : 1;
      this.person(x, z, Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z), w.seed, w.t * w.length * 11, 0, false, size);
      return true;
    });
    const { counts } = this;
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = LIMBS.includes(name as Part) ? counts.limbs : name in counts ? counts[name as keyof typeof counts] : counts.people;
      mesh.visible = mesh.count > 0;
      sendOnly(mesh.instanceMatrix, mesh.count);
      sendOnly(mesh.instanceColor!, mesh.count);
    }
  }

  private person(x: number, z: number, heading: number, seed: number, stride: number, wave: number, brolly: boolean, size = 1) {
    const { meshes, seat, limb, matrix, counts } = this;
    if (counts.people >= MOST || !this.sight?.seesNear(x, z, 2.5)) return;
    const height = (0.92 + (seed % 7) * 0.025) * size;
    seat.position.set(x, 0.16 + Math.abs(Math.sin(stride)) * 0.03, z);
    seat.rotation.set(0, heading + (stride ? 0 : ((seed * 29) % 21) / 60 - 0.17), 0);
    seat.scale.setScalar(height);
    seat.updateMatrix();
    const i = counts.people++;
    const put = (name: Part, at: number, color: THREE.Color, m = seat.matrix) => {
      meshes[name].setMatrixAt(at, m);
      meshes[name].setColorAt(at, color);
    };
    const shirt = SHIRTS[(seed * 7) % SHIRTS.length];
    // Nobody is built or stands quite like anyone else
    const own = (n: number) => (((seed * 37 + n * 53) % 21) / 10 - 1) * Number(size === 1), idle = Number(!stride);
    limb.position.set(0, 0, 0);
    limb.rotation.set(0, 0, 0);
    limb.scale.set(1 + own(1) * 0.1, 1, 1 + own(2) * 0.12);
    limb.updateMatrix();
    put("body", i, shirt, matrix.multiplyMatrices(seat.matrix, limb.matrix));
    limb.scale.setScalar(1);
    put("head", i, SKIN[seed % SKIN.length]);
    put("hair", i, HAIR[seed % HAIR.length]);
    put("blob", i, DARK);
    if (seed % 5 > 2) put("mane", counts.mane++, HAIR[seed % HAIR.length]);
    for (const side of [-1, 1]) {
      const n = counts.limbs++;
      limb.position.set(side * (0.088 + own(3) * 0.008), 0.84, 0);
      limb.rotation.set(Math.sin(stride) * 0.55 * side + idle * own(3 + side) * 0.05, 0, idle * side * (0.03 + own(4) * 0.025));
      limb.updateMatrix();
      put("leg", n, LEGS[seed % LEGS.length], matrix.multiplyMatrices(seat.matrix, limb.matrix));
      limb.position.set(side * 0.225, 1.37, 0);
      if (side > 0 && wave) limb.rotation.set(0, 0, Math.PI - 0.35 - (wave - 1) * 1.6);
      else limb.rotation.set(side > 0 && brolly ? -2.4 : -Math.sin(stride) * 0.5 * side - idle * (0.08 + own(6 + side) * 0.12), 0, side * (0.12 + own(5) * 0.04));
      limb.updateMatrix();
      put("arm", n, shirt, matrix.multiplyMatrices(seat.matrix, limb.matrix));
      // Some have long sleeves
      put("hand", n, seed % 3 ? SKIN[seed % SKIN.length] : shirt, matrix);
      if (side < 0 && seed % 4 === 1 && !wave) put("bag", counts.bag++, BAGS[seed % BAGS.length], matrix);
    }
    if (brolly) put("brolly", counts.brolly++, BROLLIES[seed % BROLLIES.length]);
  }
}
