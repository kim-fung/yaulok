/** Turns the files that bake.mjs downloads into small pictures for the game. Runs in a browser, from /tools/bake.html. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildCity } from "../src/city.ts";
import { daylight, soaking } from "../src/materials.ts";
import { PLACES } from "../src/plan.ts";
import { pictures, scan as picture } from "../src/scans.ts";
import type { Sim } from "../src/sim.ts";
import { SIGNS, setSigns } from "../src/signs.ts";
import { createSurroundings } from "../src/stage.ts";
import { Minibus } from "../src/vehicles.ts";
import { SHOPS, buildShop } from "./shops.ts";
import { signs } from "./signs.ts";
import { SPAN, WALLS, buildWall } from "./walls.ts";

const SOURCE = "/tools/source/";
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

async function send(name: string, canvas: HTMLCanvasElement, quality = 0.82) {
  const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/webp", quality));
  await fetch(`http://127.0.0.1:5899/${name}.webp`, { method: "POST", body: blob });
  return `${name} ${canvas.width}x${canvas.height} ${Math.round(blob.size / 1024)} KB`;
}

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return { element, ctx: element.getContext("2d", { willReadFrequently: true })! };
}

async function pixels(file: string, size: number) {
  const image = new Image();
  image.src = SOURCE + file;
  await image.decode();
  const { ctx } = canvas(size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/** One picture of a surface's colour, and one with its bumps in red and green and its roughness in blue. */
async function scan(id: string, name: string, { size = 1024, color = 1, bright = 1, contrast = 1 } = {}) {
  const [c, n, r] = await Promise.all(["c", "n", "r"].map((end) => pixels(`${id}_${end}.jpg`, size)));
  const mean = [0, 0, 0];
  for (let i = 0; i < c.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += c[i + k] / (c.length / 4);
  const middle = (mean[0] + mean[1] + mean[2]) / 3;
  const a = canvas(size, size), b = canvas(size, size);
  const left = a.ctx.createImageData(size, size), right = b.ctx.createImageData(size, size);
  for (let i = 0; i < c.length; i += 4) {
    const grey = (c[i] + c[i + 1] + c[i + 2]) / 3;
    for (let k = 0; k < 3; k++) left.data[i + k] = (middle + (grey + (c[i + k] - grey) * color - middle) * contrast) * bright;
    left.data[i + 3] = right.data[i + 3] = 255;
    right.data[i] = n[i];
    right.data[i + 1] = n[i + 1];
    right.data[i + 2] = r[i];
  }
  a.ctx.putImageData(left, 0, 0);
  b.ctx.putImageData(right, 0, 0);
  return [await send(name, a.element, 0.8), await send(`${name}-bumps`, b.element, 0.8)];
}

/** Draws a full-screen shader and hands back the result. */
function paint(width: number, height: number, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setRenderTarget(null);
  new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  })).render(renderer);
  const copy = canvas(width, height);
  copy.ctx.drawImage(renderer.domElement, 0, 0);
  return copy.element;
}

const average = (texture: THREE.DataTexture, half: boolean) => {
  const { data, width, height } = texture.image as unknown as { data: Uint16Array; width: number; height: number };
  let sum = 0, count = 0;
  for (let y = 0; y < (half ? height / 2 : height); y += 8) for (let x = 0; x < width; x += 8) {
    const i = (y * width + x) * 4;
    sum += Math.min(20, THREE.DataUtils.fromHalfFloat(data[i + 1]));
    count++;
  }
  return sum / count;
};
const SRGB = "vec3 srgb(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThan(c, vec3(0.0031308)))); }";

async function sky(id: string, name: string) {
  const texture = await new HDRLoader().loadAsync(`${SOURCE}${id}.hdr`);
  const result = paint(4096, 1024, `${SRGB} uniform sampler2D map; uniform float power;
    void main() { vec3 c = texture2D(map, vec2(vUv.x, 0.5 + vUv.y * 0.5)).rgb * power; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(srgb(c * (1.0 + l / 9.0) / (1.0 + l)), 1.0); }`,
    { map: { value: texture }, power: { value: 0.45 / average(texture, true) } });
  return send(name, result, 0.82);
}

/** Lamps are far brighter than white, so everything is stored at a sixteenth of its brightness. */
async function surroundings(id: string, name: string) {
  const texture = await new HDRLoader().loadAsync(`${SOURCE}${id}.hdr`);
  return send(name, paint(1024, 512, `${SRGB} uniform sampler2D map; uniform float power; void main() { gl_FragColor = vec4(srgb(clamp(texture2D(map, vUv).rgb * power / 16.0, 0.0, 1.0)), 1.0); }`,
    { map: { value: texture }, power: { value: 0.4 / average(texture, false) } }), 0.88);
}

