/** Neon signs and light boxes: the pictures that tools/signs.ts draws, and the steel they hang from. */
import * as THREE from "three";
import { box, city, crop, paint } from "./materials.ts";
import { scan } from "./scans.ts";
import list from "./signs.json";

export interface Sign {
  kind: string; name: string;
  /** Its part of the picture, as left, bottom, width and height. */
  at: number[];
  ratio: number;
  /** The light it throws on the street, and how strong that is. */
  color: string; power: number;
  /** The way round it, for signs that aren't rectangles. */
  outline?: number[][];
  /** Set for signs in a picture of their own, which only one place needs. */
  sheet?: string;
}
export const SIGNS: Sign[] = list;

/** The light is stored at an eighth of its strength. */
const FULL = 8;
const drawn = (sheet: string, strength: number) => city({ map: scan(sheet, "#2c2622"), emissiveMap: scan(`${sheet}-light`, "#000"), emissive: 0xffffff, emissiveIntensity: strength, vertexColors: true, roughness: 0.55 }, { glow: 0.5 });
export const signMaterial = drawn("signs", FULL);
const sheets = new Map<string, THREE.MeshStandardMaterial>();
/** What to draw a sign with. Pictures that only one place needs aren't fetched until someone goes there. */
export function materialOf({ sheet }: Sign) {
  if (!sheet) return signMaterial;
  if (!sheets.has(sheet)) sheets.set(sheet, drawn(sheet, signMaterial.emissiveIntensity));
  return sheets.get(sheet)!;
}
export const isSign = (material: THREE.Material) => material === signMaterial || [...sheets.values()].some((sheet) => sheet === material);
/** Tubes pale as the sky brightens. By day most are off, and the paint shows. */
export const setSigns = (daylight: number) => { for (const material of [signMaterial, ...sheets.values()]) material.emissiveIntensity = FULL * (1 - 0.92 * daylight); };

const shapeOf = ({ outline = [] }: Sign, w: number, h: number, side: number) => new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(side * (x - 0.5) * w, (0.5 - y) * h)));

/** One face of a sign that sticks out over the road, seen from one end of the street or the other. */
export function faceOf(sign: Sign, w: number, h: number, side: number) {
  const [u, v, du, dv] = sign.at;
  if (!sign.outline) return paint(crop(new THREE.PlaneGeometry(w, h), u, v, du, dv).rotateY((side * Math.PI) / 2), 0xffffff, true);
  const g = new THREE.ShapeGeometry(shapeOf(sign, w, h, 1)), { uv, position } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + (position.getX(i) / w + 0.5) * du, v + (position.getY(i) / h + 0.5) * dv);
  return paint(g.rotateY((side * Math.PI) / 2), 0xffffff, true);
}

/** A thin bar between two points. */
export function rod(from: [number, number, number], to: [number, number, number], thick: number, color: number, sides = 4) {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), long = way.length();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
  return paint(new THREE.CylinderGeometry(thick, thick, long, sides, 1, true).translate(0, long / 2, 0).applyQuaternion(turn).translate(...from), color);
}

const STEEL = [0x3b3a37, 0x4c4238, 0x35383a, 0x54483c];
/** The metal box behind a sign's two faces, and the bars and wires that hold it. The road is towards +z and the wall towards -z. */
export function hang(sign: Sign, w: number, h: number, random: () => number) {
  const steel = STEEL[Math.floor(random() * STEEL.length)], wall = -w / 2 - 0.45, parts: THREE.BufferGeometry[] = [];
  if (sign.outline) {
    const shell = new THREE.ExtrudeGeometry(shapeOf(sign, w, h, -1), { depth: 0.29, bevelEnabled: false, curveSegments: 1 });
    parts.push(paint(shell.translate(0, 0, -0.145).rotateY(Math.PI / 2), steel));
  } else {
    parts.push(box(0.28, h, w, 0, 0, 0, 0x2b2825));
    // Folded edges stand a little proud of the faces
    for (const end of [-1, 1]) parts.push(box(0.36, 0.055, w + 0.09, 0, end * (h / 2 + 0.01), 0, steel), box(0.36, h, 0.055, 0, 0, end * (w / 2 + 0.01), steel));
  }
  const top = h / 2 + 0.16, reach = w * (sign.outline ? 0.3 : 0.46);
  for (const y of sign.outline ? [top, -h * 0.2] : [top, -h / 2 - 0.14]) for (const x of [-0.13, 0.13]) parts.push(rod([x, y, wall], [x, y, y > 0 ? reach : -w * 0.25], 0.032, steel));
  for (const z of [-reach, 0, reach]) if (!sign.outline || z <= 0) parts.push(box(0.3, 0.05, 0.05, 0, top, z, steel), box(0.05, 0.22, 0.05, 0, h / 2 + 0.07, z, steel));
  // Struts up from the wall, and wires down to it from above
  const lift = Math.min(2.6, w * 0.42);
  parts.push(rod([0, top + 0.02, reach * 0.35], [0, top + lift * 0.62, wall], 0.034, steel));
  for (const [x, z, up] of [[-0.75, reach, lift], [0.75, reach, lift], [-0.35, 0, lift * 1.2]]) parts.push(rod([Math.sign(x) * 0.13, top, z], [x, top + up, wall], 0.013, 0x1b1b1b, 3));
  // On older signs a brace crosses in front of the letters
  if (!sign.outline && w > 5 && random() < 0.35) for (const x of [-0.27, 0.27]) parts.push(rod([x, h / 2 + 0.1, w * 0.2], [x, -h / 2 - 0.1, wall], 0.03, steel));
  // A transformer, and the cable that feeds it
  parts.push(box(0.24, 0.3, 0.38, 0, -h / 2 - 0.3, -w / 2 + 0.35, 0x5b5d58), rod([0.05, -h / 2 - 0.3, -w / 2 + 0.2], [0.05, -h / 2 - 1.1, wall], 0.018, 0x121212, 3));
  return parts;
}