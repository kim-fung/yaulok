import { HALF, PLACES, clamp, seeded, type Place, type Spot } from "./plan.ts";
import { GRIP, type Weather } from "./shift.ts";
import { CARS, Traffic, type Queue } from "./traffic.ts";

export const SEATS = 16;
/** Red minibuses must show their speed inside, and the display beeps above 80 km/h. */
export const BEEP = 80 / 3.6;
/** Fastest speeds that police let past in town and on the highway, in metres per second. */
export const LIMIT = 50 / 3.6;
export const FAST_LIMIT = 80 / 3.6;
export const FINE = 80;
export const FULL_BONUS = 40;
export const TIP = 8;
/** Extra for stopping in time when someone shouts. */
export const QUICK = 14;
export const SHOUT_TIME = 10;
/** Regulars tip well, to make up for going out of your way. */
export const FRIEND_TIP = 40;
/** How many good moves in a row it takes to double tips, and then to triple them. */
export const DOUBLE = 3;
export const TRIPLE = 7;
/** Gap that counts as a near miss, in metres, and the least difference in speed. */
const CLOSE = 0.55;
const CLOSING = 9;
/** How far the bus has to go before another stop can count towards a combo. */
const APART = 12;
const TOP = 25.5;
const RADAR = 34;
/** How much harder hills pull than they really would, so that they can be felt, and how much more a full bus feels them. */
const HILL = 9.8 * 1.25;
const LADEN = 0.5;
export const BUS = { length: 6.9, width: 2.1 };

/** What keeps a combo going. */
export type Move = "neat" | "quick" | "close" | "full";
export interface Input { throttle: number; brake: number; /** 1 is full left. */ steer: number; drift: boolean }
export interface Person { id: number; /** Set for someone with a story. */ regular?: string; /** Which landmark they want, or undefined to be let off wherever they shout. */ dest?: number; fare: number }
export interface Group extends Queue { id: number; people: Person[]; patience: number; dest?: number }
export interface Rider extends Person {
  mood: number;
  /** When someone without a landmark will shout, and how long they then give you. */
  shoutAt: number;
  left?: number;
  told: boolean;
  reached: boolean;
}

export type SimEvent =
  | { type: "boarded"; group: Group; person: Person }
  | { type: "alighted"; rider: Rider; pay: number; tip: number; spot?: Spot }
  | { type: "shout"; rider: Rider; count: number }
  | { type: "late"; rider: Rider }
  | { type: "missed"; dest: number }
  | { type: "full" }
  | { type: "noSeats" }
  | { type: "crash"; force: number; x: number; z: number }
  | { type: "scrape"; force: number }
  | { type: "stolen"; group: Group; carId: number; x: number; z: number }
  | { type: "gaveUp"; group: Group }
  | { type: "policeAhead" }
  | { type: "fined" }
  | { type: "honk"; x: number; z: number; tram: boolean }
  | { type: "combo"; move: Move; count: number }
  | { type: "comboLost"; count: number }
  | { type: "beeping" }
  | { type: "finished" };

export const RANKS = [
  { name: "Learner", zh: "學神" },
  { name: "Relief driver", zh: "替更司機" },
  { name: "Full-time driver", zh: "正職司機" },
  { name: "Old hand", zh: "老司機" },
  { name: "Legend of the night shift", zh: "亡命小巴" },
];
export const rank = (place: Place, takings: number) => RANKS[place.ranks.filter((from) => takings >= from).length];

const manhattan = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

export interface Options {
  place?: Place;
  cars?: number;
  rivals?: number;
  length?: number;
  weather?: Weather;
  /** Levels of each upgrade, from 0. */
  engine?: number;
  brakes?: number;
  /** Regulars who will turn up during the shift. */
  regulars?: { id: string; dest: number }[];
  /** Holds the clock until someone gets on, for a first shift. */
  patient?: boolean;
  /** The landmark to start at, and who is already aboard: how many people for each landmark. */
  from?: number;
  aboard?: [dest: number, count: number][];
  /** Leaves nobody waiting on the pavements. */
  quiet?: boolean;
  /** Everyone wants letting off wherever they shout. */
  anywhere?: boolean;
  /** Whether there are speed checks. */
  police?: boolean;
  /** How hard gusts push the bus. */
  wind?: number;
}

