/*
 * app.js: everything the player sees and does.
 *
 * index.html loads three scripts in this order:
 *   photos.js  the list of car photos, as PHOTOS
 *   quiz.js    the rules: questions, score and time limit, as QuizRules
 *   app.js     this file, which shows the quiz and reacts to the player
 *
 * How a round flows through this file:
 *   startRound -> showQuestion -> handlePhotoPick -> finishQuestion
 *     -> showFullScreenCar -> goToNextQuestion -> showQuestion ... -> showScoreScreen
 *
 * To change the score, time limits or round lengths, edit RULES in quiz.js.
 * To change colors and layout, edit style.css.
 */

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

// How long the right car fills the screen before the next question.
const FULL_SCREEN_CAR_MS = 3000;

// When a new screen appears, a click meant for the old screen can still be on
// its way: the second half of a double-click, or a pick made just as time ran
// out. Clicks are ignored for this long so that they don't count by accident.
const IGNORE_SKIP_CLICKS_MS = 700; // on the full-screen car
const IGNORE_PICKS_MS = 400; // on a new question
const IGNORE_DOUBLE_CLICK_PICKS_MS = 1000; // on a new question, for fast repeat clicks

// The timer turns red when this share of the time is left (0.3 means 30%).
const LOW_TIME_SHARE = 0.3;

const GROW_ANIMATION = { duration: 350, easing: "cubic-bezier(.2,.8,.2,1)" };

const RED_X_SVG =
  '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M4 4 96 96M96 4 4 96"/></svg>';

// The names under which data is saved in the browser. Changing one loses what
// players have already saved under it.
const STORAGE_PREFIX = "mcq.";
const STORAGE_KEYS = {
  timerPace: "pace",
  roundLength: "length",
  bestTimes: "bestTimes",
  // Earlier versions kept scores in points under "best" and "bests". Don't use
  // those names for anything else.
};

// -----------------------------------------------------------------------------
// Page elements
//
// Every element of index.html that this file uses, so that ids are in one place.
// -----------------------------------------------------------------------------

const page = {
  // Start screen
  startScreen: document.getElementById("start"),
  settingsForm: document.getElementById("setup"),
  roundLengthOptions: document.getElementById("lengths"),
  secondsSlider: document.getElementById("seconds"),
  secondsLabel: document.getElementById("secondsOut"),
  timerNote: document.getElementById("paceNote"),
  bestTimeNote: document.getElementById("best"),
  startScreenPhoto: document.getElementById("hero"),

  // Question screen
  questionScreen: document.getElementById("game"),
  carNameToFind: document.getElementById("target"),
  questionNumber: document.getElementById("count"),
  totalTime: document.getElementById("score"),
  timer: document.getElementById("timer"),
  timerBar: document.getElementById("bar"),
  timerSeconds: document.getElementById("left"),
  photoGrid: document.getElementById("grid"),

  // The right car, filling the screen
  fullScreenCar: document.getElementById("reveal"),
  fullScreenPhoto: document.getElementById("revealImg"),
  fullScreenCarName: document.getElementById("revealName"),
  fullScreenResult: document.getElementById("revealNote"),
  fullScreenCredit: document.getElementById("revealCredit"),

  // Score screen
  scoreScreen: document.getElementById("end"),
  finalTime: document.getElementById("endTitle"),
  roundSummary: document.getElementById("endStats"),
  bestTimeSummary: document.getElementById("endPace"),
  reviewList: document.getElementById("review"),
  playAgainButton: document.getElementById("again"),
  changeSettingsButton: document.getElementById("change"),

  // On every screen
  photoCredits: document.getElementById("credits"),
  screenReaderMessage: document.getElementById("say"), // read aloud, not visible
};

// -----------------------------------------------------------------------------
// Saving in the browser
//
// Browsers can block storage, for example in private windows. The quiz then
// still works, but forgets everything when the page closes.
// -----------------------------------------------------------------------------

/** Returns the value saved under a key, or null when there is none. */
function readSavedValue(key) {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_PREFIX + key));
  } catch {
    return null;
  }
}

/** Saves a value under a key. */
function saveValue(key, value) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage is blocked or full, so the value isn't saved.
  }
}

