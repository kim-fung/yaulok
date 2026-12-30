/**
 * Draws the street signs, each as two pictures: what it is painted, and the
 * light that its glass tubes give off. Tubes are drawn as masks, which are then
 * spread and tinted to find how much of their light falls on the paint around them.
 */
import { PLACES, seeded, type Place } from "../src/plan.ts";

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];
/** Light from the middle and the edge of a tube, where 1 is white paint in daylight, and the paint used for letters behind it. */
interface Hue { core: RGB; edge: RGB; paint: string }
const HUES = {
  red: { core: [5.4, 0.8, 0.28], edge: [2.7, 0.045, 0.03], paint: "#c8231c" }, amber: { core: [5.4, 2.8, 0.5], edge: [2.3, 0.68, 0.03], paint: "#d9a21f" }, jade: { core: [0.7, 4, 2], edge: [0.02, 1.5, 0.48], paint: "#1f8a5a" },
  blue: { core: [1.1, 2.8, 6.4], edge: [0.03, 0.42, 2.8], paint: "#2a62b4" }, pink: { core: [5.4, 1.2, 2.9], edge: [2.5, 0.05, 0.66], paint: "#d2508a" }, violet: { core: [3.2, 1.6, 6], edge: [0.9, 0.07, 2.6], paint: "#7a55b4" }, white: { core: [4.6, 4.6, 4.2], edge: [1.2, 1.25, 1.2], paint: "#e8e2d0" },
} satisfies Record<string, Hue>;
type HueName = keyof typeof HUES;
type Face = "brush" | "fat" | "bold" | "heavy" | "thin" | "round" | "antique" | "kai" | "script" | "narrow";

interface Line {
  text: string; face: Face; hue: HueName | Hue;
  /** Where its middle is and how tall its letters are, as shares of the sign's height. Sideways, a share of its width. */
  x?: number; y: number; size: number;
  /** Follow the edge of painted letters, run along single strokes, or have no tubes at all. */
  as?: "edge" | "single" | "paint";
  ink?: string;
  /** Extra space between letters, as a share of their size. */
  gap?: number;
  /** Letters whose tubes have failed. */
  dead?: number[];
}
interface Sign {
  back: string;
  field?: { hue: HueName; way: "up" | "across" | "slant"; from?: number; to?: number };
  /** Plastic with lamps behind it, or a painted board with lamps above. */
  lamps?: "behind" | "above";
  band?: { color: string; from: number; to: number };
  border?: { shape: "round" | "square" | "clip" | "step" | "key"; hues: (HueName | Hue)[] };
  lines: Line[];
  extra?: (art: Art) => void;
  /** The colour it throws on the street, and how strongly. */
  color: string; power: number;
}
interface Placed { kind: "wide" | "tall" | "shaped" | "landmark"; name: string; w: number; h: number; sign: Sign; outline?: [number, number][] }

const S = 3;
const D = 2.5;

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return { element, ctx: element.getContext("2d", { willReadFrequently: true })! };
}
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));
const encoded = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
const parse = (color: string): RGB => { const n = parseInt(color.slice(1), 16); return [LINEAR[n >> 16], LINEAR[(n >> 8) & 255], LINEAR[n & 255]]; };

/** Close to a true soft blur, from three running averages each way. */
function blur(source: Float32Array, w: number, h: number, sigma: number) {
  let from = source.slice(), to = new Float32Array(source.length);
  const r = Math.max(1, Math.round(Math.sqrt((sigma * sigma * 12) / 3 + 1) / 2 - 0.5)), n = r * 2 + 1;
  const run = (count: number, length: number, step: number, next: number) => {
    for (let line = 0; line < count; line++) {
      const start = line * next;
      let sum = 0;
      for (let i = -r; i < length; i++) {
        if (i + r < length) sum += from[start + (i + r) * step];
        if (i >= 0) to[start + i * step] = sum / n;
        if (i - r >= 0) sum -= from[start + (i - r) * step];
      }
    }
    [from, to] = [to, from];
  };
  for (let pass = 0; pass < 3; pass++) { run(h, w, 1, w); run(w, h, w, 1); }
  return from;
}

class Art {
  readonly random: () => number;
  /** What everything is painted, and which parts are letters that stand proud of the panel. */
  readonly paint: Ctx;
  readonly raised: Ctx;
  /** How strongly lamps light the paint, from behind or above. */
  readonly lit: Ctx;
  private tubes = new Map<Hue, Ctx>();
  readonly w: number;
  readonly h: number;
  readonly d: number;

  constructor(w: number, h: number, seed: number, d = D) {
    [this.w, this.h, this.d] = [w, h, d];
    this.random = seeded(seed);
    [this.paint, this.raised, this.lit] = [0, 0, 0].map(() => this.layer());
    this.lit.fillStyle = "#000";
    this.lit.fillRect(0, 0, w, h);
  }

  layer() {
    const { ctx } = canvas(Math.round(this.w * S), Math.round(this.h * S));
    ctx.scale(S, S);
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    return ctx;
  }

  mask(hue: Hue) {
    if (!this.tubes.has(hue)) this.tubes.set(hue, this.layer());
    return this.tubes.get(hue)!;
  }

  /** Glass that shows as grey when it is off, held just clear of the panel. */
  private glass(source: HTMLCanvasElement) {
    const tinted = (color: string) => {
      const ctx = this.layer();
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(source, 0, 0, this.w, this.h);
      return ctx.canvas;
    };
    this.paint.globalAlpha = 0.45;
    this.paint.drawImage(tinted("#0a0806"), 1.3, 2, this.w, this.h);
    this.paint.globalAlpha = 0.72;
    this.paint.drawImage(tinted("#cfcabd"), 0, 0, this.w, this.h);
    this.paint.globalAlpha = 1;
  }

