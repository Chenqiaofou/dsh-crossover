---
description: Tidy up the code that was just changed, without changing what it does
argument-hint: "[path]"
description-zh: 把刚改的代码收拾干净，功能不变
argument-hint-zh: "[路径]"
allowed-tools: Bash(git status:*), Bash(git diff:*)
---
Tidy up the code that was changed, without changing what it does.

Where: $ARGUMENTS

If nothing is named above, take the uncommitted changes:

!`git status --short 2>/dev/null || true`

!`git diff --stat HEAD 2>/dev/null || true`

Look for code that repeats something the project already has, steps that are not needed, names that mislead, and work that is done twice. Fix what makes the code clearly shorter or easier to follow. Leave everything else alone: no new features, no other style, no changes outside this code.

Run the tests afterwards, if there are any. Then list what you changed and why, in one line each. If there is nothing worth changing, say so.
<!-- 中文 -->
把改过的代码收拾干净，功能不能变。

范围：$ARGUMENTS

上面没写的话，就看还没提交的改动：

!`git status --short 2>/dev/null || true`

!`git diff --stat HEAD 2>/dev/null || true`

找出这几种：项目里已经有、又重复写了一遍的；多余的步骤；容易让人误会的名字；同一件事做了两次的。能让代码明显更短或更好懂的才改，其他的别动：不加新功能，不换写法风格，不改范围以外的代码。

有测试的话，改完跑一遍。最后每处改动用一行说明改了什么、为什么。没什么值得改的就直说。
