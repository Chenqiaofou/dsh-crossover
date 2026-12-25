/**
 * Copies of the project taken before each message, for /rewind and /diff.
 * They live in a Git repository of their own under the DSH home folder. The project's .git is never read or written.
 */
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { accessSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, parse, posix } from 'node:path'
import { promisify } from 'node:util'
import { projectRoot, samePath } from './tools.js'

const LIMITS = { files: 20_000, fileBytes: 10 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, keep: 400, days: 30, answerFiles: 500, timeoutMs: 15_000, batchFiles: 2000, batchBytes: 50 * 1024 * 1024 }
const DAY = 86_400_000
/** Files that cannot be read are left out one by one; with more than this, something else is wrong. */
const MAX_UNREADABLE = 50
// Left out even when the project has no .gitignore.
const EXCLUDE = ['.DS_Store', 'node_modules/', '.venv/', 'venv/', '__pycache__/', '.dsh/worktrees/']

/** Says in both languages why the files could not be saved. */
export class SnapshotError extends Error { constructor(message, zh = message) { super(message); this.zh = zh } }

const tooLong = () => new SnapshotError('it took too long', '花的时间太长')

const runFile = promisify(execFile)
/** The full path, because Windows would otherwise prefer a git.exe that lies in the project. */
export function findGit({ path = process.env.PATH ?? '', windows = process.platform === 'win32', exists = existsSync } = {}) {
  const folders = path.split(delimiter).map(d => d.replace(/^"|"$/g, '')).filter(isAbsolute)
  if (windows) folders.push(join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'cmd'))
  return folders.map(d => join(d, windows ? 'git.exe' : 'git')).find(exists)
}
let gitReady
/** On a Mac without developer tools, starting /usr/bin/git opens an install window, so look before running it. */
function checkGit() {
  return gitReady ??= (async () => {
    const file = findGit()
    if (process.platform === 'darwin' && file === '/usr/bin/git') await runFile('/usr/bin/xcode-select', ['-p'])
    await runFile(file, ['--version'], { windowsHide: true })
    return file
  })().catch(() => { gitReady = undefined }) // look again next time: it may have been installed since
}

function onDisk(path) { try { return lstatSync(path) } catch { return undefined } }
function readable(path) { try { accessSync(path, constants.R_OK); return true } catch { return false } }

const opened = new Set()
/** Copies are kept for 30 days, also those of projects nobody opens any more. */
export async function forgetOldProjects(dshHome, days = LIMITS.days) {
  const all = join(dshHome, 'crossover', 'snapshots')
  for (const name of await readdir(all).catch(() => [])) {
    // Left over when DSH was closed while this was going on.
    if (name.startsWith('old-')) await rm(join(all, name), { recursive: true, force: true }).catch(() => {})
    if (!/^[0-9a-f]{16}$/.test(name)) continue
    // Every copy writes an index here, which changes the date of the folder.
    const old = await stat(join(all, name)).then(s => Date.now() - s.mtimeMs > days * DAY, () => false)
    if (!old || opened.has(join(all, name))) continue
    // Renamed first, so a project that is opened right now starts with a new folder.
    const away = join(all, `old-${randomUUID()}`)
    await rename(join(all, name), away).then(() => rm(away, { recursive: true, force: true })).catch(() => {})
  }
}

/** Git for Windows knows this name, but not the one Node uses there. */
const NOTHING = '/dev/null'

export class Snapshots {
  constructor(cwd, { dshHome, limits = {} }) {
    this.root = projectRoot(cwd)
    this.limits = { ...LIMITS, ...limits }
    this.dir = join(dshHome, 'crossover', 'snapshots', createHash('sha256').update(process.platform === 'win32' ? this.root.toLowerCase() : this.root).digest('hex').slice(0, 16))
    this.unsaved = []
    this.index = join(this.dir, `index-${process.pid}-${randomUUID().slice(0, 8)}`)
    this.queue = Promise.resolve()
  }

