/** Turns a command file plus arguments into the prompt the model receives. */
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { projectRoot } from './tools.js'
import { argumentSubstituter, codexSubstitute, fileReferences, forPowershell, geminiSegments, opencodeSubstituter, segments, shellAllowed, shellQuote, shellRules, simpleCommands } from './template.js'

const MAX_FILE = 64 * 1024
const MAX_FILES = 20
const MAX_OUTPUT = 30_000
// Exit code 1 means "nothing found" or "different" for these, not a failure.
const EXIT_ONE_IS_FINE = /^(?:grep|egrep|fgrep|rg|find|diff|test|\[|git (?:diff|grep))(?:\s|$)/

export class CommandError extends Error {}

/** Thrown before anything runs, when shell commands need the user's go-ahead. */
export class ApprovalNeeded extends CommandError {
  constructor(message, commands) { super(message); this.commands = commands }
}

/** "git log --oneline" suggests "git log"; "touch /tmp/x" suggests "touch". */
const suggestion = (line) => {
  const [first, second = ''] = (simpleCommands(line)?.[0] ?? line).split(/\s+/)
  return /^[a-z][a-z-]*$/.test(second) ? `${first} ${second}` : first
}

const clip = (text, max) => text.length <= max ? text : `${text.slice(0, max)}\n[cut: ${text.length - max} more characters]`

/** Contents of an @path inside the project. Anything else stays as typed, for the agent's own tools to handle. */
export function readReference(reference, cwd) {
  try {
    const home = reference.startsWith('~/') ? join(homedir(), reference.slice(2)) : reference
    const path = realpathSync(isAbsolute(home) ? home : resolve(cwd, home))
    const inside = relative(realpathSync(projectRoot(cwd)), path)
    if (inside.startsWith('..') || isAbsolute(inside)) return undefined
    const stat = statSync(path)
    if (stat.isDirectory()) {
      const names = readdirSync(path, { withFileTypes: true }).map(e => e.name + (e.isDirectory() ? '/' : '')).sort()
      return clip(names.slice(0, 200).join('\n') + (names.length > 200 ? `\n[${names.length - 200} more]` : ''), MAX_FILE)
    }
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) return undefined
    const data = readFileSync(path)
    if (data.subarray(0, 8000).includes(0)) return undefined
    return clip(data.toString('utf8'), MAX_FILE)
  } catch { return undefined }
}

/** Split a command into text, shell and file parts, with the arguments filled in by its own tool's rules. */
function expand(command, args, env) {
  const { body, meta, tool = 'claude' } = command
  const text = t => [{ kind: 'text', text: t }]
  if (tool === 'codex') {
    const { text: filled, used } = codexSubstitute(body, args, command.hint)
    return { parts: text(filled), used }
  }
  if (tool === 'opencode') {
    const { substitute, used } = opencodeSubstituter(args, body)
    return { used, parts: segments(body).map(p => p.kind === 'text' ? { ...p, text: substitute(p.text) } : { ...p, command: substitute(p.command) }) }
  }
  if (tool === 'gemini') {
    return {
      used: body.includes('{{args}}'), fallback: `/${command.name} ${args}`,
      parts: geminiSegments(body).map(p => p.kind === 'text' ? { ...p, text: p.text.replaceAll('{{args}}', () => args) }
        : p.kind === 'shell' ? { ...p, command: p.command.replaceAll('{{args}}', () => shellQuote(args, env.powershell)) } : p),
    }
  }
  // These three send the file as written.
  if (tool === 'cursor' || tool === 'windsurf' || tool === 'copilot') return { parts: text(body), used: false, mentions: tool === 'cursor' }
  const { substitute, state } = argumentSubstituter(args, meta.arguments)
  const variables = t => t
    .replaceAll('${CLAUDE_PROJECT_DIR}', projectRoot(env.cwd))
    .replaceAll('${CLAUDE_SKILL_DIR}', dirname(command.path))
    .replaceAll('${CLAUDE_SESSION_ID}', env.sessionId ?? '')
  const fill = t => variables(substitute(t))
  const parts = segments(body).map(p => p.kind === 'text' ? { ...p, text: fill(p.text) } : { ...p, command: fill(p.command) })
  return { parts, used: state.used, fallback: `ARGUMENTS: ${args}`, mentions: true, rules: shellRules(variables([meta['allowed-tools'] ?? ''].flat().join(', '))) }
}