interface Lamp { at: [number, number, number]; to: [number, number, number]; spread: number; color: number; power: number }

/** Averages many pictures, each lit from slightly different places, which gives soft shadows and shaded corners. */
function soften(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, lamps: Lamp[], rounds: number, exposure: number, clear?: THREE.Color) {
  const one = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const sum = new THREE.WebGLRenderTarget(width, height, { type: THREE.FloatType });
  const lights = lamps.map(({ color, power }) => {
    const light = new THREE.SpotLight(color, power, 0, 1.15, 0.8, 1);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.normalBias = 0.01;
    light.shadow.bias = -0.0006;
    scene.add(light, light.target);
    return light;
  });
  const add = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: one.texture } }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv) / ${rounds}.0; }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
  }));
  renderer.setClearColor(clear ?? 0x000000, clear ? 0 : 1);
  renderer.setRenderTarget(sum);
  renderer.setClearAlpha(0);
  renderer.clear();
  for (let i = 0; i < rounds; i++) {
    lights.forEach((light, k) => {
      const { at, to, spread } = lamps[k];
      const halton = (n: number, base: number) => { let f = 1, r = 0; for (n = n + 1; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r - 0.5; };
      light.position.set(at[0] + halton(i, 2) * spread * 2, at[1] + halton(i, 5) * spread * 0.2, at[2] + halton(i, 3) * spread * 2);
      light.target.position.set(...to);
    });
    renderer.setRenderTarget(one);
    renderer.setClearColor(clear ?? 0x000000, clear ? 0 : 1);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.setRenderTarget(sum);
    add.render(renderer);
  }
  renderer.autoClear = true;
  const result = paint(width, height, `${SRGB} uniform sampler2D map; void main() { vec4 t = texture2D(map, vUv); vec3 c = t.rgb * ${exposure.toFixed(3)}; c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14); gl_FragColor = vec4(srgb(clamp(c, 0.0, 1.0)), t.a); }`, { map: { value: sum.texture } });
  one.dispose();
  sum.dispose();
  for (const light of lights) { light.shadow.map?.dispose(); scene.remove(light, light.target); }
  return result;
}

const model = async (id: string) => (await new GLTFLoader().loadAsync(`${SOURCE}${id}/${id}.gltf`)).scene;

/** Spreads the colour of leaves into the clear space around them, so that no pale edge shows when they are drawn small. */
function bleed(source: HTMLCanvasElement) {
  const { width, height } = source;
  const { element, ctx } = canvas(width, height);
  for (let size = 64; size >= 1; size /= 2) {
    const small = canvas(Math.max(1, width / size), Math.max(1, height / size));
    small.ctx.drawImage(source, 0, 0, small.element.width, small.element.height);
    const data = small.ctx.getImageData(0, 0, small.element.width, small.element.height);
    for (let i = 3; i < data.data.length; i += 4) data.data[i] = data.data[i] > 40 ? 255 : 0;
    small.ctx.putImageData(data, 0, 0);
    ctx.drawImage(small.element, 0, 0, width, height);
  }
  const under = ctx.getImageData(0, 0, width, height), over = source.getContext("2d")!.getImageData(0, 0, width, height);
  for (let i = 0; i < under.data.length; i += 4) {
    if (over.data[i + 3] > 200) for (let k = 0; k < 3; k++) under.data[i + k] = over.data[i + k];
    // Fully clear parts would lose their colour when saved
    under.data[i + 3] = Math.max(4, over.data[i + 3]);
  }
  ctx.putImageData(under, 0, 0);
  return element;
}

