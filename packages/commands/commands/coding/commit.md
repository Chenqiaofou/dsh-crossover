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

!`git diff --stat HEAD 2>/dev/null || true`

Recent commits, for the message style:

!`git log --oneline -10 2>/dev/null || true`

Note from the user, if any: $ARGUMENTS

1. Read the diff. If files are already staged, commit only those. Otherwise stage the files that belong together, by name.
2. Leave out secrets, credentials, build output and unrelated edits, and tell the user what you left out.
3. Write a short message in the same style as the recent commits. Say why the change was made when the diff does not show it.
4. Commit, then show the result of `git status`.

Do not push, amend, or skip hooks. If a hook fails, report what it said.
<!-- 中文 -->
根据现在的改动，做一个 Git 提交。

分支: !`git branch --show-current`

状态：

!`git status --short`

改动的文件：

!`git diff --stat HEAD 2>/dev/null || true`

最近的提交，参考说明的写法：

!`git log --oneline -10 2>/dev/null || true`

我想写进说明的话（可能没有）：$ARGUMENTS

1. 先看具体改了什么。如果已经有暂存的文件，只提交那些；没有的话，按文件名把属于同一件事的文件加进来。
2. 不要提交密码、密钥、编译产物和不相关的改动，并告诉我你留下了哪些没提交。
3. 说明写短一点，写法和最近的提交一致。看不出为什么要改时，写上原因。
4. 提交，然后给我看 `git status` 的结果。

不要推送，不要改以前的提交，不要跳过检查。检查没通过就告诉我它说了什么。
