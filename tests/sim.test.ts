import assert from "node:assert/strict";
import { test } from "node:test";
import { CAREFUL, Driver, STEADY, type Style } from "../src/bot.ts";
import { DIRS, PLACES, leftOf, type Place } from "../src/plan.ts";
import { Radio } from "../src/radio.ts";
import { PARTS, TRIMS, bank, buyPart, fit, load, newSave, store } from "../src/save.ts";
import { dailyShift } from "../src/shift.ts";
import { BEEP, FAST_LIMIT, FINE, FULL_BONUS, LIMIT, QUICK, RANKS, SEATS, Sim, rank, type Input, type Options, type Rider, type SimEvent } from "../src/sim.ts";
import { REGULARS, waiting } from "../src/stories.ts";

const DT = 1 / 60;
const { kowloon, hills, island } = PLACES;
const { stops, spots, kerb } = kowloon;
const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const GO = { ...IDLE, throttle: 1 };

function start(seed = 1, options: Options = {}) {
  const events: SimEvent[] = [];
  const sim = new Sim((e) => events.push(e), seed, options);
  return { sim, events, seen: (type: SimEvent["type"]) => events.filter((e) => e.type === type).length };
}

/** A street with nobody else in it. */
function empty(options: Options = {}) {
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

test("every stop is on a kerb, beside a real road that has it on the left", () => {
  for (const place of [kowloon, hills, island]) {
    for (const spot of [...place.stops, ...place.spots]) {
      const where = `${place.id} ${spot.x},${spot.z}`;
      assert.ok(Math.abs(place.kerb(spot.x, spot.z).distance) < 0.01, where);
      assert.ok(place.kerb(spot.x + spot.nx * 4, spot.z + spot.nz * 4).distance > 3.9, where);
      const { i, j, dir } = spot.road, d = DIRS[dir], left = leftOf(dir);
      assert.ok(place.link(i, j, dir), where);
      assert.deepEqual([left.x + spot.nx, left.z + spot.nz], [0, 0]);
      const along = (spot.x - place.xs[i]) * d.x + (spot.z - place.zs[j]) * d.z;
      assert.ok(along > 12 && along < place.lengthOf(spot.road) - 12, `${where} is ${along} along`);
      assert.ok(Math.abs((spot.x - place.xs[i]) * left.x + (spot.z - place.zs[j]) * left.z - 7.5) < 0.01, where);
    }
    assert.equal(new Set(place.stops.map((s) => `${s.x},${s.z}`)).size, 8);
    assert.ok(place.kerb(place.start.x, place.start.z).distance > 2);
  }
});
test("the bus never ends up on the pavement, however badly it is driven", () => {
  const { sim } = empty();
  for (let i = 0; i < 60 * 120; i++) {
    sim.step(DT, { throttle: 1, brake: 0, steer: Math.sin(i / 47) * 1.4, drift: i % 200 < 60 });
    assert.ok(kerb(sim.bus.x, sim.bus.z).distance > 0.5, `over the kerb at ${i}`);
    assert.ok(Number.isFinite(sim.bus.x + sim.bus.z + sim.bus.heading));
  }
});

test("hitting the kerb stops the bus but is not a crash, and riders don't mind", () => {
  const { sim, seen } = empty();
  sim.riders = [rider({ dest: 0 })];
  Object.assign(sim.bus, { heading: Math.PI / 2, vx: 20, vz: 0 });
  run(sim, 1, GO);
  assert.ok(seen("scrape") > 0);
  assert.equal(sim.crashes, 0);
  assert.ok(sim.riders[0].mood > 0.95);
});

test("the bus on the title screen turns corners without touching the kerb, and hardly ever hits anyone", () => {
  for (const place of [kowloon, hills, island]) {
    let crashes = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { sim, seen } = start(seed, { place }), driver = new Driver(CAREFUL);
      for (let t = 0; t < 60; t += DT) sim.step(DT, driver.drive(sim, DT));
      assert.equal(seen("scrape"), 0, `${place.id} ${seed}`);
      crashes += sim.crashes;
    }
    assert.ok(crashes <= 2, `${place.id}: ${crashes} crashes`);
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

test("the highway has a higher limit", () => {
  const { sim } = empty({ place: hills });
  assert.equal(sim.limit(hills.spots.find((s) => hills.isFastRoad(s.road))!), FAST_LIMIT);
  assert.equal(sim.limit(hills.spots[0]), LIMIT);
});

test("traffic keeps moving, on the road and apart", () => {
  for (const place of [kowloon, hills, island]) {
    const { sim } = start(5, { place });
    // Parked out of the way in a corner
    Object.assign(sim.bus, { x: place.xs[0] - 6, z: place.zs[place.zs.length - 1] + 6 });
    const moved = new Map(sim.traffic.cars.map((c) => [c.id, 0]));
    let overlaps = 0;
    for (let i = 0; i < 60 * 150; i++) {
      const before = sim.traffic.cars.map((c) => [c.x, c.z]);
      sim.step(DT, IDLE);
      sim.traffic.cars.forEach((c, n) => {
        const step = Math.hypot(c.x - before[n][0], c.z - before[n][1]);
        assert.ok(step < 0.6, "cars never jump");
        moved.set(c.id, moved.get(c.id)! + step);
        if (i % 10 === 0) assert.ok(place.kerb(c.x, c.z).distance > 0.5, `${place.id} car at ${c.x},${c.z}`);
        for (const other of sim.traffic.cars.slice(n + 1)) if (Math.hypot(other.x - c.x, other.z - c.z) < 1.6) overlaps++;
      });
    }
    for (const [id, distance] of moved) assert.ok(distance > 250, `${place.id} car ${id} only went ${distance.toFixed(0)} m`);
    assert.ok(overlaps < 60 * 25, `${overlaps} overlaps`);
  }
});

test("rivals take waiting passengers, but never a regular", () => {
  let stolen = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { sim, events } = start(seed, { regulars: [{ id: "fong", dest: 0 }] });
    Object.assign(sim.bus, { x: -174, z: 138 });
    run(sim, sim.length);
    for (const event of events) if (event.type === "stolen") {
      stolen++;
      assert.equal(event.group.regular, undefined);
    }
  }
  assert.ok(stolen > 6, `${stolen} taken`);
});

test("upgrades and weather change how the bus drives", () => {
  const pull = (engine: number) => {
    const { sim } = empty({ engine });
    run(sim, 3, GO);
    return sim.bus.forward;
  };
  assert.ok(pull(3) > pull(0) + 2);
  const stop = (options: Options) => {
    const { sim } = empty(options);
    sim.bus.vz = -15;
    const from = sim.bus.z;
    run(sim, 3, { ...IDLE, brake: 1 });
    return from - sim.bus.z;
  };
  assert.ok(stop({ brakes: 3 }) < stop({}) * 0.75);
  assert.ok(stop({ weather: "storm" }) > stop({ weather: "clear" }) * 1.15);
});

test("streets across the hill are level, and those up it climb smoothly", () => {
  for (const place of [kowloon, hills]) assert.deepEqual([place.steepest, place.high(-50), place.grade(-50)], [0, 0, 0]);
  const { zs, blocks, high, grade } = island;
  zs.forEach((z, j) => {
    for (const at of [-23, 0, 23]) assert.ok(Math.abs(grade(z + at)) < 1e-9, `${j} ${at}`);
    if (j) assert.ok(high(z) >= high(zs[j - 1]));
  });
  assert.ok(high(zs[0]) === 0 && high(zs[6]) > 40);
  for (let z = -200; z < 500; z += 0.5) assert.ok(Math.abs(high(z + 0.01) - high(z) - grade(z) * 0.01) < 1e-4 && grade(z) < 0.22, `${z}`);
  for (const { stops } of [island]) for (const { z, nx } of stops) assert.ok(!nx && !grade(z), "landmarks stand on the level");
  assert.equal(blocks.length, 17);
});

test("hills slow the bus down, more so when it is full, and it stays put when it stops on one", () => {
  const climb = (heading: number, riders = 0) => {
    const { sim } = empty({ place: island });
    Object.assign(sim.bus, { x: -168, z: 280, heading });
    sim.riders = Array.from({ length: riders }, (_, id) => rider({ id }));
    run(sim, 2.5, GO);
    return sim.bus.forward;
  };
  const [up, laden, down] = [climb(0), climb(0, SEATS), climb(Math.PI)];
  assert.ok(up > 8 && up > laden + 1 && down > up + 4, `${up} ${laden} ${down}`);
  const { sim } = empty({ place: island });
  Object.assign(sim.bus, { x: -168, z: 280, heading: 0 });
  run(sim, 5);
  assert.equal(sim.bus.z, 280);
});

test("trams keep to their loop and stop for passengers", () => {
  const { sim } = start(4, { place: island }), trams = sim.traffic.cars.filter((c) => c.kind === "tram"), { route, count } = island.trams!;
  Object.assign(sim.bus, { x: island.xs[0] - 5, z: 60 });
  assert.equal(trams.length, count);
  let held = 0;
  const visited = new Set<string>();
  for (let i = 0; i < 60 * 320; i++) {
    sim.step(DT, IDLE);
    for (const t of trams) {
      assert.ok(route.some((r) => r.i === t.i && r.j === t.j && r.dir === t.dir), `${t.i},${t.j},${t.dir}`);
      if (t.held) held++;
    }
    visited.add(`${trams[0].i},${trams[0].j},${trams[0].dir}`);
  }
  assert.equal(visited.size, route.length);
  assert.ok(held > 60 * 20);
});

test("savings can be spent once, and damaged saves are repaired", () => {
  const save = newSave();
  bank(save, "kowloon", 500);
  assert.equal(bank(save, "kowloon", -80).record, false);
  assert.equal(save.money, 500, "a bad shift never costs savings");
  assert.ok(buyPart(save, "engine"));
  assert.equal(save.money, 100);
  assert.ok(!buyPart(save, "engine"));
  assert.ok(!fit(save, "blossom"), "gifts cannot be bought");
  assert.ok(!fit(save, "jade"));
  save.money = 350;
  assert.ok(fit(save, "jade") && fit(save, "red") && fit(save, "jade"));
  assert.equal(save.money, 0);

  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  store(save, storage);
  assert.deepEqual(load(storage), save);
  data.set("yaulok-save", JSON.stringify({ money: -5, parts: { engine: 99 }, owned: ["nonsense", 4], fitted: { paint: "gold" }, best: null, stories: { fong: "x" } }));
  const fixed = load(storage);
  assert.equal(fixed.money, 0);
  assert.equal(fixed.parts.engine, PARTS.engine.prices.length);
  assert.equal(fixed.fitted.paint, "red");
  data.set("yaulok-save", "{broken");
  data.set("yaulok-best", "462");
  assert.equal(load(storage).best.kowloon, 462);
  assert.deepEqual(load({ getItem() { throw new Error("blocked"); }, setItem() {} }), newSave());
});

test("the daily shift is the same all day and differs between days", () => {
  const morning = dailyShift(new Date(2027, 0, 5, 0, 1)), evening = dailyShift(new Date(2027, 0, 5, 23, 59));
  assert.deepEqual(morning, evening);
  const month = Array.from({ length: 30 }, (_, day) => dailyShift(new Date(2027, 0, day + 1)));
  assert.equal(new Set(month.map((s) => s.seed)).size, 30);
  assert.equal(new Set(month.map((s) => s.place)).size, 3);
});

test("every story can be told to its end, and its gift exists", () => {
  for (const { id, place, dest, chapters, gift } of REGULARS) {
    assert.ok(PLACES[place].landmarks[dest]);
    assert.ok(chapters.length && chapters.every((c) => c.ride.length && c.bye));
    assert.ok(TRIMS.find((t) => t.id === gift)?.gift);
    assert.ok(waiting(place, { [id]: chapters.length - 1 }).some((r) => r.id === id));
    assert.ok(!waiting(place, { [id]: chapters.length }).some((r) => r.id === id));
  }
});

test("the radio warns about each police check once", () => {
  const { sim } = empty();
  const radio = new Radio(() => 0.5);
  sim.police = { spot: spots[0], until: 1e6, caught: false, told: false };
  assert.match(radio.listen(sim)!, /Flower Market/);
  assert.equal(radio.listen(sim), undefined);
});

const play = (seed: number, style: Style, place: Place) => {
  const regulars = REGULARS.filter((r) => r.place === place.id).map(({ id, dest }) => ({ id, dest }));
  const { sim, events } = start(seed, { place, regulars });
  const driver = new Driver(style);
  while (!sim.finished) sim.step(DT, driver.drive(sim, DT));
  return { sim, met: events.filter((e) => e.type === "alighted" && e.rider.regular).length };
};

test("whole shifts can be played on every route, and better driving earns more", () => {
  const styles: [string, Style][] = [
    ["cautious", { pace: 8, corner: 5, lights: true }],
    ["steady", STEADY],
    ["quick", { pace: 18, corner: 9, lights: false }],
  ];
  for (const place of [kowloon, hills, island]) {
    const averages = styles.map(([name, style]) => {
      const games = Array.from({ length: 8 }, (_, n) => play(n + 1, style, place));
      const mean = (pick: (s: Sim) => number) => games.reduce((sum, g) => sum + pick(g.sim), 0) / games.length;
      const takings = games.map((g) => g.sim.takings);
      console.log(`${place.id} ${name}: $${mean((g) => g.takings).toFixed(0)} (${Math.min(...takings)} to ${Math.max(...takings)}), ${mean((g) => g.carried).toFixed(0)} carried, ${mean((g) => g.crashes).toFixed(1)} crashes, ${mean((g) => g.fines).toFixed(1)} fines, ${(games.reduce((sum, g) => sum + g.met, 0) / games.length).toFixed(1)} regulars`);
      assert.ok(Math.min(...games.map((g) => g.sim.carried)) > 0, "nobody is ever left unable to play");
      return mean((g) => g.takings);
    });
    assert.ok(averages[1] > averages[0]);
    const friendly = Array.from({ length: 6 }, (_, n) => play(n + 1, { ...STEADY, friendly: true }, place));
    assert.ok(friendly.filter((g) => g.met).length >= 5, "regulars can nearly always be met and delivered");
    assert.equal(rank(place, -50), RANKS[0]);
    assert.equal(rank(place, 1e5), RANKS[4]);
  }
});