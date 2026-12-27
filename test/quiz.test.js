const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  RULES,
  areTooAlike,
  buildRound,
  calculatePoints,
  getCarName,
  repairBestScores,
  repairRoundLength,
  repairTimerPace,
  updateTimerPace,
} = require("../quiz.js");
const photos = require("../photos.js");

test("a round is 20 different cars, each with one right photo out of four", () => {
  for (let i = 0; i < 200; i++) {
    const round = buildRound(photos);
    assert.equal(round.length, 20);
    assert.equal(new Set(round.map((question) => getCarName(question.answer))).size, 20);
    for (const { answer, choices } of round) {
      assert.equal(choices.length, 4);
      assert.equal(choices.filter((choice) => choice === answer).length, 1);
      choices.forEach((photo, index) => {
        const laterPhotos = choices.slice(index + 1);
        assert.ok(!laterPhotos.some((laterPhoto) => areTooAlike(photo, laterPhoto)));
      });
    }
  }
});

test("every round length has that many questions and never repeats a photo", () => {
  for (const length of RULES.roundLengths) {
    for (let i = 0; i < 50; i++) {
      const round = buildRound(photos, length);
      assert.equal(round.length, length);
      assert.equal(new Set(round.map((question) => question.answer)).size, length);
    }
  }
});

test("best scores are kept per round length, and the old single best counts for 20", () => {
  assert.deepEqual(repairBestScores(null, 3100), { 20: 3100 });
  assert.deepEqual(repairBestScores({ 10: 1500, 20: "x", 7: 1 }, 3100), { 10: 1500 });
  assert.deepEqual(repairBestScores(null, null), {});
  assert.deepEqual(repairBestScores(5, null), {});
});

test("points reward the right car and speed, and wrong picks cost points", () => {
  assert.equal(calculatePoints({ foundRightCar: true, wrongPickCount: 0, secondsUsed: 0 }), 200);
  assert.equal(calculatePoints({ foundRightCar: true, wrongPickCount: 0, secondsUsed: 2.5 }), 175);
  assert.equal(calculatePoints({ foundRightCar: true, wrongPickCount: 2, secondsUsed: 5 }), 50);
  assert.equal(calculatePoints({ foundRightCar: true, wrongPickCount: 0, secondsUsed: 25 }), 100);
  assert.equal(calculatePoints({ foundRightCar: false, wrongPickCount: 0, secondsUsed: 10 }), 0);
  assert.equal(calculatePoints({ foundRightCar: false, wrongPickCount: 1, secondsUsed: 10 }), -50);
});

test("damaged saved timers fall back to one that works", () => {
  const fresh = { start: 10, limit: 10, streak: 0 };
  for (const bad of [null, undefined, {}, 5, "x", [], { start: "x", limit: null }, { start: 0, limit: 0 }]) {
    assert.deepEqual(repairTimerPace(bad), fresh);
  }
  assert.deepEqual(repairTimerPace({ start: 20, limit: null, streak: 9 }), { start: 20, limit: 20, streak: 0 });
  assert.deepEqual(repairTimerPace({ start: 20, limit: 12.5, streak: 2 }), { start: 20, limit: 12.5, streak: 2 });
});

test("a round length that isn't offered falls back to 20", () => {
  assert.equal(repairRoundLength(50), 50);
  for (const unusable of [null, undefined, 7, "20", {}]) assert.equal(repairRoundLength(unusable), 20);
});

test("three first-try answers in a row shorten the timer, down to 3 seconds", () => {
  const firstTryAnswer = { foundRightCar: true, wrongPickCount: 0 };
  let timerPace = { start: 10, limit: 10, streak: 0 };
  timerPace = updateTimerPace(updateTimerPace(timerPace, firstTryAnswer), firstTryAnswer);
  assert.equal(timerPace.limit, 10);
  timerPace = updateTimerPace(timerPace, firstTryAnswer);
  assert.deepEqual(timerPace, { start: 10, limit: 9.5, streak: 0 });
  for (let i = 0; i < 100; i++) timerPace = updateTimerPace(timerPace, firstTryAnswer);
  assert.equal(timerPace.limit, 3);
});

test("a wrong pick breaks the streak and a timeout gives time back, up to the start", () => {
  assert.deepEqual(updateTimerPace({ start: 10, limit: 8, streak: 2 }, { foundRightCar: true, wrongPickCount: 1 }), { start: 10, limit: 8, streak: 0 });
  assert.equal(updateTimerPace({ start: 10, limit: 8, streak: 2 }, { foundRightCar: false, wrongPickCount: 0 }).limit, 8.5);
  assert.equal(updateTimerPace({ start: 10, limit: 10, streak: 0 }, { foundRightCar: false, wrongPickCount: 0 }).limit, 10);
});

test("every photo exists and carries its credit", () => {
  for (const photo of photos) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", photo.file)), photo.file);
    for (const key of ["make", "model", "author", "license", "source"]) assert.ok(photo[key], `${photo.file} ${key}`);
  }
});