  /** Adds tubes, with a few joints where one length of glass ends and the next begins. */
  private lay(source: Ctx, hue: Hue, joints: number, level = 1) {
    if (joints) {
      const { data, width } = source.getImageData(0, 0, source.canvas.width, source.canvas.height);
      const on: number[] = [];
      for (let i = 0; i < data.length / 4; i += 7) if (data[i * 4 + 3] > 200) on.push(i);
      for (let k = 0; k < joints && on.length; k++) {
        const at = on[Math.floor(this.random() * on.length)], x = (at % width) / S, y = Math.floor(at / width) / S;
        source.globalCompositeOperation = "destination-out";
        source.beginPath();
        source.arc(x, y, this.d * 0.72, 0, 7);
        source.fill();
        source.globalCompositeOperation = "source-over";
        this.paint.fillStyle = "#0b0a09";
        this.paint.beginPath();
        this.paint.arc(x, y, this.d * 0.85, 0, 7);
        this.paint.fill();
      }
    }
    this.glass(source.canvas);
    const mask = this.mask(hue);
    mask.globalAlpha = level;
    mask.drawImage(source.canvas, 0, 0, this.w, this.h);
    mask.globalAlpha = 1;
  }

  /** A bent tube that follows whatever path is drawn. */
  tube(hue: Hue, draw: (ctx: Ctx) => void, { joints = 0, dash = [] as number[], level = 1, thick = 1 } = {}) {
    const ctx = this.layer();
    ctx.lineWidth = this.d * thick;
    ctx.lineCap = "butt";
    ctx.setLineDash(dash);
    ctx.beginPath();
    draw(ctx);
    ctx.stroke();
    this.lay(ctx, hue, joints, level);
  }

  /** Clears tubes from behind something that stands in front of them. */
  private clear(shape: HTMLCanvasElement) {
    for (const mask of this.tubes.values()) {
      mask.globalCompositeOperation = "destination-out";
      mask.drawImage(shape, 0, 0, this.w, this.h);
      mask.globalCompositeOperation = "source-over";
    }
  }

  letter(text: string, x: number, y: number, size: number, { face, hue: given, as = "edge", ink }: Line, dead = false) {
    const hue = typeof given === "string" ? HUES[given] : given;
    const font = `${size}px "t-${face}"`;
    const slim = face === "kai" || face === "brush" || face === "antique" ? size * 0.05 : 0;
    const body = (color: string, grow: number, dx = 0, dy = 0) => {
      const ctx = this.layer();
      ctx.font = font;
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.fillText(text, x + dx, y + dy);
      if (slim + grow > 0) { ctx.lineWidth = slim + grow; ctx.strokeText(text, x + dx, y + dy); }
      return ctx;
    };
    const level = dead ? 0.02 : 0.86 + this.random() * 0.14;
    if (as === "single") {
      const ctx = body("#000", 0);
      return this.lay(ctx, hue, face === "thin" ? 3 : 1, level);
    }
    // Sheet metal about five centimetres deep, seen a little from above and to one side
    const deep = Math.max(1.6, size * 0.035);
    this.clear(body("#000", as === "edge" ? this.d * 2 : 0).canvas);
    this.paint.globalAlpha = 0.5;
    this.paint.drawImage(body("#050403", 1.5, deep * 1.5, deep * 1.9).canvas, 0, 0, this.w, this.h);
    this.paint.globalAlpha = 1;
    for (let step = deep; step > 0; step -= 0.5) this.paint.drawImage(body("#1c1512", 0, step * 0.7, step).canvas, 0, 0, this.w, this.h);
    const front = body(ink ?? hue.paint, 0);
    // Brushed on, so it is thinner towards one end
    front.globalCompositeOperation = "source-atop";
    const worn = front.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    worn.addColorStop(0, "rgba(255,240,210,0.14)");
    worn.addColorStop(1, "rgba(20,8,4,0.28)");
    front.fillStyle = worn;
    front.fillRect(0, 0, this.w, this.h);
    this.paint.drawImage(front.canvas, 0, 0, this.w, this.h);
    this.raised.drawImage(front.canvas, 0, 0, this.w, this.h);
    if (as === "paint") return;
    const edge = this.layer();
    edge.font = font;
    edge.lineWidth = this.d + slim;
    edge.strokeText(text, x, y);
    if (slim) {
      // Hollows out the thickened letter to leave only its outline
      edge.globalCompositeOperation = "destination-out";
      edge.lineWidth = Math.max(0.1, slim - this.d);
      edge.strokeText(text, x, y);
      edge.fillText(text, x, y);
    }
    this.lay(edge, hue, 4 + Math.floor(this.random() * 4), level);
  }

  line(line: Line) {
    const { text, face, x = 0.5, y, size, gap = 0, dead = [] } = line, { h, w } = this;
    const chinese = /[\u3400-\u9fff]/.test(text), px = size * h;
    if (!chinese) return this.letter(text, x * w, y * h, px, line);
    const step = px * (1 + gap), letters = [...text];
    letters.forEach((letter, i) => letter !== " " && this.letter(letter, x * w + (i - (letters.length - 1) / 2) * step, y * h + (face === "fat" ? px * 0.03 : 0), px, line, dead.includes(i)));
  }

  /** Letters one above another. */
  column(line: Line) {
    const { text, x = 0.5, y, size, gap = 0, dead = [] } = line, px = size * this.w, letters = [...text];
    letters.forEach((letter, i) => this.letter(letter, x * this.w, y * this.h + (i - (letters.length - 1) / 2) * px * (1 + gap), px, line, dead.includes(i)));
  }

