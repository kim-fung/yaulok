import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ball, box, city, mats, merge, paint, tube } from "./materials.ts";
import { SEATS, type Sim } from "./sim.ts";
import { CARS, type Car, type CarKind } from "./traffic.ts";
import { canvasTexture, minibusBoard } from "./textures.ts";

type Parts = THREE.BufferGeometry[];
const WHITE = new THREE.Color(2.2, 2.05, 1.7);
const WARM = new THREE.Color(0.95, 0.72, 0.42);
const CREAM = 0xefe6cc;
const RED = 0xc4161c;
const GLASS = 0x11181f;

const soft = (w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, radius = 0.14) =>
  paint(new RoundedBoxGeometry(w, h, d, 2, radius).translate(x, y, z), color);

/** A side view, drawn as forward distance and height, given a width. */
function shell(points: [number, number][], width: number, color: THREE.ColorRepresentation) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  return paint(new THREE.ExtrudeGeometry(shape, { depth: width - 0.16, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 })
    .translate(0, 0, -(width - 0.16) / 2).rotateY(-Math.PI / 2), color);
}

const wheels = (solid: Parts, places: number[], width: number, radius = 0.33) => {
  for (const z of places) for (const side of [-1, 1]) {
    solid.push(
      paint(new THREE.CylinderGeometry(radius, radius, 0.24, 14).rotateZ(Math.PI / 2).translate(side * (width / 2 - 0.1), radius, z), 0x121212),
      paint(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.26, 10).rotateZ(Math.PI / 2).translate(side * (width / 2 - 0.09), radius, z), 0x9a9c9e));
  }
};

/** What does not depend on the vehicle being ours: the body, its lights, and its brake lights. */
interface Look { solid: Parts; lit: Parts; tail: Parts }

function sedan(taxi: boolean): Look {
  const body = taxi ? 0xc8141a : 0xffffff;
  const solid = [
    shell([[-2.2, 0.32], [2.2, 0.32], [2.24, 0.72], [1.2, 0.92], [-1.4, 0.95], [-2.22, 0.88]], 1.78, body),
    shell([[-1.45, 0.92], [1.12, 0.9], [0.5, 1.4], [-1.0, 1.42]], 1.52, GLASS),
    soft(1.42, 0.1, 1.55, 0, 1.46, -0.26, taxi ? 0xd4d7da : body, 0.04),
    box(1.7, 0.16, 0.1, 0, 0.42, 2.26, 0x1a1a1a), box(1.7, 0.16, 0.1, 0, 0.42, -2.24, 0x1a1a1a),
    box(0.55, 0.13, 0.04, 0, 0.6, -2.29, 0xd9b52a),
  ];
  wheels(solid, [1.4, -1.35], 1.78);
  const lit = [box(0.4, 0.16, 0.06, 0.62, 0.68, 2.27, WHITE), box(0.4, 0.16, 0.06, -0.62, 0.68, 2.27, WHITE)];
  if (taxi) lit.push(soft(0.62, 0.17, 0.22, 0, 1.6, -0.1, new THREE.Color(0.95, 0.9, 0.75), 0.04));
  return { solid, lit, tail: [box(0.36, 0.17, 0.05, 0.66, 0.72, -2.29, 0xffffff), box(0.36, 0.17, 0.05, -0.66, 0.72, -2.29, 0xffffff)] };
}

function van(): Look {
  const solid = [
    soft(1.9, 1.5, 3.2, 0, 1.25, -0.85, 0xffffff), shell([[0.7, 0.35], [2.45, 0.35], [2.48, 1.0], [1.95, 1.75], [0.7, 1.8]], 1.84, 0xffffff),
    shell([[1.0, 1.08], [2.36, 1.08], [1.95, 1.66], [1.0, 1.7]], 1.9, GLASS), box(1.5, 0.6, 0.05, 0, 1.45, -2.46, GLASS),
  ];
  wheels(solid, [1.55, -1.5], 1.9, 0.36);
  return { solid, lit: [box(0.34, 0.2, 0.06, 0.66, 0.75, 2.52, WHITE), box(0.34, 0.2, 0.06, -0.66, 0.75, 2.52, WHITE)], tail: [box(0.16, 0.42, 0.05, 0.82, 0.95, -2.47, 0xffffff), box(0.16, 0.42, 0.05, -0.82, 0.95, -2.47, 0xffffff)] };
}

