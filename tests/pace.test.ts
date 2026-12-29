import assert from "node:assert/strict";
import { test } from "node:test";
import { Pace } from "../src/pace.ts";

/** What each level costs next to the best, as on a phone. The last has no finishing effects. */
const COSTS = [1, 0.69, 0.44, 0.32, 0.25, 0.2];

/** Plays for a while on a device that needs this long for the best picture, and never goes faster than its limit. Gives the level at each second. */
function play(pace: Pace, seconds: number, best: number, { fixed = 0.004, limit = 1 / 60 } = {}) {
  const levels: number[] = [];
  let time = 0;
  while (time < seconds) {
    const dt = Math.max(limit, fixed + best * COSTS[pace.level]);
    pace.watch(dt);
    time += dt;
    levels[Math.floor(time)] = pace.level;
  }
  return levels;
}

test("a fast phone keeps the best picture", () => {
  assert.ok(play(new Pace(6), 120, 0.009).every((level) => level === 0));
});

test("a slower phone gives up only as much sharpness as it needs", () => {
  const levels = play(new Pace(6), 300, 0.03);
  assert.equal(levels[8], 2, "and soon");
  assert.ok(levels.slice(8).filter((level) => level === 2).length > 270, "without hunting about");
});

test("a very slow phone goes all the way down, and stays there", () => {
  const levels = play(new Pace(6), 90, 0.16);
  assert.ok(levels.slice(25).every((level) => level === 5));
});

test("a hopelessly slow one does too", () => {
  assert.equal(play(new Pace(6), 90, 0.9).at(-1), 5);
});

test("effects stay on unless it is really rough", () => {
  assert.equal(play(new Pace(6), 90, 0.07).at(-1), 4);
});

test("saving power at 30 frames a second doesn't cost any quality", () => {
  const levels = play(new Pace(6), 600, 0.009, { limit: 1 / 30 });
  assert.ok(levels.filter((level) => level === 0).length > 560);
});

test("a phone that gets hot is helped soon, even after a long time at 30", () => {
  const pace = new Pace(6);
  play(pace, 600, 0.009, { limit: 1 / 30 });
  const before = pace.level, levels = play(pace, 30, 0.06);
  assert.equal(before, 0);
  assert.ok(levels[8] > 0 && levels[29] >= 3);
});

test("detail comes back once a slow spell is over", () => {
  const pace = new Pace(6);
  play(pace, 20, 0.06);
  assert.ok(pace.level > 1);
  assert.equal(play(pace, 180, 0.009).at(-1), 0);
});

test("a screen that can only show 60 or 30 finds the first level that reaches 60", () => {
  const pace = new Pace(6);
  for (let time = 0; time < 24;) {
    const dt = 0.004 + 0.036 * COSTS[pace.level] <= 1 / 60 ? 1 / 60 : 1 / 30;
    pace.watch(dt);
    time += dt;
  }
  assert.equal(pace.level, 3);
});

test("pauses don't count", () => {
  const pace = new Pace(6);
  for (let i = 0; i < 50; i++) {
    pace.watch(1.5);
    pace.watch(1 / 60);
  }
  assert.equal(pace.level, 0);
});

test("a level that no longer exists is put right", () => {
  assert.equal(new Pace(3, 9).level, 2);
  assert.equal(new Pace(3, -1).level, 0);
});