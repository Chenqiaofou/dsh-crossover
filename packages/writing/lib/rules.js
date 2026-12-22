/** Collects the rule files other tools keep, minus what DSH already reads (AGENTS.md and CLAUDE.md). */
import { readFileSync, realpathSync } from 'node:fs'
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import { stampOf, walk } from './files.js'
import { parseFrontmatter } from './template.js'
import { enabledTools, homes, projectChain, samePath } from './tools.js'

const BUDGET = 32 * 1024
const DSH_READS = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']

const list = v => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map(s => String(s).trim()).filter(Boolean)
const text = v => typeof v === 'string' ? v.trim() : ''

/** Each tool's own way of saying when a rule applies. */
const SCOPES = {
  always: () => ({ always: true }),
  cursor: m => m.alwaysApply === 'true' ? { always: true } : { globs: list(m.globs), when: text(m.description) },
  windsurf: m => m.trigger === undefined || m.trigger === 'always_on' ? { always: true }
    : m.trigger === 'glob' ? { globs: list(m.globs) } : m.trigger === 'model_decision' ? { when: text(m.description) } : {},
  copilot: m => list(m.applyTo).some(g => g === '**' || g === '**/*') ? { always: true } : { globs: list(m.applyTo), when: text(m.description) },
  paths: m => list(m.paths).length ? { globs: list(m.paths) } : { always: true },
}

function sources(cwd, h, ids) {
  const out = [], chain = projectChain(cwd), root = chain.at(-1)
  const file = (tool, path, scope = 'always') => { const stamp = stampOf(path); if (stamp && ids.includes(tool)) out.push({ tool, path, stamp, scope }) }
  const folder = (tool, path, scope, extension = '.md') => { if (ids.includes(tool)) for (const f of walk(path, { extension })) out.push({ tool, ...f, scope }) }
  // User-wide first, then the project from broad to specific, as DSH orders its own.
  file('claude', join(h.claude, 'CLAUDE.md'))
  file('codex', join(h.codex, 'AGENTS.md'))
  file('gemini', join(h.gemini, 'GEMINI.md'))
  file('opencode', join(h.opencode, 'AGENTS.md'))
  if (samePath(root, h.home)) return out
  folder('claude', join(root, '.claude/rules'), 'paths')
  file('cursor', join(root, '.cursorrules'))
  folder('cursor', join(root, '.cursor/rules'), 'cursor', '.mdc')
  for (const dir of [...chain].reverse()) file('gemini', join(dir, 'GEMINI.md'))
  file('windsurf', join(root, '.windsurfrules'))
  for (const name of ['.devin/rules', '.windsurf/rules']) folder('windsurf', join(root, name), 'windsurf')
  file('copilot', join(root, '.github/copilot-instructions.md'))
  folder('copilot', join(root, '.github/instructions'), 'copilot', '.instructions.md')
  file('cline', join(root, '.clinerules'))
  for (const name of ['.clinerules', '.cline/rules']) folder('cline', join(root, name), 'paths')
  return out
}

/** @returns {{ signature: string, build(): { text: string, rules: object[] } }} */
export function scanRules(cwd, { h = homes(), tools } = {}) {
  const found = sources(cwd, h, enabledTools(tools))
  const builtIn = [...projectChain(cwd).flatMap(dir => DSH_READS.map(n => join(dir, n))), join(h.dsh, 'AGENTS.md'), join(h.home, '.agents', 'AGENTS.md')]
    .map(path => ({ path, stamp: stampOf(path) })).filter(f => f.stamp)
  return {
    signature: [...found, ...builtIn].map(f => `${f.path}|${f.stamp}`).join('\n'),
    build: () => buildRules(cwd, found, builtIn),
  }
}

function buildRules(cwd, found, builtIn) {
  const root = projectChain(cwd).at(-1)
  const read = path => { try { return readFileSync(path, 'utf8') } catch { return '' } }
  const seen = new Map(builtIn.map(f => [read(f.path).trim(), f.path]))
  const real = new Set(builtIn.map(f => { try { return realpathSync(f.path) } catch { return f.path } }))
  const rules = [], blocks = [], later = []
  let left = BUDGET
  for (const f of found) {
    const { meta, body } = f.scope === 'always' ? { meta: {}, body: read(f.path) } : parseFrontmatter(read(f.path))
    const content = body.trim(), inside = relative(root, f.path)
    const path = (inside.startsWith('..') || isAbsolute(inside) ? f.path : inside).split(sep).join('/')
    const note = status => rules.push({ tool: f.tool, path: f.path, status })
    if (!content) continue
    let where = f.path
    try { where = realpathSync(f.path) } catch { /* read above already coped */ }
    if (seen.has(content) || real.has(where)) { note(`same text as ${basename(seen.get(content) ?? where)}, not sent twice`); continue }
    seen.set(content, f.path); real.add(where)
    const { always, globs = [], when = '' } = SCOPES[f.scope](meta)
    if (always && content.length <= left) { left -= content.length; blocks.push(`<rules path=${JSON.stringify(path)}>\n${content}\n</rules>`); note('always') }
    else if (always) { later.push(`- ${path}: too long to include, read it before you start`); note('too long to include, the agent is told to read it') }
    else if (globs.length) { later.push(`- ${path}: before you change files matching ${globs.join(', ')}`); note(`for ${globs.join(', ')}`) }
    else if (when) { later.push(`- ${path}: ${when.replace(/\s+/g, ' ').slice(0, 300)}`); note('when relevant') }
    else note('only when you mention it')
  }
  const parts = []
  if (blocks.length || later.length) parts.push('This project also keeps rules in files written for other coding tools. Follow them like AGENTS.md. Where they disagree with AGENTS.md or CLAUDE.md, those win.')
  parts.push(...blocks)
  if (later.length) parts.push(`Read these rule files when they apply:\n${later.join('\n')}`)
  return { text: parts.join('\n\n'), rules }
}
