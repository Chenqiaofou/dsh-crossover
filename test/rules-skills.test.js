import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { scanRules } from '../lib/rules.js'
import { loadSkill, skillFiles, skillProvider } from '../lib/skills.js'
import { homes } from '../lib/tools.js'

function project(t, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-cross-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'repo/.git'), { recursive: true })
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
  return { dir, repo: join(dir, 'repo'), options: { h: homes({ home: join(dir, 'home'), env: {} }) } }
}

test('rules: each tool decides when a rule applies', (t) => {
  const { repo, options } = project(t, {
    'repo/.cursor/rules/base.mdc': '---\nalwaysApply: true\n---\nUse tabs', 'repo/.cursor/rules/ui.mdc': '---\nglobs: src/**/*.tsx, *.css\nalwaysApply: false\n---\nNamed exports',
    'repo/.cursor/rules/rpc.mdc': '---\ndescription: RPC conventions\nalwaysApply: false\n---\nBody', 'repo/.cursor/rules/manual.mdc': '---\nalwaysApply: false\n---\nManual only', 'repo/.cursor/rules/notes.md': 'ignored',
    'repo/GEMINI.md': 'Gemini root', 'repo/pkg/GEMINI.md': 'Gemini pkg', 'repo/.github/copilot-instructions.md': 'Copilot all', 'repo/.github/instructions/py.instructions.md': "---\napplyTo: '**/*.py'\n---\nPy",
    'repo/.windsurf/rules/w.md': '---\ntrigger: always_on\n---\nWind', 'repo/.clinerules/c.md': 'Cline', 'repo/.claude/rules/api.md': '---\npaths:\n  - "src/api/**"\n---\nApi', 'home/.codex/AGENTS.md': 'Codex home',
  })
  const { text, rules } = scanRules(join(repo, 'pkg'), options).build()
  for (const s of ['Use tabs', 'Gemini root', 'Gemini pkg', 'Copilot all', 'Wind', 'Cline', 'Codex home']) assert.ok(text.includes(s), s)
  for (const s of ['Named exports', 'Manual only', 'ignored', 'Py\n', 'Api\n']) assert.ok(!text.includes(s), s)
  assert.ok(text.indexOf('Codex home') < text.indexOf('Gemini root') && text.indexOf('Gemini root') < text.indexOf('Gemini pkg'))
  assert.match(text, /- \.cursor\/rules\/ui\.mdc: before you change files matching src\/\*\*\/\*\.tsx, \*\.css/)
  assert.match(text, /- \.cursor\/rules\/rpc\.mdc: RPC conventions/)
  assert.match(text, /- \.github\/instructions\/py\.instructions\.md: before you change files matching \*\*\/\*\.py/)
  assert.equal(rules.find(r => r.path.endsWith('manual.mdc')).status, 'only when you mention it')
  assert.ok(!scanRules(repo, { ...options, tools: ['gemini'] }).build().text.includes('Use tabs'))
})

test('rules: nothing DSH already reads is sent twice, and size is limited', (t) => {
  const { repo, options } = project(t, { 'repo/AGENTS.md': 'Shared rules\n', 'repo/.cursorrules': 'Shared rules', 'repo/.windsurfrules': 'x'.repeat(40_000) })
  symlinkSync(join(repo, 'AGENTS.md'), join(repo, 'GEMINI.md'))
  const { text, rules } = scanRules(repo, options).build()
  assert.ok(!text.includes('Shared rules'))
  assert.ok(text.length < 1000 && text.includes('.windsurfrules: too long to include'))
  assert.equal(rules.filter(r => r.status.includes('not sent twice')).length, 2)
  const empty = project(t, { 'repo/AGENTS.md': 'A' })
  assert.equal(scanRules(empty.repo, empty.options).build().text, '')
})

test('skills: found once each, with flags, ranks and change detection', async (t) => {
  const { dir, repo, options } = project(t, {
    'repo/.claude/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Ship it\ndisable-model-invocation: true\n---\nRun ${CLAUDE_SKILL_DIR}/go.sh', 'home/.codex/skills/Bad Name/SKILL.md': 'x',
    'home/.codex/skills/.system/hidden/SKILL.md': 'x', 'home/.cursor/skills/lint/SKILL.md': '# Lint things\nbody',
  })
  mkdirSync(join(repo, '.cursor'), { recursive: true })
  symlinkSync(join(repo, '.claude/skills'), join(repo, '.cursor/skills'))
  assert.equal(skillFiles(repo, options).length, 3)
  const provider = skillProvider(options, assert.fail)
  let changes = 0
  const api = provider.create({ invalidate: () => { changes++ } })
  const found = await api.list({ cwd: repo })
  assert.deepEqual(found.map(s => [s.name, s.description, s.source]), [['deploy', 'Ship it', 'project-claude'], ['lint', 'Lint things', 'user-cursor']])
  assert.ok(found.every(s => s.rank >= 10_000 && s.provider === api.name && !('content' in s)))
  assert.deepEqual(found[0].invocation, { modelInvocable: false, userInvocable: true })
  assert.equal((await api.get(found[0])).content, `Run ${join(repo, '.claude/skills/deploy')}/go.sh`)
  assert.deepEqual(await api.list({ cwd: repo, host: 'ssh' }), [])
  provider.poll(); assert.equal(changes, 0)
  mkdirSync(join(dir, 'home/.gemini/skills/new'), { recursive: true }); writeFileSync(join(dir, 'home/.gemini/skills/new/SKILL.md'), 'New')
  provider.poll(); provider.poll(); assert.equal(changes, 1)
  assert.equal(loadSkill({ path: join(dir, 'home/.gemini/skills/new/SKILL.md'), dir: 'new', scope: 'user', tool: 'gemini' }).name, 'new')
})
