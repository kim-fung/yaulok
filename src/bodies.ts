/** The shapes of vehicles: rounded bodies with wheel arches, sunken windows and working lights. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { box, city, crop, laid, mats, paint, tube } from "./materials.ts";
import { HK_FONT, canvasTexture } from "./textures.ts";

export type Parts = THREE.BufferGeometry[];
export const CREAM = 0xe9dfc4;
export const RED = 0xb3121a;
const RUBBER = 0x0e0e0f;
const CHROME = 0xb9bcc0;
const HEAD = new THREE.Color(3.2, 2.9, 2.3);

export const soft = (w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, radius = 0.14, steps = 2) =>
  paint(new RoundedBoxGeometry(w, h, d, steps, radius).translate(x, y, z), color);

/** Everything a vehicle is made of, sorted by how it is drawn. */
export interface Look {
  paint: Parts;
  glass: Parts;
  /** Rubber, plastic and shadowed insides. */
  dull: Parts;
  chrome: Parts;
  lit: Parts;
  tail: Parts;
  /** Lettering, number plates and other pictures. */
  decal: Parts;
}
const blank = (): Look => ({ paint: [], glass: [], dull: [], chrome: [], lit: [], tail: [], decal: [] });

// Lettering

const DECALS = {
  title: [0, 0, 1024, 100], seats: [0, 100, 256, 128], plate: [256, 100, 256, 64], rear: [256, 164, 256, 64], taxi: [512, 100, 256, 96], door: [768, 100, 128, 128], fare: [896, 100, 128, 128],
  cabin: [0, 228, 1024, 136], upper: [0, 364, 1024, 136], advert: [0, 500, 1024, 120], route: [0, 620, 512, 90], grille: [512, 620, 256, 90], notice: [768, 620, 256, 90], advert2: [0, 710, 1024, 120], vents: [0, 830, 256, 128],
} as const;
type Decal = keyof typeof DECALS;

