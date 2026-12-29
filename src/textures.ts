import * as THREE from "three";
import { seeded } from "./plan.ts";

export const HK_FONT = '"Microsoft JhengHei", "PingFang HK", "Noto Sans HK", "Noto Sans TC", sans-serif';
type Ctx = CanvasRenderingContext2D;

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d")! };
}

export function toTexture(canvas: HTMLCanvasElement, color = true) {
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function canvasTexture(width: number, height: number, draw: (ctx: Ctx) => void) {
  const { canvas, ctx } = createCanvas(width, height);
  draw(ctx);
  return toTexture(canvas);
}

/** Puts several pictures of the same size next to each other in one, so that things showing different ones can be drawn together. */
export function sideBySide(maps: THREE.CanvasTexture[]) {
  const { width, height } = maps[0].image as HTMLCanvasElement;
  return canvasTexture(width * maps.length, height, (ctx) => maps.forEach((map, i) => ctx.drawImage(map.image as HTMLCanvasElement, i * width, 0)));
}

/** Copies of a shape, each showing one of the pictures that are side by side. */
export const showing = (geometry: THREE.BufferGeometry, count: number) => Array.from({ length: count }, (_, picture) => {
  const copy = geometry.clone();
  const { uv } = copy.attributes;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (picture + uv.getX(i)) / count);
  return copy;
});

/** Speckled surface such as asphalt, ballast or concrete. */
export function grainTexture(base: string, specks: string[], count: number, size: number, extra?: (ctx: Ctx) => void) {
  const random = seeded(count);
  return canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = specks[Math.floor(random() * specks.length)];
      const r = size * (0.5 + random());
      ctx.beginPath();
      ctx.ellipse(random() * 512, random() * 512, r, r * (0.6 + random() * 0.4), random() * 3, 0, 7);
      ctx.fill();
    }
    extra?.(ctx);
  });
}

export function glowTexture() {
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(255,255,255,0.45)");
    g.addColorStop(0.5, "rgba(255,255,255,0.1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

/** Light from a pair of headlamps on the road, spreading out ahead. */
export const beamTexture = () => canvasTexture(128, 256, (ctx) => {
  const image = ctx.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    const ahead = 1 - y / 255, wide = 0.1 + ahead * 0.3;
    let light = 0;
    for (const lamp of [0.36, 0.64]) light += Math.exp(-(((x / 127 - lamp - (lamp - 0.5) * ahead * 0.7) / wide) ** 2) * 2.2);
    const edge = Math.min(1, x / 24, (127 - x) / 24);
    const fade = Math.min(1, ahead / 0.1) * (1 - ahead) ** 1.6;
    image.data.set([255, 255, 255, Math.min(255, 235 * light * fade * edge)], (y * 128 + x) * 4);
  }
  ctx.putImageData(image, 0, 0);
});

/** A soft rectangle, for the shadow under a vehicle or a stall. */
export const shadowTexture = () => canvasTexture(64, 64, (ctx) => {
  const image = ctx.createImageData(64, 64);
  const side = (t: number) => { const s = Math.min(1, Math.min(t, 1 - t) / 0.24); return s * s * (3 - 2 * s); };
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) image.data[(y * 64 + x) * 4 + 3] = 255 * side(x / 63) * side(y / 63);
  ctx.putImageData(image, 0, 0);
});

const rounded = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

