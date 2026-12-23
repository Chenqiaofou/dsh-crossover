# dsh-crossover

**AI 改坏了文件？点一下就撤销。**

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件。**撤销**按钮就在 AI 改过的文件旁边，装上就能用，不用设置。它还能按你定的长度自动压缩对话，任务做完了叫你，算出花了多少人民币。

[English](README.md) · 简体中文

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/hero-zh-dark.svg"><img src="docs/hero-zh-light.svg" width="100%" alt="一镜到底看 DSH 窗口，镜头跟着鼠标走过每个按钮：文件旁边的撤销、对话长度的滑块、做完叫我、回答长短，还有别的工具的命令。"></picture></p>

```bash
dsh plugin --profile web add github:chen256843-arch/dsh-crossover
```

`web` 换成你用的 profile（桌面版是 `desktop`），装好重启 DSH。也可以在界面里打开 **插件 → 添加插件**，填 `github:chen256843-arch/dsh-crossover`。撤销要用到 Git，电脑上没装的话，`/doctor` 会告诉你怎么装。

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/undo-zh-dark.svg"><img src="docs/undo-zh-light.svg" width="100%" alt="AI 把页面改乱了，点文件旁边的撤销就回来了"></picture></p>

只撤销这一条回答改的文件，你后来自己改过的不动，点「恢复」可以反悔。你发下一条消息时，模型会知道哪些文件退回去了，中间重启过 DSH 也一样。

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/compact-zh-dark.svg"><img src="docs/compact-zh-light.svg" width="100%" alt="点上下文用量，拖滑块设定到多长就压缩"></picture></p>

从 16K 到模型的上限都能设。如果中转站偷偷截断长对话，插件会发现并自动压缩。

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/away-zh-dark.svg"><img src="docs/away-zh-light.svg" width="100%" alt="点一下做完叫我，之后收到通知"></picture></p>

回答跑了 10 秒以上，这个按钮才出现。点通知直接打开那个对话。

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/reply-zh-dark.svg"><img src="docs/reply-zh-light.svg" width="100%" alt="两个开关，选回答的语言和长短"></picture></p>

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/commands-zh-dark.svg"><img src="docs/commands-zh-light.svg" width="100%" alt="Claude Code、Cursor、Gemini CLI 的命令文件出现在斜杠菜单里"></picture></p>

支持 Claude Code、Codex、Cursor、Gemini CLI、OpenCode、Windsurf、Copilot，它们的规则和技能也会照着做。[会读哪些文件，命令怎样保证安全](DETAILS.zh-CN.md)

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/writing-zh-dark.svg"><img src="docs/writing-zh-light.svg" width="100%" alt="/polish 和 /translate 改写一句随手写的话"></picture></p>

还有四个哪种对话都用得上的：`/cost` 看花了多少钱（人民币），`/recap` 看上次做到哪了，`/remember` 记住一句话，以后每个对话都照做，`/doctor` 在按钮不见了、不好用时检查哪里不对。

## 只装你要的

| 用来 | 包 | 撤销 | 自动压缩 | 做完叫我 | 回答方式 | 其他工具的命令 | 写作 |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|
| 全都要 | `dsh-crossover` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 编程 | `packages/code` | ✓ | ✓ | ✓ | | ✓ | |
| 日常聊天、写东西 | `packages/daily` | | ✓ | ✓ | ✓ | | ✓ |
| 只要一样 | `packages/rewind` | ✓ | | | | | |
| | `packages/compact` | | ✓ | | | | |
| | `packages/away` | | | ✓ | | | |
| | `packages/commands` | | | | | ✓ | |
| | `packages/writing` | | | | ✓ | | ✓ |

`/cost`、`/recap`、`/remember`、`/doctor` 在前三个包里都有。除了第一个，其他的在后面加上路径：

```bash
dsh plugin --profile web add github:chen256843-arch/dsh-crossover#path:/packages/code
```

可以同时装几个，每个按钮还是只出现一次，设置也会跟过去。

## 支持哪些 DSH 版本

| DSH | 能用什么 |
|---|---|
| 0.2.3 及以上 | 全部 |
| 0.1.7 到 0.2.2 | 没有撤销按钮和通知，可以输入 `/rewind` 退回文件，其他照常 |

在 macOS 上用 0.1.7、0.2.2、0.2.3、0.3.0 实际跑过，测试时用的是假模型。DSH 启动时间：装了 0.61 秒，不装 0.59 秒。Windows 和 Linux 上自动测试也通过了，但还没有人在真机上手动试过，遇到问题请[告诉我](https://github.com/chen256843-arch/dsh-crossover/issues)。

如果它帮你救回过文件，欢迎点个星，让更多人看到。

[MIT](LICENSE) 许可。和 DeepSeek 以及上面这些工具的开发商没有关联。
