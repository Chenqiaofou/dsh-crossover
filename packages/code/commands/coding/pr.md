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

!`git log --oneline -15 2>/dev/null || true`

Note from the user, if any: $ARGUMENTS

1. Find the default branch and read every commit and the full diff between it and this branch.
2. If this is the default branch, create a new branch with a descriptive name first.
3. If there are uncommitted changes, ask whether they belong in this pull request.
4. Push with `git push -u origin <branch>`. Never force-push.
5. Run `gh pr create` with a short title and a description that says what changed, why, and how it was tested. Only claim tests you ran.
6. Give the user the link.
<!-- 中文 -->
把这个分支的工作开成一个合并请求（PR）。

分支: !`git branch --show-current`

状态：

!`git status --short`

远程仓库：

!`git remote -v`

最近的提交：

!`git log --oneline -15 2>/dev/null || true`

我想写进说明的话（可能没有）：$ARGUMENTS

1. 找到默认分支，看完它和当前分支之间的每个提交和全部改动。
2. 如果现在就在默认分支上，先建一个名字清楚的新分支。
3. 有还没提交的改动，先问我要不要放进这个 PR。
4. 用 `git push -u origin <分支名>` 推送。绝对不要强制推送。
5. 用 `gh pr create` 创建，标题写短，说明里写改了什么、为什么改、怎么测的。只写你真的跑过的测试。
6. 把链接给我。
