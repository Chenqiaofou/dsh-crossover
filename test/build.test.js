import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { client, EDITIONS } from '../scripts/build.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dirOf = e => join(root, e.dir ?? `packages/${e.name.replace('dsh-crossover-', '')}`)
const js = dir => readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith('.js')).map(f => join(dir, f))

test('every package is complete, current and has its own name', () => {
  assert.equal(new Set(EDITIONS.map(e => e.rank)).size, EDITIONS.length)
  for (const e of EDITIONS) {
    const dir = dirOf(e), manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    assert.equal(manifest.name, e.name)
    assert.equal(readFileSync(join(dir, 'client.js'), 'utf8'), client(e), `${e.name}: run node scripts/build.js`)
    assert.match(readFileSync(join(dir, 'cordis.patch.yml'), 'utf8'), new RegExp(`- id: ${e.name}\n`))
    for (const file of [...manifest.files, './icon.svg', './locale/en.json', './locale/zh.json']) assert.ok(existsSync(join(dir, file)), `${e.name}: ${file}`)
    for (const file of js(join(dir, 'lib'))) {
      const text = readFileSync(file, 'utf8')
      if (!e.dir && !file.endsWith('edition.js')) assert.equal(text, readFileSync(join(root, file.slice(dir.length)), 'utf8'), `${file}: run node scripts/build.js`)
      if (file.endsWith(join('lib', 'index.js'))) continue // loads only the features of its edition
      for (const [, path] of text.matchAll(/from '(\.[^']+)'/g)) assert.ok(existsSync(join(dirname(file), path)), `${file} needs ${path}`)
    }
    for (const f of e.features) assert.ok(existsSync(join(dir, 'lib/features', `${f}.js`)))
  }
})

test('the browser half only adds the buttons of its own features', () => {
  const slotsOf = (e) => {
    const added = []
    const window = { __ModuleLoader__: { load: (module) => { window.module = module } } }
    new Function('window', client(e))(window)
    const plugin = window.module.factory(() => ({ createElement() {}, Fragment: 'f' }))
    const ctx = {
      configForms: { get: () => ({ subscribe() {}, getSnapshot: () => ({}) }) }, locale: { register() {}, bind: () => k => k }, remote: {}, effect: fn => fn(), inject() {},
      slots: { inject: (name, fn) => fn(), register: (options) => { added.push(options.name) } },
    }
    plugin.apply(ctx)
    assert.equal(window.module.id, e.name)
    return added
  }
  const by = Object.fromEntries(EDITIONS.map(e => [e.name, slotsOf(e)]))
  assert.deepEqual(by['dsh-crossover-compact'], ['conversation.composer.dock', 'plugins.bundle.config'])
  assert.deepEqual(by['dsh-crossover-commands'], ['plugins.bundle.config'])
  assert.equal(by['dsh-crossover'].length, 7)
  assert.ok(!by['dsh-crossover-daily'].includes('conversation.chat.user-actions'))
})

test('both languages have the same words', () => {
  const text = readFileSync(join(root, 'client/text.js'), 'utf8')
  const TEXT = new Function(`${text}; return TEXT`)()
  assert.deepEqual(Object.keys(TEXT.zh).sort(), Object.keys(TEXT.en).sort())
  const used = [...readFileSync(join(root, 'client/main.js'), 'utf8').matchAll(/\bt\('([^']+)'/g)].map(m => m[1])
  for (const key of used) assert.ok(TEXT.en[key], key)
})
