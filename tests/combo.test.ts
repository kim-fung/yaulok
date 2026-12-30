import assert from "node:assert/strict";
import { test } from "node:test";
import { PLACES } from "../src/plan.ts";
import { DOUBLE, QUICK, Sim, TIP, TRIPLE, type Input, type Move, type Rider, type SimEvent } from "../src/sim.ts";
import { lineFor } from "../src/voices.ts";

const DT = 1 / 60;
const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const { stops, spots } = PLACES.kowloon;

function empty(cars = 0) {
  const events: SimEvent[] = [];
  const sim = new Sim((e) => events.push(e), 1, { cars, rivals: 0 });
  sim.groups = [];
  Object.assign(sim, { nextGroup: 1e6, nextPolice: 1e6 });
  return { sim, moves: () => events.flatMap((e): Move[] => (e.type === "combo" ? [e.move] : [])), lost: () => events.filter((e) => e.type === "comboLost").length };
}
const run = (sim: Sim, seconds: number, input = IDLE) => { for (let t = 0; t < seconds; t += DT) sim.step(DT, input); };
const put = (sim: Sim, spot: { x: number; z: number; nx: number; nz: number }, out: number, askew = 0) =>
  Object.assign(sim.bus, { x: spot.x + spot.nx * out, z: spot.z + spot.nz * out, heading: Math.atan2(spot.nz, -spot.nx) + askew, vx: 0, vz: 0 });
const rider = (values: Partial<Rider>): Rider => ({ id: 900, fare: 20, mood: 1, shoutAt: 1e6, told: false, reached: false, ...values });
const queue = (id: number, spot: (typeof spots)[number], count = 3) => ({ id, spot, dest: 0, patience: 1e3, people: Array.from({ length: count }, (_, i) => ({ id: id * 10 + i, dest: 0, fare: 10 })) });

test("a stop close to the kerb is neat, and one that is far out or crooked is not", () => {
  for (const [out, askew, neat] of [[1.7, 0, true], [3.5, 0, false], [1.9, 0.35, false]] as const) {
    const { sim, moves } = empty();
    sim.groups = [queue(1, spots[4])];
    put(sim, spots[4], out, askew);
    run(sim, 2);
    assert.equal(sim.riders.length, 3);
    assert.deepEqual(moves(), neat ? ["neat"] : []);
  }
});

test("each stop only counts once, however the bus shuffles about", () => {
  const { sim, moves } = empty();
  sim.groups = [queue(1, spots[4], 8)];
  for (let i = 0; i < 6; i++) {
    put(sim, spots[4], 1.7);
    run(sim, 0.4);
    Object.assign(sim.bus, { vx: 2 });
    sim.step(DT, IDLE);
  }
  assert.equal(moves().length, 1);
});

test("waiting at one kerb for people to shout earns nothing extra", () => {
  const { sim, moves } = empty();
  sim.riders = [1, 2, 3, 4].map((id) => rider({ id, shoutAt: id }));
  put(sim, spots[4], 1.7);
  run(sim, 20);
  assert.deepEqual([moves().length, sim.riders.length], [0, 4]);
  // All shouting at once still only makes one quick, neat stop
  for (const r of sim.riders) r.left = 9;
  run(sim, 3);
  assert.deepEqual([moves(), sim.riders.length], [["quick", "neat"], 0]);
});

test("a combo doubles tips and then triples them, but never fares", () => {
  for (const [combo, times] of [[0, 1], [DOUBLE, 2], [TRIPLE, 3]]) {
    const { sim } = empty();
    // Far enough out not to add a neat stop, and too slow to be a quick drop-off
    Object.assign(sim, { combo, comboLeft: 20, riders: [rider({ dest: 2, mood: 0.45 })] });
    put(sim, stops[2], 3.5);
    run(sim, 1);
    assert.equal(sim.takings, 20 + Math.round(0.45 * TIP - 0.05) * times);
  }
  const { sim } = empty();
  Object.assign(sim, { combo: DOUBLE, comboLeft: 20, riders: [rider({ left: 8 })] });
  put(sim, spots[4], 3.5);
  run(sim, 1);
  assert.equal(sim.takings, 20 + QUICK * 2);
});

test("a combo ends when it runs out or someone's stop is missed", () => {
  const { sim, lost } = empty();
  Object.assign(sim, { combo: 5, comboLeft: 2 });
  run(sim, 2.1);
  assert.deepEqual([sim.combo, sim.bonus, lost()], [0, 1, 1]);
  Object.assign(sim, { combo: 5, comboLeft: 20, riders: [rider({ left: 0.05 })] });
  Object.assign(sim.bus, { x: 0, z: 0 });
  run(sim, 0.2);
  assert.equal(lost(), 2);
});

test("squeezing past a car is a near miss, hitting it is not", () => {
  for (const [gap, expected] of [[0.35, ["close"]], [1.1, []], [-0.02, []], [-0.05, []], [-0.3, []]] as const) {
    const { sim, moves } = empty(1);
    const [car] = sim.traffic.cars;
    sim.traffic.step = () => {};
    Object.assign(car, { kind: "taxi", x: 0, z: 30, heading: 0, speed: 0, pushX: 0, pushZ: 0, pushVX: 0, pushVZ: 0 });
    Object.assign(sim.bus, { x: 1.05 + 0.9 + gap, z: 12, heading: 0, vx: 0, vz: 15 });
    run(sim, 2.2, { ...IDLE, throttle: 0.4 });
    assert.deepEqual(moves(), expected, `gap ${gap}`);
  }
});

test("every shout has its own recording name", () => {
  const names = [lineFor(), ...Object.values(PLACES).flatMap((p) => p.landmarks.map((_, i) => lineFor(p.id, i)))];
  assert.equal(new Set(names).size, 25);
  for (const name of names) assert.match(`${name}-me`, /^(?:kerb|kowloon-\d|hills-\d|island-\d)-[a-z0-9]{1,20}$/);
});