function decker(): Look {
  const solid = [soft(2.4, 3.95, 10.4, 0, 2.3, 0, 0xc01a1e, 0.2), box(2.44, 0.28, 10.1, 0, 2.42, 0, CREAM), box(1.9, 1.2, 0.06, 0, 1.6, 5.2, GLASS), box(1.7, 0.7, 0.06, 0, 3.4, -5.2, GLASS)];
  wheels(solid, [3.3, -3.1], 2.4, 0.48);
  const lit = [box(0.36, 0.24, 0.06, 0.85, 0.75, 5.22, WHITE), box(0.36, 0.24, 0.06, -0.85, 0.75, 5.22, WHITE), box(1.7, 0.32, 0.06, 0, 2.62, 5.22, new THREE.Color(1.5, 0.95, 0.2)), box(2, 0.9, 0.06, 0, 3.45, 5.21, WARM)];
  for (let i = 0; i < 7; i++) for (const y of [1.72, 3.42]) lit.push(box(2.46, 0.78, 1.18, 0, y, -4 + i * 1.33, WARM));
  return { solid, lit, tail: [box(0.2, 0.5, 0.05, 1, 1, -5.22, 0xffffff), box(0.2, 0.5, 0.05, -1, 1, -5.22, 0xffffff)] };
}

function minibusBase(solid: Parts, lit: Parts) {
  solid.push(
    soft(2.06, 1.0, 6.7, 0, 0.95, 0, CREAM, 0.16), box(2.1, 0.14, 6.3, 0, 1.12, 0, RED),
    box(2.0, 0.22, 0.12, 0, 0.5, 3.36, 0x2b2b2b), box(2.0, 0.22, 0.12, 0, 0.5, -3.36, 0x2b2b2b),
    soft(2.08, 0.36, 6.6, 0, 2.5, -0.05, RED, 0.16), soft(1.5, 0.2, 2, 0, 2.72, -1.2, 0xd9d4c4, 0.08),
    box(0.62, 0.14, 0.04, 0, 0.72, -3.4, 0xd9b52a), box(0.62, 0.14, 0.04, 0, 0.72, 3.4, 0xe9e9e4),
  );
  wheels(solid, [2.1, -2.05], 2.06, 0.37);
  for (const side of [-1, 1]) {
    lit.push(box(0.36, 0.22, 0.06, side * 0.72, 0.84, 3.37, WHITE));
    solid.push(box(0.05, 0.3, 0.16, side * 1.24, 1.75, 3.05, 0x222222), box(0.26, 0.04, 0.04, side * 1.12, 1.9, 3.1, 0x222222));
  }
}
const minibusTail = () => [-1, 1].map((side) => box(0.2, 0.42, 0.06, side * 0.84, 1.0, -3.37, 0xffffff));

function rival(): Look {
  const solid: Parts = [box(1.98, 0.95, 6.3, 0, 1.88, 0, GLASS)], lit: Parts = [];
  minibusBase(solid, lit);
  for (let i = 0; i < 5; i++) lit.push(box(2.02, 0.68, 0.98, 0, 1.88, -2.5 + i * 1.12, new THREE.Color(0.55, 0.68, 0.62)));
  return { solid, lit, tail: minibusTail() };
}

const LOOKS: Record<CarKind, () => Look> = { taxi: () => sedan(true), car: () => sedan(false), van, decker, rival };
const PAINTS = [0xd8dadd, 0x1c1f24, 0x2f4a78, 0x7c8288, 0x6a1a22, 0xe9e6dc, 0x274a3c];
const BRAKES = [new THREE.Color(0.9, 0.05, 0.04), new THREE.Color(4.5, 0.25, 0.15)];

const poolShape = () => {
  const g = new THREE.PlaneGeometry(3.6, 7).rotateX(-Math.PI / 2).translate(0, 0.05, 4.6);
  return paint(g, new THREE.Color(0.32, 0.29, 0.22), true);
};