export class Sim {
  readonly place: Place;
  readonly weather: Weather;
  readonly bus = { x: 0, z: 0, heading: Math.PI, vx: 0, vz: 0, forward: 0, slide: 0, steer: 0, length: BUS.length };
  readonly traffic: Traffic;
  groups: Group[] = [];
  riders: Rider[] = [];
  police?: { spot: Spot; until: number; caught: boolean; told: boolean };
  time = 0;
  takings = 0;
  doors = false;
  finished = false;
  carried = 0;
  crashes = 0;
  fines = 0;
  topSpeed = 0;
  missedShouts = 0;
  combo = 0;
  bestCombo = 0;
  /** Seconds until the combo runs out. */
  comboLeft = 0;
  /** How long each good move keeps it going. */
  readonly comboTime: number;
  /** Where the last stop was judged. */
  private judged?: { x: number; z: number };
  /** Cars being passed very closely, and when the last one counted. */
  private passing = new Set<number>();
  private lastPass = -9;
  private emit: (event: SimEvent) => void;
  private random: () => number;
  private ids = 0;
  private doorWait = 0;
  private pull: number;
  private top: number;
  private stopping: number;
  private side: number;
  private regulars: { id: string; dest: number; at: number }[];
  private nextGroup = 3;
  private nextPolice = 38;
  private crashRest = 0;
  private beeping = false;
  private wasFull = false;
  private toldFull = false;
  /** Holding the brake stops the bus. Pressing it again reverses. */
  private latched = false;
  readonly length: number;
  private patient: boolean;
  private waited = 0;
  private quiet: boolean;
  private anywhere: boolean;
  private wind: number;

  constructor(emit: (event: SimEvent) => void, seed: number, { place = PLACES.kowloon, cars = place.cars, rivals = 2, length = place.shift, weather = "rain", engine = 0, brakes = 0, regulars = [], patient = false, from, aboard = [], quiet = false, anywhere = false, police = true, wind = 0 }: Options = {}) {
    this.emit = emit;
    this.random = seeded(seed);
    this.place = place;
    this.weather = weather;
    this.length = length;
    this.patient = patient;
    this.comboTime = place.far > 200 ? 45 : 24;
    const stop = from === undefined ? undefined : place.stops[from];
    const start = stop ? { x: stop.x + stop.nx * 2, z: stop.z + stop.nz * 2, heading: Math.atan2(stop.nz, -stop.nx) } : place.start;
    Object.assign(this.bus, start);
    this.quiet = quiet;
    this.anywhere = anywhere;
    this.wind = wind;
    if (!police) this.nextPolice = Infinity;
    this.pull = 9 * (1 + engine * 0.16);
    this.top = TOP + engine * 1.4;
    this.stopping = 17 * GRIP[weather].brake * (1 + brakes * 0.2);
    this.side = GRIP[weather].side;
    this.regulars = regulars.map((r, i) => ({ ...r, at: length * (0.14 + i * 0.36) }));
    this.traffic = new Traffic(place, cars, rivals, this.random, start);
    for (const [dest, count] of aboard) for (let i = 0; i < count; i++) this.riders.push({ id: this.ids++, dest, fare: 10, mood: 1, shoutAt: 0, told: false, reached: false });
    if (quiet) return;
    // The first passengers are straight ahead on the left, and going just round the corner
    this.addGroup(place.firstSpot, 3, anywhere ? undefined : place.first, 200);
    while (this.groups.length < place.queues - 2) this.spawn(30);
  }

  get left() { return Math.max(0, this.length + this.waited - this.time); }
  /** What tips are multiplied by. */
  get bonus() { return this.combo >= TRIPLE ? 3 : this.combo >= DOUBLE ? 2 : 1; }
  get speed() { return Math.hypot(this.bus.vx, this.bus.vz); }
  get isBeeping() { return this.beeping; }
  /** Whether anyone is about to get on or off where the bus is. */
  get busy() { return Boolean(this.alighting() || this.boarding()); }

  /** Whether the bus is alongside a place, near enough to use its doors. */
  beside(spot: Spot) {
    const dx = this.bus.x - spot.x, dz = this.bus.z - spot.z;
    const out = dx * spot.nx + dz * spot.nz;
    return out > -1 && out < 5.2 && Math.abs(dx * spot.nz - dz * spot.nx) < 9;
  }

