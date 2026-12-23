/** Small helpers used by more than one feature. */
import { randomUUID } from 'node:crypto'

export const number = n => Math.round(n).toLocaleString('en-US')
export const plural = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`
export const clock = (time) => {
  const d = new Date(time), pad = n => String(n).padStart(2, '0'), hours = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === new Date().toDateString() ? hours : `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hours}`
}
export const some = (paths, max = 30, l = en => en) => [...paths.slice(0, max).map(p => `  ${p}`), ...paths.length > max ? [l(`  and ${paths.length - max} more`, `  还有 ${paths.length - max} 个`)] : []]
export const ok = lines => ({ kind: 'success', text: [lines].flat().join('\n') })
export const fail = text => ({ kind: 'error', text })
export const message = (text, source) => Object.freeze({ id: randomUUID(), role: 'user', content: Object.freeze([Object.freeze({ type: 'text', text })]), source: Object.freeze(source) })

/** DSH before 0.2.3 only has the synchronous form. */
export const readEvents = async session => await session.readEvents?.() ?? session.snapshotEvents()

export const cwdOf = (ctx, agent) => ctx.get('workingDirectory')?.get(agent.session) ?? agent.session.header.cwd ?? process.cwd()
export const isRemote = (ctx, agent) => Boolean(ctx.get('workingDirectory')?.host?.(agent.session))
/** A service that lives inside the agent's preset, as compaction does in the desktop app, or globally in other profiles. */
export const serviceFor = (ctx, agent, name) => ctx.get('agentPresets')?.serviceFor?.(agent, name) ?? ctx.get(name)
