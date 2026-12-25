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
import { remembered, start as startSession } from '../lib/features/session.js'
import { ROUTE, start as startRewind } from '../lib/features/rewind.js'
import { fileName, transcript } from '../lib/features/writing.js'
import * as code from '../packages/code/lib/index.js'
import * as daily from '../packages/daily/lib/index.js'
import { addUp, busyHour, costOf, Ledger } from '../lib/cost.js'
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
  const all = ['commands', 'commit', 'cost', 'deep-research', 'diff', 'doctor', 'email', 'explain', 'polish', 'pr', 'recap', 'remember', 'review', 'rewind', 'save', 'security-review', 'ship', 'simplify', 'summarize', 'translate', 'verify']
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
  const dir = folder(t), dsh = fakeDsh(), config = { rewind: cell(false), writing: cell(false), session: cell(false), commands: cell(true), bundled: cell(false), language: cell('auto') }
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
  const dir = folder(t), dsh = fakeDsh() // no tokenMeter, shell, skills or connection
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
  const routes = [], dsh = fakeDsh({ connection: { fetch: { register: (r) => { routes.push(r) } } } })
  startRewind(dsh.ctx, { l: en => en, warn: (w) => { throw new Error(w) }, name: 'x', registrar: { add: () => () => {}, own: (_, id) => id } }, { warmUp: 1e6 })
  const agent = dsh.agent(root)
  const call = async (action, more = {}, { type = 'application/json' } = {}) => {
    const body = JSON.stringify({ session: agent.session.id, action, ...more }), res = await routes[0].fetch(new Request(`http://127.0.0.1${ROUTE}`, { method: 'POST', headers: { 'content-type': type }, body }))
    return { code: res.status, ...await res.json() }
  }
  const turn = async (n, work, reason = 'completed') => {
    await dsh.run('agent/pre-step', { agent, step: 1, messages: [{ id: `q${n}`, content: [{ type: 'text', text: `ask ${n}` }] }] })
    dsh.emit('session/event', agent.session, { type: 'assistant/message', data: { message: { id: `r${n}-1` } } })
    work()
    dsh.emit('session/event', agent.session, { type: 'assistant/message', data: { message: { id: `r${n}` } } })
    dsh.emit('session/event', agent.session, { type: 'turn/end', data: { reason: { kind: reason } } })
  }
  writeFileSync(at('a'), '1'); writeFileSync(at('b'), '1')
  assert.equal(routes[0].path, ROUTE); assert.ok(ROUTE.startsWith('/api/'), 'behind the check DSH makes for its own calls'); assert.deepEqual(routes[0].methods, ['POST']); assert.equal((await call('status')).total, 0)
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
  assert.equal((await call('status', {}, { type: 'text/plain' })).code, 415); assert.equal((await call('status', { more: 'x'.repeat(5000) })).code, 413); assert.equal((await call('constructor')).code, 400)
  dsh.ctx.dispose()
})

const BUSY = Date.UTC(2026, 11, 22, 2), QUIET = Date.UTC(2026, 11, 22, 12) // a Tuesday, 10:00 and 20:00 in Beijing
const use = (model, more = {}) => ({ model, time: QUIET, input: 1e6, output: 0, read: 0, write: 0, ...more })

