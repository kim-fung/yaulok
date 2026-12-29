import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Place } from "./plan.ts";
import { bumps, scan } from "./scans.ts";
import { beamTexture, glowTexture, shadowTexture } from "./textures.ts";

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
/** How light it is, from night at 0 to day at 1. */
export const daylight = { value: 0 };
const shared = { lightMapTop: { value: lights.texture }, lightArea: { value: AREA }, soaking };

/** As wet as can be whatever the weather, for the sea and lakes. */
const WATER = 9;

interface Finish {
  /** How much rain it collects, from 0 to 1. */
  wet?: number;
  /** How much of the light from signs it picks up. */
  glow?: number;
  /** How uneven its colour is over several metres. Only for things that never move. */
  aged?: number;
  /** How much of it has rubbed away, as with paint on a road. */
  worn?: number;
  /** Where its bumps come from: a scanned surface, or a building front that also says which parts are painted. */
  packed?: "scan" | "front";
  /** Whether it is a cut-out picture, such as a tree. */
  card?: boolean;
  /** Whether the road has thrown dirt up its sides. */
  driven?: boolean;
  /** Whether its glow is lamplight falling on it, and so takes on its own colour. */
  lamplit?: boolean;
}

const { normal_fragment_maps, roughnessmap_fragment, color_fragment } = THREE.ShaderChunk;
const PACKED_BUMPS = normal_fragment_maps.replace("texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", `texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  mapN.z = sqrt(max(1.0 - dot(mapN.xy, mapN.xy), 0.04));`);
const PACKED_ROUGHNESS = {
  scan: roughnessmap_fragment.replace("texelRoughness.g", "texelRoughness.b"),
  front: roughnessmap_fragment.replace("roughnessFactor *= texelRoughness.g", "roughnessFactor = mix(0.09, 0.86, smoothstep(0.05, 0.5, texelRoughness.b))"),
};
const PAINTED = color_fragment.replace("diffuseColor *= vColor;", "diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, smoothstep(0.62, 0.9, texture2D(roughnessMap, vRoughnessMapUv).b));");

/**
 * Standard material that also picks up light from nearby signs. Its transparency
 * channel goes above 1 where the surface is wet enough to mirror the street.
 */
