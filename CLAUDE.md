# CLAUDE.md

## Requirements first

Before writing any code, ask me questions and help me draft the requirements, then wait for my go-ahead.

## Keep the requirements current

`REQUIREMENTS.md` says what the quiz must do. When a change alters how the quiz behaves, update that file in the same pull request, including its "Last updated" date. List what the user asked for or approved under "Agreed", and any detail you decided yourself under "Claude's choice".

## Code style

Write all code so that a junior developer can maintain it:

- Use plenty of comments. Say what each file, section and function is for, and why any less obvious code is there.
- Give variables and functions self-descriptive names made of full words, such as `wrongPickCount` or `showScoreScreen`. Don't use short forms such as `q` or `$`.
- Give each function a single purpose that its name describes. Split a function that does more than one job.
