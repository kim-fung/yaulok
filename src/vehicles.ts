import * as THREE from "three";
import { CREAM, DOOR, DRESSED, RED, decalMaterial, decker, doorLeaf, minibus, sedan, soft, tram, van, type Look, type Parts } from "./bodies.ts";
import { box, city, daylight, mats, merge, paint, sendOnly, shadow, siren, tube } from "./materials.ts";
import { DRIVER, OFFICER, lookOf, statue } from "./figures.ts";
import type { Place, PlaceId } from "./plan.ts";
import type { Sight } from "./sight.ts";
import { SEATS, type Sim } from "./sim.ts";
import { minibusBoard, minibusCard } from "./textures.ts";
import { CARS, type Car, type CarKind } from "./traffic.ts";

const LOOKS: Record<CarKind, (place: PlaceId) => Look> = {
  // Taxis are red in town and green in the New Territories
  taxi: (place) => sedan(place === "hills" ? "green" : "red"), car: () => sedan("car"), van, decker, rival: () => minibus(false), tram,
};
const PAINTS = [0xb9bcc0, 0x15171a, 0x23344f, 0x6b7075, 0x541419, 0xd8d6ce, 0x1d3529].map((color) => new THREE.Color(color));
/** Most trams are wrapped in somebody's colours. */
const TRAMS = [0x11563a, 0x8f1f1c, 0x11563a, 0xc9951f, 0x1f4a86].map((color) => new THREE.Color(color));
const BRAKES = [new THREE.Color(0.3, 0.006, 0.008), new THREE.Color(1.9, 0.02, 0.05)];

/** Light on the road ahead of a vehicle whose front is this far from its middle. */
const beam = (front: number, wide = 5.4, long = 13, bright = 1) => paint(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.045, front + long / 2 - 0.3), new THREE.Color(0.3, 0.27, 0.21).multiplyScalar(bright), true);

/** The colour of the nth car, van or tram. */
const paintOf = (kind: CarKind, n: number) => kind === "tram" ? TRAMS[n % TRAMS.length] : PAINTS[(n * 3 + (kind === "van" ? 5 : 0)) % PAINTS.length];

/** Everybody else on the road. */
export class Cars {
  private sets = new Map<CarKind, { meshes: THREE.InstancedMesh[]; tail: THREE.InstancedMesh; paint: THREE.InstancedMesh }>();
  private seat = new THREE.Object3D();

  private place: Place;

  constructor(scene: THREE.Scene, cars: Car[], place: Place) {
    this.place = place;
    this.seat.rotation.order = "YXZ";
    const decal = decalMaterial();
    for (const kind of Object.keys(LOOKS) as CarKind[]) {
      const count = cars.filter((c) => c.kind === kind).length;
      if (!count) continue;
      const look = LOOKS[kind](place.id), { length, width } = CARS[kind];
      const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.frustumCulled = false;
        scene.add(mesh);
        return mesh;
      };
      const meshes = [
        add(shadow(width + 0.75, length + 0.7, 0, 0, 0.03), mats.shadow), ...DRESSED.map(([part, material]) => add(merge(look[part]), material)),
        add(merge(look.decal), decal), add(beam(length / 2), mats.beam),
      ];
      const tail = add(merge(look.tail), new THREE.MeshBasicMaterial());
      if (kind === "car" || kind === "van" || kind === "tram") for (let i = 0; i < count; i++) meshes[1].setColorAt(i, paintOf(kind, i));
      // Made now, as there may be none in sight at first
      for (let i = 0; i < count; i++) tail.setColorAt(i, BRAKES[0]);
      // Every part of a car is in the same place
      for (const mesh of meshes) mesh.instanceMatrix = tail.instanceMatrix;
      this.sets.set(kind, { meshes: [...meshes, tail], tail, paint: meshes[1] });
    }
  }

  dispose() {
    for (const { meshes } of this.sets.values()) for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }

  update(cars: Car[], time: number, sight: Sight) {
    const { seat } = this;
    const next = new Map<CarKind, number>(), drawn = new Map<CarKind, number>();
    for (const car of cars) {
      const set = this.sets.get(car.kind);
      if (!set) continue;
      const n = next.get(car.kind) ?? 0, i = drawn.get(car.kind) ?? 0;
      next.set(car.kind, n + 1);
      // Big enough to include the light it throws ahead
      if (!sight.seesNear(car.x, car.z, 18)) continue;
      drawn.set(car.kind, i + 1);
      const { y, pitch, roll } = this.place.stand(car.z, car.heading, CARS[car.kind].length * 0.3);
      seat.position.set(car.x, y, car.z);
      seat.rotation.set(pitch, car.heading, roll + (car.dazed > 0 ? Math.sin(time * 30) * 0.03 * car.dazed : 0));
      seat.updateMatrix();
      set.tail.setMatrixAt(i, seat.matrix);
      set.tail.setColorAt(i, BRAKES[Number(car.braking)]);
      if (set.paint.instanceColor) set.paint.setColorAt(i, paintOf(car.kind, n));
    }
    for (const [kind, { meshes, tail, paint }] of this.sets) {
      const count = drawn.get(kind) ?? 0;
      for (const mesh of meshes) {
        mesh.count = count;
        mesh.visible = count > 0;
      }
      sendOnly(tail.instanceMatrix, count);
      for (const { instanceColor } of [tail, paint]) if (instanceColor) sendOnly(instanceColor, count);
    }
  }
}