// -----------------------------------------------------------------------------
// The state of the quiz
//
// These variables are the quiz's memory. They change as the player plays.
// -----------------------------------------------------------------------------

// Kept from one visit to the next. quiz.js describes what a timer pace holds.
let timerPace = QuizRules.repairTimerPace(readSavedValue(STORAGE_KEYS.timerPace));
let roundLength = QuizRules.repairRoundLength(readSavedValue(STORAGE_KEYS.roundLength));
let bestTimes = QuizRules.repairBestTimes(readSavedValue(STORAGE_KEYS.bestTimes));

// The current round.
let questions = [];
let questionResults = []; // one entry for each finished question
let roundSeconds = 0; // the score: total time so far, with added seconds

// The question on screen, made by createCurrentQuestion. It is null between rounds.
let currentQuestion = null;

// Needed to stop the clock and the full-screen car early.
let clockFrameId = 0;
let fullScreenCarTimeoutId = 0;
let fullScreenCarShownAt = 0;

// -----------------------------------------------------------------------------
// Small helpers
// -----------------------------------------------------------------------------

/** Writes a number of seconds as words, such as "1 second" or "2.5 seconds". */
function formatSeconds(seconds) {
  const roundedSeconds = Number(seconds.toFixed(1));
  return `${roundedSeconds} ${roundedSeconds === 1 ? "second" : "seconds"}`;
}

/** Shows one of the three screens and hides the other two. */
function showScreen(screenToShow) {
  for (const screen of [page.startScreen, page.questionScreen, page.scoreScreen]) {
    screen.hidden = screen !== screenToShow;
  }
  window.scrollTo(0, 0);
}

/**
 * Creates an image element, which makes the browser start loading the photo.
 * It has no alt text, because describing the photo would give the answer away.
 */
function createPhotoImage(photo) {
  const image = new Image();
  image.alt = "";
  image.draggable = false;
  image.src = photo.file;
  return image;
}

/** Waits until an image can be shown. A broken image doesn't stop the quiz. */
function waitUntilImageIsReady(image) {
  return image.decode().catch(() => {});
}

/** Tells whether a click was the second or a later one in a fast series. */
function isRepeatClick(clickEvent) {
  return clickEvent.detail > 1;
}

// -----------------------------------------------------------------------------
// Start screen
// -----------------------------------------------------------------------------

function showStartScreen() {
  refreshBestTimes();
  showTimerSettings();
  showBestTimeNote();
  showScreen(page.startScreen);
}

/** Shows the chosen seconds per car, and whether the limit is shorter now. */
function showTimerSettings() {
  page.secondsSlider.value = timerPace.start;
  page.secondsLabel.value = timerPace.start;

  const hasShorterLimit = timerPace.limit < timerPace.start;
  page.timerNote.textContent = hasShorterLimit
    ? `You've earned a shorter time limit: ${formatSeconds(timerPace.limit)}. Move the slider to reset it.`
    : `Three first-try answers in a row take half a second off, down to ${QuizRules.RULES.fastestSeconds} seconds.`;
}

/**
 * Picks up best times that the quiz saved in another tab since this one opened.
 * Without this, saving here would erase them. The times this tab already knows
 * are kept too, because a browser that blocks saving gives nothing back.
 */
function refreshBestTimes() {
  const savedBestTimes = QuizRules.repairBestTimes(readSavedValue(STORAGE_KEYS.bestTimes));
  bestTimes = { ...bestTimes, ...savedBestTimes };
}

/** Shows the best time for the chosen settings, if there is one yet. */
function showBestTimeNote() {
  const bestTime = bestTimes[QuizRules.getBestTimeName(roundLength, timerPace.start)];
  page.bestTimeNote.textContent =
    bestTime === undefined ? "" : `Your best time with these settings is ${formatSeconds(bestTime)}.`;
}

/** Runs when the player moves the slider. The time limit starts over from there. */
function handleSecondsSliderChange() {
  timerPace = QuizRules.createTimerPace(Number(page.secondsSlider.value));
  saveValue(STORAGE_KEYS.timerPace, timerPace);
  showTimerSettings();
  showBestTimeNote();
}

