import * as THREE from "three";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

/** How far a surface can shade its neighbours, in metres. */
const RADIUS = 2.2;
/** Metres from the camera by which the shading has faded out. */
const REACH = 170;
const SAMPLES = 12;

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

/** Works out how far away each part of the picture is. The range holds the camera's nearest and furthest distances. */
const distanceCode = (read: string) => `
  uniform sampler2D tDepth;
  uniform vec2 range;
  float distanceAt(vec2 uv) {
    return range.x * range.y / (range.y - ${read}.x * (range.y - range.x));
  }`;

/** Finds how much of the open air around each point is blocked, by looking at what is near it in the picture. */
const FIND = `
  ${distanceCode("textureLod(tDepth, uv, 0.0)")}
  uniform vec4 lens;
  uniform vec2 size;
  varying vec2 vUv;
  vec3 placeAt(vec2 uv) {
    float z = distanceAt(uv);
    return vec3((uv * 2.0 - 1.0 + lens.zw) * lens.xy * z, -z);
  }
  void main() {
    vec2 texel = 1.0 / size;
    vec2 uv = (floor(vUv * size) + 0.5) * texel;
    vec3 p = placeAt(uv);
    float z = -p.z;
    if (z > ${REACH}.0) {
      gl_FragColor = vec4(1.0, z, 0.0, 1.0);
      return;
    }
    // At the edge of an object, only the neighbour on the same surface says which way it faces
    vec3 left = p - placeAt(uv - vec2(texel.x, 0.0)), right = placeAt(uv + vec2(texel.x, 0.0)) - p;
    vec3 below = p - placeAt(uv - vec2(0.0, texel.y)), above = placeAt(uv + vec2(0.0, texel.y)) - p;
    vec3 normal = normalize(cross(abs(left.z) < abs(right.z) ? left : right, abs(below.z) < abs(above.z) ? below : above));

    float reach = min(${RADIUS} / (2.0 * lens.y * z), 0.16);
    // Close up the search covers less ground, and what it finds counts over that shorter distance
    float radius = reach * 2.0 * lens.y * z;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float blocked = 0.0;
    for (int i = 0; i < ${SAMPLES}; i++) {
      float share = (float(i) + 0.5) / ${SAMPLES}.0;
      float angle = turn + float(i) * 2.3999632;
      vec3 there = placeAt(uv + vec2(cos(angle) * size.y / size.x, sin(angle)) * reach * share) - p;
      float gap = length(there) + 1e-4;
      float near = max(1.0 - gap / (radius * 1.15), 0.0);
      blocked += max(dot(there, normal) / gap - 0.1, 0.0) * near;
    }
    gl_FragColor = vec4(exp(-blocked * 6.0 / ${SAMPLES}.0), z, 0.0, 1.0);
  }`;

/** Smooths out the grain along one direction, without crossing from one object to another. */
const SMOOTH = `
  uniform sampler2D tShade;
  uniform vec2 along;
  varying vec2 vUv;
  void main() {
    vec2 middle = textureLod(tShade, vUv, 0.0).xy;
    float sum = middle.x, total = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec2 other = textureLod(tShade, vUv + along * float(i), 0.0).xy;
      float weight = max(1.0 - abs(other.y - middle.y) / (0.12 + middle.y * 0.02), 0.0);
      sum += other.x * weight;
      total += weight;
    }
    gl_FragColor = vec4(sum / total, middle.y, 0.0, 1.0);
  }`;

/** Furthest that a reflection is looked for, in steps that each go a little further than the last. */
const STEPS = 22;

