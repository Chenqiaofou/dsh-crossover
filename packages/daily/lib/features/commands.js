/** Slash commands, rules and skills written for other coding tools. */
import { bundled, commandRoots, inLanguage, load, scan } from '../discover.js'
import { ApprovalNeeded, CommandError, renderCommand } from '../render.js'
import { scanRules } from '../rules.js'
import { cwdOf, fail, isRemote, message, ok, some } from '../shared.js'
import { skillFiles, skillProvider } from '../skills.js'
import { homes, TOOLS } from '../tools.js'

const SHELL_TIMEOUT = 120_000
const APPROVAL_TTL = 10 * 60_000
const POLL = 3000

/** Runs command files for an agent. Shared with the writing prompts. */
export function commandRunner(ctx, env) {
  /** agent id -> a command waiting for /allow */
  const pending = new Map(), { l } = env
  ctx.on('agent/disposed', ({ agent }) => { pending.delete(agent.id) })

  function shellFor(agent, cwd, signal) {
    if (!env.get('shell')) return { whyNoShell: l('they are turned off in this plugin\'s settings', '插件设置里关掉了') }
    const shell = ctx.get('shell')
    if (!shell) return { whyNoShell: l('this DSH profile has no shell', '这个 dsh 配置里没有终端') }
    if (isRemote(ctx, agent)) return { whyNoShell: l('this session works on a remote host, where the plugin cannot run them', '这个对话在远程电脑上，插件没法在那边运行') }
    // The same sandbox policy the agent's own shell tool gets in this session.
    const sandboxPolicy = ctx.get('sandboxPolicy')?.resolve({ session: agent.session })
    if (shell.sandboxMode !== undefined && !sandboxPolicy) return { whyNoShell: l('the sandbox policy is missing', '缺少沙箱设置') }
    return {
      // DSH uses PowerShell on Windows. Older versions do not say which shell they use.
      powershell: shell.program ? shell.program.dialect === 'pwsh' : process.platform === 'win32',
      run: async (command) => {
        const execution = await shell.execute(shell.resolve({ command, workdir: cwd, timeoutMs: SHELL_TIMEOUT, signal, ...sandboxPolicy ? { sandboxPolicy } : {} }))
        const result = await execution.result()
        const output = [result.stdout?.text, result.stderr?.text].filter(Boolean).join('\n')
        const problem = result.timedOut ? l('timed out', '超时') : result.aborted ? l('cancelled', '已取消')
          : result.sandbox?.denied ? l('blocked by the sandbox', '被沙箱拦住') : result.exitCode === null ? l('killed', '被强行结束') : undefined
        return { exitCode: result.exitCode, output, problem }
      },
    }
  }

  return {
    pending,
    async run(entry, { agent, rawInput, signal }, approved) {
      const cwd = cwdOf(ctx, agent)
      if (pending.delete(agent.id)) env.registrar.soon()
      try {
        // Read again, so an edit made a moment ago counts.
        const command = { ...entry, ...load(entry.path, entry.tool) }
        if (entry.scope === 'bundled') command.body = inLanguage(command.body, l('en', 'zh') === 'zh')
        const text = await renderCommand(command, rawInput, {
          l, cwd, sessionId: agent.session.id, allow: env.config.allow, approved, allowName: env.registrar.own(agent, 'allow'), ...shellFor(agent, cwd, signal),
        })
        signal?.throwIfAborted()
        // An ordinary user message: the session gets its title from it, and it can be edited and resent.
        agent.followup(message(text, { kind: 'user' }))
        return { kind: 'success' }
      } catch (error) {
        // /allow is only in the menu while something waits for it.
        if (error instanceof ApprovalNeeded) { pending.set(agent.id, { entry, rawInput, commands: error.commands, time: Date.now() }); env.registrar.refresh(agent) }
        if (error instanceof CommandError) return fail(error.message)
        if (error?.code === 'ENOENT') return fail(l(`${entry.path} no longer exists.`, `${entry.path} 已经不在了。`))
        throw error
      }
    },
  }
}