const decals = () => canvasTexture(1024, 1024, (ctx) => {
  const write = (text: string, x: number, y: number, font: string, color: string, most?: number) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, most);
  };
  const fill = (name: Decal, color: string) => {
    const [x, y, w, h] = DECALS[name];
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  write("公共小型巴士", 270, 54, `bold 78px ${HK_FONT}`, "#a81018");
  write("PUBLIC LIGHT BUS", 760, 56, "bold 54px Arial, sans-serif", "#a81018");
  write("16", 60, 166, "bold 84px Arial, sans-serif", "#a81018");
  write("座位", 176, 142, `bold 50px ${HK_FONT}`, "#a81018");
  write("SEATS", 176, 198, "bold 36px Arial, sans-serif", "#a81018");
  for (const [name, back, text] of [["plate", "#f1f1ec", "YL 1688"], ["rear", "#e6b422", "YL 1688"]] as const) {
    const [x, y, w, h] = DECALS[name];
    fill(name, "#111");
    ctx.fillStyle = back;
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    write(text, x + w / 2, y + 35, "bold 52px Arial, sans-serif", "#111", 236);
  }
  fill("taxi", "#f6f3e6");
  write("的士", 580, 150, `900 58px ${HK_FONT}`, "#b01018");
  write("TAXI", 700, 152, "bold 50px Arial, sans-serif", "#b01018");
  ctx.beginPath();
  ctx.arc(832, 164, 58, 0, 7);
  ctx.fillStyle = "#f3f1ea";
  ctx.fill();
  write("的士", 832, 146, `bold 40px ${HK_FONT}`, "#b01018");
  write("4 SEATS", 832, 188, "bold 22px Arial, sans-serif", "#222");
  fill("fare", "#f3f1ea");
  for (let line = 0; line < 7; line++) { ctx.fillStyle = "#444"; ctx.fillRect(908, 112 + line * 15, 40 + ((line * 37) % 60), 5); }
  // The insides of buses at night: ceiling lamps, poles, seats and the people in them
  for (const [name, shift] of [["cabin", 0], ["upper", 3]] as const) {
    const [x, y, w, h] = DECALS[name];
    const light = ctx.createLinearGradient(0, y, 0, y + h);
    light.addColorStop(0, "#f4f6e6");
    light.addColorStop(0.1, "#c9ccb4");
    light.addColorStop(0.5, "#8e907c");
    light.addColorStop(1, "#3c3c34");
    ctx.fillStyle = light;
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 16; i++) {
      const at = x + i * 64 + 32, n = i * 7 + shift;
      ctx.fillStyle = "#5a2a30";
      ctx.beginPath();
      ctx.roundRect(at - 21, y + 78, 40, 70, 9);
      ctx.fill();
      if (n % 5 > 1) {
        ctx.fillStyle = ["#3c4a5c", "#6b5a48", "#7c3c38", "#50604e", "#2c2c34"][n % 5];
        ctx.beginPath();
        ctx.ellipse(at, y + 124, 21, 40, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = "#b98a68";
        ctx.beginPath();
        ctx.ellipse(at, y + 70, 10, 13, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = "#1c1613";
        ctx.beginPath();
        ctx.ellipse(at - 1, y + 64, 11, 10, 0, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = "#c9a23a";
      if (i % 3 === 0) ctx.fillRect(at + 28, y, 3, h);
    }
  }
  const advert = (name: Decal, left: string, right: string, ink: string, zh: string, en: string) => {
    const [x, y, w, h] = DECALS[name];
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, left);
    g.addColorStop(1, right);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    write(zh, x + w * 0.32, y + h * 0.54, `900 76px ${HK_FONT}`, ink);
    write(en, x + w * 0.76, y + h * 0.54, "bold 42px Arial, sans-serif", ink);
  };
  advert("advert", "#0c5a4a", "#1f9a78", "#fff6d8", "涼茶解百病", "OLD STREET HERBAL TEA");
  advert("advert2", "#f2c430", "#e8872a", "#7a1210", "好運餅家", "GOOD LUCK BAKERY");
  fill("route", "#0a0a0a");
  write("6A", 70, 667, "bold 74px Arial, sans-serif", "#ffb02e");
  write("碼頭", 220, 666, `bold 66px ${HK_FONT}`, "#ffb02e");
  write("FERRY", 410, 668, "bold 46px Arial, sans-serif", "#ffb02e");
  fill("grille", "#08090a");
  for (let line = 0; line < 9; line++) { ctx.fillStyle = "#3a3d40"; ctx.fillRect(516, 624 + line * 10, 248, 3); }
  fill("notice", "#e9dfc4");
  write("請勿吸煙", 896, 646, `bold 32px ${HK_FONT}`, "#a81018");
  write("NO SMOKING", 896, 686, "bold 28px Arial, sans-serif", "#a81018");
  fill("vents", "#c4bfae");
  for (let line = 0; line < 12; line++) { ctx.fillStyle = line % 2 ? "#2e2d29" : "#8a8678"; ctx.fillRect(10, 838 + line * 10, 236, 5); }
});
let picture: THREE.Texture | undefined;
/** Number plates and signs catch the light, so they glow a little. */
export const decalMaterial = () => {
  picture ??= decals();
  return laid(city({ map: picture, vertexColors: true, roughness: 0.4, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.22 }, { glow: 0.6 }));
};
/** A flat picture facing +z, from the sheet of lettering. */
export function label(name: Decal, w: number, h: number, bright = 1, from = 0, share = 1) {
  const [x, y, pw, ph] = DECALS[name];
  return paint(crop(new THREE.PlaneGeometry(w, h), (x + pw * from) / 1024, 1 - (y + ph) / 1024, (pw * share) / 1024, ph / 1024), new THREE.Color(bright, bright, bright), true);
}
const onSide = (g: THREE.BufferGeometry, side: number, x: number, y: number, z: number) => g.rotateY((side * Math.PI) / 2).translate(side * x, y, z);

// Bodies

/** One level of a body, seen from above: half its width, how far forward and back it goes, and the size of its corners. */
type Level = [y: number, half: number, front: number, back: number, corner: number];
interface Cell { face: "left" | "right" | "front" | "back" | "corner"; x: number; y: number; z: number; /** How far along the side it is, from back to front. */ u: number; ahead: boolean }
type Surface = { color: THREE.ColorRepresentation; glass?: boolean } | null;

const SEAL = 0x0b0b0c;
/** Lines either side of each edge, where a rubber seal goes. */
const edges = (list: number[], width = 0.032) => list.flatMap((at) => [at, at + (at >= 0 ? -width : width)]);

/**
 * Wraps a skin around a stack of levels. The skin is made of cells, and each can
 * be painted, glazed or left open. Wheels are cut out along the bottom.
 */
function hull(levels: Level[], { sides, fronts, wheels, arch, open, sink = 0.022 }: { sides: number[]; fronts: number[]; wheels: number[]; arch: number; sink?: number; open: (cell: Cell) => Surface }) {
  const [, , front0, back0, corner0] = levels[0];
  const low = back0 + corner0, high = front0 - corner0;
  const around = [1, 0.96, 0.85, 0.7, 0.5, 0.26, 0];
  const along = [...new Set([...sides, ...wheels.flatMap((z) => around.flatMap((r) => [z - r * arch, z + r * arch])), low, high].filter((z) => z >= low - 1e-6 && z <= high + 1e-6).map((z) => Math.round(z * 1000) / 1000))].sort((a, b) => a - b)
    .filter((z, i, all) => !i || z - all[i - 1] > 0.004).map((z) => (z - low) / (high - low));
  const wide = [...new Set(fronts.flatMap((x) => [x, -x]))].sort((a, b) => b - a);
  const BENDS = 4;
  type Rim = { face: Cell["face"]; u: number; ahead: boolean; at: (level: Level) => [x: number, z: number, nx: number, nz: number] };
  const rim: Rim[] = [];
  const side = (s: 1 | -1): Rim[] => along.map((u) => ({ face: s > 0 ? "left" : "right", u, ahead: u > 0.5, at: ([, w, f, b, c]) => [s * w, b + c + (f - b - 2 * c) * u, s, 0] }));
  const bend = (s: 1 | -1, e: 1 | -1): Rim[] => Array.from({ length: BENDS - 1 }, (_, i) => {
    const angle = ((i + 1) / BENDS) * (Math.PI / 2), out = Math.cos(angle), on = Math.sin(angle);
    return { face: "corner", u: e > 0 ? 1 + i : -1 - i, ahead: e > 0, at: ([, w, f, b, c]) => [s * (w - c + c * out), e > 0 ? f - c + c * on : b + c - c * on, s * out, e * on] };
  });
  const end = (e: 1 | -1): Rim[] => wide.map((x) => ({ face: e > 0 ? "front" : "back", u: x, ahead: e > 0, at: ([, w, f, b, c]) => [x * (w - c), e > 0 ? f : b, 0, e] }));
  rim.push(...side(1), ...bend(1, 1), ...end(1), ...bend(-1, 1).reverse(), ...side(-1).reverse(), ...bend(-1, -1), ...end(-1).reverse(), ...bend(1, -1).reverse());

  const n = rim.length;
  const points = levels.map((level) => rim.map((r) => {
    const [x, z, nx, nz] = r.at(level);
    let y = level[0];
    for (const w of wheels) if (r.face === "left" || r.face === "right") y = Math.max(y, Math.sqrt(Math.max(0, arch * arch - (z - w) ** 2)) + (Math.abs(z - w) < arch ? arch * 0.74 : 0) + (Math.abs(z - w) < arch ? 0 : -9));
    return { p: new THREE.Vector3(x, y, z), out: new THREE.Vector3(nx, 0, nz) };
  }));
  const cells: Surface[][] = levels.slice(1).map((_, k) => rim.map((r, j) => {
    const q = (j + 1) % n, next = rim[q];
    const m = new THREE.Vector3();
    for (const v of [points[k][j], points[k][q], points[k + 1][q], points[k + 1][j]]) m.addScaledVector(v.p, 0.25);
    // Between two faces, the corner wins
    const face = r.face === next.face ? r.face : "corner";
    return open({ face, x: m.x, y: (levels[k][0] + levels[k + 1][0]) / 2, z: m.z, u: r.face === next.face ? (r.u + next.u) / 2 : r.face === "corner" ? r.u : next.u, ahead: r.ahead });
  }));

  const made: Record<"paint" | "glass", { at: number[]; tint: number[] }> = { paint: { at: [], tint: [] }, glass: { at: [], tint: [] } };
  const shade = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const tri = (kind: "paint" | "glass", v: THREE.Vector3[], color: THREE.ColorRepresentation) => {
    if (a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).lengthSq() < 1e-12) return;
    shade.set(color);
    for (const p of v) {
      made[kind].at.push(p.x, p.y, p.z);
      made[kind].tint.push(shade.r, shade.g, shade.b);
    }
  };
  const quad = (kind: "paint" | "glass", [p, q, r, s]: THREE.Vector3[], color: THREE.ColorRepresentation) => { tri(kind, [p, s, r], color); tri(kind, [p, r, q], color); };
  const inner = (k: number, j: number) => points[k][j].p.clone().addScaledVector(points[k][j].out, -sink);
  cells.forEach((row, k) => row.forEach((cell, j) => {
    if (!cell) return;
    const q = (j + 1) % n;
    const outer = [points[k][j].p, points[k][q].p, points[k + 1][q].p, points[k + 1][j].p];
    if (!cell.glass) return quad("paint", outer, cell.color);
    const sunk = [inner(k, j), inner(k, q), inner(k + 1, q), inner(k + 1, j)];
    quad("glass", sunk, cell.color);
    // The seal joins the glass to the body around it
    const beside = [cells[k - 1]?.[j], cells[k][q], cells[k + 1]?.[j], cells[k][(j + n - 1) % n]];
    beside.forEach((other, e) => { if (other !== undefined && !other?.glass) quad("paint", [sunk[e], sunk[(e + 1) % 4], outer[(e + 1) % 4], outer[e]].reverse(), SEAL); });
  }));
  const top = points.at(-1)!, middle = new THREE.Vector3();
  for (const { p } of top) middle.addScaledVector(p, 1 / n);
  const roof = open({ face: "corner", x: 0, y: levels.at(-1)![0], z: middle.z, u: 0, ahead: false });
  if (roof) top.forEach(({ p }, j) => tri("paint", [p, middle, top[(j + 1) % n].p], roof.color));

  const build = ({ at, tint }: { at: number[]; tint: number[] }, angle: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    const smooth = toCreasedNormals(g, angle);
    smooth.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    smooth.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    return smooth;
  };
  return { paint: build(made.paint, 0.62), glass: made.glass.at.length ? build(made.glass, 0.62) : null };
}