/** Follows light bouncing off wet ground, and picks up the colour of whatever it meets in the picture. */
const MIRROR = `
  ${distanceCode("textureLod(tDepth, uv, 0.0)")}
  uniform sampler2D tPicture;
  uniform vec4 lens;
  uniform vec2 size;
  uniform vec3 up;
  varying vec2 vUv;
  void main() {
    vec2 uv = (floor(vUv * size) + 0.5) / size;
    float wet = textureLod(tPicture, uv, 0.0).a - 1.0;
    gl_FragColor = vec4(0.0);
    if (wet < 0.02) return;
    float z = distanceAt(uv);
    vec3 p = vec3((uv * 2.0 - 1.0 + lens.zw) * lens.xy * z, -z);
    vec3 look = normalize(p);
    // Irregular, since a pattern would show up as lines across the road
    vec3 seed = fract(gl_FragCoord.xyx * 0.1031);
    seed += dot(seed, seed.yzx + 33.33);
    float grain = fract((seed.x + seed.y) * seed.z);
    // Tiny ripples stretch reflections towards the viewer, less so in the stillest water
    vec3 normal = normalize(up + look * (grain - 0.5) * mix(0.09, 0.015, clamp(wet, 0.0, 1.0)));
    vec3 ray = reflect(look, normal);
    float facing = clamp(-dot(look, up), 0.0, 1.0);
    float strength = clamp(wet, 0.0, 1.0) * mix(0.1, 1.0, pow(1.0 - facing, 3.5));

    float before = 0.0, along = 0.12 + 0.1 * grain;
    for (int i = 0; i < ${STEPS}; i++) {
      vec3 q = p + ray * along;
      if (q.z > -range.x) return;
      vec2 at = (q.xy / -q.z / lens.xy - lens.zw) * 0.5 + 0.5;
      if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) return;
      float behind = -q.z - distanceAt(at);
      if (behind > 0.0 && behind < 0.4 + (along - before) * 1.5) {
        // Narrows down exactly where the ray went in
        float near = before, far = along;
        for (int k = 0; k < 5; k++) {
          float middle = (near + far) * 0.5;
          q = p + ray * middle;
          at = (q.xy / -q.z / lens.xy - lens.zw) * 0.5 + 0.5;
          behind = -q.z - distanceAt(at);
          if (behind > 0.0) far = middle; else near = middle;
        }
        if (abs(behind) < 0.5 + far * 0.03) {
          vec2 margin = smoothstep(vec2(0.0), vec2(0.08), at) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - at);
          strength *= margin.x * margin.y;
          gl_FragColor = vec4(min(textureLod(tPicture, at, 0.0).rgb, vec3(3.0)), 1.0) * strength;
          return;
        }
      }
      before = along;
      along *= 1.32;
    }
  }`;

/** Softens reflections, more up and down than sideways, without letting them spill onto dry things in front. */
const SOFTEN = `
  uniform sampler2D tMirror, tShade;
  uniform vec2 along;
  uniform float top;
  varying vec2 vUv;
  void main() {
    float z = textureLod(tShade, vUv, 0.0).y;
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int i = -3; i <= 3; i++) {
      vec2 at = vUv + along * float(i);
      float weight = (4.0 - abs(float(i))) * max(1.0 - abs(textureLod(tShade, at, 0.0).y - z) / (0.3 + z * 0.08), 0.0);
      if (at.y < top) sum += textureLod(tMirror, at, 0.0) * weight;
      total += weight;
    }
    gl_FragColor = sum / max(total, 0.001);
  }`;

/** Shared parts of effects that work from the finished picture, at half its resolution. */
abstract class HalfPass extends Pass {
  protected camera: THREE.PerspectiveCamera;
  protected targets: THREE.WebGLRenderTarget[];
  private size = new THREE.Vector2();
  private quad = new FullScreenQuad();

  constructor(camera: THREE.PerspectiveCamera, format: THREE.PixelFormat) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, format, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    }));
  }

  get result() {
    return this.targets[0];
  }

  setSize(width: number, height: number) {
    this.size.set(width, height);
    for (const target of this.targets) target.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  /** Tells a shader where the camera is looking and how far away everything is. */
  protected aim({ uniforms }: THREE.ShaderMaterial, picture: THREE.WebGLRenderTarget) {
    const { near, far, projectionMatrix: { elements: e } } = this.camera;
    uniforms.tDepth.value = picture.depthTexture;
    uniforms.range.value.set(near, far);
    uniforms.lens.value.set(1 / e[0], 1 / e[5], e[8], e[9]);
    uniforms.size.value.copy(this.size);
  }

  protected draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }
}

const effect = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});
const aimed = () => ({
  tDepth: { value: null }, range: { value: new THREE.Vector2() }, lens: { value: new THREE.Vector4() }, size: { value: new THREE.Vector2() },
});