/** Letters bent from glass tubing: a coloured halo, the tube, then its white-hot middle. */
function neonText(ctx: Ctx, text: string, x: number, y: number, size: number, color: string) {
  ctx.font = `bold ${size}px ${HK_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.22;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.72;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.055;
  ctx.strokeText(text, x, y);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = size * 0.012;
  ctx.strokeText(text, x, y);
}

export interface SignDesign { text: string; sub?: string; color: string; border: string; back: string }
export const WIDE_SIGNS: SignDesign[] = [
  { text: "金龍酒樓", sub: "GOLDEN DRAGON", color: "#ffcf3a", border: "#ff3a2f", back: "#2a0606" },
  { text: "好運冰室", sub: "GOOD LUCK CAFE", color: "#5affc4", border: "#ff6fae", back: "#04211c" },
  { text: "大押", sub: "PAWN", color: "#ff4a3a", border: "#48ff7a", back: "#0b1c0e" },
  { text: "海鮮火鍋", sub: "SEAFOOD HOTPOT", color: "#5fc6ff", border: "#ffd23a", back: "#041628" },
  { text: "歌廳", sub: "KARAOKE", color: "#ff62c8", border: "#7a6bff", back: "#1b0522" },
  { text: "永昌金行", sub: "WING CHEONG GOLD", color: "#ffdf6a", border: "#ffdf6a", back: "#4a0a0a" },
  { text: "雲吞麵", sub: "WONTON NOODLES", color: "#ff8a3a", border: "#ffe9b0", back: "#261003" },
  { text: "麗華影樓", sub: "PHOTO STUDIO", color: "#c79bff", border: "#5affe0", back: "#140a26" },
];
export const TALL_SIGNS: SignDesign[] = ([
  ["燒臘飯店", "#ff5a3a", "#ffd23a", "#260604"], ["跌打醫館", "#6affa0", "#ffffff", "#062012"], ["涼茶", "#8dff5a", "#ffb23a", "#0c1f05"],
  ["珠寶鐘錶", "#ffe27a", "#ff4a4a", "#2b0a0a"], ["藥房", "#5ad0ff", "#ff5a5a", "#04182a"], ["粥麵", "#ffb03a", "#5affc4", "#241202"],
  ["理髮", "#ff7ac0", "#7ad0ff", "#220818"], ["眼鏡", "#7affea", "#ffffff", "#052220"], ["電器行", "#6a9bff", "#ffd23a", "#060f2c"],
  ["蛇羹", "#ff4a5e", "#7aff8a", "#250509"], ["餅店", "#ffd08a", "#ff7a5a", "#2a1206"], ["西藥", "#ff5a5a", "#ffffff", "#2a0505"],
  ["茶餐廳", "#5affb0", "#ffde5a", "#05221a"], ["唱片", "#d58aff", "#ff62a8", "#1a0626"], ["海味", "#6ac8ff", "#6affc0", "#051a28"], ["旅館", "#ff8ad8", "#ffd23a", "#260a20"],
] as const).map(([text, color, border, back]) => ({ text, color, border, back }));

/** A plastic box with lamps inside and printed letters, as most newer signs are. */
function lightBox(ctx: Ctx, x: number, y: number, w: number, h: number, { text, sub, color, border }: SignDesign, tall: boolean) {
  const paper = new THREE.Color(color).lerp(new THREE.Color("#fff6e0"), 0.86).getStyle(), ink = new THREE.Color(border).lerp(new THREE.Color("#7a0f0c"), 0.75).multiplyScalar(0.6).getStyle();
  ctx.fillStyle = paper;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (tall) {
    const gap = (h - 40) / text.length;
    ctx.font = `900 ${Math.min(100, gap * 0.84)}px ${HK_FONT}`;
    [...text].forEach((c, n) => ctx.fillText(c, x + w / 2, y + 20 + gap * (n + 0.53)));
  } else {
    ctx.fillRect(x, y + h * 0.74, w, h * 0.26);
    ctx.font = `900 ${Math.min(150, (w * 0.86) / text.length)}px ${HK_FONT}`;
    ctx.fillText(text, x + w / 2, y + h * 0.4);
    ctx.fillStyle = paper;
    ctx.font = "bold 40px Arial, sans-serif";
    ctx.fillText(sub!, x + w / 2, y + h * 0.88, w * 0.9);
  }
  // Tubes show through, and the edges and joins are darker
  for (let i = 0; i < 4; i++) {
    const at = tall ? x + (w * (i + 0.5)) / 4 : y + (h * (i + 0.5)) / 4, r = (tall ? w : h) / 8;
    const g = tall ? ctx.createLinearGradient(at - r, 0, at + r, 0) : ctx.createLinearGradient(0, at - r, 0, at + r);
    for (const [stop, dark] of [[0, 0.24], [0.5, 0.04], [1, 0.24]]) g.addColorStop(stop, `rgba(30,18,8,${dark})`);
    ctx.fillStyle = g;
    if (tall) ctx.fillRect(at - r, y, r * 2, h);
    else ctx.fillRect(x, at - r, w, r * 2);
  }
  ctx.fillStyle = "rgba(20,14,8,0.35)";
  if (tall) ctx.fillRect(x, y + h / 2 - 1, w, 3);
  else ctx.fillRect(x + w / 2 - 1, y, 3, h);
  ctx.strokeStyle = "#3a3632";
  ctx.lineWidth = 8;
  ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
}

/** All the street signs in one picture: eight wide ones above sixteen tall ones. */
export function signAtlas() {
  return canvasTexture(2048, 1024, (ctx) => {
    WIDE_SIGNS.forEach((sign, i) => {
      const { text, sub, color, border, back } = sign, x = (i % 4) * 512, y = Math.floor(i / 4) * 256;
      if (i % 3 === 1) return lightBox(ctx, x, y, 512, 256, sign, false);
      ctx.fillStyle = back;
      ctx.fillRect(x, y, 512, 256);
      ctx.strokeStyle = border;
      ctx.shadowColor = border;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 7;
      rounded(ctx, x + 14, y + 14, 484, 228, 22);
      ctx.stroke();
      ctx.lineWidth = 3;
      rounded(ctx, x + 28, y + 28, 456, 200, 14);
      ctx.stroke();
      neonText(ctx, text, x + 256, y + 108, Math.min(124, 420 / text.length), color);
      neonText(ctx, sub!, x + 256, y + 194, 30, border);
    });
    TALL_SIGNS.forEach((sign, i) => {
      const { text, color, border, back } = sign, x = i * 128;
      if (i % 3 === 1) return lightBox(ctx, x, 512, 128, 512, sign, true);
      ctx.fillStyle = back;
      ctx.fillRect(x, 512, 128, 512);
      ctx.strokeStyle = border;
      ctx.shadowColor = border;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 5;
      rounded(ctx, x + 9, 521, 110, 494, 16);
      ctx.stroke();
      const gap = 460 / text.length;
      [...text].forEach((c, n) => neonText(ctx, c, x + 64, 540 + gap * (n + 0.5), Math.min(92, gap * 0.86), color));
    });
  });
}

/** In the order that tools/shops.ts photographs them, twice over. */
const NAMES: [zh: string, en: string, back: string, ink: string][] = [
  ["祥記茶餐廳", "CHEUNG KEE CAFE", "#ece9dc", "#a8201a"], ["德興燒臘飯店", "TAK HING ROAST MEATS", "#a11c16", "#f4dc96"], ["萬安大藥房", "MAN ON DISPENSARY", "#f0f1ee", "#14613f"], ["豐收生果", "HARVEST FRUIT", "#1f5c36", "#f2e6a4"],
  ["24 便利店", "OPEN ALL HOURS", "#d8731f", "#fbf8f0"], ["周記金行", "CHOW KEE GOLD", "#5e0c12", "#e8c25c"], ["明仔波鞋", "MING'S SPORTS SHOES", "#1c2850", "#f2f2ee"], ["昌盛海味", "CHEONG SHING DRIED SEAFOOD", "#6a3418", "#f2d9a0"],
  ["永光電器", "WING KWONG ELECTRICAL", "#1d4a86", "#f2f4f6"], ["肥仔雲吞麵", "FAT BOY WONTON NOODLES", "#efe6cc", "#9c1d18"], ["新記五金", "SUN KEE HARDWARE", "#5b6a62", "#e4e0cc"], ["陳氏大廈", "CHAN'S MANSION", "#8f8a78", "#23383a"],
  ["美美冰室", "MAY MAY ICE ROOM", "#cfe0d4", "#1d5a4a"], ["金牌燒鵝", "GOLD MEDAL ROAST GOOSE", "#e0a62c", "#7a120e"], ["百草堂中西藥", "HUNDRED HERBS PHARMACY", "#14573c", "#f0efe0"], ["鮮果園", "FRESH ORCHARD", "#e9e6da", "#b0301c"],
  ["好鄰居士多", "GOOD NEIGHBOUR STORE", "#234f8c", "#f6e27a"], ["足金珠寶", "PURE GOLD JEWELLERS", "#b08a3a", "#4a0a0e"], ["波鞋街", "SNEAKER STREET", "#e4e4e0", "#1a1a1c"], ["南北行參茸", "NAM PAK GINSENG", "#8c1c18", "#f0dca0"],
  ["日日鮮電器", "EVERYDAY APPLIANCES", "#c9241c", "#f8f6ee"], ["牛記粉麵", "NGAU KEE NOODLES", "#23493c", "#f0dc9c"], ["耀華洋服", "YIU WAH TAILORS", "#3a3a40", "#d8d2c0"], ["福來大樓", "FOOK LOI BUILDING", "#7c8480", "#f0ece0"],
];

/** The boards over the shops. In the lit version, the ones with lamps inside are brighter where the tubes are. */
export function shopNames() {
  const W = 1024, H = 170;
  const random = seeded(9);
  const board = createCanvas(2048, 2040), glow = createCanvas(2048, 2040);
  NAMES.forEach(([zh, en, back, ink], n) => {
    const x = (n % 2) * W, y = Math.floor(n / 2) * H, boxed = n % 12 < 10 && n % 5 !== 3;
    const { ctx } = board;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, W, H);
    ctx.clip();
    ctx.fillStyle = back;
    ctx.fillRect(x, y, W, H);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ink;
    const left = n % 3 === 0;
    const size = Math.min(104, 640 / [...zh].length);
    ctx.font = `900 ${size}px ${HK_FONT}`;
    if (!boxed) {
      // Raised letters throw a small shadow on a painted board
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fillText(zh, x + (left ? 640 : 512) + 4, y + 70 + 5);
      ctx.fillStyle = ink;
    }
    ctx.fillText(zh, x + (left ? 640 : 512), y + 70, 760);
    ctx.font = "bold 28px Arial, sans-serif";
    ctx.fillText(en, x + (left ? 640 : 512), y + 143, 700);
    if (left) {
      ctx.beginPath();
      ctx.arc(x + 130, y + 85, 62, 0, 7);
      ctx.fill();
      ctx.fillStyle = back;
      ctx.font = `900 76px ${HK_FONT}`;
      ctx.fillText([...zh][n === 4 ? 2 : 0], x + 130, y + 90);
    }
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.8;
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText(`2${300 + n * 17} ${1000 + ((n * 2371) % 9000)}`, x + 930, y + 146);
    ctx.globalAlpha = 1;
    if (boxed) {
      glow.ctx.drawImage(board.canvas, x, y, W, H, x, y, W, H);
      // The tubes inside show through as bands, and the ends are always dimmer
      const tubes = glow.ctx.createLinearGradient(0, y, 0, y + H);
      for (const [at, dark] of [[0, 0.55], [0.3, 0.05], [0.5, 0.22], [0.7, 0.05], [1, 0.6]]) tubes.addColorStop(at, `rgba(0,0,0,${dark})`);
      const ends = glow.ctx.createLinearGradient(x, 0, x + W, 0);
      for (const [at, dark] of [[0, 0.6], [0.07, 0.05], [0.49, 0], [0.5, 0.2], [0.51, 0], [0.93, 0.05], [1, 0.6]]) ends.addColorStop(at, `rgba(0,0,0,${dark})`);
      for (const dim of [tubes, ends]) { glow.ctx.fillStyle = dim; glow.ctx.fillRect(x, y, W, H); }
    }
    // Dirt runs down from the top edge
    for (let i = 0; i < 60; i++) {
      const h = 14 + random() * 90, g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "rgba(40,34,26,0.22)");
      g.addColorStop(1, "rgba(40,34,26,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x + random() * W, y, 3 + random() * 16, h);
    }
    ctx.strokeStyle = "rgba(20,18,16,0.7)";
    ctx.lineWidth = 7;
    ctx.strokeRect(x + 2, y + 2, W - 4, H - 4);
    ctx.restore();
  });
  return { map: toTexture(board.canvas), glow: toTexture(glow.canvas) };
}

/** Four things set into the ground: a manhole cover, a drain, raised yellow paving and a patch of newer tar. */
export const fittings = () => canvasTexture(1024, 256, (ctx) => {
  const random = seeded(4);
  ctx.fillStyle = "#3a3a3a";
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, 7);
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = "#1e1e1e";
  for (const r of [108, 62]) { ctx.beginPath(); ctx.arc(128, 128, r, 0, 7); ctx.stroke(); }
  ctx.fillStyle = "#555452";
  for (let i = 0; i < 24; i++) for (const r of [84, 40]) if (r > 60 || i % 2) { ctx.save(); ctx.translate(128, 128); ctx.rotate((i / 24) * Math.PI * 2); ctx.fillRect(r - 12, -5, 24, 10); ctx.restore(); }
  ctx.fillStyle = "#2c2b2a";
  ctx.fillRect(262, 40, 244, 176);
  ctx.fillStyle = "#6b6863";
  ctx.fillRect(268, 46, 232, 164);
  ctx.fillStyle = "#080808";
  for (let i = 0; i < 11; i++) ctx.fillRect(280 + i * 20, 58, 10, 140);
  ctx.fillStyle = "#b8902c";
  ctx.fillRect(512, 0, 256, 256);
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    const x = 512 + 21 + a * 42.6, y = 21 + b * 42.6;
    ctx.fillStyle = "#7a5c14";
    ctx.beginPath(); ctx.arc(x + 2, y + 3, 13, 0, 7); ctx.fill();
    ctx.fillStyle = "#cfa43c";
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#2f3032";
  ctx.fillRect(772, 4, 248, 248);
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = ["#38393b", "#29292b", "#404143"][i % 3]; ctx.fillRect(772 + random() * 245, 4 + random() * 245, 3, 3); }
  ctx.strokeStyle = "#1c1c1d";
  ctx.lineWidth = 6;
  ctx.strokeRect(775, 7, 242, 242);
});

/** Painted at crossings, for people about to step out. */
export const lookText = () => canvasTexture(512, 256, (ctx) => {
  ctx.fillStyle = "#e4e2da";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold 120px ${HK_FONT}`;
  ctx.fillText("望右", 190, 74);
  ctx.font = "bold 78px Arial, sans-serif";
  ctx.fillText("LOOK RIGHT", 256, 196, 490);
  ctx.beginPath();
  ctx.moveTo(350, 74); ctx.lineTo(420, 74 - 44); ctx.lineTo(420, 60); ctx.lineTo(490, 60); ctx.lineTo(490, 88); ctx.lineTo(420, 88); ctx.lineTo(420, 74 + 44);
  ctx.fill();
});
/** The hand-lettered board that says where a minibus goes. */
export function minibusBoard(zh: string, sub: string) {
  return canvasTexture(512, 128, (ctx) => {
    ctx.fillStyle = "#fbf7ea";
    ctx.fillRect(0, 0, 512, 128);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#d3201a";
    ctx.font = `900 100px ${HK_FONT}`;
    ctx.fillText(zh, 190, 66);
    ctx.fillStyle = "#1b3fa0";
    ctx.font = `800 44px ${HK_FONT}`;
    ctx.fillText(sub, 420, 66);
  });
}