  /** Paint, light, and how much of the light lands on the paint, worked out at full size and then made smaller. */
  finish() {
    const { w, h, d } = this, W = Math.round(w * S), H = Math.round(h * S);
    const read = (ctx: Ctx) => ctx.getImageData(0, 0, W, H).data;
    const paint = read(this.paint), raised = read(this.raised), lit = read(this.lit);
    const light = new Float32Array(W * H * 3), color = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) {
      color[i * 3 + k] = LINEAR[paint[i * 4 + k]];
      light[i * 3 + k] = color[i * 3 + k] * LINEAR[lit[i * 4 + k]] * 1.5;
    }
    for (const [{ core, edge }, ctx] of this.tubes) {
      const data = read(ctx), mask = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) mask[i] = data[i * 4 + 3] / 255;
      const inner = blur(mask, W, H, d * S * 0.34), near = blur(mask, W, H, d * S * 1.7), far = blur(mask, W, H, d * S * 6.5);
      for (let i = 0; i < W * H; i++) {
        const m = mask[i], t = Math.min(1, Math.max(0, (inner[i] - 0.6) / 0.26)), hot = t * t * (3 - 2 * t);
        const n = (near[i] / 0.235) * 0.17, f = far[i] / 0.061, wash = (n + (f / (1 + f * 0.22)) * 0.052) * (1 + 1.1 * (raised[i * 4 + 3] / 255));
        for (let k = 0; k < 3; k++) light[i * 3 + k] += edge[k] * m * (1 - hot * 0.5) + core[k] * hot * m * 0.85 + edge[k] * wash * (color[i * 3 + k] * 1.5 + 0.05) + edge[k] * near[i] * 0.09;
      }
    }
    const small = [color, light].map((full, which) => {
      const out = new ImageData(Math.round(w), Math.round(h));
      for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) sum += full[((y * S + b) * W + x * S + a) * 3 + k];
        // Light is kept at an eighth of its strength, to leave room for the hottest parts
        out.data[(y * out.width + x) * 4 + k] = encoded(sum / (S * S) / (which ? 8 : 1));
        out.data[(y * out.width + x) * 4 + 3] = 255;
      }
      return out;
    });
    return { paint: small[0], light: small[1] };
  }
}

/** The way round a sign, this far in from its edge. */
function edgePath(ctx: Ctx, shape: NonNullable<Sign["border"]>["shape"], w: number, h: number, inset: number) {
  const [a, b, c, d] = [inset, inset, w - inset, h - inset], r = Math.min(w, h) * 0.1;
  if (shape === "round") ctx.roundRect(a, b, c - a, d - b, Math.max(4, r * 1.3 - inset * 0.4));
  else if (shape === "square") ctx.rect(a, b, c - a, d - b);
  else if (shape === "clip") { ctx.moveTo(a + r, b); for (const [x, y] of [[c - r, b], [c, b + r], [c, d - r], [c - r, d], [a + r, d], [a, d - r], [a, b + r]]) ctx.lineTo(x, y); ctx.closePath(); }
  else if (shape === "step") { const s = r * 0.62; ctx.moveTo(a + s * 2, b); for (const [x, y] of [[c - s * 2, b], [c - s * 2, b + s], [c - s, b + s], [c - s, b + s * 2], [c, b + s * 2], [c, d - s * 2], [c - s, d - s * 2], [c - s, d - s], [c - s * 2, d - s], [c - s * 2, d], [a + s * 2, d], [a + s * 2, d - s], [a + s, d - s], [a + s, d - s * 2], [a, d - s * 2], [a, b + s * 2], [a + s, b + s * 2], [a + s, b + s], [a + s * 2, b + s]]) ctx.lineTo(x, y); ctx.closePath(); }
}

/** A run of square hooks, as round pawnshop signs. */
function hooks(ctx: Ctx, points: [number, number][], size: number) {
  let left = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[(i + 1) % points.length], long = Math.hypot(x1 - x0, y1 - y0);
    if (!long) continue;
    const [dx, dy] = [(x1 - x0) / long, (y1 - y0) / long];
    for (; left < long; left += size * 1.55) {
      const at = (along: number, out: number): [number, number] => [x0 + dx * (left + along * size) - dy * out * size, y0 + dy * (left + along * size) + dx * out * size];
      ctx.moveTo(...at(0, 0));
      for (const [a, o] of [[1.1, 0], [1.1, 0.95], [0.3, 0.95], [0.3, 0.45], [0.72, 0.45]]) ctx.lineTo(...at(a, o));
    }
    left -= long;
  }
}