/** Everybody else on the road. */
export class Cars {
  private sets = new Map<CarKind, { meshes: THREE.InstancedMesh[]; tail: THREE.InstancedMesh; half: number }>();
  private seat = new THREE.Object3D();

  constructor(scene: THREE.Scene, cars: Car[]) {
    for (const kind of Object.keys(LOOKS) as CarKind[]) {
      const count = cars.filter((c) => c.kind === kind).length;
      if (!count) continue;
      const look = LOOKS[kind]();
      const body = new THREE.InstancedMesh(merge(look.solid), mats.shiny, count);
      const lit = new THREE.InstancedMesh(merge(look.lit), mats.lit, count);
      const pool = new THREE.InstancedMesh(poolShape().translate(0, 0, CARS[kind].length / 2 - 2.2), mats.pool, count);
      const tail = new THREE.InstancedMesh(merge(look.tail), new THREE.MeshBasicMaterial(), count);
      if (kind === "car" || kind === "van") for (let i = 0; i < count; i++) body.setColorAt(i, new THREE.Color(PAINTS[(i * 3 + (kind === "van" ? 5 : 0)) % PAINTS.length]));
      for (const mesh of [body, lit, pool, tail]) {
        mesh.frustumCulled = false;
        scene.add(mesh);
      }
      this.sets.set(kind, { meshes: [body, lit, pool, tail], tail, half: 0 });
    }
  }

  dispose() {
    for (const { meshes } of this.sets.values()) for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }

  update(cars: Car[], time: number) {
    const { seat } = this;
    const next = new Map<CarKind, number>();
    for (const car of cars) {
      const set = this.sets.get(car.kind);
      if (!set) continue;
      const i = next.get(car.kind) ?? 0;
      next.set(car.kind, i + 1);
      seat.position.set(car.x, 0, car.z);
      seat.rotation.set(0, car.heading, car.dazed > 0 ? Math.sin(time * 30) * 0.03 * car.dazed : 0);
      seat.updateMatrix();
      for (const mesh of set.meshes) mesh.setMatrixAt(i, seat.matrix);
      set.tail.setColorAt(i, BRAKES[Number(car.braking)]);
    }
    for (const { meshes, tail } of this.sets.values()) {
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
      tail.instanceColor!.needsUpdate = true;
    }
  }
}

const SHIRTS = [0xd8523a, 0x3a6ab0, 0xe9e2d0, 0x4a8a5a, 0xc9a03a, 0x7a4a8a, 0x2c3440, 0xd88aa8];

/** Our own minibus, with a lit cabin that fills up as people board. */
export class Minibus {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private riders: THREE.Group[] = [];
  private brake = new THREE.MeshBasicMaterial();
  /** The body as built, with which parts take the roof colour (1) and the body colour (2). */
  private shell!: { colors: THREE.BufferAttribute; parts: Uint8Array };
  private boards: THREE.MeshBasicMaterial[] = [];
  private door: THREE.Mesh;
  private open = 0;
  private lean = 0;
  private pitch = 0;
  private last = 0;
  private wheel = 0;
  private headlight = new THREE.SpotLight(0xfff0d0, 900, 70, 0.5, 0.75, 1.5);

