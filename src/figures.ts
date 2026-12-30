/** Everyone in the game: little toy people with big heads, all made from one box of parts. */
import * as THREE from "three";
import { merge, paint } from "./materials.ts";

/** How wide, tall and deep a head is from its middle, which is this far above the neck. */
const HEAD = { x: 0.262, y: 0.24, z: 0.24, up: 0.225 };
/** Where the head, arms and legs join the body. */
export const JOINTS = { neck: 0.8, shoulder: [0.168, 0.72], hip: [0.088, 0.34] } as const;
export const EYES = HEAD.up - 0.018;

type Color = THREE.ColorRepresentation;
const white = (g: THREE.BufferGeometry) => paint(g, 0xffffff);
const smooth = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
const blob = (x: number, y: number, z: number, w: number, h: number, d: number, color: Color = 0xffffff, detail = 6) =>
  paint(new THREE.SphereGeometry(1, detail + 2, detail).scale(w, h, d).translate(x, y, z), color);
/** Something round, from its outline. It can leave a gap at the front. */
const turned = (points: [number, number][], { deep = 0.82, gap = 0, sides = 16 } = {}) =>
  white(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides, gap, Math.PI * 2 - gap * 2).scale(1, 1, deep));
/** How far forward the face is at a point on it. */
const face = (x: number, y: number) => HEAD.z * Math.sqrt(Math.max(0, 1 - (x / HEAD.x) ** 2 - (y / HEAD.y) ** 2));

/**
 * A smooth cap of hair. Its edge sits at different heights round the head, from -1 at the chin
 * to 1 at the top, and it can start below the top for someone who is going bald.
 */
function hair({ fringe = 0.42, side = 0, back = -0.5, puff = 0.08, sweep = 0, bare = 1, drop = 0 }) {
  const across = 26, down = 11, places: number[] = [], index: number[] = [];
  // Both edges tuck in towards the head, which makes the hair look thick
  const rows = [...(bare < 1 ? [[0, 0.93]] : []), ...Array.from({ length: down + 1 }, (_, i) => [i / down, 1 + puff - (i === down || (!i && bare < 1) ? puff * 0.3 : 0)]), [1, 0.93]];
  for (const [along, size] of rows) for (let i = 0; i < across; i++) {
    const turn = (i / across) * Math.PI * 2, round = Math.min(turn, Math.PI * 2 - turn);
    const edge = mix(mix(fringe + sweep * Math.sin(turn), side, smooth(round, 0.72, 1.25)), back, smooth(round, 1.6, 2.4));
    const from = Math.acos(bare), tilt = from + (Math.acos(THREE.MathUtils.clamp(edge, -0.99, Math.min(0.97, bare - 0.05))) - from) * along;
    const y = Math.cos(tilt), out = Math.sin(tilt) * size;
    places.push(Math.sin(turn) * out * HEAD.x, y * HEAD.y * size - drop * smooth(-y, -0.1, 0.8) + HEAD.up, Math.cos(turn) * out * HEAD.z);
  }
  for (let row = 0; row < rows.length - 1; row++) for (let i = 0; i < across; i++) {
    if (bare < 1 && Math.min(i, across - 1 - i) < across * 0.17) continue;
    const p = row * across + i, q = row * across + ((i + 1) % across);
    index.push(p, p + across, q, q, p + across, q + across);
  }
  const g = new THREE.BufferGeometry().setIndex(index).setAttribute("position", new THREE.Float32BufferAttribute(places, 3));
  g.computeVertexNormals();
  // Every corner of the first row is the crown of the head
  if (bare === 1) for (let i = 0; i < across; i++) g.attributes.normal.setXYZ(i, 0, 1, 0);
  return white(g);
}