function drawSign({ kind, w, h, sign, outline }: Placed, seed: number) {
  const art = new Art(w, h, seed), { paint: ctx, random, d } = art;
  ctx.fillStyle = sign.back;
  ctx.fillRect(0, 0, w, h);
  // Sheets of metal, each a slightly different shade
  const across = kind === "tall" ? 1 : Math.max(2, Math.round(w / 170)), down = kind === "tall" ? 4 : 2;
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    ctx.fillStyle = `rgba(${random() < 0.5 ? "255,240,220" : "0,0,0"},${random() * 0.07})`;
    ctx.fillRect((i * w) / across, (j * h) / down, w / across, h / down);
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    if (sign.lamps !== "behind") { ctx.fillRect((i * w) / across, (j * h) / down, w / across, 0.9); ctx.fillRect((i * w) / across, (j * h) / down, 0.9, h / down); }
    for (const [sx, sy] of [[7, 7], [w / across - 7, 7], [7, h / down - 7], [w / across - 7, h / down - 7]]) { ctx.beginPath(); ctx.arc((i * w) / across + sx, (j * h) / down + sy, 0.9, 0, 7); ctx.fill(); }
  }
  if (sign.band) { ctx.fillStyle = sign.band.color; ctx.fillRect(0, sign.band.from * h, w, (sign.band.to - sign.band.from) * h); }
  if (sign.lamps === "behind") {
    // The lamps inside show faintly as bands, and the light fades towards the ends
    const { lit } = art, tall = kind === "tall", count = tall ? 2 : 3, size = tall ? w : h;
    const bands = tall ? lit.createLinearGradient(0, 0, w, 0) : lit.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i <= count * 4; i++) { const v = Math.round(205 + 34 * Math.cos((i / 2) * Math.PI + Math.PI) - (i === 0 || i === count * 4 ? 70 : 0)); bands.addColorStop(i / (count * 4), `rgb(${v},${v},${Math.round(v * 0.95)})`); }
    lit.fillStyle = bands;
    lit.fillRect(0, 0, w, h);
    const ends = tall ? lit.createLinearGradient(0, 0, 0, h) : lit.createLinearGradient(0, 0, w, 0);
    for (const [at, dark] of [[0, 0.55], [0.06, 0.08], [0.33, 0], [0.335, 0.2], [0.345, 0], [0.665, 0], [0.67, 0.16], [0.68, 0], [0.94, 0.12], [1, 0.6]]) ends.addColorStop(at, `rgba(0,0,0,${dark})`);
    lit.fillStyle = ends;
    lit.fillRect(0, 0, w, h);
    // One lamp is on its way out
    if (random() < 0.5) { lit.fillStyle = "rgba(0,0,0,0.22)"; if (tall) lit.fillRect(0, h * 0.67, w, h * 0.33); else lit.fillRect(w * 0.67, size * 0.33, w * 0.33, size * 0.34); }
  }
  if (sign.lamps === "above") for (const at of [0.22, 0.5, 0.78]) {
    const pool = art.lit.createRadialGradient(at * w, -h * 0.05, 0, at * w, h * 0.2, h * 1.05);
    for (const [stop, a] of [[0, 1], [0.3, 0.6], [0.7, 0.18], [1, 0]]) pool.addColorStop(stop, `rgba(255,214,160,${a})`);
    art.lit.fillStyle = pool;
    art.lit.fillRect(0, 0, w, h);
  }
  if (sign.field) {
    const { hue, way, from = 0, to = 1 } = sign.field, gap = d * (way === "slant" ? 4.4 : 3.6), pad = d * 5;
    const tint = HUES[hue];
    for (let at = pad; at < (way === "up" ? w : way === "across" ? h : h + w) - pad; at += gap) {
      const level = 0.62 + random() * 0.18;
      if (way === "up") art.tube(tint, (c) => { c.moveTo(at, h * from + pad); c.lineTo(at, h * to - pad); }, { level, thick: 0.8 });
      else if (way === "across" && at > h * from + pad && at < h * to - pad) art.tube(tint, (c) => { c.moveTo(pad, at); c.lineTo(w - pad, at); }, { level, thick: 0.8 });
      else if (way === "slant") {
        const low = h * from + pad, high = h * to - pad, y0 = at + h * from, band = Math.floor(at / gap / 3) % 2;
        const a = Math.max(low, y0 - w + pad * 2), b = Math.min(high, y0);
        if (b > a) art.tube(band ? HUES.red : tint, (c) => { c.moveTo(pad + (y0 - b), b); c.lineTo(pad + (y0 - a), a); }, { level });
      }
    }
  }
  const placed = outline?.map(([x, y]) => [x * w, y * h] as [number, number]);
  sign.border?.hues.forEach((name, i) => {
    const hue = typeof name === "string" ? HUES[name] : name, { shape } = sign.border!, inset = d * (2.6 + i * 2.7);
    if (shape === "key") {
      const [a, b, c, e] = [inset, inset, w - inset, h - inset];
      art.tube(hue, (path) => hooks(path, [[a, b], [c, b], [c, e], [a, e]], d * 4.2), { thick: 0.85 });
      return;
    }
    // Several lengths of glass, which never quite meet, and now and then one that has gone
    const long = 80 + random() * 50, dash = random() < 0.3 ? [long, d * 1.2, long * 1.4, d * 1.2, long * 0.8, random() * long * 0.5] : [long, d * 1.1, long * 1.3, d * 1.3];
    art.tube(hue, (path) => { path.lineDashOffset = random() * 300; edgePath(path, shape, w, h, inset); }, { dash, level: 0.85 + random() * 0.15 });
  });
  sign.extra?.(art);
  for (const line of sign.lines) (kind === "tall" && /[\u3400-\u9fff]/.test(line.text) ? art.column(line) : art.line(line));

  // Years of weather: rust below the seams, soot from the street, and a rim that has lost its paint
  for (let i = 0; i < w * h * 0.0011; i++) {
    const x = random() * w, y = random() < 0.6 ? 0 : (Math.floor(random() * down) * h) / down, long = h * (0.06 + random() * 0.3), g = ctx.createLinearGradient(0, y, 0, y + long);
    g.addColorStop(0, `rgba(${random() < 0.3 ? "80,42,18" : "18,15,12"},${0.1 + random() * 0.16})`);
    g.addColorStop(1, "rgba(18,15,12,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1 + random() * 5, long);
  }
  ctx.strokeStyle = "rgba(8,7,6,0.55)";
  ctx.lineWidth = d * 1.6;
  if (placed) { ctx.beginPath(); placed.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); } else ctx.strokeRect(0, 0, w, h);
  return art.finish();
}