function addWheels(look: Look, places: number[], half: number, radius: number, arch: number, fine = false) {
  const round = fine ? 28 : 16;
  const turned = (points: [number, number][], side: number) => new THREE.LatheGeometry(points.reverse().map(([r, x]) => new THREE.Vector2(r * radius, x)), round).rotateZ(-side * (Math.PI / 2));
  for (const z of places) for (const side of [-1, 1]) {
    const x = side * (half - 0.13);
    look.dull.push(paint(turned([[0.6, 0.085], [0.72, 0.105], [0.9, 0.1], [0.98, 0.075], [1, 0.04], [1, -0.08], [0.9, -0.1]], side).translate(x, radius, z), RUBBER));
    look.chrome.push(paint(turned([[0.001, 0.05], [0.16, 0.055], [0.2, 0.03], [0.5, 0.012], [0.57, 0.05], [0.62, 0.095], [0.66, 0.085]], side).translate(x, radius, z), 0x9da0a3));
    // Holes around the rim
    for (let i = 0; i < (fine ? 8 : 5); i++) {
      const angle = (i / (fine ? 8 : 5)) * Math.PI * 2;
      look.dull.push(paint(new THREE.CylinderGeometry(radius * 0.085, radius * 0.085, 0.03, 8).rotateZ(Math.PI / 2).translate(x + side * 0.018, radius + Math.cos(angle) * radius * 0.4, z + Math.sin(angle) * radius * 0.4), 0x060606));
      if (fine) look.chrome.push(paint(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6).rotateZ(Math.PI / 2).translate(x + side * 0.045, radius + Math.cos(angle) * radius * 0.17, z + Math.sin(angle) * radius * 0.17), CHROME));
    }
    // The dark space above the wheel
    look.dull.push(paint(new THREE.CylinderGeometry(arch * 1.04, arch * 1.04, 0.1, 18).rotateZ(Math.PI / 2).translate(side * (half - 0.36), arch * 0.74, z), 0x040404));
  }
}

