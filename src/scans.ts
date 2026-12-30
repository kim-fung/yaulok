import * as THREE from "three";

/** Phones have less memory for pictures, and smaller screens to show them on. */
const small = matchMedia("(pointer: coarse)").matches;
/** Changes whenever the pictures do, so that saved ones never go with newer code. Set in vite.config.ts. */
declare const __PICTURES__: string;
const loading = new Map<string, Promise<HTMLImageElement>>();

function fetchPicture(name: string, shrink: boolean) {
  let found = loading.get(name);
  if (!found) {
    const image = new Image();
    image.src = `${import.meta.env.BASE_URL}scans/${small && shrink ? "small/" : ""}${name}.webp?v=${__PICTURES__}`;
    found = image.decode().then(() => image);
    loading.set(name, found);
    const done = () => { arrived++; };
    found.then(done, done);
  }
  return found;
}

/** How many pictures have arrived or failed, of those asked for so far. */
let arrived = 0;
export const pictures = () => ({ arrived, asked: loading.size });

const textures = new Map<string, THREE.Texture>();

/**
 * A picture from public/scans, which tools/bake.ts makes. Until it arrives, or if
 * it never does, everything that uses it is a plain colour.
 */
export function scan(name: string, tone: string, { color = true, shrink = true, mipmaps = true } = {}) {
  let texture = textures.get(name);
  if (texture) return texture;
  const plain = document.createElement("canvas");
  plain.width = plain.height = 1;
  const ctx = plain.getContext("2d")!;
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, 1, 1);
  texture = new THREE.Texture<HTMLCanvasElement | HTMLImageElement>(plain);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.generateMipmaps = mipmaps;
  if (!mipmaps) texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  texture.userData.shared = true;
  textures.set(name, texture);
  const waiting = texture;
  fetchPicture(name, shrink).then((image) => {
    // The size of a texture can't change once it has been used
    waiting.dispose();
    waiting.image = image;
    waiting.needsUpdate = true;
    waiting.userData.arrived?.();
  }, () => console.warn(`Couldn't load the picture ${name}`));
  return texture;
}

/** The bumps of a scanned surface in red and green, with its roughness in blue. */
export const bumps = (name: string) => scan(`${name}-bumps`, "rgb(128,128,215)", { color: false });
