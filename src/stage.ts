import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { FinishPass, Glow, Reflections, SoftShading } from "./shading.ts";

const HAZE = 0x120d22;
/** From best to fastest: the sharpest pixel ratio, and whether to use the finishing effects. */
const LEVELS = [{ ratio: 1.5, effects: true }, { ratio: 1, effects: true }, { ratio: 0.75, effects: true }, { ratio: 1, effects: false }];

function createRain() {
  const count = 1500;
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
    side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 way;
      void main() {
        float up = max(way.y, 0.0);
        vec3 low = vec3(0.085, 0.045, 0.1), high = vec3(0.012, 0.012, 0.035);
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
  private slow = 0;
  private settled = 0;

  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    const { scene, camera } = this;
    const fog = (scene.fog = new THREE.Fog(HAZE, 70, 460));
    scene.environment = createSurroundings(renderer);
    scene.environmentIntensity = 0.32;
    const moon = new THREE.DirectionalLight(0x8a96d8, 0.35);
    moon.position.set(-60, 120, 40);
    scene.add(this.sky, this.rain, moon, new THREE.HemisphereLight(0x8a74b8, 0x4a3038, 0.42));

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(renderer, target);
    const shading = new SoftShading(camera), reflections = new Reflections(camera, shading), glow = new Glow(0.24, 0.6, 1.05);
    for (const pass of [new RenderPass(scene, camera), shading, reflections, glow, new FinishPass(camera, shading, reflections, glow, fog)]) this.composer.addPass(pass);
    this.resize();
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

  render(time: number, vx: number, vz: number) {
    const { uniforms } = this.rain.material;
    uniforms.time.value = time;
    uniforms.middle.value.copy(this.camera.position);
    uniforms.motion.value.set(vx, 0, vz);
    this.sky.position.copy(this.camera.position);
    if (LEVELS[this.level].effects) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