/** Runs when the player chooses 10, 20, 30 or 50 questions. */
function handleRoundLengthChange(newRoundLength) {
  roundLength = newRoundLength;
  saveValue(STORAGE_KEYS.roundLength, roundLength);
  showBestTimeNote();
}

/** Creates one of the "Number of questions" choices. */
function createRoundLengthOption(optionLength) {
  const radioButton = document.createElement("input");
  radioButton.type = "radio";
  radioButton.name = "length";
  radioButton.id = `length${optionLength}`;
  radioButton.checked = optionLength === roundLength;
  radioButton.addEventListener("change", () => handleRoundLengthChange(optionLength));

  const label = document.createElement("label");
  label.append(radioButton, String(optionLength));
  return label;
}

// -----------------------------------------------------------------------------
// Playing a round
// -----------------------------------------------------------------------------

function startRound() {
  questions = QuizRules.buildRound(PHOTOS, roundLength);
  questionResults = [];
  roundSeconds = 0;
  showScreen(page.questionScreen);
  showQuestion(0);
}

/** Creates the record that keeps track of the question on screen. */
function createCurrentQuestion(questionIndex) {
  return {
    index: questionIndex, // 0 for the first question
    question: questions[questionIndex],
    timeLimit: timerPace.limit, // seconds
    secondsUsed: 0,
    wrongPickCount: 0,
    isAcceptingPicks: false, // true while the clock runs
    openedAt: 0, // when the clock started
    clockUpdatedAt: 0, // when secondsUsed was last brought up to date
  };
}

/** Shows a question, and starts its clock once all four photos can be seen. */
async function showQuestion(questionIndex) {
  const questionBeingShown = createCurrentQuestion(questionIndex);
  currentQuestion = questionBeingShown;

  const images = getQuestionImages(questionIndex);
  showQuestionHeader();
  showClock();
  page.photoGrid.className = "loading"; // style.css hides the photos for now
  page.photoGrid.replaceChildren(...images.map(createPhotoButton));

  await Promise.all(images.map(waitUntilImageIsReady));

  // If another question has replaced this one during the wait, leave it alone.
  if (currentQuestion !== questionBeingShown) return;

  page.photoGrid.className = "";
  announceQuestion();
  startAcceptingPicks();
  preloadQuestionImages(questionIndex + 1);
}

/**
 * Returns the four images of a question, creating them the first time. They are
 * kept with the question, so images loaded ahead of time are used again.
 */
function getQuestionImages(questionIndex) {
  const question = questions[questionIndex];
  if (!question.images) question.images = question.choices.map(createPhotoImage);
  return question.images;
}

/** Loads a question's photos ahead of time, if the round has such a question. */
function preloadQuestionImages(questionIndex) {
  if (questionIndex < questions.length) getQuestionImages(questionIndex);
}

/** Returns text such as "Question 3 of 20". */
function getQuestionNumberText() {
  return `Question ${currentQuestion.index + 1} of ${questions.length}`;
}

/** Shows the car to find, the question number and the total time so far. */
function showQuestionHeader() {
  page.carNameToFind.textContent = QuizRules.getCarName(currentQuestion.question.answer);
  page.questionNumber.textContent = getQuestionNumberText();
  showTotalTime(roundSeconds);
}

/** Shows the total time of the round, always with one decimal, such as "12.0 s". */
function showTotalTime(seconds) {
  page.totalTime.textContent = `${seconds.toFixed(1)} s`;
}

/** Tells players who use a screen reader what to look for. */
function announceQuestion() {
  const carName = QuizRules.getCarName(currentQuestion.question.answer);
  page.screenReaderMessage.textContent = `${getQuestionNumberText()}. Find the ${carName}`;
}

/** Creates the button that holds one of the four photos. */
function createPhotoButton(image, photoIndex) {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `Photo ${photoIndex + 1}`);
  button.append(image);
  button.addEventListener("click", (event) => handlePhotoPick(photoIndex, isRepeatClick(event)));
  return button;
}

function startAcceptingPicks() {
  currentQuestion.isAcceptingPicks = true;
  currentQuestion.openedAt = performance.now();
  startClock();
}

// -----------------------------------------------------------------------------
// The clock
//
// While a question is open, the browser calls runClock before every screen
// update, usually 60 times a second.
// -----------------------------------------------------------------------------