/** Four views of real trees, and the way each part of them faces. */
async function trees() {
  const cell = 768;
  const colors = canvas(cell * 2, cell * 2), facing = canvas(cell, cell);
  const notes: string[] = [];
  let n = 0;
  for (const [id, turn] of [["island_tree_01", 0], ["island_tree_02", 0.6], ["island_tree_03", 2.4], ["island_tree_01", 2.2]] as const) {
    const tree = await model(id);
    const scene = new THREE.Scene();
    tree.rotation.y = turn;
    scene.add(tree, new THREE.HemisphereLight(0xffffff, 0x9a9a7a, 1.1));
    tree.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const material = o.material as THREE.MeshStandardMaterial;
      material.roughness = 1;
      material.metalness = 0;
      material.roughnessMap = material.metalnessMap = material.aoMap = null;
      if (material.transparent || material.alphaTest || material.alphaMap || /leaf|leaves/i.test(material.name)) {
        material.transparent = false;
        material.alphaTest = 0.4;
        material.side = THREE.DoubleSide;
      }
    });
    const box = new THREE.Box3().setFromObject(tree), middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.x, size.y) * 0.51;
    const camera = new THREE.OrthographicCamera(-reach, reach, reach * 2 - 0.02 * size.y, -0.02 * size.y, 0.1, 200);
    camera.position.set(middle.x, box.min.y, middle.z + 60);
    const top = size.y * 2.4;
    const picture = soften(scene, camera, cell * 1.5, cell * 1.5, [{ at: [middle.x, box.min.y + top, middle.z + size.z], to: [middle.x, box.min.y + size.y / 2, middle.z], spread: size.x * 1.6, color: 0xffffff, power: 18 * top }], 16, 0.8, new THREE.Color(0x26331a));
    const x = n % 2, y = Math.floor(n / 2);
    colors.ctx.drawImage(picture, x * cell, y * cell, cell, cell);

    tree.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = (o.material as THREE.MeshStandardMaterial);
      material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace("#include <dithering_fragment>", "gl_FragColor = vec4(normal * 0.5 + 0.5, 1.0);"); };
      material.needsUpdate = true;
    });
    const target = new THREE.WebGLRenderTarget(cell, cell, { samples: 4 });
    renderer.setRenderTarget(target);
    renderer.setClearColor(new THREE.Color(0.5, 0.5, 1), 1);
    renderer.render(scene, camera);
    facing.ctx.drawImage(paint(cell, cell, "uniform sampler2D map; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0); }", { map: { value: target.texture } }), x * cell / 2, y * cell / 2, cell / 2, cell / 2);
    notes.push(`${id} is ${size.x.toFixed(2)} wide, ${size.y.toFixed(2)} tall`);
    n++;
  }
  return [...notes, await send("trees", bleed(colors.element), 0.8), await send("trees-facing", facing.element, 0.75)];
}

async function cooler() {
  const unit = await model("exterior_aircon_unit");
  const scene = new THREE.Scene();
  scene.add(unit, new THREE.HemisphereLight(0xffffff, 0x888888, 1));
  unit.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
  const all = new THREE.Box3().setFromObject(unit);
  // The model has a clean unit beside a rusty one, and pipes hanging below them
  const w = 0.8, h = 0.56, cx = all.min.x + (all.max.x - all.min.x) * 0.79;
  const cy = all.max.y - 0.28;
  const camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.01, 20);
  camera.position.set(cx, cy, all.max.z + 5);
  return send("cooler", soften(scene, camera, 512, 358, [{ at: [cx, cy + 3, all.max.z + 2], to: [cx, cy, 0], spread: 1.5, color: 0xffffff, power: 12 }], 16, 0.9), 0.85);
}

async function shops() {
  const W = 768, H = 432, across = 4;
  const atlas = canvas(W * across, H * Math.ceil(SHOPS.length / across));
  const shutter = await new THREE.TextureLoader().loadAsync(`${SOURCE}worn_shutter_c.jpg`);
  shutter.colorSpace = THREE.SRGBColorSpace;
  shutter.wrapS = shutter.wrapT = THREE.RepeatWrapping;
  SHOPS.forEach((name, n) => {
    const { scene, lamps, exposure } = buildShop(name, { shutter, merge: mergeGeometries });
    // Seen from across the pavement, with the opening exactly filling the picture
    const camera = new THREE.PerspectiveCamera(), near = 1, away = 7;
    const k = near / away;
    camera.projectionMatrix.makePerspective(-2.7 * k, 2.7 * k, (3.04 - 1.6) * k, -1.6 * k, near, 60);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.set(0, 1.6, away);
    const picture = soften(scene, camera, W * 1.5, H * 1.5, lamps, 20, exposure);
    atlas.ctx.imageSmoothingQuality = "high";
    atlas.ctx.drawImage(picture, (n % across) * W, Math.floor(n / across) * H, W, H);
  });
  return send("shops", atlas.element, 0.84);
}

