import { DIRS, clamp, isStreet, kerb, leftOf, roadBeside, stops, streetX, streetZ, wrap, COLS, ROWS, type Spot } from "./plan.ts";
import { SEATS, type Input, type Sim } from "./sim.ts";
import { CARS, greenAt } from "./traffic.ts";

interface Waypoint { x: number; z: number; /** Fastest speed to arrive at. */ pace: number; light?: [i: number, j: number, dir: number]; dir: number }

export interface Style { pace: number; corner: number; lights: boolean }
export const STEADY: Style = { pace: 13, corner: 7.5, lights: true };

/** Drives the bus by itself, for the title screen and for testing the difficulty. */
export class Driver {
  private route: Waypoint[] = [];
  private target?: Spot;
  private stuck = 0;
  private still = 0;
  private reverse = 0;
  private style: Style;

  constructor(style = STEADY) {
    this.style = style;
  }

  drive(sim: Sim, dt: number): Input {
    const { bus } = sim;
    if (this.reverse > 0) {
      this.reverse -= dt;
      if (this.reverse <= 0) this.target = undefined;
      return { throttle: 0, brake: this.reverse > 2 ? 0 : 1, steer: this.reverse > 1.2 ? 0.6 : 0, drift: false };
    }
    if (sim.speed < 3 && sim.busy) {
      this.stuck = 0;
      return { throttle: 0, brake: sim.speed > 0.2 ? 1 : 0, steer: 0, drift: false };
    }
    const wanted = this.choose(sim);
    if (wanted && wanted !== this.target) {
      this.target = wanted;
      this.plan(sim, wanted);
    }
    const next = this.route[0];
    if (!next) {
      this.target = undefined;
      return { throttle: 0.4, brake: 0, steer: 0, drift: false };
    }
    const dx = next.x - bus.x, dz = next.z - bus.z;
    const distance = Math.hypot(dx, dz);
    const d = DIRS[next.dir];
    const past = dx * d.x + dz * d.z < 0;
    const last = this.route.length === 1;
    if (last ? past && distance > 7 : distance < 4 || (past && distance < 16)) this.route.shift();
    if (last && !this.route.length) this.target = undefined;

    let pace = this.style.pace;
    let total = distance;
    let from: Waypoint = next;
    for (const point of this.route) {
      if (point !== next) total += Math.hypot(point.x - from.x, point.z - from.z);
      from = point;
      pace = Math.min(pace, Math.sqrt(point.pace ** 2 + 2 * 7 * Math.max(0, total - 1)));
      if (this.style.lights && point.light && !greenAt(...point.light, sim.time)) {
        const room = total - 2;
        if (room > 0 && room > sim.speed ** 2 / 34 - 2) pace = Math.min(pace, Math.sqrt(2 * 6 * room));
      }
      if (total > 60) break;
    }
    if (last && distance < 5) pace = 0;
    pace = Math.min(pace, this.clear(sim));
    if (sim.riders.some((r) => r.left !== undefined) && kerb(bus.x, bus.z).distance < 4.4) pace = 0;
    const steer = clamp(wrap(Math.atan2(dx, dz) - bus.heading) * 2.4, -1, 1);
    if (Math.abs(steer) > 0.9) pace = Math.min(pace, 6);

    this.stuck = sim.speed < 0.6 && (pace > 2 || last) ? this.stuck + dt : 0;
    // Longer than any red light, so someone must be waiting for us to move
    this.still = sim.speed < 0.6 ? this.still + dt : 0;
    if (this.stuck > 2.5 || this.still > 9) {
      this.stuck = this.still = 0;
      this.reverse = 2.2;
    }
    const error = pace - bus.forward;
    return { throttle: clamp(error * 0.6, 0, 1), brake: error < -0.6 ? clamp(-error * 0.3, 0.2, 1) : 0, steer, drift: false };
  }

  /** The place worth most for how far away it is. */
  private choose(sim: Sim) {
    const { bus } = sim;
    let best: Spot | undefined, top = 0;
    const consider = (spot: Spot, value: number) => {
      const away = Math.abs(spot.x - bus.x) + Math.abs(spot.z - bus.z);
      const score = (value * (spot === this.target ? 1.6 : 1)) / (away + 45);
      if (score > top) [best, top] = [spot, score];
    };
    sim.wanted().forEach((count, i) => count && consider(stops[i], count * 26));
    const seats = SEATS - sim.riders.length;
    if (seats) for (const { spot, people, patience } of sim.groups) {
      const away = Math.abs(spot.x - bus.x) + Math.abs(spot.z - bus.z);
      if (patience * 9 > away) consider(spot, Math.min(seats, people.length) * 15);
    }
    return best;
  }

