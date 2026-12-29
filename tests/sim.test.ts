import assert from "node:assert/strict";
import { test } from "node:test";
import { Driver, STEADY, type Style } from "../src/bot.ts";
import { LANDMARKS, blocks, dirBeside, kerb, leftOf, spots, stops } from "../src/plan.ts";
import { BEEP, FINE, FULL_BONUS, LIMIT, QUICK, SEATS, SHIFT, Sim, type Input, type Rider, type SimEvent } from "../src/sim.ts";

const DT = 1 / 60;
const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const GO = { ...IDLE, throttle: 1 };

function start(seed = 1, options = {}) {
  const events: SimEvent[] = [];
  const sim = new Sim((e) => events.push(e), seed, options);
  return { sim, events, seen: (type: SimEvent["type"]) => events.filter((e) => e.type === type).length };
}

/** A street with nobody else in it. */
function empty(options = {}) {
  const game = start(1, { cars: 0, rivals: 0, ...options });
  game.sim.groups = [];
  Object.assign(game.sim, { nextGroup: 1e6, nextPolice: 1e6 });
  return game;
}

function run(sim: Sim, seconds: number, input = IDLE) {
  for (let t = 0; t < seconds; t += DT) sim.step(DT, input);
}

function put(sim: Sim, spot: { x: number; z: number; nx: number; nz: number }) {
  Object.assign(sim.bus, { x: spot.x + spot.nx * 1.8, z: spot.z + spot.nz * 1.8, heading: Math.atan2(spot.nz, -spot.nx), vx: 0, vz: 0 });
}

const rider = (values: Partial<Rider>): Rider => ({ id: 900, fare: 20, mood: 1, shoutAt: 1e6, told: false, reached: false, ...values });

test("every stop is on a kerb with the road on its open side", () => {
  for (const spot of [...stops, ...spots]) {
    assert.ok(Math.abs(kerb(spot.x, spot.z).distance) < 0.01);
    assert.ok(kerb(spot.x + spot.nx * 4, spot.z + spot.nz * 4).distance > 3.9);
    const left = leftOf(dirBeside(spot));
    assert.deepEqual([left.x + spot.nx, left.z + spot.nz], [0, 0]);
  }
  assert.equal(new Set(stops.map((s) => `${s.x},${s.z}`)).size, LANDMARKS.length);
});

test("the bus never ends up on the pavement, however badly it is driven", () => {
  const { sim } = empty();
  for (let i = 0; i < 60 * 120; i++) {
    sim.step(DT, { throttle: 1, brake: 0, steer: Math.sin(i / 47) * 1.4, drift: i % 200 < 60 });
    assert.ok(kerb(sim.bus.x, sim.bus.z).distance > 0.5, `over the kerb at ${i}`);
    assert.ok(Number.isFinite(sim.bus.x + sim.bus.z + sim.bus.heading));
  }
});

test("holding the brake stops the bus, and pressing it again reverses", () => {
  const { sim } = empty();
  run(sim, 2, GO);
  run(sim, 3, { ...IDLE, brake: 1 });
  assert.equal(sim.speed, 0);
  run(sim, 0.1);
  run(sim, 1, { ...IDLE, brake: 1 });
  assert.ok(sim.bus.forward < -2);
});

test("the first passengers are straight ahead and go somewhere close", () => {
  const { sim, seen } = start(3, { cars: 0, rivals: 0 });
  const [first] = sim.groups;
  assert.equal(first.people.length, 3);
  while (first.spot.z < sim.bus.z - 12) sim.step(DT, { ...GO, throttle: 0.6 });
  run(sim, 3, { ...IDLE, brake: 1 });
  assert.equal(seen("boarded"), 3);
});

test("riders pay when they are let off where they asked", () => {
  const { sim, events } = empty();
  sim.riders = [rider({ dest: 2 }), rider({ dest: 2, id: 901 }), rider({ dest: 4, id: 902 })];
  put(sim, stops[2]);
  run(sim, 2);
  assert.equal(sim.riders.length, 1);
  assert.ok(sim.takings >= 40);
  assert.equal(events.filter((e) => e.type === "alighted").length, 2);
});

test("a rider who shouts pays extra only if you stop in time", () => {
  for (const [wait, extra] of [[1, QUICK], [12, 0]]) {
    const { sim, seen } = empty();
    sim.riders = [rider({ shoutAt: 0 })];
    sim.bus.x = 0;
    run(sim, wait);
    assert.equal(seen("shout"), 1);
    assert.equal(sim.takings, 0, "nobody gets off in the middle of the road");
    put(sim, spots[0]);
    run(sim, 1);
    assert.equal(sim.takings, 20 + extra);
  }
});

