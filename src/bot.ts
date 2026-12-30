import { DIRS, clamp, leftOf, wrap, type Spot } from "./plan.ts";
import { SEATS, type Input, type Sim } from "./sim.ts";
import { CARS, greenAt } from "./traffic.ts";

interface Waypoint { x: number; z: number; /** Fastest speed to arrive at. */ pace: number; light?: [i: number, j: number, dir: number]; dir: number }

export interface Style { pace: number; corner: number; lights: boolean; /** Puts regulars before everyone else. */ friendly?: boolean; /** Keeps clear of kerbs, and lets crossing traffic go first. */ careful?: boolean }
export const STEADY: Style = { pace: 13, corner: 7.5, lights: true };
/** For the title screen, where a crash would look silly. */
export const CAREFUL: Style = { ...STEADY, careful: true };

/** Drives the bus by itself, for the title screen and for testing the difficulty. */
export class Driver {
  private route: Waypoint[] = [];
  private target?: Spot;
  private stuck = 0;
  private still = 0;
  private reverse = 0;
  /** How long it has been letting others go first. */
  private waited = 0;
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

    let pace = this.style.pace * (sim.place.isFast(bus.x, bus.z) ? 1.6 : 1);
    let total = distance;
    let from: Waypoint = next;
    for (const point of this.route) {
      if (point !== next) total += Math.hypot(point.x - from.x, point.z - from.z);
      from = point;
      pace = Math.min(pace, Math.sqrt(point.pace ** 2 + 2 * 7 * Math.max(0, total - 1)));
      if (this.style.lights && point.light && !greenAt(sim.place, ...point.light, sim.time)) {
        const room = total - 2;
        if (room > 0 && room > sim.speed ** 2 / 34 - 2) pace = Math.min(pace, Math.sqrt(2 * 6 * room));
      }
      if (total > 90) break;
    }
    if (last && distance < 5) pace = 0;
    pace = Math.min(pace, this.clear(sim, dt));
    if (sim.riders.some((r) => r.left !== undefined) && sim.place.kerb(bus.x, bus.z).distance < 4.4) pace = 0;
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
    const friend = sim.riders.find((r) => r.regular)?.dest;
    sim.wanted().forEach((count, i) => count && consider(sim.place.stops[i], count * 26 + (this.style.friendly && friend === i ? 200 : 0)));
    const seats = SEATS - sim.riders.length;
    if (seats) for (const { spot, people, patience, regular } of sim.groups) {
      const away = Math.abs(spot.x - bus.x) + Math.abs(spot.z - bus.z);
      if (patience * 9 > away) consider(spot, Math.min(seats, people.length) * 15 + (this.style.friendly && regular ? 200 : 0));
    }
    return best;
  }

  private plan(sim: Sim, spot: Spot) {
    const { bus, place: { xs, zs, link } } = sim;
    const dir = ((Math.round(bus.heading / (Math.PI / 2)) % 4) + 4) % 4;
    const d = DIRS[dir];
    // The next junction ahead, counting the one we are in until we are past its middle
    const nextAlong = (value: number, step: number, streets: number[], joined: (n: number) => boolean) => {
      for (let n = step > 0 ? 0 : streets.length - 1; n >= 0 && n < streets.length; n += step) if ((streets[n] - value) * step > -2 && joined(n)) return n;
      return step > 0 ? streets.length - 1 : 0;
    };
    const near = (value: number, streets: number[]) => streets.reduce((a, street, n) => (Math.abs(street - value) < Math.abs(streets[a] - value) ? n : a), 0);
    // Not every street reaches every junction, so the one ahead must join onto ours
    const across = near(d.x ? bus.z : bus.x, d.x ? zs : xs);
    const joins = (n: number) => [0, 1, 2, 3].some((way) => (d.x ? link(n, across, way) : link(across, n, way)));
    const i = d.x ? nextAlong(bus.x, d.x, xs, joins) : across;
    const j = d.z ? nextAlong(bus.z, d.z, zs, joins) : across;

    const { road } = spot;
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
        if (!link(at.i, at.j, next) || seen.has(key)) continue;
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
      const point = (way: number, along: number, pace: number, light = false, out = 5): Waypoint => ({
        x: xs[state.i] + DIRS[way].x * along + leftOf(way).x * out,
        z: zs[state.j] + DIRS[way].z * along + leftOf(way).z * out,
        pace, dir: way, light: light ? [state.i, state.j, way] : undefined,
      });
      const pace = after.dir === state.dir ? Infinity : this.style.corner;
      const turn = (after.dir - state.dir + 4) % 4;
      // Left turns are tight, so they start late and swing wide to keep the back wheels off the kerb
      if (turn === 1 && this.style.careful) this.route.push(point(state.dir, -4, Math.min(pace, 6), true, 4), point(after.dir, 13, pace, false, 4.5));
      else this.route.push(point(state.dir, turn === 3 ? -5 : -10, pace, true), point(after.dir, 10, pace));
    });
    this.route.push(end);
    // Skips a way into a junction that we have already passed
    const [first] = this.route;
    if ((first.x - bus.x) * d.x + (first.z - bus.z) * d.z < 0) this.route.shift();
  }

  /** How fast it is safe to go behind whatever is in front. */
  private clear({ bus, traffic, speed }: Sim, dt: number) {
    const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
    let pace = Infinity, crossing = false;
    for (const car of traffic.cars) {
      const dx = car.x - bus.x, dz = car.z - bus.z;
      const along = dx * fx + dz * fz;
      if (this.style.careful && this.waited < 3 && car.speed > 2 && along > 0 && Math.abs(Math.sin(car.heading - bus.heading)) > 0.4) {
        const cx = Math.sin(car.heading) * car.speed, cz = Math.cos(car.heading) * car.speed;
        for (let t = 0.3; t < 2; t += 0.3) {
          const ahead = Math.max(speed, 3) * t;
          if (Math.hypot(dx + cx * t - fx * ahead, dz + cz * t - fz * ahead) > 3.6) continue;
          pace = Math.min(pace, Math.max(0, along - 7));
          crossing = true;
        }
      }
      if (along < 0 || along > 8 + speed * 1.8 || Math.abs(dx * fz - dz * fx) > 2.3) continue;
      pace = Math.min(pace, Math.max(0, (along - 3.4 - CARS[car.kind].length / 2 - 1.5) * 1.2));
    }
    // Nobody waits for ever
    this.waited = crossing || this.waited >= 3 ? this.waited + dt : Math.max(0, this.waited - dt);
    if (this.waited > 6) this.waited = 0;
    return pace;
  }
}