export function city(options: THREE.MeshStandardMaterialParameters = {}, { wet = 0, glow = 1, aged = 0, worn = 0, packed, card, driven, lamplit }: Finish = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { wetness: { value: wet }, glowAmount: { value: glow }, aged: { value: aged }, worn: { value: worn } });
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
    if (packed) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", PACKED_BUMPS);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vPlace;
        varying float vUp;
        uniform sampler2D lightMapTop;
        uniform vec4 lightArea;
        uniform float wetness, glowAmount, soaking, aged, worn;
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
      .replace("#include <color_fragment>", `${packed === "front" ? PAINTED : color_fragment}
        if (worn > 0.0 && length(vViewPosition) < 70.0 && patches(vPlace.xz * 9.0) * 0.45 + patches(vPlace.xz * 31.0) * 0.55 < worn) discard;
        if (aged > 0.0) {
          vec2 spot = abs(vUp) > 0.7 ? vPlace.xz : vec2(vPlace.x + vPlace.z, vPlace.y);
          diffuseColor.rgb *= 1.0 + aged * (patches(spot * 0.13) * 0.8 + patches(spot * 0.71 + 7.0) * 0.8 + patches(spot * 3.3) * 0.4 - 1.0);
        }
        float soaked = wetness * soaking * smoothstep(0.85, 0.97, vUp);
        float puddle = 0.0;
        if (wetness > 8.0) soaked = puddle = 0.95;
        else if (soaked > 0.0) {
          puddle = smoothstep(0.5, 0.66, patches(vPlace.xz * 0.22) * 0.65 + patches(vPlace.xz * 0.9) * 0.35);
          diffuseColor.rgb *= 1.0 - (0.28 + 0.2 * puddle) * min(soaked, 1.0);
        }`)
      .replace("#include <roughnessmap_fragment>", `${packed ? PACKED_ROUGHNESS[packed] : roughnessmap_fragment}
        roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.55, min(soaked, 1.0)), 0.1, puddle * min(soaked, 1.0));`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        ${lamplit ? "totalEmissiveRadiance *= diffuseColor.rgb;" : ""}
        vec3 spill = texture2D(lightMapTop, (vPlace.xz - lightArea.xy) / lightArea.zw).rgb;
        totalEmissiveRadiance += diffuseColor.rgb * spill * glowAmount * 1.9 * exp(-max(vPlace.y - 1.0, 0.0) / 9.0);`)
      .replace("#include <fog_fragment>", `#include <fog_fragment>
        gl_FragColor.a += soaked * mix(0.4, 1.0, puddle);`);
    if (driven) {
      shader.vertexShader = shader.vertexShader.replace("varying float vUp;", "varying float vUp;\nvarying vec3 vBody;").replace("vec4 placed =", "vBody = transformed;\nvec4 placed =");
      shader.fragmentShader = shader.fragmentShader.replace("varying float vUp;", "varying float vUp;\nvarying vec3 vBody;").replace("float soaked =", `
        vec2 panel = vec2(vBody.x + vBody.z, vBody.y);
        float dirt = 1.0 - smoothstep(0.25, 1.15, vBody.y + (patches(panel * 2.3) - 0.5) * 0.5);
        float streaks = patches(vec2(panel.x * 17.0, panel.y * 0.8)) * patches(panel * 1.3 + 4.0);
        dirt = clamp(dirt * 0.42 + streaks * 0.16 * (1.0 - smoothstep(0.4, 0.8, abs(vUp))), 0.0, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.072, 0.056), dirt);
        float soaked =`).replace("#include <metalnessmap_fragment>", "roughnessFactor = mix(roughnessFactor, 0.8, dirt);\n#include <metalnessmap_fragment>")
        // Seen from behind, a flat roof would mirror the bright horizon and lose its colour
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1.0 - 0.7 * smoothstep(0.7, 1.0, vUp);");
    }
    // The street hides most of the sky from windows
    if (packed === "front") shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.22;");
    // Leaves and dry ground scatter a low sun instead of shining
    if (card || (packed === "scan" && wet !== WATER)) shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\nreflectedLight.directSpecular *= ${card ? "0.0" : "mix(0.2, 1.0, min(soaked, 1.0))"};`);
    if (wet === WATER) shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.28 + 0.3 * patches(vPlace.xz * vec2(0.02, 0.06));");
    if (card) shader.fragmentShader = shader.fragmentShader.replace("#include <alphatest_fragment>", `
      // Leaves far away would fade to nothing as their picture shrinks
      vec2 across = fwidth(vMapUv) * vec2(textureSize(map, 0));
      diffuseColor.a *= 1.0 + max(0.0, log2(min(across.x, across.y))) * 0.35;
      // Cards seen edge-on would show as streaks
      vec3 flatWay = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      diffuseColor.a *= smoothstep(0.3, 0.62, abs(dot(flatWay, normalize(vViewPosition))));
      // Bare twigs are paler in the photographs than they look among leaves
      diffuseColor.rgb *= mix(vec3(0.34, 0.38, 0.3), vec3(1.0), smoothstep(0.0, 0.05, diffuseColor.g - diffuseColor.r));
      #include <alphatest_fragment>`);
    // Still water has no bumps
    if (packed === "scan") shader.fragmentShader = shader.fragmentShader.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * (wetness > 8.0 ? 1.0 : 1.0 - puddle * min(soaked, 1.0));");
  };
  material.customProgramCacheKey = () => `city-${packed}-${card}-${wet === WATER}-${driven}-${lamplit}`;
  return material;
}
/** The sea and lakes, with ripples that break up what they reflect. */
export const waves = () => city({ vertexColors: true, normalMap: bumps("plaster"), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.1 }, { wet: WATER, packed: "scan" });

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