function curls() {
  const parts = [hair({ fringe: 0.4, side: -0.1, back: -0.5, puff: 0.05 })];
  for (const [ring, count, y] of [[0.72, 9, 0.62], [1.02, 11, 0.2], [0.3, 4, 0.98]]) for (let i = 0; i < count; i++) {
    const turn = ((i + ring) / count) * Math.PI * 2, [x, z] = [Math.sin(turn) * ring, Math.cos(turn) * ring];
    if (z > 0.55 && y < 0.5) continue;
    parts.push(blob(x * HEAD.x, HEAD.up + y * HEAD.y, z * HEAD.z, 0.082, 0.076, 0.082, 0xffffff, 5));
  }
  return merge(parts);
}

/** Every part is where it goes on the body, or on the head or limb that it moves with. Most are white, and take whichever colour they are given. */
export const PARTS = {
  // Body
  hips: turned([[0, 0.275], [0.13, 0.28], [0.186, 0.325], [0.203, 0.4], [0.2, 0.46]]),
  shirt: turned([[0, 0.4], [0.2, 0.402], [0.212, 0.425], [0.206, 0.5], [0.186, 0.62], [0.158, 0.715], [0.115, 0.78], [0.05, 0.815]]),
  skirt: turned([[0.17, 0.245], [0.262, 0.235], [0.268, 0.255], [0.232, 0.36], [0.206, 0.46], [0.198, 0.5]]),
  coat: merge([
    turned([[0.2, 0.25], [0.236, 0.245], [0.24, 0.27], [0.226, 0.42], [0.216, 0.52], [0.196, 0.63], [0.168, 0.725], [0.122, 0.79], [0.09, 0.805]], { gap: 0.3 }),
    ...[-1, 1].map((s) => blob(s * 0.066, 0.7, 0.138, 0.034, 0.07, 0.016, 0xe2e2e2, 6)),
    ...[-1, 1].map((s) => blob(s * 0.12, 0.38, 0.17, 0.042, 0.006, 0.02, 0xb8b8b8, 4)),
  ]),
  collar: merge([
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(1, 8, 6).scale(0.052, 0.022, 0.034).rotateZ(s * -0.5).translate(s * 0.05, 0.775, 0.092), 0xffffff)),
    ...[0.7, 0.61, 0.52].map((y, i) => blob(0, y, 0.142 + i * 0.012, 0.011, 0.011, 0.008, 0xd8d0c0, 4)),
  ]),
  apron: merge([
    turned([[0.236, 0.27], [0.222, 0.42], [0.214, 0.52], [0.193, 0.63], [0.18, 0.67]], { gap: Math.PI - 0.95, sides: 10 }).rotateY(Math.PI),
    blob(0, 0.43, 0.184, 0.07, 0.036, 0.008, 0xdcdcdc, 6), ...[-1, 1].map((s) => blob(s * 0.1, 0.73, 0.108, 0.012, 0.07, 0.016, 0xffffff, 5)),
  ]),
  pack: merge([
    blob(0, 0.6, -0.2, 0.135, 0.165, 0.085, 0xffffff, 9), blob(0, 0.53, -0.275, 0.09, 0.075, 0.035, 0xc4c4c4),
    ...[-1, 1].map((s) => paint(new THREE.TorusGeometry(0.1, 0.016, 5, 12).scale(0.7, 1, 1).rotateY(Math.PI / 2).translate(s * 0.115, 0.66, 0.02), 0xb0b0b0)),
  ]),
  // Head
  head: merge([
    white(new THREE.SphereGeometry(1, 20, 14).scale(HEAD.x, HEAD.y, HEAD.z).translate(0, HEAD.up, 0)), blob(0, -0.01, 0, 0.066, 0.05, 0.06),
    ...[-1, 1].flatMap((s) => [
      blob(s * (HEAD.x + 0.002), HEAD.up - 0.03, 0, 0.03, 0.045, 0.036),
      paint(new THREE.SphereGeometry(1, 10, 6).scale(0.036, 0.026, 0.008).rotateY(s * 0.66).translate(s * 0.153, HEAD.up - 0.078, face(0.153, -0.078) + 0.001), new THREE.Color(1, 0.5, 0.47)),
      paint(new THREE.CapsuleGeometry(0.0075, 0.034, 2, 6).rotateZ(Math.PI / 2 - s * 0.14).rotateY(s * 0.35).translate(s * 0.094, HEAD.up + 0.06, face(0.094, 0.06) + 0.002), 0x6a4a3c),
    ]),
    blob(0, HEAD.up - 0.042, face(0, -0.042) + 0.002, 0.016, 0.012, 0.012, new THREE.Color(1, 0.8, 0.74), 6),
    paint(new THREE.TorusGeometry(0.026, 0.0065, 5, 10, Math.PI).rotateZ(Math.PI).rotateX(0.32).translate(0, HEAD.up - 0.077, face(0, -0.09) + 0.004), new THREE.Color(0.32, 0.07, 0.06)),
  ]),
  /** Centred on themselves, so that they can blink. */
  eyes: merge([-1, 1].flatMap((s) => [
    paint(new THREE.SphereGeometry(1, 10, 8).scale(0.0255, 0.036, 0.014).rotateY(s * 0.38).translate(s * 0.094, 0, face(0.094, -0.018) + 0.002), 0x100b0a),
    blob(s * 0.094 + 0.007, 0.013, face(0.094, 0) + 0.016, 0.0085, 0.0095, 0.004, 0xffffff, 4),
  ])),
  glasses: merge([
    ...[-1, 1].flatMap((s) => [paint(new THREE.TorusGeometry(0.054, 0.0075, 4, 14).rotateY(s * 0.3).translate(s * 0.094, HEAD.up - 0.018, face(0.094, 0) + 0.024), 0xffffff),
      paint(new THREE.CapsuleGeometry(0.006, 0.2, 2, 5).rotateX(Math.PI / 2).rotateY(s * -0.26).translate(s * 0.212, HEAD.up - 0.01, 0.1), 0xffffff)]),
    paint(new THREE.CapsuleGeometry(0.006, 0.05, 2, 5).rotateZ(Math.PI / 2).translate(0, HEAD.up - 0.01, HEAD.z + 0.018), 0xffffff),
  ]),
  tash: merge([-1, 1].map((s) => paint(new THREE.SphereGeometry(1, 8, 6).scale(0.04, 0.0165, 0.014).rotateZ(s * -0.3).rotateY(s * 0.2).translate(s * 0.032, HEAD.up - 0.063, face(0.03, -0.06) + 0.007), 0xffffff))),
  cap: merge([
    white(new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, 1.24).scale(HEAD.x * 1.14, HEAD.y * 1.18, HEAD.z * 1.14).rotateX(-0.12).translate(0, HEAD.up, -0.006)),
    paint(new THREE.SphereGeometry(1, 14, 6).scale(0.178, 0.02, 0.15).rotateX(0.3).translate(0, HEAD.up + 0.104, 0.262), 0xdadada), blob(0, HEAD.up + 0.283, -0.04, 0.017, 0.01, 0.017, 0xd2d2d2, 4),
  ]),
  // Hair
  neat: hair({ sweep: 0.55, fringe: 0.5, side: 0.06, back: -0.45 }),
  spiky: merge([hair({ fringe: 0.44, side: 0.08, back: -0.4, puff: 0.06 }), ...[[0, 0.1], [-0.105, 0.05], [0.105, 0.05], [-0.055, -0.06], [0.055, -0.06]].map(([x, z]) =>
    paint(new THREE.ConeGeometry(0.072, 0.15, 7).rotateX(0.35 + z * 2).rotateZ(-x * 5).translate(x * 1.1, HEAD.up + 0.272 - (Math.abs(x) + Math.abs(z)) * 0.35, z), 0xffffff))]),
  bob: hair({ fringe: 0.24, side: -0.62, back: -0.72, puff: 0.12, drop: 0.03 }),
  long: hair({ fringe: 0.36, side: -0.7, back: -0.96, puff: 0.11, sweep: 0.28, drop: 0.2 }),
  bunches: merge([
    hair({ fringe: 0.3, side: 0.02, back: -0.55 }),
    ...[-1, 1].flatMap((s) => [blob(s * 0.325, HEAD.up - 0.06, -0.045, 0.07, 0.115, 0.075), blob(s * 0.284, HEAD.up + 0.045, -0.045, 0.034, 0.034, 0.034, new THREE.Color(9, 1.6, 1.8), 5)]),
  ]),
  tail: merge([hair({ fringe: 0.46, side: 0.08, back: -0.5, sweep: -0.4 }), blob(0, HEAD.up + 0.03, -0.335, 0.075, 0.15, 0.075), blob(0, HEAD.up + 0.125, -0.275, 0.04, 0.04, 0.04, new THREE.Color(9, 5, 1.5), 5)]),
  bun: merge([hair({ fringe: 0.5, side: 0.1, back: -0.5, puff: 0.06 }), blob(0, HEAD.up + 0.29, -0.05, 0.105, 0.092, 0.105, 0xffffff, 9)]),
  perm: curls(),
  /** Only round the back and sides. */
  bald: hair({ fringe: 0.25, side: -0.14, back: -0.5, puff: 0.09, bare: 0.3 }),
  // Limbs, which hang from where they join
  leg: white(new THREE.CapsuleGeometry(0.074, 0.19, 3, 10).translate(0, -0.13, 0)),
  shoe: merge([blob(0, -0.288, 0.03, 0.08, 0.052, 0.115), blob(0, -0.322, 0.03, 0.084, 0.018, 0.12, 0xe8e4dc)]),
  sleeve: white(new THREE.CapsuleGeometry(0.06, 0.085, 3, 8).translate(0, -0.06, 0)),
  arm: white(new THREE.CapsuleGeometry(0.046, 0.12, 2, 8).translate(0, -0.15, 0)),
  hand: merge([blob(0, -0.262, 0, 0.056, 0.06, 0.056), blob(0, -0.245, 0.052, 0.02, 0.03, 0.02, 0xffffff, 5)]),
};
export type Part = keyof typeof PARTS;