  constructor(scene: THREE.Scene) {
    const solid: Parts = [], lit: Parts = [];
    minibusBase(solid, lit);
    // The cabin is open between the pillars, so that everyone inside can be seen
    for (const side of [-1, 1]) for (const z of [-3.15, -1.95, -0.75, 0.45, 1.65, 2.75]) solid.push(box(0.07, 0.95, 0.12, side * 0.98, 1.9, z, CREAM));
    for (const side of [-1, 1]) solid.push(box(0.12, 0.95, 0.1, side * 0.94, 1.9, 3.12, CREAM), box(0.35, 0.95, 0.08, side * 0.83, 1.9, -3.2, CREAM));
    solid.push(box(1.9, 0.06, 6.2, 0, 1.3, 0, 0x4a4d50));
    lit.push(box(1.2, 0.05, 5.4, 0, 2.31, -0.2, new THREE.Color(0.75, 0.95, 0.85)));
    const seats: Parts = [];
    for (let i = 0; i < SEATS; i++) {
      const { x, z } = seatAt(i);
      seats.push(soft(0.42, 0.36, 0.1, x, 1.5, z - 0.22, 0x7a1f24, 0.04));
    }
    seats.push(ball(0.13, 0.5, 2.02, 2.35, 0xc99a7a), soft(0.42, 0.5, 0.26, 0.5, 1.65, 2.35, 0x9ab0c8, 0.08), ball(0.14, 0.5, 2.08, 2.32, 0x1c1a1a));
    const glass = new THREE.MeshStandardMaterial({ color: 0x5a7a80, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.2, depthWrite: false });
    const panes = merge([
      paint(new THREE.BoxGeometry(1.8, 0.92, 0.03).rotateX(-0.12).translate(0, 1.9, 3.2), 0xffffff), box(1.5, 0.85, 0.03, 0, 1.9, -3.24, 0xffffff),
      box(0.03, 0.9, 6, 1, 1.9, -0.1, 0xffffff), box(0.03, 0.9, 6, -1, 1.9, -0.1, 0xffffff),
    ]);
    const cabin = city({ vertexColors: true, emissive: 0x9ab8a8, emissiveIntensity: 0.3 });
    const body = merge(solid);
    const colors = body.attributes.color as THREE.BufferAttribute;
    const [roof, cream] = [RED, CREAM].map((color) => new THREE.Color(color).toArray(new Float32Array(3)));
    this.shell = { colors, parts: Uint8Array.from({ length: colors.count }, (_, i) => (Math.abs(colors.getX(i) - roof[0]) + Math.abs(colors.getY(i) - roof[1]) < 1e-4 ? 1 : Math.abs(colors.getX(i) - cream[0]) + Math.abs(colors.getY(i) - cream[1]) < 1e-4 ? 2 : 0)) };
    this.body.add(new THREE.Mesh(body, mats.shiny), new THREE.Mesh(merge(lit), mats.lit), new THREE.Mesh(merge(seats), cabin), new THREE.Mesh(merge(minibusTail()), this.brake));
    const window = new THREE.Mesh(panes, glass);
    this.body.add(window);

    const board = (zh: string, sub: string, w: number, h: number, x: number, y: number, z: number, turn: number) => {
      const material = new THREE.MeshBasicMaterial({ map: minibusBoard(zh, sub) });
      material.color.setScalar(0.72);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = turn;
      this.boards.push(material);
      this.body.add(mesh);
    };
    board("通宵", "$落", 1.45, 0.36, 0, 2.52, 3.27, 0);
    board("有落", "16座", 1.5, 0.375, 0, 2.52, -3.36, Math.PI);
    board("夜更", "快", 0.72, 0.18, 1.045, 1.42, 1.1, Math.PI / 2);

    // The door is on the left, beside the kerb
    const door = canvasTexture(64, 128, (ctx) => {
      ctx.fillStyle = "#efe6cc";
      ctx.fillRect(0, 0, 64, 128);
      ctx.fillStyle = "#22313a";
      ctx.fillRect(8, 8, 48, 62);
      ctx.fillStyle = "#c4161c";
      ctx.fillRect(0, 84, 64, 10);
    });
    this.door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.75, 0.95), city({ map: door, roughness: 0.4 }));
    this.body.add(this.door);

    for (let i = 0; i < SEATS; i++) {
      const { x, z } = seatAt(i);
      const person = new THREE.Group();
      person.add(new THREE.Mesh(merge([
        ball(0.125, 0, 2.0, 0, [0xd9a888, 0xc99676, 0xe5b999][i % 3], 7),
        paint(new THREE.SphereGeometry(0.14, 9, 7, 0, 7, 0, 1.75).translate(0, 2.03, -0.02), [0x14110f, 0x1c1815, 0x6a625c][i % 5 === 4 ? 2 : i % 2]),
        soft(0.4, 0.46, 0.24, 0, 1.64, 0, SHIRTS[(i * 5) % SHIRTS.length], 0.09),
      ]), cabin));
      person.position.set(x, 0, z);
      this.riders.push(person);
      this.body.add(person);
    }
    this.headlight.position.set(0, 1.2, 3.2);
    this.headlight.target.position.set(0, -1.4, 20);
    this.root.add(this.body, this.headlight, this.headlight.target);
    this.root.add(new THREE.Mesh(poolShape().translate(0, 0, 1.6), mats.pool));
    scene.add(this.root);
  }

  /** Puts on a coat of paint and a destination board. */
  dress([roof, cream]: [string, string], [zh, sub]: [string, string]) {
    const { colors, parts } = this.shell;
    const [a, b] = [new THREE.Color(roof), new THREE.Color(cream)];
    parts.forEach((part, i) => {
      const color = part === 1 ? a : b;
      if (part) colors.setXYZ(i, color.r, color.g, color.b);
    });
    colors.needsUpdate = true;
    for (const material of this.boards.slice(0, 2)) {
      material.map?.dispose();
      material.map = minibusBoard(zh, sub);
    }
  }

  /** Where people get on and off, in the world. */
  doorway() {
    return this.root.localToWorld(new THREE.Vector3(1.3, 0, 1.2));
  }

  update({ bus, doors, riders, isBeeping }: Sim, braking: boolean, time: number, dt: number) {
    this.root.position.set(bus.x, 0, bus.z);
    this.root.rotation.y = bus.heading;
    const pace = bus.forward;
    const push = dt > 0 ? (pace - this.last) / dt : 0;
    this.last = pace;
    const ease = Math.min(1, dt * 7);
    this.pitch += (THREE.MathUtils.clamp(-push * 0.0045, -0.05, 0.07) - this.pitch) * ease;
    this.lean += (THREE.MathUtils.clamp(bus.steer * pace * 0.0045, -0.09, 0.09) - this.lean) * ease;
    this.body.rotation.set(this.pitch, 0, this.lean);
    this.body.position.y = Math.sin(time * 23) * 0.006 + (isBeeping ? Math.sin(time * 61) * 0.008 : 0);
    this.wheel += pace * dt;
    this.open += (Number(doors) - this.open) * Math.min(1, dt * 12);
    this.door.position.set(1.05 + this.open * 0.08, 1.32, 1.2 - this.open * 0.95);
    this.brake.color.copy(BRAKES[Number(braking)]);
    this.riders.forEach((person, i) => {
      person.visible = i < riders.length;
      person.position.y = Math.abs(Math.sin(time * 5 + i * 1.7)) * Math.min(0.03, Math.abs(pace) * 0.002);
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
    soft(0.44, 0.65, 0.28, 1.6, 1.25, -0.5, 0x9fc0dd, 0.1), box(0.36, 0.8, 0.24, 1.6, 0.5, -0.5, 0x1b2230), ball(0.15, 1.6, 1.78, -0.5, 0xd9a888), tube(0.19, 0.1, 1.6, 1.92, -0.5, 0x1b2230, 12),
    box(0.1, 0.1, 0.6, 1.75, 1.45, -0.2, 0x9fc0dd), box(0.14, 0.18, 0.2, 1.75, 1.5, 0.15, 0x222222),
    box(1.5, 0.95, 0.06, -1.9, 0.85, -0.4, 0x1a4fb0),
  ]);
  const blue = new THREE.MeshBasicMaterial(), red = new THREE.MeshBasicMaterial();
  const light = new THREE.PointLight(0x4a7aff, 60, 26, 1.6);
  light.position.set(-0.5, 2.4, 0.4);
  group.add(new THREE.Mesh(bike, mats.props), new THREE.Mesh(box(0.2, 0.16, 0.2, -0.68, 1.62, -1, 0xffffff), blue), new THREE.Mesh(box(0.2, 0.16, 0.2, -0.42, 1.62, -1, 0xffffff), red), light);
  return {
    group,
    update(time: number) {
      const on = Math.sin(time * 14) > 0;
      if (on) blue.color.setRGB(0.6, 1.4, 7);
      else blue.color.setRGB(0.02, 0.03, 0.2);
      if (on) red.color.setRGB(0.2, 0.02, 0.02);
      else red.color.setRGB(6, 0.4, 0.3);
      light.color.set(on ? 0x4a7aff : 0xff3a2a);
    },
  };
}
