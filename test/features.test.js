import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as full from '../lib/index.js'
import { helper, start as startAway } from '../lib/features/away.js'
import { looksCut, pickRange, saysTooLong, start as startCompact } from '../lib/features/compact.js'
import { replyText } from '../lib/features/reply.js'
import { ROUTE, start as startRewind } from '../lib/features/rewind.js'
import { fileName, transcript } from '../lib/features/writing.js'
import * as code from '../packages/code/lib/index.js'
import * as daily from '../packages/daily/lib/index.js'
import { Snapshots } from '../lib/snapshots.js'
import { fakeDsh, until } from './fake.js'

function folder(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-feat-')))
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, DSH_HOME: process.env.DSH_HOME }
  Object.assign(process.env, { HOME: join(dir, 'home'), USERPROFILE: join(dir, 'home'), DSH_HOME: join(dir, 'home/.dsh') })
  t.after(() => { for (const [k, v] of Object.entries(before)) v === undefined ? delete process.env[k] : process.env[k] = v; rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })
  mkdirSync(join(dir, 'repo/.claude/commands'), { recursive: true }); mkdirSync(join(dir, 'repo/.git')); mkdirSync(join(dir, 'home'))
  return dir
}
const cell = value => ({ value, get() { return this.value } })

test('every edition together: one owner per feature, nothing twice, the next one takes over', async (t) => {
  const dir = folder(t), dsh = fakeDsh()
  dsh.global.set('init', { name: 'init', description: 'from DSH' })
  writeFileSync(join(dir, 'repo/.claude/commands/ship.md'), 'Ship it')
  const scopes = [code, full, daily].map((module) => { let scoped; const fiber = dsh.ctx.inject([], (c) => { scoped = c }); module.apply(scoped, {}); return fiber })
  const agent = dsh.agent(join(dir, 'repo'))
  const all = ['commands', 'commit', 'diff', 'email', 'explain', 'polish', 'pr', 'review', 'rewind', 'save', 'security-review', 'ship', 'summarize', 'translate']
  await until(() => agent.names().length === all.length, 'all commands')
  assert.deepEqual(agent.names(), all) // no /init: that one is DSH's
  assert.ok(agent.prompts.has('crossover:rules') && agent.prompts.has('crossover:reply'))
  await scopes[1].dispose() // the everything edition goes: coding and everyday take over between them
  await until(() => agent.names().length === all.length, 'the others to take over')
  assert.deepEqual(agent.names(), all)
  await scopes[2].dispose()
  await until(() => !agent.names().includes('translate') && agent.names().includes('rewind'), 'only coding to stay')
  await scopes[0].dispose()
  await until(() => !agent.names().length, 'everything to be gone')
  assert.deepEqual(dsh.warnings, [])
})

test('settings count at once, and a feature that is off is not there', async (t) => {
  const dir = folder(t), dsh = fakeDsh(), config = { rewind: cell(false), writing: cell(false), commands: cell(true), bundled: cell(false), language: cell('auto') }
  full.apply(dsh.ctx, config)
  const agent = dsh.agent(join(dir, 'repo'))
  await until(() => agent.names().length === 1)
  assert.deepEqual(agent.names(), ['commands'])
  config.rewind.value = true; dsh.emit('loader/volatile-update')
  await until(() => agent.names().includes('rewind'))
  config.rewind.value = false; dsh.emit('loader/volatile-update')
  await until(() => !agent.names().includes('rewind'))
  const text = () => agent.prompts.get('crossover:reply').text()
  assert.equal(text(), '')
  config.language.value = 'zh'
  assert.match(text(), /Simplified Chinese/)
  dsh.ctx.dispose()
})

