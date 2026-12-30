import { DIRS, headingOf, leftOf, wrap, type Place, type Spot } from "./plan.ts";

export type CarKind = "taxi" | "car" | "van" | "decker" | "rival" | "tram";
export const CARS: Record<CarKind, { length: number; width: number; mass: number }> = {
  taxi: { length: 4.6, width: 1.8, mass: 1 },
  car: { length: 4.4, width: 1.8, mass: 1 },
  van: { length: 5, width: 1.9, mass: 1.4 },
  decker: { length: 10.5, width: 2.4, mass: 6 },
  rival: { length: 6.9, width: 2.1, mass: 2.2 },
  tram: { length: 9, width: 2, mass: 14 },
};
const FLEET: CarKind[] = ["taxi", "car", "taxi", "van", "taxi", "car", "decker", "taxi", "car", "taxi"];

/** Metres from the middle of a junction to where cars wait. */
const MOUTH = 9.5;
/** Cars keep to the inner lane, which leaves the one by the kerb free for pulling in. */
const LANE = 2.2;
const KERB_LANE = 5.7;
const CRUISE = 10;
const FAST = 16.5;
const TURN = 6.5;
const TRAM = { cruise: 8.5, turn: 4, /** Seconds at each stop, and until the next one counts. */ halt: 4, rest: 7 };

export interface Car {
  id: number;
  kind: CarKind;
  /** The junction it last left, and the way it is going. */
  i: number;
  j: number;
  dir: number;
  next: number;
  turning: boolean;
  s: number;
  speed: number;
  offset: number;
  x: number;
  z: number;
  heading: number;
  /** How far a crash has knocked it from its lane. */
  pushX: number;
  pushZ: number;
  pushVX: number;
  pushVZ: number;
  dazed: number;
  blocked: number;
  /** Seconds for which it ignores other cars, to clear a jam. */
  ghost: number;
  braking: boolean;
  /** For rivals and trams: seconds spent stopped, and seconds until they look for passengers again. */
  held: number;
  rest: number;
}

export interface Body { x: number; z: number; heading: number; length: number }
export interface Queue { spot: Spot; people: unknown[]; /** Regulars wait for you, so rivals leave them alone. */ regular?: string }

const CYCLE = 15;
/** Which way has a green light. Neighbouring junctions take turns, so there is always a way through. */
export function greenAt(place: Place, i: number, j: number, dir: number, time: number) {
  if (!place.lights[i][j]) return true;
  const t = (time + ((i + j) % 2) * (CYCLE / 2)) % CYCLE;
  return dir % 2 ? t > CYCLE / 2 && t < CYCLE - 1.4 : t < CYCLE / 2 - 1.4;
}

export class Traffic {
  readonly cars: Car[] = [];
  private random: () => number;
  private place: Place;

  constructor(place: Place, count: number, rivals: number, random: () => number, keepClear: { x: number; z: number }) {
    this.random = random;
    this.place = place;
    const slots: { i: number; j: number; dir: number; s: number }[] = [];
    for (let i = 0; i < place.xs.length; i++) for (let j = 0; j < place.zs.length; j++) for (let dir = 0; dir < 4; dir++) {
      if (place.link(i, j, dir)) for (let s = 4; s < this.roadLength({ i, j, dir }) - 15; s += 20) slots.push({ i, j, dir, s });
    }
    const enter = (car: Car) => {
      car.next = this.choose(car);
      this.settle(car);
    };
    const fresh = { turning: false, speed: 6, offset: LANE, x: 0, z: 0, heading: 0, pushX: 0, pushZ: 0, pushVX: 0, pushVZ: 0, dazed: 0, blocked: 0, ghost: 0, braking: false, held: 0 };
    // Trams come first, spread evenly round their loop, and other cars leave them room
    const { route, count: trams } = place.trams ?? { route: [], count: 0 };
    for (let n = 0; n < trams; n++) {
      const road = route[Math.floor((n * route.length) / trams)], car: Car = { ...fresh, id: count + rivals + n, kind: "tram", ...road, s: 14, next: road.dir, rest: 0 };
      enter(car);
      this.cars.push(car);
      for (let k = slots.length - 1; k >= 0; k--) if (slots[k].i === road.i && slots[k].j === road.j && slots[k].dir === road.dir && slots[k].s < 30) slots.splice(k, 1);
    }
    for (let n = 0; n < count + rivals && slots.length; n++) {
      const [slot] = slots.splice(Math.floor(random() * slots.length), 1);
      const kind = n < rivals ? "rival" : FLEET[(n - rivals) % FLEET.length];
      const car: Car = { ...fresh, id: n, kind, ...slot, next: slot.dir, rest: 12 + n * 9 };
      enter(car);
      if (Math.hypot(car.x - keepClear.x, car.z - keepClear.z) < 26) n--;
      else this.cars.push(car);
    }
  }

