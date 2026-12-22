import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Snapshots } from '../lib/snapshots.js'

function setup(t, { git = true, limits } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-snap-'))), root = join(dir, 'repo')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(root)
  if (git) execFileSync('git', ['init', '-q'], { cwd: root })
  const store = new Snapshots(root, { dshHome: join(dir, 'dsh'), limits })
  const at = p => join(root, p)
  return { dir, root, store, at, put: (p, text) => { mkdirSync(join(at(p), '..'), { recursive: true }); writeFileSync(at(p), text) }, get: p => readFileSync(at(p), 'utf8') }
}
const s1 = { session: 's1' }

test('rewind restores edits, additions, deletions, bytes, modes and links, and can be undone', async (t) => {
  const { root, store, at, put, get } = setup(t)
  put('.gitattributes', '* text=auto eol=lf\n*.bin filter=lfs\n'); put('win.txt', 'a\r\nb\r\n'); put('x.bin', Buffer.from([0, 13, 10, 255])); put('src/a.js', 'one'); put('gone.txt', 'keep me')
  put('run.sh', '#!/bin/sh'); chmodSync(at('run.sh'), 0o755); symlinkSync('src/a.js', at('link')); put('名字 1.txt', '中文')
  execFileSync('git', ['add', 'src/a.js'], { cwd: root })
  const gitBefore = execFileSync('git', ['status', '--porcelain=v2'], { cwd: root }).toString()
  const first = await store.before({ ...s1, prompt: 'hello' })
  assert.equal(first.n, 1)
  put('win.txt', 'changed'); put('x.bin', 'changed'); put('src/a.js', 'two'); rmSync(at('gone.txt')); put('new/deep/file.txt', 'new'); chmodSync(at('run.sh'), 0o644); rmSync(at('link')); put('link', 'file now'); rmSync(at('名字 1.txt'))
  assert.equal((await store.before({ ...s1, prompt: 'again' })).n, 2)
  const result = await store.restore(first, s1)
  assert.deepEqual(result.removed, ['new/deep/file.txt']); assert.deepEqual(result.left, []); assert.equal(result.restored.length, 7)
  assert.equal(get('win.txt'), 'a\r\nb\r\n'); assert.deepEqual([...readFileSync(at('x.bin'))], [0, 13, 10, 255]); assert.equal(get('src/a.js'), 'one'); assert.equal(get('gone.txt'), 'keep me'); assert.equal(get('名字 1.txt'), '中文')
  assert.ok(!existsSync(at('new'))); if (process.platform !== 'win32') assert.equal(statSync(at('run.sh')).mode & 0o111, 0o111)
  assert.equal(execFileSync('git', ['status', '--porcelain=v2'], { cwd: root }).toString(), gitBefore, 'the project repository is untouched')
  const undo = (await store.history('s1')).findLast(s => s.kind === 'rewind')
  await store.restore(undo, s1)
  assert.equal(get('win.txt'), 'changed'); assert.equal(get('new/deep/file.txt'), 'new'); assert.equal(get('link'), 'file now'); assert.ok(!existsSync(at('gone.txt')))
})

test('files that are not saved are never touched', async (t) => {
  const { store, put, get, at } = setup(t, { limits: { fileBytes: 100 } })
  put('.gitignore', '.env\n'); put('small.txt', 'small'); put('folder', 'a file'); put('.env', 'SECRET=1')
  const first = await store.before(s1)
  put('.env', 'SECRET=2'); put('small.txt', 'x'.repeat(200)); rmSync(at('folder')); put('folder/.env', 'inside'); put('big.dat', 'y'.repeat(200))
  const { restored, removed, left } = await store.restore(first, s1)
  assert.deepEqual([restored, removed, left.sort()], [[], [], ['folder', 'small.txt']])
  assert.equal(get('.env'), 'SECRET=2'); assert.equal(get('small.txt').length, 200); assert.equal(get('folder/.env'), 'inside'); assert.equal(get('big.dat').length, 200)
})

test('names that differ only in case survive a rewind', async (t) => {
  const { root, store, put, at } = setup(t)
  put('Name.txt', 'v1')
  const first = await store.before(s1)
  renameSync(at('Name.txt'), at('tmp')); renameSync(at('tmp'), at('name.txt')); writeFileSync(at('name.txt'), 'v2')
  await store.restore(first, s1)
  assert.deepEqual(readdirSync(root).filter(n => n !== '.git'), ['Name.txt']); assert.equal(readFileSync(at('Name.txt'), 'utf8'), 'v1')
})