const WIDE: [name: string, ratio: number, sign: Sign][] = [
  ["金鳳酒家", 2.6, { back: "#34372a", border: { shape: "round", hues: ["pink", "jade"] }, color: "#ff5a3a", power: 0.5, lines: [{ text: "金鳳酒家", face: "bold", hue: "red", y: 0.37, size: 0.42, gap: 0.12 }, { text: "海鮮小菜", face: "kai", hue: "amber", y: 0.76, size: 0.22, gap: 0.35 }] }],
  ["翠華庭", 2.45, { back: "#14203c", field: { hue: "blue", way: "up" }, border: { shape: "round", hues: ["amber"] }, color: "#4a78ff", power: 0.5, lines: [{ text: "翠華庭", face: "fat", hue: "red", y: 0.5, size: 0.52, gap: 0.12 }] }],
  ["海苑火鍋", 3, {
    back: "#10283c", border: { shape: "clip", hues: ["blue"] }, color: "#5ab8ff", power: 0.45, lines: [{ text: "海苑火鍋", face: "thin", hue: "blue", y: 0.43, size: 0.46, gap: 0.14, as: "single" }],
    extra: (art) => art.tube(HUES.white, (c) => { c.moveTo(art.w * 0.12, art.h * 0.8); for (let i = 1; i <= 80; i++) c.lineTo(art.w * (0.12 + i * 0.0095), art.h * (0.8 + Math.sin(i * 0.62) * 0.035)); }, { joints: 3 }),
  }],
  ["永泰金行", 2.8, { back: "#571413", lamps: "above", color: "#ffcf90", power: 0.25, lines: [{ text: "永泰金行", face: "antique", hue: "amber", y: 0.42, size: 0.5, gap: 0.1, as: "paint", ink: "#e0b548" }, { text: "WING TAI JEWELLERS", face: "narrow", hue: "amber", y: 0.82, size: 0.17, as: "paint", ink: "#d8b45a" }] }],
  ["樂聲歌廳", 2.2, { back: "#221433", field: { hue: "violet", way: "across", from: 0.62 }, border: { shape: "step", hues: ["pink", "blue"] }, color: "#ff5ab4", power: 0.5, lines: [{ text: "樂聲歌廳", face: "bold", hue: "pink", y: 0.37, size: 0.38, gap: 0.12 }, { text: "Karaoke", face: "script", hue: "amber", y: 0.78, size: 0.27, as: "single" }] }],
  ["旺記雲吞麵", 3.4, { back: "#f0c22c", lamps: "behind", band: { color: "#b01a14", from: 0.74, to: 1 }, color: "#ffd35a", power: 0.24, lines: [{ text: "旺記雲吞麵", face: "heavy", hue: "red", y: 0.4, size: 0.54, gap: 0.04, as: "paint", ink: "#b01a14" }, { text: "即叫即做 通宵營業", face: "kai", hue: "white", y: 0.87, size: 0.17, gap: 0.12, as: "paint", ink: "#fbe9b0" }] }],
  ["星河影樓", 1.8, { back: "#1e2c2a", border: { shape: "square", hues: ["jade", "jade"] }, color: "#6affa8", power: 0.42, lines: [{ text: "STARLIGHT", face: "narrow", hue: "white", y: 0.27, size: 0.2 }, { text: "星河影樓", face: "kai", hue: "red", y: 0.6, size: 0.36, gap: 0.08 }] }],
  ["富景冰室", 2.6, { back: "#e6e0c8", lamps: "behind", color: "#f6f2d8", power: 0.22, lines: [{ text: "富景冰室", face: "fat", hue: "jade", y: 0.4, size: 0.5, gap: 0.12, as: "paint", ink: "#14603a" }, { text: "奶茶 常餐 菠蘿油", face: "kai", hue: "amber", y: 0.83, size: 0.18, gap: 0.12, as: "paint", ink: "#b5541a" }] }],
  ["大發大押", 2.7, { back: "#3a1512", border: { shape: "key", hues: ["jade"] }, color: "#5aff9a", power: 0.48, lines: [{ text: "大發大押", face: "bold", hue: "amber", y: 0.5, size: 0.46, gap: 0.1 }] }],
  ["新都酒店", 3.3, {
    back: "#1d2136", border: { shape: "round", hues: ["violet"] }, color: "#b48aff", power: 0.45, lines: [{ text: "新都酒店", face: "thin", hue: "white", x: 0.4, y: 0.4, size: 0.44, gap: 0.12, as: "single" }, { text: "HOTEL", face: "narrow", hue: "pink", x: 0.4, y: 0.8, size: 0.24 }],
    extra: (art) => { for (const at of [0.76, 0.82, 0.88]) art.tube(HUES.red, (c) => { c.moveTo(art.w * at, art.h * 0.26); c.lineTo(art.w * (at + 0.05), art.h * 0.5); c.lineTo(art.w * at, art.h * 0.74); }, { thick: 1.3 }); },
  }],
  ["永興茶樓", 2.5, { back: "#2c1a18", border: { shape: "clip", hues: ["red", "amber"] }, color: "#4affa0", power: 0.38, lines: [{ text: "永興茶樓", face: "kai", hue: "jade", y: 0.5, size: 0.48, gap: 0.08, dead: [2] }] }],
  ["快達電訊", 2.9, { back: "#dfe6ea", lamps: "behind", band: { color: "#1c4a9a", from: 0, to: 0.3 }, color: "#e2ecff", power: 0.22, lines: [{ text: "快達電訊", face: "round", hue: "blue", y: 0.65, size: 0.5, gap: 0.08, as: "paint", ink: "#c22018" }, { text: "PHONE REPAIRS", face: "narrow", hue: "white", y: 0.16, size: 0.19, as: "paint", ink: "#f2f4f6" }] }],
  ["金碧夜總會", 2.9, { back: "#3b0f1c", field: { hue: "pink", way: "up" }, border: { shape: "round", hues: ["amber", "red"] }, color: "#ff6a8a", power: 0.5, lines: [{ text: "金碧夜總會", face: "bold", hue: "amber", y: 0.5, size: 0.4, gap: 0.06 }] }],
  ["德記藤器", 2.6, { back: "#b9ae90", lamps: "above", color: "#ffdca8", power: 0.2, lines: [{ text: "德記藤器", face: "brush", hue: "red", y: 0.42, size: 0.5, gap: 0.08, as: "paint", ink: "#7a1a14" }, { text: "TAK KEE RATTAN", face: "narrow", hue: "red", y: 0.82, size: 0.16, as: "paint", ink: "#2c3a34" }] }],
];

