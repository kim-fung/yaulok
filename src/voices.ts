/** Recorded shouts. The files are made with `npm run voices`, and the game falls back to the device's voice without them. */
import type { Place } from "./plan.ts";

/** What each recording says, by the start of its file name. */
export const lineFor = (place?: string, dest?: number) => (place === undefined || dest === undefined ? "kerb" : `${place}-${dest}`);

export class Voices {
  private files?: Promise<string[]>;
  private sounds = new Map<string, AudioBuffer>();
  private asked = new Set<string>();

  /** Fetches the shouts for a place, ready for when they are needed. */
  async load(ctx: AudioContext, place: Place) {
    this.files ??= fetch("voices/list.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const lines = [lineFor(), ...place.landmarks.map((_, i) => lineFor(place.id, i))];
    for (const file of await this.files) {
      if (this.asked.has(file) || !lines.includes(file.slice(0, file.lastIndexOf("-")))) continue;
      this.asked.add(file);
      fetch(`voices/${file}.wav`).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data))
        .then((sound) => this.sounds.set(file, sound), () => this.asked.delete(file));
    }
  }

  /** One of the recordings of a line. The same passenger always has the same voice. */
  find(line: string, id: number) {
    const takes = [...this.sounds.keys()].filter((file) => file.slice(0, file.lastIndexOf("-")) === line).sort();
    return takes.length ? this.sounds.get(takes[id % takes.length]) : undefined;
  }
}
