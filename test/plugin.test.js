import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { bundled, commandRoots, inLanguage, load, resolveCommands, scan } from '../lib/discover.js'
import { ApprovalNeeded, renderCommand } from '../lib/render.js'
import { argumentSubstituter, codexSubstitute, fileReferences, forPowershell, geminiSegments, opencodeSubstituter, parseFrontmatter, parseTomlStrings, segments, shellAllowed, shellQuote, shellRules, simpleCommands, splitArguments } from '../lib/template.js'
import { homes, projectRoot } from '../lib/tools.js'

const fill = (text, args, names) => argumentSubstituter(args, names).substitute(text)

function project(t, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-slash-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
  mkdirSync(join(dir, 'repo/.git'), { recursive: true })
  return dir
}
const run = cwd => command => new Promise((done) => {
  execFile(process.platform === 'win32' ? 'sh' : '/bin/sh', ['-c', command], { cwd }, (error, stdout, stderr) => done({ exitCode: error ? error.code : 0, output: stdout + stderr }))
})
const command = (body, meta = {}, tool) => ({ name: 'x', path: '/tmp/x.md', body, meta, tool })
const testHomes = dir => homes({ home: join(dir, 'home'), env: {} })

test('frontmatter: scalars, lists, blocks, CRLF and none', () => {
  const { meta, body } = parseFrontmatter('---\r\ndescription: "Fix: it" \r\nargument-hint: [issue] [note]\r\nallowed-tools:\r\n  - Bash(git add:*)\r\n  - Read\r\narguments: [issue, branch]\r\nlong: >\r\n  one\r\n  two\r\n---\r\nBody\r\n')
  assert.deepEqual(meta, { description: 'Fix: it', 'argument-hint': '[issue] [note]', 'allowed-tools': ['Bash(git add:*)', 'Read'], arguments: ['issue', 'branch'], long: 'one two' })
  assert.equal(body, 'Body\n')
  assert.deepEqual(parseFrontmatter('---\n---\nHello\n\n---\nmore'), { meta: {}, body: 'Hello\n\n---\nmore' })
  assert.deepEqual(parseFrontmatter('Just text\n---\nmore'), { meta: {}, body: 'Just text\n---\nmore' })
})

test('arguments follow the Claude Code rules', () => {
  assert.deepEqual(splitArguments(`"hello world" second it's`), ['hello world', 'second', `it's`])
  assert.equal(fill('$ARGUMENTS|$0|$1|$ARGUMENTS[1]|$2', '"a b" c'), '"a b" c|a b|c|c|$2')
  assert.equal(fill('Summarize $0', '"$ARGUMENTS from yesterday"'), 'Summarize $ARGUMENTS from yesterday')
  assert.equal(fill('\\$1.00 and \\$ARGUMENTS, \\$HOME $HOME', 'x y'), '$1.00 and $ARGUMENTS, \\$HOME $HOME')
  assert.equal(fill('$issue on $branch, $issues', '12', ['issue', 'branch']), '12 on , $issues')
})

test('shell placeholders are found only where Claude Code finds them', () => {
  const found = body => segments(body).filter(s => s.kind === 'shell').map(s => s.command)
  assert.deepEqual(found('A: !`git status`\nKEY=!`no`\n!`ls`'), ['git status', 'ls'])
  assert.deepEqual(found('x\n```!\nnode -v\ngit status\n```\ny'), ['node -v\ngit status'])
})

test('allowed-tools decides what may run', () => {
  const rules = shellRules('Bash(git status:*), Bash(gh pr view *) Read, Bash(npm test)')
  for (const ok of ['git status', 'git status --short', 'gh pr view 12', 'npm test', 'git status 2>/dev/null || true', `git status "a;b"`]) assert.ok(shellAllowed(ok, rules), ok)
  for (const no of ['git statusx', 'git push', 'npm test --x', 'git status; rm -rf x', 'git status && curl x', 'git status | sh', 'git status $(rm x)', 'git status `rm x`',
    'git status "$(rm x)"', 'git status > file', 'git status\nrm x', 'git status & rm x', 'X=1 git status', 'git status <(rm x)', `git status $'\\'' ; rm x #'`, '', `git status "x`]) assert.ok(!shellAllowed(no, rules), no)
  assert.equal(shellRules('Read, Bash'), true)
  assert.equal(shellRules(['Bash(*)']), true)
  assert.deepEqual(shellRules('BashOutput, Read'), [])
  assert.ok(!shellAllowed('ls', shellRules(undefined)))
})

test('file references skip code, emails and trailing punctuation', () => {
  assert.deepEqual(fileReferences('See @src/a.js, (@b.md) and me@x.com `@no` ```\n@no2\n``` @"with space.txt".'), ['src/a.js', 'b.md', 'with space.txt'])
  assert.deepEqual(fileReferences('看 @src/a.js。'), ['src/a.js'])
})

