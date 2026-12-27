# Muscle car quiz

The quiz names a make and model, and you click the right photo out of four. You choose 10, 20, 30 or 50 questions.

Open `index.html` in a browser to play. There is nothing to install or build.

[REQUIREMENTS.md](REQUIREMENTS.md) lists what was agreed and what is open to change.

## Rules

- The right photo fills the window for 3 seconds, then the next car comes up. Click it to move on sooner.
- A wrong photo gets a see-through red X, and you keep going until you find the right one.
- When time runs out, the quiz shows the right car and counts a miss.
- Points: 100 for the right car, up to 100 more for speed (an instant answer earns all 100, shrinking to none at 10 seconds), and minus 50 for each wrong pick. The same answer time earns the same points on any timer.
- You choose 5 to 30 seconds per car. Three first-try answers in a row take half a second off, down to 3 seconds. Running out of time gives half a second back.
- Your timer, number of questions and best score for each round length are saved in your browser.
- There are 29 models, so rounds longer than that ask about some models twice, with a different photo.
- Keys 1 to 4 pick a photo.

The numbers are in `RULES` at the top of `quiz.js`.

## Photos

The photos were posted on Flickr under the CC BY 2.0 license, and the quiz lists every photographer under Photo credits. They come from the copies in Google's Open Images dataset.

`scripts/photo-list.json` names each photo. To add a car, add a line there with the photo's Open Images id and credit, then run:

    node scripts/fetch-photos.mjs

You can also save your own photo in `photos/` and add it to `photos.js` by hand, but the next run of the script rewrites that file.

Cars with the same `family` look nearly alike, so they never appear as choices for the same question.

## Tests

    node --test

## Website
https://gate9dev.github.io/MuscleCarQuiz/
