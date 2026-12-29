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

export type FacadeStyle = "apartment" | "office" | "glass" | "tile" | "old";
const CELL = 128;

/**
 * Eight bays by eight floors of building front. The bottom-left corner stays
 * plain so solid parts such as balconies can share the material.
 */
export function facadeTextures(style: FacadeStyle, seed: number) {
  const random = seeded(seed);
  const wall = createCanvas(1024, 1024);
  const glow = createCanvas(1024, 1024);
  const rough = createCanvas(1024, 1024);
  const map = wall.ctx;
  map.fillStyle = "#ececec";
  map.fillRect(0, 0, 1024, 1024);
  glow.ctx.fillStyle = "#000";
  glow.ctx.fillRect(0, 0, 1024, 1024);
  rough.ctx.fillStyle = "rgb(0,215,0)";
  rough.ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 5000; i++) {
    map.fillStyle = random() < 0.5 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.05)";
    map.fillRect(random() * 1024, random() * 1024, 2 + random() * 5, 2 + random() * 3);
  }
  if (style === "tile" || style === "apartment") {
    map.fillStyle = "rgba(60,50,45,0.1)";
    for (let y = 0; y < 1024; y += 4) map.fillRect(0, y, 1024, 1);
    for (let x = 0; x < 1024; x += 10) map.fillRect(x, 0, 1, 1024);
  }

  const home = ["#ffcf8a", "#ffdca8", "#fff0d4", "#f9c27a", "#dbe6ff"];
  const work = ["#eaf1ff", "#fff7e4", "#f4f6ff"];

  const pane = (x: number, y: number, w: number, h: number, lit: boolean, colors: string[]) => {
    const g = map.createLinearGradient(x, y, x + w * 0.4, y + h);
    g.addColorStop(0, "#66788a");
    g.addColorStop(0.45, "#33404d");
    g.addColorStop(1, "#1d262f");
    map.fillStyle = g;
    map.fillRect(x, y, w, h);
    rough.ctx.fillStyle = "rgb(0,22,60)";
    rough.ctx.fillRect(x, y, w, h);
    const curtain = colors === home ? random() : 1;
    if (curtain < 0.45) {
      const cw = w * (0.18 + random() * 0.25);
      map.fillStyle = "rgba(226,218,202,0.5)";
      map.fillRect(x, y, cw, h);
      map.fillRect(x + w - cw * 0.8, y, cw * 0.8, h);
    }
    if (!lit) return;
    const color = colors[Math.floor(random() * colors.length)];
    const light = glow.ctx.createLinearGradient(0, y, 0, y + h);
    light.addColorStop(0, color);
    light.addColorStop(1, "#6b4a2c");
    glow.ctx.globalAlpha = 0.55 + random() * 0.45;
    glow.ctx.fillStyle = light;
    glow.ctx.fillRect(x, y, w, h);
    glow.ctx.globalAlpha = 1;
    // Furniture and curtains give lit rooms some depth
    glow.ctx.fillStyle = "rgba(40,24,12,0.55)";
    glow.ctx.fillRect(x + random() * w * 0.6, y + h * (0.55 + random() * 0.2), w * 0.3, h * 0.45);
    if (curtain < 0.45) {
      glow.ctx.fillStyle = "rgba(150,90,45,0.45)";
      glow.ctx.fillRect(x, y, w * 0.26, h);
      glow.ctx.fillRect(x + w * 0.78, y, w * 0.22, h);
    }
  };
  const frame = (x: number, y: number, w: number, h: number, color = "#8b9096", width = 3) => {
    map.strokeStyle = color;
    map.lineWidth = width;
    map.strokeRect(x, y, w, h);
    // Shade under the lintel makes the window look recessed
    map.fillStyle = "rgba(0,0,0,0.38)";
    map.fillRect(x, y, w, 7);
    map.fillRect(x, y, 4, h);
  };
  const airCon = (x: number, y: number) => {
    map.fillStyle = "#d8d8d2";
    map.fillRect(x, y, 30, 22);
    map.strokeStyle = "#8d8f8e";
    map.lineWidth = 2;
    map.beginPath();
    map.arc(x + 12, y + 11, 8, 0, 7);
    map.stroke();
    map.fillStyle = "rgba(0,0,0,0.25)";
    map.fillRect(x, y + 22, 30, 4);
  };

  for (let row = 0; row < 8; row++) {
    const y = row * CELL;
    const floorLit = random() < 0.55;
    for (let col = 0; col < 8; col++) {
      const x = col * CELL;
      if (style === "apartment") {
        map.fillStyle = "rgba(0,0,0,0.2)";
        map.fillRect(x, y, CELL, 20);
        const lit = random() < 0.42;
        pane(x + 18, y + 24, 44, 88, lit, home);
        pane(x + 62, y + 24, 44, 88, lit, home);
        frame(x + 18, y + 24, 88, 88);
        map.fillRect(x + 60, y + 24, 3, 88);
        map.fillStyle = "#b9b6b0";
        map.fillRect(x, y + 12, 5, 116);
        if (random() < 0.7) airCon(x + 90, y + 98);
      } else if (style === "office") {
        map.fillStyle = "rgba(0,0,0,0.16)";
        map.fillRect(x, y + 98, CELL, 3);
        for (let i = 0; i < 2; i++) {
          const lit = floorLit ? random() < 0.85 : random() < 0.1;
          pane(x + i * 64 + 2, y + 32, 60, 62, lit, work);
          if (random() < 0.5) {
            map.fillStyle = "rgba(215,218,216,0.55)";
            map.fillRect(x + i * 64 + 2, y + 32, 60, 12 + random() * 30);
          }
          frame(x + i * 64 + 2, y + 32, 60, 62, "#6f757b");
        }
      } else if (style === "glass") {
        for (let i = 0; i < 2; i++) {
          pane(x + i * 64 + 1, y + 1, 62, 98, floorLit ? random() < 0.8 : random() < 0.08, work);
          const spandrel = map.createLinearGradient(0, y + 99, 0, y + 128);
          spandrel.addColorStop(0, "#3d4b58");
          spandrel.addColorStop(1, "#53636f");
          map.fillStyle = spandrel;
          map.fillRect(x + i * 64 + 1, y + 99, 62, 28);
          rough.ctx.fillStyle = "rgb(0,45,60)";
          rough.ctx.fillRect(x + i * 64 + 1, y + 99, 62, 28);
        }
        map.fillStyle = "#a9b0b5";
        map.fillRect(x, y, 3, CELL);
        map.fillRect(x, y + 98, CELL, 2);
      } else if (style === "tile") {
        pane(x + 32, y + 32, 64, 62, random() < 0.4, home);
        frame(x + 32, y + 32, 64, 62, "#d5d2cb", 4);
        map.fillStyle = "#7c8085";
        map.fillRect(x + 63, y + 32, 3, 62);
        map.fillStyle = "#c9c5bd";
        map.fillRect(x + 27, y + 95, 74, 6);
        map.fillStyle = "rgba(0,0,0,0.22)";
        map.fillRect(x + 27, y + 101, 74, 4);
        map.fillStyle = "rgba(40,30,25,0.08)";
        map.fillRect(x + 32, y + 105, 6 + random() * 30, 23);
      } else {
        const wide = random() < 0.5;
        const w = wide ? 78 : 46;
        pane(x + 22, y + 36, w, 58, random() < 0.45, home);
        frame(x + 22, y + 36, w, 58, "#8a8378", 4);
        if (random() < 0.5) {
          map.strokeStyle = "rgba(190,190,185,0.8)";
          map.lineWidth = 2;
          for (let i = 6; i < w; i += 9) {
            map.beginPath();
            map.moveTo(x + 22 + i, y + 60);
            map.lineTo(x + 22 + i, y + 96);
            map.stroke();
          }
        }
        if (random() < 0.6) airCon(x + 84, y + 100);
      }
    }
  }
  if (style === "old") {
    for (let i = 0; i < 70; i++) {
      const x = random() * 1024;
      const y = random() * 1024;
      const h = 40 + random() * 160;
      const stain = map.createLinearGradient(0, y, 0, y + h);
      stain.addColorStop(0, "rgba(50,45,38,0.2)");
      stain.addColorStop(1, "rgba(50,45,38,0)");
      map.fillStyle = stain;
      map.fillRect(x, y, 4 + random() * 14, h);
    }
    map.fillStyle = "#9b978e";
    for (let i = 0; i < 4; i++) map.fillRect(i * 256 + 8, 0, 7, 1024);
  }
  map.fillStyle = "#fff";
  map.fillRect(0, 1012, 12, 12);
  glow.ctx.fillStyle = "#000";
  glow.ctx.fillRect(0, 1012, 12, 12);
  rough.ctx.fillStyle = "rgb(0,210,0)";
  rough.ctx.fillRect(0, 1012, 12, 12);
  return { map: toTexture(wall.canvas), glow: toTexture(glow.canvas), rough: toTexture(rough.canvas, false) };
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