test('renders arguments, shell output and files together', async (t) => {
  const dir = project(t, { 'repo/src/a.txt': 'hello $0 @src/b.txt', 'repo/src/b.txt': 'B', 'secret.txt': 'S' })
  symlinkSync(join(dir, 'secret.txt'), join(dir, 'repo/link.txt'))
  const cwd = join(dir, 'repo')
  const env = { cwd, sessionId: 's1', run: run(cwd) }
  const text = await renderCommand(command('Look at @$0 in ${CLAUDE_SESSION_ID}\n!`echo out`', { 'allowed-tools': 'Bash(echo:*)' }), 'src/a.txt', env)
  assert.match(text, /^Look at @src\/a\.txt in s1/)
  assert.match(text, /\nout\n/)
  assert.ok(text.endsWith('<file path="src/a.txt">\nhello $0 @src/b.txt\n</file>'))
  assert.ok(!text.includes('path="src/b.txt"'), 'file contents are not expanded again')
  for (const path of ['../secret.txt', 'link.txt', join(dir, 'secret.txt')]) assert.ok(!(await renderCommand(command(`Read @${path}`), '', env)).includes('<file'), path)
  assert.equal(await renderCommand(command('Do it'), ' now please ', env), 'Do it\n\nARGUMENTS: now please')
  assert.equal(await renderCommand(command('Do $1'), 'one', env), 'Do $1\n\nARGUMENTS: one')
})

test('nothing runs when one command is not allowed, and failures stop the command', async (t) => {
  const cwd = join(project(t, {}), 'repo')
  const ran = []
  const env = { cwd, run: async (c) => { ran.push(c); return run(cwd)(c) } }
  await assert.rejects(renderCommand(command('!`echo a`\n!`rm x`', { 'allowed-tools': 'Bash(echo:*)' }), '', env), e => e instanceof ApprovalNeeded && e.commands.join() === 'rm x' && /wants to run this command:\n  rm x/.test(e.message))
  await assert.rejects(renderCommand(command('!`echo $0`', { 'allowed-tools': 'Bash(echo:*)' }), '"x; rm y"', env), ApprovalNeeded)
  assert.deepEqual(ran, [])
  await assert.rejects(renderCommand(command('!`false`', { 'allowed-tools': 'Bash' }), '', env), /exit code 1/)
  assert.equal(await renderCommand(command('none: !`grep zz /dev/null`', { 'allowed-tools': 'Bash' }), '', env), 'none:')
  await assert.rejects(renderCommand(command('!`ls`', { 'allowed-tools': 'Bash' }), '', { cwd, whyNoShell: 'no' }), /and no\. Nothing/)
})

test('approval covers exactly the commands that were shown, and settings can allow more', async (t) => {
  const cwd = join(project(t, {}), 'repo'), env = { cwd, run: run(cwd) }
  const c = command('!`echo $0`', {})
  assert.equal(await renderCommand(c, 'hi', { ...env, approved: new Set(['echo hi']) }), 'hi')
  await assert.rejects(renderCommand(c, 'other', { ...env, approved: new Set(['echo hi']) }), ApprovalNeeded)
  assert.equal(await renderCommand(c, 'hi', { ...env, allow: ['Bash(echo:*)'] }), 'hi')
})

test('discovery: precedence, subfolders, bad names, bundled files', (t) => {
  const dir = project(t, {
    'repo/.claude/commands/frontend/Button.md': 'Make a button', 'repo/.claude/commands/review.md': '---\ndescription: Mine\n---\nR',
    'repo/pkg/.claude/commands/review.md': 'Nearer', 'home/.claude/commands/review.md': 'User', 'home/.claude/commands/浏览.md': 'x', 'home/.dsh/commands/README.md': 'no',
  })
  const roots = [...commandRoots(join(dir, 'repo/pkg'), { h: testHomes(dir) }), bundled('coding')]
  const { commands, skipped } = resolveCommands(scan(roots).files)
  assert.equal(commands.get('review').description, 'Nearer')
  assert.equal(commands.get('frontend-button').scope, 'project')
  assert.deepEqual(['commit', 'init', 'pr', 'security-review', 'simplify', 'verify'].map(n => commands.get(n).scope), Array(6).fill('bundled'))
  assert.equal(skipped.length, 3)
  const before = scan(roots).signature
  writeFileSync(join(dir, 'home/.claude/commands/new.md'), 'N')
  assert.notEqual(scan(roots).signature, before)
})

