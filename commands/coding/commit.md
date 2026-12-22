---
description: Commit your changes with a message that fits the project
argument-hint: "[note for the message]"
description-zh: 提交改动，提交说明按这个项目的习惯写
argument-hint-zh: "[要写进说明的话]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git branch:*)
---

Create one git commit from the current changes.

Branch: !`git branch --show-current`

Status:

!`git status --short`

Changed files:

!`git diff --stat HEAD || true`

Recent commits, for the message style:

!`git log --oneline -10 || true`

Note from the user, if any: $ARGUMENTS

1. Read the diff. If files are already staged, commit only those. Otherwise stage the files that belong together, by name.
2. Leave out secrets, credentials, build output and unrelated edits, and tell the user what you left out.
3. Write a short message in the same style as the recent commits. Say why the change was made when the diff does not show it.
4. Commit, then show the result of `git status`.

Do not push, amend, or skip hooks. If a hook fails, report what it said.
