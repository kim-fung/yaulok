/** Chatter from the other drivers. What they say about police, crowds and rivals is true. */
import { the } from "./plan.ts";
import type { Sim } from "./sim.ts";

const GOSSIP = [
  "Who took my thermos? It has my name on it.",
  "Ah Wing's reversing again. Everyone stay back.",
  "Anyone want half a pineapple bun? It's only a day old.",
  "My passenger just paid in coins. All of it. In tiny coins.",
  "Horse number four tonight. Trust me. Don't trust me.",
  "I've got a man here with a fish tank. Full.",
  "The tea lady says you all owe her money.",
  "Somebody left a wig on seat nine. It's a nice one.",
  "My wife says I shout too much. I SAID I DON'T.",
  "If you hear a rattle, turn the radio up. Fixed.",
];
const STORM = ["Roads like soup tonight. Leave more room.", "Rain's coming in my window, and the window's shut."];
const MIST = ["Can't see my own mirrors in this.", "Is that a hill or a bus? It's a bus."];

const near = (sim: Sim, at: { x: number; z: number }) => {
  const { stops, landmarks } = sim.place;
  const best = stops.reduce((a, s, i) => (Math.hypot(s.x - at.x, s.z - at.z) < Math.hypot(stops[a].x - at.x, stops[a].z - at.z) ? i : a), 0);
  return the(landmarks[best].name);
};

export class Radio {
  private next = 16;
  private told = new Set<unknown>();
  private random: () => number;

  constructor(random = Math.random) {
    this.random = random;
  }

  /** Something to say now, if anyone is talking. */
  listen(sim: Sim): string | undefined {
    if (sim.left < 14) return;
    if (sim.police && !sim.police.caught && !this.told.has(sim.police)) {
      this.told.add(sim.police);
      this.next = sim.time + 16;
      return `Police near ${near(sim, sim.police.spot)}. Slow down!`;
    }
    if (sim.time < this.next) return;
    this.next = sim.time + 17 + this.random() * 9;
    const crowd = sim.groups.filter((g) => g.people.length > 4 && !this.told.has(g) && !g.regular)
      .sort((a, b) => b.people.length - a.people.length)[0];
    if (crowd && this.random() < 0.6) {
      this.told.add(crowd);
      return `Big crowd waiting near ${near(sim, crowd.spot)}. ${crowd.people.length} of them.`;
    }
    const lines = [...GOSSIP, ...(sim.weather === "storm" ? STORM : []), ...(sim.weather === "mist" ? MIST : [])].filter((line) => !this.told.has(line));
    if (!lines.length) return;
    const line = lines[Math.floor(this.random() * lines.length)];
    this.told.add(line);
    return line;
  }
}
