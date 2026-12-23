# Details

[Back to the README](README.md) · [简体中文](DETAILS.zh-CN.md)

## What is read

| Tool | Commands | Rules | Skills |
|---|---|---|---|
| Claude Code | `.claude/commands` | `.claude/rules`, `~/.claude/CLAUDE.md` | `.claude/skills` |
| Codex | `~/.codex/prompts` | `~/.codex/AGENTS.md` | `.codex/skills` |
| Cursor | `.cursor/commands` | `.cursor/rules/*.mdc`, `.cursorrules` | `.cursor/skills` |
| Gemini CLI | `.gemini/commands/*.toml` | `GEMINI.md` | `.gemini/skills` |
| OpenCode | `.opencode/commands` | `~/.config/opencode/AGENTS.md` | `.opencode/skills` |
| Windsurf | `.devin/workflows`, `.windsurf/workflows` | `.devin/rules`, `.windsurf/rules`, `.windsurfrules` | `.devin/skills`, `.windsurf/skills` |
| GitHub Copilot | `.github/prompts/*.prompt.md` | `.github/copilot-instructions.md`, `.github/instructions` | `.github/skills` |
| Cline | | `.clinerules`, `.cline/rules` | |

Nothing is imported or converted, and edits to your files apply within a couple of seconds. Commands and skills are also read from each tool's user folder, such as `~/.claude/commands`. `.dsh/commands` works too, in the Claude Code format. `/commands` lists everything that was found, and what was left out and why.

Each command file keeps its own tool's syntax: `$1` is the first argument in a Codex or OpenCode file and the second in a Claude Code file, and `{{args}}`, `!{command}` and `@{file}` work in Gemini CLI files.

A rule that applies to every task is sent in full, up to 32 KB in total. A rule limited to some files or topics is listed with its condition, and the agent reads it when it applies.

## How conflicts are avoided

- **Command names.** DSH and other plugins keep theirs, even when they load later. Your file gets its tool's name in front: `plan.md` becomes `/claude-plan`. When two tools share a name, the first keeps it and the other becomes `/cursor-ship`. This plugin's own commands step aside too, as `/x-diff`.
- **Rules.** Text that DSH already gets from `AGENTS.md` or `CLAUDE.md` is not sent twice, and those two win when rules disagree.
- **Skills.** DSH's own skills win a shared name.
- **Your Git repository.** `/rewind` never reads or changes it.