test('prices: names are recognized in every spelling, by time of day and by size', () => {
  assert.ok(busyHour(BUSY) && !busyHour(QUIET) && !busyHour(Date.UTC(2026, 11, 26, 2)) && !busyHour(Date.UTC(2026, 11, 22, 4, 30)))
  for (const id of ['deepseek-flash', 'deepseek-v4.1-flash', 'deepseek-v4.1-flash-1214', 'deepseek-ai/DeepSeek-V4-Flash']) assert.deepEqual(costOf(use(id), { chinese: true }), { sign: '¥', amount: 1 }, id)
  assert.deepEqual(costOf(use('deepseek-v4-pro', { time: BUSY }), { chinese: true }), { sign: '¥', amount: 9 }); assert.deepEqual(costOf(use('deepseek-flash', { time: BUSY })), { sign: '$', amount: 0.3 })
  for (const id of ['deepseek-v3', 'deepseek-flashy', 'my-model', 'gpt-6.2', 'gpt-6.2-astra-tiny']) assert.equal(costOf(use(id)), undefined, id)
  const opus = costOf(use('claude-opus-5-5', { input: 1e5 })).amount
  for (const id of ['anthropic/claude-opus-5.5', 'claude-opus-5-5-20261001', 'claude-opus-5-5:free', 'Claude-Opus-5-5[1m]']) assert.equal(costOf(use(id, { input: 1e5 })).amount, opus, id)
  const small = costOf(use('gpt-6.2-astra', { input: 1e5 })).amount; assert.equal(costOf(use('gpt-6.2-astra', { input: 3e5 })).amount.toFixed(6), (small * 6).toFixed(6), 'three times as much, at twice the price')
  assert.deepEqual(costOf(use('My-Model', { output: 1e6, read: 1e6 }), { own: { 'my-model': ['¥', 2, 8, 0.5] }, chinese: true }), { sign: '¥', amount: 10.5 })
  const { money, unknown, converted } = addUp([use('deepseek-flash'), use('gpt-6.2-astra', { input: 1e5 }), use('?')], { chinese: true, dollar: 7 })
  assert.deepEqual([[...money.keys()], [...unknown], converted], [['¥'], ['?'], true]); assert.equal(money.get('¥').toFixed(4), (1 + small * 7).toFixed(4), 'one sum in yuan')
  assert.deepEqual(costOf(use('m'), { own: { m: ['￥', 7, 1] }, dollar: 7 }), { sign: '$', amount: 1, converted: true }); assert.equal(costOf(use('m'), { own: { m: ['€', 7, 1] }, chinese: true }).sign, '€')
  assert.equal(addUp([use('deepseek-flash')], { chinese: true }).converted, false); assert.equal(costOf(use('m'), { own: { m: ['¥', 2] } }), undefined, 'half a price is none')
})

function sessionSetup(t, { chinese = true, events = [], config = {} } = {}) {
  const dir = folder(t), sessions = new Map(), dsh = fakeDsh({ sessions: { get: id => sessions.get(id) } }), sources = [], warnings = []
  let time = QUIET
  const ledger = new Ledger(process.env.DSH_HOME)
  const env = { l: (en, zh) => chinese ? zh : en, warn: w => warnings.push(w), name: 'x', config, checks: new Set(), get: key => key === 'dollar' ? config.dollar ?? 0 : true, registrar: { add: (s) => { sources.push(s); return () => {} }, own: (_, id) => id } }
  startSession(dsh.ctx, env, { ledger, now: () => time })
  const agent = dsh.agent(dir, { events })
  const run = async (id, rawInput = '') => (await sources[0].utilities.find(u => u.id === id).handler({ agent, rawInput }))
  const ask = async (options, usage) => { const got = []; for await (const c of dsh.run('llm/stream', { model: 'deepseek-flash', provider: 'p', ...options }, () => (async function* () { yield { type: 'usage', usage: { inputTokens: 1 } }; yield { type: 'usage', usage }; yield { type: 'finish' } })())) got.push(c.type); return got }
  return { dir, agent, sessions, run, ask, ledger, warnings, checks: env.checks, at: (value) => { time = value } }
}

