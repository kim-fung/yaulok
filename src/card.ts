/** The picture people can share after a shift. */
export interface Result { zh: string; rank: string; takings: string; lines: [label: string, value: string][]; heading: string }

const WIDTH = 1080, HEIGHT = 1350;
const FONT = `system-ui, "Segoe UI", sans-serif`;
const HK = `"Microsoft JhengHei", "PingFang HK", "Noto Sans HK", "Noto Sans TC", sans-serif`;
export const ADDRESS = "kim-fung.github.io/yaulok";

/** Copies the street as it is on the screen. This has to happen straight after it is drawn, or browsers hand back an empty picture. */
export function snapshot(view: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = 860;
  const size = Math.max(WIDTH / view.width, canvas.height / view.height);
  const width = view.width * size, height = view.height * size;
  canvas.getContext("2d")!.drawImage(view, (WIDTH - width) / 2, (canvas.height - height) / 2, width, height);
  return canvas;
}

export function drawCard(street: HTMLCanvasElement, { zh, rank, takings, lines, heading }: Result) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const write = (text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left", most = WIDTH - 120) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y, most);
  };
  ctx.fillStyle = "#1d1a26";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.drawImage(street, 0, 0);
  const shade = ctx.createLinearGradient(0, 0, 0, 330);
  shade.addColorStop(0, "rgb(14 10 26 / 0.88)");
  shade.addColorStop(1, "rgb(14 10 26 / 0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, WIDTH, 330);
  write("有落", 60, 152, `900 118px ${HK}`, "#fff6df");
  write("Yau Lok!", 320, 146, `800 74px ${FONT}`, "#ffd54a");
  write(heading, 62, 218, `600 36px ${FONT}`, "#fff6df");

  ctx.fillStyle = "#fbf7ea";
  ctx.fillRect(0, 790, WIDTH, HEIGHT - 790);
  ctx.fillStyle = "#c4161c";
  ctx.fillRect(0, 790, WIDTH, 16);
  write(zh, 60, 912, `900 80px ${HK}`, "#c4161c", "left", 480);
  write(rank, 60, 968, `700 40px ${FONT}`, "#1b3fa0", "left", 520);
  write(takings, WIDTH - 60, 958, `800 136px ${FONT}`, "#1d1a26", "right", 440);
  lines.forEach(([label, value], i) => {
    const y = 1056 + i * 66;
    ctx.fillStyle = "rgb(29 26 38 / 0.2)";
    ctx.fillRect(60, y - 48, WIDTH - 120, 2);
    write(label, 60, y, `500 36px ${FONT}`, "#5d586a");
    write(value, WIDTH - 60, y, `700 38px ${FONT}`, "#1d1a26", "right");
  });
  ctx.fillStyle = "#1d1a26";
  ctx.fillRect(0, HEIGHT - 84, WIDTH, 84);
  write(`Play at ${ADDRESS}`, WIDTH / 2, HEIGHT - 30, `600 34px ${FONT}`, "#fff6df", "center");
  return canvas;
}

/** Opens the phone's share menu, or saves the picture where there isn't one. */
export async function share(canvas: HTMLCanvasElement, text: string): Promise<"shared" | "saved" | "cancelled"> {
  const blob = await new Promise<Blob>((done, failed) => canvas.toBlob((b) => (b ? done(b) : failed(new Error("No picture"))), "image/png"));
  const file = new File([blob], "yau-lok.png", { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "cancelled";
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return "saved";
}