const headlamp = (look: Look, x: number, y: number, z: number, w: number, h: number) => {
  look.chrome.push(soft(w + 0.05, h + 0.05, 0.06, x, y, z - 0.02, CHROME, 0.025, 1));
  look.lit.push(soft(w * 0.8, h * 0.7, 0.05, x, y, z + 0.006, HEAD, 0.02, 1));
};

/** A light bus, 6.7 m long. Ours is open inside, and the rest have dark windows. */
export function minibus(ours: boolean): Look {
  const look = blank();
  const PILLARS = [[-2.98, -2.0], [-1.9, -0.92], [-0.82, 0.16], [0.26, 0.62], [0.72, 1.68], [1.78, 2.72]];
  const isDoor = (z: number) => z > 0.72 && z < 1.68;
  const levels: Level[] = [
    [0.3, 0.97, 3.27, -3.27, 0.24], [0.4, 1.005, 3.34, -3.33, 0.28], [0.6, 1.03, 3.375, -3.355, 0.3], [0.64, 1.022, 3.36, -3.345, 0.3], [0.98, 1.036, 3.35, -3.34, 0.3],
    [1.06, 1.037, 3.345, -3.34, 0.3], [1.2, 1.037, 3.335, -3.34, 0.3], [1.232, 1.036, 3.33, -3.34, 0.3], [1.38, 1.034, 3.3, -3.335, 0.3], [1.412, 1.033, 3.29, -3.333, 0.3],
    [1.85, 1.012, 3.17, -3.31, 0.3], [2.23, 0.985, 3.04, -3.28, 0.3], [2.262, 0.98, 3.025, -3.275, 0.3], [2.34, 0.97, 2.99, -3.26, 0.3],
    [2.47, 0.93, 2.92, -3.21, 0.32], [2.56, 0.86, 2.82, -3.13, 0.34], [2.62, 0.74, 2.66, -3.0, 0.34], [2.655, 0.5, 2.4, -2.75, 0.3], [2.665, 0.2, 2.1, -2.4, 0.15],
  ];
  const skin = hull(levels, {
    sides: [...PILLARS.flatMap(([a, b]) => [a, a + 0.032, b - 0.032, b]), -1.5, 2.2], fronts: [0, ...edges([1.0]).slice(1), 0.93, 0.62], wheels: [2.12, -2.08], arch: 0.47,
    open: ({ face, y, z, u, ahead }) => {
      if (y > 2.34) return { color: RED };
      if (face === "left" && isDoor(z)) return y < 2.262 && ours ? null : y > 1.412 && y < 2.23 ? { color: 0x20282c, glass: true } : { color: CREAM };
      if (y < 0.62) return { color: 0x2a2b2d };
      const span = PILLARS.find(([a, b]) => z > a && z < b);
      if ((face === "left" || face === "right") && span && y > 1.38 && y < 2.262) {
        const edge = z < span[0] + 0.032 || z > span[1] - 0.032 || y < 1.412 || y > 2.23;
        return edge ? { color: SEAL } : { color: 0x20282c, glass: true };
      }
      // The windscreen reaches round the corners
      if (ahead && (face === "front" || (face === "corner" && u > 1.5)) && y > 1.2 && y < 2.262) return y < 1.232 || y > 2.23 ? { color: SEAL } : { color: 0x20282c, glass: true };
      if (face === "back" && y > 1.38 && y < 2.262) return Math.abs(u) > 0.968 || y < 1.412 || y > 2.23 ? { color: SEAL } : { color: 0x20282c, glass: true };
      return { color: y > 1.06 && y < 1.2 ? RED : CREAM };
    },
  });
  look.paint.push(skin.paint);
  look.glass.push(skin.glass!);
  addWheels(look, [2.12, -2.08], 1.03, 0.37, 0.47, ours);
  look.dull.push(box(1.26, 0.16, 6.3, 0, 0.42, 0, 0x070707), box(1.3, 0.1, 0.5, 0, 0.3, -2.3, 0x0a0a0a));

  // The front: grille, lamps, wipers and mirrors
  look.decal.push(label("grille", 0.86, 0.2).rotateX(-0.03).translate(0, 0.86, 3.37), label("plate", 0.46, 0.115).translate(0, 0.5, 3.39));
  look.chrome.push(box(0.92, 0.025, 0.03, 0, 0.98, 3.36, CHROME), box(0.92, 0.025, 0.03, 0, 0.74, 3.37, CHROME));
  for (const side of [-1, 1]) {
    headlamp(look, side * 0.64, 0.86, 3.35, 0.3, 0.19);
    look.lit.push(soft(0.11, 0.17, 0.05, side * 0.87, 0.86, 3.3, new THREE.Color(0.75, 0.3, 0.04), 0.02, 1));
    look.dull.push(paint(new THREE.BoxGeometry(0.62, 0.018, 0.02).rotateZ(side * 0.06 + 0.12).rotateX(-0.32).translate(side * 0.36, 1.32, 3.345), 0x080808));
    look.dull.push(
      paint(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6).rotateZ(side * 1.1).translate(side * 1.12, 2.02, 3.02), 0x111111), soft(0.075, 0.38, 0.2, side * 1.27, 1.8, 3.02, 0x151515, 0.035),
      box(0.055, 0.02, 0.02, side * 1.05, 0.9, 0.2, 0x111111));
    look.chrome.push(paint(new THREE.PlaneGeometry(0.15, 0.31).rotateY(Math.PI).translate(side * 1.27, 1.8, 2.917), 0xdfe6ea));
    look.lit.push(box(0.035, 0.05, 0.09, side * 1.035, 1.13, 2.6, new THREE.Color(0.7, 0.26, 0.03)), box(0.03, 0.04, 0.1, side * 1.0, 2.41, -2.9, new THREE.Color(0.6, 0.03, 0.02)));
    // Panel joins, a fuel flap and the runner for the door
    look.dull.push(box(0.012, 0.66, 0.012, side * 1.032, 0.98, -0.88, 0x57523f), box(0.012, 0.66, 0.012, side * 1.032, 0.98, 1.73, 0x57523f), box(0.012, 0.012, 5.1, side * 1.032, 1.02, -0.4, 0x6a6450));
    look.dull.push(box(0.03, 0.05, 0.62, side * 0.985, 0.33, 2.86, 0x0c0c0c), box(0.05, 0.3, 0.32, side * 0.86, 0.3, -2.62, 0x0a0a0a));
    // Rear lamps in a cluster, above a black bumper
    look.dull.push(soft(0.2, 0.52, 0.07, side * 0.85, 0.96, -3.325, 0x141414, 0.025, 1));
    look.tail.push(soft(0.15, 0.2, 0.05, side * 0.85, 1.07, -3.355, 0xffffff, 0.02, 1));
    look.lit.push(soft(0.15, 0.1, 0.05, side * 0.85, 0.9, -3.355, new THREE.Color(0.5, 0.2, 0.03), 0.02, 1));
    look.chrome.push(soft(0.15, 0.08, 0.05, side * 0.85, 0.79, -3.355, 0xd8dcde, 0.02, 1));
    look.dull.push(soft(0.24, 0.13, 0.08, side * 0.72, 0.46, -3.37, 0x0d0d0d, 0.03, 1));
    if (!ours) look.decal.push(onSide(label("cabin", 5.5, 0.78, 0.5), side, 0.975, 1.83, -0.2));
  }
  look.decal.push(onSide(label("title", 2.2, 0.17), 1, 1.047, 0.84, -0.85), onSide(label("title", 2.6, 0.2), -1, 1.047, 0.84, -0.3), onSide(label("seats", 0.36, 0.18), 1, 1.047, 0.84, 0.47), onSide(label("seats", 0.36, 0.18), -1, 1.047, 0.84, 1.42));
  look.decal.push(label("title", 1.3, 0.125).rotateY(Math.PI).translate(0, 1.29, -3.352), label("rear", 0.46, 0.115).rotateY(Math.PI).translate(0, 0.72, -3.375), label("seats", 0.26, 0.13).rotateY(Math.PI).translate(0.5, 0.93, -3.355), label("notice", 0.34, 0.12).rotateY(Math.PI).translate(-0.48, 0.93, -3.355));
  look.dull.push(soft(1.98, 0.17, 0.12, 0, 0.45, -3.35, 0x1a1a1b, 0.05), soft(0.56, 0.17, 0.03, 0, 0.73, -3.35, 0x111111, 0.012, 1), soft(0.62, 0.035, 0.05, 0, 0.83, -3.37, 0x1c1c1c, 0.012, 1), tube(0.035, 0.16, -0.62, 0.3, -3.3, 0x333333));
  look.dull.push(paint(new THREE.BoxGeometry(0.7, 0.016, 0.02).rotateZ(0.2).translate(0.2, 1.52, -3.35), 0x080808), soft(0.2, 0.05, 0.05, 0, 1.05, -3.36, 0x161616, 0.02, 1));

  // On the roof: a cooler, a hatch, ribs and the box behind the front board
  look.paint.push(soft(1.24, 0.17, 1.7, 0, 2.71, -1.35, 0xcfc8b2, 0.07), soft(0.72, 0.06, 0.6, 0, 2.68, 0.7, 0xcfc8b2, 0.03), soft(1.56, 0.42, 0.34, 0, 2.52, 2.92, RED, 0.06), soft(1.58, 0.4, 0.2, 0, 2.5, -3.2, RED, 0.06));
  for (let i = 0; i < 9; i++) look.dull.push(box(1.0, 0.012, 0.035, 0, 2.8, -2.0 + i * 0.16, 0x4e4b42));
  look.decal.push(label("vents", 1.1, 0.12).rotateY(Math.PI).translate(0, 2.71, -2.206));
  for (const x of [-0.74, 0.74]) look.paint.push(soft(0.03, 0.03, 4.6, x, 2.625, -0.2, RED, 0.012, 1));
  return look;
}