test('/cost: this conversation with its subagents, today and this month', async (t) => {
  const answer = (model, usage) => ({ type: 'assistant/message', time: QUIET, data: { message: { source: { provider: 'p', model }, content: [] }, usage } })
  const { agent, sessions, run, ask, ledger, warnings, at } = sessionSetup(t, { events: [answer('deepseek-flash', { inputTokens: 1e6, cacheReadTokens: 3e6, outputTokens: 1e6 }), { type: 'user/message', data: {} }] })
  assert.match((await run('cost')).text, /^这次对话 ¥5\.06，今天没花，这个月没花\n {2}deepseek-flash {2}读入 4M（75% 走缓存，便宜很多），写出 1M {2}¥5\.06\n/)
  const id = agent.session.id
  sessions.set(id, { header: {} }); sessions.set('child', { header: { origin: 'subagent', parentSession: id } }); sessions.set('else', { header: { parentSession: id } }) // a branch of it
  assert.deepEqual(await ask({ sessionId: id }, { inputTokens: 1e6 }), ['usage', 'usage', 'finish'], 'the stream is passed on as it is')
  await ask({ sessionId: id, purpose: 'title' }, { inputTokens: 1e6 }); await ask({ sessionId: 'child' }, { outputTokens: 1e6 }); await ask({ sessionId: 'else' }, { inputTokens: 2e6 })
  const { text } = await run('cost')
  assert.match(text, /^这次对话 ¥10\.06，今天 ¥8\.00，这个月 ¥8\.00\n/, 'the log has the answers; the title and the subagent come from the record')
  assert.match(text, /今天和这个月是从 12 月 2\d 日开始记的/)
  at(QUIET + 2 * 86_400_000); await ask({ model: 'new-model', sessionId: 'else' }, { inputTokens: 1500 })
  assert.match((await run('cost')).text, /，今天 1\.5K token，这个月 ¥8\.00\n[\s\S]*不知道 new-model 的单价/)
  writeFileSync(join(ledger.dir, '2026-12.jsonl'), '{"time":1,"mo', { flag: 'a' }); assert.equal(ledger.read('2026-12').length, 5, 'half a line does no harm')
  for (let m = 1; m <= 12; m++) writeFileSync(join(ledger.dir, `2025-${String(m).padStart(2, '0')}.jsonl`), '')
  ledger.tidy(); assert.deepEqual([ledger.months().length, ledger.months()[0]], [12, '2025-02.jsonl'])
  assert.deepEqual(warnings, [])
})

test('/cost in English, and in a new conversation', async (t) => {
  const { run, ask } = sessionSetup(t, { chinese: false, config: { prices: { mine: ['$', 1, 1] } } })
  assert.equal((await run('cost')).text, 'Nothing has been used yet.')
  await ask({ model: 'mine' }, { inputTokens: 1000 })
  assert.match((await run('cost')).text, /^This conversation \$0, today less than \$0\.01, this month less than \$0\.01\n/)
})

test('/remember writes to the file DSH reads for every conversation, and only touches its own lines', async (t) => {
  const { run } = sessionSetup(t), file = join(process.env.DSH_HOME, 'AGENTS.md'), read = () => readFileSync(file, 'utf8')
  assert.match((await run('remember')).text, /还没有/); assert.equal((await run('remember', 'undo')).kind, 'error'); assert.ok(!existsSync(file))
  assert.match((await run('remember', ' 解释要用\n大白话 ')).text, /记住了.*解释要用 大白话/)
  assert.match(read(), /^<!-- remember.*-->\n- 解释要用 大白话\n<!-- \/remember -->\n$/)
  assert.match((await run('remember', '解释要用 大白话')).text, /已经记着/)
  await run('remember', 'undo'); assert.equal(read(), '')
  writeFileSync(file, '# Mine\r\n- own line\r\n')
  await run('remember', 'one'); await run('remember', 'two --> x')
  assert.equal(read().replaceAll('\r\n', '|').includes('\n'), false, 'line endings stay the same'); assert.deepEqual(remembered(read()).items, ['one', 'two → x'])
  assert.match((await run('remember')).text, /这 2 条：\n {2}one\n {2}two/)
  writeFileSync(file, `${read()}after\r\n`); await run('remember', 'undo'); await run('remember', 'undo')
  assert.equal(read(), '# Mine\r\n- own line\r\n\r\nafter\r\n')
  // What people write by hand stays, inside the block as well, and when one of its ends is gone.
  writeFileSync(file, ''); await run('remember', 'one'); writeFileSync(file, read().replace('- one', '- one\n  more about one\n\nplain text'))
  await run('remember', 'two'); assert.match(read(), /- one\n {2}more about one\n\nplain text\n- two\n<!-- \/remember -->\n$/)
  await run('remember', 'undo'); await run('remember', 'undo'); assert.match(read(), /more about one\n\nplain text/)
  writeFileSync(file, '<!-- remember: added with /remember -->\n- old\n\nmy own text\n'); await run('remember', 'new'); await run('remember', 'undo')
  assert.match(read(), /- old\n\nmy own text\n/)
})

