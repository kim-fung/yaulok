import { DIRS } from "./plan.ts";
import { tramLine } from "./traffic.ts";
import type { Sim } from "./sim.ts";
import { HK_FONT } from "./textures.ts";

const MARGIN = 16;

/** The street map, with north at the top. */
export class StreetMap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  /** How wide it is on the page, as asking every time would make the browser lay the page out again. */
  private wide = 0;
  private due = 0;
  private tracks?: { x: number; z: number }[];

  constructor(canvas: HTMLCanvasElement, resized: () => void) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    new ResizeObserver(([{ contentRect }]) => {
      this.wide = Math.round(contentRect.width);
      this.due = 0;
      resized();
    }).observe(canvas);
  }

  draw(sim: Sim, time: number) {
    const { canvas, ctx, wide } = this;
    // Things move so slowly across it that 20 times a second looks the same as 60
    if (canvas.dataset.place === sim.place.id && time >= this.due - 0.05 && time < this.due) return;
    this.due = time + 0.0499;
    const { edge: EDGE, landmarks, stops, roads, xs, zs, tunnel, id } = sim.place;
    const WIDTH = EDGE.maxX - EDGE.minX + MARGIN * 2, HEIGHT = EDGE.maxZ - EDGE.minZ + MARGIN * 2;
    if (canvas.dataset.place !== id) {
      canvas.dataset.place = id;
      canvas.width = 0;
      canvas.style.aspectRatio = `${WIDTH} / ${HEIGHT}`;
    }
    const width = Math.round(wide * Math.min(devicePixelRatio, 2));
    if (!width) return;
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round((width * HEIGHT) / WIDTH);
    }
    const scale = width / WIDTH;
    // Keeps symbols readable when the map is small
    const unit = Math.max(1, 1.02 / (wide / WIDTH) * 0.62);
    ctx.setTransform(scale, 0, 0, scale, (MARGIN - EDGE.minX) * scale, (MARGIN - EDGE.minZ) * scale);
    ctx.fillStyle = "#191524";
    ctx.fillRect(EDGE.minX - MARGIN, EDGE.minZ - MARGIN, WIDTH, HEIGHT);
    ctx.fillStyle = "#17344e";
    if (id === "kowloon") ctx.fillRect(EDGE.minX - MARGIN, EDGE.maxZ + 4, WIDTH, MARGIN);
    else if (id === "island") ctx.fillRect(EDGE.minX - MARGIN, EDGE.minZ - MARGIN, WIDTH, MARGIN - 4);
    else {
      ctx.beginPath();
      ctx.ellipse(205, -262, 150, 118, 0, 0, 7);
      ctx.fill();
    }
    ctx.strokeStyle = "#57506b";
    ctx.lineWidth = Math.max(13, 7 * unit);
    ctx.lineCap = "square";
    ctx.beginPath();
    for (const { i, j, dir } of roads) {
      ctx.moveTo(xs[i], zs[j]);
      ctx.lineTo(xs[i + DIRS[dir].x], zs[j + DIRS[dir].z]);
    }
    ctx.stroke();
    if (sim.place.trams) {
      ctx.strokeStyle = "#3fae7c";
      ctx.lineWidth = 3 * unit;
      ctx.beginPath();
      for (const { x, z } of (this.tracks ??= tramLine(sim.place))) ctx.lineTo(x, z);
      ctx.closePath();
      ctx.stroke();
    }
    if (tunnel) {
      ctx.strokeStyle = "#191524";
      ctx.lineWidth = 4 * unit;
      ctx.setLineDash([6 * unit, 7 * unit]);
      ctx.beginPath();
      ctx.moveTo(tunnel.x, tunnel.from);
      ctx.lineTo(tunnel.x, tunnel.to);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const { spot, dest, people, regular } of sim.groups) {
      if (!people.length) continue;
      ctx.fillStyle = dest === undefined ? "#ffffff" : landmarks[dest].color;
      ctx.beginPath();
      ctx.arc(spot.x + spot.nx * 3, spot.z + spot.nz * 3, (2.6 + people.length * 0.55) * unit, 0, 7);
      ctx.fill();
      if (!regular) continue;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2.5 * unit;
      ctx.beginPath();
      ctx.arc(spot.x + spot.nx * 3, spot.z + spot.nz * 3, (7 + Math.sin(time * 5) * 1.5) * unit, 0, 7);
      ctx.stroke();
    }
    const wanted = sim.wanted();
    landmarks.forEach(({ mark, color }, i) => {
      const x = stops[i].x - stops[i].nx * 10, z = stops[i].z - stops[i].nz * (mark === "船" || mark === "輪" ? -8 : 10);
      const size = (wanted[i] ? 16 : 13) * unit;
      ctx.fillStyle = wanted[i] ? color : "#2b2538";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6 * unit;
      ctx.beginPath();
      ctx.roundRect(x - size, z - size, size * 2, size * 2, 4 * unit);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = wanted[i] ? "#15101f" : color;
      ctx.font = `bold ${size * 1.45}px ${HK_FONT}`;
      ctx.fillText(mark, x, z + size * 0.08);
      if (!wanted[i]) return;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x + size, z - size, 7.5 * unit, 0, 7);
      ctx.fill();
      ctx.fillStyle = "#15101f";
      ctx.font = `bold ${10.5 * unit}px system-ui, sans-serif`;
      ctx.fillText(String(wanted[i]), x + size, z - size + 0.6);
    });
    if (sim.police && !sim.police.caught) {
      const { x, z } = sim.police.spot;
      ctx.fillStyle = Math.sin(time * 9) > 0 ? "#4a8aff" : "#ff4a4a";
      ctx.beginPath();
      ctx.arc(x, z, 6.5 * unit, 0, 7);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = `bold ${9 * unit}px system-ui, sans-serif`;
      ctx.fillText("P", x, z + 0.5);
    }
    ctx.save();
    ctx.translate(sim.bus.x, sim.bus.z);
    ctx.rotate(Math.PI - sim.bus.heading);
    ctx.beginPath();
    ctx.moveTo(0, -11 * unit);
    ctx.lineTo(7.5 * unit, 8 * unit);
    ctx.lineTo(0, 4.5 * unit);
    ctx.lineTo(-7.5 * unit, 8 * unit);
    ctx.closePath();
    ctx.fillStyle = "#e8262c";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.4 * unit;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}