  /** Run jobs one after another, so two conversations in one project do not mix. */
  serial(job) {
    const result = this.queue.then(job)
    this.queue = result.catch(() => {})
    return result
  }

  async git(args, { input, index = this.index, timeout = this.limits.timeoutMs, work = this.root, cwd = work } = {}) {
    const file = await checkGit()
    if (!file) throw Object.assign(new SnapshotError('Git is not installed', '电脑上没有装 Git'), { missing: true })
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')))
    Object.assign(env, {
      GIT_DIR: this.dir, GIT_WORK_TREE: work, GIT_INDEX_FILE: index, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: NOTHING, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C',
      GIT_AUTHOR_NAME: 'dsh', GIT_AUTHOR_EMAIL: 'dsh@localhost', GIT_COMMITTER_NAME: 'dsh', GIT_COMMITTER_EMAIL: 'dsh@localhost',
    })
    return new Promise((done, fail) => {
      const child = execFile(file, ['-c', 'core.hooksPath=' + NOTHING, '-c', 'core.quotePath=false', '-c', 'gc.auto=0', '-c', 'core.longpaths=true', ...args],
        { cwd, env, maxBuffer: 256 * 1024 * 1024, timeout, windowsHide: true }, (error, stdout, stderr) => {
          if (!error) return done(stdout)
          // Git on Windows cannot clean up when it is stopped, and a lock left behind would block every later copy.
          if (error.killed) { try { rmSync(`${index}.lock`, { force: true }) } catch { /* tree() tries again */ } return fail(tooLong()) }
          const said = String(stderr || error.message).trim()
          fail(Object.assign(new SnapshotError(`git ${args.find(a => /^[a-z-]+$/.test(a) && a !== '-c')} failed: ${said.slice(0, 300)}`), { git: true, exit: error.code, path: /^fatal: Unable to process path ([\s\S]+)$/m.exec(said)?.[1] }))
        })
      child.stdin.on('error', () => {})
      child.stdin.end(input ?? '')
    })
  }

  async open() {
    if (this.ready) return
    if (samePath(this.root, homedir()) || samePath(this.root, parse(this.root).root)) throw new SnapshotError('this conversation works in your home folder, which is too broad to save', '这个对话直接在你的个人文件夹里工作，范围太大')
    opened.add(this.dir)
    if (!existsSync(join(this.dir, 'HEAD'))) {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      await this.git(['init', '-q'])
    }
    mkdirSync(join(this.dir, 'info'), { recursive: true })
    writeFileSync(join(this.dir, 'info', 'exclude'), EXCLUDE.join('\n') + '\n')
    // Store and restore bytes exactly: no line-ending changes, no LFS or other filters.
    writeFileSync(join(this.dir, 'info', 'attributes'), '* -text -eol -filter -ident -working-tree-encoding\n')
    for (const name of readdirSync(this.dir)) {
      if (!/^(?:index|rules)-/.test(name)) continue
      const path = join(this.dir, name)
      try { if (Date.now() - statSync(path).mtimeMs > DAY) rmSync(path, { recursive: true }) } catch { /* another process got there first */ }
    }
    this.ready = true
  }

  /** Save the current files and return the tree. Ignored files, very large ones and ones that cannot be read are left out. */
  async tree() {
    await this.open()
    try { return await this.scan() } catch (error) {
      if (!error.git) throw error
      // A damaged index, or a lock from a Git that was stopped: start over once.
      // On Windows that fails while the stopped one is still closing its files. Then the next message tries again.
      try { for (const file of [this.index, `${this.index}.lock`]) rmSync(file, { force: true }) } catch { throw error }
      return this.scan()
    }
  }