/** How big people look in the seats, and how high their feet would be. */
const SEATED = { size: 0.84, up: 0.86 };

/** Our own minibus, with a lit cabin that fills up as people board. */
export class Minibus {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private riders: THREE.Mesh[] = [];
  private brake = new THREE.MeshBasicMaterial();
  /** The painted parts, with which take the roof colour (1) and the body colour (2). */
  private shells: { colors: THREE.BufferAttribute; parts: Uint8Array }[] = [];
  private cabin = city({ vertexColors: true, emissive: 0xe8f2e0 }, { lamplit: true });
  private boards: { material: THREE.MeshBasicMaterial; draw: typeof minibusBoard }[] = [];
  /** Two leaves, the second hung from the first. */
  private door = [new THREE.Group(), new THREE.Group()];
  private open = 0;
  private lean = 0;
  private pitch = 0;
  private last = 0;
  private headlight = new THREE.SpotLight(0xfff0d8, 420, 60, 0.5, 0.8, 1.5);

  constructor(scene: THREE.Scene) {
    const look = minibus(true);
    this.root.rotation.order = "YXZ";
    const cabin = this.cabin;
    const glass = new THREE.MeshStandardMaterial({ color: 0x142023, roughness: 0.055, metalness: 0.1, envMapIntensity: 3.5, transparent: true, opacity: 0.6, depthWrite: false });
    const body = merge(look.paint);
    for (const [part, material] of DRESSED) this.body.add(new THREE.Mesh(part === "paint" ? body : merge(look[part]), part === "glass" ? glass : material));
    this.body.add(new THREE.Mesh(merge(look.decal), decalMaterial()), new THREE.Mesh(merge(look.tail), this.brake));

    // Inside: a floor, rows of vinyl seats with grab handles, poles, the dashboard and the driver
    const inside: Parts = [box(1.98, 0.05, 6.2, 0, 0.8, 0, 0x33363a), box(1.86, 0.03, 5.9, 0, 2.33, -0.1, 0xb9b7aa), soft(1.8, 0.3, 0.42, 0, 1.2, 2.98, 0x1e2022, 0.08), box(1.7, 0.42, 0.05, 0, 1.2, -3.2, 0x5a564a)];
    for (let i = 0; i < SEATS; i++) {
      const { x, z } = seatAt(i);
      inside.push(soft(0.41, 0.6, 0.1, x, 1.2, z - 0.2, 0x6a1c22, 0.045), soft(0.41, 0.1, 0.4, x, 0.98, z, 0x6a1c22, 0.04), soft(0.38, 0.13, 0.115, x, 1.45, z - 0.2, 0xa8a08c, 0.04, 1));
    }
    for (const x of [-0.12, 0.12]) for (const z of [-1.6, 0.5]) inside.push(tube(0.016, 1.36, x, 1.66, z, 0xc8a63a, 7));
    for (const x of [-0.42, 0.42]) inside.push(paint(new THREE.CylinderGeometry(0.014, 0.014, 5, 6).rotateX(Math.PI / 2).translate(x, 2.24, -0.4), 0xc8c8c4));
    inside.push(statue(DRIVER, { arms: [1.25, 1.25], legs: false }).scale(SEATED.size, SEATED.size, SEATED.size).translate(-0.48, SEATED.up, 2.36), soft(0.44, 0.7, 0.1, -0.48, 1.42, 2.1, 0x26282b, 0.045), paint(new THREE.TorusGeometry(0.2, 0.018, 6, 20).rotateX(-0.9).translate(-0.48, 1.42, 2.72), 0x0c0c0c));
    this.body.add(new THREE.Mesh(merge(inside), cabin));
    this.body.add(new THREE.Mesh(merge([-0.45, 0.45].map((x) => box(0.09, 0.03, 4.6, x, 2.3, -0.4, new THREE.Color(0.95, 1.05, 0.95)))), mats.lit));

    const board = (draw: typeof minibusBoard, bright: number, w: number, h: number, x: number, y: number, z: number, turn: number) => {
      const material = new THREE.MeshBasicMaterial({ map: draw("有落", "16座") });
      material.color.setScalar(bright);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = turn;
      this.boards.push({ material, draw });
      this.body.add(mesh);
    };
    board(minibusBoard, 0.95, 0.97, 0.333, 0, 2.7, 2.974, 0);
    board(minibusCard, 0.78, 0.7, 0.35, 0.015, 1.655, -3.262, Math.PI);

    // The door is on the left, beside the kerb, and folds inwards
    const { panel, trim, pane } = doorLeaf();
    for (const leaf of this.door) leaf.add(new THREE.Mesh(panel, mats.shiny), new THREE.Mesh(trim, mats.props), new THREE.Mesh(pane, glass));
    this.door[0].position.set(1.012, 0, DOOR.to);
    this.door[1].position.z = -DOOR.leaf - 0.004;
    this.door[0].add(this.door[1]);
    this.body.add(this.door[0]);
    const [roof, cream] = [RED, CREAM].map((color) => new THREE.Color(color).toArray(new Float32Array(3)));
    for (const geometry of [body, panel]) {
      const colors = geometry.attributes.color as THREE.BufferAttribute;
      const is = (i: number, c: ArrayLike<number>) => Math.abs(colors.getX(i) - c[0]) + Math.abs(colors.getY(i) - c[1]) < 1e-4;
      this.shells.push({ colors, parts: Uint8Array.from({ length: colors.count }, (_, i) => (is(i, roof) ? 1 : is(i, cream) ? 2 : 0)) });
    }

    for (let i = 0; i < SEATS; i++) {
      const { x, z } = seatAt(i);
      const person = new THREE.Mesh(statue(lookOf(i * 3 + 2), { legs: false }), cabin);
      // No two people sit quite the same
      const [tall, wide, turn] = [1.7, 2.9, 4.3].map((k) => Math.sin((i + 1) * k));
      person.position.set(x, SEATED.up, z);
      person.rotation.set(0, turn * 0.22, wide * 0.03);
      person.scale.setScalar(SEATED.size * (1 + tall * 0.03));
      this.riders.push(person);
      this.body.add(person);
    }
    this.headlight.position.set(0, 1.1, 3.4);
    this.headlight.target.position.set(0, -1.2, 20);
    this.root.add(this.body, this.headlight, this.headlight.target);
    this.root.add(new THREE.Mesh(shadow(2.8, 7.5, 0, 0, 0.03), mats.shadow), new THREE.Mesh(beam(3.4, 9, 34, 1.4), mats.beam));
    scene.add(this.root);
  }
  /** Puts on a coat of paint and a destination board. */
  dress([roof, cream]: [string, string], [zh, sub]: [string, string]) {
    const [a, b] = [new THREE.Color(roof), new THREE.Color(cream)];
    for (const { colors, parts } of this.shells) {
      parts.forEach((part, i) => {
        const color = part === 1 ? a : b;
        if (part) colors.setXYZ(i, color.r, color.g, color.b);
      });
      colors.needsUpdate = true;
    }
    for (const { material, draw } of this.boards) {
      material.map?.dispose();
      material.map = draw(zh, sub);
    }
  }