const SEGMENTS = [0b1110111, 0b0100100, 0b1011101, 0b1101101, 0b0101110, 0b1101011, 0b1111011, 0b0100101, 0b1111111, 0b1101111];
/** Each segment as x, y, width and height. */
const SHAPES = [[8, 0, 34, 8], [0, 7, 8, 32], [42, 7, 8, 32], [8, 37, 34, 8], [0, 43, 8, 32], [42, 43, 8, 32], [8, 74, 34, 8]];
const ORDER = [0, 1, 2, 3, 4, 5, 6];

/** The red speed display that minibuses carry for their passengers to see. */
export function drawSpeed(canvas: HTMLCanvasElement, kmh: number) {
  const showing = String(Math.round(kmh));
  if (canvas.dataset.showing === showing) return;
  canvas.dataset.showing = showing;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const digits = showing.padStart(3, " ");
  [...digits].forEach((digit, i) => {
    const on = digit === " " ? 0 : SEGMENTS[Number(digit)];
    for (const n of ORDER) {
      const [x, y, w, h] = SHAPES[n];
      const lit = on & (1 << n);
      ctx.fillStyle = lit ? "#ff3b2c" : "#2c0d0c";
      ctx.shadowColor = "#ff2a1a";
      ctx.shadowBlur = lit ? 9 : 0;
      ctx.fillRect(12 + i * 70 + x, 7 + y, w, h);
    }
  });
}
