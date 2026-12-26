// Quiz rules with no page code, so they can be tested on their own.
(function (root) {
  const RULES = {
    roundLength: 20,
    choices: 4,
    rightPoints: 100, // for finding the right car
    speedPoints: 100, // extra, scaled by the share of the timer left
    wrongPenalty: 50, // for each wrong pick
    streakToSpeedUp: 3, // first-try answers in a row that shorten the timer
    stepSeconds: 0.5,
    fastestSeconds: 3,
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
  function buildRound(photos, random = Math.random, length = RULES.roundLength) {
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

  function pointsFor({ found, wrong, secondsLeft, limit }) {
    const earned = found
      ? RULES.rightPoints + Math.round(RULES.speedPoints * Math.max(0, Math.min(1, secondsLeft / limit)))
      : 0;
    return earned - wrong * RULES.wrongPenalty;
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

  const api = { RULES, shuffle, carName, lookAlike, buildRound, pointsFor, nextPace };
  if (typeof module !== "undefined") module.exports = api;
  else root.Quiz = api;
})(globalThis);
