/** Building fronts, built in full so that they can be photographed for the game. Each is eight bays by eight floors, and repeats in every direction. */
import * as THREE from "three";

export const WALLS = ["old", "tile", "apartment"] as const;
export type Wall = (typeof WALLS)[number];
export const SPAN = 24.8;
const BAY = SPAN / 8;

/** How each surface is stored in the game: walls take the building's colour, and the rest keep their own. */
const KINDS = { wall: 1, matt: 0.55, metal: 0.4, glass: 0 };
type Kind = keyof typeof KINDS;
interface Kit { cooler: THREE.Texture; plaster: THREE.Texture; tiles: THREE.Texture; merge: (parts: THREE.BufferGeometry[]) => THREE.BufferGeometry }

/** A part that sticks out: its left, bottom, width, height and depth in metres, within the bay it belongs to. */
export type Relief = [bay: number, x: number, y: number, w: number, h: number, out: number];

export function buildWall(style: Wall, { cooler, plaster, tiles, merge }: Kit) {
  let seed = 31 + WALLS.indexOf(style) * 409;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a: number, b: number) => a + random() * (b - a);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];

  const relief: Relief[] = [];
  const stick = (x: number, y: number, w: number, h: number, out: number) => {
    const col = Math.floor(x / BAY), row = Math.floor((y + 0.2) / BAY);
    relief.push([row * 8 + col, x - col * BAY, y - row * BAY, w, h, out].map((n) => Math.round(n * 100) / 100) as Relief);
  };
  type Batch = "wall" | "matt" | "metal" | "glass" | "cooler";
  const parts: Record<Batch, THREE.BufferGeometry[]> = { wall: [], matt: [], metal: [], glass: [], cooler: [] };
  function put(batch: Batch, geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.ColorRepresentation = 0xffffff) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    const c = new THREE.Color(color), { position, uv } = g.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      colors.set([c.r, c.g, c.b], i * 3);
      // Walls share one continuous surface, whatever shape they are cut into
      if (batch === "wall") uv.setXY(i, (position.getX(i) + position.getZ(i)) / (style === "old" ? 6.2 : 3.1), position.getY(i) / (style === "old" ? 6.2 : 3.1));
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts[batch].push(g);
  }
  /** A box from its left, bottom and back, with a size. */
  const slab = (batch: Batch, x: number, y: number, z: number, w: number, h: number, d: number, color?: THREE.ColorRepresentation) => put(batch, new THREE.BoxGeometry(w, h, d), x + w / 2, y + h / 2, z + d / 2, color);
  const pipe = (x: number, y: number, z: number, length: number, r: number, color: THREE.ColorRepresentation, flat = false) => {
    const g = new THREE.CylinderGeometry(r, r, length, 10);
    if (flat) g.rotateZ(Math.PI / 2);
    put("metal", g, flat ? x + length / 2 : x, flat ? y : y + length / 2, z, color);
  };

  // What is behind each window, by day and by night
  const CELLS = 8, SIZE = 256;
  const [day, night] = [0, 1].map(() => {
    const element = document.createElement("canvas");
    element.width = element.height = CELLS * SIZE;
    return element.getContext("2d")!;
  });
  for (let n = 0; n < CELLS * CELLS; n++) {
    const x = (n % CELLS) * SIZE, y = Math.floor(n / CELLS) * SIZE;
    const lit = random() < 0.4;
    const tone = pick(["#ffd9a0", "#ffcb85", "#fff1da", "#e6efff", "#ffe2b4"]);
    for (const ctx of [day, night]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, SIZE, SIZE);
      ctx.clip();
      ctx.translate(x, y);
    }
    const g = day.createLinearGradient(0, 0, 70, SIZE);
    g.addColorStop(0, "#59656e");
    g.addColorStop(0.35, "#2c353c");
    g.addColorStop(1, "#13181c");
    day.fillStyle = g;
    day.fillRect(0, 0, SIZE, SIZE);
    night.fillStyle = "#000";
    night.fillRect(0, 0, SIZE, SIZE);
    if (lit) {
      const light = night.createRadialGradient(between(80, 176), 14, 4, 128, 60, 270);
      light.addColorStop(0, "#fffaf0");
      light.addColorStop(0.12, tone);
      light.addColorStop(1, "#5a3818");
      night.fillStyle = light;
      night.fillRect(0, 0, SIZE, SIZE);
      // A room: a wardrobe, a picture, plants on the sill and perhaps someone at the window
      night.fillStyle = "rgba(48,28,14,0.72)";
      night.fillRect(between(0, 170), between(70, 120), between(40, 80), 200);
      night.fillStyle = "rgba(70,60,50,0.6)";
      night.fillRect(between(60, 160), between(50, 80), 34, 26);
      night.fillStyle = "rgba(24,30,14,0.85)";
      for (let i = 0; i < 5; i++) if (random() < 0.4) { night.beginPath(); night.ellipse(30 + i * 48, 240, 16, between(14, 34), 0, 0, 7); night.fill(); }
      if (random() < 0.18) { const at = between(70, 180); night.fillStyle = "rgba(20,14,12,0.9)"; night.beginPath(); night.arc(at, 130, 17, 0, 7); night.fill(); night.beginPath(); night.ellipse(at, 220, 38, 72, 0, 0, 7); night.fill(); }
    }
    const cloth = pick(["226,218,202", "190,176,150", "170,186,176", "214,190,176", "150,160,176"]);
    const kind = random();
    const curtain = (from: number, to: number) => {
      for (let at = from; at < to; at += 9) {
        const shade = between(0.62, 1);
        day.fillStyle = `rgba(${cloth.split(",").map((v) => Number(v) * shade * 0.62).join(",")},0.94)`;
        day.fillRect(at, 0, 9.5, SIZE);
        if (!lit) continue;
        night.globalCompositeOperation = "multiply";
        night.fillStyle = `rgb(${cloth.split(",").map((v) => Number(v) * shade * 0.75).join(",")})`;
        night.fillRect(at, 0, 9.5, SIZE);
        night.globalCompositeOperation = "source-over";
      }
    };
    if (kind < 0.2) curtain(0, SIZE);
    else if (kind < 0.6) { const w = between(26, 84); curtain(0, w); curtain(SIZE - w * between(0.5, 1), SIZE); }
    else if (kind < 0.74) for (let line = 0; line < between(60, 230); line += 7) { day.fillStyle = "rgba(176,178,174,0.85)"; day.fillRect(0, line, SIZE, 4.5); if (lit) { night.fillStyle = "rgba(40,30,20,0.55)"; night.fillRect(0, line, SIZE, 4.5); } }
    for (const ctx of [day, night]) ctx.restore();
  }
  const picture = (ctx: CanvasRenderingContext2D) => {
    const texture = new THREE.CanvasTexture(ctx.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  };

  function pane(x: number, y: number, z: number, w: number, h: number) {
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), { uv } = g.attributes, n = Math.floor(random() * CELLS * CELLS);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((n % CELLS) + 0.01 + uv.getX(i) * 0.98) / CELLS, 1 - (Math.floor(n / CELLS) + 0.99 - uv.getY(i) * 0.98) / CELLS);
    put("glass", g, x + w / 2, y + h / 2, z);
  }
  /** Glass in a metal frame, split into so many panes across and down. */
  function sash(x: number, y: number, z: number, w: number, h: number, across: number, down: number, color: THREE.ColorRepresentation, bar = 0.05) {
    pane(x, y, z, w, h);
    for (let i = 0; i <= across; i++) slab("metal", x + (w * i) / across - bar / 2, y, z, bar, h, 0.05, color);
    for (let i = 0; i <= down; i++) slab("metal", x, y + (h * i) / down - bar / 2, z, w, bar, 0.05, color);
  }
  /** The wall of one bay, with a hole for a window. */
  function around(x: number, y: number, hx: number, hy: number, hw: number, hh: number) {
    const back = -0.24, d = 0.24;
    slab("wall", x, y, back, hx, BAY, d);
    slab("wall", x + hx + hw, y, back, BAY - hx - hw, BAY, d);
    slab("wall", x + hx, y, back, hw, hy, d);
    slab("wall", x + hx, y + hy + hh, back, hw, BAY - hy - hh, d);
  }
  function unit(x: number, y: number, z = 0) {
    const w = 0.82, h = 0.56, d = 0.34;
    stick(x, y, w, h, z + 0.05 + d);
    slab("matt", x, y, z + 0.04, w, h, d, new THREE.Color(0xbdbcb4).multiplyScalar(between(0.75, 1)));
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
    put("cooler", g, x + w / 2, y + h / 2, z + 0.045 + d, new THREE.Color(1, 1, 1).multiplyScalar(between(0.75, 1.05)));
    for (const at of [0.12, w - 0.16]) { slab("metal", x + at, y - 0.05, z, 0.04, 0.05, d + 0.1, 0x55524c); slab("metal", x + at, y - 0.3, z, 0.04, 0.3, 0.03, 0x55524c); }
    pipe(x + w - 0.06, y - between(0.6, 1.6), z + 0.05, 1.2, 0.016, 0x8c8a80);
  }
  function cage(x: number, y: number, w: number, h: number, out: number, color: THREE.ColorRepresentation) {
    stick(x, y, w, h, out);
    for (let at = 0; at <= w + 0.01; at += 0.13) { slab("metal", x + at - 0.009, y, out, 0.018, h, 0.018, color); }
    for (const at of [0, h * 0.5, h]) { slab("metal", x, y + at - 0.012, out, w, 0.024, 0.024, color); for (const side of [0, w]) slab("metal", x + side - 0.01, y + at - 0.012, 0, 0.02, 0.024, out, color); }
    for (let at = 0; at < out; at += 0.12) for (const side of [0, w]) slab("metal", x + side - 0.009, y, at, 0.018, h, 0.018, color);
    if (random() < 0.6) for (let i = 0; i < 4; i++) { const px = x + between(0.1, w - 0.25), r = between(0.07, 0.12); put("matt", new THREE.CylinderGeometry(r, r * 0.8, 0.18, 10), px + r, y + 0.1, out * 0.5, 0x8a4c30); for (let k = 0; k < 6; k++) put("matt", new THREE.IcosahedronGeometry(between(0.05, 0.11), 0), px + r + between(-0.1, 0.1), y + between(0.24, 0.42), out * 0.5 + between(-0.06, 0.08), pick([0x3c5a28, 0x4c6c30, 0x2f4a22])); }
  }
  const CLOTHS = [0xa9a498, 0x3c506c, 0x7a3c34, 0x55684e, 0x927a48, 0x2c323a, 0xb6b2aa, 0x664a58, 0x5e6c7a];
  function washing(x: number, y: number, w: number, out: number) {
    pipe(x, y, out, w, 0.014, 0xb0a890, true);
    for (const side of [0.05, w - 0.05]) slab("metal", x + side, y - 0.01, 0, 0.02, 0.02, out, 0x8a8a84);
    for (let at = 0.08; at < w - 0.4;) {
      const cw = between(0.26, 0.5), ch = between(0.4, 0.85);
      const g = new THREE.PlaneGeometry(cw, ch, 8, 4), { position } = g.attributes;
      for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin(position.getX(i) * 26 + at * 9) * 0.03 * (0.6 - position.getY(i) / ch));
      g.computeVertexNormals();
      put("matt", g, x + at + cw / 2, y - ch / 2, out, pick(CLOTHS));
      at += cw + between(0.02, 0.12);
    }
  }

  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const x = col * BAY, y = row * BAY, roll = random();
    if (style === "old") {
      const steel = pick([0x5b6f66, 0x7c8084, 0x86847a, 0x4c5a62]);
      if (roll < 0.34) {
        // A balcony that someone has closed in
        const out = 0.62, low = 0.95;
        stick(x + 0.05, y + 0.02, BAY - 0.1, 2.84, out + 0.03);
        slab("wall", x, y, -0.24, BAY, BAY, 0.05);
        slab("wall", x + 0.05, y + 0.02, 0, BAY - 0.1, 0.16, out + 0.05);
        slab("wall", x + 0.08, y + 0.18, out - 0.08, BAY - 0.16, low - 0.18, 0.08);
        for (const side of [0.08, BAY - 0.16]) slab("wall", x + side, y + 0.18, 0, 0.08, BAY - 0.4, out);
        slab("wall", x + 0.05, y + 2.72, 0, BAY - 0.1, 0.14, out + 0.03);
        sash(x + 0.16, y + low, out - 0.06, BAY - 0.32, 2.72 - low, 4, random() < 0.5 ? 1 : 2, pick([0xb4b6b4, 0x8c9490, 0xc9c5b8]));
        if (random() < 0.5) unit(x + between(0.2, 1.9), y + 0.32, out);
      } else {
        const wide = roll < 0.72, w = wide ? 2.1 : 1.15, hx = wide ? 0.5 : 0.3;
        around(x, y, hx, 0.95, w, 1.45);
        sash(x + hx, y + 0.95, -0.16, w, 1.45, wide ? 4 : 2, 3, steel, 0.045);
        slab("matt", x + hx - 0.06, y + 0.88, -0.02, w + 0.12, 0.07, 0.12, 0x9c988c);
        if (random() < 0.7) { slab("matt", x + hx - 0.12, y + 2.46, 0, w + 0.24, 0.06, 0.42, 0x918c80); stick(x + hx - 0.12, y + 2.46, w + 0.24, 0.06, 0.42); }
        if (random() < 0.5) cage(x + hx - 0.05, y + 0.92, w + 0.1, 1.5, wide ? 0.4 : 0.22, pick([0xb8b6ac, 0x8c8a82, 0x6a7a72]));
        if (!wide) { unit(x + 1.8, y + between(0.9, 1.5)); if (random() < 0.6) { slab("glass", x + 2, y + 2.1, -0.02, 0.01, 0.01, 0.01); sash(x + 1.95, y + 2.12, 0.01, 0.5, 0.4, 1, 3, 0x9a9c98, 0.03); } }
        else if (random() < 0.45) unit(x + between(0.5, 1.7), y + 0.26);
        if (random() < 0.2) washing(x + 0.3, y + 0.85, 2.4, 0.85);
      }
      slab("matt", x, y - 0.06, 0, BAY, 0.13, 0.07, 0xa8a498);
      if (col % 2 === 0) {
        slab("wall", x - 0.16, y, 0, 0.32, BAY, 0.09);
        pipe(x + 0.26, y, 0.09, BAY, 0.055, 0x6e6a60);
        put("metal", new THREE.CylinderGeometry(0.075, 0.075, 0.1, 10), x + 0.26, y + 0.5, 0.09, 0x5c5850);
        if (random() < 0.6) pipe(x + 0.26, y + between(0.4, 0.7), 0.09, between(0.4, 1.2), 0.035, 0x6e6a60, true);
        pipe(x - 0.24, y, 0.05, BAY, 0.024, 0x8f8b80);
      }
    } else if (style === "tile") {
      around(x, y, 0.72, 0.95, 1.66, 1.42);
      sash(x + 0.72, y + 0.95, -0.17, 1.66, 1.42, 2, 1, 0xc2c4c4, 0.055);
      slab("metal", x + 0.72, y + 1.9, -0.16, 1.66, 0.045, 0.05, 0xc2c4c4);
      slab("matt", x + 0.56, y + 2.42, 0, 1.98, 0.08, 0.46, 0xc6c2b8);
      stick(x + 0.56, y + 2.42, 1.98, 0.08, 0.46);
      slab("matt", x + 0.62, y + 0.86, -0.02, 1.86, 0.08, 0.16, 0xc6c2b8);
      if (roll < 0.62) { slab("matt", x + 0.95, y + 0.1, 0, 1.15, 0.07, 0.48, 0xb4b0a6); unit(x + 1.1, y + 0.18, 0.05); }
      if (roll > 0.75) cage(x + 0.68, y + 0.92, 1.74, 1.46, 0.34, 0xc8c8c4);
      if (random() < 0.24) washing(x + 0.4, y + 0.78, 2.3, 0.8);
      if (col % 2 === 0) { pipe(x + 0.14, y, 0.08, BAY, 0.055, 0xc0beb4); pipe(x + 0.3, y, 0.07, BAY, 0.04, 0xb4b2a8); slab("metal", x + 0.05, y + 1.4, 0, 0.34, 0.03, 0.15, 0x8a8880); }
    } else {
      // A bay window that sticks out, as on newer blocks
      const out = 0.5, bx = 0.35, bw = 2.05, by = 0.72, bh = 1.86;
      stick(x + bx, y + by - 0.14, bw, bh + 0.28, out);
      slab("wall", x, y, -0.24, BAY, BAY, 0.24);
      slab("wall", x + bx, y + by - 0.14, 0, bw, 0.14, out);
      slab("wall", x + bx, y + by + bh, 0, bw, 0.14, out);
      slab("wall", x + bx, y + by, 0, bw, bh, 0.03);
      sash(x + bx + 0.04, y + by, out - 0.05, bw - 0.08, bh, 3, 1, 0xd2d4d4, 0.05);
      slab("metal", x + bx + 0.04, y + by + 0.55, out - 0.04, bw - 0.08, 0.045, 0.05, 0xd2d4d4);
      for (const side of [0, bw]) { slab("glass", x + bx + side - 0.01, y + by, 0.02, 0.02, bh, out - 0.08); slab("metal", x + bx + side - 0.025, y + by, out - 0.05, 0.05, bh, 0.05, 0xd2d4d4); }
      if (roll < 0.72) unit(x + bx + between(0.15, 1), y + 0.02, 0.03);
      slab("matt", x + bx - 0.02, y - 0.06, 0, bw + 0.04, 0.05, 0.5, 0xb8b6ae);
      if (random() < 0.2) washing(x + 0.3, y + 0.5, 2.2, 0.82);
      slab("wall", x + BAY - 0.42, y, 0, 0.16, BAY, 0.3);
      pipe(x + BAY - 0.12, y, 0.07, BAY, 0.045, 0xc6c4ba);
    }
  }

  // Rain leaves streaks, mostly under ledges
  const grime = document.createElement("canvas");
  grime.width = grime.height = 2048;
  const ctx = grime.getContext("2d")!;
  for (let i = 0; i < (style === "old" ? 1500 : 520); i++) {
    const x = random() * 2048, y = Math.floor(random() * 8) * 256 + pick([22, 28, 178]) + between(-6, 14), h = between(40, 240), w = between(2, 16);
    for (const wrap of [0, 2048]) {
      const g = ctx.createLinearGradient(0, y - wrap, 0, y - wrap + h);
      const [tone, strength] = random() < 0.1 ? ["86,48,24", 0.24] : ["30,27,22", style === "old" ? 0.3 : 0.18];
      g.addColorStop(0, `rgba(${tone},${strength})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, y - wrap, w, h);
    }
  }
  const streaks = new THREE.CanvasTexture(grime);
  streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping;

  const skin = style === "old" ? plaster : tiles;
  skin.wrapS = skin.wrapT = THREE.RepeatWrapping;
  skin.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.MeshStandardMaterial({ vertexColors: true, map: skin, roughness: 1 });
  wall.onBeforeCompile = (shader) => {
    shader.uniforms.streaks = { value: streaks };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 spot;").replace("#include <begin_vertex>", `#include <begin_vertex>\nspot = position.xy / ${SPAN.toFixed(1)};`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 spot;\nuniform sampler2D streaks;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb * LIFT, 0.0, 1.0); vec4 streak = texture2D(streaks, spot); diffuseColor.rgb = mix(diffuseColor.rgb, streak.rgb, streak.a);".replace("LIFT", style === "old" ? "1.25" : "1.2"));
  };
  const matt = { vertexColors: true, roughness: 1 };
  const materials: Record<Batch, THREE.Material> = {
    wall, matt: new THREE.MeshStandardMaterial({ ...matt, side: THREE.DoubleSide }), metal: new THREE.MeshStandardMaterial(matt),
    glass: new THREE.MeshStandardMaterial({ map: picture(day), roughness: 1 }), cooler: new THREE.MeshStandardMaterial({ ...matt, map: cooler }),
  };
  const black = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide });
  const lit = new THREE.MeshBasicMaterial({ map: picture(night) });
  const facing = (kind: Kind) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexShader: "varying vec3 way; void main() { way = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 way; void main() { gl_FragColor = vec4(normalize(way).xy * (gl_FrontFacing ? 0.5 : -0.5) + 0.5, ${KINDS[kind].toFixed(3)}, 1.0); }`,
  });
  const ways: Record<Batch, THREE.Material> = { wall: facing("wall"), matt: facing("matt"), metal: facing("metal"), glass: facing("glass"), cooler: facing("matt") };

  const scene = new THREE.Scene(), meshes: [Batch, THREE.Mesh][] = [];
  for (const batch of Object.keys(parts) as Batch[]) {
    if (!parts[batch].length) continue;
    const geometry = merge(parts[batch]);
    // Copies on every side, so that shadows and ledges carry on across the edges
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1]]) {
      const mesh = new THREE.Mesh(geometry, materials[batch]);
      mesh.position.set(dx * SPAN, dy * SPAN, 0);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      meshes.push([batch, mesh]);
    }
  }
  return { scene, relief, dress(as: "day" | "night" | "facing") { for (const [batch, mesh] of meshes) mesh.material = as === "day" ? materials[batch] : as === "facing" ? ways[batch] : batch === "glass" ? lit : black; } };
}
