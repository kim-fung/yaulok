import assert from "node:assert/strict";
import { test } from "node:test";
import { Driver, STEADY, type Style } from "../src/bot.ts";
import { Attempt, MISSIONS, STAR_PAY, aims, mission } from "../src/missions.ts";
import { PLACES } from "../src/plan.ts";
import { award, load, newSave, store } from "../src/save.ts";
import { Sim, type Input } from "../src/sim.ts";

const DT = 1 / 60;
const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const QUICK: Style = { pace: 18, corner: 9, lights: false };

function begin(id: string) {
  const m = mission(id), attempt = new Attempt(m);
  const sim: Sim = new Sim((e) => attempt.hear(e), m.seed, { place: PLACES[m.place], weather: m.weather, length: m.seconds, police: false, ...m.options });
  return { m, sim, attempt };
}

/** Picks people up without letting anyone off, for filling the bus. */
class Gatherer extends Driver {
  override drive(sim: Sim, dt: number) {
    return super.drive(Object.create(sim, { wanted: { value: () => [] } }) as Sim, dt);
  }
}

function play(id: string, style: Style) {
  const { m, sim, attempt } = begin(id), driver = m.goal === "fill" ? new Gatherer(style) : new Driver(style);
  while (!attempt.over) {
    sim.step(DT, driver.drive(sim, DT));
    attempt.step(sim, DT);
  }
  return attempt;
}

test("every mission can be done, and none is won by sitting still", () => {
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
  for (const { id, stars } of MISSIONS) {
    assert.ok(stars[0] < stars[1] && stars[1] < stars[2]);
    assert.equal(aims(mission(id)).length, 3);
    const best = Math.max(...[STEADY, { ...STEADY, lights: false }, QUICK].map((style) => play(id, style).stars));
    assert.ok(best >= 1, `${id} was never done`);
    const { sim, attempt } = begin(id);
    while (!attempt.over) {
      sim.step(DT, IDLE);
      attempt.step(sim, DT);
    }
    assert.equal(attempt.stars, 0, id);
    assert.ok(attempt.summary.length > 5);
  }
});

test("missions start beside the right landmark with the right people aboard, and no police", () => {
  for (const { id, options } of MISSIONS) {
    const { sim } = begin(id);
    if (options?.from !== undefined) assert.ok(sim.beside(sim.place.stops[options.from]), id);
    assert.equal(sim.riders.length, (options?.aboard ?? []).reduce((sum, [, n]) => sum + n, 0));
    if (options?.quiet) assert.equal(sim.groups.length, 0);
    for (let t = 0; t < 60; t += DT) sim.step(DT, IDLE);
    assert.equal(sim.police, undefined);
  }
});

test("crashes, scrapes and speeding spill soup, and spilling too much ends it", () => {
  const { sim, attempt } = begin("soup");
  attempt.hear({ type: "scrape", force: 2 });
  attempt.hear({ type: "crash", force: 5, x: 0, z: 0 });
  assert.equal(attempt.soup, 64);
  Object.assign(sim.bus, { vx: 20 });
  for (let t = 0; t < 1; t += DT) attempt.step(sim, DT);
  assert.ok(attempt.soup < 56 && attempt.soup > 54);
  attempt.hear({ type: "crash", force: 5, x: 0, z: 0 });
  attempt.hear({ type: "crash", force: 5, x: 0, z: 0 });
  attempt.step(sim, DT);
  assert.ok(attempt.over);
  assert.equal(attempt.stars, 0);
});

test("each star is only paid for once, and stars are kept", () => {
  const save = newSave(), data = new Map<string, string>();
  assert.equal(award(save, "soup", 2, STAR_PAY), STAR_PAY * 2);
  assert.equal(award(save, "soup", 1, STAR_PAY), 0);
  assert.equal(award(save, "soup", 3, STAR_PAY), STAR_PAY);
  assert.equal(save.money, STAR_PAY * 3);
  const disk = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  store(save, disk);
  assert.equal(load(disk).stars.soup, 3);
  data.set("yaulok-save", JSON.stringify({ stars: { soup: 99, ferry: "x" } }));
  assert.deepEqual(load(disk).stars, { soup: 3, ferry: 0 });
});

test("wind moves a bus that is driving, and never one that is standing still", () => {
  const drift = (wind: number, vz: number) => {
    const sim = new Sim(() => {}, 1, { cars: 0, rivals: 0, quiet: true, wind });
    Object.assign(sim.bus, { x: 0, z: 60, heading: Math.PI, vx: 0, vz });
    for (let t = 0; t < 3; t += DT) sim.step(DT, vz ? { ...IDLE, throttle: 0.5 } : IDLE);
    return sim.bus.x;
  };
  assert.equal(drift(7, 0), 0);
  assert.ok(Math.abs(drift(0, -10)) < 0.01);
  assert.ok(Math.abs(drift(7, -10)) > 0.4);
});
