/** Everyday prompts (/translate, /polish, ...) and /save, which writes the conversation to a Markdown file. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { bundled, scan } from '../discover.js'
import { cwdOf, fail, isRemote, ok } from '../shared.js'
import { commandRunner } from './commands.js'

const textOf = content => (Array.isArray(content) ? content : []).filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n').trim()

/** What was said, without tool calls, attached context or summaries. */
export function transcript(events, l = en => en) {
  const parts = []
  for (const { type, data } of events) {
    const m = data?.message ?? data
    if (type === 'user/message' && (m?.source?.kind ?? 'user') === 'user') parts.push([l('You', '我'), textOf(m.content)])
    if (type === 'assistant/message') parts.push([l('Assistant', '助手'), textOf(m?.content)])
  }
  return parts.filter(([, text]) => text).map(([who, text]) => `## ${who}\n\n${text}`).join('\n\n')
}

/** A file name every system accepts. Windows refuses <>:"/\|?*, names such as CON, and a dot at the end. */
export function fileName(wanted, fallback) {
  const clean = basename(wanted.replaceAll('\\', '/')).replace(/\.md$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 80)
  return clean && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(clean) ? clean : fallback
}

/** DSH before 0.2.3 only has the synchronous form. */
const readEvents = async session => await session.readEvents?.() ?? session.snapshotEvents()

export function start(ctx, env) {
  const runner = commandRunner(ctx, env), { l } = env
  const save = async ({ agent, rawInput }) => {
    if (isRemote(ctx, agent)) return fail(l('This session works on a remote host, where the plugin cannot write files.', '这个对话在远程电脑上，插件没法在那边存文件。'))
    const text = transcript(await readEvents(agent.session), l)
    if (!text) return fail(l('There is nothing to save yet.', '还没有内容可以保存。'))
    const now = new Date(), pad = n => String(n).padStart(2, '0')
    const stamp = `${l('conversation', '对话')} ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`
    const dir = cwdOf(ctx, agent), name = fileName(rawInput.trim(), stamp)
    mkdirSync(dir, { recursive: true })
    for (let i = 1; i < 100; i++) {
      const path = join(dir, `${name}${i > 1 ? ` ${i}` : ''}.md`)
      // Never over a file that is already there.
      try { writeFileSync(path, `${text}\n`, { flag: 'wx' }); return ok(l(`Saved to ${path}`, `已保存到 ${path}`)) } catch (error) { if (error.code !== 'EEXIST') return fail(l(`It could not be saved: ${error.message}`, `没有保存成功：${error.message}`)) }
    }
    return fail(l(`There are already many files named ${name}.`, `叫 ${name} 的文件已经太多了。`))
  }
  ctx.effect(() => env.registrar.add({
    scan: () => scan([bundled('writing')]),
    run: (command, invocation) => runner.run(command, invocation),
    utilities: [{ id: 'save', hint: ['[file name]', '[文件名]'], description: ['Save this conversation as a Markdown file in the current folder', '把这段对话存成 Markdown 文件，放在当前文件夹'], handler: save }],
  }), 'writing prompts')
}
