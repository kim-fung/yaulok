/** What a new driver is told on their first shift: one thing at a time, for as long as it takes. */
import { HALF, the } from "./plan.ts";
import type { Input, Sim } from "./sim.ts";

export interface Lesson { text: string; /** Which driving button to point out. */ pad?: "go" | "brake" }

const STOPPED = 1.3;
/** How far ahead to start braking, allowing for a moment to react. */
const braking = (speed: number) => 5 + speed * 0.5 + speed ** 2 / 24;

export class Lessons {
  private step: "go" | "stop" | "ride" = "go";
  private touch: boolean;
  private first?: number;
  private missed = false;
  /** The people being pulled in for, and whether the bus stopped short of them. */
  private near?: { id: number; short: boolean };
  private pushing = 0;
  private stuck = false;

  constructor(touch: boolean) {
    this.touch = touch;
  }

  /** What to say now, or nothing once the first passengers have been dropped off. */
  watch(sim: Sim, input: Input, dt: number): Lesson | undefined {
    const { bus, speed } = sim;
    if (sim.carried) return;
    if (this.step === "go" && speed > 3) this.step = "stop";
    if (this.step !== "ride" && sim.riders.length && !sim.doors) this.step = "ride";

    this.pushing = input.throttle && speed < 0.8 ? this.pushing + dt : Math.max(0, this.pushing - dt);
    if (this.pushing > 1.4) this.stuck = true;
    if (bus.forward < -1.5 || speed > 3) this.stuck = false;
    if (this.stuck) return { text: `Stuck? Hold ${this.brake} to go backwards.`, pad: "brake" };

    if (this.step === "go") return { text: this.touch ? "Hold Go to drive. Steer with ◀ and ▶." : "Hold W to drive. Steer with A and D. The arrow keys work too.", pad: "go" };
    return this.step === "stop" ? this.stop(sim) : this.ride(sim);
  }

  private get brake() { return this.touch ? "Brake" : "S"; }

  private stop(sim: Sim): Lesson {
    const { bus, speed } = sim;
    if (sim.doors) return { text: "Stay still while they get on." };
    const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
    const waiting = sim.groups.filter((g) => g.people.length).map(({ id, spot }) => {
      const dx = spot.x - bus.x, dz = spot.z - bus.z;
      // Only people on this side of the street can be stopped for
      const out = -(dx * spot.nx + dz * spot.nz), ours = out > -1 && out < HALF && fx * spot.nz - fz * spot.nx > 0.7;
      return { id, spot, ours, away: Math.hypot(dx, dz), ahead: dx * fx + dz * fz };
    }).sort((p, q) => p.away - q.away);
    this.first ??= waiting[0]?.id;
    const near = waiting.find((g) => g.ours && g.ahead > -6 && g.away < 40);
    if (near?.id !== this.near?.id) this.near = undefined;
    if (near && near.ahead < braking(speed)) this.near ??= { id: near.id, short: false };
    if (near && this.near) {
      // Stays the same while someone creeps forward, instead of changing its mind with the speed
      const beside = sim.beside(near.spot);
      if (beside) this.near.short = false;
      else if (speed <= STOPPED) this.near.short = true;
      return this.near.short
        ? { text: "Nearly. Move up beside them, close to the kerb." }
        : { text: `Hold ${this.brake} and stop right beside them.`, pad: "brake" };
    }
    if (!waiting.some((g) => g.id === this.first && g.ahead > -6)) this.missed = true;
    if (!this.missed) return { text: "People are waving on the left. Pull in beside them." };
    return { text: "Pull in beside anyone waving. The dots on the map show where they are." };
  }

  private ride(sim: Sim): Lesson {
    const { stops, landmarks } = sim.place;
    const [near] = sim.wanted().map((count, i) => ({ count, i, away: Math.hypot(stops[i].x - sim.bus.x, stops[i].z - sim.bus.z) }))
      .filter(({ count }) => count).sort((a, b) => a.away - b.away);
    if (!near) return { text: "They'll shout when they want to get off. Then stop by any kerb." };
    if (near.away < 30) return { text: "Stop in the lit bay to let them off.", pad: sim.speed > STOPPED && near.away < braking(sim.speed) + 4 ? "brake" : undefined };
    return { text: `They want ${the(landmarks[near.i].name)}. Follow its label.` };
  }
}