  step(dt: number, input: Input) {
    if (this.finished) return;
    this.time += dt;
    if (this.patient) {
      this.waited += dt;
      this.nextPolice += dt;
      this.patient = !this.riders.length;
    }
    this.drive(dt, input);
    this.traffic.step(dt, this.time, this.bus, this.groups,
      (queue, car) => this.steal(queue as Group, car),
      ({ x, z, kind }) => this.emit({ type: "honk", x, z, tram: kind === "tram" }));
    this.collide(dt);
    this.serve(dt);
    this.passengers(dt);
    this.queues(dt);
    this.patrol();
    if (this.combo && (this.comboLeft -= dt) <= 0) this.slip();
    if (this.time >= this.length + this.waited) {
      this.finished = true;
      this.emit({ type: "finished" });
    }
  }

  private move(move: Move) {
    this.combo++;
    this.comboLeft = this.comboTime;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.emit({ type: "combo", move, count: this.combo });
  }

  private slip() {
    const count = this.combo;
    this.combo = this.comboLeft = 0;
    if (count) this.emit({ type: "comboLost", count });
  }

  /** Judges each stop once, as the doors open. */
  private judge(rider?: Rider) {
    const { bus, judged } = this;
    if (judged && Math.hypot(bus.x - judged.x, bus.z - judged.z) < APART) return;
    this.judged = { x: bus.x, z: bus.z };
    if (rider && (rider.dest === undefined ? rider.left! > 0 : rider.mood > 0.5)) this.move("quick");
    const edge = this.place.kerb(bus.x, bus.z);
    const straight = Math.abs(Math.sin(bus.heading) * edge.nz - Math.cos(bus.heading) * edge.nx);
    if (edge.distance < 2.2 && straight > 0.985) this.move("neat");
  }

  private drive(dt: number, { throttle, brake, steer, drift }: Input) {
    const { bus } = this;
    const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
    let forward = bus.vx * fx + bus.vz * fz;
    let slide = bus.vx * fz - bus.vz * fx;
    if (!brake) this.latched = false;
    if (throttle > 0) forward += (forward < 0 ? 16 : this.pull * (1 - (Math.max(0, forward) / this.top) ** 1.6)) * throttle * dt;
    if (brake > 0) {
      if (forward > 0.4) {
        forward = Math.max(0, forward - this.stopping * brake * dt);
        this.latched = true;
      } else if (this.latched) forward = 0;
      else forward = Math.max(-6, forward - 6 * brake * dt);
    }
    if (!throttle && !brake) forward -= Math.sign(forward) * Math.min(Math.abs(forward), (1.8 + Math.abs(forward) * 0.06) * dt);
    // A bus that has stopped on a hill stays there
    const steep = this.place.grade(bus.z) * fz;
    if (steep && !this.latched && (throttle || Math.abs(forward) > 0.5)) forward -= steep * HILL * (1 + (LADEN * this.riders.length) / SEATS) * dt;
    if (drift) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 5 * dt);
    slide *= Math.exp(-(drift ? 1.7 : this.side) * dt);
    // Gusts blow across the map from the harbour, with calm spells between
    if (this.wind) slide -= this.wind * Math.max(0, Math.sin(this.time * 0.9) + Math.sin(this.time * 0.37) - 0.5) * Math.sin(bus.heading - 0.6) * Math.min(1, Math.abs(forward) / 6) * dt;
    bus.steer += clamp(steer - bus.steer, -5.5 * dt, 5.5 * dt);
    const pace = Math.abs(forward);
    const turn = bus.steer * Math.min(1, pace / 5) * (1.75 - 0.95 * Math.min(1, pace / TOP)) * (drift ? 1.5 : 1) * Math.sign(forward);
    bus.heading += turn * dt;
    bus.forward = forward;
    bus.slide = slide;
    // The old direction of travel is kept, which is what makes the bus slide through fast corners
    bus.vx = fx * forward + fz * slide;
    bus.vz = fz * forward - fx * slide;
    bus.x += bus.vx * dt;
    bus.z += bus.vz * dt;
    this.topSpeed = Math.max(this.topSpeed, forward);