  /** Where people get on and off, in the world. */
  doorway() {
    return this.root.localToWorld(new THREE.Vector3(1.3, 0, 1.2));
  }

  update({ bus, doors, riders, isBeeping, place }: Sim, braking: boolean, time: number, dt: number) {
    const { y, pitch, roll } = place.stand(bus.z, bus.heading, 2.1);
    this.root.position.set(bus.x, y, bus.z);
    this.root.rotation.set(pitch, bus.heading, roll);
    const pace = bus.forward;
    const push = dt > 0 ? (pace - this.last) / dt : 0;
    this.last = pace;
    const ease = Math.min(1, dt * 7);
    this.pitch += (THREE.MathUtils.clamp(-push * 0.0045, -0.05, 0.07) - this.pitch) * ease;
    this.lean += (THREE.MathUtils.clamp(bus.steer * pace * 0.0045, -0.09, 0.09) - this.lean) * ease;
    this.body.rotation.set(this.pitch, 0, this.lean);
    this.body.position.y = Math.sin(time * 23) * 0.006 + (isBeeping ? Math.sin(time * 61) * 0.008 : 0);
    this.open += (Number(doors) - this.open) * Math.min(1, dt * 12);
    this.door[0].rotation.y = this.open * 1.45;
    this.door[1].rotation.y = -this.open * 2.9;
    this.cabin.emissiveIntensity = 0.75 - daylight.value * 0.55;
    this.brake.color.copy(BRAKES[Number(braking)]);
    this.riders.forEach((person, i) => {
      person.visible = i < riders.length;
      person.position.y = SEATED.up + Math.abs(Math.sin(time * 5 + i * 1.7)) * Math.min(0.03, Math.abs(pace) * 0.002);
    });
  }
}

