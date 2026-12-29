/** The insides of shops, built in full so that they can be photographed for the game. The opening is 5.4 m by 3 m at z = 0. */
import * as THREE from "three";

export const SHOPS = ["cafe", "roast", "pharmacy", "fruit", "store", "gold", "shoes", "seafood", "electrical", "noodles", "shutter", "entrance"] as const;
export type Shop = (typeof SHOPS)[number];
interface Kit { shutter: THREE.Texture; merge: (parts: THREE.BufferGeometry[]) => THREE.BufferGeometry }

const W = 5.4, H = 3.04;

export function buildShop(shop: Shop, { shutter, merge }: Kit) {
  let seed = 11 + SHOPS.indexOf(shop) * 977;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a: number, b: number) => a + random() * (b - a);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const scene = new THREE.Scene();

  // Everything of one kind of surface is gathered up and drawn together
  const kinds = {
    matt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    gloss: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }),
    label: new THREE.MeshStandardMaterial({ vertexColors: true, map: labels(), roughness: 0.45 }),
    light: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  const parts: Record<keyof typeof kinds, THREE.BufferGeometry[]> = { matt: [], gloss: [], metal: [], label: [], light: [] };
  function put(kind: keyof typeof kinds, geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.ColorRepresentation = 0xffffff, turn = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (turn) g.rotateY(turn);
    g.translate(x, y, z);
    const c = new THREE.Color(color), { count } = g.attributes.position;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts[kind].push(g);
  }
  const box = (kind: keyof typeof kinds, w: number, h: number, d: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation, turn = 0) => put(kind, new THREE.BoxGeometry(w, h, d), x, y, z, color, turn);
  const tube = (kind: keyof typeof kinds, r: number, h: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation, top = r) => put(kind, new THREE.CylinderGeometry(top, r, h, 14), x, y, z, color);
  const ball = (kind: keyof typeof kinds, r: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation) => put(kind, new THREE.SphereGeometry(r, 12, 9), x, y, z, color);

  function labels() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d")!;
    const words = ["藥", "油", "茶", "麵", "糖", "正品", "特價", "人參", "皇牌", "強力", "金裝", "純正", "快", "美味", "寶", "養生"];
    for (let i = 0; i < 64; i++) {
      const x = (i % 8) * 128, y = Math.floor(i / 8) * 128;
      const hue = random() * 360, dark = random() < 0.4;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, 128, 128);
      ctx.clip();
      const g = ctx.createLinearGradient(x, y, x, y + 128);
      g.addColorStop(0, `hsl(${hue} ${between(15, 70)}% ${dark ? 26 : between(66, 92)}%)`);
      g.addColorStop(1, `hsl(${hue + 20} ${between(30, 75)}% ${dark ? 18 : between(48, 80)}%)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 128, 128);
      ctx.fillStyle = `hsl(${hue + between(90, 200)} 65% ${dark ? 60 : 38}%)`;
      if (random() < 0.5) ctx.fillRect(x, y + between(8, 90), 128, between(12, 36));
      else { ctx.beginPath(); ctx.arc(x + 64, y + 58, between(24, 44), 0, 7); ctx.fill(); }
      ctx.fillStyle = dark ? "#f3e7c0" : pick(["#a01818", "#152a66", "#1a1a1a", "#ffffff"]);
      ctx.textAlign = "center";
      ctx.font = `bold ${Math.floor(between(38, 56))}px "Microsoft JhengHei", sans-serif`;
      ctx.fillText(pick(words), x + 64, y + 76);
      ctx.font = "bold 13px Arial";
      for (let line = 0; line < 2; line++) ctx.fillText("SUPER QUALITY 250g".slice(0, 8 + Math.floor(random() * 10)), x + 64, y + 100 + line * 14);
      ctx.restore();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }
  /** Points a shape at one of the 64 labels. */
  function wearing(geometry: THREE.BufferGeometry, n: number) {
    const g = geometry.toNonIndexed(), { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((n % 8) + 0.03 + uv.getX(i) * 0.94) / 8, 1 - (Math.floor(n / 8) + 0.97 - uv.getY(i) * 0.94) / 8);
    return g;
  }

  // A shelf of goods. Each kind of thing stands in a run of several the same
  type Goods = "packs" | "bottles" | "tins" | "jars" | "shoes" | "mixed";
  function goods(kind: Goods, x: number, y: number, z: number, length: number, tall: number, deep: number, turn = 0) {
    const place = (along: number, out: number) => [x + Math.cos(turn) * along + Math.sin(turn) * out, z - Math.sin(turn) * along + Math.cos(turn) * out] as const;
    let at = -length / 2;
    while (at < length / 2 - 0.06) {
      const type = kind === "mixed" ? pick(["packs", "packs", "bottles", "tins"] as const) : kind;
      const n = Math.floor(random() * 64), tint = new THREE.Color().setHSL(random(), 0.5, 0.45), same = 2 + Math.floor(random() * 5);
      const w = type === "packs" ? between(0.07, 0.2) : type === "shoes" ? 0.32 : type === "jars" ? 0.24 : between(0.065, 0.095);
      const h = Math.min(tall * 0.92, type === "packs" ? between(0.12, 0.32) : type === "bottles" ? between(0.2, 0.3) : type === "jars" ? 0.3 : 0.13);
      for (let i = 0; i < same && at + w < length / 2; i++, at += w + 0.008) {
        const [px, pz] = place(at + w / 2, deep / 2 - w / 2 - random() * 0.03);
        if (type === "packs") {
          const d = Math.min(deep * 0.8, 0.16), rows = Math.max(1, Math.floor((tall * 0.92) / h));
          const [bx, bz] = place(at + w / 2, deep / 2 - d / 2 - random() * 0.02);
          for (let r = 0; r < rows; r++) if (r === 0 || random() < 0.85) put("label", wearing(new THREE.BoxGeometry(w, h - 0.004, d), n), bx, y + h * (r + 0.5), bz, 0xffffff, turn + between(-0.04, 0.04));
        } else if (type === "bottles") {
          put("gloss", new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.42, 0.62], [0.16, 0.8], [0.16, 0.94]].map(([r, v]) => new THREE.Vector2(r * w, v * h)), 12), px, y, pz, tint);
          put("label", wearing(new THREE.CylinderGeometry(w * 0.43, w * 0.43, h * 0.34, 12, 1, true), n), px, y + h * 0.33, pz);
          tube("matt", w * 0.19, h * 0.09, px, y + h * 0.96, pz, 0xd8d8d8);
        } else if (type === "tins") {
          for (let r = 0; r < Math.max(1, Math.min(2, Math.floor(tall / 0.15))); r++) put("label", wearing(new THREE.CylinderGeometry(w * 0.48, w * 0.48, h, 14), n), px, y + h * (r + 0.5), pz);
        } else if (type === "jars") {
          const inside = pick([0xc98a3a, 0xa8642a, 0xd9b878, 0x7a4a2a, 0xe0cfa0]);
          for (let b = 0; b < 26; b++) ball("matt", between(0.018, 0.035), px + between(-0.08, 0.08), y + 0.03 + between(0, 0.2), pz + between(-0.03, 0.09), new THREE.Color(inside).multiplyScalar(between(0.6, 1.2)));
          tube("matt", 0.095, 0.2, px, y + 0.1, pz - 0.02, inside);
          tube("gloss", 0.108, 0.045, px, y + 0.27, pz, 0xb0281c);
        } else {
          const color = new THREE.Color().setHSL(random(), random() < 0.5 ? 0.05 : 0.7, between(0.15, 0.85));
          const [ax, az] = place(at + w / 2, 0.02);
          put("matt", new THREE.CapsuleGeometry(0.042, 0.2, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 1), ax, y + 0.055, az, color, turn);
          put("matt", new THREE.CylinderGeometry(0.036, 0.05, 0.08, 12), ...([place(at + w / 2 - 0.08, 0.02)].map(([a, b]) => [a, y + 0.11, b])[0] as [number, number, number]), color, turn);
          put("matt", new THREE.CapsuleGeometry(0.046, 0.21, 3, 10).rotateZ(Math.PI / 2).scale(1, 0.35, 1), ax, y + 0.018, az, 0xf2f2ee, turn);
          put("matt", new THREE.BoxGeometry(0.1, 0.015, 0.09).rotateZ(-0.5), ax + 0.02, y + 0.1, az, random() < 0.5 ? 0xffffff : 0x222222, turn);
        }
      }
      at += between(0, 0.05);
    }
  }
  function shelves(kind: Goods, x: number, z: number, length: number, from: number, gap: number, rows: number, { turn = 0, deep = 0.32, color = 0xe8e6de as THREE.ColorRepresentation, lit = false } = {}) {
    for (let r = 0; r <= rows; r++) {
      const y = from + r * gap;
      box("matt", length, 0.025, deep, x, y, z, color, turn);
      if (lit) box("light", length * 0.98, 0.012, 0.02, x, y - 0.02, z + deep / 2 - 0.03, new THREE.Color(2.5, 2.5, 2.4));
      if (r < rows) goods(kind, x, y + 0.013, z, length, gap - 0.03, deep, turn);
      // Price tickets
      if (r < rows && !turn) for (let at = -length / 2 + 0.15; at < length / 2; at += between(0.2, 0.4)) box("matt", 0.06, 0.03, 0.004, x + at, y, z + deep / 2 + 0.004, pick([0xffffff, 0xffe04a, 0xffffff]));
    }
    box("matt", length, rows * gap, 0.02, x, from + (rows * gap) / 2, z - (turn ? 0 : deep / 2), color, turn);
  }

  function sign(text: string, w: number, h: number, x: number, y: number, z: number, back: string, ink: string, { glow = 0, turn = 0 } = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = Math.round((512 * h) / w);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, 512, canvas.height);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = text.split("|"), size = Math.min(canvas.height / lines.length * 0.72, 470 / Math.max(...lines.map((l) => [...l].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.56), 0))));
    ctx.font = `bold ${size}px "Microsoft JhengHei", sans-serif`;
    lines.forEach((line, i) => ctx.fillText(line, 256, (canvas.height * (i + 0.53)) / lines.length));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const material = glow ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
    if (glow) material.color.setScalar(glow);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    scene.add(mesh);
  }

  function person(x: number, z: number, { shirt = 0xe8e8e4 as THREE.ColorRepresentation, apron = 0 as THREE.ColorRepresentation, turn = 0, sits = false } = {}) {
    const y = sits ? -0.38 : 0;
    const skin = pick([0xd9a888, 0xc99676, 0xe0b090]);
    const place = (a: number, b: number) => [x + Math.cos(turn) * a + Math.sin(turn) * b, z - Math.sin(turn) * a + Math.cos(turn) * b] as const;
    if (!sits) for (const side of [-0.09, 0.09]) { const [a, b] = place(side, 0); put("matt", new THREE.CapsuleGeometry(0.075, 0.66, 4, 10), a, 0.44, b, 0x2a2d36); }
    put("matt", new THREE.LatheGeometry([[0, 0], [0.17, 0.02], [0.155, 0.2], [0.185, 0.42], [0.17, 0.52], [0.06, 0.58], [0.055, 0.66]].map(([r, v]) => new THREE.Vector2(r, v)), 18).scale(1.12, 1, 0.72), x, y + 0.84, z, shirt, turn);
    if (apron) put("matt", new THREE.CylinderGeometry(0.19, 0.2, 0.72, 16, 1, true, -1, 2).scale(1.08, 1, 0.78), x, y + 0.95, z, apron, turn);
    for (const side of [-1, 1]) {
      const [a, b] = place(side * 0.225, 0.05), [c, d] = place(side * 0.2, 0.2);
      put("matt", new THREE.CapsuleGeometry(0.048, 0.24, 4, 8), a, y + 1.2, b, shirt);
      put("matt", new THREE.CapsuleGeometry(0.036, 0.22, 4, 8).rotateX(1.2), c, y + 1.03, d, skin, turn);
    }
    const [hx, hz] = place(0, 0.02), [kx, kz] = place(0, -0.012);
    put("matt", new THREE.SphereGeometry(0.105, 18, 14).scale(0.86, 1.14, 0.98), hx, y + 1.59, hz, skin);
    put("matt", new THREE.SphereGeometry(0.114, 18, 10, 0, 7, 0, 1.75).scale(0.9, 1.12, 1.02), kx, y + 1.615, kz, pick([0x15110f, 0x1f1712, 0x5a534d]));
  }

  function room(depth: number, wall: THREE.ColorRepresentation, floor: [string, string], { ceiling = 0xe8e8e4 as THREE.ColorRepresentation, tiled = false } = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = floor[(i + (i >> 1)) % 2];
      ctx.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128);
    }
    ctx.strokeStyle = "rgba(30,26,20,0.5)";
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.strokeRect(128, 128, 128, 128);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(W / 0.6, depth / 0.6);
    map.anisotropy = 8;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(W, depth).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
    ground.position.z = -depth / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    let tile: THREE.Texture | null = null;
    if (tiled) {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const t = c.getContext("2d")!;
      t.fillStyle = "#fff";
      t.fillRect(0, 0, 64, 64);
      t.strokeStyle = "#8f9490";
      t.lineWidth = 3;
      t.strokeRect(0, 0, 64, 64);
      tile = new THREE.CanvasTexture(c);
      tile.colorSpace = THREE.SRGBColorSpace;
      tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
      tile.repeat.set(W / 0.15, H / 0.15);
    }
    const material = new THREE.MeshStandardMaterial({ color: wall, map: tile, roughness: tiled ? 0.3 : 0.85 });
    for (const [w, x, z, turn] of [[W, 0, -depth, 0], [depth, -W / 2, -depth / 2, Math.PI / 2], [depth, W / 2, -depth / 2, -Math.PI / 2]]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, H), material);
      mesh.position.set(x, H / 2, z);
      mesh.rotation.y = turn;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    box("matt", W, 0.04, depth, 0, H + 0.01, -depth / 2, ceiling);
  }
  const strips = (depth: number, color: THREE.Color, xs = [-1.3, 1.3]) => { for (const x of xs) for (let z = -0.7; z > -depth + 0.4; z -= 1.5) { box("matt", 0.16, 0.05, 1.25, x, H - 0.05, z, 0xf2f2f0); box("light", 0.05, 0.035, 1.2, x, H - 0.09, z, color); } };

  let light = 0xfff4e2, exposure = 1, power = 1, spotlit: number | undefined;
  const cool = new THREE.Color(6, 6.4, 6.6), warm = new THREE.Color(7, 5.6, 3.6);

  if (shop === "cafe") {
    room(5, 0xdfe8da, ["#e9e4d2", "#9fb5a2"], { tiled: true });
    strips(5, cool);
    for (const side of [-1, 1]) for (const z of [-1.1, -2.5, -3.8]) {
      box("matt", 1.3, 0.05, 0.62, side * 1.95, 0.74, z, 0xe6dfc8);
      box("metal", 0.06, 0.72, 0.06, side * 1.8, 0.37, z, 0x9a9a98);
      for (const back of [-0.55, 0.55]) { box("gloss", 1.25, 0.1, 0.36, side * 1.98, 0.45, z + back, 0x7a2a1c); box("gloss", 1.25, 0.6, 0.08, side * 1.98, 0.78, z + back * 1.35, 0x6a2418); }
      tube("gloss", 0.04, 0.11, side * 1.5, 0.82, z, 0xe8d8b0); tube("matt", 0.03, 0.16, side * 2.3, 0.85, z + 0.1, 0xb02a1c); box("matt", 0.14, 0.12, 0.09, side * 2.35, 0.83, z - 0.12, 0xf4f4f0);
      if (random() < 0.75) person(side * 1.85, z - 0.45, { shirt: pick([0x3a5a86, 0x8a3a34, 0xd9d2c0, 0x46604a]), sits: true });
    }
    box("matt", 2, 1.05, 0.5, 0, 0.52, -4.4, 0x8a5a3a); box("metal", 2.1, 0.05, 0.6, 0, 1.07, -4.4, 0xc0c0bc);
    person(0.3, -4.75, { shirt: 0xf4f4f2, apron: 0xf0f0ea });
    for (let i = 0; i < 6; i++) sign(["常餐 $42|奶茶 早餐", "沙嗲牛麵|$38", "菠蘿油|$14", "凍檸茶|$18", "乾炒牛河|$52", "焗豬扒飯|$58"][i], 0.62, 0.42, -1.65 + i * 0.66, 2.35, -4.97, i % 2 ? "#fbf6d8" : "#c3281e", i % 2 ? "#b81f16" : "#fff2b8");
    goods("bottles", 0, 1.1, -4.55, 1.6, 0.3, 0.2);
  } else if (shop === "roast") {
    room(4, 0xf2efe6, ["#cfc9ba", "#cfc9ba"], { tiled: true });
    strips(4, warm, [0]);
    light = 0xffe2b0;
    // The window of hanging meats
    box("metal", 3.4, 0.9, 0.7, -0.9, 0.45, -0.55, 0xb9bcbc); box("matt", 3.3, 0.08, 0.66, -0.9, 0.94, -0.55, 0xd9c8a4); box("metal", 3.4, 0.03, 0.03, -0.9, 2.35, -0.45, 0xd0d0d0);
    for (const x of [-2.6, 0.8]) box("metal", 0.05, 2.5, 0.05, x, 1.25, -0.22, 0xc8c8c4);
    for (let i = 0; i < 8; i++) {
      const x = -2.35 + i * 0.41;
      tube("metal", 0.008, 0.16, x, 2.28, -0.45, 0xcccccc);
      if (i % 4 === 3) for (let s = 0; s < 4; s++) put("gloss", new THREE.CapsuleGeometry(0.03, 0.42, 4, 8).rotateZ(between(-0.08, 0.08)), x - 0.12 + s * 0.08, 1.92, -0.45, new THREE.Color(0x8a1c0c).multiplyScalar(between(0.7, 1.4)));
      else {
        const tint = new THREE.Color(pick([0x9a4410, 0xa8501a, 0x7c300c])).multiplyScalar(between(0.8, 1.15));
        put("gloss", new THREE.LatheGeometry([[0, 0], [0.07, 0.02], [0.135, 0.12], [0.15, 0.24], [0.115, 0.38], [0.05, 0.47], [0.035, 0.62], [0.03, 0.7]].map(([r, v]) => new THREE.Vector2(r, v)), 18).scale(1, 1, 0.8), x, 1.5, -0.45, tint, random());
        for (const side of [-1, 1]) put("gloss", new THREE.CapsuleGeometry(0.028, 0.16, 4, 8).rotateZ(side * 0.5), x + side * 0.12, 1.62, -0.42, tint);
      }
    }
    for (let i = 0; i < 7; i++) put("gloss", new THREE.CapsuleGeometry(0.09, 0.22, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.6, 1), -2.2 + i * 0.42, 1.02, -0.45, new THREE.Color(0xa04c18).multiplyScalar(between(0.6, 1.2)), random());
    for (const x of [-2, -0.9, 0.2]) { put("gloss", new THREE.ConeGeometry(0.19, 0.18, 18, 1, true), x, 2.62, -0.7, 0xb02018); ball("light", 0.06, x, 2.54, -0.7, new THREE.Color(14, 9, 4)); }
    person(-0.9, -1.25, { shirt: 0xf6f6f4, apron: 0xf0f0ec });
    for (const x of [-1.7, 0.2, 1.9]) { box("matt", 0.8, 0.05, 0.8, x, 0.74, -2.9, 0xd9b888); tube("metal", 0.04, 0.74, x, 0.37, -2.9, 0x888888); }
    person(1.95, -3.2, { shirt: 0x3a4a6a, sits: true });
    sign("燒鵝飯 $48|叉燒飯 $42|切雞飯 $42", 1.7, 0.8, 1.2, 2.25, -3.96, "#fff8dc", "#b81f16");
    sign("即叫即切", 1.2, 0.36, 1.65, 1.35, -0.35, "#c3281e", "#ffe9a0");
  } else if (shop === "pharmacy") {
    room(4, 0xf4f6f6, ["#dfe2e0", "#cfd5d3"]);
    strips(4, cool, [-1.6, 0, 1.6]);
    for (const x of [-1.8, 0, 1.8]) shelves("packs", x, -3.75, 1.75, 0.95, 0.38, 5, { lit: true });
    for (const side of [-1, 1]) shelves("mixed", side * 2.5, -1.9, 3.4, 0.5, 0.4, 6, { turn: -side * Math.PI / 2 });
    for (const x of [-1.45, 1.45]) { box("metal", 1.9, 0.06, 0.55, x, 1.0, -1.7, 0xd0d4d4); box("matt", 1.86, 0.35, 0.5, x, 0.18, -1.7, 0xe8e8e8); shelves("packs", x, -1.7, 1.8, 0.4, 0.29, 2, { deep: 0.4 }); goods("packs", x, 1.04, -1.7, 1.5, 0.22, 0.3); }
    for (const x of [-2, -0.75, 0.9, 2.05]) { box("matt", 0.75, 0.5, 0.5, x, 0.25, -0.35, 0xd8a050); goods("mixed", x, 0.5, -0.35, 0.74, 0.3, 0.42); sign("特價|$" + Math.floor(between(12, 90)), 0.34, 0.26, x, 0.98, -0.15, "#ffe23a", "#c01810"); }
    person(-0.1, -2.6, { shirt: 0xffffff }); person(0.5, -1, { shirt: 0x5a4a7a, turn: Math.PI });
  } else if (shop === "fruit") {
    room(3.6, 0xb9b29c, ["#8f8a7c", "#8f8a7c"]);
    strips(3.6, warm, [0]);
    light = 0xffdca8;
    const kindsOfFruit: [number, number][] = [[0xc21f14, 0.042], [0xe8821a, 0.045], [0x8fb52a, 0.042], [0xe6c12c, 0.04], [0xd9d08a, 0.05], [0x7a1838, 0.022], [0xf0a030, 0.055], [0x4f8a2a, 0.12], [0xd6483a, 0.045]];
    for (let step = 0; step < 4; step++) for (let i = 0; i < 9; i++) {
      const [color, r] = kindsOfFruit[(i * 4 + step * 5) % kindsOfFruit.length];
      const x = -2.4 + i * 0.6, y = 0.42 + step * 0.27, z = -0.35 - step * 0.46;
      box("matt", 0.57, 0.16, 0.46, x, y - 0.06, z, pick([0x2f6a9a, 0xd8d2c0, 0x3a7a4a, 0xb8925a]));
      const rows = Math.floor(0.42 / (r * 2)), columns = Math.floor(0.55 / (r * 2));
      for (let a = 0; a < rows; a++) for (let b = 0; b < columns; b++) for (let c = 0; c < (r > 0.1 ? 1 : 2); c++) {
        const tone = new THREE.Color(color).offsetHSL(between(-0.015, 0.015), 0, between(-0.05, 0.05));
        ball("gloss", r, x - 0.275 + r + b * (0.55 / columns) + between(-0.006, 0.006) + c * r * 0.6, y + 0.03 + r * 0.7 + c * r * 1.3, z - 0.21 + r + a * (0.42 / rows), tone);
      }
      if (random() < 0.8) sign(`$${Math.floor(between(8, 40))}|${pick(["靚橙", "蘋果", "車厘子", "提子", "雪梨", "一斤"])}`, 0.26, 0.19, x + between(-0.1, 0.1), y + 0.24, z + 0.16, pick(["#fff27a", "#ffffff", "#ff7a4a"]), "#b01810");
    }
    for (let i = 0; i < 7; i++) { const x = -2.25 + i * 0.75; put("gloss", new THREE.ConeGeometry(0.17, 0.15, 18, 1, true), x, 2.38, -0.75, 0xc0201a); ball("light", 0.055, x, 2.31, -0.75, new THREE.Color(14, 10, 5)); tube("matt", 0.005, 0.6, x, 2.75, -0.75, 0x222222); }
    for (let i = 0; i < 12; i++) { const x = -2.3 + i * 0.42; for (let k = 0; k < 5; k++) put("gloss", new THREE.CapsuleGeometry(0.018, 0.12, 3, 6).rotateZ((k - 2) * 0.2), x + (k - 2) * 0.03, 1.98, -2.1, i % 3 ? 0xe8c838 : 0x9ab03a); }
    person(1.4, -2.5, { shirt: 0x7a2a2a, apron: 0x2a4a7a }); person(-1.2, -2.7, { shirt: 0x4a5a4a });
    for (let i = 0; i < 9; i++) box("matt", 0.55, 0.36, 0.4, -2.3 + (i % 5) * 0.58, 0.2 + Math.floor(i / 5) * 0.37 + 0.9, -3.3, 0xb08a58, between(-0.05, 0.05));
  } else if (shop === "store") {
    room(5, 0xf6f6f4, ["#ecebe6", "#e2e2de"]);
    strips(5, cool, [-1.7, -0.55, 0.55, 1.7]);
    power = 1.15;
    for (let i = 0; i < 6; i++) { const x = -2.25 + i * 0.9; box("light", 0.84, 0.14, 0.05, x, 2.38, -4.45, new THREE.Color(3, 3.2, 3.4)); shelves("bottles", x, -4.65, 0.84, 0.25, 0.4, 5, { lit: true, color: 0xf6f8fa }); box("metal", 0.05, 2.3, 0.08, x - 0.44, 1.15, -4.42, 0x9aa0a4); }
    for (const x of [-1.2, 0.5]) { shelves("packs", x, -2.6, 1.3, 0.12, 0.34, 4, { deep: 0.36 }); shelves("packs", x, -1.5, 1.3, 0.12, 0.34, 3, { deep: 0.36 }); }
    for (const side of [-1]) shelves("mixed", side * 2.5, -2.4, 4, 0.15, 0.38, 5, { turn: Math.PI / 2 });
    box("matt", 0.7, 1, 2.2, 2.2, 0.5, -1.6, 0xe86a1c); box("matt", 0.8, 0.05, 2.3, 2.2, 1.02, -1.6, 0xf4f4f0); box("matt", 0.36, 0.3, 0.3, 2.1, 1.2, -1.2, 0x2a2c30); shelves("packs", 2.55, -1.6, 2, 1.35, 0.32, 4, { turn: -Math.PI / 2, deep: 0.2 });
    person(2.42, -1.9, { shirt: 0xd8501a, turn: -Math.PI / 2 }); person(-0.4, -2.05, { shirt: 0x2a3a5a, turn: 2.5 });
    sign("$10 兩件", 0.7, 0.32, -1.2, 2.05, -1.3, "#ffe23a", "#c01810"); sign("熱賣", 0.5, 0.32, 0.5, 2.05, -1.3, "#c3281e", "#ffffff");
  } else if (shop === "gold") {
    room(3.6, 0x7a1018, ["#4a1a16", "#5a221c"], { ceiling: 0xc9a86a });
    strips(3.6, warm, [-1.6, 0, 1.6]);
    light = 0xffe0a8; power = 1.15;
    for (const [z, y] of [[-0.5, 0.8], [-3.3, 0.9]]) for (let i = 0; i < 4; i++) {
      const x = -1.98 + i * 1.32;
      box("gloss", 1.26, y, 0.6, x, y / 2, z, 0x5a0c12); box("metal", 1.28, 0.03, 0.62, x, y, z, 0xd9b45a); put("matt", new THREE.BoxGeometry(1.2, 0.02, 0.5).rotateX(0.35), x, y + 0.12, z, 0x8a1420);
      for (let k = 0; k < 16; k++) { const a = x - 0.52 + (k % 8) * 0.15, b = Math.floor(k / 8); put("metal", new THREE.TorusGeometry(b ? 0.035 : 0.05, 0.009, 8, 20).rotateX(-1.1), a, y + 0.17 + b * 0.06, z + 0.1 - b * 0.18, 0xffc84a); }
      box("light", 1.2, 0.015, 0.02, x, y + 0.5, z + 0.25, new THREE.Color(9, 7, 4)); box("metal", 0.02, 0.5, 0.02, x - 0.62, y + 0.25, z + 0.26, 0xd9b45a);
    }
    for (let i = 0; i < 10; i++) { const x = -2.25 + i * 0.5; put("matt", new THREE.CylinderGeometry(0.07, 0.15, 0.3, 16), x, 1.85, -3.35, 0x9a1826); for (let r = 0; r < 3; r++) put("metal", new THREE.TorusGeometry(0.08 + r * 0.025, 0.01, 8, 28).rotateX(-0.9), x, 1.93 - r * 0.05, -3.28 + r * 0.02, 0xffc84a); }
    box("matt", 5.2, 0.05, 0.4, 0, 1.68, -3.4, 0xc9a050);
    sign("足金|999.9", 1.3, 0.55, 0, 2.55, -3.56, "#7a0c12", "#ffd96a", { glow: 1.4 });
    person(-0.7, -2.6, { shirt: 0x1a1a22 }); person(1.2, -2.7, { shirt: 0x1a1a22 }); person(0.9, -1.4, { shirt: 0xc9b8a0, turn: Math.PI });
  } else if (shop === "shoes") {
    room(4.2, 0xf0f0ee, ["#77736c", "#6d6963"]);
    strips(4.2, cool, [-1.6, 0, 1.6]);
    for (const x of [-1.8, 0, 1.8]) shelves("shoes", x, -4, 1.7, 0.45, 0.27, 7, { deep: 0.26, lit: true });
    for (const side of [-1, 1]) shelves("shoes", side * 2.55, -2, 3.6, 0.45, 0.27, 7, { turn: -side * Math.PI / 2, deep: 0.26 });
    for (const x of [-1.2, 1.2]) for (const z of [-0.6, -1.3]) { box("matt", 1.3, 0.5, 0.45, x, 0.25, z, 0xf4f4f4); goods("shoes", x, 0.5, z, 1.25, 0.2, 0.3); }
    box("gloss", 1.5, 0.42, 0.45, 0, 0.21, -2.6, 0x23262c); person(0.35, -2.55, { shirt: 0xd9d9d4, sits: true }); person(-0.7, -3, { shirt: 0x202024 });
    sign("全場|八折", 0.8, 0.6, 0, 2.6, -3.9, "#d8201a", "#ffffff", { glow: 1.3 });
  } else if (shop === "seafood") {
    room(4, 0xe6dcc4, ["#b8ab90", "#a89a80"]);
    strips(4, warm, [-1.3, 1.3]);
    light = 0xffe6bc;
    for (const x of [-1.8, 0, 1.8]) shelves("jars", x, -3.7, 1.75, 0.95, 0.4, 4, { color: 0x7a4a2a });
    for (const side of [-1, 1]) shelves("jars", side * 2.5, -1.9, 3.2, 0.5, 0.4, 5, { turn: -side * Math.PI / 2, color: 0x7a4a2a });
    for (let i = 0; i < 12; i++) {
      const x = -2.25 + (i % 6) * 0.9, z = -0.42 - Math.floor(i / 6) * 0.72, y = i < 6 ? 0.5 : 0.72, color = pick([0xb87a3a, 0xd8b070, 0x8a5a34, 0xe2cc98, 0x5c4032, 0xc8622a]);
      put("matt", new THREE.CylinderGeometry(0.36, 0.3, y, 18), x, y / 2, z, 0xcdbb92);
      for (let k = 0; k < 90; k++) { const a = random() * 7, r = Math.sqrt(random()) * 0.33; put("matt", new THREE.SphereGeometry(between(0.02, 0.045), 7, 5).scale(1.4, 0.6, 1), x + Math.cos(a) * r, y + 0.1 * (1 - (r / 0.33) ** 2) + between(0, 0.02), z + Math.sin(a) * r, new THREE.Color(color).multiplyScalar(between(0.6, 1.25)), random() * 3); }
      sign(`${pick(["瑤柱", "冬菇", "蝦米", "海參", "紅棗"])}|$${Math.floor(between(48, 380))}`, 0.32, 0.22, x, y + 0.26, z + 0.05, "#fffbe8", "#a01810");
    }
    for (let i = 0; i < 14; i++) put("matt", new THREE.CapsuleGeometry(0.05, 0.42, 4, 8).scale(1, 1, 0.3), -2.4 + i * 0.37, 2.55, -1.3, new THREE.Color(0xc8a05a).multiplyScalar(between(0.6, 1.1)));
    person(0.2, -2.6, { shirt: 0xe8e0c8 }); person(-0.9, -1.75, { shirt: 0x6a3a4a, turn: Math.PI });
  } else if (shop === "electrical") {
    room(4, 0xe8ecf0, ["#c4c6c8", "#b8babc"]);
    strips(4, cool, [-1.6, 0, 1.6]);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
      const x = -1.95 + i * 1.3, y = 1.15 + r * 0.78;
      box("gloss", 1.18, 0.7, 0.06, x, y, -3.85, 0x101114);
      const hue = random();
      for (let s = 0; s < 5; s++) box("light", 1.1, 0.124, 0.01, x, y + 0.25 - s * 0.124, -3.81, new THREE.Color().setHSL((hue + s * 0.05) % 1, 0.6, 0.35 + s * 0.03).multiplyScalar(2.2));
    }
    for (const side of [-1, 1]) for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) box("label", 0.42, 0.36, 0.42, side * 2.42, 0.2 + r * 0.38, -0.8 - i * 0.48, 0xffffff, between(-0.05, 0.05));
    for (let i = 0; i < 6; i++) {
      const x = -2 + i * 0.8, z = -0.5 - (i % 2) * 0.35;
      if (i % 3 === 1) { box("gloss", 0.55, 0.85, 0.5, x, 0.43, z, 0xf2f2f2); put("metal", new THREE.TorusGeometry(0.17, 0.03, 10, 26), x, 0.45, z + 0.26, 0x8a8e92); tube("gloss", 0, 0, 0, -5, 0); put("gloss", new THREE.CylinderGeometry(0.16, 0.16, 0.02, 24).rotateX(Math.PI / 2), x, 0.45, z + 0.26, 0x1a2430); }
      else { tube("metal", 0.02, 0.9, x, 0.5, z, 0xdddddd); tube("matt", 0.18, 0.04, x, 0.03, z, 0x3a7ab0); put("metal", new THREE.TorusGeometry(0.2, 0.012, 8, 26), x, 1.1, z + 0.06, 0xe0e0e0); for (let k = 0; k < 10; k++) put("metal", new THREE.BoxGeometry(0.39, 0.005, 0.005).rotateZ((k * Math.PI) / 10), x, 1.1, z + 0.08, 0xd8d8d8); for (let k = 0; k < 3; k++) put("gloss", new THREE.SphereGeometry(0.09, 12, 8).scale(1, 0.6, 0.15).translate(0.09, 0, 0).rotateZ(k * 2.09), x, 1.1, z, 0x5aa0c8); }
    }
    person(1.1, -2.2, { shirt: 0x2a5a9a }); person(-0.6, -2.4, { shirt: 0x8a8a84, turn: 2.6 });
    sign("分期免息", 1.1, 0.34, 0, 2.78, -3.8, "#1a4ab0", "#ffffff", { glow: 1.3 });
  } else if (shop === "noodles") {
    room(4.6, 0xf0ead8, ["#a8583a", "#b8694a"], { tiled: true });
    strips(4.6, warm, [-1.2, 1.2]);
    light = 0xffe8c4;
    // An open kitchen in the window, in a cloud of steam
    box("metal", 2.6, 0.9, 0.7, -1.3, 0.45, -0.6, 0xb0b4b4); box("metal", 2.7, 0.04, 0.8, -1.3, 0.92, -0.6, 0xd0d2d0);
    for (const x of [-2.2, -1.4, -0.6]) { tube("metal", 0.27, 0.36, x, 1.12, -0.62, 0xc8cccc); tube("matt", 0.25, 0.02, x, 1.28, -0.62, 0xe8dcb8); }
    for (let i = 0; i < 16; i++) { tube("gloss", 0.05, 0.05, -2.45 + (i % 8) * 0.17, 1.5 + Math.floor(i / 8) * 0.06, -1, i % 5 ? 0xf4f4f0 : 0x2a5ab0, 0.085); }
    box("matt", 2.6, 0.03, 0.3, -1.3, 1.46, -1, 0xc0a878);
    person(-1.3, -1.35, { shirt: 0xf8f8f6, apron: 0xe8e4da });
    for (const [x, z] of [[1.3, -1.2], [1.3, -2.6], [-1.2, -2.9], [1.3, -3.9], [-1.2, -4]]) {
      put("matt", new THREE.CylinderGeometry(0.44, 0.44, 0.04, 24), x, 0.74, z, 0xe8ddc4); tube("metal", 0.035, 0.74, x, 0.37, z, 0x8a8a88);
      for (let k = 0; k < 4; k++) tube("gloss", 0.15, 0.44, x + Math.cos(k * 1.57 + 0.4) * 0.68, 0.22, z + Math.sin(k * 1.57 + 0.4) * 0.68, k % 2 ? 0xb82a1c : 0xa8241a);
      tube("gloss", 0.07, 0.07, x - 0.1, 0.8, z + 0.1, 0xf4f4f0, 0.11); tube("matt", 0.03, 0.14, x + 0.15, 0.83, z, 0x8a4a2a);
      if (random() < 0.8) person(x - 0.6, z - 0.15, { shirt: pick([0x3a4a5a, 0x8a6a4a, 0xb8b0a0]), turn: 1.2, sits: true });
    }
    for (let i = 0; i < 5; i++) sign(["雲吞麵|$36", "牛腩河|$44", "魚蛋粉|$34", "炸醬麵|$36", "油菜|$20"][i], 0.62, 0.44, -1.5 + i * 0.75, 2.3, -4.56, "#fffbe4", "#b01c14");
    light = 0xfff0d8;
  } else if (shop === "shutter") {
    shutter.repeat.set(4, 2.2);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: shutter, color: 0xffffff, roughness: 0.6 }));
    (mesh.material as THREE.MeshStandardMaterial).color.setScalar(3.4);
    mesh.position.set(0, H / 2, -0.08);
    mesh.receiveShadow = true;
    scene.add(mesh);
    box("metal", W, 0.12, 0.08, 0, 0.06, -0.05, 0x6a6c6e);
    for (let i = 0; i < 9; i++) sign(pick(["搬屋|9123 8877", "通渠|2388 0101", "招租|開鋪", "補習", "收買|舊電器"]), 0.34, 0.46, -2.3 + i * between(0.45, 0.58), between(0.9, 1.9), -0.05, pick(["#f4f0dc", "#ffe25a", "#f8f8f4", "#f29a8a"]), pick(["#a01810", "#14306a", "#1a1a1a"]));
    exposure = 0.5; light = 0xfff0dc; spotlit = 3;
  } else {
    // The way up to the flats above: a steel gate, letterboxes and a flight of steps
    room(3.5, 0xd8d4c0, ["#a49c88", "#8f8874"], { tiled: true });
    box("matt", 3.6, H, 0.25, -1.3 + 0.4 - 0.9 + 0.9, H / 2, -0.2, 0x9d9684, 0);
    parts.matt.pop();
    box("matt", 1.7, H, 0.3, -1.85, H / 2, -0.2, 0xa9a28e); box("matt", 1.7, H, 0.3, 1.85, H / 2, -0.2, 0xa9a28e); box("matt", 2, 0.5, 0.3, 0, H - 0.25, -0.2, 0xa9a28e);
    for (let i = 0; i < 9; i++) box("matt", 1.9, 0.17, 0.3, 0, 0.085 + i * 0.17, -1.2 - i * 0.26, 0x8a8474);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { box("metal", 0.27, 0.17, 0.08, -2.35 + i * 0.29, 1.1 + r * 0.19, -0.02, 0x8f9a94); box("matt", 0.18, 0.02, 0.01, -2.35 + i * 0.29, 1.14 + r * 0.19, 0.03, 0x1a1a1a); }
    for (let i = 0; i < 14; i++) box("metal", 0.022, 2.4, 0.022, -0.92 + i * 0.075, 1.2, -0.12, 0x9aa4a8);
    for (const y of [0.1, 1.1, 1.3, 2.3]) box("metal", 1.02, 0.045, 0.03, -0.45, y, -0.11, 0x9aa4a8);
    sign("陳氏大廈|CHAN'S MANSION", 1.7, 0.36, 0, 2.8, -0.04, "#2a4a3a", "#f0e4b0"); sign("3/F 補習社|5/F 裁縫|7/F 診所", 0.9, 0.7, 1.85, 1.7, -0.04, "#f6f2e2", "#8a1a14");
    box("light", 0.9, 0.05, 0.1, 0, 2.46, -0.8, cool); box("light", 1.2, 0.05, 0.08, 0, 2.9, -2.4, cool);
    exposure = 0.75; light = 0xf0fff0;
  }

  for (const [kind, list] of Object.entries(parts) as [keyof typeof kinds, THREE.BufferGeometry[]][]) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(merge(list), kinds[kind]);
    mesh.castShadow = kind !== "light";
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  // Light bounces around a pale room, so nothing is ever completely dark
  scene.add(new THREE.HemisphereLight(light, 0x8a7a68, 0.75));
  const lamps = spotlit
    ? [{ at: [0, 4, 4] as [number, number, number], to: [0, 1, 0] as [number, number, number], spread: 2.5, color: light, power: 26 }]
    : [
      { at: [-1.1, H - 0.12, -0.9] as [number, number, number], to: [-0.6, 0, -1.6] as [number, number, number], spread: 0.9, color: light, power: 9 * power },
      { at: [1.1, H - 0.12, -2.2] as [number, number, number], to: [0.6, 0, -2.6] as [number, number, number], spread: 0.9, color: light, power: 9 * power },
      { at: [0, 3.4, 2.4] as [number, number, number], to: [0, 1.1, -2] as [number, number, number], spread: 1.6, color: light, power: 12 * power },
    ];
  return { scene, lamps, exposure };
}
