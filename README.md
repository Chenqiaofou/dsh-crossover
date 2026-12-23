# dsh-crossover

**The AI broke your files? One click puts them back.**

A plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). **Undo** sits right next to the files an answer has changed, and works without any setup. It also shortens long conversations at the length you choose, tells you when a long task is done, and shows what you have spent.

English · [简体中文](README.zh-CN.md)

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.svg"><img src="docs/hero-light.svg" width="100%" alt="One take through a DSH window. The camera follows the mouse from button to button: undo next to the changed files, a slider for the length of the conversation, tell me when done, shorter answers, and the commands of other tools."></picture></p>

```bash
dsh plugin --profile web add github:chen256843-arch/dsh-crossover
```

Use the profile you run (`desktop` for the desktop app) and restart DSH. Or open **Plugins → Add plugin** in the app and enter `github:chen256843-arch/dsh-crossover`. Undo needs Git on the computer; `/doctor` tells you if it is missing.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/undo-dark.svg"><img src="docs/undo-light.svg" width="100%" alt="An answer broke a page. One click on Undo next to the changed files puts them back"></picture></p>

Only that answer is undone. Files you edited afterwards are left alone, and **Put back** reverses it. With your next message the model is told which files changed, even if you restarted DSH in between.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/compact-dark.svg"><img src="docs/compact-light.svg" width="100%" alt="A click on the context meter opens a slider that sets when the conversation is shortened"></picture></p>

Any length from 16K up to what your model holds. If your API relay silently cuts long conversations, that is noticed and the conversation is shortened for you.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/away-dark.svg"><img src="docs/away-light.svg" width="100%" alt="A click on Tell me when done, and later a notification"></picture></p>

The button shows up once an answer has been running for 10 seconds. Click the notification to open that conversation.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/reply-dark.svg"><img src="docs/reply-light.svg" width="100%" alt="Two switches set the language and the length of the answers"></picture></p>

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/commands-dark.svg"><img src="docs/commands-light.svg" width="100%" alt="Command files from Claude Code, Cursor and Gemini CLI appear in the slash menu"></picture></p>

Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Windsurf and Copilot, plus their rules and skills. [What is read, and how commands stay safe](DETAILS.md)

<p><picture><source media="(prefers-color-scheme: dark)" srcset="docs/writing-dark.svg"><img src="docs/writing-light.svg" width="100%" alt="The /polish and /translate commands rewrite a rough sentence"></picture></p>

Four more help in any conversation: `/cost` shows what you have spent, `/recap` where you left off, `/remember` keeps something in mind for every conversation from then on, and `/doctor` says what is wrong when a button is missing.

## Take only what you need

| For | Package | Undo | Auto-compact | Tell me | Reply style | Other tools | Writing |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Everything | `dsh-crossover` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Coding | `packages/code` | ✓ | ✓ | ✓ | | ✓ | |
| Everyday chats | `packages/daily` | | ✓ | ✓ | ✓ | | ✓ |
| One thing | `packages/rewind` | ✓ | | | | | |
| | `packages/compact` | | ✓ | | | | |
| | `packages/away` | | | ✓ | | | |
| | `packages/commands` | | | | | ✓ | |
| | `packages/writing` | | | | ✓ | | ✓ |

`/cost`, `/recap`, `/remember` and `/doctor` are in the first three. For any but the first, add its path:

```bash
dsh plugin --profile web add github:chen256843-arch/dsh-crossover#path:/packages/code
```

You can install several. Each button still appears once, and your settings carry over.

## Which DSH

| DSH | What works |
|---|---|
| 0.2.3 and later | Everything |
| 0.1.7 to 0.2.2 | No undo button and no notifications. Type `/rewind` to put files back. The rest works. |

Checked on macOS with 0.1.7, 0.2.2, 0.2.3 and 0.3.0, using a stand-in for the model. Starting DSH took 0.61 s with the plugin and 0.59 s without. The automated tests also run on Windows and Linux, but nobody has tried it there by hand yet. If something is off, [open an issue](https://github.com/chen256843-arch/dsh-crossover/issues).

If it has saved your files once, a star helps others find it.

[MIT](LICENSE). Not affiliated with DeepSeek or the makers of the tools above.