/** Starts the clock, or starts it again after a pause. */
function startClock() {
  currentQuestion.clockUpdatedAt = performance.now();
  clockFrameId = requestAnimationFrame(runClock);
}

function stopClock() {
  cancelAnimationFrame(clockFrameId);
}

/** Updates the clock once, then asks the browser to call this function again. */
function runClock() {
  if (!currentQuestion.isAcceptingPicks) return;
  addElapsedTime();
  showClock();
  if (isTimeUp()) {
    finishQuestion(false);
  } else {
    clockFrameId = requestAnimationFrame(runClock);
  }
}

/** Adds the time since the last update to the seconds used. */
function addElapsedTime() {
  const now = performance.now();
  currentQuestion.secondsUsed += (now - currentQuestion.clockUpdatedAt) / 1000;
  currentQuestion.clockUpdatedAt = now;
}

function isTimeUp() {
  return currentQuestion.secondsUsed >= currentQuestion.timeLimit;
}

/** Draws the growing bar and the seconds, which count up to the time limit. */
function showClock() {
  const { timeLimit } = currentQuestion;
  // The clock can run a few milliseconds past the limit before it stops.
  const secondsToShow = Math.min(currentQuestion.secondsUsed, timeLimit);
  const secondsLeft = timeLimit - secondsToShow;
  page.timerBar.style.transform = `scaleX(${secondsToShow / timeLimit})`;
  page.timerSeconds.textContent = secondsToShow.toFixed(1);
  page.timer.className = secondsLeft <= timeLimit * LOW_TIME_SHARE ? "low" : "";
}

/** Pauses the clock when the player leaves the tab, and resumes it afterwards. */
function handleTabVisibilityChange() {
  if (!currentQuestion?.isAcceptingPicks) return;
  stopClock();
  if (document.hidden) {
    addElapsedTime(); // count the time up to the moment the player left
  } else {
    startClock();
  }
}

// -----------------------------------------------------------------------------
// Picking a photo
// -----------------------------------------------------------------------------

/** Runs when the player clicks a photo or presses its number key. */
function handlePhotoPick(photoIndex, isRepeat = false) {
  if (!currentQuestion?.isAcceptingPicks || isPickTooEarly(isRepeat)) return;

  const button = page.photoGrid.children[photoIndex];
  if (button.disabled) return; // this photo already has a red X

  addElapsedTime();
  if (isTimeUp()) {
    finishQuestion(false);
  } else if (isRightPhoto(photoIndex)) {
    finishQuestion(true);
  } else {
    markWrongPick(button);
  }
}

/** Tells whether a pick was probably meant for the screen before this one. */
function isPickTooEarly(isRepeat) {
  const msSinceOpened = performance.now() - currentQuestion.openedAt;
  return msSinceOpened < (isRepeat ? IGNORE_DOUBLE_CLICK_PICKS_MS : IGNORE_PICKS_MS);
}

function isRightPhoto(photoIndex) {
  const { choices, answer } = currentQuestion.question;
  return choices[photoIndex] === answer;
}

/** Puts a red X over a wrong photo and adds seconds to the total time shown. */
function markWrongPick(button) {
  currentQuestion.wrongPickCount++;
  button.disabled = true;
  button.insertAdjacentHTML("beforeend", RED_X_SVG);

  // roundSeconds itself changes in finishQuestion, which counts the wrong picks.
  const addedSeconds = QuizRules.calculateWrongPickSeconds(currentQuestion.wrongPickCount);
  showTotalTime(QuizRules.addSeconds(roundSeconds, addedSeconds));
  page.screenReaderMessage.textContent =
    `Wrong, ${formatSeconds(QuizRules.RULES.secondsAddedPerWrongPick)} added. Keep looking.`;
}

// -----------------------------------------------------------------------------
// Finishing a question
// -----------------------------------------------------------------------------

/**
 * Ends the question on screen. `foundRightCar` is true when the player picked
 * the right photo, and false when time ran out.
 */
function finishQuestion(foundRightCar) {
  currentQuestion.isAcceptingPicks = false;
  stopClock();
  showClock(); // so that the clock stops at the same time as the result says

  const result = createQuestionResult(foundRightCar);
  recordQuestionResult(result);
  const isLimitShorter = adjustTimerPace(result);
  showFullScreenCar(currentQuestion.question, describeQuestionResult(result, isLimitShorter));
}

