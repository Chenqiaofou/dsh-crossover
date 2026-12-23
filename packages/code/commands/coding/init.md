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
<!-- 中文 -->
了解这个项目，在根目录写一份 `AGENTS.md`，给以后来这里干活的 AI 看。

先看已经有的：`AGENTS.md`、`CLAUDE.md`、README、依赖或构建文件、自动测试的配置。如果已经有说明文件，就小幅改进，保留原作者写的内容。

只写 AI 自己很难很快弄明白的：

- 构建、检查、测试的准确命令，以及怎么只跑一个测试。
- 整体结构，尤其是要看好几个文件才能明白的部分。
- 和这门语言一般习惯不同的约定，还有已知的坑。

不要罗列文件，不要写空话，在项目里确认不了的也不要写。控制在 100 行左右。写进去的命令，便宜又安全的就跑一遍，并说明哪些没跑。

想重点写的（可能没有）：$ARGUMENTS