test('every tool is found, and shared names never collide', (t) => {
  const dir = project(t, {
    'repo/.dsh/commands/ship.md': 'dsh ship', 'repo/.claude/commands/ship.md': 'claude ship', 'repo/.cursor/commands/ship.md': 'cursor ship',
    'repo/.opencode/command/ship.md': 'claude ship', 'repo/.opencode/commands/same.md': 'Same', 'repo/.cursor/commands/same.md': 'Same\n',
    'repo/.gemini/commands/git/fix.toml': 'prompt = "Fix {{args}}"', 'repo/.gemini/commands/broken.toml': 'description = "x"',
    'home/.codex/prompts/draft.md': 'Draft', 'home/.codex/prompts/sub/no.md': 'no', 'repo/.windsurf/workflows/deploy.md': '# Deploy', 'repo/.github/prompts/test-it.prompt.md': 'Test',
    'repo/.github/prompts/other.md': 'no', 'repo/.claude/commands/plan.md': 'My plan', 'repo/.claude/commands/commit.md': 'Mine',
  })
  const { commands, skipped } = resolveCommands(scan([...commandRoots(join(dir, 'repo'), { h: testHomes(dir) }), bundled('coding')]).files, new Set(['plan', 'review', 'cursor-ship']))
  const names = Object.fromEntries([...commands].map(([n, c]) => [n, c.scope === 'bundled' ? 'bundled' : c.tool]))
  assert.deepEqual(names, {
    ship: 'dsh', 'claude-ship': 'claude', 'opencode-ship': 'opencode', same: 'opencode', 'git-fix': 'gemini', draft: 'codex', deploy: 'windsurf', 'test-it': 'copilot',
    'claude-plan': 'claude', commit: 'claude', init: 'bundled', pr: 'bundled', 'security-review': 'bundled', simplify: 'bundled', verify: 'bundled',
  })
  assert.deepEqual(skipped.map(s => s.reason.replace(dir, '').replaceAll('\\', '/')).sort(), ['both /ship and /cursor-ship are taken', 'it has no prompt = "..." entry', 'same text as /repo/.opencode/commands/same.md'])
  const only = scan(commandRoots(join(dir, 'repo'), { h: testHomes(dir), tools: ['gemini'] })).files
  assert.deepEqual([...new Set(only.map(f => f.tool))], ['dsh', 'gemini'])
  assert.deepEqual(commandRoots(dir, { h: testHomes(dir), tools: [] }), commandRoots(dir, { h: testHomes(dir) }), 'DSH turns a list that is not set into an empty one')
})

test('Gemini CLI: TOML, {{args}}, !{command} and @{file}', async (t) => {
  assert.deepEqual(parseTomlStrings('# c\ndescription = "a \\"b\\" # c" # d\nn = 3\nprompt = """\nHi \\u0041 \\\n   there "q" ""\n"""\nlit = \'\'\'\nraw \\n\'\'\'\n[s]\nprompt = "no"\n'),
    { description: 'a "b" # c', prompt: 'Hi A there "q" ""\n', lit: 'raw \\n' })
  assert.deepEqual(geminiSegments('a !{echo {x}} @{p} !{open').map(s => s.kind), ['text', 'shell', 'text', 'file', 'text'])
  const cwd = join(project(t, { 'repo/doc.md': 'DOC {{args}}', 'secret.txt': 'S' }), 'repo'), env = { cwd, run: run(cwd), powershell: false, allow: ['Bash(echo:*)'] }
  assert.equal(await renderCommand(command('Do {{args}}: !{echo {{args}}} @{doc.md} @{../secret.txt}', {}, 'gemini'), `it's $(whoami); ls`, env),
    `Do it's $(whoami); ls: it's $(whoami); ls <file path="doc.md">\nDOC {{args}}\n</file> @{../secret.txt}`)
  assert.equal(await renderCommand(command('Log it', {}, 'gemini'), '1.2 added', env), 'Log it\n\n/x 1.2 added')
  assert.equal(shellQuote(`it's`, true), `'it''s'`); assert.equal(shellQuote('it’s', true), `'it’’s'`)
})

test('Codex, OpenCode and the plain formats', async (t) => {
  assert.deepEqual(codexSubstitute('$1|$2|$FILE|$HOME|$$5|$OPT', 'a FILE="x y"', '[OPT=<n>]'), { text: 'a||x y|$HOME|$5|', used: true })
  assert.equal(codexSubstitute('All: $ARGUMENTS', 'a "b c"').text, 'All: a "b c"')
  assert.equal(opencodeSubstituter('api stable branch', '$1 $2').substitute('$1 with $2'), 'api with stable branch')
  assert.equal(opencodeSubstituter('a', '$1 $2').substitute('$1-$2-'), 'a--')
  const cwd = join(project(t, { 'repo/a.md': 'A' }), 'repo'), env = { cwd, run: run(cwd) }
  await assert.rejects(renderCommand(command('Log !`git log -$1`', {}, 'opencode'), '5', env), e => e.commands[0] === 'git log -5' && !/allowed-tools/.test(e.message))
  await assert.rejects(renderCommand(command('X $1', {}, 'opencode'), '!`touch pwned`', env).then((text) => { assert.equal(text, 'X !`touch pwned`'); throw new Error('sent as text') }), /sent as text/)
  assert.equal(await renderCommand(command('Read @a.md $1', {}, 'cursor'), 'now', env), 'Read @a.md $1\n\nnow\n\n<file path="a.md">\nA\n</file>')
  assert.equal(await renderCommand(command('Run !`ls` ${input:name}', {}, 'copilot'), '', env), 'Run !`ls` ${input:name}')
})