export interface Look {
  hair: Extract<Part, "neat" | "spiky" | "bob" | "long" | "bunches" | "tail" | "bun" | "perm" | "bald">;
  hairColor: THREE.Color; skin: THREE.Color; shirt: THREE.Color; legs: THREE.Color; shoes: THREE.Color;
  /** Whether the sleeves reach the hands. */
  long: boolean;
  /** Anything else they have on, in its colour. */
  extras: [Part, THREE.Color][];
  tall: number;
}

const SKIN = [0xf0bf98, 0xf6cfae, 0xe2a97f, 0xf3c7a2, 0xcf9468];
const DARK_HAIR = [0x231815, 0x2e1f1a, 0x1b1719, 0x4a2c1f];
const GREY_HAIR = [0x9b9894, 0xc9c6c0];
const TOPS = [0xe2604f, 0xf0b73f, 0x64b88f, 0x5a9bd4, 0xa58bd6, 0xf3ede2, 0x3a5286, 0xee8fae, 0x2f918c, 0xf08a4b, 0x9fd8c4];
const LEGS = [0x3f5f8e, 0x2b3a55, 0xb0946c, 0x4a4a52, 0x6d8fb8, 0x5a4a3e];
const SHOES = [0xf2ede4, 0xc8443a, 0x3a3a40, 0x5a82b0, 0xe8b84a, 0x6a4630];
/** Nothing people wear is so pale that it glares in the morning sun. */
const c = (color: Color) => {
  const it = new THREE.Color(color);
  return it.multiplyScalar(Math.min(1, 0.66 / Math.max(it.r, it.g, it.b)));
};
const plain = (look: Partial<Record<"hairColor" | "skin" | "shirt" | "legs" | "shoes", Color>> & Pick<Look, "hair"> & Partial<Pick<Look, "long" | "extras" | "tall">>): Look => ({
  hair: look.hair, hairColor: c(look.hairColor ?? DARK_HAIR[0]), skin: c(look.skin ?? SKIN[0]), shirt: c(look.shirt ?? TOPS[5]), legs: c(look.legs ?? LEGS[1]), shoes: c(look.shoes ?? SHOES[2]),
  long: look.long ?? false, extras: look.extras ?? [], tall: look.tall ?? 1,
});