export function sedan(kind: "red" | "green" | "car"): Look {
  const look = blank();
  const body = kind === "red" ? 0xa81218 : kind === "green" ? 0x1f6a3c : 0xffffff, roof = kind === "red" ? 0xb9bdc0 : kind === "green" ? 0xdcdcd6 : body;
  const levels: Level[] = [
    [0.2, 0.78, 2.12, -2.12, 0.3], [0.32, 0.855, 2.23, -2.22, 0.36], [0.46, 0.885, 2.28, -2.27, 0.38], [0.5, 0.878, 2.265, -2.255, 0.38], [0.68, 0.885, 2.25, -2.25, 0.36], [0.78, 0.873, 2.19, -2.23, 0.34], [0.83, 0.855, 2.08, -2.2, 0.34],
    [0.915, 0.835, 1.2, -2.1, 0.3], [0.945, 0.815, 1.06, -1.72, 0.24], [0.965, 0.805, 1.0, -1.66, 0.22], [1.15, 0.745, 0.74, -1.47, 0.2], [1.335, 0.685, 0.47, -1.26, 0.18], [1.36, 0.677, 0.43, -1.23, 0.18], [1.41, 0.65, 0.34, -1.14, 0.18], [1.445, 0.56, 0.16, -0.98, 0.18], [1.46, 0.35, -0.1, -0.75, 0.12],
  ];
  const low = -2.12 + 0.3, long = 4.24 - 0.6;
  const at = (u: number) => low + u * long;
  const skin = hull(levels, {
    sides: [0.03, 0.055, 0.2, 0.215, 0.49, 0.503, 0.52, 0.533, 0.945, 0.97].map(at), fronts: [0, 0.94, 0.97, 0.5], wheels: [1.36, -1.36], arch: 0.38, sink: 0.012,
    open: ({ face, y, u, ahead }) => {
      if (y > 0.945 && y < 1.36) {
        const seal = y < 0.965 || y > 1.335;
        const across = face === "left" || face === "right" ? (u > 0.055 && u < 0.49) || (u > 0.533 && u < 0.945) : face === "corner" ? ahead && u > 2.5 : Math.abs(u) < 0.97;
        if (across) return seal ? { color: SEAL } : { color: 0x1a2024, glass: true };
        if (face !== "corner" && ((face !== "left" && face !== "right") || (u > 0.49 && u < 0.533))) return { color: SEAL };
      }
      return { color: y > 1.36 ? roof : y < 0.34 ? 0x202124 : body };
    },
  });
  look.paint.push(skin.paint);
  look.glass.push(skin.glass!);
  addWheels(look, [1.36, -1.36], 0.885, 0.31, 0.38);
  look.dull.push(box(1.1, 0.12, 4.1, 0, 0.27, 0, 0x070707));
  look.decal.push(label("grille", 0.78, 0.13).translate(0, 0.66, 2.265), label("plate", 0.42, 0.1).translate(0, 0.42, 2.295), label("rear", 0.42, 0.1).rotateY(Math.PI).translate(0, 0.62, -2.268));
  look.chrome.push(box(0.82, 0.016, 0.03, 0, 0.73, 2.25, CHROME));
  look.dull.push(box(1.2, 0.05, 0.05, 0, 0.36, 2.25, 0x0c0c0c), box(1.1, 0.06, 0.05, 0, 0.36, -2.24, 0x0c0c0c));
  for (const side of [-1, 1]) {
    headlamp(look, side * 0.62, 0.67, 2.2, 0.32, 0.13);
    look.lit.push(soft(0.07, 0.1, 0.08, side * 0.8, 0.67, 2.13, new THREE.Color(0.6, 0.24, 0.03), 0.02, 1));
    look.tail.push(soft(0.32, 0.12, 0.06, side * 0.66, 0.7, -2.245, 0xffffff, 0.025, 1));
    look.chrome.push(soft(0.1, 0.1, 0.05, side * 0.43, 0.7, -2.245, 0xd8dcde, 0.02, 1));
    look.paint.push(soft(0.09, 0.12, 0.17, side * 0.93, 0.99, 0.78, body, 0.04, 1));
    look.dull.push(box(0.012, 0.52, 0.012, side * 0.885, 0.62, 0.08, 0x0c0c0c), box(0.012, 0.52, 0.012, side * 0.885, 0.62, -0.92, 0x0c0c0c), box(0.012, 0.03, 0.16, side * 0.888, 0.79, -0.12, CHROME), box(0.012, 0.03, 0.16, side * 0.888, 0.79, -1.05, CHROME), box(0.016, 0.03, 1.9, side * 0.888, 0.52, 0, 0x16171a));
    if (kind !== "car") look.decal.push(onSide(label("door", 0.24, 0.24), side, 0.9, 0.66, 0.42));
  }
  if (kind !== "car") {
    look.dull.push(box(0.6, 0.03, 0.16, 0, 1.475, -0.3, 0x1a1a1a));
    look.decal.push(label("taxi", 0.54, 0.19, 1.7).translate(0, 1.58, -0.225), label("taxi", 0.54, 0.19, 1.7).rotateY(Math.PI).translate(0, 1.58, -0.375));
    look.lit.push(box(0.54, 0.19, 0.145, 0, 1.58, -0.3, new THREE.Color(0.6, 0.57, 0.45)));
  }
  return look;
}

