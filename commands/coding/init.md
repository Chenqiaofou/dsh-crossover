---
description: Write an AGENTS.md that explains this codebase to an agent
argument-hint: "[what to focus on]"
description-zh: 写一份 AGENTS.md，让 AI 看懂这个项目
argument-hint-zh: "[重点写什么]"
---

Study this codebase and write an `AGENTS.md` at the project root for coding agents that will work here later.

First read what is already there: `AGENTS.md`, `CLAUDE.md`, the README, the package or build files, and any CI configuration. If an instructions file exists, improve it with small edits and keep what its authors wrote.

Include only what an agent could not work out quickly by itself:

- The exact commands to build, lint and test, and how to run a single test.
- The overall structure, where it takes several files to understand.
- Conventions that differ from the usual ones for this language, and known traps.

Leave out file listings, generic advice and anything you could not confirm in the repository. Keep it under about 100 lines. Run the commands you document when that is cheap and safe, and say which ones you did not run.

Focus requested by the user, if any: $ARGUMENTS