/** People you get to know always look the same. */
const KNOWN: Record<string, Look> = {
  fong: plain({ hair: "perm", hairColor: 0x5a3a34, shirt: 0xee7fa6, legs: 0x6a4a7a, shoes: 0xc8443a, extras: [["apron", c(0xfff4dc)]], tall: 0.95 }),
  kit: plain({ hair: "spiky", shirt: 0x2f918c, legs: 0x3f5f8e, shoes: 0xf2ede4, extras: [["glasses", c(0x2a2422)], ["cap", c(0xf0b73f)], ["pack", c(0xe2604f)]], tall: 1.05 }),
  lam: plain({ hair: "tail", skin: 0xf6cfae, shirt: 0x7cc0d8, legs: 0x3a5286, shoes: 0xf2ede4, long: true, extras: [["coat", c(0xfafaf6)], ["glasses", c(0x8a3a4a)]] }),
  shing: plain({ hair: "bald", hairColor: 0xd6d3cd, skin: 0xe2a97f, shirt: 0xf3ede2, legs: 0x5a4a3e, shoes: 0x6a4630, long: true, extras: [["coat", c(0x8a5a3a)], ["tash", c(0xe4e1da)], ["glasses", c(0x3a3230)]], tall: 0.98 }),
  ho: plain({ hair: "neat", hairColor: 0xc9c6c0, skin: 0xf0bf98, shirt: 0x2f7a56, legs: 0x3a3a40, shoes: 0x3a3a40, long: true, extras: [["cap", c(0x1f5a40)], ["collar", c(0xffffff)]], tall: 0.97 }),
  yan: plain({ hair: "bunches", skin: 0xf3c7a2, shirt: 0xf0b73f, legs: 0xf3c7a2, shoes: 0xc8443a, extras: [["skirt", c(0x4a3a86)], ["pack", c(0x5a9bd4)], ["glasses", c(0x8a3a4a)]], tall: 0.98 }),
};
export const DRIVER = plain({ hair: "neat", hairColor: 0x6a645e, shirt: 0x8fc0e4, legs: 0x2b3a55, extras: [["cap", c(0x2b3a55)], ["collar", c(0xffffff)], ["tash", c(0x6a645e)]] });
export const OFFICER = plain({ hair: "neat", shirt: 0x9fc4ea, legs: 0x1d2740, long: true, extras: [["cap", c(0x1d2740)], ["collar", c(0xffffff)]], tall: 1.05 });
export const keeper = (shirt: Color, apron: Color | 0, n: number) => plain({ hair: (["neat", "bun", "perm", "bald", "bob"] as const)[n % 5], hairColor: n % 5 === 3 ? GREY_HAIR[0] : DARK_HAIR[n % 4], skin: SKIN[n % 5], shirt, extras: apron ? [["apron", c(apron)]] : [] });

