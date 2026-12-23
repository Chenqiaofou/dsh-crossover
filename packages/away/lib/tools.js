/** Where each coding tool keeps its files. Order is precedence: earlier tools win a shared name. */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

/** Resolved home folders. Every entry can be overridden, which is how the tests stay away from the real ones. */
export function homes({ home = homedir(), env = process.env } = {}) {
  const config = env.XDG_CONFIG_HOME || join(home, '.config')
  return {
    home,
    dsh: env.DSH_HOME || join(home, '.dsh'),
    claude: env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
    codex: env.CODEX_HOME || join(home, '.codex'),
    cursor: join(home, '.cursor'),
    gemini: join(home, '.gemini'),
    opencode: join(config, 'opencode'),
    windsurf: join(home, '.codeium', 'windsurf'),
  }
}

export const TOOLS = {
  dsh: { title: 'DSH', commands: ['.dsh/commands'], userCommands: h => [join(h.dsh, 'commands')] },
  claude: {
    title: 'Claude Code', commands: ['.claude/commands'], userCommands: h => [join(h.claude, 'commands')],
    skills: ['.claude/skills'], userSkills: h => [join(h.claude, 'skills')],
  },
  codex: {
    title: 'Codex', commands: [], userCommands: h => [join(h.codex, 'prompts')], flat: true,
    skills: ['.codex/skills'], userSkills: h => [join(h.codex, 'skills')],
  },
  opencode: {
    title: 'OpenCode', commands: ['.opencode/commands', '.opencode/command'],
    userCommands: h => [join(h.opencode, 'commands'), join(h.opencode, 'command')],
    skills: ['.opencode/skills', '.opencode/skill'], userSkills: h => [join(h.opencode, 'skills'), join(h.opencode, 'skill')],
  },
  cursor: {
    title: 'Cursor', commands: ['.cursor/commands'], userCommands: h => [join(h.cursor, 'commands')],
    skills: ['.cursor/skills'], userSkills: h => [join(h.cursor, 'skills')],
  },
  gemini: {
    title: 'Gemini CLI', commands: ['.gemini/commands'], userCommands: h => [join(h.gemini, 'commands')], extension: '.toml',
    skills: ['.gemini/skills'], userSkills: h => [join(h.gemini, 'skills')],
  },
  windsurf: {
    title: 'Windsurf', commands: ['.devin/workflows', '.windsurf/workflows'], userCommands: h => [join(h.windsurf, 'global_workflows')],
    skills: ['.devin/skills', '.windsurf/skills'], userSkills: h => [join(h.windsurf, 'skills')],
  },
  copilot: { title: 'GitHub Copilot', commands: ['.github/prompts'], userCommands: () => [], extension: '.prompt.md', skills: ['.github/skills'], userSkills: () => [] },
  cline: { title: 'Cline', commands: [], userCommands: () => [] },
}

/** Tools the settings leave on. DSH's own folders are always read. DSH hands over an empty list when nothing is set, which means all of them. */
export const enabledTools = list => Object.keys(TOOLS).filter(id => id === 'dsh' || !Array.isArray(list) || !list.length || list.includes(id))

/** On Windows C:\Users and c:\users are one folder, which relative() knows and === does not. */
export const samePath = (a, b) => relative(a, b) === ''

/** Closest directory at or above cwd that holds .git, else cwd. A home folder kept in Git, for its settings, is not a project. */
export function projectRoot(cwd) {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return samePath(dir, homedir()) ? resolve(cwd) : dir
    if (dirname(dir) === dir) return resolve(cwd)
  }
}

/** cwd and its parents up to the project root, nearest first. */
export function projectChain(cwd) {
  const top = projectRoot(cwd), chain = []
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    chain.push(dir)
    if (samePath(dir, top) || dirname(dir) === dir) return chain
  }
}
