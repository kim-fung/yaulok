import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { daylight, mats, soaking } from "./materials.ts";
import { Pace } from "./pace.ts";
import type { Time, Weather } from "./shift.ts";
import { scan } from "./scans.ts";
import type { Pass } from "three/addons/postprocessing/Pass.js";
import { FinishPass, Glow, Reflections, SoftShading } from "./shading.ts";
import { setSigns } from "./signs.ts";

interface Light {
  /** The photographed sky, where the sun is across it, and how bright it looks. */
  sky: string; sunAt: number; shown: number;
  haze: number; above: number; below: number; power: number;
  sun: number; sunPower: number; from: [number, number, number];
  /** The photographed place that shiny things reflect. */
  around: string; mirrored: number;
}
const LIGHTS: Record<Time, Light> = {
  night: { sky: "sky-cloud", sunAt: 0.5, shown: 0x39384e, haze: 0x232438, above: 0x7480b0, below: 0x3c3230, power: 1, sun: 0x8a96d8, sunPower: 0.3, from: [-60, 120, 40], around: "around-night", mirrored: 0.16 },
  dusk: { sky: "sky-dusk", sunAt: 0.6, shown: 0xa8948e, haze: 0x6b5a5e, above: 0x8d98be, below: 0x5c4a40, power: 1, sun: 0xff9a5e, sunPower: 2.1, from: [-140, 34, 60], around: "around-dusk", mirrored: 0.3 },
  dawn: { sky: "sky-dawn", sunAt: 0.63, shown: 0xd8d4d0, haze: 0x9aa4ae, above: 0xc6cedc, below: 0x7a6e62, power: 1.9, sun: 0xffd2a2, sunPower: 2.3, from: [150, 55, -40], around: "around-dawn", mirrored: 0.45 },
};
/** Under rain cloud, the whole sky is this colour instead. */
const CLOUDED: Record<Time, { shown: number; haze: number }> = { night: { shown: 0x51454e, haze: 0x262430 }, dusk: { shown: 0x64606c, haze: 0x3e3e48 }, dawn: { shown: 0xb4b8be, haze: 0x868e96 } };
const WEATHER: Record<Weather, { rain: number; wet: number; reach: number }> = {
  clear: { rain: 0, wet: 0.05, reach: 1.25 }, rain: { rain: 0.5, wet: 1, reach: 1 }, mist: { rain: 0, wet: 0.45, reach: 0.36 }, storm: { rain: 1, wet: 1.15, reach: 0.72 },
};
/** From best to fastest, how sharp the picture is. After these comes one without the finishing effects. */
const RATIOS = [1.5, 1.25, 1, 0.85, 0.75];