/** The back row fills first, where it can be seen through the rear window. */
function seatAt(i: number) {
  const row = Math.floor(i / 4), column = i % 4;
  return { x: [-0.7, -0.27, 0.27, 0.7][column], z: -2.35 + row * 1.15 };
}

/** The motorcycle and officer of a speed check. */
export function speedCheck() {
  const group = new THREE.Group();
  const bike = merge([
    ...[-0.75, 0.75].map((x) => paint(new THREE.TorusGeometry(0.3, 0.08, 6, 14).translate(x, 0.48, -1), 0x141414)),
    soft(1.2, 0.35, 0.3, 0, 0.85, -1, 0xf1f3f5, 0.1), box(0.5, 0.6, 0.45, -0.55, 1.15, -1, 0xf1f3f5), tube(0.03, 0.8, 0.6, 1.1, -1, 0x333333, 5),
    // The officer, holding a speed gun
    statue(OFFICER, { arms: [1.45, 0.3] }).scale(1.25, 1.25, 1.25).translate(1.6, 0, -0.5), soft(0.12, 0.17, 0.24, 1.37, 1, -0.06, 0x222222, 0.03),
    box(1.5, 0.95, 0.06, -1.9, 0.85, -0.4, 0x1a4fb0),
  ]);
  const blue = new THREE.MeshBasicMaterial(), red = new THREE.MeshBasicMaterial();
  const [blueLight, redLight] = [0x4a7aff, 0xff3a2a].map((color) => new THREE.Color(color).multiplyScalar(60));
  group.add(new THREE.Mesh(bike, mats.shiny), new THREE.Mesh(box(0.2, 0.16, 0.2, -0.68, 1.62, -1, 0xffffff), blue), new THREE.Mesh(box(0.2, 0.16, 0.2, -0.42, 1.62, -1, 0xffffff), red));
  return {
    group,
    /** Out of sight, or with its lamp flashing. */
    update(time: number) {
      if (!group.visible) {
        siren.tint.value.setScalar(0);
        return;
      }
      const on = Math.sin(time * 14) > 0;
      if (on) blue.color.setRGB(0.6, 1.4, 7);
      else blue.color.setRGB(0.02, 0.03, 0.2);
      if (on) red.color.setRGB(0.2, 0.02, 0.02);
      else red.color.setRGB(6, 0.4, 0.3);
      siren.tint.value.copy(on ? blueLight : redLight);
      group.updateMatrixWorld();
      group.localToWorld(siren.at.value.set(-0.5, 2.4, 0.4));
    },
  };
}
