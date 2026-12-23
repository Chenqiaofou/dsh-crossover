/** /rewind and /diff, and what the buttons in the app do: undo one answer, or go back to a message. */
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { clock, cwdOf, fail, isRemote, message, number, ok, plural, some } from '../shared.js'
import { forgetOldProjects, SnapshotError, Snapshots } from '../snapshots.js'
import { homes, projectRoot, samePath } from '../tools.js'

const WAIT = 10_000
const RETRY = 10 * 60_000
const WARM_UP = 1500
export const ROUTE = '/dsh-crossover/files'

export function start(ctx, env, { warmUp = WARM_UP } = {}) {
  const { l } = env
  /** project root -> Snapshots, and why saving is paused */
  const stores = new Map(), paused = new Map()
  const lineage = agent => ({ session: agent.session.id, parent: agent.session.header.origin === 'rewind' ? agent.session.header.parentSession : undefined })
  const mainAgent = ({ session: { header } }) => header.origin !== 'subagent' && header.origin !== 'side' && !(header.delegationDepth > 0)

  function storeFor(agent) {
    const root = projectRoot(cwdOf(ctx, agent))
    if (!stores.has(root)) stores.set(root, new Snapshots(root, { dshHome: homes().dsh }))
    return stores.get(root)
  }
  const pauseOf = (store) => { const p = paused.get(store.root); return p && Date.now() < p.until ? p : undefined }
  const pause = (store, error) => {
    paused.set(store.root, { reason: l(error.message, error.zh ?? error.message), until: Date.now() + RETRY })
    env.warn(`files in ${store.root} are not saved: ${error.message}`)
  }

  /** session id -> the answer being written: the copy from before it, and the ids of its messages */
  const writing = new Map()
  const SHOWN = 60

  async function before(agent, messages) {
    writing.delete(agent.session.id)
    if (!mainAgent(agent) || isRemote(ctx, agent)) return
    const store = storeFor(agent)
    if (pauseOf(store)) return
    // What the user wrote. Notes from plugins can come before it.
    const written = messages.filter(m => (m.source?.kind ?? 'user') === 'user')
    const text = (written.length ? written : messages).flatMap(m => Array.isArray(m.content) ? m.content : []).find(b => b?.type === 'text')?.text ?? ''
    let late = false, timer, job
    try {
      const start = await Promise.race([
        job = store.before({ ...lineage(agent), prompt: text.trim().replace(/\s+/g, ' ').slice(0, 80), ids: messages.map(m => m.id).filter(Boolean), isLate: () => late }),
        new Promise((_, reject) => { timer = setTimeout(() => { late = true; reject(new SnapshotError('it took too long', '花的时间太长')) }, WAIT) }),
      ])
      paused.delete(store.root)
      writing.set(agent.session.id, { store, start, ids: [] })
    } catch (error) {
      pause(store, error)
      // The first copy of a big project goes on in the background. Once it is there, the next ones are quick.
      if (late && !store.slow) { store.slow = true; job.catch((end) => { if (end?.late) paused.delete(store.root) }) }
    } finally { clearTimeout(timer) }
  }

  /** Follows the answer. When it ends, the files are compared in the background, so nobody waits for it. */
  ctx.on('session/event', (session, event) => {
    const turn = writing.get(session.id)
    if (!turn) return
    const id = event.type === 'assistant/message' && (event.data.message?.id ?? event.data.id)
    if (id) turn.ids.push(id)
    if (event.type !== 'turn/end') return
    writing.delete(session.id)
    const stopped = !['completed', 'max-tokens'].includes(event.data.reason?.kind)
    turn.store.answered(turn.start, { ids: turn.ids, stopped }).catch(error => env.warn(`answer: ${error?.message ?? error}`))
  })

  /** The first copy of a big project takes seconds. Taking it when a conversation opens keeps the first message quick. */
  const warming = new Map()
  const warm = (agent) => {
    if (!mainAgent(agent) || isRemote(ctx, agent)) return
    const timer = setTimeout(() => {
      warming.delete(agent.id)
      const store = storeFor(agent)
      if (store.warm || pauseOf(store)) return
      store.warm = true
      store.serial(() => store.tree()).catch(error => pause(store, error))
    }, warmUp)
    timer.unref?.()
    warming.set(agent.id, timer)
  }

  /** @returns { problem } or what /rewind and /diff work on */
  async function open(agent) {
    if (isRemote(ctx, agent)) return { problem: l('This session works on a remote host, where files are not saved.', '这个对话在远程电脑上，那边的文件没有存档。') }
    const store = storeFor(agent)
    const history = await store.serial(() => store.history(lineage(agent).session, lineage(agent).parent))
    const messages = history.filter(s => s.kind === 'message')
    if (messages.length) return { store, history, messages }
    const reason = paused.get(store.root)?.reason
    return { problem: reason ? l(`The files of this project are not being saved: ${reason}.`, `这个项目的文件没有存档：${reason}。`) : l('Nothing saved yet. Files are saved each time you send a message.', '还没有存档。每次发消息时会存一份。') }
  }

  /**
   * session id -> the note the agent has not read yet, and the files as the agent last knew them. DSH drops unread notes
   * when it closes, so there is a copy on disk until the agent has read it.
   */
  const notes = new Map(), notesDir = join(homes().dsh, 'crossover', 'notes')
  const noteFile = id => join(notesDir, `${String(id).replace(/[^\w-]/g, '_')}.json`)
  async function keep(id, entry) {
    if (entry) notes.set(id, entry); else notes.delete(id)
    try {
      if (!entry) return await rm(noteFile(id), { force: true })
      await mkdir(notesDir, { recursive: true })
      await writeFile(noteFile(id), JSON.stringify({ note: entry.note, knew: [...entry.knew] }))
    } catch (error) { env.warn(`note: ${error?.message ?? error}`) }
  }
  /** A conversation is open again: hand over what its agent has not read. */
  async function remind(agent) {
    const { inbox, session: { id } } = agent
    if (!mainAgent(agent) || notes.has(id)) return
    let saved
    try { saved = JSON.parse(await readFile(noteFile(id), 'utf8')) } catch { return }
    if (notes.has(id) || typeof saved?.note?.id !== 'string' || !Array.isArray(saved.note.content) || !Array.isArray(saved.knew)) return
    notes.set(id, { note: saved.note, knew: new Map(saved.knew) })
    if (!inbox?.nextStep?.some(m => m.id === saved.note.id)) agent.inject(saved.note)
  }
  const forgetOldNotes = async () => {
    for (const name of await readdir(notesDir).catch(() => [])) {
      const path = join(notesDir, name), old = await stat(path).then(s => Date.now() - s.mtimeMs > 30 * 86_400_000, () => false)
      if (old) await rm(path, { force: true }).catch(() => {})
    }
  }
  /** The agent has to know, or it keeps working with files that are no longer there. One note, however often the buttons are used. */
  async function change(agent, store, action) {
    const seen = await store.serial(() => store.now()), result = await action()
    const { inbox, session: { id } } = agent, waiting = notes.get(id)
    const unread = waiting && inbox?.nextStep?.some(m => m.id === waiting.note.id)
    if (unread) inbox.remove(waiting.note.id)
    const knew = unread ? waiting.knew : new Map()
    for (const path of [...result.restored, ...result.removed]) if (!knew.has(path)) knew.set(path, seen.get(path) ?? '')
    const now = await store.serial(() => store.now()), files = [...knew].filter(([path, was]) => (now.get(path) ?? '') !== was).map(([path]) => path)
    if (!files.length) await keep(id)
    else {
      const note = message(`The user changed files back with an undo button, so these are not as you last saw them: ${some(files, 30).map(f => f.trim()).join(', ')}. This is what they want. Read a file again before you rely on what you remember of it.`, { kind: env.name, form: 'notice', summary: l('Files changed back by you', '你撤销过文件改动') })
      agent.inject(note)
      await keep(id, { note, knew })
    }
    return result
  }

  /** @param pick - (messages, history) -> the snapshot to go back to */
  async function goBack(agent, pick) {
    const { problem, store, history, messages } = await open(agent)
    if (problem) return { problem }
    if (busy(agent, store)) return { problem: busy(agent, store) }
    const target = pick(messages, history)
    if (!target) return { missing: true }
    const result = await change(agent, store, () => store.restore(target, lineage(agent)))
    return { ...result, where: target.kind === 'rewind' ? 'before the last rewind' : `before message ${target.n}` }
  }
  /** Files must not change under an agent that works on them, in this conversation or another one. */
  const busy = (agent, store) => agent.status === 'running' ? l('The agent is still working. Stop it or wait.', '它还在干活，等它做完或先停下。')
    : ctx.agents.list().some(a => a !== agent && a.status === 'running' && !isRemote(ctx, a) && samePath(projectRoot(cwdOf(ctx, a)), store.root)) ? l('Another conversation is working in this project. Stop it or wait.', '另一个对话正在这个项目里干活，等它做完或先停下。') : undefined
  const nothing = () => l('There is no rewind to take back.', '没有可以撤销的退回。')
  const noCopy = () => l('There is no copy from before this message.', '这条消息之前没有存档。')
  const lastRewind = (_, history) => history.findLast(s => s.kind === 'rewind')

  // ---- commands ----

  const guarded = handler => async (invocation) => {
    try { return await handler(invocation) } catch (error) {
      if (error instanceof SnapshotError) return fail(l(`That did not work: ${error.message}.`, `没有成功：${error.zh}。`))
      throw error
    }
  }
  const me = (agent, id) => env.registrar.own(agent, id)

  const rewind = guarded(async ({ agent, rawInput }) => {
    const wanted = rawInput.trim().replace(/^#/, ''), command = `/${me(agent, 'rewind')}`
    if (!wanted) {
      const { problem, store, history, messages } = await open(agent)
      if (problem) return fail(problem)
      const now = await store.serial(() => store.tree()), lines = []
      for (let i = messages.length - 1; i >= 0 && lines.length < 15; i--) {
        const s = messages[i], count = (await store.changes(s.tree, messages[i + 1]?.tree ?? now)).length
        lines.push(`  ${s.n}  ${clock(s.time)}  ${s.prompt || l('(no text)', '（没有文字）')}${count ? l(`  [${plural(count, 'file')} changed]`, `  [改了 ${count} 个文件]`) : ''}`)
      }
      return ok([l('Your messages, newest first:', '你发过的消息，新的在上面：'), ...lines, '', l(`${command} <number> puts the files back as they were before that message. The conversation stays as it is.`, `输入 ${command} 加编号，文件就回到那条消息之前。对话内容不变。`),
        ...history.some(s => s.kind === 'rewind') ? [l(`${command} undo takes back the last rewind.`, `${command} undo 撤销上一次退回。`)] : []])
    }
    const undo = wanted.toLowerCase() === 'undo'
    const { problem, missing, restored, removed, left, where } = await goBack(agent, undo ? lastRewind : messages => messages.find(s => String(s.n) === wanted))
    if (problem) return fail(problem)
    if (missing) return fail(undo ? nothing() : l(`There is no message ${wanted}. Type ${command} to see the list.`, `没有编号 ${wanted}。输入 ${command} 看列表。`))
    if (!restored.length && !removed.length && !left.length) return ok(l(`The files are already as they were ${where}.`, '文件没有变化，不用退回。'))
    return ok([l(`Files are back as they were ${where}.`, undo ? '已经撤销上一次退回。' : `文件已经回到第 ${wanted} 条消息之前。`),
      ...restored.length ? [l(`Restored ${plural(restored.length, 'file')}:`, `恢复了 ${restored.length} 个文件：`), ...some(restored, 30, l)] : [],
      ...removed.length ? [l(`Removed ${plural(removed.length, 'file')} added since:`, `删掉了之后新加的 ${removed.length} 个文件：`), ...some(removed, 30, l)] : [],
      ...left.length ? [l('Left alone, because they are in use or hold something that is not saved:', '这些没动，因为正被占用，或里面有没存档的内容：'), ...some(left, 30, l)] : [],
      l(`${command} undo takes this back.`, `点错了可以输入 ${command} undo。`)])
  })

  const diff = guarded(async ({ agent, rawInput }) => {
    const wanted = rawInput.trim().replace(/^@/, '')
    const { problem, store, messages } = await open(agent)
    if (problem) return fail(problem)
    const from = messages[0].tree
    if (wanted) {
      const path = relative(store.root, resolve(cwdOf(ctx, agent), wanted)).split(sep).join('/')
      if (path === '..' || path.startsWith('../') || isAbsolute(path)) return fail(l(`${wanted} is outside this project.`, `${wanted} 不在这个项目里。`))
      const patch = await store.since(from, path || '.')
      return ok(patch.trim() ? patch.length > 20_000 ? `${patch.slice(0, 20_000)}\n${l('[cut: the change is longer]', '[太长了，后面的没显示]')}` : patch.trimEnd() : l(`${wanted} has not changed in this conversation.`, `${wanted} 在这次对话里没有改过。`))
    }
    const files = await store.since(from)
    if (!files.length) return ok(l('No files have changed in this conversation.', '这次对话还没有改过文件。'))
    const count = `+${number(sum(files, 'added'))} -${number(sum(files, 'removed'))}`, command = `/${me(agent, 'diff')}`
    return ok([l(`${plural(files.length, 'file')} changed in this conversation, ${count}:`, `这次对话改了 ${files.length} 个文件，${count}：`),
      ...some(files.map(f => `${f.path}  ${f.added === undefined ? l('binary', '二进制') : `+${f.added} -${f.removed}`}`), 60, l), l(`${command} <file> shows the lines.`, `输入 ${command} 加文件名，看改了哪几行。`)])
  })
  const sum = (files, key) => files.reduce((n, f) => n + (f[key] ?? 0), 0)

  const HOW_TO_GET_GIT = {
    darwin: ['Open Terminal and run: xcode-select --install', '打开「终端」，输入 xcode-select --install 安装'],
    win32: ['Install it from https://git-scm.com/downloads/win', '到 https://git-scm.com/downloads/win 下载安装'],
  }
  async function check(agent) {
    const cannot = (en, zh) => [{ ok: false, text: l(`Undo does not work here: ${en}`, `这里不能撤销文件改动：${zh}`) }]
    if (isRemote(ctx, agent)) return cannot('files on a remote host are not saved.', '远程电脑上的文件不存档。')
    try {
      const { messages, store } = await open(agent), stopped = pauseOf(storeFor(agent))
      if (stopped) return cannot(`${stopped.reason}. It tries again within ten minutes.`, `${stopped.reason}。十分钟内会自动再试。`)
      return [{ ok: true, text: store ? l(`Undo works, ${number(messages.length)} ${messages.length === 1 ? 'copy' : 'copies'} in this conversation`, `可以撤销文件改动，这次对话存了 ${messages.length} 份`) : l('Undo works, from your next message on', '可以撤销文件改动，从你的下一条消息开始存档') }]
    } catch (error) {
      if (error.missing) return cannot(`Git is not installed. ${(HOW_TO_GET_GIT[process.platform] ?? ['Install git with your package manager.'])[0]}`, `电脑上没有装 Git。${(HOW_TO_GET_GIT[process.platform] ?? ['', '用系统的软件包管理器安装 git。'])[1]}`)
      return cannot(`${error.message}.`, `${error.zh ?? error.message}。`)
    }
  }
  ctx.effect(() => { env.checks?.add(check); return () => env.checks?.delete(check) }, 'undo check')

  ctx.effect(() => env.registrar.add({ utilities: [
    { id: 'rewind', hint: ['[message number, or undo]', '[消息编号，或 undo]'], description: ['Put the files back as they were before one of your messages', '把文件退回到某条消息之前'], handler: rewind },
    { id: 'diff', hint: ['[file]', '[文件名]'], description: ['Show which files changed in this conversation', '看这次对话改了哪些文件'], handler: diff },
  ] }), 'rewind commands')

  // ---- the buttons in the app ----

  const actions = {
    /** Everything the buttons show: how much changed, and which messages can be gone back to. */
    async status(agent) {
      const { problem, store, history, messages } = await open(agent)
      if (problem) return { files: [], total: 0, added: 0, removed: 0, messages: [], answers: {}, undo: false, problem }
      const files = await store.since(messages[0].tree), all = history.filter(s => s.kind === 'answer'), answers = {}
      const now = all.length ? await store.serial(() => store.now()) : undefined
      for (const { ids, files: noted, kept } of all.slice(-SHOWN)) {
        const changed = kept ? noted.filter(([path]) => !kept.includes(path)) : noted
        const is = side => changed.filter(entry => (now.get(entry[0]) ?? '') === entry[side]).length
        const state = { total: changed.length, undo: is(2), redo: is(1), names: changed.slice(0, 12).map(entry => entry[0]) }
        for (const id of ids) answers[id] = state
      }
      // Under an answer there is a button for that answer. Going back further only makes sense when more than that changed.
      const tree = messages.some(m => m.open) ? await store.serial(() => store.tree()) : undefined
      /** DSH was closed or crashed during this answer, so nothing else says what it changed. */
      const cut = (m, i) => m.open && writing.get(agent.session.id)?.start.commit !== m.commit
        // It stays after going back, so that can be undone in the same place.
        && (m.tree !== (messages[i + 1]?.tree ?? tree) || history.some(s => s.kind === 'rewind' && s.time > m.time))
      const further = messages.filter((m, i) => { const later = all.filter(a => a.n >= m.n); return later.length > 1 || later.some(a => a.stopped || a.large) || cut(m, i) })
      return { files: files.slice(0, 200), total: files.length, added: sum(files, 'added'), removed: sum(files, 'removed'), answers, messages: further.flatMap(m => m.ids ?? []), undo: history.at(-1)?.kind === 'rewind' }
    },
    /** Take back what one answer did to the files, or do it again. */
    async answer(agent, { message: id, back }) {
      const { problem, store, history } = await open(agent)
      if (problem) return { problem }
      if (busy(agent, store)) return { problem: busy(agent, store) }
      const answer = history.findLast(s => s.kind === 'answer' && s.ids?.includes(id))
      if (!answer) return { problem: noCopy() }
      const result = await change(agent, store, () => store.turn(answer, back !== false, lineage(agent)))
      return { restored: result.restored.length, removed: result.removed.length, left: result.left }
    },
    /** What going back to one message would do. */
    async preview(agent, { message: id }) {
      const { problem, store, messages } = await open(agent)
      const target = messages?.find(m => m.ids?.includes(id))
      if (!target) return { problem: problem ?? noCopy() }
      const changes = await store.serial(async () => (await store.changes(await store.tree(), target.tree)).filter(c => c.status !== 'D' || !target.unsaved?.includes(c.path)))
      return { total: changes.length, files: changes.slice(0, 200).map(c => ({ path: c.path, change: { A: 'back', D: 'gone' }[c.status] ?? 'older' })) }
    },
    async rewind(agent, { message: id }) {
      const { problem, missing, restored, removed, left } = await goBack(agent, messages => messages.find(m => m.ids?.includes(id)))
      return missing ? { problem: noCopy() } : problem ? { problem } : { restored: restored.length, removed: removed.length, left }
    },
    async undo(agent) {
      const { problem, missing, restored, removed, left } = await goBack(agent, lastRewind)
      return missing ? { problem: nothing() } : problem ? { problem } : { restored: restored.length, removed: removed.length, left }
    },
  }

  ctx.inject(['webServer'], (scoped) => {
    const reply = (res, status, body) => {
      res.statusCode = status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify(body))
    }
    scoped.effect(() => scoped.webServer.register({
      kind: 'exact', path: ROUTE, auth: 'required',
      handler: async (req, res, peer) => {
        // People a session is shared with can watch, but not touch the owner's files.
        if (peer?.principal?.kind !== 'owner') return reply(res, 403, { problem: 'Only the owner can do this.' })
        if (req.method !== 'POST' || !/^application\/json\b/i.test(String(req.headers['content-type']))) return reply(res, 405, { problem: 'Unexpected request.' })
        let text = ''
        for await (const part of req) { text += part; if (text.length > 4096) return reply(res, 413, { problem: 'Unexpected request.' }) }
        let body
        try { body = JSON.parse(text) } catch { return reply(res, 400, { problem: 'Unexpected request.' }) }
        const agent = ctx.agents.list().find(a => String(a.session.id) === body?.session)
        if (!Object.hasOwn(actions, body?.action)) return reply(res, 400, { problem: 'Unexpected request.' })
        if (!agent) return reply(res, 200, { problem: 'This conversation is not open.', messages: [], files: [], total: 0 })
        try { return reply(res, 200, await actions[body.action](agent, body)) } catch (error) {
          if (!(error instanceof SnapshotError)) env.warn(`${body.action}: ${error?.stack ?? error}`)
          return reply(res, 200, { problem: l(`That did not work: ${error?.message ?? error}.`, `没有成功：${error?.zh ?? error?.message ?? error}。`), messages: [], files: [], total: 0 })
        }
      },
    }), 'rewind buttons')
  })

  ctx.on('agent/pre-step', async ({ agent, messages, step }, next) => {
    const told = notes.get(agent.session.id)
    if (told && messages.some(m => m.id === told.note.id)) void keep(agent.session.id)
    if (step === 1) await before(agent, messages).catch(error => env.warn(`snapshot: ${error?.message ?? error}`))
    return next()
  })
  ctx.on('agent/created', ({ agent }) => { warm(agent); return remind(agent) })
  ctx.on('agent/disposed', ({ agent }) => { clearTimeout(warming.get(agent.id)); warming.delete(agent.id); notes.delete(agent.session.id); writing.delete(agent.session.id) })
  ctx.effect(() => {
    for (const agent of ctx.agents.list()) { warm(agent); void remind(agent) }
    void forgetOldNotes()
    void forgetOldProjects(homes().dsh)
    return () => { for (const timer of warming.values()) clearTimeout(timer); for (const store of stores.values()) store.close() }
  }, 'saved files')
}
