// Quiz rules with no page code, so they can be tested on their own.
(function (root) {
  const RULES = {
    roundLengths: [10, 20, 30, 50],
    usualLength: 20,
    choices: 4,
    rightPoints: 100, // for finding the right car
    speedPoints: 100, // extra for an instant answer, shrinking to 0 at speedSeconds
    speedSeconds: 10, // fixed, so the same answer time earns the same on any timer
    wrongPenalty: 50, // for each wrong pick
    streakToSpeedUp: 3, // first-try answers in a row that shorten the timer
    stepSeconds: 0.5,
    fastestSeconds: 3,
    startSeconds: { min: 5, max: 30, usual: 10 },
  };

  function shuffle(list, random = Math.random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  const carName = (photo) => `${photo.make} ${photo.model}`;

  // Cars in the same `family` share a body and look nearly alike, so they never
  // appear as choices for the same question.
  const lookAlike = (a, b) =>
    carName(a) === carName(b) || Boolean(a.family && a.family === b.family);

  // Each question is { answer, choices }, and no car is asked twice until every
  // car has been asked once.
  function buildRound(photos, random = Math.random, length = RULES.usualLength) {
    const byCar = new Map();
    for (const photo of shuffle(photos, random)) {
      const name = carName(photo);
      if (!byCar.has(name)) byCar.set(name, []);
      byCar.get(name).push(photo);
    }
    const names = [];
    while (names.length < length) names.push(...shuffle([...byCar.keys()], random));

    const asked = new Map();
    return names.slice(0, length).map((name) => {
      const own = byCar.get(name);
      const turn = asked.get(name) || 0;
      asked.set(name, turn + 1);
      const answer = own[turn % own.length];

      const choices = [answer];
      for (const photo of shuffle(photos, random)) {
        if (choices.length === RULES.choices) break;
        if (!choices.some((c) => lookAlike(c, photo))) choices.push(photo);
      }
      if (choices.length < RULES.choices) throw new Error("Not enough different cars for a question");
      return { answer, choices: shuffle(choices, random) };
    });
  }

  function pointsFor({ found, wrong, used }) {
    const earned = found
      ? RULES.rightPoints + Math.round(RULES.speedPoints * Math.max(0, 1 - used / RULES.speedSeconds))
      : 0;
    return earned - wrong * RULES.wrongPenalty;
  }

  // Saved data can be damaged, so anything unusable falls back to a fresh timer.
  function cleanPace(saved) {
    const { min, max, usual } = RULES.startSeconds;
    const { start, limit, streak } = saved ?? {};
    if (!Number.isFinite(start) || start < min || start > max) return { start: usual, limit: usual, streak: 0 };
    const limitOk = Number.isFinite(limit) && limit >= RULES.fastestSeconds && limit <= start;
    const streakOk = Number.isInteger(streak) && streak >= 0 && streak < RULES.streakToSpeedUp;
    return { start, limit: limitOk ? limit : start, streak: streakOk ? streak : 0 };
  }

  // Best scores are kept for each round length, as { 20: 3100 }. The first version
  // saved one number, always from a round of 20.
  function cleanBests(saved, oldBest) {
    const bests = {};
    for (const length of RULES.roundLengths) {
      if (Number.isFinite(saved?.[length])) bests[length] = saved[length];
    }
    if (!saved && Number.isFinite(oldBest)) bests[20] = oldBest;
    return bests;
  }

  // pace = { start, limit, streak }. The timer shortens after a run of first-try
  // answers and gives half a second back when time runs out.
  function nextPace(pace, { found, wrong }) {
    if (!found) {
      return { ...pace, limit: Math.min(pace.start, pace.limit + RULES.stepSeconds), streak: 0 };
    }
    if (wrong) return { ...pace, streak: 0 };
    const streak = pace.streak + 1;
    if (streak < RULES.streakToSpeedUp) return { ...pace, streak };
    return { ...pace, limit: Math.max(RULES.fastestSeconds, pace.limit - RULES.stepSeconds), streak: 0 };
  }

  const api = { RULES, shuffle, carName, lookAlike, buildRound, pointsFor, cleanPace, cleanBests, nextPace };
  if (typeof module !== "undefined") module.exports = api;
  else root.Quiz = api;
})(globalThis);
