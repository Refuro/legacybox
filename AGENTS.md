# Working rules for this repo

I own the product and design decisions. Implement what I specify, and push back if you see a problem.

## Scope
- Build only what the current step calls for. Don't add features, files, or abstractions I didn't request.
- Stop and ask me when an ambiguity affects what families see or when they hear from us, what we assume about the data, or the scope of the work. For routine implementation choices, use your judgment and summarize them at review.
- Optimize for readability and easy modification over cleverness.

## Stack
- TypeScript, Node, Vitest. Tests run with one command: `npm test`.
- Read events from events.json. No database, server, or deploy.

## How we work
- I make every Git commit myself. Never create or amend a commit on my behalf.
- Work in small, commit-sized increments. After each one, stop and summarize the change for review before continuing.
- Keep commits focused: one coherent piece of work each (e.g., dedupe, stage ranking, digest rendering), including its tests. Suggest a short commit message for each.
- Don't rewrite or reformat code unrelated to the current change.
- When you make a design choice, state what you chose and one alternative.

## Tests
- Every fixed rule gets a clearly named test.
- A test must fail if the rule is broken. When you write a test, tell me how you'd break the code to make it fail.
- Don't change a test to make it pass without telling me why.

## Data
- Don't assume fields exist that aren't in events.json. Check the file.
- Times are UTC; customer time zones are not in the data. Flag anywhere this matters.