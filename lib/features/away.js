/** Keeps the computer awake while an agent works. The screen may still turn off. Notifications live in client.js. */
import { spawn } from 'node:child_process'

const LINGER = 5000

/** The helper every system ships with. Each one ends by itself when DSH goes away. */
export function helper(platform = process.platform, pid = process.pid) {
  if (platform === 'darwin') return { file: '/usr/bin/caffeinate', args: ['-i', '-w', String(pid)] }
  if (platform === 'win32') {
    // ES_CONTINUOUS | ES_SYSTEM_REQUIRED holds for as long as this process lives; its input closes when DSH ends.
    const script = [
      `$t = Add-Type -PassThru -Name Power -Namespace DshCrossover -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'`,
      '[void]$t::SetThreadExecutionState([uint32]2147483649)', '[void][Console]::In.ReadToEnd()',
    ].join('; ')
    return { file: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')] }
  }
  return { file: 'systemd-inhibit', args: ['--what=idle:sleep', '--who=DSH', '--why=An agent is working', 'tail', `--pid=${pid}`, '-f', '/dev/null'] }
}

export function start(ctx, env, { run = spawn, linger = LINGER } = {}) {
  const working = new Set()
  let child, timer, broken = false
  const release = () => { const old = child; child = undefined; old?.stdin?.end(); old?.kill() }
  const update = () => {
    clearTimeout(timer)
    if (!working.size) { timer = setTimeout(release, linger); timer.unref?.(); return }
    if (child || broken) return
    const { file, args } = helper()
    const mine = child = run(file, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true })
    mine.stdin?.on('error', () => {})
    // One warning is enough; without the helper everything else keeps working.
    mine.on('error', (error) => { broken = true; if (child === mine) child = undefined; env.warn(`the computer cannot be kept awake: ${error.message}`) })
    mine.on('exit', () => { if (child === mine) child = undefined })
  }
  const set = (agent, running) => { if (running ? !working.has(agent.id) : working.has(agent.id)) { running ? working.add(agent.id) : working.delete(agent.id); update() } }
  ctx.on('agent/status', ({ agent, status }) => set(agent, status === 'running'))
  ctx.on('agent/disposed', ({ agent }) => set(agent, false))
  ctx.effect(() => {
    for (const agent of ctx.agents.list()) set(agent, agent.status === 'running')
    return () => { clearTimeout(timer); working.clear(); release() }
  }, 'keep awake')
}