export function van(): Look {
  const look = blank();
  const levels: Level[] = [
    [0.24, 0.84, 2.36, -2.4, 0.22], [0.36, 0.9, 2.45, -2.46, 0.26], [0.52, 0.935, 2.48, -2.48, 0.28], [0.56, 0.93, 2.465, -2.47, 0.28], [0.95, 0.94, 2.4, -2.47, 0.28], [1.05, 0.938, 2.28, -2.47, 0.28], [1.08, 0.937, 2.23, -2.47, 0.27],
    [1.11, 0.935, 2.19, -2.465, 0.26], [1.4, 0.92, 1.92, -2.45, 0.24], [1.7, 0.895, 1.62, -2.42, 0.22], [1.73, 0.89, 1.58, -2.415, 0.22], [1.86, 0.86, 1.4, -2.38, 0.24], [1.94, 0.76, 1.16, -2.28, 0.26], [1.965, 0.5, 0.8, -2, 0.2],
  ];
  const at = (u: number) => -2.4 + 0.22 + u * (4.76 - 0.44);
  const skin = hull(levels, {
    sides: [0.62, 0.632, 0.71, 0.722, 0.955, 0.97].map(at), fronts: [0, 0.95, 0.975, 0.72, 0.7], wheels: [1.56, -1.5], arch: 0.42, sink: 0.014,
    open: ({ face, y, u, ahead }) => {
      if (y > 1.08 && y < 1.73) {
        const seal = y < 1.11 || y > 1.7;
        const ends = ahead ? Math.abs(u) < 0.975 : Math.abs(u) < 0.72;
        const across = face === "left" || face === "right" ? u > 0.722 && u < 0.955 : face === "corner" ? ahead && u > 2.5 : ends;
        if (across) return seal ? { color: SEAL } : { color: 0x1a2024, glass: true };
      }
      return { color: y < 0.54 ? 0x2c2d30 : 0xffffff };
    },
  });
  look.paint.push(skin.paint);
  look.glass.push(skin.glass!);
  addWheels(look, [1.56, -1.5], 0.93, 0.34, 0.42);
  look.dull.push(box(1.16, 0.14, 4.6, 0, 0.32, 0, 0x070707));
  look.decal.push(label("grille", 0.7, 0.14).translate(0, 0.8, 2.445), label("plate", 0.42, 0.1).translate(0, 0.46, 2.5), label("rear", 0.42, 0.1).rotateY(Math.PI).translate(0, 0.76, -2.485));
  for (const side of [-1, 1]) {
    headlamp(look, side * 0.64, 0.8, 2.39, 0.3, 0.17);
    look.tail.push(soft(0.12, 0.36, 0.06, side * 0.84, 0.98, -2.465, 0xffffff, 0.02, 1));
    look.dull.push(soft(0.1, 0.24, 0.13, side * 1.03, 1.28, 1.85, 0x111214, 0.035, 1), box(0.012, 1.3, 0.012, side * 0.932, 1.1, 0.5, 0x141414), box(0.012, 1.3, 0.012, side * 0.93, 1.1, -0.75, 0x141414), box(0.02, 0.03, 2.2, side * 0.935, 1.02, -1.1, 0x18191b));
  }
  look.dull.push(box(0.012, 1.25, 0.012, 0, 1.15, -2.475, 0x141414), box(0.2, 0.04, 0.04, 0.1, 0.98, -2.48, 0x111111));
  return look;
}

