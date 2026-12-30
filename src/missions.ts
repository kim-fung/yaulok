/** Short jobs with one goal each, worth up to three stars. */
import type { PlaceId } from "./plan.ts";
import type { Shift, Time, Weather } from "./shift.ts";
import type { Options, Sim, SimEvent } from "./sim.ts";

export const STAR_PAY = 80;

type Goal =
  /** Drop everyone off, with as many seconds left as possible. */
  | "rush"
  /** The same, but what counts is how much soup is left. */
  | "soup"
  /** Fill every seat, with as many seconds left as possible. */
  | "fill"
  /** Drop off as many people as possible. */
  | "carry"
  /** Answer as many shouts as possible in time. */
  | "shouts"
  | "combo";

export interface Mission {
  id: string;
  name: string;
  zh: string;
  place: PlaceId;
  time: Time;
  weather: Weather;
  seed: number;
  seconds: number;
  goal: Goal;
  brief: string;
  /** What each star takes, in seconds left, percent of soup, people or moves. */
  stars: [number, number, number];
  options?: Pick<Options, "from" | "aboard" | "quiet" | "anywhere" | "wind" | "rivals">;
}

export const MISSIONS: Mission[] = [
  {
    id: "soup", name: "Soup run", zh: "老火湯", place: "kowloon", time: "dusk", weather: "clear", seed: 11, seconds: 90, goal: "soup", stars: [20, 60, 90],
    brief: "A pot of soup from the Dai Pai Dong has to reach the Cinema. Bumps spill it, and so does going over 50.",
    options: { from: 6, aboard: [[2, 1]], quiet: true },
  },
  {
    id: "ferry", name: "Last ferry", zh: "尾班船", place: "kowloon", time: "night", weather: "mist", seed: 12, seconds: 75, goal: "rush", stars: [0, 15, 25],
    brief: "Four people have to catch the last ferry, and three more want the Temple on the way. Drop them all off before it sails.",
    options: { from: 0, aboard: [[3, 3], [7, 4]], quiet: true },
  },
  {
    id: "full", name: "Pack them in", zh: "爆滿", place: "kowloon", time: "dusk", weather: "rain", seed: 13, seconds: 120, goal: "fill", stars: [0, 20, 40],
    brief: "The other minibuses have broken down. Fill all 16 seats before time runs out.",
    options: { rivals: 0 },
  },
  {
    id: "shouts", name: "All ears", zh: "街口有落", place: "kowloon", time: "night", weather: "clear", seed: 14, seconds: 150, goal: "shouts", stars: [5, 10, 15],
    brief: "Nobody tonight has a landmark. They'll shout, and you have ten seconds to stop. Only quick stops count.",
    options: { anywhere: true },
  },
  {
    id: "combo", name: "Showing off", zh: "威威", place: "kowloon", time: "night", weather: "rain", seed: 15, seconds: 180, goal: "combo", stars: [5, 8, 12],
    brief: "Ah Kit says you can't keep a combo going. Neat stops, quick drop-offs, near misses and full buses all count.",
  },
  {
    id: "typhoon", name: "Typhoon signal", zh: "八號風球", place: "kowloon", time: "night", weather: "storm", seed: 16, seconds: 150, goal: "carry", stars: [7, 12, 17],
    brief: "Signal No. 8 is up and everyone wants to get home. The road is slippery and the wind will push you about.",
    options: { wind: 7 },
  },
  {
    id: "doctor", name: "Dr Lam overslept", zh: "林醫生遲到", place: "hills", time: "dawn", weather: "mist", seed: 17, seconds: 100, goal: "rush", stars: [0, 12, 22],
    brief: "Her shift is about to start, and she's still at the Walled Village. The Hospital is at the other end of the tunnel.",
    options: { from: 6, aboard: [[1, 1]], quiet: true },
  },
  {
    id: "record", name: "Uncle Shing's record", zh: "成叔嘅紀錄", place: "hills", time: "night", weather: "clear", seed: 18, seconds: 90, goal: "rush", stars: [0, 12, 20],
    brief: "In 1978 he drove from the station to the Terminus faster than anyone since. He's sitting right behind you.",
    options: { from: 0, aboard: [[7, 1]], quiet: true },
  },
];