const TALL: [name: string, sign: Sign][] = [
  ["燒臘飯店", { back: "#3c100e", border: { shape: "round", hues: ["amber", "red"] }, color: "#ff5a3a", power: 0.45, lines: [{ text: "燒臘飯店", face: "bold", hue: "red", y: 0.5, size: 0.66, gap: 0.24 }] }],
  ["跌打醫館", { back: "#e4dcc2", lamps: "behind", band: { color: "#a81a14", from: 0, to: 0.17 }, color: "#fff0d0", power: 0.2, lines: [{ text: "跌打醫館", face: "kai", hue: "white", y: 0.585, size: 0.72, gap: 0.08, as: "paint", ink: "#191512" }, { text: "祖傳", face: "round", hue: "white", y: 0.087, size: 0.34, gap: 0, as: "paint", ink: "#f6e4b8" }] }],
  ["涼茶", {
    back: "#14301f", border: { shape: "round", hues: ["amber"] }, color: "#6aff8a", power: 0.42, lines: [{ text: "涼茶", face: "kai", hue: "jade", y: 0.4, size: 0.74, gap: 0.16 }],
    extra: (art) => { const [x, y] = [art.w / 2, art.h * 0.82]; for (const turn of [-1, 0, 1]) art.tube(HUES.jade, (c) => { const [tx, ty] = [x + turn * art.w * 0.26, y - art.h * (0.1 - Math.abs(turn) * 0.035)]; c.moveTo(x, y + 30); c.quadraticCurveTo(x + turn * 40 - 24, (y + ty) / 2, tx, ty); c.quadraticCurveTo(x + turn * 40 + 24, (y + ty) / 2, x, y + 30); }); },
  }],
  ["珠寶玉器", { back: "#2c1512", border: { shape: "step", hues: ["red", "amber"] }, color: "#ffc85a", power: 0.45, lines: [{ text: "珠寶玉器", face: "fat", hue: "amber", y: 0.5, size: 0.6, gap: 0.26 }] }],
  ["藥房", {
    back: "#176040", lamps: "behind", color: "#7affc0", power: 0.22, lines: [{ text: "藥房", face: "heavy", hue: "white", y: 0.62, size: 0.76, gap: 0.12, as: "paint", ink: "#f0f2e6" }],
    extra: ({ paint, w, h }) => { paint.fillStyle = "#f0f2e6"; paint.fillRect(w * 0.41, h * 0.09, w * 0.18, h * 0.16); paint.fillRect(w * 0.18, h * 0.147, w * 0.64, h * 0.046); },
  }],
  ["粥麵", { back: "#343b40", border: { shape: "clip", hues: ["blue", "blue"] }, color: "#ffb05a", power: 0.42, lines: [{ text: "粥麵", face: "bold", hue: "amber", y: 0.38, size: 0.72, gap: 0.14, ink: "#c4571c" }, { text: "小食", face: "thin", hue: "red", y: 0.8, size: 0.46, gap: 0.1, as: "single" }] }],
  ["理髮", { back: "#1c2030", field: { hue: "blue", way: "slant" }, border: { shape: "square", hues: ["white"] }, color: "#8aa0ff", power: 0.42, lines: [{ text: "理髮", face: "heavy", hue: "white", y: 0.5, size: 0.7, gap: 0.3 }] }],
  ["眼鏡", {
    back: "#1d3238", border: { shape: "round", hues: ["white"] }, color: "#8adcff", power: 0.4, lines: [{ text: "眼鏡", face: "thin", hue: "blue", y: 0.6, size: 0.72, gap: 0.16, as: "single" }],
    extra: (art) => { const y = art.h * 0.18, r = art.w * 0.17; art.tube(HUES.white, (c) => { for (const s of [-1, 1]) { c.moveTo(art.w / 2 + s * art.w * 0.2 + r, y); c.arc(art.w / 2 + s * art.w * 0.2, y, r, 0, 7); } c.moveTo(art.w * 0.46, y - 6); c.quadraticCurveTo(art.w / 2, y - 16, art.w * 0.54, y - 6); }, { joints: 2, thick: 1.2 }); },
  }],
  ["電器行", { back: "#12234a", field: { hue: "blue", way: "across" }, border: { shape: "square", hues: ["amber"] }, color: "#5a86ff", power: 0.45, lines: [{ text: "電器行", face: "fat", hue: "red", y: 0.5, size: 0.66, gap: 0.34, ink: "#e8e2d0" }] }],
  ["蛇羹", { back: "#23261f", border: { shape: "round", hues: ["jade"] }, color: "#ff5a5a", power: 0.4, lines: [{ text: "蛇羹", face: "bold", hue: "red", y: 0.38, size: 0.76, gap: 0.16, dead: [] }, { text: "補身", face: "kai", hue: "amber", y: 0.8, size: 0.5, gap: 0.06 }] }],
  ["餅店", { back: "#f0d9c8", lamps: "behind", band: { color: "#c2506a", from: 0.82, to: 1 }, color: "#ffe0d0", power: 0.2, lines: [{ text: "餅店", face: "fat", hue: "pink", y: 0.4, size: 0.8, gap: 0.12, as: "paint", ink: "#7c2c1a" }, { text: "新鮮", face: "round", hue: "white", y: 0.91, size: 0.3, gap: 0, as: "paint", ink: "#fff0e4" }] }],
  ["旅館", {
    back: "#2c1828", border: { shape: "clip", hues: ["pink"] }, color: "#ff7ac0", power: 0.42, lines: [{ text: "旅館", face: "bold", hue: "pink", y: 0.35, size: 0.74, gap: 0.16 }],
    extra: (art) => { const { w, h } = art; for (const grow of [0, 9]) art.tube(HUES.amber, (c) => { const [a, b] = [w * 0.3 + grow, w * 0.7 - grow]; c.moveTo(a, h * 0.66 + grow); c.lineTo(b, h * 0.66 + grow); c.lineTo(b, h * 0.8); c.lineTo(w * 0.84 - grow * 1.6, h * 0.8 + grow * 0.3); c.lineTo(w / 2, h * 0.92 - grow * 0.8); c.lineTo(w * 0.16 + grow * 1.6, h * 0.8 + grow * 0.3); c.lineTo(a, h * 0.8); c.closePath(); }); },
  }],
];

