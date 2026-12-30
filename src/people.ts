import * as THREE from "three";
import { EYES, JOINTS, ON_HEAD, PARTS, WHITE, hairUnder, lookOf, type Part } from "./figures.ts";
import { city, mats, merge, paint, sendOnly } from "./materials.ts";
import { PAVEMENT, seeded, type Place } from "./plan.ts";
import type { Sight } from "./sight.ts";
import type { Group } from "./sim.ts";

const MOST = 260;
/** How big everyone is beside the buildings and buses. */
const SIZE = 1.13;
const BROLLIES = [0xe2604f, 0x5a9bd4, 0xf0b73f, 0x64b88f, 0xee8fae, 0xf3ede2].map((color) => new THREE.Color(color));
const BAGS = [0xf3ede2, 0xe2604f, 0xb0946c].map((color) => new THREE.Color(color));

const white = (g: THREE.BufferGeometry) => paint(g, 0xffffff);
const THINGS = {
  /** Hangs from a hand. */
  bag: merge([white(new THREE.BoxGeometry(0.075, 0.2, 0.19).translate(0, -0.43, 0)), paint(new THREE.TorusGeometry(0.05, 0.008, 4, 10).rotateY(Math.PI / 2).translate(0, -0.325, 0), 0x8a8a8a)]),
  /** The striped bag that everyone's grandmother has. */
  striped: merge([
    ...[0xffffff, 0xd8483e, 0xffffff, 0x3f6fc0, 0xffffff].map((color, i) => paint(new THREE.BoxGeometry(0.115, 0.044, 0.25).translate(0, -0.35 - i * 0.044, 0), color)),
    paint(new THREE.TorusGeometry(0.055, 0.009, 4, 10).rotateY(Math.PI / 2).translate(0, -0.315, 0), 0xd8483e),
  ]),
  /** Held out to one side, and leaning back over the head. */
  brolly: merge([
    white(new THREE.SphereGeometry(0.6, 16, 6, 0, Math.PI * 2, 0, 1.2).scale(1, 0.7, 1).translate(0, 0.52, 0)),
    paint(new THREE.CylinderGeometry(0.011, 0.011, 1.02, 6).translate(0, 0.42, 0), 0xc8c4bc), paint(new THREE.SphereGeometry(0.024, 6, 5).translate(0, 0.955, 0), 0xc8c4bc),
  ]).rotateX(-0.145).rotateZ(0.21).translate(0.316, 0.75, 0.214),
  blob: new THREE.PlaneGeometry(0.8, 0.7).rotateX(-Math.PI / 2).translate(0, 0.015, 0),
};
type Name = Part | keyof typeof THINGS;
/** Too small to see from further than this. */
const FINE = new Set<Name>(["eyes", "glasses", "tash", "collar", "bag"]), FAR = 45;
const TWO_EACH = new Set<Name>(["leg", "shoe", "sleeve", "arm", "hand"]);

interface Stroller { x: number; z: number; dx: number; dz: number; from: number; length: number; pace: number; seed: number }
interface Walker { from: THREE.Vector3; to: THREE.Vector3; t: number; length: number; seed: number; away: boolean; regular?: string }
interface Way { /** How far through their steps they are, or 0 if they are standing. */ stride?: number; /** How keenly they are waving. */ wave?: number; brolly?: boolean; size?: number; regular?: string; /** What they are watching. */ watch?: THREE.Vector3 }

/** Everyone on foot, drawn together. */
export class People {
  private meshes = {} as Record<Name, { mesh: THREE.InstancedMesh; matrices: THREE.TypedArray; colors: THREE.TypedArray; count: number; fine: boolean }>;
  private shown = 0;
  private time = 0;
  private far = false;
  private seat = new THREE.Object3D();
  private limb = new THREE.Object3D();
  private head = new THREE.Matrix4();
  private matrix = new THREE.Matrix4();
  private sight?: Sight;
  private strollers: Stroller[] = [];
  private walkers: Walker[] = [];

