/** A page for recording passengers' shouts, opened with `npm run voices`. */
import { PLACES } from "../src/plan.ts";
import { lineFor } from "../src/voices.ts";

const RATE = 24000;
const LONGEST = 4;
const lines = [
  { id: lineFor(), zh: "街口有落，唔該！", note: "Anyone who wants off at the next kerb" },
  ...Object.values(PLACES).flatMap((place) => place.landmarks.map(({ zh, name }, i) => ({ id: lineFor(place.id, i), zh: `${zh}有落，唔該！`, note: `${name}, ${place.name}` }))),
];
const list = document.getElementById("lines")!, status = document.getElementById("status")!, who = document.getElementById("who") as HTMLInputElement;
let files: string[] = await fetch("/voices/list.json").then((r) => r.json()).catch(() => []);
const speaker = () => who.value.toLowerCase().replace(/[^a-z0-9]/g, "") || "me";
const tell = (text: string) => { status.textContent = text; };

/** Trims the silence, evens out the volume and makes a file that every browser can play. */
async function tidy(recorded: Blob) {
  const ctx = new OfflineAudioContext(1, RATE, RATE);
  const whole = await ctx.decodeAudioData(await recorded.arrayBuffer());
  const mixed = new Float32Array(whole.length);
  for (let c = 0; c < whole.numberOfChannels; c++) whole.getChannelData(c).forEach((v, i) => { mixed[i] += v / whole.numberOfChannels; });
  const step = RATE / 100, loud: number[] = [];
  for (let i = 0; i + step <= mixed.length; i += step) loud.push(Math.sqrt(mixed.subarray(i, i + step).reduce((sum, v) => sum + v * v, 0) / step));
  const most = Math.max(...loud);
  if (!(most > 0.004)) throw new Error("That was silent. Check the microphone and try again.");
  const heard = (v: number) => v > most * 0.08;
  const from = Math.max(0, loud.findIndex(heard) - 4) * step, to = Math.min(loud.length, loud.findLastIndex(heard) + 12) * step;
  const voice = mixed.subarray(from, Math.min(to, from + RATE * LONGEST));
  const peak = voice.reduce((top, v) => Math.max(top, Math.abs(v)), 0), fade = RATE / 100;
  const out = new DataView(new ArrayBuffer(44 + voice.length * 2));
  const text = (at: number, word: string) => [...word].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + voice.length * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, voice.length * 2, true);
  voice.forEach((v, i) => out.setInt16(44 + i * 2, (v / peak) * 0.9 * Math.min(1, i / fade, (voice.length - i) / fade) * 32767, true));
  return out.buffer;
}

async function save(line: string, recorded: Blob) {
  try {
    const answer = await fetch(`/voices/${line}-${speaker()}`, { method: "POST", body: await tidy(recorded) });
    if (!answer.ok) throw new Error("It couldn't be saved.");
    files = await answer.json();
    tell("Saved. Press Play to check it.");
  } catch (error) {
    tell(error instanceof Error && error.name === "Error" ? error.message : "That file couldn't be read as sound.");
  }
  draw();
}

let recorder: MediaRecorder | undefined, recording = "";
async function record(line: string) {
  if (recorder) return recorder.stop();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } });
    const parts: Blob[] = [];
    recorder = new MediaRecorder(stream);
    recording = line;
    recorder.ondataavailable = ({ data }) => parts.push(data);
    recorder.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      const type = recorder?.mimeType;
      recorder = undefined;
      recording = "";
      void save(line, new Blob(parts, { type }));
    };
    recorder.start();
    tell("Recording. Press Stop when you're done.");
    draw();
  } catch {
    recorder = undefined;
    tell("The browser can't use a microphone. Allow it in the address bar, or choose a sound file instead.");
  }
}

function draw() {
  const name = speaker(), focused = (document.activeElement as HTMLElement | null)?.dataset.record;
  list.replaceChildren(...lines.map(({ id, zh, note }) => {
    const item = document.createElement("li"), takes = files.filter((f) => f.slice(0, f.lastIndexOf("-")) === id), mine = takes.includes(`${id}-${name}`);
    item.innerHTML = `<p><b lang="zh-HK">${zh}</b><small>${note}. ${takes.length ? `Recorded by ${takes.map((f) => f.slice(f.lastIndexOf("-") + 1)).join(", ")}` : "Not recorded yet"}</small></p>
      <button data-record="${id}" class="${recording === id ? "on" : ""}" ${recording && recording !== id ? "disabled" : ""}>${recording === id ? "Stop" : mine ? "Record again" : "Record"}</button>
      <button data-play ${mine ? "" : "disabled"}>Play</button><label class="file">Choose file<input type="file" accept="audio/*,video/mp4" /></label>`;
    item.querySelector<HTMLElement>("[data-record]")!.onclick = () => void record(id);
    item.querySelector<HTMLElement>("[data-play]")!.onclick = () => void new Audio(`/voices/${id}-${name}.wav?${Date.now()}`).play();
    item.querySelector("input")!.onchange = ({ target }) => { const file = (target as HTMLInputElement).files?.[0]; if (file) void save(id, file); };
    return item;
  }));
  if (focused) list.querySelector<HTMLElement>(`[data-record="${focused}"]`)?.focus();
}
who.oninput = draw;
draw();