export function decker(): Look {
  const look = blank();
  const BODY = 0xa3161c, WHITE = 0xe2ddd0;
  const levels: Level[] = [
    [0.28, 1.14, 5.12, -5.1, 0.24], [0.4, 1.19, 5.19, -5.17, 0.28], [0.95, 1.2, 5.21, -5.2, 0.3], [1.14, 1.2, 5.21, -5.2, 0.3], [1.18, 1.2, 5.21, -5.2, 0.3], [2.1, 1.2, 5.19, -5.19, 0.3], [2.14, 1.2, 5.19, -5.19, 0.3], [2.42, 1.2, 5.18, -5.18, 0.3], [2.86, 1.2, 5.16, -5.17, 0.3],
    [2.9, 1.2, 5.15, -5.17, 0.3], [3.72, 1.18, 5.05, -5.13, 0.3], [3.76, 1.177, 5.04, -5.12, 0.3], [4.04, 1.14, 4.97, -5.05, 0.32], [4.17, 1.02, 4.84, -4.93, 0.34], [4.21, 0.7, 4.5, -4.6, 0.3],
  ];
  const bays = Array.from({ length: 8 }, (_, i) => -4.8 + i * 1.2);
  const skin = hull(levels, {
    sides: [...bays.flatMap((z) => [z - 0.04, z + 0.04]), 4.7], fronts: [0, 0.95, 0.975, 0.72, 0.7], wheels: [3.3, -3.1], arch: 0.6, sink: 0.02,
    open: ({ face, y, z, u, ahead }) => {
      const low = y > 1.14 && y < 2.14, high = y > 2.86 && y < 3.76;
      if (low || high) {
        const seal = y < 1.18 || (y > 2.1 && y < 2.9) || y > 3.72;
        const onFlank = (face === "left" || face === "right") && z > -4.76 && z < 4.7 && !bays.some((b) => Math.abs(b - z) < 0.04) && !(low && z < -3.6);
        const onEnd = face === "front" || (face === "corner" && ahead && u > 1.5) || (face === "back" && high && Math.abs(u) < 0.72);
        if (onFlank || onEnd) return seal ? { color: SEAL } : { color: 0x1d2428, glass: true };
        if (z > -4.76 && z < 4.7 && !(low && z < -3.6)) return { color: SEAL };
      }
      return { color: y < 0.42 ? 0x1c1d1f : y > 2.14 && y < 2.42 ? WHITE : BODY };
    },
  });
  look.paint.push(skin.paint);
  look.glass.push(skin.glass!);
  addWheels(look, [3.3, -3.1], 1.19, 0.49, 0.6);
  look.dull.push(box(1.6, 0.2, 10, 0, 0.42, 0, 0x060606), box(1.5, 0.7, 0.05, 0, 0.9, -5.2, 0x17181a));
  for (const side of [-1, 1]) {
    // Pictures of people inside show through the glass
    look.decal.push(onSide(label("cabin", 8.3, 0.86, 0.75), side, 1.188, 1.64, 0.55), onSide(label("upper", 9.4, 0.78, 0.75), side, 1.188, 3.31, 0));
    look.decal.push(onSide(label(side > 0 ? "advert" : "advert2", 6.6, 0.62), side, 1.21, 2.5, 0.1));
    headlamp(look, side * 0.82, 0.78, 5.21, 0.36, 0.2);
    look.tail.push(soft(0.16, 0.44, 0.06, side * 1, 1.0, -5.17, 0xffffff, 0.02, 1));
    look.dull.push(soft(0.1, 0.42, 0.2, side * 1.42, 2.2, 5.22, 0x101010, 0.04, 1), paint(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6).rotateZ(side * 1.2).translate(side * 1.26, 2.42, 5.18), 0x101010));
  }
  look.decal.push(label("route", 1.7, 0.3, 4).translate(0, 2.55, 5.2), label("plate", 0.46, 0.115).translate(0, 0.5, 5.22), label("rear", 0.46, 0.115).rotateY(Math.PI).translate(0, 0.62, -5.23), label("route", 0.9, 0.16, 4).rotateY(Math.PI).translate(0, 2.6, -5.2), label("grille", 1.2, 0.3).rotateY(Math.PI).translate(0, 1.0, -5.23));
  return look;
}

/** The materials that go with each part of a vehicle, in drawing order. */
export const DRESSED = [["paint", mats.shiny], ["glass", mats.tinted], ["dull", mats.props], ["chrome", mats.chrome], ["lit", mats.lit]] as const;
