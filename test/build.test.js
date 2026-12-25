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
  const slotsOf = (e, old = false) => {
    const added = []
    const window = { __ModuleLoader__: { load: (module) => { window.module = module } } }
    new Function('window', client(e))(window)
    const plugin = window.module.factory(() => ({ createElement() {}, Fragment: 'f' }))
    const ctx = {
      configForms: { get: () => ({ subscribe() {}, getSnapshot: () => ({}) }) }, locale: { register() {}, bind: () => k => k }, remote: {}, effect: (fn, what) => { if (!what.endsWith('notifications')) fn() },
      inject(names, fn) { if (!old || !names.includes('uiSession.sessionStatus')) fn(ctx) },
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
  const before = slotsOf(EDITIONS[0], true)
  assert.equal(before.length, 6, 'a DSH that cannot say when it is done gets no button that promises to'); assert.ok(before.includes('conversation.chat.assistant-actions'))
  assert.ok(!by['dsh-crossover-daily'].includes('conversation.chat.user-actions'))
})

test('both languages have the same words', () => {
  const text = readFileSync(join(root, 'client/text.js'), 'utf8')
  const TEXT = new Function(`${text}; return TEXT`)()
  assert.deepEqual(Object.keys(TEXT.zh).sort(), Object.keys(TEXT.en).sort())
  const used = [...readFileSync(join(root, 'client/main.js'), 'utf8').matchAll(/\bt\('([^']+)'/g)].map(m => m[1])
  for (const key of used) assert.ok(TEXT.en[key], key)
})

/** The buttons with just enough of React to draw one of them again and again. `answer` is what the host says about the files. */
function screen(answer = {}) {
  const slots = {}, asked = [], all = {}, spot = {}
  let at = 0, late = [], hooks
  const slot = make => hooks[at++] ??= make(), changed = (a, b) => !a || a.length !== b.length || a.some((d, n) => d !== b[n])
  const React = { Fragment: 'f', createElement: (type, props, ...children) => { if (props?.ref) props.ref.current = spot; return { type, props: { ...props, children } } },
    useState: (v) => { const me = slot(() => ({ v })); return [me.v, (next) => { me.v = next }] }, useRef: v => slot(() => ({ current: v })), useId: () => 'x', useCallback: f => f, useSyncExternalStore: (_, get) => get(),
    useEffect: (run, deps) => { const me = slot(() => ({})); if (changed(me.deps, deps)) late.push(() => { me.stop?.(); me.deps = deps; me.stop = run() }) } }
  const window = { __ModuleLoader__: { load: (module) => { window.module = module } } }
  const page = new EventTarget(), dom = { createPortal: node => node }
  new Function('window', 'fetch', 'document', 'MutationObserver', client(EDITIONS[0]))(window, async (_, { body }) => { asked.push(JSON.parse(body).action); return { json: async () => ({ messages: [], files: [], total: 0, answers: {}, ...answer }) } }, page, class { observe() {} disconnect() {} })
  const form = { subscribe() {}, getSnapshot: () => ({ value: { rewind: true } }) }
  window.module.factory(name => name === 'react-dom' ? dom : React).apply({ configForms: { get: () => form }, locale: { register() {}, bind: () => k => k, getLocale: () => ({ active: 'en' }) }, remote: {}, effect: fn => fn(), inject() {}, slots: { inject: (_, fn) => fn(), register: (options, component) => { slots[options.id] = component } } })
  const draw = async (id, props) => { at = 0; late = []; hooks = all[id] ??= []; const gate = slots[id]({ sessionId: 's', t: k => k, ...props }), shown = gate.type(gate.props); late.forEach(run => run()); await new Promise(done => setTimeout(done, 90)); return shown }
  return { slots, asked, spot, page, draw, close: () => Object.values(all).flat().forEach(h => h.stop?.()) }
}

test('the list of changed files is asked for again after /rewind, which only leaves a note for the agent', async () => {
  const { asked, draw: show, close } = screen()
  const draw = (running, inbox) => show('dsh-crossover-files', { useSession: pick => pick({ running }), useProjection: key => key === 'inbox' ? inbox : undefined })
  const none = [], note = ['note']
  await draw(false, none); assert.equal(asked.length, 1); await draw(false, none); assert.equal(asked.length, 1, 'nothing happened')
  await draw(false, note); assert.equal(asked.length, 2, 'after /rewind')
  await draw(true, note); const busy = asked.length; await draw(true, ['a', 'b']); assert.equal(asked.length, busy, 'not at every step while the agent works')
  close()
})

test('the undo button stays above the preview DSH opens over it, and only as long as the mouse is there', async () => {
  const { spot, page, draw, slots, close } = screen({ answers: { m: { undo: 1, redo: 0, total: 1, names: ['a.js'] } } })
  const row = {}, preview = { closest: q => q === '[class*="_preview"]' ? {} : null }, dialog = { closest: () => null }
  const card = Object.assign(new EventTarget(), { contains: e => e === row })
  spot.closest = () => ({ querySelector: () => card })
  const id = Object.keys(slots).find(k => k.endsWith('-answer')), over = target => page.dispatchEvent(Object.defineProperty(new Event('pointerover'), 'target', { value: target }))
  const useSession = pick => pick({ running: false })
  const above = async () => { let shown; for (let i = 0; i < 3; i++) shown = JSON.stringify(await draw(id, { messageId: 'm', useSession })); assert.match(shown, /"dcx-undo"/); return shown.includes('"data-above":true') }
  await draw('dsh-crossover-files', { useSession }) // asks what changed
  assert.equal(await above(), false)
  card.dispatchEvent(new Event('pointerenter')); assert.equal(await above(), true, 'on the card')
  over(row); over(preview); assert.equal(await above(), true, 'on the way through the preview')
  over(dialog); assert.equal(await above(), false, 'must not show through a dialog')
  close()
})
