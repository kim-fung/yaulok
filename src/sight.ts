/** Works out what can be seen from where the camera is, so that nothing else has to be drawn. */
import * as THREE from "three";

const bounds = new THREE.Sphere(), around = new THREE.Box3(), toScreen = new THREE.Matrix4();

/** Buildings that nothing shows through, at least for someone standing where it says. */
export interface Solid { box: THREE.Box3; from?: (x: number, z: number) => boolean }

export class Sight {
  solids: Solid[] = [];
  private near: THREE.Box3[] = [];
  private frustum = new THREE.Frustum();
  readonly eye = new THREE.Vector3();
  /** How high the ground is. */
  high: (z: number) => number = () => 0;

  aim(camera: THREE.PerspectiveCamera) {
    this.frustum.setFromProjectionMatrix(toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { x, z } = this.eye.copy(camera.position);
    this.near = this.solids.filter(({ from }) => !from || from(x, z)).map(({ box }) => box);
  }

  sees(box: THREE.Box3) {
    return this.frustum.intersectsBox(box) && !this.near.some((solid) => this.behind(solid, box));
  }

  /** Whether something this big, standing here, could be in the picture. */
  seesNear(x: number, z: number, radius: number) {
    const ground = this.high(z);
    bounds.center.set(x, ground + radius * 0.4, z);
    bounds.radius = radius;
    if (!this.frustum.intersectsSphere(bounds)) return false;
    around.min.set(x - radius, ground, z - radius);
    around.max.set(x + radius, ground + radius * 1.4, z + radius);
    return !this.near.some((solid) => this.behind(solid, around));
  }

  /** Whether a block hides the whole of a box. As both have flat sides, checking the box's corners is enough. */
  private behind({ min, max }: THREE.Box3, box: THREE.Box3) {
    const { x, y, z } = this.eye;
    if (x > min.x && x < max.x && z > min.z && z < max.z) return false;
    for (let corner = 0; corner < 8; corner++) {
      const dx = (corner & 1 ? box.max.x : box.min.x) - x, dy = (corner & 2 ? box.max.y : box.min.y) - y, dz = (corner & 4 ? box.max.z : box.min.z) - z;
      let from = 0, to = 1;
      // From above the roofs, only things further down are hidden
      if (y > max.y) {
        if (dy >= 0) return false;
        from = (max.y - y) / dy;
      }
      const x0 = (min.x - x) / dx, x1 = (max.x - x) / dx, z0 = (min.z - z) / dz, z1 = (max.z - z) / dz, top = (max.y - y) / dy;
      from = Math.max(from, Math.min(x0, x1), Math.min(z0, z1));
      to = Math.min(to, Math.max(x0, x1), Math.max(z0, z1), dy > 0 ? top : 1);
      // Lines that run along a side give NaN, which counts as a miss
      if (!(from < to)) return false;
    }
    return true;
  }
}