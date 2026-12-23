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

!`git status --short 2>/dev/null || true`

Changed files:

!`git diff --stat HEAD 2>/dev/null || true`

Read the full diff and enough of the surrounding code to understand it. Look for wrong behaviour, unhandled failures, security problems, data loss, broken callers and missing tests for risky logic. Before you report something, check it against the code and drop it if it does not hold up.

Report the findings with the most serious first. For each one give the file and line, what goes wrong, an input or situation that triggers it, and a suggested fix. Leave out style preferences. If you find nothing serious, say so plainly.
<!-- 中文 -->
检查代码里真正要紧的问题。不要改任何文件。

检查对象：$ARGUMENTS

上面没写的话，就检查下面这些还没提交的改动。如果是 PR 编号，用 `gh pr view` 和 `gh pr diff` 看。如果是分支，和默认分支比较。如果是路径，就检查那里的代码。

工作区：

!`git status --short 2>/dev/null || true`

改动的文件：

!`git diff --stat HEAD 2>/dev/null || true`

看完全部改动，周围的代码也要看到能看懂为止。找这些问题：行为不对、出错没处理、安全漏洞、会丢数据、影响到别处的调用、有风险的地方没有测试。说出来之前先对着代码核实，站不住脚的就不要提。

最严重的放前面。每个问题写清楚：文件和行号、哪里不对、什么情况下会出问题、建议怎么改。只是写法喜好的不用提。没发现严重问题就直说。