test('/cost shows one sum in yuan, whatever currency the price list uses', async (t) => {
  const { run, ask } = sessionSetup(t, { config: { dollar: 7 } })
  await ask({ model: 'gpt-6.2-astra' }, { inputTokens: 1e5 }); await ask({}, { inputTokens: 1e6 })
  const { text } = await run('cost')
  assert.match(text, /^这次对话没花，今天 ¥6\.60，这个月 ¥6\.60\n/); assert.match(text, /按 1 美元 = 7 元折算/); assert.ok(!text.includes('$'))
})

test('/doctor says first what is wrong, and how to fix it', async (t) => {
  const { run, checks, agent } = sessionSetup(t)
  agent.session.requestHeader = () => ({ config: { provider: 'p', model: 'deepseek-flash' } })
  checks.add(() => [{ ok: true, text: '甲' }]); assert.match((await run('doctor')).text, /^一切正常。\n {2}✓ 甲\n {2}✓ 认得 deepseek-flash[\s\S]*x \d+\.\d+\.\d+，(macOS|Windows|Linux)，Node/)
  checks.add(async () => [{ ok: false, text: '乙坏了' }]); assert.match((await run('doctor')).text, /^乙坏了\n {2}✓ 甲\n {2}✗ 乙坏了/)
  checks.add(() => { throw new Error('boom') }); assert.match((await run('doctor')).text, /^有 2 处不正常[\s\S]*boom/)
})

test('/doctor with every feature on', async (t) => {
  const dir = folder(t), measure = () => ({ nodes: [], totalTokens: 0 }), dsh = fakeDsh({ tokenMeter: { measure } }), root = join(dir, 'repo')
  rmSync(join(root, '.git'), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: root }); writeFileSync(join(root, '.claude/commands/ship.md'), 'Ship it'); writeFileSync(join(root, '.claude/commands/浏览.md'), 'x')
  full.apply(dsh.ctx, { ui: 'zh', compactAt: 160_000 })
  const agent = dsh.agent(root); await until(() => agent.names().includes('doctor') && agent.names().includes('rewind') && agent.names().includes('commands'))
  await until(async () => /压缩/.test((await agent.command('doctor')).text), 'the compact check')
  let { text } = await agent.command('doctor')
  assert.match(text, /^不能自动压缩/, 'this DSH has no compaction'); assert.match(text, /✓ 可以撤销文件改动，从你的下一条消息/); assert.match(text, /读到 1 个命令、0 份规则、0 个技能，另有 1 个没载入/)
  dsh.services.compaction = { compactRegion() {} }; writeFileSync(join(process.env.DSH_HOME, 'crossover/limits.json'), '{"p/m": 100000}')
  dsh.ctx.dispose()
  const home = fakeDsh({ tokenMeter: { measure }, compaction: { compactRegion() {} } }); full.apply(home.ctx, { ui: 'zh', compactAt: 160_000 })
  const other = home.agent(process.env.HOME); await until(() => other.names().includes('doctor') && other.names().includes('rewind'))
  await until(async () => /压缩/.test((await other.command('doctor')).text) && /撤销/.test((await other.command('doctor')).text), 'all checks')
  text = (await other.command('doctor')).text
  assert.match(text, /^这里不能撤销文件改动：这个对话直接在你的个人文件夹里工作/); assert.match(text, /✓ 对话到 85,000 token 时自动压缩/); assert.match(text, /· p\/m 拒收或截断过约 100,000 token/)
  home.ctx.dispose()
})