/** A single picture with writing on it, for landmarks and road markings. */
export function panelSign(width: number, height: number, text: string, sub: string, color: string, back: string) {
  return canvasTexture(width, height, (ctx) => {
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.lineWidth = height * 0.035;
    rounded(ctx, height * 0.07, height * 0.07, width - height * 0.14, height * 0.86, height * 0.1);
    ctx.stroke();
    neonText(ctx, text, width / 2, height * (sub ? 0.43 : 0.52), Math.min(height * 0.52, (width * 0.8) / text.length), color);
    if (sub) neonText(ctx, sub, width / 2, height * 0.79, height * 0.13, "#fff4dc");
  });
}

export const roadText = (zh: string, en: string) => canvasTexture(256, 512, (ctx) => {
  ctx.fillStyle = "#e9e7df";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.setTransform(1, 0, 0, 1.9, 0, 0);
  ctx.font = `bold 118px ${HK_FONT}`;
  ctx.fillText(zh, 128, 70);
  ctx.font = `bold 74px Arial, sans-serif`;
  ctx.fillText(en, 128, 196, 236);
});

/** The criss-cross that drivers must keep clear at a junction. */
export const yellowBox = () => canvasTexture(512, 512, (ctx) => {
  ctx.strokeStyle = "#d9a92a";
  ctx.lineWidth = 9;
  ctx.strokeRect(6, 6, 500, 500);
  ctx.lineWidth = 6;
  for (let i = -512; i <= 512; i += 85) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 512, 512);
    ctx.moveTo(i + 512, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
  }
});