test('reviewing works without a repository, and Git never fills the message with errors', async (t) => {
  const cwd = join(project(t, {}), 'repo'), file = scan([bundled('coding')]).files.find(f => f.path.endsWith('simplify.md')), command = { name: 'b', path: file.path, ...load(file.path) }
  await run(cwd)('git init -q'); assert.ok(!(await renderCommand(command, '', { cwd, run: run(cwd) })).includes('fatal'))
  rmSync(join(cwd, '.git'), { recursive: true }); assert.ok(!(await renderCommand(command, '', { cwd, run: run(cwd) })).includes('fatal'))
})

test('every bundled command renders in a fresh repository without commits', async (t) => {
  const cwd = join(project(t, {}), 'repo')
  rmSync(join(cwd, '.git'), { recursive: true })
  await run(cwd)('git init -q')
  const { files } = scan([bundled('coding'), bundled('writing'), bundled('session')])
  assert.equal(files.length, 14)
  for (const file of files) {
    const command = { name: 'b', path: file.path, ...load(file.path) }, [en, zh] = [false, true].map(chinese => inLanguage(command.body, chinese))
    assert.ok(!/[\u4e00-\u9fff]/.test(en) && /[\u4e00-\u9fff]/.test(zh) && !zh.includes('<!--'), file.path)
    // Both ask for the same commands and take the same arguments.
    const shell = body => segments(body).filter(s => s.kind === 'shell').map(s => s.command)
    assert.deepEqual(shell(zh), shell(en), file.path); assert.equal(zh.split('!`').length, shell(zh).length + 1, file.path); assert.ok(en.includes('$ARGUMENTS') && zh.includes('$ARGUMENTS'), file.path)
    for (const body of [en, zh]) assert.ok((await renderCommand({ ...command, body }, 'note', { cwd, run: run(cwd) })).length > 60, file.path)
  }
})

test('PowerShell on Windows: "|| true", /dev/null, and what may run', async (t) => {
  const cwd = join(project(t, {}), 'repo'), ran = []
  const env = { cwd, powershell: true, run: async (c) => { ran.push(c); return { exitCode: /HEAD|log/.test(c) ? 1 : 0, output: 'out' } } }
  for (const file of scan([bundled('coding')]).files) await renderCommand({ name: 'b', path: file.path, ...load(file.path) }, '', env)
  assert.ok(ran.includes('git diff --stat HEAD 2>$null') && ran.includes('git log --oneline -10 2>$null') && !ran.some(c => c.includes('||')))
  assert.deepEqual(forPowershell('git status 2>/dev/null'), { command: 'git status 2>$null', mayFail: false })
  await assert.rejects(renderCommand(command('!`git log`', { 'allowed-tools': 'Bash' }), '', env), /exit code 1/)
  const rules = shellRules('Bash(git diff:*)'), tricky = 'git diff "\\"; rm x; \\""'
  assert.ok(shellAllowed('git diff src\\a.js', rules, true)); assert.ok(!shellAllowed('git diff \\; rm x', rules, true)); assert.ok(!shellAllowed('git diff ”; rm x; ”', rules, true))
  assert.ok(!shellAllowed(tricky, rules, true)); assert.equal(simpleCommands(tricky).length, 1, 'one command for a POSIX shell')
})

test('a home folder that is a Git repository is not the project of everything in it', (t) => {
  const dir = project(t, { 'home/work/pkg/a.txt': 'a', 'home/code/b.txt': 'b' }), before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  t.after(() => { for (const [k, v] of Object.entries(before)) v === undefined ? delete process.env[k] : process.env[k] = v })
  Object.assign(process.env, { HOME: join(dir, 'home'), USERPROFILE: join(dir, 'home') })
  mkdirSync(join(dir, 'home/.git')); mkdirSync(join(dir, 'home/code/.git'))
  assert.equal(projectRoot(join(dir, 'home/work/pkg')), join(dir, 'home/work/pkg'))
  assert.equal(projectRoot(join(dir, 'home/code')), join(dir, 'home/code'))
})
