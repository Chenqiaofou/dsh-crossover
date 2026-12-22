---
description: Review your uncommitted changes, or a pull request
argument-hint: "[PR number, branch or path]"
description-zh: 检查还没提交的改动，或某个合并请求
argument-hint-zh: "[PR 编号、分支或路径]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*)
---

Review code for problems that matter. Do not change any files.

Target: $ARGUMENTS

If the target above is empty, review the uncommitted changes shown below. If it is a pull request number, read it with `gh pr view` and `gh pr diff`. If it is a branch, compare it with the default branch. If it is a path, review that code.

Working tree:

!`git status --short`

Changed files:

!`git diff --stat HEAD || true`

Read the full diff and enough of the surrounding code to understand it. Look for wrong behaviour, unhandled failures, security problems, data loss, broken callers and missing tests for risky logic. Before you report something, check it against the code and drop it if it does not hold up.

Report the findings with the most serious first. For each one give the file and line, what goes wrong, an input or situation that triggers it, and a suggested fix. Leave out style preferences. If you find nothing serious, say so plainly.