export function start(ctx, env) {
  const { l } = env, h = homes(), options = { h, tools: env.config.tools }
  const runner = commandRunner(ctx, env)
  const skills = skillProvider({ ...options, enabled: () => env.get('skills') }, env.warn)
  const ruleCache = new Map()

  /** Looked at when a request is put together, so nothing has to watch the files. */
  function rulesFor(agent) {
    if (!env.get('rules') || isRemote(ctx, agent)) return { text: '', rules: [] }
    const found = scanRules(cwdOf(ctx, agent), options), known = ruleCache.get(agent.id)
    if (known?.signature === found.signature) return known
    const entry = { signature: found.signature, ...found.build() }
    ruleCache.set(agent.id, entry)
    return entry
  }

  const roots = cwd => env.get('commands') ? [...commandRoots(cwd, options), ...env.get('bundled') ? [bundled('coding')] : []] : []
  const list = ({ agent }) => {
    env.registrar.refresh(agent)
    const entry = env.registrar.mounted.get(agent.id), lines = [], files = [...entry?.files.values() ?? []]
    const show = (title, commands) => {
      if (commands.length) lines.push(`${title}${l(':', '：')}`, ...commands.map(c => `  /${c.name} - ${l(c.description, c.zh.description)}${c.scope === 'bundled' ? '' : `\n      ${c.path}`}`), '')
    }
    for (const [id, tool] of Object.entries(TOOLS)) show(l(`${tool.title} commands`, `${tool.title} 的命令`), files.filter(c => c.tool === id && c.scope !== 'bundled'))
    const utilities = [...env.registrar.sources].flatMap(s => s.utilities ?? [])
    show(l('Included with this plugin', '插件自带'), [
      ...files.filter(c => c.scope === 'bundled'),
      ...utilities.filter(u => entry?.own.has(u.id)).map(u => ({ name: entry.own.get(u.id), scope: 'bundled', description: u.description[0], zh: { description: u.description[1] } })),
    ])
    const { rules } = rulesFor(agent)
    if (rules.length) lines.push(l('Rules:', '规则：'), ...rules.map(r => `  ${r.path}: ${r.status}`), '')
    const found = env.get('skills') && !isRemote(ctx, agent) ? skillFiles(cwdOf(ctx, agent), options) : []
    if (found.length) lines.push(l('Skills:', '技能：'), ...some(found.map(s => s.path), 30, l), '')
    if (entry?.skipped.length) lines.push(l('Not loaded:', '没有载入：'), ...entry.skipped.map(s => `  ${s.path}: ${s.reason}`), '')
    return ok(lines.join('\n').trimEnd())
  }

  ctx.effect(() => env.registrar.add({
    scan: cwd => scan(roots(cwd)),
    run: (command, invocation) => runner.run(command, invocation),
    utilities: [
      { id: 'commands', description: ['List the commands, rules and skills loaded from your other tools', '列出从其他工具读到的命令、规则和技能'], handler: list },
      {
        id: 'allow', when: agent => runner.pending.has(agent.id),
        description: ['Run the shell commands that the last slash command asked for, once', '同意刚才那条命令，运行一次'],
        handler: async (invocation) => {
          const waiting = runner.pending.get(invocation.agent.id)
          if (!waiting || Date.now() - waiting.time > APPROVAL_TTL) return fail(l('That request is too old. Type the command again.', '等太久了，请重新输入那条命令。'))
          return runner.run(waiting.entry, { ...invocation, rawInput: waiting.rawInput }, new Set(waiting.commands))
        },
      },
    ],
  }), 'command files')

  ctx.inject(['skills'], (scoped) => { scoped.skills.registerProvider(control => skills.create(control)) })

  const check = (agent) => {
    if (!env.get('commands')) return []
    env.registrar.refresh(agent)
    const { files, skipped = [] } = env.registrar.mounted.get(agent.id) ?? {}, own = [...files?.values() ?? []].filter(c => c.scope !== 'bundled').length
    const rules = rulesFor(agent).rules.length, found = env.get('skills') && !isRemote(ctx, agent) ? skillFiles(cwdOf(ctx, agent), options).length : 0
    return [{ ok: true, text: l(`From other tools: ${own} commands, ${rules} rule files, ${found} skills${skipped.length ? `. ${skipped.length} files were not loaded, ` : '. '}/${env.registrar.own(agent, 'commands')} says which`, `从其他工具读到 ${own} 个命令、${rules} 份规则、${found} 个技能${skipped.length ? `，另有 ${skipped.length} 个没载入` : ''}，/${env.registrar.own(agent, 'commands')} 看明细`) }]
  }
  ctx.effect(() => { env.checks?.add(check); return () => env.checks?.delete(check) }, 'commands check')

  const withRules = new Map()
  const addRules = (agent) => {
    if (withRules.has(agent.id)) return
    withRules.set(agent.id, agent.ctx.inject(['systemPrompt'], (scoped) => {
      scoped.systemPrompt.context({ name: 'crossover:rules', order: 150, interpolate: false, text: () => { try { return rulesFor(agent).text } catch (error) { env.warn(`rules: ${error?.message ?? error}`); return '' } } })
    }))
  }
  ctx.on('agent/created', ({ agent }) => addRules(agent))
  ctx.on('agent/disposed', ({ agent }) => { withRules.delete(agent.id); ruleCache.delete(agent.id) })
  ctx.effect(() => {
    for (const agent of ctx.agents.list()) addRules(agent)
    // Looking at a few small folders takes well under a millisecond and works the same on macOS, Windows and network drives.
    const timer = setInterval(() => { if (ctx.agents.list().length) { env.registrar.refreshAll(); skills.poll() } }, POLL)
    timer.unref?.()
    return () => { clearInterval(timer); for (const fiber of withRules.values()) void fiber?.dispose(); withRules.clear() }
  }, 'rules and changed files')
}