/** Sums up how the question went, for the score and the score screen. */
function createQuestionResult(foundRightCar) {
  const { question, wrongPickCount, secondsUsed, timeLimit } = currentQuestion;
  const result = {
    answer: question.answer,
    foundRightCar,
    wrongPickCount,
    secondsUsed: Math.min(secondsUsed, timeLimit),
    startSeconds: timerPace.start,
  };
  result.scoreSeconds = QuizRules.calculateScoreSeconds(result);
  return result;
}

function recordQuestionResult(result) {
  questionResults.push(result);
  roundSeconds = QuizRules.addSeconds(roundSeconds, result.scoreSeconds);
  showTotalTime(roundSeconds);
}

/** Updates and saves the timer pace. Returns true when the limit got shorter. */
function adjustTimerPace(result) {
  const previousLimit = timerPace.limit;
  timerPace = QuizRules.updateTimerPace(timerPace, result);
  saveValue(STORAGE_KEYS.timerPace, timerPace);
  return timerPace.limit < previousLimit;
}

/**
 * Writes the line under the full-screen car, such as "Found in 2.5 seconds." or
 * "Found in 2.5 seconds, plus 3 seconds for 1 wrong pick."
 */
function describeQuestionResult(result, isLimitShorter) {
  const answerText = result.foundRightCar
    ? `Found in ${formatSeconds(result.secondsUsed)}`
    : `Time ran out, which adds ${formatSeconds(result.startSeconds)}`;
  const limitText = isLimitShorter ? ` Your time limit is now ${formatSeconds(timerPace.limit)}.` : "";
  return `${answerText}${describeWrongPicks(result.wrongPickCount)}.${limitText}`;
}

/** Writes what the wrong picks cost, or nothing when there were none. */
function describeWrongPicks(wrongPickCount) {
  if (wrongPickCount === 0) return "";
  const addedSeconds = QuizRules.calculateWrongPickSeconds(wrongPickCount);
  const pickWord = wrongPickCount === 1 ? "pick" : "picks";
  return `, plus ${formatSeconds(addedSeconds)} for ${wrongPickCount} wrong ${pickWord}`;
}

// -----------------------------------------------------------------------------
// The full-screen car
// -----------------------------------------------------------------------------

/** Fills the screen with the right car for a few seconds. */
function showFullScreenCar(question, resultDescription) {
  // Measure the small photo first, because the animation grows out of it.
  const rightPhotoButton = page.photoGrid.children[question.choices.indexOf(question.answer)];
  const smallPhotoBox = rightPhotoButton.getBoundingClientRect();

  fillFullScreenCar(question.answer, resultDescription);
  page.fullScreenCar.hidden = false;
  if (!playerPrefersLessMotion()) animateFullScreenCar(smallPhotoBox);

  fullScreenCarShownAt = performance.now();
  fullScreenCarTimeoutId = setTimeout(goToNextQuestion, FULL_SCREEN_CAR_MS);
}

/** Puts the photo and its texts in place. */
function fillFullScreenCar(photo, resultDescription) {
  const carName = QuizRules.getCarName(photo);
  page.fullScreenPhoto.src = photo.file;
  page.fullScreenCarName.textContent = carName;
  page.fullScreenResult.textContent = resultDescription;
  page.fullScreenCredit.textContent = `Photo: ${photo.author}, ${photo.license}`;
  page.screenReaderMessage.textContent = `${carName}. ${resultDescription}`;
}

/** Tells whether the player has asked their device to reduce animations. */
function playerPrefersLessMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Makes the car seem to grow from its small photo to the full screen. Two
 * animations run together: the visible area opens up, and the photo grows.
 */
function animateFullScreenCar(smallPhotoBox) {
  animateVisibleArea(smallPhotoBox);
  animatePhotoGrowth(smallPhotoBox);
}