/**
 * @param command - loaded command file
 * @param rawArgs - text typed after the command name
 * @param env - { cwd, sessionId, run(command) -> { exitCode, output }, allow, approved } ; run is absent when shell is
 *   unavailable, powershell says that run() uses PowerShell, allow holds the rules from the settings, approved holds the exact commands the user just agreed to
 */
export async function renderCommand(command, rawArgs, env) {
  const { l = en => en } = env
  const args = rawArgs.trim()
  const { parts, used, fallback = args, mentions = false, rules = [] } = expand(command, args, env)

  // Check every command before running the first one.
  const wanted = parts.filter(p => p.kind === 'shell').map(p => p.command)
  if (wanted.length && !env.run) throw new CommandError(l(`/${command.name} runs shell commands, and ${env.whyNoShell ?? 'no shell is available here'}. Nothing was sent.`, `/${command.name} 要运行终端命令，但${env.whyNoShell ?? '这里没有终端'}。什么都没有发出去。`))
  const settings = shellRules(env.allow)
  const uncovered = wanted.filter(c => !env.approved?.has(c) && !shellAllowed(c, rules, env.powershell) && !shellAllowed(c, settings, env.powershell))
  if (uncovered.length) {
    const own = command.tool === undefined || command.tool === 'claude' || command.tool === 'dsh'
    const allow = `/${env.allowName ?? 'allow'}`, rule = `allowed-tools: Bash(${suggestion(uncovered[0])}:*)`
    throw new ApprovalNeeded([
      l(`/${command.name} wants to run ${uncovered.length === 1 ? 'this command' : 'these commands'}:`, `/${command.name} 想运行这些命令：`), ...uncovered.map(c => `  ${c}`),
      l(`Type ${allow} to run ${uncovered.length === 1 ? 'it' : 'them'} once.${own ? ` To always allow it, add "${rule}" to ${command.path}.` : ''} Nothing has run or been sent.`,
        `输入 ${allow} 就运行这一次。${own ? `想以后都允许，在 ${command.path} 里加一行“${rule}”。` : ''}现在什么都还没运行，也没发出去。`),
    ].join('\n'), uncovered)
  }

  let prompt = '', prose = ''
  for (const part of parts) {
    if (part.kind === 'text') { prompt += part.text; prose += part.text; continue }
    if (part.kind === 'file') {
      const content = readReference(part.path, env.cwd)
      prompt += content === undefined ? part.text : `<file path=${JSON.stringify(part.path)}>\n${content}\n</file>`
      continue
    }
    const { command: line, mayFail } = env.powershell ? forPowershell(part.command) : { command: part.command }
    const { exitCode, output, problem } = await env.run(line)
    const last = part.command.split(/&&|\|\||[;|\n]/).at(-1).trim()
    if (problem || (exitCode !== 0 && !mayFail && !(exitCode === 1 && EXIT_ONE_IS_FINE.test(last)))) {
      throw new CommandError([l(`/${command.name} stopped: a shell command failed (${problem ?? `exit code ${exitCode}`}).`, `/${command.name} 停下了：有个终端命令失败了（${problem ?? `退出码 ${exitCode}`}）。`), part.command, clip(output, 2000), l('Nothing was sent.', '什么都没有发出去。')].join('\n'))
    }
    prompt += clip(output.replace(/\s+$/, ''), MAX_OUTPUT)
    prose += ' '
  }
  if (args && !used) { prompt = `${prompt.trimEnd()}\n\n${fallback}`; prose += `\n${args}` }

  const attached = []
  for (const reference of mentions ? fileReferences(prose).slice(0, MAX_FILES) : []) {
    const content = readReference(reference, env.cwd)
    if (content !== undefined) attached.push(`<file path=${JSON.stringify(reference)}>\n${content}\n</file>`)
  }
  prompt = [prompt.trim(), ...attached].join('\n\n')
  if (!prompt) throw new CommandError(l(`${command.path} is empty.`, `${command.path} 是空的。`))
  return prompt
}
