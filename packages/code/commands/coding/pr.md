---
description: Push this branch and open a pull request
argument-hint: "[note for the description]"
description-zh: 推送这个分支并创建合并请求
argument-hint-zh: "[要写进说明的话]"
allowed-tools: Bash(git status:*), Bash(git log:*), Bash(git branch:*), Bash(git remote:*)
---

Open a pull request for the work on this branch.

Branch: !`git branch --show-current`

Status:

!`git status --short`

Remotes:

!`git remote -v`

Recent commits:

!`git log --oneline -15 || true`

Note from the user, if any: $ARGUMENTS

1. Find the default branch and read every commit and the full diff between it and this branch.
2. If this is the default branch, create a new branch with a descriptive name first.
3. If there are uncommitted changes, ask whether they belong in this pull request.
4. Push with `git push -u origin <branch>`. Never force-push.
5. Run `gh pr create` with a short title and a description that says what changed, why, and how it was tested. Only claim tests you ran.
6. Give the user the link.