  constructor(scene: THREE.Scene) {
    // Slightly shiny, as toys are
    const material = city({ vertexColors: true, roughness: 0.58 }, { tinge: 0.45 });
    for (const [name, geometry] of Object.entries({ ...PARTS, ...THINGS }) as [Name, THREE.BufferGeometry][]) {
      const mesh = new THREE.InstancedMesh(geometry, name === "blob" ? mats.shadow : material, TWO_EACH.has(name) ? MOST * 2 : MOST);
      mesh.frustumCulled = false;
      mesh.setColorAt(0, WHITE);
      scene.add(mesh);
      this.meshes[name] = { mesh, matrices: mesh.instanceMatrix.array, colors: mesh.instanceColor!.array, count: 0, fine: FINE.has(name) };
    }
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
          dx: flat ? way : 0, dz: flat ? 0 : way, from: random() * length, length, pace: 0.8 + random() * 0.6, seed: Math.floor(random() * 1000),
        });
      }
    }
  }

  clear() {
    this.walkers = [];
  }

  /** Someone crossing between the pavement and the bus. */
  walk(from: THREE.Vector3, to: THREE.Vector3, seed: number, away: boolean, regular?: string) {
    this.walkers.push({ from, to, t: 0, length: away ? 2.6 : 0.42, seed, away, regular });
  }

  update(groups: Group[], near: THREE.Vector3, time: number, dt: number, sight: Sight) {
    this.sight = sight;
    this.time = time;
    this.shown = 0;
    for (const slot of Object.values(this.meshes)) slot.count = 0;
    for (const s of this.strollers) {
      // Out and back along the pavement, so nobody appears or vanishes
      const along = (s.from + time * s.pace) % (s.length * 2);
      const back = along > s.length;
      const at = back ? s.length * 2 - along : along;
      const x = s.x + s.dx * at, z = s.z + s.dz * at;
      if (Math.abs(x - near.x) + Math.abs(z - near.z) > 130) continue;
      this.person(x, z, Math.atan2(s.dx, s.dz) + (back ? Math.PI : 0), s.seed, { stride: 1 + time * s.pace * 7.5, brolly: s.seed % 5 < 2 });
    }
    for (const { spot, people, id } of groups) {
      people.forEach((person, i) => {
        const along = (i - (people.length - 1) / 2) * 0.75;
        const back = 0.7 + (i % 2) * 0.55;
        this.person(spot.x + spot.nz * along - spot.nx * back, spot.z - spot.nx * along - spot.nz * back, Math.atan2(spot.nx, spot.nz), person.id, { wave: i === 0 || (id + i) % 3 === 0 ? 1 : 0, regular: person.regular, watch: near });
      });
    }
    this.walkers = this.walkers.filter((w) => {
      w.t += dt / w.length;
      if (w.t >= 1) return false;
      const x = THREE.MathUtils.lerp(w.from.x, w.to.x, w.t), z = THREE.MathUtils.lerp(w.from.z, w.to.z, w.t);
      this.person(x, z, Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z), w.seed, { stride: 1 + w.t * w.length * 13, size: w.away ? Math.min(1, (1 - w.t) * 6) : 1, regular: w.regular });
      return true;
    });
    for (const { mesh, count } of Object.values(this.meshes)) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) sendOnly(mesh.instanceMatrix, count);
      if (count) sendOnly(mesh.instanceColor!, count);
    }
  }

  private put(name: Name, color: THREE.Color, matrix: THREE.Matrix4) {
    const slot = this.meshes[name];
    if (this.far && slot.fine) return;
    const at = slot.count++, { elements } = matrix, { matrices, colors } = slot;
    for (let i = 0; i < 16; i++) matrices[at * 16 + i] = elements[i];
    colors[at * 3] = color.r;
    colors[at * 3 + 1] = color.g;
    colors[at * 3 + 2] = color.b;
  }

  private person(x: number, z: number, heading: number, seed: number, { stride = 0, wave = 0, brolly = false, size = 1, regular, watch }: Way) {
    if (this.shown >= MOST || !this.sight?.seesNear(x, z, 2.5)) return;
    this.shown++;
    this.far = Math.hypot(x - this.sight.eye.x, z - this.sight.eye.z) > FAR;
    const { seat, limb, matrix, head, time } = this, look = lookOf(seed, regular), own = seed * 1.7;
    const step = Math.sin(stride), idle = Number(!stride);
    // People who are waving bounce on the spot, and everyone else breathes
    const bounce = wave ? Math.sin(time * 7.5 + own) : 0, jump = Math.max(0, bounce) * 0.11;
    const squash = 1 + (stride ? 0.02 * Math.cos(stride * 2) : wave ? 0.05 * bounce : 0.012 * Math.sin(time * 2.4 + own));
    const scale = SIZE * look.tall * size;
    const ground = this.sight.high(z);
    seat.position.set(x, ground + 0.16 + (stride ? Math.abs(step) * 0.05 : jump) * scale, z);
    const facing = heading + idle * (((seed * 29) % 21) / 50 - 0.2);
    // Short legs make for a waddle
    seat.rotation.set(0, facing + step * 0.08, step * 0.075, "YXZ");
    seat.scale.set(scale / Math.sqrt(squash), scale * squash, scale / Math.sqrt(squash));
    seat.updateMatrix();
    const body = seat.matrix;
    const on = (px: number, py: number, pz: number, rx: number, ry: number, rz: number) => {
      limb.position.set(px, py, pz);
      limb.rotation.set(rx, ry, rz);
      limb.updateMatrix();
      return matrix.multiplyMatrices(body, limb.matrix);
    };
    this.put("blob", WHITE, on(0, (ground + 0.16 - seat.position.y) / (scale * squash), 0, 0, 0, 0));
    this.put("hips", look.legs, body);
    this.put("shirt", look.shirt, body);

    let turn = 0, nod = 0;
    if (stride) nod = Math.cos(stride * 2) * 0.035;
    else {
      const away = watch ? Math.hypot(watch.x - x, watch.z - z) : 99;
      // Everyone waiting watches for the bus. Otherwise they look around.
      if (watch && away < 38) turn = Math.atan2(Math.sin(Math.atan2(watch.x - x, watch.z - z) - facing), Math.cos(Math.atan2(watch.x - x, watch.z - z) - facing));
      else turn = Math.sin(time * 0.6 + own) * 0.5;
      turn = THREE.MathUtils.clamp(turn, -1.05, 1.05);
    }
    head.copy(on(0, JOINTS.neck, 0, nod, turn - step * 0.06, (stride ? -step * 0.05 : Math.sin(time * 1.1 + own) * 0.05) + (wave ? bounce * 0.05 : 0)));
    this.put("head", look.skin, head);
    this.put(hairUnder(look), look.hairColor, head);
    let sleeves = look.shirt;
    for (const [part, color] of look.extras) {
      this.put(part, color, ON_HEAD.has(part) ? head : body);
      if (part === "coat") sleeves = color;
    }
    const shut = (time * 0.28 + own * 0.37) % 1 < 0.035 ? 0.12 : 1;
    limb.position.set(0, EYES, 0);
    limb.rotation.set(0, 0, 0);
    limb.scale.set(1, shut, 1);
    limb.updateMatrix();
    limb.scale.setScalar(1);
    this.put("eyes", WHITE, matrix.multiplyMatrices(head, limb.matrix));

    for (const side of [-1, 1]) {
      on(side * JOINTS.hip[0], JOINTS.hip[1], 0, step * 0.75 * side, 0, idle * side * 0.05);
      this.put("leg", look.legs, matrix);
      this.put("shoe", look.shoes, matrix);
      const holds = brolly && side > 0;
      if (wave && side > 0) on(side * JOINTS.shoulder[0], JOINTS.shoulder[1], 0, -0.25, 0, Math.PI - 0.55 + bounce * 0.4);
      else on(side * JOINTS.shoulder[0], JOINTS.shoulder[1], 0, holds ? -1.7 : -step * 0.7 * side, 0, holds ? 0.6 : side * (0.3 + 0.12 * Math.max(0, bounce)));
      this.put("sleeve", sleeves, matrix);
      this.put("arm", look.long ? sleeves : look.skin, matrix);
      this.put("hand", look.skin, matrix);
      if (side < 0 && seed % 4 === 1 && !regular) this.put(seed % 8 === 1 ? "striped" : "bag", seed % 8 === 1 ? WHITE : BAGS[seed % BAGS.length], matrix);
    }
    if (brolly) this.put("brolly", BROLLIES[seed % BROLLIES.length], body);
  }
}