  async scan() {
    const split = s => s.split('\0').filter(Boolean)
    const tracked = split(await this.git(['ls-files', '-z']))
    const exclude = join(this.root, '.git', 'info', 'exclude')
    const standard = ['--exclude-standard', ...existsSync(exclude) ? [`--exclude-from=${exclude}`] : []]
    const found = split(await this.git(['ls-files', '-z', '-o', ...standard])).filter(p => !p.endsWith('/'))
    // A file can be ignored after it was saved once; from then on it is left alone.
    const ignored = new Set(tracked.length ? split(await this.git(['ls-files', '-z', '-c', '-i', ...standard])) : [])
    const add = [], drop = [], unsaved = []
    /** Whether a folder is really here. Behind a link, the files belong to another place. */
    const folders = new Map([['.', true]])
    const here = (dir) => { if (!folders.has(dir)) folders.set(dir, here(posix.dirname(dir)) && Boolean(onDisk(join(this.root, dir))?.isDirectory())); return folders.get(dir) }
    let total = 0
    for (const path of new Set([...tracked, ...found])) {
      const full = join(this.root, path), stat = ignored.has(path) || !here(posix.dirname(path)) ? undefined : onDisk(full)
      if (!stat || !(stat.isSymbolicLink() || (stat.isFile() && readable(full))) || stat.size > this.limits.fileBytes) {
        drop.push(path)
        if (stat && !stat.isDirectory()) unsaved.push(path)
        continue
      }
      total += stat.size
      add.push({ path, size: stat.size })
    }
    if (add.length > this.limits.files) throw new SnapshotError(`the project has more than ${this.limits.files.toLocaleString('en-US')} files`, `项目里超过 ${this.limits.files} 个文件`)
    if (total > this.limits.totalBytes) throw new SnapshotError(`the project is larger than ${Math.round(this.limits.totalBytes / 1048576)} MB`, `项目超过 ${Math.round(this.limits.totalBytes / 1048576)} MB`)
    const remove = paths => this.git(['update-index', '-z', '--force-remove', '--stdin'], { input: paths.join('\0') + '\0' })
    if (drop.length) await remove(drop)
    const locked = await this.add(add)
    if (locked.length) await remove(locked)
    /** Files that are there but not in this copy. Going back to it must not take them for new ones and delete them. */
    this.unsaved = [...unsaved, ...locked].slice(0, 2000)
    return (await this.git(['write-tree'])).trim()
  }

  /**
   * In parts, so a big project does not run into the time limit and what is done stays done.
   * @returns the files another program keeps locked, which happens on Windows
   */
  async add(files) {
    const locked = []
    for (let from = 0; from < files.length;) {
      let to = from, bytes = 0
      while (to < files.length && to - from < this.limits.batchFiles && (to === from || bytes + files[to].size <= this.limits.batchBytes)) bytes += files[to++].size
      let part = files.slice(from, to).map(f => f.path)
      while (part.length) {
        try { await this.git(['update-index', '-z', '--add', '--replace', '--remove', '--stdin'], { input: part.join('\0') + '\0' }); break } catch (error) {
          if (!part.includes(error.path) || locked.length >= MAX_UNREADABLE) throw error
          locked.push(error.path)
          part = part.filter(p => p !== error.path)
        }
      }
      from = to
    }
    return locked
  }

  async save(info, isLate, parent) {
    const tree = await this.tree()
    // The agent has started by now, so these may not be the files from before the message.
    if (isLate?.()) throw Object.assign(tooLong(), { late: true })
    return this.commit(this.unsaved.length ? { ...info, unsaved: this.unsaved } : info, tree, parent)
  }

  /** @param parent - a copy this one refers to, which Git then keeps as well */
  async commit(info, tree, parent) {
    const commit = (await this.git(['commit-tree', tree, ...parent ? ['-p', parent] : []], { input: JSON.stringify(info) })).trim()
    await this.git(['update-ref', `refs/snapshots/${Date.now()}-${randomUUID().slice(0, 8)}`, commit])
    return { ...info, tree, commit }
  }

