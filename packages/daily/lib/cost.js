/** What model requests cost at list prices, and a small record of them for "today" and "this month". */
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PRICES } from './prices.js'

/** Per million tokens: input, output, cache read, cache write. Half of it outside the busy hours. */
const DEEPSEEK = {
  flash: { yuan: [2, 8, 0.04, 2], dollars: [0.3, 1.2, 0.006, 0.3] },
  pro: { yuan: [9, 27, 0.3, 9], dollars: [1.32, 3.96, 0.044, 1.32] },
}
/** Monday to Friday, 9-12 and 14-18 in Beijing. Chinese holidays are cheaper too, which is not looked at here. */
export function busyHour(time) {
  const d = new Date(time + 8 * 3_600_000), day = d.getUTCDay(), hour = d.getUTCHours()
  return day > 0 && day < 6 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18))
}

let table
const listed = () => table ??= new Map(PRICES.trim().split('\n').map((line) => { const [id, ...n] = line.split(' '); return [id, n.map(Number)] }))
/** Services write the same model in many ways: anthropic/claude-opus-5.5, claude-opus-5-5-20261001, claude-opus-5-5:free. */
const plain = id => String(id).toLowerCase().replace(/^.*\//, '').replace(/[[:@].*$/, '').replaceAll('.', '-')
function find(map, id) {
  for (let name = plain(id); ;) {
    if (map.has(name)) return map.get(name)
    const shorter = name.replace(/-(?:\d{4,8}|\d{4}-\d\d-\d\d|latest|preview)$/, '')
    if (shorter === name) return undefined
    name = shorter
  }
}

/** The middle rate of the People's Bank of China on 2026-12-22. The setting "dollar" replaces it. */
export const YUAN_PER_DOLLAR = 6.706

/**
 * Everything in one currency, yuan in Chinese and dollars otherwise, so there is one sum.
 * @param use - { model, time, input, output, read, write }
 * @param own - prices from the settings: { model: [currency, input, output, cache read, cache write] }
 * @returns { sign, amount, converted }, or undefined when the price is not known
 */
export function costOf(use, { own = {}, chinese = false, dollar = YUAN_PER_DOLLAR } = {}) {
  const home = chinese ? '¥' : '$'
  const inHome = (sign, amount) => sign === home || !['¥', '$'].includes(sign) ? { sign, amount } : { sign: home, amount: chinese ? amount * dollar : amount / dollar, converted: true }
  const sum = ([input, output, read = input, write = input]) => (use.input * input + use.output * output + use.read * read + use.write * write) / 1e6
  const mine = find(new Map(Object.entries(own).map(([id, price]) => [plain(id), price])), use.model)
  if (Array.isArray(mine) && mine.length > 2 && mine.slice(1).every(n => Number.isFinite(Number(n)))) return inHome(String(mine[0]).replace('￥', '¥'), sum(mine.slice(1).map(Number)))
  const kind = /^deepseek(?:-v4(?:-\d)?)?-(flash|pro)(?![a-z])/.exec(plain(use.model))?.[1]
  if (kind) return { sign: home, amount: sum(DEEPSEEK[kind][chinese ? 'yuan' : 'dollars']) * (busyHour(use.time) ? 1 : 0.5) }
  const price = find(listed(), use.model)
  if (!price) return undefined
  const large = price.length > 4 && use.input + use.read + use.write > price[4]
  return inHome('$', sum(large ? price.slice(5) : price.slice(0, 4)))
}

const count = n => typeof n === 'number' && n > 0 ? n : 0
export const useOf = (usage, model, time) => ({ model, time, input: count(usage?.inputTokens), output: count(usage?.outputTokens), read: count(usage?.cacheReadTokens), write: count(usage?.cacheWriteTokens) })

/** Adds up requests: money by currency, tokens by model, and the models without a price. */
export function addUp(uses, options) {
  const money = new Map(), models = new Map(), unknown = new Set()
  let converted = false
  for (const use of uses) {
    const m = models.get(use.model) ?? { input: 0, output: 0, read: 0, write: 0, money: new Map() }
    for (const key of ['input', 'output', 'read', 'write']) m[key] += use[key]
    models.set(use.model, m)
    const cost = costOf(use, options)
    if (!cost) { unknown.add(use.model); continue }
    converted ||= Boolean(cost.converted)
    for (const to of [money, m.money]) to.set(cost.sign, (to.get(cost.sign) ?? 0) + cost.amount)
  }
  return { money, models, unknown, converted }
}

const pad = n => String(n).padStart(2, '0')
export const monthOf = (time) => { const d = new Date(time); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }

/** One line per request, one file per month. Only numbers, model names and conversation ids; several DSH can write at once. */
export class Ledger {
  constructor(dshHome) { this.dir = join(dshHome, 'crossover', 'usage'); this.queue = Promise.resolve() }

  add(entry) {
    const line = `${JSON.stringify(entry)}\n`
    this.queue = this.queue.then(async () => { mkdirSync(this.dir, { recursive: true }); await appendFile(join(this.dir, `${monthOf(entry.time)}.jsonl`), line) })
    return this.queue.catch((error) => { this.queue = Promise.resolve(); throw error })
  }

  months() { try { return readdirSync(this.dir).filter(n => /^\d{4}-\d\d\.jsonl$/.test(n)).sort() } catch { return [] } }

  read(month) {
    let text
    try { text = readFileSync(join(this.dir, `${month}.jsonl`), 'utf8') } catch { return [] }
    // A line that was cut off by a crash is skipped.
    return text.split('\n').flatMap((line) => { try { const e = JSON.parse(line); return typeof e?.time === 'number' && e.model ? [e] : [] } catch { return [] } })
  }

  /** A year is enough. */
  tidy() { for (const name of this.months().slice(0, -12)) rmSync(join(this.dir, name), { force: true }) }
}
