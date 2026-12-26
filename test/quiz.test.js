const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { RULES, buildRound, carName, cleanBests, cleanPace, lookAlike, nextPace, pointsFor } = require("../quiz.js");
const photos = require("../photos.js");

test("a round is 20 different cars, each with one right photo out of four", () => {
  for (let i = 0; i < 200; i++) {
    const round = buildRound(photos);
    assert.equal(round.length, 20);
    assert.equal(new Set(round.map((q) => carName(q.answer))).size, 20);
    for (const { answer, choices } of round) {
      assert.equal(choices.length, 4);
      assert.equal(choices.filter((c) => c === answer).length, 1);
      choices.forEach((a, x) => choices.slice(x + 1).forEach((b) => assert.ok(!lookAlike(a, b))));
    }
  }
});

test("every round length has that many questions and never repeats a photo", () => {
  for (const length of RULES.roundLengths) {
    for (let i = 0; i < 50; i++) {
      const round = buildRound(photos, Math.random, length);
      assert.equal(round.length, length);
      assert.equal(new Set(round.map((q) => q.answer)).size, length);
    }
  }
});

test("best scores are kept per round length, and the old single best counts for 20", () => {
  assert.deepEqual(cleanBests(null, 3100), { 20: 3100 });
  assert.deepEqual(cleanBests({ 10: 1500, 20: "x", 7: 1 }, 3100), { 10: 1500 });
  assert.deepEqual(cleanBests(null, null), {});
  assert.deepEqual(cleanBests(5, null), {});
});

test("points reward the right car and speed, and wrong picks cost points", () => {
  assert.equal(pointsFor({ found: true, wrong: 0, used: 0 }), 200);
  assert.equal(pointsFor({ found: true, wrong: 0, used: 2.5 }), 175);
  assert.equal(pointsFor({ found: true, wrong: 2, used: 5 }), 50);
  assert.equal(pointsFor({ found: true, wrong: 0, used: 25 }), 100);
  assert.equal(pointsFor({ found: false, wrong: 0, used: 10 }), 0);
  assert.equal(pointsFor({ found: false, wrong: 1, used: 10 }), -50);
});

test("damaged saved timers fall back to one that works", () => {
  const fresh = { start: 10, limit: 10, streak: 0 };
  for (const bad of [null, undefined, {}, 5, "x", [], { start: "x", limit: null }, { start: 0, limit: 0 }]) {
    assert.deepEqual(cleanPace(bad), fresh);
  }
  assert.deepEqual(cleanPace({ start: 20, limit: null, streak: 9 }), { start: 20, limit: 20, streak: 0 });
  assert.deepEqual(cleanPace({ start: 20, limit: 12.5, streak: 2 }), { start: 20, limit: 12.5, streak: 2 });
});

test("three first-try answers in a row shorten the timer, down to 3 seconds", () => {
  const good = { found: true, wrong: 0 };
  let pace = { start: 10, limit: 10, streak: 0 };
  pace = nextPace(nextPace(pace, good), good);
  assert.equal(pace.limit, 10);
  pace = nextPace(pace, good);
  assert.deepEqual(pace, { start: 10, limit: 9.5, streak: 0 });
  for (let i = 0; i < 100; i++) pace = nextPace(pace, good);
  assert.equal(pace.limit, 3);
});

test("a wrong pick breaks the streak and a timeout gives time back, up to the start", () => {
  assert.deepEqual(nextPace({ start: 10, limit: 8, streak: 2 }, { found: true, wrong: 1 }), { start: 10, limit: 8, streak: 0 });
  assert.equal(nextPace({ start: 10, limit: 8, streak: 2 }, { found: false, wrong: 0 }).limit, 8.5);
  assert.equal(nextPace({ start: 10, limit: 10, streak: 0 }, { found: false, wrong: 0 }).limit, 10);
});

test("every photo exists and carries its credit", () => {
  for (const p of photos) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", p.file)), p.file);
    for (const key of ["make", "model", "author", "license", "source"]) assert.ok(p[key], `${p.file} ${key}`);
  }
});
