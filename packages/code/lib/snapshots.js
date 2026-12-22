/**
 * Copies of the project taken before each message, for /rewind and /diff.
 * They live in a Git repository of their own under the DSH home folder. The project's .git is never read or written.
 */
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join, parse } from 'node:path'
import { promisify } from 'node:util'
import { projectRoot, samePath } from './tools.js'

const LIMITS = { files: 20_000, fileBytes: 10 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, keep: 400, days: 30, answerFiles: 500, timeoutMs: 15_000 }
// Left out even when the project has no .gitignore.
const EXCLUDE = ['.DS_Store', 'node_modules/', '.venv/', 'venv/', '__pycache__/', '.dsh/worktrees/']

/** Says in both languages why the files could not be saved. */
export class SnapshotError extends Error { constructor(message, zh = message) { super(message); this.zh = zh } }

const exec = promisify(execFile)
let gitReady
/** On a Mac without developer tools, starting /usr/bin/git opens an install window, so look before running it. */
function checkGit() {
  return gitReady ??= (async () => {
    if (process.platform === 'darwin') {
      const first = (process.env.PATH ?? '').split(delimiter).map(d => join(d, 'git')).find(existsSync)
      if (first === '/usr/bin/git') await exec('/usr/bin/xcode-select', ['-p'])
    }
    await exec('git', ['--version'], { windowsHide: true })
    return true
  })().catch(() => false)
}

function onDisk(path) { try { return lstatSync(path) } catch { return undefined } }

/** Git for Windows knows this name, but not the one Node uses there. */
const NOTHING = '/dev/null'

export class Snapshots {
  constructor(cwd, { dshHome, limits = {} }) {
    this.root = projectRoot(cwd)
    this.limits = { ...LIMITS, ...limits }
    this.dir = join(dshHome, 'crossover', 'snapshots', createHash('sha256').update(process.platform === 'win32' ? this.root.toLowerCase() : this.root).digest('hex').slice(0, 16))
    this.index = join(this.dir, `index-${process.pid}-${randomUUID().slice(0, 8)}`)
    this.queue = Promise.resolve()
  }

  /** Run jobs one after another, so two conversations in one project do not mix. */
  serial(job) {
    const result = this.queue.then(job)
    this.queue = result.catch(() => {})
    return result
  }

