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
/** The blind over a minibus windscreen that says where it goes, lit from behind. */
export const minibusBoard = (zh: string, sub: string) => canvasTexture(512, 176, (ctx) => {
  const lamp = ctx.createLinearGradient(0, 0, 0, 176);
  for (const [at, tone] of [[0, "#1d1a16"], [0.5, "#2c2822"], [1, "#171512"]] as const) lamp.addColorStop(at, tone);
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, 512, 176);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff1cf";
  ctx.font = `900 124px ${HK_FONT}`;
  ctx.fillText(zh, 184, 92, 330);
  ctx.fillStyle = "#1f6b46";
  rounded(ctx, 372, 38, 122, 100, 12);
  ctx.fill();
  ctx.fillStyle = "#f4efdc";
  ctx.font = `900 60px ${HK_FONT}`;
  ctx.fillText(sub, 433, 91, 108);
});

/** The same on a card in the back window, brushed on by hand. */
export const minibusCard = (zh: string, sub: string) => canvasTexture(384, 192, (ctx) => {
  ctx.fillStyle = "#c4e2cf";
  ctx.fillRect(0, 0, 384, 192);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#b3161a";
  ctx.font = `900 122px ${HK_FONT}`;
  ctx.fillText(zh, 192, 78, 350);
  ctx.fillStyle = "#17305e";
  ctx.font = `bold 40px ${HK_FONT}`;
  ctx.fillText(sub, 192, 166);
});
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
  hill.addColorStop(0, "#0a0b18");
  hill.addColorStop(1, "#15162c");
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, 512);
  for (let x = 0; x <= 2048; x += 32) ctx.lineTo(x, 350 - Math.sin(x / 330) * 44 - Math.sin(x / 130 + 1) * 24 - Math.sin(x / 47) * 7);
  ctx.lineTo(2048, 512);
  ctx.fill();
  // Towers bunch together in places, with older and lower blocks between them
  const rise = (x: number) => 0.45 + 0.35 * Math.sin(x / 210 + 0.6) + 0.2 * Math.sin(x / 67 + 2);
  for (let layer = 0; layer < 3; layer++) {
    for (let x = -10; x < 2048; x += 9 + random() * 26) {
      const w = 11 + random() * 27, h = (66 + random() ** 1.5 * 330 * Math.max(0.12, rise(x))) * [1.12, 0.9, 0.5][layer], y = 502 - h + Math.sin(x / 90) * 5;
      ctx.fillStyle = ["#1d2040", "#171a36", "#11132a"][layer];
      ctx.fillRect(x, y, w, 512 - y);
      // A narrower top, and a mast
      const crown = random();
      if (crown < 0.45) ctx.fillRect(x + w * 0.2, y - 9, w * 0.6, 10);
      if (crown < 0.12) ctx.fillRect(x + w / 2 - 0.7, y - 30, 1.4, 24);
      const hue = ["#ffd9a0", "#cfe2ff", "#fff1d0", "#ffc27a"][Math.floor(random() * 4)], busy = 0.16 + random() * 0.3;
      for (let wy = y + 5; wy < 498; wy += 5) for (let wx = x + 2; wx < x + w - 3; wx += 4) {
        if (random() > busy) continue;
        ctx.globalAlpha = 0.18 + random() * 0.6;
        ctx.fillStyle = hue;
        ctx.fillRect(wx, wy, 2, 2);
      }
      // A few have a lit sign on the roof, or a strip of light down one corner
      if (random() < 0.13) {
        const color = ["#ff5a5a", "#6affd8", "#7aa8ff", "#ffcf6a", "#f4f4ff"][Math.floor(random() * 5)];
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = ctx.shadowColor = color;
        ctx.shadowBlur = 7;
        if (random() < 0.6) ctx.fillRect(x + w * 0.2, y + 2, w * 0.6, 3.5);
        else ctx.fillRect(x + w - 1.5, y + 3, 1.2, h * 0.7);
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
    }
  }
  // Lamps along the far shore
  for (let x = 0; x < 2048; x += 5 + random() * 12) { ctx.globalAlpha = 0.4 + random() * 0.6; ctx.fillStyle = random() < 0.7 ? "#ffcf90" : "#e8f0ff"; ctx.fillRect(x, 500 + random() * 4, 2, 2); }
  ctx.globalAlpha = 1;
});