/** Darkens places that light struggles to reach, such as under trains, platforms and eaves. Uses half the picture's resolution. */
export class SoftShading extends HalfPass {
  private find = effect(FIND, aimed());
  private smooth = effect(SMOOTH, { tShade: { value: null }, along: { value: new THREE.Vector2() } });

  /** The result holds how open each point is from 0 to 1, then its distance from the camera. */
  constructor(camera: THREE.PerspectiveCamera) {
    super(camera, THREE.RGFormat);
  }

  render(renderer: THREE.WebGLRenderer, _: THREE.WebGLRenderTarget, picture: THREE.WebGLRenderTarget) {
    const { find, smooth, targets: [result, spare] } = this;
    this.aim(find, picture);
    this.draw(renderer, find, result);
    for (const [from, to, x, y] of [[result, spare, 1, 0], [spare, result, 0, 1]] as const) {
      smooth.uniforms.tShade.value = from.texture;
      smooth.uniforms.along.value.set(x / from.width, y / from.height);
      this.draw(renderer, smooth, to);
    }
  }
}

/** Mirrors the picture in wet streets and platforms. Follows the soft shading, whose distances it shares. */
export class Reflections extends HalfPass {
  private shading: SoftShading;
  private up = new THREE.Vector3();
  /** How steeply the ground nearby climbs towards +z, and the most that any does. */
  slope = 0;
  steepest = 0;
  /** How far up the picture there can be reflections, from 0 to 1. */
  top = 1;
  private mirror = effect(MIRROR, { ...aimed(), tPicture: { value: null }, up: { value: new THREE.Vector3() } });
  private soften = effect(SOFTEN, { top: { value: 1 }, tMirror: { value: null }, tShade: { value: null }, along: { value: new THREE.Vector2() } });

  constructor(camera: THREE.PerspectiveCamera, shading: SoftShading) {
    super(camera, THREE.RGBAFormat);
    this.shading = shading;
  }

  render(renderer: THREE.WebGLRenderer, _: THREE.WebGLRenderTarget, picture: THREE.WebGLRenderTarget) {
    const { mirror, soften, targets: [result, spare] } = this;
    this.aim(mirror, picture);
    mirror.uniforms.tPicture.value = picture.texture;
    const { up, camera } = this, { lens } = mirror.uniforms;
    mirror.uniforms.up.value.copy(up.set(0, 1, -this.slope).normalize().transformDirection(camera.matrixWorldInverse));
    // Wet ground is always below the horizon. Softening spreads it at most a dozen pixels further.
    const rows = THREE.MathUtils.clamp(Math.ceil((0.5 + (up.z / up.y + this.steepest) / lens.value.y / 2) * result.height) + 14, 1, result.height);
    this.top = soften.uniforms.top.value = rows / result.height;
    for (const target of [result, spare]) {
      target.scissor.set(0, 0, target.width, rows);
      target.scissorTest = true;
    }
    this.draw(renderer, mirror, result);
    soften.uniforms.tShade.value = this.shading.result.texture;
    // The second, wider round clears up the grain that the first one leaves
    for (const [from, to, x, y] of [[result, spare, 1, 0], [spare, result, 0, 1], [result, spare, 0, 3], [spare, result, 2, 0]] as const) {
      soften.uniforms.tMirror.value = from.texture;
      soften.uniforms.along.value.set(x / from.width, y / from.height);
      this.draw(renderer, soften, to);
    }
  }
}

/** The glow around bright lights, left for the last pass to add. Adding it to the full picture here would mean smoothing all its edges twice. */
export class Glow extends UnrealBloomPass {
  private picture: THREE.IUniform<THREE.Texture | null> = { value: null };
  private nothing = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });

  constructor(strength: number, radius: number, threshold: number) {
    super(new THREE.Vector2(1, 1), strength, radius, threshold);
    const filter = this.materialHighPassFilter;
    filter.uniforms.tPicture = this.picture;
    // Sun glinting on water is bright enough to white out the picture unless it is capped
    filter.fragmentShader = `uniform sampler2D tPicture;\n${filter.fragmentShader.replace("texture2D( tDiffuse, vUv )", "min( texture2D( tPicture, vUv ), vec4( 4.0 ) )")}`;
    this.blendMaterial.visible = false;
  }

  get result() {
    return this.renderTargetsHorizontal[0].texture;
  }

  render(...[renderer, target, picture, dt, masked]: Parameters<UnrealBloomPass["render"]>) {
    this.picture.value = picture.texture;
    super.render(renderer, target, this.nothing, dt, masked);
  }
}

