/** A small stand-in for the parts of DSH the plugin talks to. */
import { resolve } from 'node:path'

export const until = async (check, what = 'the condition') => {
  for (let i = 0; i < 300; i++) { if (await check()) return; await new Promise(done => setTimeout(done, 10)) }
  throw new Error(`${what} did not happen in time`)
}

export function fakeDsh(services = {}, inject = []) {
  const handlers = new Map(), warnings = []
  const root = {}
  /** Like Cordis: reading a service that was not asked for is an error. */
  const scope = (granted = []) => {
    const undo = []
    const own = {
      [Symbol.for('cordis.root')]: root, logger: { warn: text => warnings.push(text), info() {} },
      on(event, fn) {
        if (!handlers.has(event)) handlers.set(event, new Set())
        handlers.get(event).add(fn)
        const off = () => handlers.get(event).delete(fn)
        undo.push(off)
        return off
      },
      effect(fn) { const off = fn(); undo.push(() => off?.()) },
      get: name => services[name],
      inject(needs, callback) {
        const child = scope([...granted, ...needs])
        if (needs.every(name => services[name])) callback(child)
        return { dispose: async () => child.dispose() }
      },
      dispose() { for (const off of undo.splice(0).reverse()) off() },
    }
    const ctx = new Proxy(own, { get(target, key) {
      if (typeof key === 'symbol' || key in target) return target[key]
      if (granted.includes(key)) return services[key]
      throw new Error(`cannot get property "${key}" without inject`)
    } })
    return ctx
  }

  const agents = []
  /** Like DSH: each agent sees global commands and its own. */
  const registered = new Map([[undefined, new Map()]])
  services.agents ??= { list: () => agents }
  services.commands ??= { list: agent => [...(registered.get(agent) ?? new Map()).values(), ...agent ? registered.get(undefined).values() : []] }
  const ctx = scope(['agents', 'commands', ...inject])

  function agent(cwd, { id = `a${agents.length + 1}`, events = [], header = {} } = {}) {
    const said = [], prompts = new Map(), mine = scope()
    const a = { id, status: 'idle', said, prompts, followup: m => said.push(m), inject: m => said.push(m),
      inbox: { nextStep: said, remove: (id) => { const i = said.findIndex(m => m.id === id); if (i >= 0) said.splice(i, 1) } }, session: { id: `s-${id}`, header: { cwd: resolve(cwd), ...header }, readEvents: async (from = 0, to = events.length) => events.slice(from, to), requestHeader: () => ({ config: { provider: 'p', model: 'm' } }) } }
    registered.set(a, new Map())
    a.ctx = { on: mine.on, effect: mine.effect, get: mine.get, inject: (_, callback) => {
      const child = scope(), own = []
      child.commands = { register: (c) => { if (registered.get(a).has(c.name)) throw new Error(`${c.name} exists`); registered.get(a).set(c.name, c); own.push(() => registered.get(a).delete(c.name)) } }
      child.systemPrompt = { context: (c) => { prompts.set(c.name, c); own.push(() => prompts.delete(c.name)) } }
      callback(child)
      return { dispose: async () => { child.dispose(); for (const off of own) off() } }
    } }
    agents.push(a)
    a.command = (name, rawInput = '') => registered.get(a).get(name).handler({ agent: a, rawInput })
    a.names = () => [...registered.get(a).keys()].sort()
    emit('agent/created', { agent: a })
    return a
  }
  const emit = (event, ...args) => { for (const fn of [...handlers.get(event) ?? []]) fn(...args) }
  /** Middleware events call next(). */
  const run = (event, first, last = async () => {}) => [...handlers.get(event) ?? []].reduceRight((next, fn) => () => fn(first, next), last)()
  return { ctx, services, agent, emit, run, warnings, global: registered.get(undefined) }
}