const looks = new Map<number, Look>();
/** How somebody looks, which is always the same for the same number. */
export function lookOf(seed: number, regular?: string): Look {
  if (regular && KNOWN[regular]) return KNOWN[regular];
  let look = looks.get(seed);
  if (look) return look;
  // Neighbouring numbers should give people who are nothing alike
  let state = Math.imul(seed + 11, 0x9e3779b1) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const old = next() < 0.2, woman = next() < 0.5;
  const shirt = pick(TOPS), legs = pick(LEGS), extras: Look["extras"] = [];
  const hairStyle = woman ? pick(old ? (["perm", "bun", "perm"] as const) : (["bob", "long", "bunches", "tail", "bun"] as const)) : pick(old ? (["bald", "neat"] as const) : (["neat", "spiky", "spiky", "neat"] as const));
  const hairColor = pick(old ? GREY_HAIR : DARK_HAIR), skirt = woman && next() < 0.5, kind = next(), skin = pick(SKIN);
  if (skirt) extras.push(["skirt", c(next() < 0.4 ? shirt : pick(TOPS))]);
  if (kind < 0.24 && !skirt) extras.push(["coat", c(pick([0x3a5286, 0x8a5a3a, 0x4a4a52, 0x5a7a5a, 0xc8443a]))]);
  else if (kind < 0.45) extras.push(["collar", c(0xffffff)]);
  else if (kind < 0.66 && !old) extras.push(["pack", c(pick(TOPS))]);
  if (next() < (old ? 0.5 : 0.22)) extras.push(["glasses", c(pick([0x2a2422, 0x8a3a4a, 0x3a5286]))]);
  if (!woman && next() < 0.24) extras.push(["cap", c(pick(TOPS))]);
  if (old && !woman && next() < 0.5) extras.push(["tash", c(hairColor)]);
  look = { hair: hairStyle, hairColor: c(hairColor), skin: c(skin), shirt: c(shirt), legs: c(skirt ? skin : legs), shoes: c(pick(SHOES)), long: next() < 0.4, extras, tall: (old ? 0.93 : 0.97) + next() * 0.14 };
  looks.set(seed, look);
  return look;
}

