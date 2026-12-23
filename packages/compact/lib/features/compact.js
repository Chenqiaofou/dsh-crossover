/**
 * Auto-compact at a length the user chooses. DSH only compacts close to the model's own limit; this asks DSH's
 * compaction to run earlier. The summary itself is still written by DSH.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { number, serviceFor } from '../shared.js'
import { homes } from '../tools.js'

export const MIN_LIMIT = 16_000
/** Summarizing less than this costs more than it frees. */
const WORTH_IT = 4000
const OVERFLOW = 'CONTEXT_WINDOW_EXCEEDED'

/**
 * Surface nodes to summarize, oldest first, leaving about `keep` recent tokens alone.
 * @returns [first, ...ends] with the preferred end first, or undefined when there is nothing worth doing
 */
export function pickRange(nodes, keep, hasSystem) {
  const first = hasSystem ? 1 : 0
  let from = nodes.length, kept = 0
  while (from > first && kept < keep) {
    const next = nodes[from - 1].tokens ?? 0
    // One very long reply further back does not count as recent text. The last one always stays.
    if (from < nodes.length && kept + next > keep * 1.5) break
    kept += next
    from--
  }
  if (from <= first || nodes.slice(first, from).reduce((n, node) => n + (node.tokens ?? 0), 0) < WORTH_IT) return undefined
  // Ends further back are for when a tool call and its result would be split.
  return { start: nodes[first].seq, ends: nodes.slice(first, from).map(n => n.seq).reverse() }
}

const TOO_LONG = /context[\s_-]*(length|window)|maximum[\s\S]{0,40}(context|tokens?)|too[\s_-]*(long|many[\s_-]*tokens)|prompt[\s\S]{0,20}(too long|exceed)|exceed[\s\S]{0,30}(context|tokens?)|tokens?[\s_-]*limit|上下文|超过[\s\S]{0,10}(长度|限制)|过长|太长/i
const OTHER_LIMIT = /rate[\s_-]*limit|quota|balance|insufficient|too many requests|concurren|per (?:minute|day)|daily|weekly|monthly|余额|每[日天周月]|今[日天]|频率|频繁|限流|次数|并发/i

/** About time or an allowance, although the words look alike: "took too long to respond", "daily token limit". */
const ABOUT_TIME = /\b(?:took|takes?|taking|waited|waiting)\s+(?:\w+\s+)?too\s+long|too\s+long\s+(?:to|for)\s+(?:a\s+)?(?:respon|repl|answer|complete|finish|process)\w*|(?:时间|耗时|等待|响应)\s*(?:过|太)长/gi

/** About the length of the answer, not of the conversation. Shortening the conversation would not help. */
const ABOUT_OUTPUT = /max_(?:completion_|output_)?tokens|output tokens|completion tokens/i
const ABOUT_INPUT = /context|prompt|input|上下文|输入/i

/** Relays word "the conversation is too long" in many ways that DSH does not recognize. */
export function saysTooLong(failure) {
  const text = String(failure?.message ?? '').replace(ABOUT_TIME, ' ')
  if ([401, 402, 403, 404, 429].includes(failure?.status) || OTHER_LIMIT.test(text) || (ABOUT_OUTPUT.test(text) && !ABOUT_INPUT.test(text))) return false
  return failure?.status === 413 || TOO_LONG.test(text)
}

const received = usage => (usage?.inputTokens ?? 0) + (usage?.cacheReadTokens ?? 0) + (usage?.cacheWriteTokens ?? 0)

/**
 * A relay that quietly drops the start of a long conversation receives no more than last time, although much more was sent.
 * Estimates differ from what a service counts, so this only compares a conversation with itself.
 */
export function looksCut({ got, sent, last }) {
  if (!last || !(got > 0) || sent < 12_000) return false
  const grew = sent - last.sent, rate = last.got / last.sent
  return grew >= 4000 && got - last.got < grew * rate * 0.3 && got < sent * rate * 0.9
}

