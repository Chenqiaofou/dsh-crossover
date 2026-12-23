/** What people ask for in every conversation: what it cost, where it stands, "remember this", and what is wrong when a button is missing. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { addUp, costOf, Ledger, monthOf, useOf, YUAN_PER_DOLLAR } from '../cost.js'
import { bundled, scan } from '../discover.js'
import { fail, isRemote, ok, readEvents } from '../shared.js'
import { homes } from '../tools.js'
import { commandRunner } from './commands.js'

const START = '<!-- remember: added with /remember -->', END = '<!-- /remember -->'

/** The lines /remember added to a file. Adding and taking back changes one line; whatever people wrote around it stays. */
export function remembered(text) {
  // The last end, and the start that belongs to it: somebody may have deleted one of them by hand.
  const eol = text.includes('\r\n') ? '\r\n' : '\n', to = text.lastIndexOf(END), from = to < 0 ? -1 : text.lastIndexOf(START, to)
  const lines = from < 0 ? [] : text.slice(from, to).split(/(?<=\n)/), isItem = line => line.startsWith('- ')
  return {
    items: lines.filter(isItem).map(line => line.slice(2).trim()),
    add(item) {
      if (from < 0) return `${text}${text && !text.endsWith('\n') ? eol : ''}${text ? eol : ''}${[START, `- ${item}`, END].join(eol)}${eol}`
      return `${text.slice(0, to)}${text[to - 1] === '\n' ? '' : eol}- ${item}${eol}${text.slice(to)}`
    },
    drop() {
      const rest = lines.toSpliced(lines.findLastIndex(isItem), 1), empty = rest.join('').replace(START, '').trim() === ''
      return empty ? `${text.slice(0, from)}${text.slice(to + END.length).replace(/^\r?\n/, '')}` : `${text.slice(0, from)}${rest.join('')}${text.slice(to)}`
    },
  }
}