export const mission = (id: string) => MISSIONS.find((m) => m.id === id)!;
export const missionShift = ({ id, seed, place, time, weather }: Mission): Shift => ({ seed, place, time, weather, mission: id });

const AIMS: Record<Goal, [first: (n: number) => string, more: (n: number) => string]> = {
  rush: [() => "Drop everyone off in time", (n) => `${n} seconds to spare`],
  fill: [() => "Fill every seat in time", (n) => `${n} seconds to spare`],
  soup: [(n) => `Arrive with ${n}% of the soup`, (n) => `${n}% of the soup`],
  carry: [(n) => `Drop off ${n} people`, (n) => `${n} people`],
  shouts: [(n) => `Answer ${n} shouts in time`, (n) => `${n} shouts`],
  combo: [(n) => `Reach a combo of ${n}`, (n) => `A combo of ${n}`],
};
/** What each star takes, in words. */
export const aims = ({ goal, stars }: Mission) => stars.map((n, i) => AIMS[goal][i ? 1 : 0](n));

/** Keeps score during a mission. */
export class Attempt {
  readonly mission: Mission;
  soup = 100;
  private count = 0;
  private best = 0;
  /** Set once the goal is reached or can't be. */
  over = false;
  private reached = false;
  private left = 0;

  constructor(of: Mission) {
    this.mission = of;
  }

  hear(event: SimEvent) {
    const { goal } = this.mission;
    if (event.type === "crash") this.soup -= 30;
    else if (event.type === "scrape") this.soup -= 6;
    else if (event.type === "full" && goal === "fill") this.reached = true;
    else if (event.type === "combo") this.best = Math.max(this.best, event.count);
    else if (event.type === "alighted" && (goal === "carry" || (goal === "shouts" && event.rider.left! > 0))) this.count++;
  }

  step(sim: Sim, dt: number) {
    if (this.over) return;
    const { goal, stars } = this.mission;
    this.left = sim.left;
    if (sim.speed > 50 / 3.6) this.soup -= 9 * dt;
    this.soup = Math.max(0, this.soup);
    if ((goal === "rush" || goal === "soup") && !sim.riders.length) this.reached = true;
    this.over = sim.finished || this.reached || (goal === "soup" && this.soup < stars[0]) || (!["rush", "soup", "fill"].includes(goal) && this.score >= stars[2]);
  }

  /** In the same unit as the stars. */
  get score() {
    const { goal } = this.mission;
    if (goal === "soup") return Math.round(this.soup);
    if (goal === "rush" || goal === "fill") return Math.floor(this.left);
    return goal === "combo" ? this.best : this.count;
  }

  get stars() {
    const { goal, stars } = this.mission;
    if ((goal === "rush" || goal === "soup" || goal === "fill") && !this.reached) return 0;
    return stars.filter((n) => this.score >= n).length;
  }

  /** For the board that usually shows takings. */
  progress(sim: Sim): [label: string, value: string] {
    const { goal, stars } = this.mission;
    if (goal === "soup") return ["Soup left", `${Math.round(this.soup)}%`];
    if (goal === "rush") return ["Still aboard", String(sim.riders.length)];
    if (goal === "fill") return ["Empty seats", String(16 - sim.riders.length)];
    const next = stars.find((n) => n > this.score) ?? stars[2];
    return [{ carry: "Dropped off", shouts: "In time", combo: "Best combo" }[goal], `${this.score} of ${next}`];
  }

  /** How it went, in a few words. */
  get summary() {
    const { goal } = this.mission, { score } = this;
    const seconds = `${score} ${score === 1 ? "second" : "seconds"} to spare`;
    if (goal === "soup") return this.reached ? `${score}% of the soup made it.` : this.soup < this.mission.stars[0] ? "The soup is all over the floor." : "The soup arrived too late. It never arrived, in fact.";
    if (goal === "rush") return this.reached ? `Everyone made it, with ${seconds}.` : "Not everyone made it in time.";
    if (goal === "fill") return this.reached ? `Not a seat left, with ${seconds}.` : "There were still empty seats.";
    if (goal === "carry") return `${score} ${score === 1 ? "person" : "people"} got home.`;
    if (goal === "shouts") return `${score} ${score === 1 ? "shout" : "shouts"} answered in time.`;
    return `Your best combo was ${score}.`;
  }
}
