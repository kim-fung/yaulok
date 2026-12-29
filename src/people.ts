import * as THREE from "three";
import { city, paint } from "./materials.ts";
import { PAVEMENT, seeded, type Place } from "./plan.ts";
import type { Group } from "./sim.ts";

const MOST = 260;
const SHIRTS = [0xd8523a, 0x3a6ab0, 0xe9e2d0, 0x4a8a5a, 0xc9a03a, 0x7a4a8a, 0x39424f, 0xd88aa8, 0x5a9aa8].map((c) => new THREE.Color(c));
const SKIN = [0xd9a888, 0xc99676, 0xe5b999].map((c) => new THREE.Color(c));
const HAIR = [0x14110f, 0x241a14, 0x14110f, 0x7a7470].map((c) => new THREE.Color(c));
const LEGS = [0x20242c, 0x3a4458, 0x5a5044, 0x1a1a1c].map((c) => new THREE.Color(c));
const BROLLIES = [0xc4242a, 0x2a5ab0, 0xe9c23a, 0x2f8a5a, 0x1c1c22, 0xd86a9a].map((c) => new THREE.Color(c));

const white = (g: THREE.BufferGeometry) => paint(g, 0xffffff);
const PARTS = {
  body: white(new THREE.CapsuleGeometry(0.19, 0.42, 3, 8).scale(1.12, 1, 0.8).translate(0, 1.13, 0)),
  head: white(new THREE.SphereGeometry(0.135, 9, 7).translate(0, 1.6, 0)),
  hair: white(new THREE.SphereGeometry(0.15, 9, 6, 0, 7, 0, 1.7).translate(0, 1.625, -0.02)),
  leg: white(new THREE.BoxGeometry(0.13, 0.8, 0.15).translate(0, -0.4, 0)),
  arm: white(new THREE.CapsuleGeometry(0.055, 0.5, 2, 5).translate(0, -0.28, 0)),
  brolly: white(new THREE.SphereGeometry(0.62, 10, 4, 0, 7, 0, 1.15).scale(1, 0.62, 1).translate(0, 1.78, 0)),
};

interface Stroller { x: number; z: number; dx: number; dz: number; from: number; length: number; pace: number; seed: number }
interface Walker { from: THREE.Vector3; to: THREE.Vector3; t: number; length: number; seed: number; away: boolean }

/** Everyone on foot, drawn together. */
export class People {
  private meshes: Record<keyof typeof PARTS, THREE.InstancedMesh>;
  private counts = { people: 0, limbs: 0, brollies: 0 };
  private seat = new THREE.Object3D();
  private limb = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private strollers: Stroller[] = [];
  private walkers: Walker[] = [];

  constructor(scene: THREE.Scene) {
    const material = city({ vertexColors: true });
    this.meshes = Object.fromEntries(Object.entries(PARTS).map(([name, geometry]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, name === "leg" || name === "arm" ? MOST * 2 : MOST);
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

  update(groups: Group[], near: THREE.Vector3, time: number, dt: number) {
    this.counts = { people: 0, limbs: 0, brollies: 0 };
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
    const { people, limbs, brollies } = this.counts;
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = name === "leg" || name === "arm" ? limbs : name === "brolly" ? brollies : people;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private person(x: number, z: number, heading: number, seed: number, stride: number, wave: number, brolly: boolean, size = 1) {
    const { meshes, seat, limb, matrix, counts } = this;
    if (counts.people >= MOST) return;
    const height = (0.92 + (seed % 7) * 0.025) * size;
    seat.position.set(x, 0.16 + Math.abs(Math.sin(stride)) * 0.03, z);
    seat.rotation.set(0, heading, 0);
    seat.scale.setScalar(height);
    seat.updateMatrix();
    const i = counts.people++;
    const put = (name: keyof typeof PARTS, at: number, color: THREE.Color, m = seat.matrix) => {
      meshes[name].setMatrixAt(at, m);
      meshes[name].setColorAt(at, color);
    };
    const shirt = SHIRTS[(seed * 7) % SHIRTS.length];
    put("body", i, shirt);
    put("head", i, SKIN[seed % SKIN.length]);
    put("hair", i, HAIR[seed % HAIR.length]);
    for (const side of [-1, 1]) {
      const n = counts.limbs++;
      limb.position.set(side * 0.09, 0.84, 0);
      limb.rotation.set(Math.sin(stride) * 0.55 * side, 0, 0);
      limb.updateMatrix();
      put("leg", n, LEGS[seed % LEGS.length], matrix.multiplyMatrices(seat.matrix, limb.matrix));
      limb.position.set(side * 0.25, 1.4, 0);
      if (side > 0 && wave) limb.rotation.set(0, 0, Math.PI - 0.35 - (wave - 1) * 1.6);
      else limb.rotation.set(side > 0 && brolly ? -2.4 : -Math.sin(stride) * 0.5 * side, 0, side * 0.12);
      limb.updateMatrix();
      put("arm", n, shirt, matrix.multiplyMatrices(seat.matrix, limb.matrix));
    }
    if (brolly) put("brolly", counts.brollies++, BROLLIES[seed % BROLLIES.length]);
  }
}
