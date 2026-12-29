import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Place } from "./plan.ts";
import { glowTexture } from "./textures.ts";

/** The ground covered by the light map, as x, z, width and depth. */
const AREA = new THREE.Vector4(0, 0, 1, 1);
const MAP = 1024;

/** A picture of the city from above holding the coloured light that signs and lamps throw on their surroundings. */
class LightMap {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = MAP;
    this.ctx = canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }

  /** Starts again in the dark, covering a new place. */
  reset({ edge }: Place) {
    AREA.set(edge.minX - 30, edge.minZ - 30, edge.maxX - edge.minX + 60, edge.maxZ - edge.minZ + 60);
    this.ctx.globalCompositeOperation = "source-over";
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, MAP, MAP);
    this.ctx.globalCompositeOperation = "lighter";
  }

  add(x: number, z: number, radius: number, color: string, strength: number) {
    const { ctx } = this;
    ctx.save();
    ctx.scale(MAP / AREA.z, MAP / AREA.w);
    ctx.translate(x - AREA.x, z - AREA.y);
    const { r, g, b } = new THREE.Color(color).multiplyScalar(255);
    const at = (alpha: number) => `rgb(${r * alpha * strength} ${g * alpha * strength} ${b * alpha * strength})`;
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    light.addColorStop(0, at(1));
    light.addColorStop(0.3, at(0.52));
    light.addColorStop(0.65, at(0.12));
    light.addColorStop(1, at(0));
    ctx.fillStyle = light;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }
}

export const lights = new LightMap();
/** How wet everything is, which the weather sets. */
export const soaking = { value: 1 };
const shared = { lightMapTop: { value: lights.texture }, lightArea: { value: AREA }, soaking };

/**
 * Standard material that also picks up light from nearby signs. Its transparency
 * channel goes above 1 where the surface is wet enough to mirror the street.
 */
export function city(options: THREE.MeshStandardMaterialParameters = {}, { wet = 0, glow = 1 } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { wetness: { value: wet }, glowAmount: { value: glow } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;\nvarying float vUp;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 placed = vec4(transformed, 1.0);
        vec3 upward = objectNormal;
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
          upward = mat3(instanceMatrix) * upward;
        #endif
        vPlace = (modelMatrix * placed).xyz;
        vUp = normalize(mat3(modelMatrix) * upward).y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vPlace;
        varying float vUp;
        uniform sampler2D lightMapTop;
        uniform vec4 lightArea;
        uniform float wetness, glowAmount, soaking;
        float dots(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float patches(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dots(i), dots(i + vec2(1, 0)), f.x), mix(dots(i + vec2(0, 1)), dots(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float soaked = wetness * soaking * smoothstep(0.85, 0.97, vUp);
        float puddle = 0.0;
        if (soaked > 0.0) {
          puddle = smoothstep(0.42, 0.62, patches(vPlace.xz * 0.22) * 0.65 + patches(vPlace.xz * 0.9) * 0.35);
          diffuseColor.rgb *= 1.0 - 0.35 * puddle * soaked;
        }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.07, puddle * min(soaked, 1.0));`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec3 spill = texture2D(lightMapTop, (vPlace.xz - lightArea.xy) / lightArea.zw).rgb;
        totalEmissiveRadiance += diffuseColor.rgb * spill * glowAmount * 1.7 * exp(-max(vPlace.y - 1.0, 0.0) / 9.0);`)
      .replace("#include <fog_fragment>", `#include <fog_fragment>
        gl_FragColor.a += soaked * mix(0.45, 1.0, puddle);`);
  };
  material.customProgramCacheKey = () => "city";
  return material;
}

/** Adds light to whatever is behind it, without changing how wet that looks. */
export function shine<T extends THREE.Material>(material: T): T {
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  (material as T & { fog: boolean }).fog = false;
  return material;
}

/** Gives a shape one flat colour, and a UV on the plain corner of the building textures. */
export function paint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, keepUv = false) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { count } = g.attributes.position;
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (!keepUv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.004), 2));
  return g;
}

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

export const tube = (radius: number, height: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, sides = 8, top = radius) =>
  paint(new THREE.CylinderGeometry(top, radius, height, sides).translate(x, y, z), color);

export const ball = (radius: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, detail = 6) =>
  paint(new THREE.SphereGeometry(radius, detail + 2, detail).translate(x, y, z), color);

export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts);

/** Points a shape's picture at one part of a larger picture. */
export function crop(geometry: THREE.BufferGeometry, u: number, v: number, w: number, h: number) {
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h);
  return geometry;
}

const glow = glowTexture();
export const mats = {
  props: city({ vertexColors: true }),
  shiny: city({ vertexColors: true, roughness: 0.28, metalness: 0.25 }, { glow: 0.8 }),
  /** Things that give off their own light. Colours above 1 bloom. */
  lit: new THREE.MeshBasicMaterial({ vertexColors: true }),
  pool: shine(new THREE.MeshBasicMaterial({ map: glow, vertexColors: true })),
  glow,
};
/** Kept when one place is swapped for another. */
export const isShared = (material: THREE.Material) => Object.values(mats).includes(material as never);
mats.lit.color.setScalar(1.9);