function createRain() {
  const count = 3000;
  const seeds = new Float32Array(count * 6), ends = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const at = [Math.random(), Math.random(), Math.random()];
    seeds.set([...at, ...at], i * 6);
    ends.set([0, 1], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  geometry.setAttribute("end", new THREE.BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, middle: { value: new THREE.Vector3() }, motion: { value: new THREE.Vector3() } },
    vertexShader: `
      attribute float end;
      uniform float time;
      uniform vec3 middle, motion;
      varying float fade;
      void main() {
        vec3 size = vec3(44.0, 22.0, 44.0);
        vec3 p = position * size + vec3(0.8, -21.0, 0.5) * time;
        p = mod(p - middle, size) - size * 0.5 + middle;
        // Streaks lean into the wind that driving makes
        p += (vec3(0.8, -21.0, 0.5) - motion) * 0.018 * end;
        vec4 view = viewMatrix * vec4(p, 1.0);
        fade = smoothstep(1.0, 5.0, -view.z) * (1.0 - smoothstep(14.0, 24.0, -view.z));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float fade;
      void main() { gl_FragColor = vec4(vec3(0.62, 0.66, 0.85), 0.2 * fade); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  return lines;
}

/** A photographed sky, which sinks into the haze at the horizon. */
function createSky() {
  const geometry = new THREE.SphereGeometry(700, 32, 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { map: { value: null as THREE.Texture | null }, turn: { value: 0 }, shown: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, thick: { value: 0 } },
    vertexShader: "varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }",
    fragmentShader: `
      varying vec3 way;
      uniform sampler2D map;
      uniform float turn, thick;
      uniform vec3 shown, haze;
      void main() {
        vec3 d = normalize(way);
        float up = max(d.y, 0.0);
        vec3 sky = texture2D(map, vec2(fract(atan(d.z, d.x) / 6.2831853 + 0.5 + turn), asin(up) / 1.5707963)).rgb;
        // The camera's film flattened the brightest parts, so this gives them back
        sky *= 1.0 + 1.6 * pow(max(sky.r, max(sky.g, sky.b)), 6.0);
        gl_FragColor = vec4(mix(haze, sky * shown, smoothstep(0.0, 0.16 + thick, up + 0.02) * (1.0 - thick * 0.6)), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.frustumCulled = false;
  // Behind everything and drawn after it, so only what shows is worked out
  sky.renderOrder = 2;
  return sky;
}

/** Turns a photographed place into something that surfaces of any roughness can reflect. */
export function createSurroundings(renderer: THREE.WebGLRenderer, map: THREE.Texture) {
  const room = new THREE.Scene();
  // Lamps are far brighter than white, so the picture holds a sixteenth of the real brightness
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { map: { value: map } }, vertexShader: "varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 way; uniform sampler2D map; void main() { vec3 d = normalize(way); gl_FragColor = vec4(texture2D(map, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(d.y) / 3.1415927 + 0.5)).rgb * 16.0, 1.0); }",
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), material);
  room.add(dome);
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.01);
  generator.dispose();
  dome.geometry.dispose();
  material.dispose();
  return texture;
}
/** Owns the light, weather and final picture. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.4, 900);
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private rain = createRain();
  private sky = createSky();
  private fog = new THREE.Fog(0, 70, 460);
  private surroundings = new Map<string, THREE.Texture>();
  private around = "";
  private sun = new THREE.DirectionalLight();
  private air = new THREE.HemisphereLight();
  private power = 1;
  private sunPower = 1;
  private mirrored = 1;
  private falling = 0;
  private flash = 0;
  private indoors = 0;
  /** The ratios that this screen can tell apart. */
  private ratios = [1];
  private pace: Pace;
  private finishing: Pass[];
  private plain = new OutputPass();
  private reflections: Reflections;

  constructor(canvas: HTMLCanvasElement, level = 0) {
    this.measure();
    this.pace = new Pace(this.ratios.length + 1, level);
    // Everything is drawn into the composer's picture first, which has smooth edges of its own
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: "high-performance" }));
    // Asking whether each shader worked makes the browser stop and wait for it
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    const { scene, camera } = this;
    const { fog } = this;
    scene.fog = fog;
    scene.add(this.sky, this.rain, this.sun, this.air);
    this.setMood("night", "rain");

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(renderer, target);
    const shading = new SoftShading(camera), reflections = new Reflections(camera, shading), glow = new Glow(0.18, 0.38, 1.25);
    this.reflections = reflections;
    this.finishing = [shading, reflections, glow, new FinishPass(camera, shading, reflections, glow, fog)];
    this.plain.needsSwap = false;
    for (const pass of [new RenderPass(scene, camera), ...this.finishing, this.plain]) this.composer.addPass(pass);
    this.resize();
  }

  /** The view is how far away things fade out on a clear-ish night, in metres. */
  setMood(time: Time, weather: Weather, town = true, view = 480) {
    const light = LIGHTS[time], { rain, wet, reach } = WEATHER[weather], clear = weather === "clear";
    const { map, turn, shown, haze, thick } = this.sky.material.uniforms;
    const [x, , z] = light.from;
    map.value = scan(clear ? light.sky : "sky-cloud", "#8b98a6", { shrink: false, mipmaps: false });
    turn.value = (clear ? light.sunAt : 0) - (Math.atan2(z, x) / (Math.PI * 2) + 0.5);
    shown.value.setHex(clear ? light.shown : CLOUDED[time].shown);
    haze.value.setHex(clear ? light.haze : CLOUDED[time].haze);
    // In mist everything fades into the sky behind it
    thick.value = weather === "mist" ? 1 : 0;
    this.fog.color.copy(haze.value);
    this.fog.near = 60 * reach * reach;
    this.fog.far = view * reach;
    this.air.color.setHex(light.above);
    this.air.groundColor.setHex(light.below);
    this.power = light.power * (clear ? 1 : 0.85);
    this.sun.color.setHex(light.sun);
    this.sunPower = light.sunPower * (clear ? 1 : 0.22);
    this.sun.position.set(...light.from);
    // There are fewer lamps to reflect in the country
    this.mirrored = light.mirrored * (clear ? 1 : 0.8) * (time === "night" && !town ? 0.5 : 1);
    this.surround(light.around);
    this.falling = rain;
    this.rain.geometry.setDrawRange(0, Math.floor(3000 * rain) * 2);
    soaking.value = wet;
    daylight.value = { night: 0, dusk: 0.35, dawn: 1 }[time];
    setSigns(daylight.value);
    // Headlights hardly show by day
    mats.beam.color.setScalar(1 - daylight.value * 0.8);
    mats.lamps.color.setScalar(1.45 * (1 - daylight.value * 0.8));
  }

  private surround(name: string) {
    this.around = name;
    const show = () => {
      if (!this.surroundings.has(name)) this.surroundings.set(name, createSurroundings(this.renderer, picture));
      if (this.around === name) this.scene.environment = this.surroundings.get(name)!;
    };
    const picture = scan(name, "#0c0c10", { shrink: false, mipmaps: false });
    if (picture.width > 1) show();
    else {
      picture.userData.arrived = show;
      // Shaders are built differently without surroundings, so there are always some
      this.scene.environment ??= createSurroundings(this.renderer, picture);
    }
  }
  /** A flash of lightning, which fades by itself. */
  strike() {
    this.flash = 1;
  }

  private measure() {
    this.ratios = [...new Set(RATIOS.map((ratio) => Math.min(ratio, devicePixelRatio)))];
  }

  resize() {
    this.measure();
    this.pace.levels = this.ratios.length + 1;
    const level = (this.pace.level = Math.min(this.pace.level, this.ratios.length)), effects = level < this.ratios.length;
    for (const pass of this.finishing) pass.enabled = effects;
    this.plain.enabled = !effects;
    this.renderer.setPixelRatio(effects ? this.ratios[level] : Math.min(devicePixelRatio, 1));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Uses less detail if the picture has been slow for a while. Says when it has found the right amount. */
  watch(dt: number) {
    if (this.pace.watch(dt)) this.resize();
    return this.pace.settled;
  }

  /** Ignores how long the last few frames took. */
  rest() {
    this.pace.rest();
  }

  get quality() { return this.pace.level; }

  /** Builds every shader before any are needed, without holding up the page. */
  async warm() {
    this.renderer.setRenderTarget(this.composer.readBuffer);
    const built = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await Promise.race([built, new Promise((done) => setTimeout(done, 5000))]);
  }

  render(time: number, vx: number, vz: number, sheltered = false, dt = 0, slope = 0, steepest = 0) {
    Object.assign(this.reflections, { slope, steepest });
    this.rain.visible = this.falling > 0 && !sheltered;
    this.flash = Math.max(0, this.flash - dt * 2.6);
    // Nothing from the sky reaches the inside of a tunnel
    this.indoors += (Number(sheltered) - this.indoors) * Math.min(1, dt * 3);
    this.sun.intensity = this.sunPower * (1 - this.indoors);
    this.scene.environmentIntensity = this.mirrored * (1 - this.indoors * 0.6);
    this.air.intensity = this.power * (1 - this.indoors * 0.55) + this.flash * this.flash * 2.2;
    const { uniforms } = this.rain.material;
    uniforms.time.value = time;
    uniforms.middle.value.copy(this.camera.position);
    uniforms.motion.value.set(vx, 0, vz);
    this.sky.position.copy(this.camera.position);
    this.composer.render();
  }
}
