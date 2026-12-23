---
description: Check your uncommitted changes for security problems
argument-hint: "[path or area]"
description-zh: 检查还没提交的改动有没有安全问题
argument-hint-zh: "[路径或范围]"
allowed-tools: Bash(git status:*), Bash(git diff:*)
---

Do a security review of the changes in this working tree. Do not change any files.

Area to concentrate on, if given: $ARGUMENTS

!`git status --short 2>/dev/null || true`

!`git diff --stat HEAD 2>/dev/null || true`

Read the full diff. Follow untrusted input from where it enters to where it is used. Check for injection (SQL, shell, path, template), missing authentication or authorisation, secrets in code or logs, unsafe deserialisation, cross-site scripting, request forgery, weak cryptography and unsafe file handling.

Report only problems you can explain with a concrete attack: who sends what, and what they gain. For each, give the file and line, the severity, how sure you are, and the fix. List anything you could not check. If you find nothing, say what you covered.
<!-- 中文 -->
检查现在的改动有没有安全问题。不要改任何文件。

想重点看的（可能没有）：$ARGUMENTS

!`git status --short 2>/dev/null || true`

!`git diff --stat HEAD 2>/dev/null || true`

看完全部改动。从外部输入进来的地方，一路跟到使用它的地方。检查：注入（SQL、命令、路径、模板）、缺少登录或权限检查、代码或日志里有密钥、不安全的反序列化、跨站脚本、伪造请求、弱加密、不安全的文件处理。

只报你能说清楚怎么被攻击的问题：谁发什么、能得到什么。每个问题写明文件和行号、严重程度、你有多确定、怎么修。没法检查的也列出来。什么都没发现的话，说明你检查了哪些。