/** Lights a wall evenly from the whole sky, by adding up many suns, then takes three pictures: its colour, the way it faces, and its lit windows. */
async function walls() {
  const load = (path: string) => new THREE.TextureLoader().loadAsync(path);
  const cooler = await load("/scans/cooler.webp");
  cooler.colorSpace = THREE.SRGBColorSpace;
  const [plaster, tiles] = [await load("/scans/plaster.webp"), await load("/scans/tiles.webp")];
  const camera = new THREE.OrthographicCamera(0, SPAN, SPAN, 0, 0.1, 40);
  camera.position.z = 20;
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.normalBias = 0.012;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 80 });
  sun.target.position.set(SPAN / 2, SPAN / 2, 0);
  const SIZE = 2048, ROUNDS = 40;
  const notes: string[] = [], all: Record<string, unknown> = {};
  for (const style of WALLS) {
    const { scene, relief, dress } = buildWall(style, { cooler, plaster, tiles, merge: mergeGeometries });
    const one = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
    const sum = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.FloatType });
    const share = { value: 0 };
    const add = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { map: { value: one.texture }, share }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D map; uniform float share; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb * share, 1.0); }",
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
    }));
    all[style] = relief;
    dress("day");
    const bounce = new THREE.AmbientLight(0xffffff, 0.1);
    scene.add(sun, sun.target, bounce);
    renderer.setRenderTarget(sum);
    renderer.setClearColor(0, 1);
    renderer.clear();
    const ways = Array.from({ length: ROUNDS }, (_, i) => {
      const across = i * 2.39996, up = (i + 0.5) / ROUNDS;
      // More of the light comes from above than below
      const r = Math.sqrt(up) * 0.94;
      return new THREE.Vector3(Math.cos(across) * r, Math.sin(across) * r * 0.75 + 0.3, Math.sqrt(1 - r * r) + 0.12).normalize();
    });
    const full = ways.reduce((all, way) => all + way.z, 0);
    for (const way of ways) {
      sun.position.copy(way).multiplyScalar(40).add(sun.target.position);
      renderer.setRenderTarget(one);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      renderer.autoClear = false;
      renderer.setRenderTarget(sum);
      share.value = Math.PI / full;
      add.render(renderer);
    }
    renderer.autoClear = true;
    notes.push(await send(`walls-${style}`, paint(SIZE, SIZE, `${SRGB} uniform sampler2D map; void main() { gl_FragColor = vec4(srgb(clamp(texture2D(map, vUv).rgb, 0.0, 1.0)), 1.0); }`, { map: { value: sum.texture } }), 0.76));
    for (const [as, end, size, quality] of [["facing", "facing", 1024, 0.7], ["night", "glow", 1024, 0.72]] as const) {
      dress(as);
      const target = new THREE.WebGLRenderTarget(size * 2, size * 2, { samples: 4 });
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const big = paint(size * 2, size * 2, `${SRGB} uniform sampler2D map; void main() { vec3 c = texture2D(map, vUv).rgb; gl_FragColor = vec4(${as === "night" ? "srgb(c)" : "c"}, 1.0); }`, { map: { value: target.texture } });
      const small = canvas(size, size);
      small.ctx.imageSmoothingQuality = "high";
      small.ctx.drawImage(big, 0, 0, size, size);
      notes.push(await send(`walls-${style}-${end}`, small.element, quality));
      target.dispose();
    }
    scene.remove(sun, sun.target);
    one.dispose();
    sum.dispose();
  }
  await fetch("http://127.0.0.1:5899/relief.json", { method: "POST", body: JSON.stringify(all) });
  return notes;
}