/** Which parts go on the head. The rest go on the body. */
export const ON_HEAD = new Set<Part>(["glasses", "tash", "cap"]);
/** Hair that would stick out through a cap is swapped for something flatter. */
export const hairUnder = ({ hair, extras }: Look) => (extras.some(([part]) => part === "cap") && (hair === "spiky" || hair === "perm" || hair === "bun") ? "neat" : hair);

interface Pose { /** How far forward each arm is raised, left then right. */ arms?: [number, number]; /** How far forward the legs are, or leave them out if nobody can see them. */ legs?: number | false; turn?: number }
/** Somebody who doesn't move, as one coloured shape. */
export function statue(look: Look, { arms = [0.5, 0.5], legs = 0, turn = 0 }: Pose = {}) {
  const parts: THREE.BufferGeometry[] = [], at = new THREE.Object3D();
  const put = (part: Part, color: THREE.Color) => {
    const g = PARTS[part].clone().applyMatrix4(at.matrix), { color: own } = g.attributes;
    for (let i = 0; i < own.count; i++) own.setXYZ(i, own.getX(i) * color.r, own.getY(i) * color.g, own.getZ(i) * color.b);
    parts.push(g);
  };
  const joint = (x: number, y: number, rx = 0, ry = 0, rz = 0, z = 0) => {
    at.position.set(x, y, z);
    at.rotation.set(rx, ry, rz);
    at.updateMatrix();
  };
  joint(0, 0);
  put("hips", look.legs);
  put("shirt", look.shirt);
  for (const [part, color] of look.extras) if (!ON_HEAD.has(part)) put(part, color);
  joint(0, JOINTS.neck, 0, turn);
  put("head", look.skin);
  put(hairUnder(look), look.hairColor);
  for (const [part, color] of look.extras) if (ON_HEAD.has(part)) put(part, color);
  joint(0, JOINTS.neck + EYES, 0, turn);
  put("eyes", WHITE);
  const sleeves = look.extras.find(([part]) => part === "coat")?.[1] ?? look.shirt;
  [-1, 1].forEach((side, i) => {
    joint(side * JOINTS.shoulder[0], JOINTS.shoulder[1], -arms[i], 0, side * 0.24);
    put("sleeve", sleeves);
    put("arm", look.long ? sleeves : look.skin);
    put("hand", look.skin);
    if (legs === false) return;
    joint(side * JOINTS.hip[0], JOINTS.hip[1], -legs);
    put("leg", look.legs);
    put("shoe", look.shoes);
  });
  return merge(parts);
}
export const WHITE = new THREE.Color(1, 1, 1);