/** The system prompt is never summarized. DSH before 0.2.3 only has the synchronous read. */
const startsWithSystem = async (session, seq) => seq !== undefined
  && (session.readEvents ? (await session.readEvents(seq, seq + 1))[0] : session.eventAt(seq))?.type === 'system/message'

export function start(ctx, env, { file = join(homes().dsh, 'crossover', 'limits.json') } = {}) {
  const l = env.l ?? (en => en)
  /** session id -> { hold, last, retried } */
  const state = new Map()
  const of = (id) => { if (!state.has(id)) state.set(id, {}); return state.get(id) }
  ctx.on('agent/disposed', ({ agent }) => { state.delete(String(agent.session.id)) })

  let learned
  const limits = () => { try { learned ??= JSON.parse(readFileSync(file, 'utf8')) } catch { learned = {} } return learned }
  const learn = (target, tokens) => {
    if (!target || !(tokens > MIN_LIMIT)) return
    limits()[target] = Math.round(Math.min(tokens, limits()[target] ?? Infinity))
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(learned, null, 2)) } catch (error) { env.warn(`the limit of ${target} was not saved: ${error.message}`) }
    env.warn(`${target} seems to accept about ${number(tokens)} tokens; conversations are compacted before that from now on`)
  }
  const targetOf = (session) => { const c = session.requestHeader?.()?.config; return c?.provider && c.model ? `${c.provider}/${c.model}` : undefined }
  const limitFor = (session) => {
    const wanted = env.get('compact') && env.get('compactAt') > 0 ? env.get('compactAt') : Infinity
    const known = env.get('relayGuard') ? limits()[targetOf(session)] : undefined
    return Math.max(MIN_LIMIT, Math.min(wanted, known ? known * 0.85 : Infinity))
  }

  async function compact(agent, signal) {
    const { session } = agent, limit = limitFor(session), mine = of(String(session.id))
    if (limit === Infinity) return
    const measure = () => ctx.tokenMeter.measure(session)
    let now = measure()
    // The conversation got shorter in another way, or the user chose another length: nothing to wait for any more.
    if (now.totalTokens < limit * 0.9 || mine.heldAt !== limit) mine.hold = undefined
    // After a summary that could not get below the limit, wait until the conversation has really grown.
    if (now.totalTokens < Math.max(limit, mine.hold ?? 0)) return
    const compaction = serviceFor(ctx, agent, 'compaction')
    if (!compaction?.compactRegion) return
    const before = now.totalTokens
    const plan = async () => {
      const hasSystem = await startsWithSystem(session, now.nodes[0]?.seq)
      // DSH's own instructions and tools take a fixed share that no summary can shorten.
      const talk = now.nodes.slice(hasSystem ? 1 : 0).reduce((n, node) => n + (node.tokens ?? 0), 0)
      const room = limit - (now.totalTokens - talk)
      return pickRange(now.nodes, Math.max(WORTH_IT, Math.min(env.get('compactKeep'), room / 2)), hasSystem)
    }
    try {
      // Nothing to shorten yet, for example because the latest reply is the long part. The next message can change that.
      if (!await plan()) return
      // Old tool results go first; that needs no model and is sometimes enough.
      serviceFor(ctx, agent, 'toolResultPruner')?.pruneSession(session)
      now = measure()
      if (now.totalTokens >= limit) {
        const range = await plan()
        let done = false
        for (const end of range?.ends ?? []) {
          signal.throwIfAborted()
          try { await compaction.compactRegion(range.start, end, agent, signal); done = true; break } catch (error) {
            if (!/balanced boundary/.test(error?.message ?? '')) throw error
          }
        }
        now = measure()
        if (done) ctx.logger?.info?.(`[${env.name}] compacted at ${number(before)} tokens, now ${number(now.totalTokens)}`)
      }
    } catch (error) {
      if (signal.aborted) return
      env.warn(`compacting did not work: ${error?.message ?? error}; the conversation goes on as it is`)
      now = { totalTokens: before }
    }
    mine.hold = now.totalTokens >= limit * 0.9 ? now.totalTokens + Math.max(8000, limit * 0.2) : undefined
    mine.heldAt = limit
    mine.last = undefined
  }

  ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    // Whatever goes wrong here, the turn goes on.
    if (!signal.aborted) await compact(agent, signal).catch(error => env.warn(`auto-compact: ${error?.message ?? error}`))
    return next()
  })

  const check = (agent) => {
    const known = env.get('relayGuard') ? limits()[targetOf(agent.session)] : undefined, on = env.get('compact') && env.get('compactAt') > 0
    if (on && !serviceFor(ctx, agent, 'compaction')?.compactRegion) return [{ ok: false, text: l('Auto-compact does not work: this DSH has no summaries.', '不能自动压缩：这个 dsh 没有压缩功能。') }]
    const limit = limitFor(agent.session)
    return [
      { ok: true, text: on ? l(`Auto-compact at ${number(limit)} tokens`, `对话到 ${number(limit)} token 时自动压缩`) : l('Auto-compact is off', '自动压缩关着') },
      ...known ? [{ text: l(`${targetOf(agent.session)} once refused or cut a conversation of about ${number(known)} tokens, so it is shortened before that. If that is wrong, delete ${file}`, `${targetOf(agent.session)} 拒收或截断过约 ${number(known)} token 的对话，所以会提前压缩。觉得不对就删掉 ${file}`) }] : [],
    ]
  }
  ctx.effect(() => { env.checks?.add(check); return () => env.checks?.delete(check) }, 'compact check')

  // ---- relays that cut or refuse long conversations ----

  const otherGuard = () => { try { return [...ctx.get('loader')?.entries() ?? []].some(e => /jiyi-compact/.test(e.options?.name ?? '') && !e.disabled) } catch { return false } }
  const tooLong = message => ({ type: 'finish', reason: { kind: 'error', failure: { code: OVERFLOW, message } } })

  ctx.on('llm/stream', (options, next) => {
    // Requests with a purpose are DSH's own, such as the summary itself.
    if (!env.get('relayGuard') || options?.sessionId === undefined || options.purpose !== undefined || otherGuard()) return next()
    const session = ctx.get('sessions')?.get(options.sessionId)
    return session ? guard(next(), session, of(String(options.sessionId)), `${options.provider}/${options.model}`) : next()
  })

  async function* guard(stream, session, mine, target) {
    if (mine.target !== target) { mine.target = target; mine.last = undefined }
    let nodes = [], totalTokens
    try { ({ nodes = [], totalTokens } = ctx.tokenMeter.measure(session)) } catch { /* then only the wording of errors is checked */ }
    const sent = nodes.reduce((n, node) => n + (node.heuristicTokens ?? node.tokens ?? 0), 0)
    for await (const chunk of stream) {
      if (chunk?.type === 'usage') {
        const got = received(chunk.usage)
        if (looksCut({ got, sent, last: mine.last }) && !mine.retried) {
          mine.retried = true
          mine.last = undefined
          learn(target, got)
          yield tooLong(l('The service dropped the start of this long conversation. It is shortened and sent again.', '服务端丢掉了对话的开头，正在压缩后重发。'))
          return
        }
        if (got > 0 && sent > 0) mine.last = { got, sent }
        mine.retried = false
      } else if (chunk?.type === 'finish' && chunk.reason?.kind === 'error') {
        const failure = chunk.reason.failure ?? {}
        if (failure.code !== OVERFLOW && saysTooLong(failure)) {
          const stated = Number(/(\d[\d,]{3,})\s*tokens?/i.exec(String(failure.message))?.[1].replaceAll(',', ''))
          learn(target, stated > MIN_LIMIT ? Math.min(stated, totalTokens) : totalTokens * 0.9)
          yield { ...chunk, reason: { ...chunk.reason, failure: { ...failure, code: OVERFLOW } } }
          return
        }
      }
      yield chunk
    }
  }
}
export const needs = ['tokenMeter']