export function start(ctx, env, { ledger = new Ledger(homes().dsh), now = Date.now } = {}) {
  const runner = commandRunner(ctx, env), { l } = env

  // ---- /cost ----

  /** The conversation a subagent works for, or the conversation itself. */
  function rootOf(id) {
    const sessions = ctx.get('sessions')
    for (let i = 0; i < 10; i++) {
      const header = sessions?.get(id)?.header
      // A branch or an edited message is a conversation of its own.
      if (!header?.parentSession || !['subagent', 'side'].includes(header.origin)) break
      id = String(header.parentSession)
    }
    return id
  }
  let warned = false
  ctx.on('llm/stream', (options, next) => options?.model ? record(next(), options) : next())
  async function* record(stream, options) {
    let usage
    try { for await (const chunk of stream) { if (chunk?.type === 'usage') usage = chunk.usage; yield chunk } } finally {
      const use = useOf(usage, options.model, now())
      if (use.input || use.output || use.read || use.write) {
        const session = options.sessionId === undefined ? undefined : String(options.sessionId)
        ledger.add({ ...use, session, root: session && rootOf(session), ...options.purpose === undefined ? {} : { purpose: String(options.purpose) } })
          .catch((error) => { if (!warned) env.warn(`what requests cost is not written down: ${error.message}`); warned = true })
      }
    }
  }

  const tokens = n => n >= 999_500 ? `${Math.round(n / 100_000) / 10}M` : n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n)
  const amount = ([sign, n]) => n < 0.01 ? l(`less than ${sign}0.01`, `不到 ${sign}0.01`) : `${sign}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const total = (money) => { const list = [...money].filter(([, n]) => n > 0); return list.length ? list.map(amount).join(' + ') : undefined }
  const all = m => m.input + m.output + m.read + m.write

  const prices = () => ({ own: env.config.prices, chinese: l('en', 'zh') === 'zh', dollar: env.get('dollar') > 0 ? env.get('dollar') : YUAN_PER_DOLLAR })

  async function cost({ agent }) {
    await ledger.queue.catch(() => {})
    const id = String(agent.session.id), time = now(), options = prices()
    const own = (await readEvents(agent.session)).filter(e => e.type === 'assistant/message' && e.data?.usage)
      .map(e => useOf(e.data.usage, e.data.message?.source?.model ?? '?', e.time ?? time))
    // The log of a conversation has every answer, also from before the plugin. Titles, summaries and subagents are only written down here.
    const months = ledger.months(), recent = months.slice(-2).flatMap(name => ledger.read(name.slice(0, 7))), month = recent.filter(e => monthOf(e.time) === monthOf(time))
    const extra = recent.filter(e => e.root === id && (e.session !== id || e.purpose !== undefined))
    const here = addUp([...own, ...extra], options), day = new Date(time).toDateString()
    const today = addUp(month.filter(e => new Date(e.time).toDateString() === day), options), monthly = addUp(month, options)
    if (!here.models.size && !monthly.models.size) return ok(l('Nothing has been used yet.', '还没有用过。'))

    const about = (name, sum) => { const text = total(sum.money); return text ? `${name} ${text}` : sum.models.size ? `${name} ${tokens([...sum.models.values()].reduce((n, m) => n + all(m), 0))} token` : `${name}${l(' $0', '没花')}` }
    const lines = [[about(l('This conversation', '这次对话'), here), about(l('today', '今天'), today), about(l('this month', '这个月'), monthly)].join(l(', ', '，'))]
    for (const [model, m] of [...here.models].sort((a, b) => all(b[1]) - all(a[1]))) {
      const input = m.input + m.read + m.write, share = input ? Math.round(m.read / input * 100) : 0
      lines.push(`  ${model}  ${l(`${tokens(input)} in${share ? ` (${share}% from the cache)` : ''}, ${tokens(m.output)} out`, `读入 ${tokens(input)}${share ? `（${share}% 走缓存，便宜很多）` : ''}，写出 ${tokens(m.output)}`)}  ${total(m.money) ?? l('price not known', '不知道单价')}`)
    }
    const unknown = [...new Set([...here.unknown, ...monthly.unknown])]
    if (unknown.length) lines.push('', l(`The price of ${unknown.join(', ')} is not known, so it is not in the sums. You can add it in the settings: prices.`, `不知道 ${unknown.join('、')} 的单价，没算进去。可以在设置文件的 prices 里填。`))
    const first = months.length === 1 && month.length ? new Date(Math.min(...month.map(e => e.time))) : undefined
    lines.push('', l('An estimate at list prices. A relay, a plan or a discount can make it different.', '按各家官网价估算。中转站、套餐、打折时，实际扣的会不一样。')
      + (here.converted || monthly.converted ? l(` Prices in yuan are converted at ${options.dollar} to the dollar.`, `美元标价的模型按 1 美元 = ${options.dollar} 元折算。`) : '')
      + (first && first.getDate() > 1 ? l(` Today and this month are counted from ${first.getMonth() + 1}/${first.getDate()} on.`, `今天和这个月是从 ${first.getMonth() + 1} 月 ${first.getDate()} 日开始记的。`) : ''))
    return ok(lines)
  }

  // ---- /remember ----

  const file = join(homes().dsh, 'AGENTS.md')
  function remember({ agent, rawInput }) {
    if (isRemote(ctx, agent)) return fail(l('This session works on a remote host, which has its own file for this.', '这个对话在远程电脑上，要记的东西存在那边，这里改不了。'))
    let text = ''
    try { text = readFileSync(file, 'utf8') } catch (error) { if (error.code !== 'ENOENT') return fail(l(`${file} could not be read: ${error.message}`, `读不了 ${file}：${error.message}`)) }
    const known = remembered(text), wanted = rawInput.trim().replace(/\s+/g, ' ').replaceAll('-->', '→'), name = `/${env.registrar.own(agent, 'remember')}`
    const save = (changed) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, changed) }
    try {
      if (!wanted) {
        return ok(known.items.length ? [l(`Remembered for every conversation (${known.items.length}):`, `所有对话都会记得这 ${known.items.length} 条：`), ...known.items.map(item => `  ${item}`), '', l(`${name} undo takes the last one back. To change them, edit ${file}.`, `${name} undo 去掉最后一条。想改就编辑 ${file}。`)]
          : l(`Nothing yet. Type ${name} and what every conversation should know, for example: ${name} I use pnpm, not npm.`, `还没有。在 ${name} 后面写上要记住的话，以后每个对话都会照做，比如：${name} 我是新手，解释要用大白话`))
      }
      if (wanted.toLowerCase() === 'undo') {
        if (!known.items.length) return fail(l('There is nothing to take back.', '没有可以去掉的。'))
        save(known.drop())
        return ok(l(`Forgotten: ${known.items.at(-1)}`, `不再记得：${known.items.at(-1)}`))
      }
      if (known.items.includes(wanted)) return ok(l('That is remembered already.', '这条已经记着了。'))
      save(known.add(wanted))
      return ok(l(`Every conversation knows this from now on: ${wanted}. ${name} undo takes it back.`, `记住了，以后每个对话都会照做：${wanted}。点错了可以输入 ${name} undo。`))
    } catch (error) { return fail(l(`It could not be saved: ${error.message}`, `没有保存成功：${error.message}`)) }
  }

  // ---- /doctor ----

  async function doctor({ agent }) {
    const found = []
    for (const check of env.checks ?? []) {
      try { found.push(...await check(agent)) } catch (error) { found.push({ ok: false, text: l(`A check failed: ${error?.message ?? error}`, `有一项检查出错：${error?.message ?? error}`) }) }
    }
    const model = agent.session.requestHeader?.()?.config?.model
    if (model) found.push(costOf(useOf({ inputTokens: 1 }, model, now()), prices()) ? { ok: true, text: l(`The price of ${model} is known`, `认得 ${model} 的价格，能算花费`) } : { text: l(`The price of ${model} is not known, so /cost only shows tokens`, `不认得 ${model} 的价格，/cost 只能显示用量`) })
    const wrong = found.filter(f => f.ok === false), system = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[process.platform] ?? process.platform
    let version = ''
    try { ({ version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))) } catch { /* only for reports */ }
    return ok([wrong.length ? wrong.length === 1 ? wrong[0].text : l(`${wrong.length} things do not work, see ✗ below.`, `有 ${wrong.length} 处不正常，看下面打 ✗ 的。`) : l('Everything works.', '一切正常。'),
      ...found.map(f => `  ${f.ok === false ? '✗' : f.ok ? '✓' : '·'} ${f.text}`), '',
      l('No notification? Allow them for DSH in the system settings, or in the browser when you use DSH there.', '收不到通知？在系统设置里允许 dsh 发通知；用浏览器打开的，就在浏览器里允许。'),
      l(`For a report: ${env.name} ${version}, ${system}, Node ${process.versions.node}. https://github.com/chen256843-arch/dsh-crossover/issues`, `反馈问题时带上这行：${env.name} ${version}，${system}，Node ${process.versions.node}。https://github.com/chen256843-arch/dsh-crossover/issues`)])
  }

  ctx.effect(() => {
    try { ledger.tidy() } catch { /* next time */ }
    return env.registrar.add({
      scan: () => scan([bundled('session')]),
      run: (command, invocation) => runner.run(command, invocation),
      utilities: [
        { id: 'cost', description: ['What this conversation, today and this month cost', '看这次对话、今天、这个月花了多少钱'], handler: cost },
        { id: 'remember', hint: ['[what every conversation should know, or undo]', '[要记住的话，或 undo]'], description: ['Remember something for every conversation', '记住一句话，以后每个对话都照做'], handler: remember },
        { id: 'doctor', description: ['Check whether undo, auto-compact and the rest work here', '按钮不见了、不好用时，检查哪里不对'], handler: doctor },
      ],
    })
  }, 'cost, recap and remember')
}