/** Puts the finished picture on the screen, with the soft shading and reflections laid over it. */
export class FinishPass extends OutputPass {
  private camera: THREE.PerspectiveCamera;
  private shading: SoftShading;
  private reflections: Reflections;
  private glow: Glow;
  private fog: THREE.Fog;

  constructor(camera: THREE.PerspectiveCamera, shading: SoftShading, reflections: Reflections, glow: Glow, fog: THREE.Fog) {
    super();
    this.camera = camera;
    this.shading = shading;
    this.reflections = reflections;
    this.glow = glow;
    this.fog = fog;
    this.needsSwap = false;
    Object.assign(this.uniforms, {
      tDepth: { value: null }, tShade: { value: null }, tMirror: { value: null }, tGlow: { value: null }, mirrored: { value: 0 }, range: { value: new THREE.Vector2() },
      shadeSize: { value: new THREE.Vector2() }, fogRange: { value: new THREE.Vector2() },
    });
    this.material.fragmentShader = this.material.fragmentShader
      .replace("void main() {", `
        ${distanceCode("texture2D(tDepth, uv)")}
        uniform sampler2D tShade, tMirror, tGlow;
        uniform vec2 shadeSize, fogRange;
        uniform float mirrored;
        /** Blends the nearest half-size results, preferring those from the same surface. */
        float openAt(vec2 uv, float z, out vec4 mirror) {
          vec2 grid = uv * shadeSize - 0.5;
          vec2 corner = floor(grid), part = grid - corner;
          float sum = 0.0, total = 0.0;
          mirror = vec4(0.0);
          for (int i = 0; i < 4; i++) {
            vec2 offset = vec2(i == 1 || i == 3 ? 1.0 : 0.0, i > 1 ? 1.0 : 0.0);
            vec2 at = (corner + offset + 0.5) / shadeSize;
            vec2 found = texture2D(tShade, at).xy;
            vec2 share = mix(1.0 - part, part, offset);
            float weight = (share.x * share.y + 0.02) / (0.02 + abs(found.y - z) / z);
            sum += found.x * weight;
            if (at.y < mirrored) mirror += texture2D(tMirror, at) * weight;
            total += weight;
          }
          mirror /= total;
          return sum / total;
        }
        void main() {`)
      .replace("gl_FragColor = texture2D( tDiffuse, vUv );", `gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb + texture2D(tGlow, vUv).rgb, 1.0);
        float z = distanceAt(vUv);
        if (z < ${REACH}.0) {
          vec4 mirror;
          float open = openAt(vUv, z, mirror);
          float faded = max(smoothstep(${REACH}.0 * 0.4, ${REACH}.0, z), smoothstep(fogRange.x, fogRange.y, z));
          open = mix(open, 1.0, faded);
          // Lamps and sunlit surfaces are lit directly, so they lose less
          float bright = dot(gl_FragColor.rgb, vec3(0.25, 0.6, 0.15));
          gl_FragColor.rgb *= mix(open, 1.0, smoothstep(0.35, 1.4, bright) * 0.8);
          mirror *= 1.0 - faded;
          gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - mirror.a) + mirror.rgb;
        }`);
  }

  render(...args: Parameters<OutputPass["render"]>) {
    const { camera, fog, shading, reflections, glow, uniforms } = this;
    uniforms.tDepth.value = args[2].depthTexture;
    uniforms.tShade.value = shading.result.texture;
    uniforms.tMirror.value = reflections.result.texture;
    uniforms.tGlow.value = glow.result;
    uniforms.mirrored.value = reflections.enabled ? reflections.top : 0;
    uniforms.range.value.set(camera.near, camera.far);
    uniforms.shadeSize.value.set(shading.result.width, shading.result.height);
    uniforms.fogRange.value.set(fog.near, fog.far);
    super.render(...args);
  }
}