/** The loading screen: our minibus from the side, and a street going past behind it. Needs the finished pictures. */
async function loading() {
  const scene = new THREE.Scene(), place = PLACES.kowloon, city = buildCity(scene, place), bus = new Minibus(scene);
  const around = picture("around-night", "#000", { shrink: false, mipmaps: false });
  while (pictures().arrived < pictures().asked) await new Promise((done) => setTimeout(done, 200));
  soaking.value = daylight.value = 0;
  setSigns(0);
  scene.environment = createSurroundings(renderer, around);
  const air = new THREE.HemisphereLight(0x7480b0, 0x3c3230, 0.7), lamp = new THREE.DirectionalLight(0xffe2c0, 0);
  scene.add(air, lamp);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(1);
  renderer.setRenderTarget(null);
  const shoot = (camera: THREE.Camera, width: number, height: number, clear: number) => {
    renderer.setSize(width * 2, height * 2, false);
    renderer.setClearColor(0x000000, clear);
    renderer.render(scene, camera);
    const small = canvas(width, height);
    small.ctx.imageSmoothingQuality = "high";
    small.ctx.drawImage(renderer.domElement, 0, 0, width, height);
    return small;
  };

  // The side of a whole block, from across the road. Smearing it round its own ends lets it go past for ever.
  const block = place.blocks[5], long = block.maxZ - block.minZ, high = 11, wide = 1536, tall = Math.round((wide * high) / long);
  const across = new THREE.OrthographicCamera(-long / 2, long / 2, high, 0, 0.1, 40);
  across.position.set(block.maxX + 7, 0, (block.minZ + block.maxZ) / 2);
  across.rotation.y = Math.PI / 2;
  bus.root.visible = false;
  const sharp = shoot(across, wide, tall, 1), street = canvas(wide, tall), smear = 90;
  for (let i = 0; i < smear; i++) for (const lap of [-wide, 0, wide]) {
    street.ctx.globalAlpha = 1 / (i + 1);
    street.ctx.drawImage(sharp.element, lap + i - smear / 2, 0);
  }

  // The driver's side, heading right
  city.dispose();
  bus.root.visible = true;
  for (const part of bus.root.children.slice(3)) part.visible = false;
  bus.update({ bus: { x: 0, z: 0, heading: 0, forward: 0, steer: 0 }, doors: false, riders: Array(11).fill({}), isBeeping: false, place } as unknown as Sim, false, 0, 0);
  air.intensity = 1.5;
  lamp.intensity = 2.4;
  lamp.position.set(-5, 9, 3);
  const side = new THREE.OrthographicCamera(-3.7, 3.7, 3.05, -0.05, 0.1, 20);
  side.position.set(-8, 0, 0);
  side.rotation.y = -Math.PI / 2;
  const notes = [await send("loading-street", street.element, 0.6), await send("loading-bus", shoot(side, 740, 310, 0).element, 0.86)];
  renderer.toneMapping = THREE.NoToneMapping;
  return notes;
}

/** Copies of the finished pictures for phones, with the large ones at half the size. Run this after any other job. */
async function phones() {
  const notes = [];
  for (const path of Object.keys(import.meta.glob("../public/scans/*.webp"))) {
    const name = path.slice(path.lastIndexOf("/") + 1, -5);
    // Skies and the loading screen are used at full size
    if (/^(sky|around|loading)-/.test(name)) continue;
    const image = new Image();
    image.src = `/scans/${name}.webp?${Date.now()}`;
    await image.decode();
    const share = image.naturalWidth < 1024 ? 1 : 0.5, { element, ctx } = canvas(image.naturalWidth * share, image.naturalHeight * share);
    ctx.drawImage(image, 0, 0, element.width, element.height);
    notes.push(await send(`small/${name}`, element, name.startsWith("signs") ? 0.98 : 0.95));
  }
  return notes;
}

const jobs = {
  scans: async () => [
    await scan("asphalt_04", "asphalt", { color: 0.35, bright: 0.62, contrast: 1.25 }),
    await scan("square_concrete_pavers", "paving", { color: 0.22, bright: 1.15 }),
    await scan("painted_plaster_wall", "plaster", { color: 0.3, bright: 1.1, contrast: 1.5 }),
    await scan("rectangular_facade_tiles", "tiles", { color: 0.2, bright: 2.1 }),
    await scan("concrete_wall_006", "concrete", { color: 0.3, bright: 1.9 }),
    await scan("leafy_grass", "grass", { color: 0.9, bright: 0.85 }),
  ],
  skies: async () => [
    await sky("industrial_sunset_02_puresky", "sky-dusk"), await sky("evening_road_01_puresky", "sky-dawn"), await sky("overcast_soil_puresky", "sky-cloud"),
    await surroundings("cobblestone_street_night", "around-night"), await surroundings("festival_island_dusk", "around-dusk"), await surroundings("venice_dawn_1", "around-dawn"),
  ],
  trees, cooler, shops, walls, loading, phones,
  "signs-island": async () => {
    const { paint, light, list } = await signs("signs-island");
    const notes = [await send("signs-island", paint, 0.86), await send("signs-island-light", light, 0.9)];
    await fetch("http://127.0.0.1:5899/signs.json", { method: "POST", body: JSON.stringify([...SIGNS.filter(({ sheet }) => !sheet), ...list]) });
    return notes;
  },
  signs: async () => {
    const { paint, light, list } = await signs();
    const notes = [await send("signs", paint, 0.86), await send("signs-light", light, 0.9)];
    // Last, as the page reloads when the game's own files change
    await fetch("http://127.0.0.1:5899/signs.json", { method: "POST", body: JSON.stringify([...list, ...SIGNS.filter(({ sheet }) => sheet)]) });
    return notes;
  },
};
Object.assign(window, { bake: async (name: keyof typeof jobs) => jobs[name]() });
