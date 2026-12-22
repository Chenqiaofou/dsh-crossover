/**
 * Registers this package's slash commands for each agent, without ever taking a name from DSH or another plugin.
 * Features add sources; one registrar per package decides all names together.
 */
import { resolveCommands } from './discover.js'
import { cwdOf, isRemote } from './shared.js'
import { TOOLS } from './tools.js'

// Names DSH handles in the browser, or in plugins that some profiles leave out. Everything else is looked up live.
const RESERVED = ['file', 'goal', 'plan', 'feedback', 'compact', 'permission', 'model', 'export']

export class Registrar {
  constructor(ctx, warn, l = en => en) {
    this.ctx = ctx; this.warn = warn; this.l = l
    this.sources = new Set()
    /** agent id -> what is registered for it */
    this.mounted = new Map()
    ctx.on('agent/created', ({ agent }) => { this.refresh(agent) })
    ctx.on('agent/disposed', ({ agent }) => { this.mounted.delete(agent.id) })
    ctx.effect(() => {
      const off = ctx.on('commands/change', () => this.soon())
      return () => {
        off?.(); clearTimeout(this.timer); this.closed = true
        for (const entry of this.mounted.values()) void entry.fiber?.dispose()
        this.mounted.clear()
      }
    }, 'slash commands')
  }

  /**
   * @param source - { utilities: [{ id, hint, description, handler, when }], scan(cwd, remote), run(command, invocation) }
   *   Words are [English, Chinese]. A command with `when` is only offered while when(agent) holds.
   */
  add(source) {
    this.sources.add(source)
    this.soon()
    return () => { if (this.sources.delete(source)) this.soon() }
  }

  soon() { if (!this.closed) this.timer ??= setTimeout(() => { this.timer = undefined; this.refreshAll() }, 20) }

  refreshAll() {
    const cache = new Map()
    for (const agent of this.ctx.agents.list()) this.refresh(agent, cache)
  }

  /** The name one of this package's own commands got for this agent. */
  own(agent, id) { return this.mounted.get(agent.id)?.own.get(id) ?? id }

  refresh(agent, cache = new Map()) {
    try { this.#refresh(agent, cache) } catch (error) { this.warn(`could not refresh the slash commands: ${error?.message ?? error}`) }
  }

  #refresh(agent, cache) {
    const { ctx } = this, cwd = cwdOf(ctx, agent), previous = this.mounted.get(agent.id)
    const key = `${isRemote(ctx, agent)} ${cwd}`
    if (!cache.has(key)) {
      const found = [...this.sources].filter(s => s.scan).map(source => ({ source, ...source.scan(cwd, isRemote(ctx, agent)) }))
      cache.set(key, { files: found.flatMap(f => f.files.map(file => ({ ...file, source: f.source }))), signature: found.map(f => f.signature).join('\n') })
    }
    const found = cache.get(key), utilities = [...this.sources].flatMap(s => s.utilities ?? []).filter(u => u.when?.(agent) ?? true)
    const { l } = this, say = words => words && l(...words)
    // Everything DSH and other plugins offer keeps its name, including commands that appear later.
    const mine = previous?.registered ?? new Set()
    const taken = new Set([...RESERVED, ...ctx.commands.list(undefined).map(c => c.name), ...ctx.commands.list(agent).map(c => c.name).filter(n => !mine.has(n))])
    const signature = [l('en', 'zh'), found.signature, utilities.map(u => u.id).join(' '), [...taken].sort().join(' ')].join('\n')
    if (previous?.signature === signature) return

    const own = new Map()
    for (const { id } of utilities) { const free = [id, `x-${id}`].find(n => !taken.has(n)); if (free) { own.set(id, free); taken.add(free) } }
    // The user's files come before bundled prompts, whichever feature brought them.
    const files = [...found.files].sort((a, b) => (a.scope === 'bundled') - (b.scope === 'bundled'))
    const { commands, skipped } = resolveCommands(files, taken)
    const entry = { signature, own, files: commands, skipped, registered: new Set() }
    void previous?.fiber?.dispose()
    entry.fiber = agent.ctx.inject(['commands'], (scoped) => {
      const add = (definition) => {
        try { scoped.commands.register(definition); entry.registered.add(definition.name) } catch (error) {
          entry.signature = undefined // try again at the next check
          this.warn(`/${definition.name} was not registered: ${error?.message ?? error}`)
        }
      }
      for (const u of utilities) if (own.has(u.id)) add({ name: own.get(u.id), description: say(u.description), ...u.hint ? { input: { hint: say(u.hint) } } : {}, handler: u.handler })
      for (const command of commands.values()) {
        const where = command.scope === 'user' ? l('user', '个人') : l(command.scope, '项目')
        const label = command.scope === 'bundled' ? '' : l(` (${where}${command.tool === 'dsh' ? '' : `, ${TOOLS[command.tool].title}`})`, `（${where}${command.tool === 'dsh' ? '' : `，${TOOLS[command.tool].title}`}）`)
        add({ name: command.name, description: l(command.description, command.zh.description) + label, input: { hint: l(command.hint, command.zh.hint) ?? l('[arguments]', '[参数]') }, handler: invocation => command.source.run(command, invocation) })
      }
    })
    this.mounted.set(agent.id, entry)
  }
}