test('an older DSH without some services keeps every other feature', async (t) => {
  const dir = folder(t), dsh = fakeDsh() // no tokenMeter, shell, skills or webServer
  full.apply(dsh.ctx, {})
  const agent = dsh.agent(join(dir, 'repo'), { events: [{ type: 'user/message', data: { message: { content: [{ type: 'text', text: 'Hi' }] } } }] })
  await until(() => agent.names().includes('save'))
  delete agent.session.readEvents
  agent.session.snapshotEvents = () => [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Hello' }] } } }]
  assert.equal((await agent.command('save', 'con')).kind, 'success')
  assert.ok(readdirSync(join(dir, 'repo')).some(n => /^conversation .*\.md$/.test(n)))
  await dsh.run('agent/pre-step', { agent, messages: [], step: 2, signal: new AbortController().signal })
  dsh.ctx.dispose()
})

test('/save and the writing prompts', async (t) => {
  const say = (type, text, source) => ({ type, data: { message: { content: [{ type: 'text', text }], ...source ? { source } : {} } } })
  assert.equal(transcript([say('system/message', 'no'), say('user/message', 'Q', { kind: 'user' }), say('user/message', 'attached', { kind: 'dsh-crossover' }), say('assistant/message', 'A'), { type: 'assistant/message', data: { message: { content: [{ type: 'tool_use' }] } } }]), '## You\n\nQ\n\n## Assistant\n\nA')
  assert.equal(fileName('../../a:b?.md', 'x'), 'a b'); assert.equal(fileName('CON', 'x'), 'x'); assert.equal(fileName('con.notes', 'x'), 'x'); assert.equal(fileName('报告 1.', 'x'), '报告 1'); assert.equal(fileName('C:\\x\\note', 'x'), 'note')
  const dir = folder(t), dsh = fakeDsh()
  daily.apply(dsh.ctx, {})
  const agent = dsh.agent(join(dir, 'repo'), { events: [say('user/message', 'Q')] })
  await until(() => agent.names().includes('save'))
  await agent.command('save', 'talk'); await agent.command('save', 'talk')
  assert.equal(readFileSync(join(dir, 'repo/talk.md'), 'utf8'), '## You\n\nQ\n'); assert.ok(existsSync(join(dir, 'repo/talk 2.md')))
  assert.equal((await agent.command('polish', 'my text')).kind, 'success')
  assert.match(agent.said.at(-1).content[0].text, /^Polish the following[\s\S]*my text$/)
  dsh.ctx.dispose()
})

function compactSetup(t, config, nodes, compactRegion) {
  const dir = folder(t), calls = []
  const measure = () => ({ nodes, totalTokens: nodes.reduce((n, x) => n + x.tokens, 0) })
  const dsh = fakeDsh({ tokenMeter: { measure }, toolResultPruner: { pruneSession() { calls.push('prune') } } }, ['tokenMeter'])
  dsh.services.compaction = { compactRegion: async (start, end) => { calls.push([start, end]); await compactRegion?.(start, end, nodes) } }
  const settings = { compact: true, compactAt: 100_000, compactKeep: 20_000, relayGuard: false, ...config }
  const warnings = []
  startCompact(dsh.ctx, { get: k => settings[k], warn: w => warnings.push(w), name: 'x' }, { file: join(dir, 'limits.json') })
  const agent = dsh.agent(dir, { events: [{ type: 'system/message' }] })
  return { dsh, calls, agent, settings, warnings, step: () => dsh.run('agent/pre-step', { agent, signal: new AbortController().signal }, async () => 'went on') }
}
const nodes = (...tokens) => tokens.map((n, i) => ({ seq: i, tokens: n }))

test('auto-compact runs at the chosen length and keeps recent text', async (t) => {
  assert.deepEqual(pickRange(nodes(5000, 10_000, 10_000, 10_000), 15_000, true), { start: 1, ends: [1] })
  assert.equal(pickRange(nodes(5000, 10_000), 15_000, true), undefined)
  assert.equal(pickRange(nodes(5000, 1000, 20_000), 15_000, true), undefined) // not worth a request
  assert.deepEqual(pickRange(nodes(5000, 500, 12_000, 10, 20), 4000, true), { start: 1, ends: [2, 1] }) // an old long reply is not "recent"
  assert.equal(pickRange(nodes(5000, 500, 12_000), 4000, true), undefined) // the latest reply is
  const shrink = (start, end, list) => { list.splice(start, end - start + 1, { seq: start, tokens: 3000 }) }
  const { calls, agent, settings, warnings, step } = compactSetup(t, {}, nodes(5000, 30_000, 30_000, 15_000, 10_000), (start, end, list) => {
    if (end === 2) throw new Error('region is not a balanced boundary') // it would split a tool call from its result
    shrink(start, end, list)
  })
  assert.equal(await step(), 'went on'); assert.deepEqual(calls, []) // 90,000: not yet
  settings.compactAt = 80_000
  assert.equal(await step(), 'went on')
  assert.deepEqual(calls, ['prune', [1, 2], [1, 1]])
  await step(); assert.equal(calls.length, 3) // short enough now
  settings.compact = false; settings.compactAt = 16_000
  await step(); assert.equal(calls.length, 3)
  assert.deepEqual(warnings, []); assert.ok(agent)
})

test('auto-compact does not wait after a long latest reply that has to stay', async (t) => {
  const list = nodes(5000, 500, 60_000), { calls, step } = compactSetup(t, { compactAt: 32_000 }, list, (start, end, all) => { all.splice(start, end - start + 1, { seq: start, tokens: 3000 }) })
  await step(); assert.deepEqual(calls, [], 'and what a tool just returned is not cut either')
  list.push({ seq: 3, tokens: 10 }, { seq: 4, tokens: 10 }) // one short message and its answer
  await step(); assert.deepEqual(calls, ['prune', [1, 2]])
})

test('auto-compact that fails or cannot help never stops the turn or repeats at every step', async (t) => {
  const { calls, warnings, step } = compactSetup(t, {}, nodes(5000, 60_000, 60_000), () => { throw new Error('no model') })
  assert.equal(await step(), 'went on'); assert.equal(await step(), 'went on')
  assert.equal(calls.length, 2); assert.match(warnings.join(), /no model/)
})

test('auto-compact waits after a failure only while the conversation stays as long', async (t) => {
  const list = nodes(5000, 60_000, 60_000), { calls, settings, step } = compactSetup(t, {}, list, () => { throw new Error('no model') })
  await step(); await step(); assert.equal(calls.length, 2)
  settings.compactAt = 64_000 // the user wants it earlier
  await step(); assert.equal(calls.length, 4)
  list.splice(1, 2, { seq: 1, tokens: 3000 }) // shortened by hand
  await step(); assert.equal(calls.length, 4)
  list.push({ seq: 2, tokens: 40_000 }, { seq: 3, tokens: 20_000 }) // and grown again
  await step(); assert.equal(calls.length, 6)
})

test('relay guard: long conversations that were refused or cut become an overflow DSH can handle', async (t) => {
  assert.ok(saysTooLong({ message: '输入过长' }) && saysTooLong({ status: 413 }) && saysTooLong({ message: "This model's maximum context length is 65536 tokens" }))
  assert.ok(!saysTooLong({ status: 429, message: 'too many tokens' }) && !saysTooLong({ message: 'Rate limit: tokens per minute exceeded' }) && !saysTooLong({ message: '余额不足' }))
  assert.ok(!saysTooLong({ message: 'max_tokens: 200000 > 64000, which is the maximum allowed number of output tokens' }) && !saysTooLong({ status: 401, message: 'maximum number of tokens' }), 'not about the conversation')
  assert.ok(saysTooLong({ message: "'max_tokens' is too large: 8000. This model's maximum context length is 32768 tokens" }))
  for (const message of ['Upstream took too long to respond', '上游响应时间过长', '等待时间太长，请重试', 'Daily token limit reached']) assert.ok(!saysTooLong({ status: 400, message }), message)
  assert.ok(saysTooLong({ message: 'took too long: context_length_exceeded' }))
  const last = { got: 50_000, sent: 40_000 } // the service counts more than the estimate
  assert.ok(looksCut({ got: 51_000, sent: 60_000, last }) && !looksCut({ got: 72_000, sent: 60_000, last }) && !looksCut({ got: 9000, sent: 60_000 }) && !looksCut({ got: 50_500, sent: 41_000, last }))
  const list = nodes(10_000, 50_000)
  const { dsh, agent, settings } = compactSetup(t, { relayGuard: true }, list)
  dsh.services.sessions = { get: () => agent.session }
  const ask = async (chunks, options = {}) => { const got = []; for await (const c of dsh.run('llm/stream', { sessionId: 's', provider: 'p', model: 'm', ...options }, () => (async function* () { yield* chunks })())) got.push(c); return got }
  const refused = [{ type: 'finish', reason: { kind: 'error', failure: { code: 'X', message: '上下文超过长度' } } }]
  assert.equal((await ask(refused))[0].reason.failure.code, 'CONTEXT_WINDOW_EXCEEDED')
  const answer = got => [{ type: 'usage', usage: { inputTokens: got } }, { type: 'text' }]
  assert.deepEqual(await ask(answer(55_000)), answer(55_000))
  list.push({ seq: 2, tokens: 30_000 })
  assert.equal((await ask(answer(55_000)))[0].reason.failure.code, 'CONTEXT_WINDOW_EXCEEDED')
  assert.deepEqual(await ask(answer(20_000)), answer(20_000), 'not twice in a row')
  assert.deepEqual(await ask(refused, { purpose: 'compaction' }), refused)
  settings.relayGuard = false
  assert.deepEqual(await ask(refused), refused)
})

test('staying awake: one helper per system, only while an agent works', async () => {
  assert.deepEqual(helper('darwin', 7), { file: '/usr/bin/caffeinate', args: ['-i', '-w', '7'] })
  const win = helper('win32', 7)
  assert.equal(win.file, 'powershell.exe'); assert.match(Buffer.from(win.args.at(-1), 'base64').toString('utf16le'), /SetThreadExecutionState\(\[uint32\]2147483649\)/)
  assert.equal(helper('linux', 7).file, 'systemd-inhibit')
  const dsh = fakeDsh(), log = []
  const run = () => { log.push('start'); return { on() {}, stdin: { on() {}, end() {} }, kill() { log.push('stop') } } }
  startAway(dsh.ctx, { warn: assert.fail }, { run, linger: 5 })
  const [a, b] = [dsh.agent('.'), dsh.agent('.')]
  for (const [agent, status] of [[a, 'running'], [b, 'running'], [a, 'idle']]) dsh.emit('agent/status', { agent, status })
  assert.deepEqual(log, ['start'])
  dsh.emit('agent/status', { agent: b, status: 'idle' })
  await until(() => log.length === 2); assert.deepEqual(log, ['start', 'stop'])
})

test('reply preferences', () => {
  assert.equal(replyText('auto', 'normal'), '')
  assert.match(replyText('zh', 'short'), /Simplified Chinese[\s\S]*short replies/); assert.match(replyText('Italian', 'normal'), /in Italian/)
})

test('the button under an answer: undo, put back, leave later edits alone, one note for the agent', async (t) => {
  const dir = folder(t), root = join(dir, 'repo'), at = f => join(root, f), read = f => readFileSync(at(f), 'utf8')
  rmSync(join(root, '.git'), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: root })
  const routes = [], dsh = fakeDsh({ webServer: { register: (r) => { routes.push(r) } } })
  startRewind(dsh.ctx, { l: en => en, warn: (w) => { throw new Error(w) }, name: 'x', registrar: { add: () => () => {}, own: (_, id) => id } }, { warmUp: 1e6 })
  const agent = dsh.agent(root)
  const call = async (action, more = {}, { kind = 'owner', type = 'application/json' } = {}) => {
    const body = JSON.stringify({ session: agent.session.id, action, ...more }), res = { setHeader() {}, end(text) { this.body = JSON.parse(text) } }
    await routes[0].handler({ method: 'POST', headers: { 'content-type': type }, async *[Symbol.asyncIterator]() { yield body } }, res, { principal: { kind } })
    return { code: res.statusCode, ...res.body }
  }
  const turn = async (n, work, reason = 'completed') => {
    await dsh.run('agent/pre-step', { agent, step: 1, messages: [{ id: `q${n}`, content: [{ type: 'text', text: `ask ${n}` }] }] })
    dsh.emit('session/event', agent.session, { type: 'assistant/message', data: { message: { id: `r${n}-1` } } })
    work()
    dsh.emit('session/event', agent.session, { type: 'assistant/message', data: { message: { id: `r${n}` } } })
    dsh.emit('session/event', agent.session, { type: 'turn/end', data: { reason: { kind: reason } } })
  }
  writeFileSync(at('a'), '1'); writeFileSync(at('b'), '1')
  assert.equal(routes[0].path, ROUTE); assert.equal((await call('status')).total, 0)
  await turn(1, () => { writeFileSync(at('a'), '2'); writeFileSync(at('b'), '2'); writeFileSync(at('c'), '2') })
  let now = await call('status')
  assert.deepEqual(now.answers.r1, { total: 3, undo: 3, redo: 0, names: ['a', 'b', 'c'] }); assert.deepEqual(now.answers['r1-1'], now.answers.r1)
  assert.deepEqual(now.messages, [], 'the button under the answer is enough')
  agent.status = 'running'; assert.match((await call('answer', { message: 'r1', back: true })).problem, /still working/); agent.status = 'idle'
  const other = dsh.agent(root); other.status = 'running'; assert.match((await call('answer', { message: 'r1', back: true })).problem, /Another conversation/); assert.match((await call('rewind', { message: 'q1' })).problem, /Another conversation/); other.status = 'idle'
  assert.deepEqual(await call('answer', { message: 'r1', back: true }), { code: 200, restored: 2, removed: 1, left: [] })
  assert.equal(read('a'), '1'); assert.ok(!existsSync(at('c'))); assert.equal((await call('status')).answers.r1.redo, 3)
  assert.equal(agent.said.length, 1); assert.match(agent.said[0].content[0].text, /a, b, c/)
  await call('answer', { message: 'r1', back: false })
  assert.equal(read('a'), '2'); assert.equal(read('c'), '2'); assert.deepEqual(agent.said, [], 'back to what the agent knows, so there is nothing to tell')
  writeFileSync(at('b'), 'mine'); now = await call('status'); assert.equal(now.answers.r1.undo, 2)
  await call('answer', { message: 'r1', back: true })
  assert.equal(read('a'), '1'); assert.equal(read('b'), 'mine', 'edited later, so it stays')
  // DSH closes and drops what the agent has not read. The next time the conversation opens, the agent is told anyway.
  const env = { l: en => en, warn: (w) => { throw new Error(w) }, name: 'x', registrar: { add: () => () => {}, own: (_, id) => id } }
  const again = fakeDsh(), told = agent.said.splice(0)[0]
  startRewind(again.ctx, env, { warmUp: 1e6 })
  const reopened = again.agent(root, { id: agent.id })
  await until(() => reopened.said.length, 'the note'); assert.equal(reopened.said[0].id, told.id)
  await again.run('agent/pre-step', { agent: reopened, step: 1, messages: reopened.said.splice(0) })
  const third = fakeDsh(); startRewind(third.ctx, env, { warmUp: 1e6 })
  await until(() => !readdirSync(join(process.env.DSH_HOME, 'crossover', 'notes')).length, 'forgetting the note')
  const later = third.agent(root, { id: agent.id }); await new Promise(done => setTimeout(done, 50)); assert.deepEqual(later.said, [], 'told once is enough')
  again.ctx.dispose(); third.ctx.dispose()
  await turn(2, () => {}); await turn(3, () => writeFileSync(at('a'), '3'), 'aborted')
  now = await call('status')
  assert.equal(now.answers.r2, undefined, 'no button when nothing changed'); assert.equal(now.answers.r3.undo, 1, 'a stopped answer can be undone too'); assert.ok(now.messages.includes('q1'))
  // DSH crashes in the middle of an answer: no button for the answer, so there is one for going back to before it.
  await dsh.run('agent/pre-step', { agent, step: 1, messages: [{ id: 'n4', source: { kind: 'x' }, content: [{ type: 'text', text: 'a note' }] }, { id: 'q4', source: { kind: 'user' }, content: [{ type: 'text', text: 'mine' }] }] }); writeFileSync(at('a'), '4')
  assert.ok(!(await call('status')).messages.includes('q4'), 'not while it is being written')
  const store = new Snapshots(root, { dshHome: process.env.DSH_HOME }); assert.equal((await store.history(agent.session.id)).findLast(s => s.kind === 'message').prompt, 'mine')
  dsh.emit('agent/disposed', { agent }); assert.ok((await call('status')).messages.includes('q4'))
  assert.equal((await call('rewind', { message: 'q4' })).restored, 1); assert.equal(read('a'), '3'); assert.ok((await call('status')).messages.includes('q4'), 'still there, to undo it')
  assert.equal((await call('answer', { message: 'nope' })).problem !== undefined, true)
  assert.equal((await call('status', {}, { kind: 'guest' })).code, 403); assert.equal((await call('status', {}, { type: 'text/plain' })).code, 405); assert.equal((await call('constructor')).code, 400)
  dsh.ctx.dispose()
})