test('a folder replaced by a link is not written through', async (t) => {
  const { dir, store, put, at } = setup(t)
  put('.gitignore', 'data\n!data/\n'); put('data/a.txt', 'a')
  const first = await store.before(s1)
  assert.deepEqual((await store.stat(first.tree, first.tree)), [])
  rmSync(at('data'), { recursive: true }); mkdirSync(join(dir, 'outside')); symlinkSync(join(dir, 'outside'), at('data'))
  const { left } = await store.restore(first, s1)
  assert.deepEqual(readdirSync(join(dir, 'outside')), []); assert.deepEqual(left, ['data/a.txt'])
})

test('history follows a taken-back message, numbering continues, and old copies are dropped', async (t) => {
  const { store, put } = setup(t, { limits: { keep: 3 } })
  put('a.txt', '1'); await store.before({ session: 'old', prompt: 'p1' }); put('a.txt', '2'); await store.before({ session: 'old', prompt: 'p2' })
  assert.equal((await store.before({ session: 'other', prompt: 'x' })).n, 1)
  assert.equal((await store.before({ session: 'child', parent: 'old', prompt: 'p3' })).n, 3)
  assert.deepEqual((await store.history('child', 'old')).map(s => s.prompt), ['p2', 'p3'])
  put('a.txt', '2\n3'); put('b.bin', Buffer.from([0, 1]))
  const [base] = await store.history('child', 'old')
  assert.deepEqual(await store.since(base.tree), [{ path: 'a.txt', added: 2, removed: 1 }, { path: 'b.bin' }])
  assert.match(await store.since(base.tree, 'a.txt'), /^\+3$/m)
})

test('works without Git in the project, and refuses folders that are too broad or too big', async (t) => {
  const { store, put, get } = setup(t, { git: false })
  put('a.txt', '1'); put('node_modules/x.js', 'x')
  const first = await store.before(s1)
  put('a.txt', '2'); put('node_modules/x.js', 'y'); await store.restore(first, s1)
  assert.equal(get('a.txt'), '1'); assert.equal(get('node_modules/x.js'), 'y')
  await assert.rejects(new Snapshots(homedir(), { dshHome: join(tmpdir(), 'never') }).before(s1), /too broad/)
  const many = setup(t, { limits: { files: 2 } }); for (const n of '123') many.put(n, n)
  await assert.rejects(many.store.before(s1), /more than 2 files/)
  await assert.rejects(store.before({ ...s1, isLate: () => true }), /too long/)
  assert.equal((await store.history('s1')).filter(s => s.kind === 'message').length, 1)
})

test('one answer can be taken back and put back, without touching what changed later', async (t) => {
  const { store, put, get, at } = setup(t)
  put('a.txt', '1'); put('b.txt', '1'); put('dir', 'file'); put('mine.txt', '1')
  const start = await store.before({ ...s1, prompt: 'go' })
  assert.equal(await store.answered(start, { ids: ['m0'] }), undefined, 'an answer without changes leaves no note')
  put('a.txt', '2'); put('b.txt', '2'); put('new/c.txt', 'c'); rmSync(at('dir')); put('dir/in.txt', 'x')
  const answer = await store.answered(start, { ids: ['m1'] })
  assert.deepEqual(answer.files.map(f => f[0]).sort(), ['a.txt', 'b.txt', 'dir', 'dir/in.txt', 'new/c.txt'])
  put('b.txt', 'my own edit'); put('mine.txt', 'my own edit')
  const first = await store.turn(answer, true, s1)
  assert.deepEqual([first.restored.sort(), first.removed.sort(), first.left], [['a.txt', 'dir'], ['dir/in.txt', 'new/c.txt'], []])
  assert.equal(get('a.txt'), '1'); assert.equal(get('dir'), 'file'); assert.ok(!existsSync(at('new')))
  assert.equal(get('b.txt'), 'my own edit'); assert.equal(get('mine.txt'), 'my own edit')
  assert.deepEqual(await store.turn(answer, true, s1), { restored: [], removed: [], left: [] }, 'a second time does nothing')
  await store.turn(answer, false, s1)
  assert.equal(get('a.txt'), '2'); assert.equal(get('dir/in.txt'), 'x'); assert.equal(get('new/c.txt'), 'c'); assert.equal(get('b.txt'), 'my own edit')
})