const ring = (n: number, at: (t: number) => [number, number]) => Array.from({ length: n }, (_, i) => at(i / n));
const loop = (points: [number, number][], shrink: number) => (c: Ctx) => {
  const [mx, my] = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
  points.forEach(([x, y], i) => { const long = Math.hypot(x - mx, y - my), k = 1 - shrink / long; if (i) c.lineTo(mx + (x - mx) * k, my + (y - my) * k); else c.moveTo(mx + (x - mx) * k, my + (y - my) * k); });
  c.closePath();
};
/** The bat above a coin that means a pawnshop, and three others. */
const PAWN: [number, number][] = [
  [0.5, 0], [0.62, 0.045], [0.78, 0.035], [0.98, 0.0], [0.955, 0.12], [0.98, 0.24], [0.9, 0.33], [0.78, 0.385], [0.7, 0.425],
  ...ring(26, (t) => { const a = -0.92 + t * (Math.PI * 2 - 1.3); return [0.5 + Math.cos(a) * 0.4, 0.705 + Math.sin(a) * 0.288] as [number, number]; }),
  [0.3, 0.425], [0.22, 0.385], [0.1, 0.33], [0.02, 0.24], [0.045, 0.12], [0.02, 0.0], [0.22, 0.035], [0.38, 0.045],
];
const DISC = ring(40, (t) => [0.5 + Math.cos(t * Math.PI * 2) * 0.495, 0.5 + Math.sin(t * Math.PI * 2) * 0.495]);
const BOWL: [number, number][] = [[0.02, 0.42], [0.16, 0.4], [0.2, 0.16], [0.32, 0.03], [0.5, 0.0], [0.68, 0.03], [0.8, 0.16], [0.84, 0.4], [0.98, 0.42], [0.96, 0.56], [0.9, 0.7], [0.8, 0.82], [0.68, 0.9], [0.68, 0.99], [0.32, 0.99], [0.32, 0.9], [0.2, 0.82], [0.1, 0.7], [0.04, 0.56]];
const FISH: [number, number][] = [
  ...ring(24, (t) => { const a = Math.PI * 0.86 - t * Math.PI * 1.72; return [0.4 - Math.cos(a) * -0.385, 0.5 - Math.sin(a) * 0.46] as [number, number]; }).map(([x, y]) => [0.8 - x, y] as [number, number]),
  [0.84, 0.86], [0.985, 0.99], [0.93, 0.5], [0.985, 0.01], [0.84, 0.14],
];
const px = (points: [number, number][], { w, h }: Art) => points.map(([x, y]) => [x * w, y * h] as [number, number]);
const SHAPED: [name: string, ratio: number, outline: [number, number][], sign: Sign][] = [
  ["押", 0.74, PAWN, {
    back: "#3a1210", color: "#4aff9a", power: 0.5, lines: [{ text: "大發", face: "bold", hue: "red", y: 0.195, size: 0.17, gap: 0.12 }, { text: "押", face: "fat", hue: "amber", y: 0.7, size: 0.33 }],
    extra: (art) => { const inside = (points: [number, number][], k: number) => { const mx = points.reduce((s, p) => s + p[0], 0) / points.length, my = points.reduce((s, p) => s + p[1], 0) / points.length; return points.map(([x, y]) => [mx + (x - mx) * k, my + (y - my) * k] as [number, number]); };
      const all = px(PAWN, art), bat = [...all.slice(0, 9), ...all.slice(35)];
      art.tube(HUES.jade, (c) => { inside(bat, 0.93).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }, { dash: [58, 3, 90, 3] });
      art.tube(HUES.jade, (c) => { c.ellipse(art.w / 2, art.h * 0.705, art.w * 0.365, art.h * 0.262, 0, 0, 7); }, { dash: [70, 3, 110, 3] });
      art.tube(HUES.jade, (c) => hooks(c, ring(60, (t) => [art.w * (0.5 + Math.cos(t * Math.PI * 2) * 0.325), art.h * (0.705 + Math.sin(t * Math.PI * 2) * 0.233)]), 10), { thick: 0.85 }); },
  }],
  ["麵", 1.08, BOWL, {
    back: "#2e1512", color: "#ffb45a", power: 0.48, lines: [{ text: "麵", face: "bold", hue: "red", y: 0.665, size: 0.32 }],
    extra: (art) => { const { w, h } = art, at = (x: number, y: number): [number, number] => [x * w, y * h];
      for (const grow of [0, 0.028]) art.tube(HUES.amber, (c) => { c.moveTo(...at(0.06 + grow, 0.45 + grow)); c.lineTo(...at(0.94 - grow, 0.45 + grow)); c.bezierCurveTo(...at(0.93 - grow, 0.68), ...at(0.8 - grow, 0.83 - grow), ...at(0.65, 0.88 - grow)); c.lineTo(...at(0.35, 0.88 - grow)); c.bezierCurveTo(...at(0.2 + grow, 0.83 - grow), ...at(0.07 + grow, 0.68), ...at(0.06 + grow, 0.45 + grow)); }, { dash: [120, 3, 90, 3] });
      art.tube(HUES.amber, (c) => { c.moveTo(...at(0.36, 0.94)); c.lineTo(...at(0.64, 0.94)); });
      for (const x of [0.34, 0.5, 0.66]) art.tube(HUES.white, (c) => { c.moveTo(...at(x, 0.38)); c.bezierCurveTo(...at(x - 0.09, 0.3), ...at(x + 0.09, 0.2), ...at(x, 0.09 + Math.abs(x - 0.5) * 0.4)); }, { joints: 1, thick: 1.15 }); },
  }],
  ["福", 1, DISC, {
    back: "#46100f", color: "#ff7a3a", power: 0.5, lines: [{ text: "福", face: "bold", hue: "red", y: 0.5, size: 0.42 }],
    extra: (art) => { const [x, y, r] = [art.w / 2, art.h / 2, art.w / 2];
      for (const [k, hue] of [[0.93, "red"], [0.62, "amber"]] as const) art.tube(HUES[hue], (c) => c.arc(x, y, r * k, 0, 7), { dash: [96, 3, 130, 3] });
      for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; art.tube(i % 3 ? HUES.amber : HUES.red, (c) => { c.moveTo(x + Math.cos(a) * r * 0.67, y + Math.sin(a) * r * 0.67); c.lineTo(x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88); }, { level: 0.75 + art.random() * 0.25 }); } },
  }],
  ["魚", 1.62, FISH, {
    back: "#12303a", color: "#5ae0ff", power: 0.46, lines: [{ text: "海鮮", face: "kai", hue: "red", x: 0.46, y: 0.52, size: 0.42, gap: 0.04 }],
    extra: (art) => { const { w, h } = art; art.tube(HUES.blue, loop(px(FISH, art), 13), { dash: [90, 3, 120, 3] });
      art.tube(HUES.amber, (c) => c.arc(w * 0.13, h * 0.42, 9, 0, 7)); art.tube(HUES.jade, (c) => { c.arc(w * 0.1, h * 0.5, w * 0.105, -0.9, 0.9); });
      for (const y of [0.34, 0.5, 0.66]) art.tube(HUES.jade, (c) => { c.moveTo(w * 0.8, h * y); c.lineTo(w * 0.91, h * (y * 1.5 - 0.25)); }); },
  }],
];