  async all() {
    await this.open()
    const out = await this.git(['for-each-ref', '--format=%(refname)%00%(objectname)%00%(tree)%00%(contents)%00', 'refs/snapshots', 'refs/open'])
    const fields = out.split('\0'), list = [], open = new Set()
    for (let i = 0; i + 3 < fields.length; i += 4) {
      const ref = fields[i].trim()
      if (ref.startsWith('refs/open/')) { open.add(fields[i + 1]); continue }
      try { list.push({ ...JSON.parse(fields[i + 3]), ref, commit: fields[i + 1], tree: fields[i + 2] }) } catch { /* not ours */ }
    }
    // The answer to these never came to an end: DSH was closed or crashed.
    for (const s of list) if (open.has(s.commit)) s.open = true
    return list.sort((a, b) => a.time - b.time)
  }

  /** Snapshots of a conversation, including the ones it had before DSH took a message back (which starts a new session). */
  async history(session, parent) {
    const all = await this.all(), ids = new Set([session])
    for (let next = parent; next && !ids.has(next);) { ids.add(next); next = all.find(s => s.session === next)?.parent }
    return all.filter(s => ids.has(s.session))
  }

  /** Called before a message reaches the model. */
  before({ session, parent, prompt, ids, isLate }) {
    const result = this.serial(async () => {
      const past = await this.history(session, parent)
      const n = Math.max(0, ...past.filter(s => s.kind === 'message').map(s => s.n)) + 1
      const saved = await this.save({ kind: 'message', session, parent, n, prompt, ids, time: Date.now() }, isLate)
      await this.git(['update-ref', `refs/open/${saved.commit}`, saved.commit])
      return saved
    })
    // Afterwards, so the message does not wait for it.
    this.serial(() => this.prune()).catch(() => {})
    return result
  }

  /**
   * Called when an answer ends, with the copy taken before its message. Notes which files the answer changed, and how.
   * @returns the note, or undefined when nothing changed
   */
  answered(start, { ids, stopped }) {
    return this.serial(async () => {
      const tree = await this.tree()
      const { session, parent, n, unsaved = [] } = start
      const files = (await this.entries(start.tree, tree)).filter(([path, before]) => before || !unsaved.includes(path))
      // With this many files there is no button for the answer alone, but one for going back to before it.
      const large = files.length > this.limits.answerFiles
      const kept = large ? [] : await this.ignoredBefore(start.tree, files)
      const note = files.length ? await this.commit({ kind: 'answer', session, parent, n, ids, ...stopped ? { stopped } : {}, ...large ? { large } : {}, ...kept.length ? { kept } : {}, files: large ? [] : files, time: Date.now() }, tree, start.commit) : undefined
      await this.git(['update-ref', '-d', `refs/open/${start.commit}`])
      return note
    })
  }

  /**
   * When an answer changes the ignore rules, files that were there all along look new. The rules from before tell which.
   * Found out now, because the rules can change again before somebody takes the answer back.
   */
  async ignoredBefore(tree, files) {
    const added = files.filter(([, before]) => !before).map(([path]) => path)
    if (!added.length || !files.some(([path, before]) => before && posix.basename(path) === '.gitignore')) return []
    const rules = (await this.git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', tree])).split('\0').filter(path => posix.basename(path) === '.gitignore')
    const work = mkdtempSync(join(this.dir, 'rules-'))
    try {
      await this.write(tree, rules, work)
      return [...await this.ignored(added, work)]
    } finally { rmSync(work, { recursive: true, force: true }) }
  }

  /** @returns [[path, before, after]], where before and after are "mode hash", or "" when the file is not there */
  async entries(from, to) {
    if (from === to) return []
    const fields = (await this.git(['diff-tree', '-r', '-z', '--no-renames', from, to])).split('\0'), out = []
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const [oldMode, mode, oldHash, hash] = fields[i].slice(1).split(' ')
      const entry = (m, h) => /^0+$/.test(m) ? '' : `${m} ${h}`
      out.push([fields[i + 1], entry(oldMode, oldHash), entry(mode, hash)])
    }
    return out
  }

