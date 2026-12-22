---
description: Check your uncommitted changes for security problems
argument-hint: "[path or area]"
description-zh: 检查还没提交的改动有没有安全问题
argument-hint-zh: "[路径或范围]"
allowed-tools: Bash(git status:*), Bash(git diff:*)
---

Do a security review of the changes in this working tree. Do not change any files.

Area to concentrate on, if given: $ARGUMENTS

!`git status --short`

!`git diff --stat HEAD || true`

Read the full diff. Follow untrusted input from where it enters to where it is used. Check for injection (SQL, shell, path, template), missing authentication or authorisation, secrets in code or logs, unsafe deserialisation, cross-site scripting, request forgery, weak cryptography and unsafe file handling.

Report only problems you can explain with a concrete attack: who sends what, and what they gain. For each, give the file and line, the severity, how sure you are, and the fix. List anything you could not check. If you find nothing, say what you covered.