test("a full bus earns a bonus and takes nobody else", () => {
  const { sim, seen } = empty();
  sim.riders = Array.from({ length: SEATS - 1 }, (_, id) => rider({ dest: 0, id }));
  sim.groups = [{ id: 1, spot: spots[40], dest: 1, patience: 99, people: [1, 2, 3].map((id) => ({ id, dest: 1, fare: 12 })) }];
  put(sim, spots[40]);
  run(sim, 3);
  assert.equal(sim.riders.length, SEATS);
  assert.equal(sim.takings, FULL_BONUS);
  assert.equal(seen("noSeats"), 1);
});

test("police only fine buses that are speeding, and only once", () => {
  for (const [pace, fines] of [[LIMIT - 1, 0], [LIMIT + 3, 1]]) {
    const { sim } = empty();
    const spot = spots.find((s) => s.nx === 1 && s.x === -7.5 && s.z < 0)!;
    sim.police = { spot, until: 1e6, caught: false, told: false };
    for (let i = 0; i < 900 && sim.bus.z > -110; i++) sim.step(DT, { ...IDLE, throttle: sim.bus.forward < pace ? 1 : 0 });
    assert.equal(sim.fines, fines);
    assert.equal(sim.takings, fines ? -FINE : 0);
  }
});

test("speeding upsets riders", () => {
  const { sim, seen } = empty();
  sim.riders = [rider({ dest: 0 })];
  sim.bus.vz = -BEEP - 1;
  run(sim, 1, GO);
  assert.equal(seen("beeping"), 1);
  assert.ok(sim.riders[0].mood < 0.95);
});

test("traffic keeps moving, off the pavement and apart", () => {
  const { sim } = start(5);
  // Parked out of the way in a corner
  Object.assign(sim.bus, { x: -174, z: -138 });
  const moved = new Map(sim.traffic.cars.map((c) => [c.id, 0]));
  let overlaps = 0;
  for (let i = 0; i < 60 * 150; i++) {
    const before = sim.traffic.cars.map((c) => [c.x, c.z]);
    sim.step(DT, IDLE);
    sim.traffic.cars.forEach((c, n) => {
      const step = Math.hypot(c.x - before[n][0], c.z - before[n][1]);
      assert.ok(step < 0.6, "cars never jump");
      moved.set(c.id, moved.get(c.id)! + step);
      for (const b of blocks) assert.ok(!(c.x > b.minX && c.x < b.maxX && c.z > b.minZ && c.z < b.maxZ));
      for (const other of sim.traffic.cars.slice(n + 1)) if (Math.hypot(other.x - c.x, other.z - c.z) < 1.6) overlaps++;
    });
  }
  for (const [id, distance] of moved) assert.ok(distance > 250, `car ${id} only went ${distance.toFixed(0)} m`);
  assert.ok(overlaps < 60 * 25, `${overlaps} overlaps`);
});

test("rivals take waiting passengers", () => {
  let stolen = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { sim, seen } = start(seed);
    Object.assign(sim.bus, { x: -174, z: -138 });
    run(sim, SHIFT);
    stolen += seen("stolen");
  }
  assert.ok(stolen > 6, `${stolen} taken`);
});

const play = (seed: number, style: Style) => {
  const { sim, seen } = start(seed);
  const driver = new Driver(style);
  while (!sim.finished) sim.step(DT, driver.drive(sim, DT));
  return { sim, seen };
};

test("whole shifts can be played, and better driving earns more", () => {
  const styles: [string, Style][] = [
    ["cautious", { pace: 8, corner: 5, lights: true }],
    ["steady", STEADY],
    ["quick", { pace: 18, corner: 9, lights: false }],
  ];
  const averages = styles.map(([name, style]) => {
    const games = Array.from({ length: 14 }, (_, n) => play(n + 1, style).sim);
    const mean = (pick: (s: Sim) => number) => games.reduce((sum, g) => sum + pick(g), 0) / games.length;
    console.log(`${name}: $${mean((g) => g.takings).toFixed(0)} (${Math.min(...games.map((g) => g.takings))} to ${Math.max(...games.map((g) => g.takings))}), ${mean((g) => g.carried).toFixed(0)} carried, ${mean((g) => g.crashes).toFixed(1)} crashes, ${mean((g) => g.fines).toFixed(1)} fines, ${mean((g) => g.missedShouts).toFixed(1)} late shouts`);
    assert.ok(Math.min(...games.map((g) => g.carried)) > 0, "nobody is ever left unable to play");
    return mean((g) => g.takings);
  });
  assert.ok(averages[1] > averages[0]);
});
