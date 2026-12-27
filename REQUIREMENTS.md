# Muscle car quiz requirements

This is what the quiz must do, as it works today. "Agreed" items are what the owner asked for or approved. "Claude's choice" items filled a gap and are open to change.

Last updated: December 26, 2026

## Purpose

Agreed:

- A web application that quizzes you on the make and model of muscle cars from pictures.
- It is for the owner's own use.

It runs at https://gate9dev.github.io/MuscleCarQuiz/, which anyone with the address can open.

## Starting a round

Agreed:

- You choose 10, 20, 30 or 50 questions on the start screen. 20 is the default, and the quiz remembers your choice.
- You can set the number of seconds per car. The default is 10.
- Rounds of 30 and 50 ask about some models twice, with a different photo, because there are 29 models.

Claude's choice:

- You can set 5 to 30 seconds per car.
- The start screen shows a random car photo.

## Questions

Agreed:

- The quiz names a make and model, such as Ford Mustang, without the year.
- You pick the matching picture out of four.
- The right picture expands to fill the screen for a few seconds, then the next question comes up.
- A wrong pick puts a see-through red X over that picture, and you keep going until you pick the right one.
- When time runs out, the quiz shows you the right car and counts a miss.
- The title "Muscle car quiz" stays at the top of every screen, including the full-screen car.
- Each question shows its number, such as "Question 3 of 20".

Claude's choice:

- The right picture stays up for 3 seconds. You can click it to move on sooner.
- Cars that look nearly alike, such as the Road Runner and GTX, are never choices for the same question.
- Keys 1 to 4 also pick a picture.
- Double-clicks and late clicks are ignored for a moment when a new screen appears, so they can't answer the next question.
- The clock starts once all four pictures have loaded, and pauses when you leave the tab.

## Score and timer

Agreed:

- The score depends on picking the right car and on how fast you pick it.
- Each wrong pick costs points.
- The timer gets shorter as you get better.
- The best score is kept separately for each number of questions.

Claude's choice:

- The right car earns 100 points.
- Speed earns up to 100 more. An instant answer earns all 100, shrinking to none at 10 seconds, and this is the same on any timer setting.
- Each wrong pick costs 50 points. The score can go below zero.
- Running out of time earns nothing.
- Three first-try answers in a row take half a second off the timer, down to 3 seconds. A wrong pick starts the count of three again.
- Running out of time gives half a second back, up to the time you set.
- The shorter timer carries over to the next round. Moving the seconds slider resets it.
- The score screen shows your first-try count, your average time, and every car from the round.
- The timer, number of questions and best scores are saved in the browser you play in, so they don't follow you to another device.

## Photos

Agreed:

- Claude finds the pictures on the internet. The owner does not supply them.

Claude's choice:

- 101 photos cover 29 models, mostly from 1964 to 1973.
- The photos are from Flickr, under a license that allows reuse with credit (CC BY 2.0). The quiz lists every photographer under Photo credits.