  /** The files as they are now: path -> "mode hash" */
  async now() {
    await this.tree()
    return new Map((await this.git(['ls-files', '-s', '-z'])).split('\0').filter(Boolean).map((line) => {
      const tab = line.indexOf('\t'), [mode, hash] = line.slice(0, tab).split(' ')
      return [line.slice(tab + 1), `${mode} ${hash}`]
    }))
  }

  /**
   * Take back what one answer did, or do it again. Files changed since then stay as they are.
   * @param back - true to take back
   */
  async turn(answer, back, lineage) {
    let kept = []
    const tree = await this.serial(async () => {
      const now = await this.now()
      const same = answer.files.filter(([path, before, after]) => (now.get(path) ?? '') === (back ? after : before))
      const files = same.filter(([path]) => !answer.kept?.includes(path))
      if (back) kept = same.filter(file => !files.includes(file)).map(([path]) => path)
      if (!files.length) return undefined
      const index = `${this.index}-turn`
      try {
        await this.git(['read-tree', (await this.git(['write-tree'])).trim()], { index })
        const lines = files.map(([path, before, after]) => [path, back ? before : after])
        // Removing first frees names for folders that used to be files, and the other way round.
        for (const part of [lines.filter(([, entry]) => !entry), lines.filter(([, entry]) => entry)]) {
          if (part.length) await this.git(['update-index', '-z', '--index-info'], { index, input: part.map(([path, entry]) => `${entry || `0 ${'0'.repeat(40)}`}\t${path}\0`).join('') })
        }
        return (await this.git(['write-tree'], { index })).trim()
      } finally { rmSync(index, { force: true }) }
    })
    if (!tree) return { restored: [], removed: [], left: [] }
    const result = await this.restore({ tree }, lineage)
    return { ...result, left: [...result.left, ...kept] }
  }

  async prune() {
    const all = await this.all(), oldest = Date.now() - this.limits.days * DAY
    const drop = all.filter((s, i) => i < all.length - this.limits.keep || s.time < oldest)
    if (!drop.length) return
    await this.git(['update-ref', '--stdin'], { input: drop.map(s => `delete ${s.ref}\n${s.open ? `delete refs/open/${s.commit}\n` : ''}`).join('') })
    this.dropped = (this.dropped ?? 0) + drop.length
    // Counted over restarts as well, or DSH that is closed every day would never free the space.
    const mark = join(this.dir, 'last-gc'), last = onDisk(mark)?.mtimeMs
    if (last === undefined) writeFileSync(mark, '')
    if (this.dropped < 50 && !(Date.now() - last > 7 * DAY)) return
    this.dropped = 0
    writeFileSync(mark, '')
    // Not in the queue: this takes a while in a big project, and Git allows other work meanwhile. References stay out of it, so nothing waits for a lock.
    // Nor does it run in the project: Windows would not let the user rename or delete that folder meanwhile.
    this.cleaning = this.git(['-c', 'gc.packRefs=false', 'gc', '-q', '--prune=1.hour.ago'], { timeout: 10 * 60_000, cwd: this.dir }).catch(() => {})
  }

  /** @returns [{ status: 'A'|'M'|'D'|'T', path }] describing how to get from one tree to the other */
  async changes(from, to) {
    if (from === to) return []
    const fields = (await this.git(['diff-tree', '-r', '-z', '--no-renames', '--name-status', from, to])).split('\0')
    const out = []
    for (let i = 0; i + 1 < fields.length; i += 2) out.push({ status: fields[i][0], path: fields[i + 1] })
    return out
  }

  /** @returns [{ added, removed, path }]; the counts are undefined for binary files */
  async stat(from, to) {
    if (from === to) return []
    return (await this.git(['diff-tree', '-r', '-z', '--no-renames', '--numstat', from, to])).split('\0').filter(Boolean).map((line) => {
      const [added, removed, ...path] = line.split('\t')
      return { path: path.join('\t'), ...added === '-' ? {} : { added: Number(added), removed: Number(removed) } }
    })
  }