/** All the street signs in one picture: eight wide ones above sixteen tall ones. */
export function signAtlas() {
  return canvasTexture(2048, 1024, (ctx) => {
    WIDE_SIGNS.forEach(({ text, sub, color, border, back }, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 256;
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
    TALL_SIGNS.forEach(({ text, color, border, back }, i) => {
      const x = i * 128;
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

/** Eight shopfronts, in two columns of four. The lit version leaves out everything that does not glow. */
export function hkShops() {
  const draw = (lit: boolean) => canvasTexture(1024, 1024, (ctx) => {
    const random = seeded(77);
    const solid = (color: string) => (lit ? "#000" : color);
    const front = (i: number, name: string, back: string, ink: string, inside: [string, string], goods: (x: number, y: number) => void) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 256;
      ctx.fillStyle = solid("#5f5b54");
      ctx.fillRect(x, y, 512, 256);
      const g = ctx.createLinearGradient(0, y + 76, 0, y + 250);
      g.addColorStop(0, inside[0]);
      g.addColorStop(1, inside[1]);
      ctx.fillStyle = g;
      ctx.fillRect(x + 14, y + 76, 484, 176);
      goods(x + 14, y + 76);
      ctx.fillStyle = back;
      ctx.fillRect(x + 4, y + 8, 504, 62);
      ctx.fillStyle = ink;
      ctx.font = `bold 46px ${HK_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(name, x + 256, y + 40);
      ctx.fillStyle = solid("#3b3e42");
      for (const post of [0, 502]) ctx.fillRect(x + post, y + 72, 10, 184);
    };
    const shelves = (x: number, y: number, hue: () => number, rows = 3) => {
      for (let row = 0; row < rows; row++) for (let i = 8; i < 470; i += 13) {
        if (i > 200 && i < 280) continue;
        ctx.fillStyle = `hsl(${hue()} 65% ${38 + random() * 25}%)`;
        ctx.fillRect(x + i, y + 56 + row * 40, 11, 26);
      }
    };
    front(0, "祥記茶餐廳", "#e8f7ea", "#c22a20", ["#f4fff2", "#7fae98"], (x, y) => {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = "#a63a2a";
        ctx.fillRect(x + 20 + i * 95, y + 98, 66, 74);
        ctx.fillStyle = "#e9e2c8";
        ctx.fillRect(x + 26 + i * 95, y + 118, 54, 8);
      }
      ctx.fillStyle = "#c22a20";
      for (let i = 0; i < 9; i++) ctx.fillRect(x + 16 + i * 53, y + 12, 34, 44);
    });
    front(1, "德興燒臘", "#c8261c", "#ffe9a8", ["#ffe0a0", "#a65a20"], (x, y) => {
      for (let i = 0; i < 13; i++) {
        ctx.fillStyle = ["#8a3210", "#a8481a", "#7a240c"][i % 3];
        ctx.beginPath();
        ctx.ellipse(x + 26 + i * 36, y + 62, 12, 28, 0, 0, 7);
        ctx.fill();
        ctx.fillRect(x + 24 + i * 36, y + 14, 4, 30);
      }
      ctx.fillStyle = "#d9d4c6";
      ctx.fillRect(x, y + 112, 484, 64);
    });
    front(2, "萬安大藥房", "#f5fbff", "#0f7a4a", ["#f8fcff", "#9fb8c4"], (x, y) => shelves(x, y, () => 180 + random() * 180));
    front(3, "豐收生果", "#1f7a3a", "#fff3a0", ["#fff0b8", "#b8742c"], (x, y) => {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 24; i++) {
        ctx.fillStyle = ["#e23a2a", "#f29a1f", "#8ac43a", "#f2d23a", "#c03a6a"][(Math.floor(i / 5) + row) % 5];
        ctx.beginPath();
        ctx.arc(x + 14 + i * 20, y + 92 + row * 30, 11, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = "#ff3a2a";
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(x + 50 + i * 96, y + 26, 18, Math.PI, 0);
        ctx.fill();
      }
    });
    front(4, "24 便利店", "#ff8a1f", "#ffffff", ["#ffffff", "#bcd0d4"], (x, y) => shelves(x, y, () => random() * 360));
    front(5, "周記金行", "#7a0c12", "#ffd96a", ["#fff0c0", "#c48a2a"], (x, y) => {
      ctx.fillStyle = "#8a1016";
      ctx.fillRect(x, y + 60, 484, 116);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = i % 3 ? "#ffd44a" : "#fff6c8";
        ctx.fillRect(x + 12 + random() * 460, y + 70 + random() * 64, 9, 5);
      }
    });
    front(6, "明仔波鞋", "#1a2a6c", "#ffffff", ["#eef4ff", "#8a98c0"], (x, y) => shelves(x, y, () => random() * 60, 3));
    const x = 0, y = 768;
    ctx.fillStyle = solid("#57534c");
    ctx.fillRect(x + 512, y, 512, 256);
    ctx.fillStyle = solid("#8a9092");
    ctx.fillRect(x + 530, y + 60, 300, 196);
    ctx.fillStyle = solid("#6c7274");
    for (let line = y + 60; line < 1024; line += 9) ctx.fillRect(x + 530, line, 300, 2);
    ctx.fillStyle = lit ? "#a0b890" : "#d5e4bd";
    ctx.fillRect(x + 860, y + 50, 120, 206);
    ctx.fillStyle = solid("#4a5458");
    for (let bar = 860; bar < 985; bar += 15) ctx.fillRect(bar, y + 50, 4, 206);
    ctx.fillStyle = solid("#b9ab8c");
    ctx.fillRect(x + 530, y + 10, 300, 40);
    ctx.fillStyle = solid("#3b5b86");
    ctx.fillText("陳氏大廈", x + 680, y + 31);
  });
  return { map: draw(false), glow: draw(true) };
}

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