  private plan(sim: Sim, spot: Spot) {
    const { bus } = sim;
    const dir = ((Math.round(bus.heading / (Math.PI / 2)) % 4) + 4) % 4;
    const d = DIRS[dir];
    // The next junction ahead, counting the one we are in until we are past its middle
    const nextAlong = (value: number, step: number, street: (n: number) => number, count: number) => {
      for (let n = step > 0 ? 0 : count - 1; n >= 0 && n < count; n += step) if ((street(n) - value) * step > -2) return n;
      return step > 0 ? count - 1 : 0;
    };
    const near = (value: number, street: (n: number) => number, count: number) =>
      Array.from({ length: count }, (_, n) => n).reduce((a, n) => (Math.abs(street(n) - value) < Math.abs(street(a) - value) ? n : a), 0);
    const i = d.x ? nextAlong(bus.x, d.x, streetX, COLS) : near(bus.x, streetX, COLS);
    const j = d.z ? nextAlong(bus.z, d.z, streetZ, ROWS) : near(bus.z, streetZ, ROWS);

    const road = roadBeside(spot);
    const goal = { i: road.i + DIRS[road.dir].x, j: road.j + DIRS[road.dir].z, dir: road.dir };
    const end: Waypoint = { x: spot.x + spot.nx * 1.7, z: spot.z + spot.nz * 1.7, pace: 0, dir: road.dir };
    const ahead = (end.x - bus.x) * d.x + (end.z - bus.z) * d.z;
    if (goal.i === i && goal.j === j && goal.dir === dir && ahead > 5) {
      this.route = [end];
      return;
    }
    type State = { i: number; j: number; dir: number; from?: State };
    const seen = new Set<string>();
    const open: State[] = [{ i, j, dir }];
    let found: State | undefined;
    while (open.length && !found) {
      const at = open.shift()!;
      for (const turn of [0, 1, 3]) {
        const next = (at.dir + turn) % 4;
        const state: State = { i: at.i + DIRS[next].x, j: at.j + DIRS[next].z, dir: next, from: at };
        const key = `${state.i},${state.j},${next}`;
        if (!isStreet(state.i, state.j) || seen.has(key)) continue;
        seen.add(key);
        if (state.i === goal.i && state.j === goal.j && next === goal.dir) {
          found = state;
          break;
        }
        open.push(state);
      }
    }
    const states: State[] = [];
    for (let s = found; s; s = s.from) states.unshift(s);
    this.route = [];
    states.forEach((state, n) => {
      const after = states[n + 1];
      if (!after) return;
      const point = (way: number, along: number, pace: number, light = false): Waypoint => ({
        x: streetX(state.i) + DIRS[way].x * along + leftOf(way).x * 5,
        z: streetZ(state.j) + DIRS[way].z * along + leftOf(way).z * 5,
        pace, dir: way, light: light ? [state.i, state.j, way] : undefined,
      });
      const pace = after.dir === state.dir ? Infinity : this.style.corner;
      const right = (after.dir - state.dir + 4) % 4 === 3;
      this.route.push(point(state.dir, right ? -5 : -10, pace, true), point(after.dir, 10, pace));
    });
    this.route.push(end);
    // Skips a way into a junction that we have already passed
    const [first] = this.route;
    if ((first.x - bus.x) * d.x + (first.z - bus.z) * d.z < 0) this.route.shift();
  }

  /** How fast it is safe to go behind whatever is in front. */
  private clear({ bus, traffic, speed }: Sim) {
    const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
    let pace = Infinity;
    for (const car of traffic.cars) {
      const dx = car.x - bus.x, dz = car.z - bus.z;
      const along = dx * fx + dz * fz;
      if (along < 0 || along > 8 + speed * 1.8 || Math.abs(dx * fz - dz * fx) > 2.3) continue;
      pace = Math.min(pace, Math.max(0, (along - 3.4 - CARS[car.kind].length / 2 - 1.5) * 1.2));
    }
    return pace;
  }
}
