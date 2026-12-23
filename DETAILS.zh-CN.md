# 详细说明

[回到首页](README.zh-CN.md) · [English](DETAILS.md)

## 会读哪些文件

| 工具 | 命令 | 规则 | 技能 |
|---|---|---|---|
| Claude Code | `.claude/commands` | `.claude/rules`、`~/.claude/CLAUDE.md` | `.claude/skills` |
| Codex | `~/.codex/prompts` | `~/.codex/AGENTS.md` | `.codex/skills` |
| Cursor | `.cursor/commands` | `.cursor/rules/*.mdc`、`.cursorrules` | `.cursor/skills` |
| Gemini CLI | `.gemini/commands/*.toml` | `GEMINI.md` | `.gemini/skills` |
| OpenCode | `.opencode/commands` | `~/.config/opencode/AGENTS.md` | `.opencode/skills` |
| Windsurf | `.devin/workflows`、`.windsurf/workflows` | `.devin/rules`、`.windsurf/rules`、`.windsurfrules` | `.devin/skills`、`.windsurf/skills` |
| GitHub Copilot | `.github/prompts/*.prompt.md` | `.github/copilot-instructions.md`、`.github/instructions` | `.github/skills` |
| Cline | | `.clinerules`、`.cline/rules` | |

不用导入，也不用转换格式，改完文件两三秒内生效。命令和技能也会从各工具的用户文件夹里读，比如 `~/.claude/commands`。`.dsh/commands` 也能用，写法和 Claude Code 一样。输入 `/commands` 可以看到读到了什么，哪些没读、为什么。

每个命令文件按它原来那个工具的写法来：`$1` 在 Codex 和 OpenCode 文件里是第一个参数，在 Claude Code 文件里是第二个；Gemini CLI 文件里可以用 `{{args}}`、`!{命令}` 和 `@{文件}`。

对所有任务都有效的规则会全文发给模型，总共最多 32 KB。只管某些文件或某类任务的规则，只列出适用条件，用到时 AI 再去读。

## 怎么避免冲突

- **命令名**：DSH 和其他插件的名字不动，哪怕它们后加载。你的文件会在前面加上工具名，比如 `plan.md` 变成 `/claude-plan`。两个工具重名时，先读到的保留原名，另一个变成 `/cursor-ship`。插件自己的命令也会让位，比如变成 `/x-diff`。
- **规则**：DSH 已经从 `AGENTS.md`、`CLAUDE.md` 读到的内容不会重复发。规则互相矛盾时，以这两个文件为准。
- **技能**：重名时用 DSH 自己的。
- **你的 Git 仓库**：`/rewind` 不读也不改它。

如果别的插件已经在做其中某件事，可以在[设置](#设置)里单独关掉那一项。

## 回退文件改动

**撤销**在列出改动文件的那张卡片上，只退回这条回答改的文件，之后又改过的不动。点完按钮会变成**恢复**。你发下一条消息时 AI 会知道这件事，只说一次。重启 DSH 后，或关掉了编程工具时，DSH 不显示这张卡片，按钮就在回答下面那一排。

对话顶部的按钮列出到现在为止改过的所有文件。你发的消息旁边有个箭头，点它可以把整个项目退回到那时候，用命令也一样：

`/rewind` 列出你发过的消息。`/rewind 2` 把文件退回到第 2 条消息之前，`/rewind undo` 撤销这次回退。对话保留，AI 也会知道文件变了。

- `/rewind` 和箭头退回的是整个项目，所以这之后你自己改的、别的会话改的也会一起退掉。
- Git 忽略的文件（比如 `.env`）、超过 10 MB 的文件和正被别的程序锁住的文件不存档，也不会动。
- 同一个项目里还有别的会话在干活时，要等它做完才能退回。
- 存档放在 `~/.dsh/crossover/snapshots`，保留 30 天，每个项目最多 400 份。删掉这个文件夹就能清空。
- 电脑上要装 Git，但项目本身不一定要用 Git。用户主文件夹，以及超过 20,000 个文件或 500 MB 的项目不存档。
- 用 10,000 个小文件测过：第一次存档 3 秒，之后每次 0.1 秒。

## 自带命令

| | |
|---|---|
| `/init` | 给项目写一份 `AGENTS.md` |
| `/review` | 审查改动、PR、分支或某个路径 |
| `/security-review` | 检查改动有没有安全问题 |
| `/commit` | 按项目的风格写说明并提交 |
| `/pr` | 推送分支并创建 PR |
| `/rewind`、`/diff` | 回退或查看文件改动 |
| `/commands` | 看从其他工具读到了什么 |
| `/allow` | 同意刚才那条 `/` 命令要运行的终端命令，只这一次。有命令在等你同意时，菜单里才有它 |
| `/translate`、`/polish`、`/summarize`、`/email`、`/explain` | 日常写东西 |
| `/save` | 把对话存成 Markdown 文件 |

像 `/review`、`/polish` 这种提示词命令，可以用你自己的同名文件替换。

## 命令安全

别人仓库里的命令文件可能会想运行任何东西，所以：

- 只有文件自己的 `allowed-tools` 或你的设置允许的终端命令才会直接运行。其他的会先把命令原文给你看，输入 `/allow` 才运行一次。
- 先全部检查，再运行第一条。有一条失败，就什么都不发给模型。
- 命令在 DSH 的沙箱里运行，权限和这个会话里 AI 自己的终端一样。
- `@` 只能带上项目里的文件，指向外面的链接不会跟过去。

规则和技能会影响 AI 的行为。打开不信任的仓库前，先看一眼这些文件，就像看 `AGENTS.md` 一样。

## 设置

按钮会记住自己的设置，开关在界面里的插件页（DSH 0.2.3 及以上）。也可以写在 profile 的 `cordis.patch.yml` 里。下面除了 `tools` 和 `allow` 是例子，其他都是默认值。装的是别的包，就把 `id` 换成那个包的名字。

```yaml
- id: dsh-crossover
  config:
    tools: [claude, codex, cursor]  # 默认全部读，还有 gemini、opencode、windsurf、copilot、cline
    allow: ["Bash(git diff:*)"]     # 不用 /allow 就能运行的终端命令，默认没有
    shell: true
    rules: true
    skills: true
    rewind: true                    # 撤销、/rewind 和 /diff
    compactAt: 200000               # 单位是 token
    compactKeep: 20000              # 最近多少内容原样保留
    relayGuard: true                # 发现中转站截断对话
    awake: false                    # 干活时电脑不休眠
    bundled: true                   # /init、/review、/security-review、/commit、/pr
```

## 不支持的

- 不运行钩子，因为它会不经询问就启动别人写的命令。
- 命令文件里的 `model`、`agent`、`subagent`、`context: fork` 会被忽略；`allowed-tools` 不会替 AI 提前批准操作。
- 命令名只能用 a-z、数字、`-` 和 `_`，其他名字的文件会跳过。
- 会话连着远程主机时，没有规则、技能、终端命令和 `/rewind`。
- 在全新的对话里，命令报错要等发出第一条消息后才会显示，这是 DSH 界面的限制。

## 开发

没有依赖。用 `npm test` 跑测试（Node 22 或更新）。`packages/` 和 `client.js` 是生成的：改根目录的文件，再运行 `npm run build`。

[MIT](LICENSE) 许可。和 DeepSeek 以及上面这些工具的开发商没有关联。

