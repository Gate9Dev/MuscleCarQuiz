/*
 * quiz.js: the rules of the quiz.
 *
 * This file decides which cars are asked, how many points an answer earns and
 * how fast the timer runs. It never touches the page, so the tests in
 * test/quiz.test.js can check the rules without a browser. Everything you see
 * on screen is in app.js.
 *
 * Words used in this file:
 *   photo       One entry from photos.js: { make, model, file, author, ... }.
 *   car name    Make and model together, such as "Ford Mustang". Most cars have
 *               several photos.
 *   question    { answer, choices }. `choices` is four photos, and `answer` is
 *               the one that matches the car name being asked.
 *   timer pace  { start, limit, streak }, which describes the player's timer:
 *                 start   the seconds per car chosen with the slider
 *                 limit   the seconds per car right now, after any speeding up
 *                 streak  first-try answers in a row since the last change
 *               The browser saves these three names, so renaming them would
 *               reset the timer of everyone who has played before.
 */

// The function around this file keeps its names private. Only the ones listed
// at the very bottom can be used by app.js and the tests.
(function defineQuizRules() {
  // Change the numbers here to change how the quiz plays.
  const RULES = {
    // Rounds
    roundLengths: [10, 20, 30, 50], // the choices on the start screen
    defaultRoundLength: 20,
    choicesPerQuestion: 4,

    // Points
    pointsForRightCar: 100,
    maxSpeedPoints: 100, // extra points for an instant answer
    secondsUntilNoSpeedPoints: 10, // the extra points shrink to 0 by this time
    pointsLostPerWrongPick: 50,

    // Timer
    minStartSeconds: 5,
    maxStartSeconds: 30,
    defaultStartSeconds: 10,
    fastestSeconds: 3, // the timer never gets shorter than this
    firstTryAnswersToSpeedUp: 3, // this many in a row make the timer shorter
    secondsPerTimerChange: 0.5,
  };

  // ---------------------------------------------------------------------------
  // Cars and photos
  // ---------------------------------------------------------------------------

  /** Returns the name the quiz asks for, such as "Ford Mustang". */
  function getCarName(photo) {
    return `${photo.make} ${photo.model}`;
  }

  /**
   * Tells whether two photos are too alike to be choices in the same question.
   * That is true for two photos of the same car, and for cars with the same
   * `family` in photos.js, which share a body and are hard to tell apart.
   */
  function areTooAlike(firstPhoto, secondPhoto) {
    const isSameCar = getCarName(firstPhoto) === getCarName(secondPhoto);
    const isSameFamily = Boolean(firstPhoto.family) && firstPhoto.family === secondPhoto.family;
    return isSameCar || isSameFamily;
  }

  /**
   * Returns a copy of a list in random order (a "Fisher-Yates" shuffle).
   * `getRandomNumber` works like Math.random. Tests can pass their own version
   * to get the same order every time.
   */
  function shuffleList(list, getRandomNumber = Math.random) {
    const shuffledList = list.slice();
    // Walk from the end to the start, swapping each item with a random one
    // that is at or before its own position.
    for (let index = shuffledList.length - 1; index > 0; index--) {
      const randomIndex = Math.floor(getRandomNumber() * (index + 1));
      const itemToMove = shuffledList[index];
      shuffledList[index] = shuffledList[randomIndex];
      shuffledList[randomIndex] = itemToMove;
    }
    return shuffledList;
  }

  // ---------------------------------------------------------------------------
  // Building a round of questions
  // ---------------------------------------------------------------------------

  /** Groups photos by car: a Map from car name to that car's photos, shuffled. */
  function groupPhotosByCarName(photos, getRandomNumber) {
    const photosByCarName = new Map();
    for (const photo of shuffleList(photos, getRandomNumber)) {
      const carName = getCarName(photo);
      if (!photosByCarName.has(carName)) photosByCarName.set(carName, []);
      photosByCarName.get(carName).push(photo);
    }
    return photosByCarName;
  }

  /**
   * Picks which car each question asks about. Every car is used once before any
   * car is used again, so a car repeats only when the round has more questions
   * than there are cars.
   */
  function pickCarNamesToAsk(allCarNames, questionCount, getRandomNumber) {
    const carNamesToAsk = [];
    while (carNamesToAsk.length < questionCount) {
      carNamesToAsk.push(...shuffleList(allCarNames, getRandomNumber));
    }
    return carNamesToAsk.slice(0, questionCount);
  }

  /** Returns the right photo and three photos of other cars, in random order. */
  function pickChoices(answerPhoto, photos, getRandomNumber) {
    const choices = [answerPhoto];
    for (const candidatePhoto of shuffleList(photos, getRandomNumber)) {
      if (choices.length === RULES.choicesPerQuestion) break;
      const isTooAlike = choices.some((choice) => areTooAlike(choice, candidatePhoto));
      if (!isTooAlike) choices.push(candidatePhoto);
    }
    if (choices.length < RULES.choicesPerQuestion) {
      throw new Error("Not enough different cars for a question");
    }
    return shuffleList(choices, getRandomNumber);
  }

  /** Builds the full list of questions for one round. */
  function buildRound(photos, questionCount = RULES.defaultRoundLength, getRandomNumber = Math.random) {
    const photosByCarName = groupPhotosByCarName(photos, getRandomNumber);
    const carNamesToAsk = pickCarNamesToAsk([...photosByCarName.keys()], questionCount, getRandomNumber);
    const timesAskedByCarName = new Map();

    return carNamesToAsk.map((carName) => {
      // When a car comes up again, move on to its next photo.
      const timesAsked = timesAskedByCarName.get(carName) ?? 0;
      timesAskedByCarName.set(carName, timesAsked + 1);

      const photosOfThisCar = photosByCarName.get(carName);
      // The remainder (%) goes back to the first photo after the last one.
      const answer = photosOfThisCar[timesAsked % photosOfThisCar.length];
      return { answer, choices: pickChoices(answer, photos, getRandomNumber) };
    });
  }

  // ---------------------------------------------------------------------------
  // Points
  // ---------------------------------------------------------------------------

  /**
   * Returns the extra points for speed. They depend only on how long the answer
   * took, not on the timer setting, so a shorter timer never costs points.
   */
  function calculateSpeedPoints(secondsUsed) {
    const shareOfPointsLeft = Math.max(0, 1 - secondsUsed / RULES.secondsUntilNoSpeedPoints);
    return Math.round(RULES.maxSpeedPoints * shareOfPointsLeft);
  }

  /**
   * Returns the points for one question. The result can be below zero, because
   * wrong picks cost points even when the player never finds the right car.
   */
  function calculatePoints({ foundRightCar, wrongPickCount, secondsUsed }) {
    const pointsEarned = foundRightCar ? RULES.pointsForRightCar + calculateSpeedPoints(secondsUsed) : 0;
    return pointsEarned - wrongPickCount * RULES.pointsLostPerWrongPick;
  }

  // ---------------------------------------------------------------------------
  // Timer pace (see the top of this file for what it holds)
  // ---------------------------------------------------------------------------

  /** Returns a fresh timer that has not sped up yet. */
  function createTimerPace(startSeconds) {
    return { start: startSeconds, limit: startSeconds, streak: 0 };
  }

  /** Makes the timer half a second shorter, and starts counting a new streak. */
  function speedUpTimer(timerPace) {
    const shorterLimit = timerPace.limit - RULES.secondsPerTimerChange;
    return { ...timerPace, limit: Math.max(RULES.fastestSeconds, shorterLimit), streak: 0 };
  }

  /** Gives half a second back, but never more than the player's own setting. */
  function slowDownTimer(timerPace) {
    const longerLimit = timerPace.limit + RULES.secondsPerTimerChange;
    return { ...timerPace, limit: Math.min(timerPace.start, longerLimit), streak: 0 };
  }

  /** Returns the timer pace to use after a question has been answered. */
  function updateTimerPace(timerPace, { foundRightCar, wrongPickCount }) {
    if (!foundRightCar) return slowDownTimer(timerPace);
    if (wrongPickCount > 0) return { ...timerPace, streak: 0 };

    const newStreak = timerPace.streak + 1;
    if (newStreak >= RULES.firstTryAnswersToSpeedUp) return speedUpTimer(timerPace);
    return { ...timerPace, streak: newStreak };
  }

  // ---------------------------------------------------------------------------
  // Checking saved data
  //
  // Data saved in the browser can be missing, damaged or from an older version.
  // These functions keep what is usable and replace the rest.
  // ---------------------------------------------------------------------------

  /** Tells whether a value is a real number from `lowest` to `highest`. */
  function isNumberInRange(value, lowest, highest) {
    return Number.isFinite(value) && value >= lowest && value <= highest;
  }

  /** Turns a saved timer pace into one that is safe to use. */
  function repairTimerPace(savedPace) {
    const { start, limit, streak } = savedPace ?? {};
    if (!isNumberInRange(start, RULES.minStartSeconds, RULES.maxStartSeconds)) {
      return createTimerPace(RULES.defaultStartSeconds);
    }
    const isLimitUsable = isNumberInRange(limit, RULES.fastestSeconds, start);
    const isStreakUsable = Number.isInteger(streak) && isNumberInRange(streak, 0, RULES.firstTryAnswersToSpeedUp - 1);
    return {
      start,
      limit: isLimitUsable ? limit : start,
      streak: isStreakUsable ? streak : 0,
    };
  }

  /**
   * Turns saved best scores into an object that is safe to use. It holds one
   * score per round length, such as { 10: 1500, 20: 3100 }.
   *
   * The first version of the quiz had only 20-question rounds and saved a single
   * number. `oldSingleBestScore` is that number, and it counts for 20 questions.
   */
  function repairBestScores(savedBestScores, oldSingleBestScore) {
    const bestScores = {};
    for (const roundLength of RULES.roundLengths) {
      const savedScore = savedBestScores?.[roundLength];
      if (Number.isFinite(savedScore)) bestScores[roundLength] = savedScore;
    }
    if (!savedBestScores && Number.isFinite(oldSingleBestScore)) bestScores[20] = oldSingleBestScore;
    return bestScores;
  }

  /** Returns the saved round length, or the default when it isn't one we offer. */
  function repairRoundLength(savedRoundLength) {
    return RULES.roundLengths.includes(savedRoundLength) ? savedRoundLength : RULES.defaultRoundLength;
  }

  // ---------------------------------------------------------------------------
  // What other files can use
  // ---------------------------------------------------------------------------

  const publicFunctions = {
    RULES,
    getCarName,
    areTooAlike,
    shuffleList,
    buildRound,
    calculatePoints,
    createTimerPace,
    updateTimerPace,
    repairTimerPace,
    repairBestScores,
    repairRoundLength,
  };

  // The tests run in Node, which loads files with `module.exports`. A browser
  // has no `module`, so there app.js finds the rules as the global `QuizRules`.
  if (typeof module !== "undefined") {
    module.exports = publicFunctions;
  } else {
    globalThis.QuizRules = publicFunctions;
  }
})();