/** Opens the visible area from the edges of the small photo to the full screen. */
function animateVisibleArea(smallPhotoBox) {
  // The full-screen car starts below the title bar, so measure from its own top.
  const fullScreenCarTop = page.fullScreenCar.getBoundingClientRect().top;
  // inset() takes the distance from each edge, in this order.
  const distanceFromEdges = [
    smallPhotoBox.top - fullScreenCarTop,
    window.innerWidth - smallPhotoBox.right,
    window.innerHeight - smallPhotoBox.bottom,
    smallPhotoBox.left,
  ];
  const startArea = `inset(${distanceFromEdges.map((distance) => `${distance}px`).join(" ")})`;
  page.fullScreenCar.animate([{ clipPath: startArea }, { clipPath: "inset(0)" }], GROW_ANIMATION);
}

/** Moves and grows the photo from the small photo's place to its own place. */
function animatePhotoGrowth(smallPhotoBox) {
  const fullPhotoBox = page.fullScreenPhoto.getBoundingClientRect();
  const smallCenter = getCenter(smallPhotoBox);
  const fullCenter = getCenter(fullPhotoBox);

  const startScale = Math.max(
    smallPhotoBox.width / fullPhotoBox.width,
    smallPhotoBox.height / fullPhotoBox.height,
  );
  const startPosition = `translate(${smallCenter.x - fullCenter.x}px,${smallCenter.y - fullCenter.y}px)`;
  page.fullScreenPhoto.animate(
    [{ transform: `${startPosition} scale(${startScale})` }, { transform: "none" }],
    GROW_ANIMATION,
  );
}