If another plugin already does one of these jobs, turn that part off in the [settings](#settings).

## Undo file changes

**Undo** sits in the card that lists the files an answer has changed. It takes them back, except the ones that were changed again later, and then says **Put back**. The agent is told once, with your next message. DSH shows no such card after a restart or when Coding Tools are off; the button is then in the row under the answer.

The button at the top of the conversation lists every file changed so far. The arrow next to one of your messages puts the whole project back to that point, and so does the command:

`/rewind` lists your messages. `/rewind 2` puts the files back as they were before message 2, and `/rewind undo` takes that back. The conversation stays, and the agent is told that the files changed.

- `/rewind` and the arrow restore the whole project, so edits you or another session made since then are undone as well.
- Files ignored by Git, such as `.env`, files over 10 MB and files another program has locked are not saved and not touched.
- While another session is working in the same project, going back has to wait until it is done.
- Copies are kept in `~/.dsh/crossover/snapshots` for 30 days, up to 400 per project. Delete that folder to remove them.
- It needs Git installed, but the project does not have to use it. Your home folder, and projects over 20,000 files or 500 MB, are not saved.
- In a test with 10,000 small files, the first save took 3 seconds and later ones 0.1.

## Included commands

| | |
|---|---|
| `/init` | Write an `AGENTS.md` for this codebase |
| `/review` | Review your changes, a pull request, a branch or a path |
| `/security-review` | Check your changes for security problems |
| `/verify` | Run the project and see whether it really works |
| `/simplify` | Tidy up the code that was just changed, without changing what it does |
| `/commit` | Commit with a message in the project's style |
| `/pr` | Push the branch and open a pull request |
| `/rewind`, `/diff` | Undo or show file changes |
| `/commands` | Show what is loaded from your other tools |
| `/allow` | Run the shell commands a slash command just asked for, once. It is in the menu only while one waits. |
| `/translate`, `/polish`, `/summarize`, `/email`, `/explain` | Everyday writing |
| `/deep-research` | Look into a question on the web, check it in several places and name the sources |
| `/save` | Save the conversation as a Markdown file |
| `/cost` | What this conversation, today and this month cost |
| `/recap` | Where you left off and what comes next |
| `/remember` | Something every conversation should know from now on. `/remember undo` takes the last one back |
| `/doctor` | Whether undo, auto-compact and the rest work here, and what to do if not |

A file of yours with the same name replaces any command that is a prompt, such as `/review` or `/polish`. They come in English and Chinese and follow the language of the app.

`/cost` is an estimate at list prices, with DeepSeek's busy and quiet hours but not Chinese holidays. It is one sum in dollars, or in yuan when the app is in Chinese, converted at 6.706, the official middle rate of 2026-12-22; `dollar` in the settings changes that. A relay or a plan can charge something else. For a model it does not know, it shows the tokens; you can add the price in the [settings](#settings) under `prices`. What was used is written to `~/.dsh/crossover/usage` for a year: only numbers, model names and conversation ids, and nothing is sent anywhere.

`/remember` writes to `~/.dsh/AGENTS.md`, which DSH reads for every conversation, and only touches the lines it added.

## Shell commands and safety

A command file from someone else's repository could try to run anything, so:

- A shell command runs only if the file's own `allowed-tools` or your settings cover it. Otherwise you see the exact command, and `/allow` runs it once.
- All of them are checked before the first one runs. If one fails, nothing is sent to the model.
- They run in the same DSH sandbox, with the same permission mode, as the agent's own shell in that session.
- `@` attaches files only from inside the project, and links that lead out are not followed.

Rules and skills steer the agent, so look through a repository you do not trust before you open it, as you would with `AGENTS.md`.

## Settings

Every button keeps its own setting, and the switches are on the plugin's page in the app (DSH 0.2.3 and later). These can also be set in the profile's `cordis.patch.yml`. The values shown are the defaults, except `tools`, `allow` and `prices`, which are examples. With another package, use its name as the `id`.

```yaml
- id: dsh-crossover
  config:
    tools: [claude, codex, cursor]  # default: all. Also gemini, opencode, windsurf, copilot, cline
    allow: ["Bash(git diff:*)"]     # shell commands that never need /allow; default: none
    shell: true
    rules: true
    skills: true
    rewind: true                    # undo, /rewind and /diff
    compactAt: 200000               # tokens
    compactKeep: 20000              # how much recent text stays word for word
    relayGuard: true                # notice when a relay cuts the conversation
    awake: false                    # keep the computer awake while an agent works
    session: true                   # /cost, /recap, /remember and /doctor
    dollar: 6.706                   # yuan per dollar, for /cost
    prices:                         # for models it does not know, or a relay's own: currency, input, output, cache hit, per million tokens
      my-model: [$, 0.3, 1.2, 0.03]
    bundled: true                   # the prompts that come with it, such as /init, /review and /commit
```

## Not supported

- Hooks are not run, because they start other people's commands without asking.
- `model`, `agent`, `subagent` and `context: fork` in a command file are ignored, and `allowed-tools` does not pre-approve anything for the agent.
- Command names need the letters a-z, digits, `-` or `_`. Files with other names are skipped.
- Sessions on a remote host get no rules, skills, shell commands or `/rewind`.
- In a brand-new conversation, DSH shows a command's error only after the first message.

## Development

No dependencies. Run the tests with `npm test` (Node 22 or later). `packages/` and `client.js` are generated: change the root files, then run `npm run build`.

[MIT](LICENSE). Not affiliated with DeepSeek or the makers of the tools above.