/** A tube of any colour, such as the one a landmark is marked with. */
function hueOf(color: string): Hue {
  const c = parse(color), most = Math.max(...c), pure = c.map((v) => (v / most) ** 1.7) as RGB;
  return { core: pure.map((v, k) => 0.6 + v * (k === 1 ? 3.6 : 4.8)) as RGB, edge: pure.map((v, k) => 0.03 + v * (k === 1 ? 1.6 : 2.5)) as RGB, paint: color };
}
const landmarks = (places: Place[]) => places.flatMap((place) => place.landmarks).map(({ zh, name, color }, i): Placed => {
  const hue = hueOf(color), face = (["bold", "fat", "bold", "kai", "fat", "bold", "kai", "fat"] as const)[i % 8], letters = [...zh].length;
  const shape = (["round", "clip", "step", "round", "square", "clip", "round", "step"] as const)[i % 8], partner = (["amber", "blue", "pink", "amber", "red", "red", "pink", "jade"] as const)[i % 8];
  return {
    kind: "landmark", name: zh, w: 678, h: 254, sign: {
      back: ["#2b2422", "#22292b", "#251e2c", "#33140f", "#1c2a22", "#33180f", "#1a2c2e", "#1a2434"][i % 8], border: { shape, hues: [partner, hue] }, color, power: 0.3,
      lines: [{ text: zh, face, hue, y: 0.41, size: letters > 3 ? 0.5 : 0.56, gap: letters > 3 ? 0.06 : 0.2 }, { text: name.toUpperCase(), face: "narrow", hue: "white", y: 0.81, size: 0.19, as: "single" }],
    },
  };
});

/** Draws signs and packs them into one pair of pictures, with a list of where each one is. The Island's landmarks have a smaller pair to themselves. */
export async function signs(sheet?: "signs-island") {
  for (const name of ["brush", "fat", "bold", "heavy", "thin", "round", "antique", "kai", "script", "narrow"] satisfies Face[]) document.fonts.add(await new FontFace(`t-${name}`, `url(/tools/source/fonts/${name}.ttf)`).load());
  const all: Placed[] = sheet ? landmarks([PLACES.island]) : [
    ...TALL.map(([name, sign]): Placed => ({ kind: "tall", name, w: 188, h: 752, sign })), ...SHAPED.map(([name, ratio, outline, sign]): Placed => ({ kind: "shaped", name, w: 440, h: Math.round(440 / ratio), sign, outline })),
    ...landmarks([PLACES.kowloon, PLACES.hills]), ...WIDE.map(([name, ratio, sign]): Placed => { const h = Math.min(254, Math.floor(678 / ratio)); return { kind: "wide", name, w: Math.round(h * ratio), h, sign }; }),
  ];
  const [W, H] = sheet ? [2048, 1024] : [4096, 2048], GAP = 4;
  const paint = canvas(W, H), light = canvas(W, H);
  light.ctx.fillRect(0, 0, W, H);
  const list: { kind: string; name: string; at: number[]; ratio: number; color: string; power: number; outline?: number[][]; sheet?: string }[] = [];
  let x = 0, y = 0, row = 0;
  all.forEach((placed, n) => {
    const { kind, name, w, h, sign, outline } = placed;
    if (x + w > W) { x = 0; y += row + GAP; row = 0; }
    if (y + h > H) throw new Error(`No room for ${name}`);
    const made = drawSign(placed, 100 + n);
    // The edges are repeated in the gaps, so that signs don't bleed into each other when they are small
    for (const [atlas, image] of [[paint, made.paint], [light, made.light]] as const) for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [0, 0]]) atlas.ctx.putImageData(image, x + dx, y + dy);
    list.push({ kind, name, at: [x / W, 1 - (y + h) / H, w / W, h / H].map((v) => Math.round(v * 1e5) / 1e5), ratio: Math.round((w / h) * 1000) / 1000, color: sign.color, power: sign.power, ...(outline && { outline: outline.map((p) => p.map((v) => Math.round(v * 1000) / 1000)) }), ...(sheet && { sheet }) });
    x += w + GAP;
    row = Math.max(row, h);
  });
  return { paint: paint.element, light: light.element, list };
}