/** Buildings across the water, whose lights go out in the day. */
export function distant(material: THREE.MeshBasicMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.daylight = daylight;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float daylight;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb * 1.6, vec3(0.2, 0.23, 0.27) + diffuseColor.rgb * 0.16, daylight);");
  };
  return material;
}

/** Soft-edged pictures on top of something solid, which leave its wetness alone. */
export function laid<T extends THREE.Material>(material: T): T {
  shine(material);
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  (material as T & { fog: boolean }).fog = true;
  material.polygonOffset = true;
  material.polygonOffsetFactor = material.polygonOffsetUnits = -2;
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

/** Joins shapes from all over a place into one mesh for each area, so those out of view cost nothing. */
export function spread(parts: THREE.BufferGeometry[], material: THREE.Material, size = 100) {
  const areas = new Map<string, THREE.BufferGeometry[]>(), middle = new THREE.Vector3();
  for (const part of parts) {
    part.computeBoundingBox();
    part.boundingBox!.getCenter(middle);
    const area = `${Math.floor(middle.x / size)} ${Math.floor(middle.z / size)}`;
    if (!areas.has(area)) areas.set(area, []);
    areas.get(area)!.push(part);
  }
  return [...areas.values()].map((near) => new THREE.Mesh(merge(near), material));
}

const bounds = new THREE.Sphere();
/** Whether something this big, standing here, could be in the picture. */
export const inView = (view: THREE.Frustum, x: number, z: number, radius: number) => {
  bounds.center.set(x, radius * 0.4, z);
  bounds.radius = radius;
  return view.intersectsSphere(bounds);
};

/** Points a shape's picture at one part of a larger picture. */
export function crop(geometry: THREE.BufferGeometry, u: number, v: number, w: number, h: number) {
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h);
  return geometry;
}

const glow = glowTexture();
export const mats = {
  props: city({ vertexColors: true }),
  /** Street furniture and other solid things that stay put. */
  fixed: city({ vertexColors: true, roughness: 0.75 }, { aged: 0.35 }),
  concrete: city({ vertexColors: true, map: scan("concrete", "#a5a39c"), normalMap: bumps("concrete"), roughnessMap: bumps("concrete"), roughness: 1 }, { aged: 0.4, packed: "scan" }),
  /** Car paint, seen from both sides since it is so thin. */
  shiny: city({ vertexColors: true, roughness: 0.28, side: THREE.DoubleSide }, { glow: 0.8, driven: true }),
  tinted: city({ vertexColors: true, roughness: 0.05, metalness: 0.35 }, { glow: 0.15 }),
  chrome: city({ vertexColors: true, roughness: 0.3, metalness: 0.8 }, { glow: 0.5 }),
  /** Things that give off their own light. Colours above 1 bloom. */
  lit: new THREE.MeshBasicMaterial({ vertexColors: true }),
  /** The same for vehicles, whose lamps are dim or off by day. */
  lamps: new THREE.MeshBasicMaterial({ vertexColors: true }),
  pool: shine(new THREE.MeshBasicMaterial({ map: glow, vertexColors: true })),
  beam: shine(new THREE.MeshBasicMaterial({ map: beamTexture(), vertexColors: true })),
  shadow: laid(new THREE.MeshBasicMaterial({ map: shadowTexture(), color: 0, opacity: 0.62 })),
  glow,
};
/** Kept when one place is swapped for another. */
export const isShared = (material: THREE.Material) => Object.values(mats).includes(material as never);
mats.lit.color.setScalar(1.45);

/** A shadow with soft edges lying on the ground, this wide and this long. */
export const shadow = (w: number, d: number, x: number, z: number, y = 0.02) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);

/** A solid shape covered in one of the scanned surfaces, which carries on from one shape to the next. */
export function cover(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation = 0xffffff, size = 4) {
  const g = paint(geometry, color), { position, normal, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    if (Math.abs(normal.getY(i)) > 0.7) uv.setXY(i, x / size, z / size);
    else uv.setXY(i, (Math.abs(normal.getX(i)) > 0.7 ? z : x) / size, y / size);
  }
  return g;
}