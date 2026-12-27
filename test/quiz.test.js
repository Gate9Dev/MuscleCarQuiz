const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  RULES,
  areTooAlike,
  buildRound,
  addSeconds,
  calculateScoreSeconds,
  getCarName,
  getBestTimeName,
  repairBestTimes,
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

test("the same car is never asked twice in a row", () => {
  for (let roundNumber = 0; roundNumber < 500; roundNumber++) {
    const carNames = buildRound(photos, 50).map((question) => getCarName(question.answer));
    carNames.slice(1).forEach((carName, index) => assert.notEqual(carName, carNames[index]));
  }
});

test("the score is the time used, and each wrong pick adds 3 seconds", () => {
  const settings = { secondsUsed: 2.54, startSeconds: 10 };
  assert.equal(calculateScoreSeconds({ ...settings, foundRightCar: true, wrongPickCount: 0 }), 2.5);
  assert.equal(calculateScoreSeconds({ ...settings, foundRightCar: true, wrongPickCount: 2 }), 8.5);
});

test("running out of time adds the full setting, even when the limit is shorter", () => {
  const timedOut = { foundRightCar: false, secondsUsed: 7, startSeconds: 10 };
  assert.equal(calculateScoreSeconds({ ...timedOut, wrongPickCount: 0 }), 10);
  assert.equal(calculateScoreSeconds({ ...timedOut, wrongPickCount: 1 }), 13);
});

test("adding times gives a clean decimal", () => {
  assert.equal(addSeconds(0.1, 0.2), 0.3);
});

test("best times are kept per number of questions and seconds setting", () => {
  assert.notEqual(getBestTimeName(20, 10), getBestTimeName(20, 5));
  assert.notEqual(getBestTimeName(20, 10), getBestTimeName(10, 10));
});

test("damaged saved best times are left out", () => {
  const name = getBestTimeName(20, 10);
  assert.deepEqual(repairBestTimes({ [name]: 84.3, other: "x", another: null, negative: -1 }), { [name]: 84.3 });
  for (const unusable of [null, undefined, 5, "x", []]) assert.deepEqual(repairBestTimes(unusable), {});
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

test("three first-try answers in a row shorten the time limit, down to 3 seconds", () => {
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