  step(dt: number, time: number, player: Body, queues: Queue[], steal: (queue: Queue, car: Car) => void, honk: (car: Car) => void) {
    for (const car of this.cars) {
      const { length } = CARS[car.kind];
      const tram = car.kind === "tram", cruise = tram ? TRAM.cruise : CRUISE, turn = tram ? TRAM.turn : TURN;
      let target = car.turning ? (car.next === car.dir ? Math.max(cruise, car.speed) : turn) : this.place.isFastRoad(car) ? FAST : cruise;
      let waiting = false;
      car.ghost = Math.max(0, car.ghost - dt);
      car.rest = Math.max(0, car.rest - dt);

      if (!car.turning) {
        const left = this.roadLength(car) - car.s - length / 2;
        if (car.next !== car.dir) target = Math.min(target, Math.sqrt(turn ** 2 + 2 * (tram ? 2 : 4) * Math.max(0, left)));
        const [bi, bj] = [car.i + DIRS[car.dir].x, car.j + DIRS[car.dir].z];
        if (left > -1.5 && left < 22 && !greenAt(this.place, bi, bj, car.dir, time)) {
          target = Math.min(target, Math.max(0, (left - 0.4) * 1.1));
          waiting = left < 2;
        }
      }

      const ahead = this.gap(car, player);
      if (ahead.gap < 30) target = Math.min(target, Math.max(0, (ahead.gap - 2) * 0.9));
      if (car.speed < 0.3 && ahead.gap < 3 && !waiting) {
        const before = car.blocked;
        car.blocked += dt;
        if (ahead.player) {
          if (Math.floor((before + 1.5) / 4) !== Math.floor((car.blocked + 1.5) / 4)) honk(car);
        } else if (car.blocked > 5) {
          car.blocked = 0;
          car.ghost = 2.5;
        }
      } else car.blocked = 0;

      let lane = LANE;
      if (car.kind === "rival" && !car.turning) {
        const queue = this.queueAhead(car, queues);
        if (queue) {
          lane = KERB_LANE;
          target = Math.min(target, Math.max(0, queue.gap * 0.9));
          if (queue.gap < 1.2) {
            target = 0;
            const before = car.held;
            car.held += dt;
            if (Math.floor(before / 1.1) !== Math.floor(car.held / 1.1)) steal(queue.queue, car);
            if (!queue.queue.people.length) this.leave(car);
          }
        } else if (car.held) this.leave(car);
      }

      // Trams stop halfway along each street, in the middle of the road
      if (tram && !car.turning && !car.rest && car.dir % 2) {
        const short = this.roadLength(car) / 2 - car.s;
        if (short > -1) target = Math.min(target, Math.max(0, short * 0.7));
        if (Math.abs(short) < 1 && (car.held += dt) > TRAM.halt) [car.held, car.rest] = [0, TRAM.rest];
      }

      if (car.dazed > 0) {
        car.dazed -= dt;
        target = 0;
      }
      car.braking = target < car.speed - 0.4 || car.speed < 0.2;
      car.speed += Math.max(-10 * dt, Math.min(3.6 * dt, target - car.speed));
      car.offset += Math.max(-1, Math.min(1, lane - car.offset)) * Math.min(1, car.speed / 4) * 2.6 * dt;
      car.pushX += car.pushVX * dt;
      car.pushZ += car.pushVZ * dt;
      const slow = Math.exp(-4 * dt);
      car.pushVX *= slow;
      car.pushVZ *= slow;
      if (car.dazed <= 0) {
        const back = Math.exp(-1.4 * dt);
        car.pushX *= back;
        car.pushZ *= back;
      }
      this.advance(car, car.speed * dt);
      this.settle(car);
    }
  }

  private leave(car: Car) {
    car.held = 0;
    car.rest = 24;
  }

  /** The nearest thing in the way. */
  private gap(car: Car, player: Body) {
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const own = CARS[car.kind].length / 2;
    let gap = Infinity;
    let isPlayer = false;
    const look = (body: Omit<Body, "length">, long: number, width: number, mine: boolean) => {
      const dx = body.x - car.x, dz = body.z - car.z;
      const along = dx * fx + dz * fz;
      if (along <= 0 || along > 38 || Math.abs(dx * fz - dz * fx) > 7) return;
      // Something side-on takes up more of the lane
      const across = Math.abs(Math.sin(wrap(body.heading - car.heading)));
      if (Math.abs(dx * fz - dz * fx) > width + across * (long / 2 - 0.9)) return;
      const space = along - own - (long / 2) * (1 - across) - across;
      if (space < gap) {
        gap = space;
        isPlayer = mine;
      }
    };
    look(player, player.length, 1.9, true);
    if (!car.ghost) for (const other of this.cars) if (other !== car) look(other, CARS[other.kind].length, 1.7, false);
    return { gap, player: isPlayer };
  }