/** Towers across the harbour, with their lights on. */
export const skyline = () => canvasTexture(2048, 512, (ctx) => {
  const random = seeded(12);
  const hill = ctx.createLinearGradient(0, 180, 0, 512);
  hill.addColorStop(0, "#141430");
  hill.addColorStop(1, "#1d1a38");
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, 512);
  for (let x = 0; x <= 2048; x += 32) ctx.lineTo(x, 300 - Math.sin(x / 330) * 60 - Math.sin(x / 130 + 1) * 22);
  ctx.lineTo(2048, 512);
  ctx.fill();
  for (let layer = 0; layer < 2; layer++) {
    for (let x = -10; x < 2048; x += 18 + random() * 34) {
      const w = 20 + random() * 38, h = 80 + random() ** 1.6 * 280 + layer * -30;
      const y = 505 - h;
      ctx.fillStyle = layer ? "#10122a" : "#1a1c3c";
      ctx.fillRect(x, y, w, h);
      const hue = ["#ffd9a0", "#cfe2ff", "#fff1d0", "#ffc27a"][Math.floor(random() * 4)];
      for (let wy = y + 5; wy < 500; wy += 6) for (let wx = x + 3; wx < x + w - 4; wx += 5) {
        if (random() > 0.42) continue;
        ctx.globalAlpha = 0.35 + random() * 0.65;
        ctx.fillStyle = hue;
        ctx.fillRect(wx, wy, 3, 3);
      }
      ctx.globalAlpha = 1;
      if (random() < 0.4) {
        const color = ["#ff4a7a", "#4affd8", "#5a8aff", "#ffcf3a", "#c05aff"][Math.floor(random() * 5)];
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1, y + 1, w - 2, h);
        ctx.shadowBlur = 0;
      }
    }
  }
});