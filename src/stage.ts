import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { soaking } from "./materials.ts";
import type { Time, Weather } from "./shift.ts";
import { FinishPass, Glow, Reflections, SoftShading } from "./shading.ts";

const HAZE = 0x120d22;
interface Light { low: number; high: number; haze: number; sky: number; ground: number; power: number; sun: number; sunPower: number; from: [number, number, number] }
const LIGHTS: Record<Time, Light> = {
  night: { low: 0x52375a, high: 0x1c1c34, haze: HAZE, sky: 0x8a74b8, ground: 0x4a3038, power: 0.42, sun: 0x8a96d8, sunPower: 0.35, from: [-60, 120, 40] },
  dusk: { low: 0xc46a4a, high: 0x353a6c, haze: 0x4a2c3e, sky: 0xa58ac8, ground: 0x6a4438, power: 1.05, sun: 0xff9a5a, sunPower: 1.1, from: [-140, 40, 60] },
  dawn: { low: 0xd8a888, high: 0x4a628c, haze: 0x6a6670, sky: 0xb8c4e0, ground: 0x6a5a50, power: 1.5, sun: 0xffc890, sunPower: 1.3, from: [150, 45, -40] },
};
const WEATHER: Record<Weather, { rain: number; wet: number; reach: number }> = {
  clear: { rain: 0, wet: 0.16, reach: 1.25 }, rain: { rain: 0.5, wet: 1, reach: 1 }, mist: { rain: 0, wet: 0.6, reach: 0.36 }, storm: { rain: 1, wet: 1.15, reach: 0.72 },
};
/** From best to fastest: the sharpest pixel ratio, and whether to use the finishing effects. */
const LEVELS = [{ ratio: 1.5, effects: true }, { ratio: 1, effects: true }, { ratio: 0.75, effects: true }, { ratio: 1, effects: false }];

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

/** Low cloud lit from underneath by the city. */
function createSky() {
  const geometry = new THREE.SphereGeometry(700, 24, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { low: { value: new THREE.Color() }, high: { value: new THREE.Color() } },
    vertexShader: "varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 way;
      uniform vec3 low, high;
      void main() {
        float up = max(way.y, 0.0);
        gl_FragColor = vec4(mix(low, high, smoothstep(0.0, 0.55, up)), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.frustumCulled = false;
  return sky;
}

/** A small room of coloured lamps for shiny things to reflect. */
function createSurroundings(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x0a0814);
  const lamp = (color: number, power: number, x: number, y: number, z: number, w: number, h: number) => {
    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    material.color.multiplyScalar(power);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  lamp(0xff3a5a, 5, -8, 3, 2, 3, 6);
  lamp(0x3affc8, 4, 8, 4, -3, 3, 5);
  lamp(0xffb04a, 6, 3, 5, 9, 6, 2);
  lamp(0x7a5aff, 4, -4, 5, -9, 5, 3);
  lamp(0xffe0b0, 3, 0, 10, 0, 3, 3);
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.05);
  generator.dispose();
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
  private level = 0;
  private fog = new THREE.Fog(HAZE, 70, 460);
  private sun = new THREE.DirectionalLight();
  private air = new THREE.HemisphereLight();
  private power = 1;
  private falling = 0;
  private flash = 0;
  private slow = 0;
  private settled = 0;

  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    const { scene, camera } = this;
    const { fog } = this;
    scene.fog = fog;
    scene.environment = createSurroundings(renderer);
    scene.environmentIntensity = 0.32;
    scene.add(this.sky, this.rain, this.sun, this.air);
    this.setMood("night", "rain");

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(renderer, target);
    const shading = new SoftShading(camera), reflections = new Reflections(camera, shading), glow = new Glow(0.24, 0.6, 1.05);
    for (const pass of [new RenderPass(scene, camera), shading, reflections, glow, new FinishPass(camera, shading, reflections, glow, fog)]) this.composer.addPass(pass);
    this.resize();
  }

  setMood(time: Time, weather: Weather) {
    const light = LIGHTS[time], { rain, wet, reach } = WEATHER[weather];
    this.sky.material.uniforms.low.value.setHex(light.low);
    this.sky.material.uniforms.high.value.setHex(light.high);
    this.fog.color.setHex(light.haze);
    // In mist everything fades into the sky behind it
    if (weather === "mist") {
      this.sky.material.uniforms.low.value.copy(this.fog.color);
      this.sky.material.uniforms.high.value.lerp(this.fog.color, 0.7);
    }
    this.fog.near = 70 * reach * reach;
    this.fog.far = 460 * reach;
    this.air.color.setHex(light.sky);
    this.air.groundColor.setHex(light.ground);
    this.power = light.power;
    this.sun.color.setHex(light.sun);
    this.sun.intensity = light.sunPower * (weather === "clear" ? 1 : 0.45);
    this.sun.position.set(...light.from);
    this.falling = rain;
    this.rain.geometry.setDrawRange(0, Math.floor(3000 * rain) * 2);
    soaking.value = wet;
  }

  /** A flash of lightning, which fades by itself. */
  strike() {
    this.flash = 1;
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[this.level].ratio));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Uses less detail if the picture has been slow for a while. */
  watch(dt: number) {
    this.settled += dt;
    if (this.settled < 3) return;
    this.slow = Math.max(0, this.slow + (dt > 1 / 38 ? Math.min(dt, 0.25) : -dt * 0.7));
    if (this.slow < 1.5 || this.level === LEVELS.length - 1) return;
    this.level++;
    this.slow = this.settled = 0;
    this.resize();
  }

  get quality() { return this.level; }

  render(time: number, vx: number, vz: number, sheltered = false, dt = 0) {
    this.rain.visible = this.falling > 0 && !sheltered;
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.air.intensity = this.power + this.flash * this.flash * 2.2;
    const { uniforms } = this.rain.material;
    uniforms.time.value = time;
    uniforms.middle.value.copy(this.camera.position);
    uniforms.motion.value.set(vx, 0, vz);
    this.sky.position.copy(this.camera.position);
    if (LEVELS[this.level].effects) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