  private queueAhead(car: Car, queues: Queue[]) {
    if (car.rest) return;
    const { x, z } = DIRS[car.dir];
    for (const queue of queues) {
      if (!queue.people.length || queue.regular) continue;
      const { road } = queue.spot;
      if (road.i !== car.i || road.j !== car.j || road.dir !== car.dir) continue;
      const gap = (queue.spot.x - this.place.xs[car.i]) * x + (queue.spot.z - this.place.zs[car.j]) * z - MOUTH - car.s;
      if (gap > -1.5 && gap < 26) return { queue, gap };
    }
  }

  private choose(car: Car) {
    const i = car.i + DIRS[car.dir].x, j = car.j + DIRS[car.dir].z;
    if (car.kind === "tram") return this.place.trams!.route.find((r, n, all) => { const from = all[(n + all.length - 1) % all.length]; return r.i === i && r.j === j && from.dir === car.dir && from.i === car.i && from.j === car.j; })!.dir;
    const ways = [0, 0, 1, 3].map((turn) => (car.dir + turn) % 4).filter((dir) => this.place.link(i, j, dir));
    return ways[Math.floor(this.random() * ways.length)];
  }

  private turnLength(car: Car) {
    return turnLength(car);
  }

  private advance(car: Car, distance: number) {
    car.s += distance;
    if (!car.turning && car.s >= this.roadLength(car)) {
      car.s -= this.roadLength(car);
      car.turning = true;
    } else if (car.turning && car.s >= this.turnLength(car)) {
      car.s -= this.turnLength(car);
      car.turning = false;
      car.i += DIRS[car.dir].x;
      car.j += DIRS[car.dir].z;
      car.dir = car.next;
      car.next = this.choose(car);
    }
  }

  private roadLength(road: { i: number; j: number; dir: number }) {
    return this.place.lengthOf(road) - 2 * MOUTH;
  }

  private settle(car: Car) {
    Object.assign(car, laneAt(this.place, car));
    car.x += car.pushX;
    car.z += car.pushZ;
  }
}

type OnLane = Pick<Car, "i" | "j" | "dir" | "next" | "turning" | "s" | "offset">;
function turnLength({ dir, next }: OnLane) {
  const turn = (next - dir + 4) % 4;
  return turn === 0 ? 2 * MOUTH : (turn === 1 ? MOUTH - LANE : MOUTH + LANE) * 1.62;
}

function laneAt({ xs, zs }: Place, car: OnLane) {
  const d = DIRS[car.dir], left = leftOf(car.dir);
  if (!car.turning) {
    const along = MOUTH + car.s;
    return { x: xs[car.i] + d.x * along + left.x * car.offset, z: zs[car.j] + d.z * along + left.z * car.offset, heading: headingOf(car.dir) };
  }
  const e = DIRS[car.next], after = leftOf(car.next);
  const cx = xs[car.i + d.x], cz = zs[car.j + d.z];
  const t = Math.min(1, car.s / turnLength(car));
  const ax = cx - d.x * MOUTH + left.x * car.offset, az = cz - d.z * MOUTH + left.z * car.offset;
  const bx = cx + e.x * MOUTH + after.x * car.offset, bz = cz + e.z * MOUTH + after.z * car.offset;
  const straight = car.next === car.dir;
  const mx = straight ? (ax + bx) / 2 : cx + (left.x + after.x) * car.offset;
  const mz = straight ? (az + bz) / 2 : cz + (left.z + after.z) * car.offset;
  const u = 1 - t;
  return {
    x: u * u * ax + 2 * u * t * mx + t * t * bx, z: u * u * az + 2 * u * t * mz + t * t * bz,
    heading: Math.atan2(u * (mx - ax) + t * (bx - mx), u * (mz - az) + t * (bz - mz)),
  };
}

/** The middle of the tram tracks, as points all the way round their loop. */
export function tramLine(place: Place) {
  const route = place.trams?.route ?? [];
  return route.flatMap((road, n) => {
    const lane: OnLane = { ...road, next: route[(n + 1) % route.length].dir, turning: false, s: 0, offset: LANE }, long = place.lengthOf(road) - 2 * MOUTH;
    const bend = lane.next === lane.dir ? [] : Array.from({ length: 11 }, (_, k) => laneAt(place, { ...lane, turning: true, s: ((k + 1) / 12) * turnLength(lane) }));
    return [laneAt(place, lane), laneAt(place, { ...lane, s: long }), ...bend];
  });
}