/** Returns the middle point of a box from getBoundingClientRect. */
function getCenter(box) {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** Runs when the player clicks the full-screen car to move on sooner. */
function skipFullScreenCar(isRepeat = false) {
  const msSinceShown = performance.now() - fullScreenCarShownAt;
  if (isRepeat || msSinceShown < IGNORE_SKIP_CLICKS_MS) return;
  goToNextQuestion();
}

/** Closes the full-screen car, then shows the next question or the score. */
function goToNextQuestion() {
  clearTimeout(fullScreenCarTimeoutId);
  page.fullScreenCar.hidden = true;

  const nextQuestionIndex = currentQuestion.index + 1;
  if (nextQuestionIndex < questions.length) {
    showQuestion(nextQuestionIndex);
  } else {
    showScoreScreen();
  }
}

// -----------------------------------------------------------------------------
// Score screen
// -----------------------------------------------------------------------------

function showScoreScreen() {
  currentQuestion = null;

  refreshBestTimes();

  // Read the old best time before the new one can replace it.
  const previousBestTime = bestTimes[getRoundBestTimeName()];
  saveTimeIfBest(previousBestTime);

  page.finalTime.textContent = `Your time: ${formatSeconds(roundSeconds)}`;
  page.roundSummary.textContent = describeRound();
  page.bestTimeSummary.textContent =
    `${describeBestTime(previousBestTime)}Your time limit for the next round is ${formatSeconds(timerPace.limit)}.`;
  page.reviewList.replaceChildren(...questionResults.map(createReviewItem));

  showScreen(page.scoreScreen);
  page.finalTime.focus(); // so that screen readers start with the score
}

/** Returns the name under which the best time for a round like this is kept. */
function getRoundBestTimeName() {
  return QuizRules.getBestTimeName(questions.length, timerPace.start);
}

/** Tells whether this round was faster than the old best, or the first of its kind. */
function isNewBestTime(previousBestTime) {
  return previousBestTime === undefined || roundSeconds < previousBestTime;
}

function saveTimeIfBest(previousBestTime) {
  if (!isNewBestTime(previousBestTime)) return;
  bestTimes[getRoundBestTimeName()] = roundSeconds;
  saveValue(STORAGE_KEYS.bestTimes, bestTimes);
}

function isRightOnFirstTry(result) {
  return result.foundRightCar && result.wrongPickCount === 0;
}

/** Describes the round: first-try answers and the average time to find a car. */
function describeRound() {
  const firstTryCount = questionResults.filter(isRightOnFirstTry).length;
  const firstTryText = `${firstTryCount} of ${questionResults.length} right on the first try.`;

  // Questions where time ran out have no finding time, so they don't count here.
  const foundResults = questionResults.filter((result) => result.foundRightCar);
  if (foundResults.length === 0) return firstTryText;

  const totalSeconds = foundResults.reduce((total, result) => total + result.secondsUsed, 0);
  const averageSeconds = totalSeconds / foundResults.length;
  return `${firstTryText} You took ${formatSeconds(averageSeconds)} on average to find a car.`;
}

/**
 * Compares this round with the old best time. The text ends with a space, so
 * that another sentence can follow. It is empty when there was no old best.
 */
function describeBestTime(previousBestTime) {
  if (previousBestTime === undefined) return "";
  const previousBestText = `${formatSeconds(previousBestTime)} with these settings`;
  return isNewBestTime(previousBestTime)
    ? `That beats your old best of ${previousBestText}. `
    : `Your best is ${previousBestText}. `;
}

/** Creates one car in the list under the score. */
function createReviewItem(result) {
  const carName = document.createElement("b");
  carName.textContent = QuizRules.getCarName(result.answer);
  const outcome = document.createElement("span");
  outcome.textContent = describeOutcome(result);

  const listItem = document.createElement("li");
  if (!isRightOnFirstTry(result)) listItem.className = "miss"; // adds a red border
  listItem.append(createPhotoImage(result.answer), carName, outcome);
  return listItem;
}

/** Describes in a few words how a question went and what it added to the score. */
function describeOutcome(result) {
  const scoreText = `${result.scoreSeconds.toFixed(1)} s`;
  if (!result.foundRightCar) return `Ran out of time, ${scoreText}`;
  if (result.wrongPickCount > 0) return `${result.wrongPickCount} wrong first, ${scoreText}`;
  return `Right in ${scoreText}`;
}

// -----------------------------------------------------------------------------
// Photo credits, which the license of the photos requires
// -----------------------------------------------------------------------------

function createLink(text, address) {
  const link = document.createElement("a");
  link.href = address;
  link.textContent = text;
  return link;
}

/** Creates one credit, such as "Ford Mustang by Jane Doe, CC BY 2.0, resized". */
function createPhotoCredit(photo) {
  const listItem = document.createElement("li");
  listItem.append(
    createLink(QuizRules.getCarName(photo), photo.source),
    ` by ${photo.author}, `,
    createLink(photo.license, photo.licenseUrl),
    ", resized",
  );
  return listItem;
}

// -----------------------------------------------------------------------------
// Keyboard
// -----------------------------------------------------------------------------

/** Keys 1 to 4 pick a photo. Enter and Space skip the full-screen car. */
function handleKeyPress(event) {
  // Ignore held-down keys and browser shortcuts such as Ctrl+1.
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;

  const isFullScreenCarOpen = !page.fullScreenCar.hidden;
  const isQuestionOpen = !page.questionScreen.hidden && !isFullScreenCarOpen;

  if (isFullScreenCarOpen && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault(); // otherwise the key also presses a button underneath
    skipFullScreenCar();
  } else if (isQuestionOpen && ["1", "2", "3", "4"].includes(event.key)) {
    handlePhotoPick(Number(event.key) - 1); // key 1 is photo 0
  }
}

// -----------------------------------------------------------------------------
// Setting up the page
// -----------------------------------------------------------------------------

/** Fills in the parts of the page that stay the same while playing. */
function fillPage() {
  page.roundLengthOptions.append(...QuizRules.RULES.roundLengths.map(createRoundLengthOption));
  page.photoCredits.replaceChildren(...PHOTOS.map(createPhotoCredit));
  const [randomPhoto] = QuizRules.shuffleList(PHOTOS);
  page.startScreenPhoto.src = randomPhoto.file;
}

/** Connects everything the player can do to the function that handles it. */
function connectControls() {
  page.secondsSlider.addEventListener("input", handleSecondsSliderChange);
  page.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault(); // a form would otherwise reload the page
    startRound();
  });
  page.playAgainButton.addEventListener("click", startRound);
  page.changeSettingsButton.addEventListener("click", showStartScreen);
  page.fullScreenCar.addEventListener("click", (event) => skipFullScreenCar(isRepeatClick(event)));
  window.addEventListener("keydown", handleKeyPress);
  document.addEventListener("visibilitychange", handleTabVisibilityChange);
}

fillPage();
connectControls();
showStartScreen();
