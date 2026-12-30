import assert from "node:assert/strict";
import { test } from "node:test";
import { Driver } from "../src/bot.ts";
import { Lessons } from "../src/lessons.ts";
import { PLACES } from "../src/plan.ts";
import { Sim, type Input, type SimEvent } from "../src/sim.ts";

const DT = 1 / 60;
const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false };

test("a first shift's clock waits until someone gets on, then runs for its full length", () => {
  const events: SimEvent[] = [];
  const sim = new Sim((e) => events.push(e), 3, { patient: true, cars: 0, rivals: 0 });
  for (let t = 0; t < 60; t += DT) sim.step(DT, IDLE);
  assert.ok(sim.left > sim.length - 0.1);
  assert.equal(sim.police, undefined);
  const driver = new Driver();
  let begun = 0;
  while (!sim.finished) {
    sim.step(DT, driver.drive(sim, DT));
    if (!begun && sim.riders.length) begun = sim.time;
    assert.ok(sim.time < 400);
  }
  assert.ok(Math.abs(sim.time - begun - sim.length) < 0.1);
});

test("an ordinary shift's clock starts straight away", () => {
  const sim = new Sim(() => {}, 3);
  for (let t = 0; t < 10; t += DT) sim.step(DT, IDLE);
  assert.ok(Math.abs(sim.left - (sim.length - 10)) < 0.1);
});

test("the coach leads a new driver from setting off to the first fare, on many different nights", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const sim = new Sim(() => {}, seed, { patient: true }), driver = new Driver(), lessons = new Lessons(seed % 2 === 0);
    const said: string[] = [];
    let done = false;
    while (!sim.finished && !done) {
      const input = driver.drive(sim, DT);
      sim.step(DT, input);
      const lesson = lessons.watch(sim, input, DT);
      if (!lesson) done = true;
      else if (said.at(-1) !== lesson.text) said.push(lesson.text);
    }
    assert.ok(done, `seed ${seed} never finished`);
    assert.match(said[0], /to drive/);
    assert.ok(said.some((s) => /waving/.test(s)), `seed ${seed}: ${said.join(" / ")}`);
    assert.ok(said.some((s) => /Follow its label|shout when/.test(s)), `seed ${seed}: ${said.join(" / ")}`);
    assert.ok(said.length < 14, `seed ${seed} chattered: ${said.join(" / ")}`);
  }
});

test("the coach copes with passengers who have no landmark, and with driving past the first people", () => {
  const sim = new Sim(() => {}, 1, { patient: true, cars: 0, rivals: 0 }), lessons = new Lessons(true);
  sim.bus.vz = -5;
  lessons.watch(sim, IDLE, DT);
  Object.assign(sim.bus, { x: PLACES.kowloon.start.x, z: PLACES.kowloon.start.z, heading: 0, vx: 0, vz: 5 });
  assert.match(lessons.watch(sim, IDLE, DT)!.text, /anyone waving/);
  sim.riders.push({ id: 900, fare: 16, mood: 1, shoutAt: 1e6, told: false, reached: false });
  assert.match(lessons.watch(sim, IDLE, DT)!.text, /shout when they want to get off/);
});

test("the coach explains reversing to someone stuck against a wall, until they are free", () => {
  const sim = new Sim(() => {}, 1, { patient: true, cars: 0, rivals: 0 }), lessons = new Lessons(false);
  const push = { ...IDLE, throttle: 1 };
  for (let t = 0; t < 2; t += DT) lessons.watch(sim, push, DT);
  assert.match(lessons.watch(sim, IDLE, DT)!.text, /Hold S to go backwards/);
  sim.bus.forward = -2;
  assert.doesNotMatch(lessons.watch(sim, IDLE, DT)!.text, /backwards/);
});
