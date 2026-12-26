{
  const { RULES, carName, buildRound, pointsFor, cleanPace, cleanBests, nextPace, shuffle } = Quiz;
  const REVEAL_MS = 3000;
  // Double-clicks and late clicks must not land on the screen that just appeared.
  const REVEAL_GUARD_MS = 700;
  const QUESTION_GUARD_MS = 400;
  const REPEAT_CLICK_GUARD_MS = 1000;
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // Saved in this browser only. The quiz still works when storage is blocked.
  const store = {
    read(key, fallback) {
      try { return JSON.parse(localStorage.getItem(`mcq.${key}`)) ?? fallback; } catch { return fallback; }
    },
    write(key, value) {
      try { localStorage.setItem(`mcq.${key}`, JSON.stringify(value)); } catch { /* not saved */ }
    },
  };

  let pace = cleanPace(store.read("pace", null));
  let bests = cleanBests(store.read("bests", null), store.read("best", null));
  let length = store.read("length", RULES.usualLength);
  if (!RULES.roundLengths.includes(length)) length = RULES.usualLength;
  let round = [];
  let results = [];
  let score = 0;
  let turn = null; // the question on screen
  let frame = 0;
  let revealTimer = 0;
  let revealedAt = 0;

  const seconds = (n) => {
    const shown = Number(n.toFixed(1));
    return `${shown} ${shown === 1 ? "second" : "seconds"}`;
  };
  const show = (id) => {
    for (const s of ["start", "game", "end"]) $(s).hidden = s !== id;
    scrollTo(0, 0);
  };

  function showStart() {
    $("seconds").value = pace.start;
    $("secondsOut").value = pace.start;
    $("paceNote").textContent = pace.limit < pace.start
      ? `You've earned a faster timer: ${seconds(pace.limit)}. Move the slider to reset it.`
      : `Three first-try answers in a row take half a second off, down to ${RULES.fastestSeconds} seconds.`;
    showBest();
    show("start");
  }

  function showBest() {
    $("best").textContent = length in bests ? `Your best score for ${length} questions is ${bests[length]}.` : "";
  }

  function load(photo) {
    const img = new Image();
    img.alt = "";
    img.draggable = false;
    img.src = photo.file;
    return img;
  }
  const ready = (img) => img.decode().catch(() => {});

  function startRound() {
    round = buildRound(PHOTOS, Math.random, length).map((q) => ({ ...q, images: null }));
    results = [];
    score = 0;
    show("game");
    ask(0);
  }

  async function ask(index) {
    const q = round[index];
    q.images ??= q.choices.map(load);
    const mine = (turn = { index, q, wrong: 0, limit: pace.limit, used: 0, last: 0, open: false });

    $("target").textContent = carName(q.answer);
    $("count").textContent = `Question ${index + 1} of ${round.length}`;
    $("score").textContent = score;
    drawTimer();
    $("grid").className = "loading";
    $("grid").replaceChildren(...q.images.map((img, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", `Photo ${i + 1}`);
      b.append(img);
      b.onclick = (e) => pick(i, e.detail > 1);
      return b;
    }));

    // The clock starts only once all four photos can be seen.
    await Promise.all(q.images.map(ready));
    if (turn !== mine) return;
    $("grid").className = "";
    $("say").textContent = `Question ${index + 1} of ${round.length}. Find the ${carName(q.answer)}`;
    turn.open = true;
    turn.openedAt = turn.last = performance.now();
    frame = requestAnimationFrame(tick);
    if (round[index + 1]) round[index + 1].images = round[index + 1].choices.map(load);
  }

  function advanceClock() {
    const now = performance.now();
    turn.used += (now - turn.last) / 1000;
    turn.last = now;
  }

  function drawTimer() {
    const left = Math.max(0, turn.limit - turn.used);
    $("bar").style.transform = `scaleX(${left / turn.limit})`;
    $("left").textContent = left.toFixed(1);
    $("timer").className = left <= turn.limit * 0.3 ? "low" : "";
  }

  function tick() {
    if (!turn.open) return;
    advanceClock();
    drawTimer();
    if (turn.used >= turn.limit) finish(false);
    else frame = requestAnimationFrame(tick);
  }

  function pick(i, repeatClick = false) {
    if (!turn?.open) return;
    if (performance.now() - turn.openedAt < (repeatClick ? REPEAT_CLICK_GUARD_MS : QUESTION_GUARD_MS)) return;
    const button = $("grid").children[i];
    if (!button || button.disabled) return;
    advanceClock();
    if (turn.used >= turn.limit) return finish(false);
    if (turn.q.choices[i] === turn.q.answer) return finish(true);

    turn.wrong++;
    button.disabled = true;
    button.insertAdjacentHTML("beforeend",
      '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M4 4 96 96M96 4 4 96"/></svg>');
    $("score").textContent = score - turn.wrong * RULES.wrongPenalty;
    $("say").textContent = `Wrong, minus ${RULES.wrongPenalty} points. Keep looking.`;
  }

  function finish(found) {
    turn.open = false;
    cancelAnimationFrame(frame);
    const { q, wrong, limit } = turn;
    const used = Math.min(turn.used, limit);
    const points = pointsFor({ found, wrong, used });
    score += points;
    results.push({ answer: q.answer, found, wrong, used, points });
    $("score").textContent = score;

    const before = pace.limit;
    pace = nextPace(pace, { found, wrong });
    store.write("pace", pace);

    const signed = points < 0 ? `−${-points}` : `+${points}`;
    let note = found ? `${signed} points in ${seconds(used)}.` : `Time ran out. ${points ? `${signed} points.` : "No points."}`;
    if (pace.limit < before) note += ` Timer is now ${seconds(pace.limit)}.`;
    reveal(q, note);
  }

  function reveal(q, note) {
    const tile = $("grid").children[q.choices.indexOf(q.answer)].getBoundingClientRect();
    $("revealImg").src = q.answer.file;
    $("revealName").textContent = carName(q.answer);
    $("revealNote").textContent = note;
    $("revealCredit").textContent = `Photo: ${q.answer.author}, ${q.answer.license}`;
    $("say").textContent = `${carName(q.answer)}. ${note}`;
    $("reveal").hidden = false;
    if (!calm.matches) {
      const w = innerWidth, h = innerHeight;
      $("reveal").animate(
        [{ clipPath: `inset(${tile.top}px ${w - tile.right}px ${h - tile.bottom}px ${tile.left}px)` }, { clipPath: "inset(0)" }],
        { duration: 350, easing: "cubic-bezier(.2,.8,.2,1)" });
      const full = $("revealImg").getBoundingClientRect();
      const scale = Math.max(tile.width / full.width, tile.height / full.height);
      const x = tile.left + tile.width / 2 - (full.left + full.width / 2);
      const y = tile.top + tile.height / 2 - (full.top + full.height / 2);
      $("revealImg").animate(
        [{ transform: `translate(${x}px,${y}px) scale(${scale})` }, { transform: "none" }],
        { duration: 350, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    revealedAt = performance.now();
    revealTimer = setTimeout(next, REVEAL_MS);
  }

  function skipReveal(repeatClick = false) {
    if (!repeatClick && performance.now() - revealedAt >= REVEAL_GUARD_MS) next();
  }

  function next() {
    if ($("reveal").hidden) return;
    clearTimeout(revealTimer);
    $("reveal").hidden = true;
    if (turn.index + 1 < round.length) ask(turn.index + 1);
    else showEnd();
  }

  function showEnd() {
    turn = null;
    const firstTry = results.filter((r) => r.found && !r.wrong).length;
    const found = results.filter((r) => r.found);
    const previous = bests[results.length];
    const isBest = previous === undefined || score > previous;
    if (isBest) {
      bests[results.length] = score;
      store.write("bests", bests);
    }

    $("endTitle").textContent = `You scored ${score}`;
    const average = found.length
      ? ` You took ${seconds(found.reduce((sum, r) => sum + r.used, 0) / found.length)} on average to find a car.` : "";
    $("endStats").textContent = `${firstTry} of ${results.length} right on the first try.${average}`;
    $("endPace").textContent = (previous === undefined ? "" : isBest ? `That beats your old best of ${previous} for ${results.length} questions. ` : `Your best for ${results.length} questions is ${previous}. `)
      + `Your timer for the next round is ${seconds(pace.limit)}.`;
    $("review").replaceChildren(...results.map((r) => {
      const li = document.createElement("li");
      const name = document.createElement("b");
      const what = document.createElement("span");
      name.textContent = carName(r.answer);
      what.textContent = !r.found ? "Ran out of time" : r.wrong ? `${r.wrong} wrong first` : `Right in ${r.used.toFixed(1)} s`;
      if (!r.found || r.wrong) li.className = "miss";
      li.append(load(r.answer), name, what);
      return li;
    }));
    show("end");
    $("endTitle").focus();
  }

  $("seconds").oninput = () => {
    const start = Number($("seconds").value);
    pace = { start, limit: start, streak: 0 };
    store.write("pace", pace);
    showStart();
  };
  $("lengths").append(...RULES.roundLengths.map((n) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "length";
    input.id = `length${n}`;
    input.checked = n === length;
    input.onchange = () => {
      length = n;
      store.write("length", n);
      showBest();
    };
    label.append(input, String(n));
    return label;
  }));
  $("setup").onsubmit = (e) => { e.preventDefault(); startRound(); };
  $("again").onclick = startRound;
  $("change").onclick = showStart;
  $("reveal").onclick = (e) => skipReveal(e.detail > 1);
  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$("reveal").hidden) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); skipReveal(); }
    } else if (!$("game").hidden && /^[1-4]$/.test(e.key)) pick(Number(e.key) - 1);
  });
  // Leaving the tab pauses the clock.
  document.addEventListener("visibilitychange", () => {
    if (!turn?.open) return;
    cancelAnimationFrame(frame);
    if (document.hidden) advanceClock();
    else { turn.last = performance.now(); frame = requestAnimationFrame(tick); }
  });

  $("credits").replaceChildren(...PHOTOS.map((p) => {
    const li = document.createElement("li");
    const link = (text, href) => {
      if (!href) return text;
      const a = document.createElement("a");
      a.href = href;
      a.textContent = text;
      return a;
    };
    li.append(link(carName(p), p.source), ` by ${p.author}, `, link(p.license, p.licenseUrl), ", resized");
    return li;
  }));
  $("hero").src = shuffle(PHOTOS)[0].file;
  showStart();
}
