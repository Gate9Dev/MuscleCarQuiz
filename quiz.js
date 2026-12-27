/*
 * quiz.js: the rules of the quiz.
 *
 * This file decides which cars are asked, how many seconds an answer adds to the
 * score and how long the time limit is. It never touches the page, so the tests
 * in test/quiz.test.js can check the rules without a browser. Everything you see
 * on screen is in app.js.
 *
 * Words used in this file:
 *   photo       One entry from photos.js: { make, model, file, author, ... }.
 *   car name    Make and model together, such as "Ford Mustang". Most cars have
 *               several photos.
 *   question    { answer, choices }. `choices` is four photos, and `answer` is
 *               the one that matches the car name being asked.
 *   timer pace  { start, limit, streak }, which describes the player's time limit:
 *                 start   the seconds per car chosen with the slider
 *                 limit   the seconds per car right now, after getting shorter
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

    // Score, which is the total time of the round, so lower is better
    secondsAddedPerWrongPick: 3,

    // Time limit
    minStartSeconds: 5,
    maxStartSeconds: 30,
    defaultStartSeconds: 10,
    fastestSeconds: 3, // the time limit never gets shorter than this
    firstTryAnswersToShorten: 3, // this many in a row make the limit shorter
    secondsPerLimitChange: 0.5,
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
      const nextCarNames = shuffleList(allCarNames, getRandomNumber);
      carNamesToAsk.push(...avoidStartingWith(carNamesToAsk.at(-1), nextCarNames));
    }
    return carNamesToAsk.slice(0, questionCount);
  }

  /**
   * Moves the first name to the end when it is `previousCarName`. Without this,
   * the last car of one shuffle could also be the first car of the next one, and
   * the player would get the same car twice in a row.
   */
  function avoidStartingWith(previousCarName, carNames) {
    const [firstCarName, ...otherCarNames] = carNames;
    return firstCarName === previousCarName ? [...otherCarNames, firstCarName] : carNames;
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
  // Score
  //
  // The score is the total time of the round in seconds. Lower is better.
  // ---------------------------------------------------------------------------

  /**
   * Rounds to one decimal, which is what the player sees. Rounding every time
   * before adding it makes the total match the times shown for each car. It also
   * hides the tiny errors that computers make when they add decimals.
   */
  function roundToTenth(seconds) {
    return Math.round(seconds * 10) / 10;
  }

  /**
   * Returns the seconds that one question adds to the score.
   *
   * When time ran out, that is the player's full setting (`startSeconds`), even
   * if the time limit has become shorter since. Otherwise a shorter limit would
   * make missing a car cheaper.
   */
  function calculateScoreSeconds({ foundRightCar, wrongPickCount, secondsUsed, startSeconds }) {
    const secondsForAnswer = foundRightCar ? secondsUsed : startSeconds;
    return roundToTenth(secondsForAnswer + calculateWrongPickSeconds(wrongPickCount));
  }

  /** Returns the seconds added for a number of wrong picks. */
  function calculateWrongPickSeconds(wrongPickCount) {
    return wrongPickCount * RULES.secondsAddedPerWrongPick;
  }

  /** Adds up seconds without the tiny errors of adding decimals. */
  function addSeconds(firstSeconds, secondSeconds) {
    return roundToTenth(firstSeconds + secondSeconds);
  }

  /**
   * Returns the name under which a best time is kept. Best times are separate for
   * each number of questions and seconds setting, because those change how long
   * a round can take.
   */
  function getBestTimeName(roundLength, startSeconds) {
    return `${roundLength} questions, ${startSeconds} seconds`;
  }

  // ---------------------------------------------------------------------------
  // Timer pace (see the top of this file for what it holds)
  // ---------------------------------------------------------------------------

  /** Returns a fresh time limit that has not become shorter yet. */
  function createTimerPace(startSeconds) {
    return { start: startSeconds, limit: startSeconds, streak: 0 };
  }

  /** Makes the time limit half a second shorter, and starts counting a new streak. */
  function shortenTimeLimit(timerPace) {
    const shorterLimit = timerPace.limit - RULES.secondsPerLimitChange;
    return { ...timerPace, limit: Math.max(RULES.fastestSeconds, shorterLimit), streak: 0 };
  }

  /** Gives half a second back, but never more than the player's own setting. */
  function lengthenTimeLimit(timerPace) {
    const longerLimit = timerPace.limit + RULES.secondsPerLimitChange;
    return { ...timerPace, limit: Math.min(timerPace.start, longerLimit), streak: 0 };
  }

  /** Returns the timer pace to use after a question has been answered. */
  function updateTimerPace(timerPace, { foundRightCar, wrongPickCount }) {
    if (!foundRightCar) return lengthenTimeLimit(timerPace);
    if (wrongPickCount > 0) return { ...timerPace, streak: 0 };

    const newStreak = timerPace.streak + 1;
    if (newStreak >= RULES.firstTryAnswersToShorten) return shortenTimeLimit(timerPace);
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
    const isStreakUsable = Number.isInteger(streak) && isNumberInRange(streak, 0, RULES.firstTryAnswersToShorten - 1);
    return {
      start,
      limit: isLimitUsable ? limit : start,
      streak: isStreakUsable ? streak : 0,
    };
  }

  /**
   * Turns saved best times into an object that is safe to use. It holds seconds
   * under the names from getBestTimeName, such as
   * { "20 questions, 10 seconds": 84.3 }.
   */
  function repairBestTimes(savedBestTimes) {
    const usableEntries = Object.entries(savedBestTimes ?? {}).filter(([, seconds]) =>
      isNumberInRange(seconds, 0, Number.MAX_VALUE),
    );
    return Object.fromEntries(usableEntries);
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
    calculateScoreSeconds,
    calculateWrongPickSeconds,
    addSeconds,
    getBestTimeName,
    createTimerPace,
    updateTimerPace,
    repairTimerPace,
    repairBestTimes,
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