    const over = forward > BEEP;
    if (over && !this.beeping) this.emit({ type: "beeping" });
    this.beeping = over;
  }

  private collide(dt: number) {
    const { bus } = this;
    this.crashRest = Math.max(0, this.crashRest - dt);
    for (const along of [2.4, 0, -2.4]) {
      const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
      const edge = this.place.kerb(bus.x + fx * along, bus.z + fz * along);
      const depth = 1.05 - edge.distance;
      if (depth > 0) {
        bus.x += edge.nx * depth;
        bus.z += edge.nz * depth;
        bus.heading += (edge.nx * fz - edge.nz * fx) * depth * along * 0.14;
        const into = -(bus.vx * edge.nx + bus.vz * edge.nz);
        if (into > 0) {
          bus.vx += edge.nx * into * 1.08;
          bus.vz += edge.nz * into * 1.08;
          // Kerbs stop the bus, but only hitting someone counts as a crash
          if (into > 1.5) this.emit({ type: "scrape", force: into });
        }
      }
    }
    for (const car of this.traffic.cars) {
      if (Math.abs(car.x - bus.x) + Math.abs(car.z - bus.z) > 14) continue;
      const { length, width, mass } = CARS[car.kind];
      const reach = length / 2 - width / 2;
      let gap = Infinity;
      const cx = Math.sin(car.heading), cz = Math.cos(car.heading);
      for (const along of [2.4, 0, -2.4]) {
        const x = bus.x + Math.sin(bus.heading) * along, z = bus.z + Math.cos(bus.heading) * along;
        const t = clamp((x - car.x) * cx + (z - car.z) * cz, -reach, reach);
        const dx = x - (car.x + cx * t), dz = z - (car.z + cz * t);
        const distance = Math.hypot(dx, dz) || 0.01;
        const depth = 1.05 + width / 2 - distance;
        gap = Math.min(gap, -depth);
        if (depth <= 0) continue;
        const nx = dx / distance, nz = dz / distance;
        const share = mass / (mass + 2.2);
        bus.x += nx * depth * share;
        bus.z += nz * depth * share;
        car.pushX -= nx * depth * (1 - share);
        car.pushZ -= nz * depth * (1 - share);
        car.x -= nx * depth * (1 - share);
        car.z -= nz * depth * (1 - share);
        const into = -((bus.vx - cx * car.speed - car.pushVX) * nx + (bus.vz - cz * car.speed - car.pushVZ) * nz);
        if (into <= 0) continue;
        bus.vx += nx * into * share * 1.2;
        bus.vz += nz * into * share * 1.2;
        car.pushVX -= nx * into * (1 - share) * 1.5;
        car.pushVZ -= nz * into * (1 - share) * 1.5;
        if (into > 3) {
          car.dazed = 1.6;
          car.speed *= 0.3;
          this.crash(into, x - nx, z - nz);
        }
      }
      // A near miss counts once the car is safely past
      if (gap <= 0) {
        this.passing.delete(car.id);
        this.lastPass = this.time;
      } else if (gap < CLOSE) {
        if (Math.hypot(bus.vx - cx * car.speed, bus.vz - cz * car.speed) > CLOSING && this.speed > CLOSING) this.passing.add(car.id);
      } else if (gap > 1.2 && this.passing.delete(car.id) && !this.crashRest && this.time - this.lastPass > 2.5) {
        this.lastPass = this.time;
        this.move("close");
      }
    }
    bus.forward = bus.vx * Math.sin(bus.heading) + bus.vz * Math.cos(bus.heading);
  }

  private crash(force: number, x: number, z: number) {
    if (this.crashRest) return;
    this.crashRest = 0.8;
    this.crashes++;
    for (const rider of this.riders) rider.mood = Math.max(0, rider.mood - 0.15 - force * 0.02);
    this.passing.clear();
    this.emit({ type: "crash", force, x, z });
    this.slip();
  }

  private alighting() {
    const { stops } = this.place;
    const at = stops.findIndex((spot) => this.beside(spot));
    const here = this.riders.find((r) => r.dest !== undefined && r.dest === at);
    if (here) return { rider: here, spot: stops[at] };
    const shouting = this.riders.find((r) => r.left !== undefined);
    if (shouting && this.place.kerb(this.bus.x, this.bus.z).distance < 4.6) return { rider: shouting, spot: undefined };
  }

  private boarding() {
    if (this.riders.length >= SEATS) return;
    return this.groups.find((g) => g.people.length && this.beside(g.spot));
  }

  /** People get off and on one at a time while the bus stands still. */
  private serve(dt: number) {
    if (this.speed > 1.3) {
      this.doors = false;
      this.doorWait = 0.25;
      this.toldFull = false;
      return;
    }
    const off = this.alighting();
    const group = off ? undefined : this.boarding();
    if (!off && this.riders.length >= SEATS && !this.toldFull && this.groups.some((g) => this.beside(g.spot))) {
      this.toldFull = true;
      this.emit({ type: "noSeats" });
    }
    this.doors = Boolean(off || group);
    if (!this.doors) return;
    this.doorWait -= dt;
    if (this.doorWait > 0) return;
    this.doorWait = 0.24;
    this.judge(off?.rider);
    if (off) {
      const { rider, spot } = off;
      this.riders.splice(this.riders.indexOf(rider), 1);
      const quick = rider.dest === undefined && rider.left! > 0;
      const tip = rider.dest === undefined ? (quick ? QUICK * this.bonus : 0) : Math.round(rider.mood * TIP) * this.bonus + (rider.regular ? FRIEND_TIP : 0);
      this.takings += rider.fare + tip;
      this.carried++;
      this.emit({ type: "alighted", rider, pay: rider.fare + tip, tip, spot });
      if (this.riders.length < SEATS - 5) this.wasFull = false;
    } else if (group) {
      const person = group.people.shift()!;
      this.riders.push({ ...person, mood: 1, shoutAt: this.time + 9 + this.random() * 16, told: false, reached: false });
      this.emit({ type: "boarded", group, person });
      if (!group.people.length) this.groups.splice(this.groups.indexOf(group), 1);
      if (this.riders.length === SEATS && !this.wasFull) {
        this.wasFull = true;
        this.takings += FULL_BONUS;
        this.emit({ type: "full" });
        this.move("full");
      }
    }
  }

  private passengers(dt: number) {
    const nearing = new Map<number, Rider[]>();
    // Nobody asks to be let off from a bus that has already pulled in
    const parked = this.speed < 2 && this.place.kerb(this.bus.x, this.bus.z).distance < 4.6;
    const missed = new Set<number>();
    for (const rider of this.riders) {
      rider.mood = Math.max(0, rider.mood - dt * (this.beeping ? 0.13 : 1 / 85));
      if (rider.dest === undefined) {
        if (rider.left !== undefined) {
          const before = rider.left;
          rider.left -= dt;
          if (before > 0 && rider.left <= 0) {
            this.missedShouts++;
            this.emit({ type: "late", rider });
            this.slip();
          }
        } else if (this.time > rider.shoutAt && !parked && !this.place.inTunnel(this.bus.x, this.bus.z, -40)) {
          rider.left = SHOUT_TIME;
          this.emit({ type: "shout", rider, count: 1 });
        }
        continue;
      }
      const stop = this.place.stops[rider.dest];
      const away = Math.hypot(stop.x - this.bus.x, stop.z - this.bus.z);
      if (away < 52 && !rider.told) {
        rider.told = true;
        nearing.set(rider.dest, [...(nearing.get(rider.dest) ?? []), rider]);
      }
      if (away < 11) rider.reached = true;
      if (away > 40 && rider.reached) {
        rider.reached = false;
        rider.mood = Math.max(0, rider.mood - 0.3);
        missed.add(rider.dest);
      }
      if (away > 75) rider.told = false;
    }
    for (const riders of nearing.values()) this.emit({ type: "shout", rider: riders[0], count: riders.length });
    for (const dest of missed) this.emit({ type: "missed", dest });
    if (missed.size) this.slip();
  }

  private addGroup(spot: Spot, count: number, dest: number | undefined, patience: number, regular?: string) {
    const fare = dest === undefined ? 16 : 10 + Math.round(manhattan(spot, this.place.stops[dest]) / this.place.perDollar);
    this.groups.push({ id: this.ids++, spot, dest, patience, regular, people: Array.from({ length: count }, () => ({ id: this.ids++, dest, fare, regular })) });
  }

  private free(clear: number) {
    return this.place.spots.filter((s) => Math.hypot(s.x - this.bus.x, s.z - this.bus.z) > clear
      && s !== this.police?.spot && this.groups.every((g) => Math.hypot(g.spot.x - s.x, g.spot.z - s.z) > 24));
  }

  private spawn(clear: number) {
    const { stops, far, patience } = this.place;
    const free = this.free(clear);
    if (!free.length) return;
    const spot = free[Math.floor(this.random() * free.length)];
    const anywhere = this.random() < 0.22 || this.anywhere;
    // Most people want a proper ride, and a few are only going round the corner
    const least = this.random() < 0.75 ? far : 90;
    const choices = stops.filter((s) => manhattan(s, spot) > least);
    const dest = anywhere ? undefined : choices[Math.floor(this.random() * choices.length)].id;
    this.addGroup(spot, anywhere ? 1 + Math.floor(this.random() * 2) : 2 + Math.floor(this.random() * 5), dest, patience * (1 + this.random() * 0.9));
  }

  /** Puts a regular at the nearest free spot that is not already in sight. */
  private greet() {
    const [next] = this.regulars;
    if (!next || this.time < next.at) return;
    const { bus, place } = this;
    const spot = this.free(48).filter((s) => manhattan(s, place.stops[next.dest]) > 100)
      .sort((a, b) => manhattan(a, bus) - manhattan(b, bus))[0];
    if (!spot) return;
    this.regulars.shift();
    this.addGroup(spot, 1, next.dest, 150, next.id);
  }

  private queues(dt: number) {
    if (this.quiet) return;
    this.greet();
    for (const group of [...this.groups]) {
      if (this.beside(group.spot)) continue;
      group.patience -= dt;
      if (group.patience > 0) continue;
      this.groups.splice(this.groups.indexOf(group), 1);
      this.emit({ type: "gaveUp", group });
    }
    if (this.groups.length < this.place.queues && this.time > this.nextGroup) {
      this.spawn(55);
      this.nextGroup = this.time + 1.4;
    }
  }

  private steal(group: Group, { id, x, z }: { id: number; x: number; z: number }) {
    if (!group.people.length) return;
    group.people.shift();
    this.emit({ type: "stolen", group, carId: id, x, z });
    if (!group.people.length) this.groups.splice(this.groups.indexOf(group), 1);
  }

  private patrol() {
    const { bus, police } = this;
    if (!police) {
      if (this.time < this.nextPolice) return;
      const reach = this.place.far > 200 ? 420 : 190;
      const free = this.place.spots.filter((s) => {
        const away = Math.hypot(s.x - bus.x, s.z - bus.z);
        return away > 90 && away < reach && this.groups.every((g) => g.spot !== s);
      });
      if (free.length) this.police = { spot: free[Math.floor(this.random() * free.length)], until: this.time + 34, caught: false, told: false };
      return;
    }
    const { spot } = police;
    const dx = bus.x - spot.x, dz = bus.z - spot.z;
    const along = Math.abs(dx * spot.nz - dz * spot.nx);
    const out = dx * spot.nx + dz * spot.nz;
    const onRoad = out > -1 && out < HALF * 2 + 1;
    if (onRoad && along < (this.place.isFastRoad(spot.road) ? 150 : 85) && !police.told) {
      police.told = true;
      this.emit({ type: "policeAhead" });
    }
    if (onRoad && along < RADAR && this.speed > this.limit(spot) * 1.06 && !police.caught) {
      police.caught = true;
      police.until = this.time + 5;
      this.fines++;
      this.takings -= FINE;
      this.emit({ type: "fined" });
      this.slip();
    }
    if (this.time > police.until && along > 20) {
      this.police = undefined;
      this.nextPolice = this.time + 14 + this.random() * 12;
    }
  }

  /** Fastest speed that a police check at a spot lets past. */
  limit(spot: Spot) {
    return this.place.isFastRoad(spot.road) ? FAST_LIMIT : LIMIT;
  }

  /** How many riders want each landmark. */
  wanted() {
    const counts = this.place.landmarks.map(() => 0);
    for (const { dest } of this.riders) if (dest !== undefined) counts[dest]++;
    return counts;
  }
}
