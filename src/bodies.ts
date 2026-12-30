/** The shapes of vehicles: rounded bodies with wheel arches, sunken windows and working lights. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { box, city, crop, laid, mats, merge, paint, tube } from "./materials.ts";
import { HK_FONT, canvasTexture } from "./textures.ts";

export type Parts = THREE.BufferGeometry[];
export const CREAM = 0xe6cf8c;
export const RED = 0xb01420;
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
  title: [0, 0, 1024, 100], square: [0, 100, 144, 112], eco: [144, 100, 112, 112], plate: [256, 100, 256, 64], rear: [256, 164, 256, 64], taxi: [512, 100, 256, 96], door: [768, 100, 128, 128], fare: [896, 100, 128, 128],
  cabin: [0, 228, 1024, 136], upper: [0, 364, 1024, 136], advert: [0, 500, 1024, 120], route: [0, 620, 512, 90], grille: [512, 620, 256, 90], notice: [768, 620, 256, 90], advert2: [0, 710, 1024, 120], permit: [0, 830, 128, 128], card: [128, 830, 128, 128], oil: [256, 830, 512, 128], back: [768, 830, 256, 194], lens: [0, 960, 256, 64],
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
  write("PUBLIC LIGHT BUS 16 SEATS", 262, 54, "bold 74px \"Arial Narrow\", Arial, sans-serif", "#f2eee0", 510);
  write("公共小型巴士十六座位", 776, 52, `bold 58px ${HK_FONT}`, "#f2eee0", 480);
  fill("square", "#15130c");
  ctx.fillStyle = "#dfa91c";
  ctx.fillRect(3, 103, 138, 106);
  for (const [text, y] of [["YL", 132], ["1688", 184]] as const) write(text, 72, y, "bold 54px Arial, sans-serif", "#15130c", 124);
  fill("eco", "#e9efe2");
  ctx.fillStyle = "#3b8a4e";
  ctx.fillRect(149, 105, 102, 62);
  write("潔淨燃氣", 200, 136, `bold 23px ${HK_FONT}`, "#f4f4e8");
  write("CLEAN GAS", 200, 190, "bold 17px Arial, sans-serif", "#2f6b3e");
  ctx.beginPath();
  ctx.arc(64, 894, 60, 0, 7);
  ctx.fillStyle = "#b8231f";
  ctx.fill();
  write("PSL", 64, 866, "bold 34px Arial, sans-serif", "#f4ead2");
  write("客運營業證", 64, 922, `bold 20px ${HK_FONT}`, "#f4ead2");
  // A fare card, as drivers prop against the windscreen
  fill("card", "#eee9da");
  write("全程", 192, 862, `bold 40px ${HK_FONT}`, "#a81018");
  write("$18", 192, 920, "bold 58px Arial, sans-serif", "#1c2a6a");
  ctx.fillStyle = "#e8efe6";
  ctx.beginPath();
  ctx.roundRect(258, 832, 508, 124, 46);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#3f8c8a";
  ctx.beginPath();
  ctx.roundRect(264, 838, 496, 112, 40);
  ctx.stroke();
  write("平安藥油", 420, 884, `900 58px ${HK_FONT}`, "#1c6a66");
  write("PEACE MEDICATED OIL", 420, 930, "bold 17px Arial, sans-serif", "#3f5a58");
  ctx.fillStyle = "#c4502c";
  ctx.beginPath();
  ctx.roundRect(610, 852, 52, 86, 10);
  ctx.fill();
  ctx.fillStyle = "#e6b84a";
  ctx.fillRect(622, 840, 28, 14);
  write("安", 636, 898, `900 38px ${HK_FONT}`, "#fff3d0");
  for (let leaf = 0; leaf < 5; leaf++) { ctx.fillStyle = leaf % 2 ? "#5aa06a" : "#7cb77a"; ctx.beginPath(); ctx.ellipse(700 + Math.sin(leaf * 1.3) * 20, 894 + Math.cos(leaf * 1.3) * 26, 9, 24, leaf * 1.3, 0, 7); ctx.fill(); }
  // Ribbed glass, darker round its edge, to go over a lamp
  for (let rib = 0; rib < 32; rib++) { ctx.fillStyle = `rgba(20,22,26,${rib % 2 ? 0.1 : 0.3})`; ctx.fillRect(rib * 8, 960, 8, 64); }
  for (const [w, dark] of [[14, 0.25], [7, 0.4]]) { ctx.strokeStyle = `rgba(12,13,15,${dark})`; ctx.lineWidth = w; ctx.strokeRect(0, 960, 256, 64); }
  fill("back", "#efe9d6");
  ctx.fillStyle = "#9c1d1c";
  ctx.fillRect(768, 830, 256, 62);
  write("大發月餅", 896, 863, `900 48px ${HK_FONT}`, "#f6e3a6");
  for (const [n, x] of [820, 896, 972].entries()) {
    ctx.fillStyle = ["#a8682a", "#bd7c36", "#a8682a"][n];
    ctx.beginPath(); ctx.arc(x, 936, 31, 0, 7); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#7c4518";
    ctx.beginPath(); ctx.arc(x, 936, 23, 0, 7); ctx.stroke();
    write("福", x, 938, `bold 26px ${HK_FONT}`, "#7c4518");
  }
  write("TAI FAT MOONCAKES", 896, 992, "bold 21px Arial, sans-serif", "#6a2018");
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
});
let picture: THREE.Texture | undefined;
/** Number plates and signs catch the light, so they glow a little. */
export const decalMaterial = () => {
  picture ??= decals();
  picture.userData.shared = true;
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

/**
 * Wraps a skin around a stack of levels. The skin is made of cells, and each can
 * be painted, glazed or left open. Wheels are cut out along the bottom. Behind
 * the anchor, sides keep their place at every height, so only the nose leans.
 */
function hull(levels: Level[], { sides, fronts, wheels, arch, open, sink = 0.022, anchor, bow = 0 }: { sides: number[]; fronts: number[]; wheels: number[]; arch: number; sink?: number; anchor?: number; /** How far the middle of the front bulges. */ bow?: number; open: (cell: Cell) => Surface }) {
  const [, , front0, back0, corner0] = levels[0];
  const low = back0 + corner0, high = front0 - corner0;
  const around = [1, 0.96, 0.85, 0.7, 0.5, 0.26, 0];
  const along = [...new Set([...sides, ...wheels.flatMap((z) => around.flatMap((r) => [z - r * arch, z + r * arch])), low, high].filter((z) => z >= low - 1e-6 && z <= high + 1e-6).map((z) => Math.round(z * 1000) / 1000))].sort((a, b) => a - b)
    .filter((z, i, all) => !i || z - all[i - 1] > 0.004).map((z) => (z - low) / (high - low));
  const wide = [...new Set(fronts.flatMap((x) => [x, -x]))].sort((a, b) => b - a);
  const BENDS = 4;
  type Rim = { face: Cell["face"]; u: number; ahead: boolean; at: (level: Level) => [x: number, z: number, nx: number, nz: number] };
  const rim: Rim[] = [];
  const side = (s: 1 | -1): Rim[] => along.map((u) => ({ face: s > 0 ? "left" : "right", u, ahead: u > 0.5, at: ([, w, f, b, c]) => {
    const z = low + (high - low) * u;
    // Roofs draw in from both ends, and take everything with them
    if (anchor === undefined || b + c > low + 0.05) return [s * w, b + c + (f - b - 2 * c) * u, s, 0];
    return [s * w, z > anchor ? anchor + ((z - anchor) * (f - c - anchor)) / (high - anchor) : u ? z : b + c, s, 0];
  } }));
  const bend = (s: 1 | -1, e: 1 | -1): Rim[] => Array.from({ length: BENDS - 1 }, (_, i) => {
    const angle = ((i + 1) / BENDS) * (Math.PI / 2), out = Math.cos(angle), on = Math.sin(angle);
    return { face: "corner", u: e > 0 ? 1 + i : -1 - i, ahead: e > 0, at: ([, w, f, b, c]) => [s * (w - c + c * out), e > 0 ? f - c + c * on : b + c - c * on, s * out, e * on] };
  });
  const end = (e: 1 | -1): Rim[] => wide.map((x) => ({ face: e > 0 ? "front" : "back", u: x, ahead: e > 0, at: ([, w, f, b, c]) => [x * (w - c), e > 0 ? f + bow * (1 - x * x) : b, 0, e] }));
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

function addWheels(look: Look, places: number[], half: number, radius: number, arch: number, fine = false, steel = 0x9da0a3) {
  const round = fine ? 28 : 16;
  const turned = (points: [number, number][], side: number) => new THREE.LatheGeometry(points.reverse().map(([r, x]) => new THREE.Vector2(r * radius, x)), round).rotateZ(-side * (Math.PI / 2));
  for (const z of places) for (const side of [-1, 1]) {
    const x = side * (half - 0.13);
    look.dull.push(paint(turned([[0.6, 0.085], [0.72, 0.105], [0.9, 0.1], [0.98, 0.075], [1, 0.04], [1, -0.08], [0.9, -0.1]], side).translate(x, radius, z), RUBBER));
    look.chrome.push(paint(turned([[0.001, 0.05], [0.16, 0.055], [0.2, 0.03], [0.5, 0.012], [0.57, 0.05], [0.62, 0.095], [0.66, 0.085]], side).translate(x, radius, z), steel));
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

/** The outline of a light bus at lamp height, for things that wrap round its corners. */
const RING = { half: 1.033, end: 3.3, corner: { front: 0.22, back: 0.16 }, bow: 0.055 };
const noseAt = (x: number) => RING.end + RING.bow * (1 - (x / (RING.half - RING.corner.front)) ** 2);

/** A strip that follows the front or back of a light bus from x, round its corner by so much of a turn, and on along the side. */
function strip(side: number, end: 1 | -1, x: number, stop: number, turn: number, along: number, low: number, high: number, out: number, color: THREE.ColorRepresentation) {
  const { half } = RING, corner = RING.corner[end > 0 ? "front" : "back"], flat = half - corner;
  const path: [x: number, z: number, nx: number, nz: number][] = [];
  const last = Math.min(stop, flat);
  for (let i = 0; i <= 4; i++) { const at = x + ((last - x) * i) / 4; path.push([at, end > 0 ? noseAt(at) : RING.end, 0, 1]); }
  if (turn > 0) for (let i = 1; i <= 5; i++) { const a = (i / 5) * turn * (Math.PI / 2); path.push([flat + Math.sin(a) * corner, RING.end - corner + Math.cos(a) * corner, Math.sin(a), Math.cos(a)]); }
  if (along) path.push([half, RING.end - corner - along, 1, 0]);
  const g = new THREE.PlaneGeometry(1, 1, path.length - 1, 1), { position } = g.attributes;
  path.forEach(([px, pz, nx, nz], i) => [high, low].forEach((y, row) => position.setXYZ(row * path.length + i, side * (px + nx * out), y, end * (pz + nz * out))));
  if (side * end < 0) g.setIndex([...g.index!.array].reverse());
  g.computeVertexNormals();
  return paint(g, color, true);
}

const lens = (g: THREE.BufferGeometry) => crop(g, DECALS.lens[0] / 1024, 1 - (DECALS.lens[1] + 64) / 1024, 0.25, 64 / 1024);

export const DOOR = { from: 0.72, to: 1.68, leaf: 0.475 };
/** Half of the folding door: a panel with a tall rounded window, running back from its hinge. */
export function doorLeaf() {
  const { leaf } = DOOR;
  const outline = (inset: number, low: number, high: number, r: number) => {
    const s = new THREE.Shape(), [a, b] = [inset, leaf - inset];
    s.moveTo(a + r, low).lineTo(b - r, low).quadraticCurveTo(b, low, b, low + r).lineTo(b, high - r).quadraticCurveTo(b, high, b - r, high).lineTo(a + r, high).quadraticCurveTo(a, high, a, high - r).lineTo(a, low + r).quadraticCurveTo(a, low, a + r, low);
    return s;
  };
  const cut = (outer: THREE.Shape, inner: THREE.Shape, deep: number, color: number) => {
    outer.holes.push(inner);
    return paint(new THREE.ExtrudeGeometry(outer, { depth: deep, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -deep / 2).rotateY(Math.PI / 2), color);
  };
  return {
    panel: cut(outline(0.006, 0.4, 2.29, 0.012), outline(0.085, 1.16, 2.2, 0.075), 0.03, CREAM),
    trim: merge([cut(outline(0.07, 1.145, 2.215, 0.088), outline(0.094, 1.169, 2.191, 0.068), 0.044, SEAL), box(0.036, 1.88, 0.012, 0, 1.345, -0.003, SEAL), box(0.042, 0.03, leaf - 0.05, 0, 0.44, -leaf / 2, 0x4a4b4c), box(0.045, 0.3, 0.022, 0.012, 0.92, -leaf + 0.05, 0x8d9092)]),
    pane: paint(new THREE.PlaneGeometry(leaf - 0.17, 1.04).rotateY(Math.PI / 2).translate(0, 1.68, -leaf / 2), 0x18282b),
  };
}

/** The housing for the front board, which swells out of the roof. */
function pod(): THREE.BufferGeometry {
  const stations = [[2.965, 0.5, 2.88], [2.955, 0.565, 2.915], [2.92, 0.6, 2.94], [2.72, 0.615, 2.945], [2.52, 0.635, 2.915], [2.32, 0.67, 2.83], [2.12, 0.715, 2.725], [1.92, 0.76, 2.645]];
  const profile = [[-1, 0], [-1, 0.45], [-0.985, 0.72], [-0.93, 0.9], [-0.82, 0.985], [-0.5, 1], [0, 1.005], [0.5, 1], [0.82, 0.985], [0.93, 0.9], [0.985, 0.72], [1, 0.45], [1, 0]];
  const base = 2.4, points = stations.map(([z, half, top]) => profile.map(([x, y]) => new THREE.Vector3(x * half, base + y * (top - base), z - (y > 0 ? y * 0.05 * Math.max(0, (z - 2.6) / 0.35) : 0))));
  const at: number[] = [];
  const tri = (...v: THREE.Vector3[]) => { for (const p of v) at.push(p.x, p.y, p.z); };
  for (let i = 0; i < points.length - 1; i++) for (let j = 0; j < profile.length - 1; j++) {
    const [a, b, c, d] = [points[i][j], points[i][j + 1], points[i + 1][j + 1], points[i + 1][j]];
    tri(a, b, c);
    tri(a, c, d);
  }
  const middle = new THREE.Vector3(0, 2.63, 2.95);
  for (let j = 0; j < profile.length; j++) tri(middle, points[0][(j + 1) % profile.length], points[0][j]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  return paint(toCreasedNormals(g, 0.7), RED);
}

/** A light bus, 6.7 m long, after the ones that ran until the 2020s. Ours is open inside, and the rest have dark windows. */
export function minibus(ours: boolean): Look {
  const look = blank();
  const FRAME = 0x55585a, GLASS = 0x18282b, BLACK = 0x111213;
  const BAYS = { left: [[-3.02, -1.84], [-1.78, -0.6], [-0.54, 0.58], [1.8, 2.99]], right: [[-3.02, -1.84], [-1.78, -0.6], [-0.54, 0.58], [0.64, 1.74], [1.8, 2.99]] };
  const levels: Level[] = [
    [0.3, 1.0, 3.22, -3.24, 0.2], [0.36, 1.024, 3.27, -3.28, 0.21], [0.6, 1.031, 3.3, -3.3, 0.22], [0.62, 1.031, 3.3, -3.3, 0.22], [0.86, 1.034, 3.3, -3.3, 0.22], [0.93, 1.036, 3.3, -3.3, 0.22], [0.955, 1.037, 3.298, -3.3, 0.22], [0.985, 1.03, 3.295, -3.298, 0.22],
    [1.34, 1.033, 3.27, -3.295, 0.22], [1.37, 1.033, 3.26, -3.295, 0.22], [1.42, 1.032, 3.243, -3.294, 0.22], [1.45, 1.031, 3.232, -3.294, 0.22], [1.88, 1.013, 3.085, -3.285, 0.22], [2.285, 0.993, 2.935, -3.272, 0.22], [2.315, 0.99, 2.924, -3.27, 0.22],
    [2.34, 0.992, 2.92, -3.275, 0.22], [2.36, 1.0, 2.925, -3.28, 0.22], [2.46, 0.976, 2.87, -3.265, 0.24], [2.54, 0.93, 2.79, -3.215, 0.27], [2.595, 0.85, 2.68, -3.13, 0.3], [2.63, 0.72, 2.52, -2.96, 0.32], [2.655, 0.52, 2.25, -2.66, 0.3], [2.669, 0.3, 1.8, -2.15, 0.2], [2.676, 0.1, 1.1, -1.35, 0.08],
  ];
  const skin = hull(levels, {
    sides: [...BAYS.right.flatMap(([a, b]) => [a, a + 0.028, b - 0.028, b]), DOOR.from, DOOR.to, 2.44], fronts: [0, 0.5, 0.85], wheels: [2.12, -2.08], arch: 0.47, anchor: 2.4, bow: RING.bow,
    open: ({ face, y, z, u, ahead }) => {
      if (y > 2.34) return { color: RED };
      if (face === "left" && z > DOOR.from && z < DOOR.to) return y < 2.315 ? null : { color: CREAM };
      if (ahead && (face === "front" || face === "corner")) {
        if (y > 0.62 && y < 0.86) return { color: 0x25272a };
        if (y > 1.34 && y < 2.315 && (face === "front" || u > 2.2)) return y < 1.37 || y > 2.285 ? { color: SEAL } : { color: GLASS, glass: true };
      }
      if ((face === "back" || (face === "corner" && !ahead && u < -2.2)) && y > 1.42 && y < 2.315) return y < 1.45 || y > 2.285 ? { color: SEAL } : { color: GLASS, glass: true };
      if (face !== "left" && face !== "right") return { color: CREAM };
      // The first window drops down beside the driver
      if (z > 2.44 && y > 0.93 && y < 1.42) return y < 0.955 || y > 1.37 ? { color: SEAL } : { color: GLASS, glass: true };
      const bay = BAYS[face].find(([a, b]) => z > a && z < b);
      if (!bay || y < 1.42 || y > 2.315) return { color: CREAM };
      return z < bay[0] + 0.028 || z > bay[1] - 0.028 || y < 1.45 || y > 2.285 ? { color: FRAME } : { color: GLASS, glass: true };
    },
  });
  look.paint.push(skin.paint, pod());
  look.glass.push(skin.glass!);
  addWheels(look, [2.12], 1.03, 0.375, 0.47, ours, 0x64676a);
  addWheels(look, [-2.08], 1.0, 0.375, 0.47, ours, 0x4c4e51);
  look.dull.push(box(1.26, 0.16, 6.2, 0, 0.42, 0, 0x070707), box(1.3, 0.1, 0.5, 0, 0.3, -2.3, 0x0a0a0a), tube(0.035, 0.16, -0.62, 0.27, -3.2, 0x2c2c2c));
  const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick: number, color: number) => {
    const from = new THREE.Vector3(x0, y0, z0), way = new THREE.Vector3(x1, y1, z1).sub(from), long = way.length();
    return paint(new THREE.CylinderGeometry(thick, thick, long, 7).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate(x0, y0, z0), color);
  };

  // Bumpers in the body colour, deep and nearly square
  look.paint.push(soft(2.1, 0.27, 0.36, 0, 0.45, 3.25, CREAM, 0.055, ours ? 3 : 1), soft(2.08, 0.25, 0.3, 0, 0.45, -3.24, CREAM, 0.05, ours ? 3 : 1));
  look.dull.push(soft(1.7, 0.09, 0.3, 0, 0.3, 3.2, 0x17181a, 0.03, 1), box(0.05, 0.022, 0.012, -0.12, 0.47, -3.392, 0x18181a));

  // The front: lamps joined by a slatted grille, wipers, a badge and stickers
  look.dull.push(strip(1, 1, 0, 0.42, 0, 0, 0.655, 0.83, 0.006, 0x08090a), strip(-1, 1, 0, 0.42, 0, 0, 0.655, 0.83, 0.006, 0x08090a));
  // The smallest parts would never be seen on a bus passing by
  if (ours) for (let slat = 0; slat < 6; slat++) for (const side of [-1, 1]) look.dull.push(strip(side, 1, 0, 0.405, 0, 0, 0.664 + slat * 0.028, 0.678 + slat * 0.028, 0.018, 0x3a3d41));
  look.chrome.push(paint(new THREE.TorusGeometry(0.062, 0.008, 6, 26).scale(1.25, 1, 1).translate(0, 1.06, noseAt(0) + 0.004), CHROME), paint(new THREE.TorusGeometry(0.036, 0.007, 6, 20).translate(0, 1.06, noseAt(0) + 0.004), CHROME));
  look.decal.push(label("plate", 0.46, 0.115).translate(0, 0.46, 3.442), label("eco", 0.24, 0.24).translate(0.56, 1.08, noseAt(0.56) + 0.022), label("card", 0.15, 0.15).rotateX(-0.36).translate(0.62, 1.5, 3.19), label("card", 0.15, 0.15).rotateX(-0.36).translate(0.12, 1.47, 3.26));
  for (const side of [-1, 1]) {
    look.chrome.push(strip(side, 1, 0.45, 0.8, 0, 0, 0.638, 0.845, 0.006, 0xaeb2b5));
    look.lit.push(strip(side, 1, 0.465, 0.62, 0, 0, 0.655, 0.828, 0.012, new THREE.Color(1.5, 1.38, 1.12)), strip(side, 1, 0.632, 0.79, 0, 0, 0.655, 0.828, 0.012, HEAD));
    look.chrome.push(strip(side, 1, 0.806, 0.813, 0.92, 0, 0.645, 0.838, 0.008, 0xc7a27a));
    look.lit.push(strip(side, 1, 0.812, 0.813, 0.5, 0, 0.665, 0.818, 0.012, new THREE.Color(0.95, 0.4, 0.07)));
    look.decal.push(lens(strip(side, 1, 0.462, 0.79, 0, 0, 0.652, 0.831, 0.016, 0xffffff)), lens(strip(side, 1, 0.806, 0.813, 0.92, 0, 0.645, 0.838, 0.016, 0xffffff)), lens(strip(side, -1, 0.61, 0.873, 1, 0.09, 0.606, 0.858, 0.017, 0x888888)));
    look.lit.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14).rotateX(Math.PI / 2).translate(side * 0.72, 0.43, 3.428), new THREE.Color(0.55, 0.52, 0.44)));
    look.dull.push(paint(new THREE.TorusGeometry(0.056, 0.009, 5, 14).translate(side * 0.72, 0.43, 3.43), BLACK));
    // The mirrors hang from the front pillars
    look.paint.push(soft(0.19, 0.34, 0.085, side * 1.24, 1.98, 3.1, CREAM, 0.04, ours ? 2 : 1), bar(side * 0.92, 2.1, 2.92, side * 1.2, 2.06, 3.08, 0.014, CREAM), bar(side * 0.93, 1.9, 2.99, side * 1.2, 1.94, 3.08, 0.011, CREAM));
    look.chrome.push(paint(new THREE.PlaneGeometry(0.155, 0.3).rotateY(Math.PI).translate(side * 1.24, 1.98, 3.054), 0xdfe6ea));
    look.dull.push(soft(0.17, 0.315, 0.02, side * 1.24, 1.98, 3.06, 0x101112, 0.01, 1));
    look.lit.push(box(0.018, 0.05, 0.1, side * 1.04, 1.1, 2.2, new THREE.Color(0.62, 0.23, 0.035)));

    // Down the sides: panel joins, bars across the windows, a skirt line and guards behind the wheels
    const wall = side * 1.034, join = 0x8d7b4a;
    for (const z of side > 0 ? [-1.81, -0.55] : [-1.81, -0.55, 0.62, 1.77]) look.dull.push(box(0.009, 0.42, 0.01, side * 1.032, 1.2, z, join));
    for (const [a, b] of side > 0 ? [[-3.05, -2.5], [-1.66, 0.7]] : [[-3.05, -2.5], [-1.66, 1.7], [2.54, 3]]) look.dull.push(box(0.008, 0.01, b - a, wall, 0.71, (a + b) / 2, join));
    look.dull.push(box(0.05, 0.28, 0.3, side * 0.86, 0.29, -2.62, 0x0a0a0a), box(0.05, 0.24, 0.3, side * 0.86, 0.3, 1.58, 0x0a0a0a));
    for (const [a, b] of BAYS[side > 0 ? "left" : "right"]) {
      const middle = (a + b) / 2 - (b > 2.9 ? 0.18 : 0);
      look.dull.push(paint(new THREE.BoxGeometry(0.02, 0.85, 0.028).rotateZ(side * 0.046).translate(side * 1.003, 1.868, middle), 0x2a2c2e));
    }
    // Covers the lower back corner of the dropped window, which slopes
    const slope = new THREE.BufferGeometry();
    slope.setAttribute("position", new THREE.Float32BufferAttribute([1.036, 0.93, 2.43, 1.0335, 1.36, 2.43, 1.036, 0.93, 2.72].map((v, i) => (i % 3 ? v : v * side)), 3));
    slope.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(6), 2));
    slope.computeVertexNormals();
    look.paint.push(paint(slope, CREAM));
    look.dull.push(bar(side * 1.034, 0.945, 2.72, side * 1.032, 1.36, 2.435, 0.013, SEAL));

    // Lamps low on the back corners, and the lettering along the roof
    look.dull.push(strip(side, -1, 0.6, 0.873, 1, 0.1, 0.6, 0.865, 0.004, 0x1a0506));
    look.tail.push(strip(side, -1, 0.615, 0.873, 1, 0.085, 0.728, 0.852, 0.012, 0xffffff), strip(side, -1, 0.86, 0.873, 1, 0.085, 0.612, 0.722, 0.012, 0xffffff));
    look.lit.push(strip(side, -1, 0.74, 0.852, 0, 0, 0.612, 0.722, 0.012, new THREE.Color(0.42, 0.15, 0.025)));
    look.chrome.push(strip(side, -1, 0.615, 0.732, 0, 0, 0.612, 0.722, 0.012, 0xd8dcde));
    look.decal.push(onSide(label("title", 2.95, 0.15).rotateX(-0.236), side, 0.997, 2.415, -0.75));
    if (!ours) look.decal.push(onSide(label("cabin", 3.5, 0.8, 0.34).rotateX(-0.046), side, 0.9945, 1.868, -1.22));
  }
  look.dull.push(paint(new THREE.BoxGeometry(0.72, 0.016, 0.02).rotateZ(0.1).rotateX(-0.36).translate(0.42, 1.42, 3.27), 0x0a0a0a), paint(new THREE.BoxGeometry(0.72, 0.016, 0.02).rotateZ(0.1).rotateX(-0.36).translate(-0.38, 1.42, 3.27), 0x0a0a0a));
  look.dull.push(bar(0.1, 1.31, 3.325, 0.44, 1.42, 3.285, 0.011, 0x0a0a0a), bar(-0.7, 1.31, 3.285, -0.36, 1.42, 3.285, 0.011, 0x0a0a0a));

  // Louvres for the engine, and a painted advertisement behind the door
  look.dull.push(box(0.012, 0.2, 0.52, 1.03, 0.62, -1.24, 0x15130f));
  if (ours) for (let slat = 0; slat < 7; slat++) look.paint.push(paint(new THREE.BoxGeometry(0.02, 0.012, 0.5).rotateZ(-0.5).translate(1.04, 0.54 + slat * 0.027, -1.24), CREAM));
  look.decal.push(onSide(label("oil", 1.28, 0.32), 1, 1.04, 1.19, -1.15), onSide(label("oil", 1.28, 0.32), -1, 1.04, 1.19, -1.15));

  // The back: glass in three parts, with an emergency door set to one side
  const HIND = 3.3;
  for (const x of [0.43, -0.4]) look.dull.push(box(0.05, 0.86, 0.03, x, 1.868, -HIND + 0.022, BLACK), box(0.012, 0.8, 0.008, x, 1.01, -HIND - 0.001, 0x6f6138));
  look.dull.push(box(0.83, 0.012, 0.008, 0.015, 0.625, -HIND - 0.001, 0x6f6138));
  for (const y of [1.24, 0.75]) look.dull.push(soft(0.05, 0.11, 0.03, 0.47, y, -HIND - 0.012, BLACK, 0.012, 1), soft(0.05, 0.11, 0.03, -0.44, y, -HIND - 0.012, BLACK, 0.012, 1));
  look.dull.push(soft(0.13, 0.2, 0.012, -0.29, 1.21, -HIND - 0.004, BLACK, 0.006, 1), box(0.03, 0.12, 0.02, -0.29, 1.21, -HIND - 0.014, 0x8f2a22), soft(0.7, 0.07, 0.07, 0.02, 0.965, -HIND - 0.03, 0x141516, 0.025));
  look.lit.push(box(0.1, 0.02, 0.01, 0.02, 0.928, -HIND - 0.045, new THREE.Color(0.9, 0.85, 0.7)));
  look.decal.push(label("square", 0.27, 0.2).rotateY(Math.PI).translate(0.02, 0.81, -HIND - 0.014), label("permit", 0.21, 0.21).rotateY(Math.PI).translate(0.68, 1.24, -HIND - 0.008), label("back", 0.46, 0.33).rotateY(Math.PI).translate(0.08, 1.19, -HIND - 0.008), label("notice", 0.3, 0.105).rotateY(Math.PI).translate(-0.64, 1.28, -HIND - 0.008));
  // A round mirror hangs over the back, for reversing
  look.dull.push(bar(0.3, 2.34, -3.27, 0.3, 2.3, -3.46, 0.012, BLACK), bar(0.3, 2.3, -3.46, 0.16, 2.2, -3.5, 0.012, BLACK), paint(new THREE.SphereGeometry(0.12, 18, 8, 0, 7, 0, 1.25).scale(1, 0.55, 1).rotateX(-0.5).translate(0.13, 2.13, -3.5), BLACK));
  look.dull.push(soft(0.12, 0.07, 0.09, -0.05, 2.48, -3.25, BLACK, 0.02, 1));

  // The roof is bare but for a hatch and the joins between its panels
  look.paint.push(soft(0.7, 0.04, 0.62, 0, 2.668, 0.5, RED, 0.018, 1));
  if (ours) for (const z of [-1.9, -0.6, 1.3]) for (const side of [-1, 1]) look.dull.push(bar(0, 2.668, z, side * 0.5, 2.66, z, 0.005, 0x5c0b11), bar(side * 0.5, 2.66, z, side * 0.85, 2.598, z, 0.005, 0x5c0b11), bar(side * 0.85, 2.598, z, side * 0.976, 2.46, z, 0.005, 0x5c0b11));
  look.dull.push(soft(1.04, 0.39, 0.03, 0, 2.7, 2.956, 0x0c0c0d, 0.012, 1));

  if (!ours) for (const [n, z] of [DOOR.to, DOOR.to - DOOR.leaf].entries()) {
    const { panel, trim, pane } = doorLeaf();
    look.paint.push(panel.translate(1.012, 0, z - n * 0.004));
    look.dull.push(trim.translate(1.012, 0, z - n * 0.004));
    look.glass.push(pane.translate(1.012, 0, z - n * 0.004));
  }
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

/** A narrow double-deck tram, which draws its power from a wire. */
export function tram(): Look {
  const look = blank();
  const levels: Level[] = [
    [0.3, 0.86, 4.2, -4.2, 0.3], [0.42, 0.95, 4.38, -4.38, 0.38], [1.18, 0.98, 4.44, -4.44, 0.42], [1.22, 0.98, 4.44, -4.44, 0.42], [2.04, 0.98, 4.44, -4.44, 0.42], [2.08, 0.98, 4.44, -4.44, 0.42], [2.76, 0.98, 4.44, -4.44, 0.42],
    [2.8, 0.98, 4.44, -4.44, 0.42], [3.52, 0.97, 4.42, -4.42, 0.42], [3.56, 0.97, 4.42, -4.42, 0.42], [3.82, 0.94, 4.36, -4.36, 0.42], [3.98, 0.82, 4.2, -4.2, 0.4], [4.06, 0.5, 3.8, -3.8, 0.3],
  ];
  const posts = Array.from({ length: 8 }, (_, i) => -3.85 + i * 1.1);
  const skin = hull(levels, {
    sides: posts.flatMap((z) => [z - 0.05, z + 0.05]), fronts: [0, 0.32, 0.36, 0.9, 0.94], wheels: [], arch: 0.4, sink: 0.02,
    open: ({ face, y, z, u }) => {
      const low = y > 1.18 && y < 2.08, high = y > 2.76 && y < 3.56;
      if (low || high) {
        const seal = y < 1.22 || (y > 2.04 && y < 2.8) || y > 3.52;
        const across = face === "left" || face === "right" ? !posts.some((p) => Math.abs(p - z) < 0.05) : face !== "corner" && Math.abs(u) < 0.94 && (Math.abs(u) < 0.32 || Math.abs(u) > 0.36);
        if (across) return seal ? { color: SEAL } : { color: 0x1d2428, glass: true };
      }
      return { color: y < 0.42 ? 0x1c1d1f : y > 3.82 ? 0xc9c8c0 : 0xffffff };
    },
  });
  look.paint.push(skin.paint);
  look.glass.push(skin.glass!);
  look.dull.push(box(1.5, 0.3, 3.6, 0, 0.24, 0, 0x0a0a0a), box(1.2, 0.12, 0.3, 0, 0.2, 4.15, 0x151515), box(1.2, 0.12, 0.3, 0, 0.2, -4.15, 0x151515));
  for (const z of [-1.2, 1.2]) for (const side of [-1, 1]) look.dull.push(paint(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 14).rotateZ(Math.PI / 2).translate(side * 0.56, 0.36, z), 0x2a2a2a));
  // The pole that follows the wire, on its stand
  look.dull.push(box(0.5, 0.14, 1.1, 0, 4.12, -0.4, 0x3a3c3e), tube(0.05, 0.2, 0, 4.26, -0.4, 0x3a3c3e), paint(new THREE.CylinderGeometry(0.018, 0.026, 3.72, 6).translate(0, 1.86, 0).rotateX(-1.2).translate(0, 4.28, -0.4), 0x55585a));
  for (const side of [-1, 1]) {
    look.decal.push(onSide(label("cabin", 7.6, 0.8, 0.8), side, 0.972, 1.63, 0), onSide(label("upper", 7.6, 0.7, 0.8), side, 0.966, 3.16, 0));
    look.decal.push(onSide(label(side > 0 ? "advert2" : "advert", 5.4, 0.54), side, 0.992, 2.42, 0));
    look.tail.push(soft(0.12, 0.12, 0.05, side * 0.42, 0.72, -4.45, 0xffffff, 0.03, 1));
    look.dull.push(box(0.012, 1.62, 0.012, side * 0.985, 1.2, 3.35, 0x101010), box(0.012, 1.62, 0.012, side * 0.985, 1.2, -3.35, 0x101010));
  }
  headlamp(look, 0, 0.8, 4.44, 0.26, 0.24);
  look.decal.push(label("route", 1.1, 0.24, 4).translate(0, 2.42, 4.45), label("route", 1.1, 0.24, 4).rotateY(Math.PI).translate(0, 2.42, -4.45));
  return look;
}

/** The materials that go with each part of a vehicle, in drawing order. */
export const DRESSED = [["paint", mats.shiny], ["glass", mats.tinted], ["dull", mats.props], ["chrome", mats.chrome], ["lit", mats.lamps]] as const;