  patch(from, to, path) {
    return this.git(['diff-tree', '-r', '-p', '--no-renames', '--no-ext-diff', '--no-textconv', from, to, '--', ...path === '.' ? [] : [`:(literal)${path}`]])
  }

  async write(tree, paths, work) {
    if (!paths.length) return
    const index = `${this.index}-restore`
    try {
      await this.git(['read-tree', tree], { index, work })
      await this.git(['checkout-index', '-f', '-z', '--stdin'], { index, work, input: paths.join('\0') + '\0', timeout: 120_000 })
    } finally { rmSync(index, { force: true }) }
  }

  /** Which of these the project's own rules leave out, as they are now, or as they are in another folder. */
  async ignored(paths, work) {
    if (!paths.length) return new Set()
    try { return new Set((await this.git(['check-ignore', '-z', '--no-index', '--stdin'], { work, input: paths.join('\0') + '\0' })).split('\0').filter(Boolean)) } catch (error) {
      if (error.exit === 1) return new Set() // none
      throw error
    }
  }

  /** Put the files back as they were in `target`. The current state is saved first, and nothing outside that save is touched. */
  restore(target, { session, parent }) {
    return this.serial(async () => {
      const now = await this.save({ kind: 'rewind', session, parent, time: Date.now() })
      const changes = await this.changes(now.tree, target.tree)
      const restored = [], removed = [], left = []
      // The ignore rules of that time tell which files existed then without being saved. Those are not new, so they stay.
      const rules = changes.filter(c => c.status !== 'D' && posix.basename(c.path) === '.gitignore').map(c => c.path)
      /** Below a link or a file, where nothing can be written. */
      const blocked = path => path.split('/').slice(0, -1).some((_, i, parts) => { const s = onDisk(join(this.root, ...parts.slice(0, i + 1))); return s && !s.isDirectory() })
      const gone = changes.filter(c => c.status === 'D').map(c => c.path)
      const early = new Set(gone.length ? changes.filter(c => rules.includes(c.path) && !blocked(c.path) && (c.status === 'A' ? !onDisk(join(this.root, c.path)) : onDisk(join(this.root, c.path))?.isFile())).map(c => c.path) : [])
      await this.write(target.tree, [...early])
      const keep = new Set([...target.unsaved ?? [], ...early.size ? await this.ignored(gone) : []])
      // Deleting first frees names that differ only in case, and folders that used to be files.
      for (const path of gone) {
        if (keep.has(path)) { left.push(path); continue }
        const full = join(this.root, path), stat = onDisk(full)
        if (!stat) continue
        if (stat.isDirectory()) { left.push(path); continue }
        // Windows refuses this while another program has the file open.
        try { rmSync(full) } catch { left.push(path); continue }
        removed.push(path)
        for (let dir = dirname(full); dir !== this.root; dir = dirname(dir)) { try { rmdirSync(dir) } catch { break } }
      }
      const write = []
      for (const { status, path } of changes.filter(c => c.status !== 'D')) {
        // Something the save above does not hold (an ignored or very large file) is in the way.
        if (blocked(path) || (status === 'A' && !early.has(path) && onDisk(join(this.root, path)))) left.push(path)
        else write.push(path)
      }
      try {
        await this.write(target.tree, write)
        restored.push(...write)
      } catch (error) {
        // Some could not be written, the others are back. Look which. A Git that did not even get to them is a failure.
        const missing = new Set((await this.changes(await this.tree(), target.tree)).map(c => c.path))
        if (!removed.length && write.every(path => missing.has(path)) && !error.git) throw error
        for (const path of write) (missing.has(path) ? left : restored).push(path)
      }
      return { restored, removed, left }
    })
  }

  /** What changed between a snapshot and the files as they are now. */
  since(tree, path) {
    return this.serial(async () => {
      const now = await this.tree()
      return path === undefined ? this.stat(tree, now) : this.patch(tree, now, path)
    })
  }

  close() { rmSync(this.index, { force: true }) }
}