  git(args, { input, index = this.index } = {}) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')))
    Object.assign(env, {
      GIT_DIR: this.dir, GIT_WORK_TREE: this.root, GIT_INDEX_FILE: index, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: NOTHING, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C',
      GIT_AUTHOR_NAME: 'dsh', GIT_AUTHOR_EMAIL: 'dsh@localhost', GIT_COMMITTER_NAME: 'dsh', GIT_COMMITTER_EMAIL: 'dsh@localhost',
    })
    return new Promise((done, fail) => {
      const child = execFile('git', ['-c', 'core.hooksPath=' + NOTHING, '-c', 'core.quotePath=false', '-c', 'gc.auto=0', '-c', 'core.longpaths=true', ...args],
        { cwd: this.root, env, maxBuffer: 256 * 1024 * 1024, timeout: this.limits.timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
          if (!error) return done(stdout)
          fail(error.killed ? new SnapshotError('it took too long', '花的时间太长') : new SnapshotError(`git ${args[0]} failed: ${String(stderr || error.message).trim().slice(0, 300)}`))
        })
      child.stdin.on('error', () => {})
      child.stdin.end(input ?? '')
    })
  }

  async open() {
    if (this.ready) return
    if (samePath(this.root, homedir()) || samePath(this.root, parse(this.root).root)) throw new SnapshotError('this conversation works in your home folder, which is too broad to save', '这个对话直接在你的个人文件夹里工作，范围太大')
    if (!await checkGit()) throw new SnapshotError('Git is not installed', '电脑上没有装 Git')
    if (!existsSync(join(this.dir, 'HEAD'))) {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      await this.git(['init', '-q'])
    }
    mkdirSync(join(this.dir, 'info'), { recursive: true })
    writeFileSync(join(this.dir, 'info', 'exclude'), EXCLUDE.join('\n') + '\n')
    // Store and restore bytes exactly: no line-ending changes, no LFS or other filters.
    writeFileSync(join(this.dir, 'info', 'attributes'), '* -text -eol -filter -ident -working-tree-encoding\n')
    for (const name of readdirSync(this.dir)) {
      if (!name.startsWith('index-')) continue
      const path = join(this.dir, name)
      try { if (Date.now() - statSync(path).mtimeMs > 86_400_000) rmSync(path) } catch { /* another process got there first */ }
    }
    this.ready = true
  }

  /** Save the current files and return the tree. Ignored files and very large ones are left out. */
  async tree() {
    await this.open()
    const split = s => s.split('\0').filter(Boolean)
    const tracked = split(await this.git(['ls-files', '-z']))
    const exclude = join(this.root, '.git', 'info', 'exclude')
    const standard = ['--exclude-standard', ...existsSync(exclude) ? [`--exclude-from=${exclude}`] : []]
    const found = split(await this.git(['ls-files', '-z', '-o', ...standard])).filter(p => !p.endsWith('/'))
    // A file can be ignored after it was saved once; from then on it is left alone.
    const ignored = new Set(tracked.length ? split(await this.git(['ls-files', '-z', '-c', '-i', ...standard])) : [])
    const add = [], drop = []
    let total = 0
    for (const path of new Set([...tracked, ...found])) {
      const stat = ignored.has(path) ? undefined : onDisk(join(this.root, path))
      if (!stat || !(stat.isFile() || stat.isSymbolicLink()) || stat.size > this.limits.fileBytes) { drop.push(path); continue }
      total += stat.size
      add.push(path)
    }
    if (add.length > this.limits.files) throw new SnapshotError(`the project has more than ${this.limits.files.toLocaleString('en-US')} files`, `项目里超过 ${this.limits.files} 个文件`)
    if (total > this.limits.totalBytes) throw new SnapshotError(`the project is larger than ${Math.round(this.limits.totalBytes / 1048576)} MB`, `项目超过 ${Math.round(this.limits.totalBytes / 1048576)} MB`)
    if (drop.length) await this.git(['update-index', '-z', '--force-remove', '--stdin'], { input: drop.join('\0') + '\0' })
    if (add.length) await this.git(['update-index', '-z', '--add', '--replace', '--remove', '--stdin'], { input: add.join('\0') + '\0' })
    return (await this.git(['write-tree'])).trim()
  }

  async save(info, isLate, parent) {
    const tree = await this.tree()
    // The agent has started by now, so these may not be the files from before the message.
    if (isLate?.()) throw new SnapshotError('it took too long', '花的时间太长')
    return this.commit(info, tree, parent)
  }

  /** @param parent - a copy this one refers to, which Git then keeps as well */
  async commit(info, tree, parent) {
    const commit = (await this.git(['commit-tree', tree, ...parent ? ['-p', parent] : []], { input: JSON.stringify(info) })).trim()
    await this.git(['update-ref', `refs/snapshots/${Date.now()}-${randomUUID().slice(0, 8)}`, commit])
    return { ...info, tree, commit }
  }

  async all() {
    await this.open()
    const out = await this.git(['for-each-ref', '--format=%(refname)%00%(tree)%00%(contents)%00', 'refs/snapshots'])
    const fields = out.split('\0'), list = []
    for (let i = 0; i + 2 < fields.length; i += 3) {
      try { list.push({ ...JSON.parse(fields[i + 2]), ref: fields[i].trim(), tree: fields[i + 1] }) } catch { /* not ours */ }
    }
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
    return this.serial(async () => {
      const past = await this.history(session, parent)
      const n = Math.max(0, ...past.filter(s => s.kind === 'message').map(s => s.n)) + 1
      const saved = await this.save({ kind: 'message', session, parent, n, prompt, ids, time: Date.now() }, isLate)
      await this.prune()
      return saved
    })
  }

  /**
   * Called when an answer ends, with the copy taken before its message. Notes which files the answer changed, and how.
   * @returns the note, or undefined when nothing changed
   */
  answered(start, { ids, stopped }) {
    return this.serial(async () => {
      const tree = await this.tree()
      const files = (await this.entries(start.tree, tree))
      if (!files.length || files.length > this.limits.answerFiles) return undefined
      const { session, parent, n } = start
      return this.commit({ kind: 'answer', session, parent, n, ids, ...stopped ? { stopped } : {}, files, time: Date.now() }, tree, start.commit)
    })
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
    const tree = await this.serial(async () => {
      const now = await this.now()
      const files = answer.files.filter(([path, before, after]) => (now.get(path) ?? '') === (back ? after : before))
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
    return tree ? this.restore({ tree }, lineage) : { restored: [], removed: [], left: [] }
  }

  async prune() {
    const all = await this.all(), oldest = Date.now() - this.limits.days * 86_400_000
    const drop = all.filter((s, i) => i < all.length - this.limits.keep || s.time < oldest)
    if (!drop.length) return
    await this.git(['update-ref', '--stdin'], { input: drop.map(s => `delete ${s.ref}\n`).join('') })
    this.dropped = (this.dropped ?? 0) + drop.length
    if (this.dropped >= 50) { this.dropped = 0; await this.git(['gc', '-q', '--prune=1.hour.ago']).catch(() => {}) }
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

  /** Put the files back as they were in `target`. The current state is saved first, and nothing outside that save is touched. */
  restore(target, { session, parent }) {
    return this.serial(async () => {
      const now = await this.save({ kind: 'rewind', session, parent, time: Date.now() })
      const changes = await this.changes(now.tree, target.tree)
      const restored = [], removed = [], left = []
      // Deleting first frees names that differ only in case, and folders that used to be files.
      for (const { path } of changes.filter(c => c.status === 'D')) {
        const full = join(this.root, path), stat = onDisk(full)
        if (!stat) continue
        if (stat.isDirectory()) { left.push(path); continue }
        rmSync(full)
        removed.push(path)
        for (let dir = dirname(full); dir !== this.root; dir = dirname(dir)) { try { rmdirSync(dir) } catch { break } }
      }
      const write = []
      for (const { status, path } of changes.filter(c => c.status !== 'D')) {
        const linked = path.split('/').slice(0, -1).some((_, i, parts) => { const s = onDisk(join(this.root, ...parts.slice(0, i + 1))); return s && !s.isDirectory() })
        // Something the save above does not hold (an ignored or very large file) is in the way.
        if (linked || (status === 'A' && onDisk(join(this.root, path)))) left.push(path)
        else write.push(path)
      }
      if (write.length) {
        const index = `${this.index}-restore`
        try {
          await this.git(['read-tree', target.tree], { index })
          await this.git(['checkout-index', '-f', '-z', '--stdin'], { index, input: write.join('\0') + '\0' })
        } finally { rmSync(index, { force: true }) }
        restored.push(...write)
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
