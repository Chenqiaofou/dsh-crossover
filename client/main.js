const React = require('react')
const { createElement: h, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } = React

// ---- one owner per feature, also when several packages of this project are installed ----
const registry = window[Symbol.for('dsh-crossover.ui.v1')] ??= { members: new Set(), listeners: new Set(), version: 0 }
const registryChanged = () => { registry.version += 1; for (const listener of registry.listeners) listener() }
const subscribeRegistry = (listener) => { registry.listeners.add(listener); return () => registry.listeners.delete(listener) }
const ownerOf = feature => [...registry.members].filter(m => m.features.includes(feature)).sort((a, b) => a.rank - b.rank || (a.name < b.name ? -1 : 1))[0]

// ---- older DSH versions ----
/** Panels are drawn at the end of the page. DSH before 0.2.3 has no hook for that. */
let bodyPortal
const reactDom = () => { try { return require('react-dom') } catch { return undefined } }
const usePortal = (props) => {
  const own = props.useDocumentPortal?.()
  if (own) return own
  return bodyPortal ??= ({ children }) => reactDom()?.createPortal(children, document.body) ?? children
}

// ---- small parts ----
const K = n => n >= 999_500 ? `${Math.round(n / 100_000) / 10}M` : n >= 1000 ? `${n < 9950 ? Math.round(n / 100) / 10 : Math.round(n / 1000)}K` : String(Math.round(n))
const icon = (size, ...paths) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, ...paths.map((d, i) => h('path', { key: i, d })))
const BackIcon = () => icon(16, 'M2.8 6.2h6.4a3.9 3.9 0 1 1 0 7.8H6.4', 'M5.6 3.2 2.6 6.2l3 3')
const AgainIcon = () => icon(16, 'M13.2 6.2H6.800a3.900 3.900 0 1 0 0 7.800h2.800', 'M10.400 3.200l3 3-3 3')
const FilesIcon = () => icon(15, 'M9.3 1.9H4.6a1.3 1.3 0 0 0-1.3 1.3v9.6a1.3 1.3 0 0 0 1.3 1.3h6.8a1.3 1.3 0 0 0 1.3-1.3V5.3z', 'M8 6v3.6M6.2 7.8h3.6M6.2 11.6h3.6')
const BellIcon = ({ on }) => h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: on ? 'currentColor' : 'none', fillOpacity: on ? 0.18 : 1, stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
  h('path', { d: 'M8 1.9a4.1 4.1 0 0 0-4.1 4.1c0 3.7-1.5 4.9-1.5 4.9h11.2s-1.5-1.2-1.5-4.9A4.1 4.1 0 0 0 8 1.900z' }), h('path', { d: 'M6.700 13.400a1.500 1.500 0 0 0 2.600 0', fill: 'none' }))
const ReplyIcon = () => icon(16, 'M2.300 4.200a1.700 1.700 0 0 1 1.700-1.700h8a1.700 1.700 0 0 1 1.700 1.700v5.200a1.700 1.700 0 0 1-1.700 1.700H7.200l-3 2.600v-2.600H4a1.700 1.700 0 0 1-1.700-1.700z', 'M5.200 5.600h5.600M5.200 8.100h3.400')

const Switch = ({ on, label, onChange }) => h('button', { type: 'button', role: 'switch', className: 'dcx-switch', 'aria-checked': Boolean(on), 'aria-label': label, onClick: () => onChange(!on) }, h('i'))
const Segments = ({ label, value, options, onChange }) => h('div', { className: 'dcx-seg', role: 'radiogroup', 'aria-label': label },
  options.map(([id, text]) => h('button', { key: id, type: 'button', role: 'radio', 'aria-checked': id === value, onClick: () => onChange(id) }, text)))

/** A button with a panel that opens next to it. Escape or a click elsewhere closes it. */
function Popover({ className, label, face, place = 'up', Portal, expanded, children }) {
  const [open, setOpen] = useState(false)
  const button = useRef(null), panel = useRef(null)
  const anchor = `--dcx-${useId().replace(/[^\w-]/g, '')}`
  const close = useCallback(() => setOpen(false), [])
  useEffect(() => {
    if (!open) return undefined
    const page = button.current?.ownerDocument ?? document
    const outside = (e) => { if (!button.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus() } }
    page.addEventListener('pointerdown', outside, true)
    page.addEventListener('keydown', key, true)
    return () => { page.removeEventListener('pointerdown', outside, true); page.removeEventListener('keydown', key, true) }
  }, [open])
  useEffect(() => { expanded?.(open) }, [open])
  return h(React.Fragment, null,
    h('style', { href: 'dsh-crossover', precedence: 'medium' }, CSS),
    h('button', { ref: button, type: 'button', className, title: label, 'aria-label': label, 'aria-haspopup': 'dialog', 'aria-expanded': open, style: { anchorName: anchor }, onClick: () => setOpen(!open) }, face),
    open && h(Portal, null, h('div', { ref: panel, role: 'dialog', 'aria-label': label, className: `dcx-panel dcx-${place}`, style: { positionAnchor: anchor } }, typeof children === 'function' ? children(close) : children)))
}

// ---- auto-compact ----
const STOPS = [32, 48, 64, 96, 128, 160, 200, 256, 320, 400, 500, 640, 800, 1000, 1500].map(k => k * 1000)
/** DSH compacts by itself at 80% of what the model takes, so a higher setting has no effect. */
const ownLimit = contextWindow => Math.floor(contextWindow * 0.8)
/** Where a value lies on the slider, whose steps are not even. */
const position = (value, stops) => {
  const i = stops.findIndex(s => s >= value)
  if (i === 0) return 0
  if (i < 0) return 100
  return (i - 1 + (value - stops[i - 1]) / (stops[i] - stops[i - 1])) / (stops.length - 1) * 100
}

function CompactPanel({ t, values, set, used, contextWindow, running, compactNow, close }) {
  const own = ownLimit(contextWindow)
  const stops = [...STOPS.filter(s => s < own), own]
  const [at, setAt] = useState(Math.min(values.compactAt, own))
  const [typed, setTyped] = useState(), timer = useRef()
  useEffect(() => { setAt(Math.min(values.compactAt, own)) }, [values.compactAt, own])
  // Saved a moment after the last change, not on every pixel.
  const choose = (value) => { setAt(value); clearTimeout(timer.current); timer.current = setTimeout(() => set('compactAt', Math.round(value)), 250) }
  const finish = () => { const n = Number(typed); if (typed !== undefined && n > 0) choose(Math.max(16_000, Math.min(own, n * 1000))); setTyped(undefined) }
  const index = stops.reduce((best, s, i) => Math.abs(s - at) < Math.abs(stops[best] - at) ? i : best, 0)
  return h(React.Fragment, null,
    h('div', { className: 'dcx-title' }, t('compact.title'), h(Switch, { on: values.compact, label: t('compact.title'), onChange: v => set('compact', v) })),
    !values.compact ? h('div', { className: 'dcx-note', style: { marginTop: 8 } }, t('compact.off', { limit: K(own) })) : h(React.Fragment, null,
      h('div', { className: 'dcx-note', style: { marginTop: 8 } }, t('compact.note')),
      h('div', { className: 'dcx-big' }, t('compact.at'),
        h('input', { type: 'number', min: 16, 'aria-label': t('compact.at'), value: typed ?? Math.round(at / 1000), onChange: e => setTyped(e.target.value), onBlur: finish, onKeyDown: (e) => { if (e.key === 'Enter') finish() } }),
        t('compact.unit')),
      h('input', { type: 'range', className: 'dcx-range', 'aria-label': t('compact.at'), 'aria-valuetext': K(at), min: 0, max: stops.length - 1, step: 1, value: index, style: { '--used': `${used === undefined ? 0 : position(used, stops)}%` }, onChange: e => choose(stops[Number(e.target.value)]) })),
    h('div', { className: 'dcx-row' }, h('span', { className: 'dcx-note' }, running ? t('compact.busy') : used === undefined ? '' : t('compact.used', { used: K(used) })),
      h('button', { type: 'button', className: 'dcx-btn', disabled: running || !(used > 0), onClick: () => { close(); compactNow() } }, t('compact.now'))))
}

function CompactPill(props) {
  const { t, values, useProjection, useSession, sessionId, run } = props
  const pressure = useProjection('contextPressure'), running = useSession(s => s.running), Portal = usePortal(props)
  const contextWindow = pressure?.contextWindow, used = pressure?.projectedTokens ?? pressure?.pressureTokens
  // Like DSH's own meter: nothing to say before the model's size is known.
  if (!contextWindow) return null
  const own = ownLimit(contextWindow), limit = values.compact ? Math.min(values.compactAt || own, own) : own
  const share = Math.min(1, (used ?? 0) / limit), text = `${K(used ?? 0)} / ${K(limit)}`
  return h(Popover, { className: `dcx-pill${share > 0.85 ? ' dcx-near' : ''}`, label: t('compact.label', { limit: K(limit), used: K(used ?? 0) }), Portal,
    face: h(React.Fragment, null, h('span', { className: 'dcx-bar' }, h('i', { style: { width: `${Math.max(share * 100, share > 0 ? 6 : 0)}%` } })), text) },
  close => h(CompactPanel, { ...props, used, contextWindow, running, close, compactNow: () => run(sessionId, '/compact') }))
}

// ---- files ----
const ROUTE = 'api/dsh-crossover/files'
const EMPTY = { files: [], total: 0, added: 0, removed: 0, messages: new Set(), answers: {}, undo: false }
/** What the host knows about the files of one conversation, shared by the header button and every message. */
class Files {
  constructor(session) { this.session = session; this.value = EMPTY; this.listeners = new Set() }
  subscribe = (listener) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  get = () => this.value
  async ask(action, message, more) {
    try {
      const response = await fetch(ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, session: this.session, ...message ? { message } : {}, ...more }) })
      return await response.json()
    } catch (error) { return { problem: String(error?.message ?? error) } }
  }
  load() {
    // Many messages ask at once; one request answers all of them.
    return this.loading ??= new Promise(done => setTimeout(done, 60)).then(() => { this.loading = undefined; return this.ask('status') }).then((value) => {
      if (!Array.isArray(value.messages)) return
      this.value = { ...EMPTY, ...value, messages: new Set(value.messages) }
      for (const listener of this.listeners) listener()
    })
  }
}
const fileStores = new Map()
const filesOf = (session) => { if (!fileStores.has(session)) fileStores.set(session, new Files(session)); return fileStores.get(session) }

function useFiles(session, running) {
  const store = filesOf(session)
  const value = useSyncExternalStore(store.subscribe, store.get)
  return [store, value]
}
const FileList = ({ files, total, t, end }) => h('ul', { className: 'dcx-files' }, files.slice(0, 60).map(f => h('li', { key: f.path, title: f.path }, h('span', null, `\u200e${f.path}`), end(f))),
  total > 60 && h('li', { className: 'dcx-note' }, t('files.more', { count: total - 60 })))

function FilesButton(props) {
  const { t, sessionId, useSession } = props
  const running = useSession(s => s.running), Portal = usePortal(props)
  // Going back with /rewind leaves a note for the agent, which is the only sign of it here.
  const notes = props.useProjection?.('inbox')
  const [store, value] = useFiles(sessionId)
  const [problem, setProblem] = useState()
  useEffect(() => {
    void store.load()
    if (!running) return undefined
    // The copy for a new message is taken just after it is sent.
    const timer = setTimeout(() => { void store.load() }, 2500)
    return () => clearTimeout(timer)
  }, [store, running, running ? undefined : notes])
  if (!value.total && !value.undo) return null
  const undo = async () => { const r = await store.ask('undo'); setProblem(r.problem); await store.load() }
  return h(Popover, { className: 'dcx-icon dcx-head dcx-wide', place: 'below', Portal, label: t('files.label', { count: value.total }), expanded: (open) => { if (open) void store.load(); else setProblem(undefined) },
    face: h(React.Fragment, null, h(FilesIcon), value.total > 0 && value.total, value.added > 0 && h('span', { className: 'dcx-add' }, `+${K(value.added)}`), value.removed > 0 && h('span', { className: 'dcx-del' }, `−${K(value.removed)}`)) },
  h('div', { className: 'dcx-title' }, t('files.title')),
  !value.total && h('div', { className: 'dcx-note', style: { marginTop: 8 } }, t('files.none')),
  h(FileList, { files: value.files, total: value.total, t, end: f => f.added === undefined ? h('span', { className: 'dcx-note' }, t('files.binary')) : h(React.Fragment, null, f.added > 0 && h('span', { className: 'dcx-add' }, `+${f.added}`), f.removed > 0 && h('span', { className: 'dcx-del' }, `−${f.removed}`)) }),
  problem && h('div', { className: 'dcx-note' }, problem),
  value.undo && h('button', { type: 'button', className: 'dcx-btn dcx-full', disabled: running, onClick: undo }, t('files.undo')))
}

function BackPanel({ t, store, messageId }) {
  const [plan, setPlan] = useState(), [done, setDone] = useState(), [busy, setBusy] = useState(false)
  useEffect(() => { let live = true; void store.ask('preview', messageId).then((p) => { if (live) setPlan(p) }); return () => { live = false } }, [store, messageId])
  const act = async (action) => { setBusy(true); const r = await store.ask(action, action === 'rewind' ? messageId : undefined); setDone(action === 'undo' && !r.problem ? undefined : r); if (action === 'undo') setPlan(await store.ask('preview', messageId)); setBusy(false); await store.load() }
  const note = text => h('div', { className: 'dcx-note', style: { marginTop: 8 } }, text)
  return h(React.Fragment, null, h('div', { className: 'dcx-title' }, t('back.title')),
    done ? h(React.Fragment, null, note(done.problem ?? t('back.done')), done.left?.length > 0 && note(t('answer.left', { count: done.left.length })), !done.problem && h('button', { type: 'button', className: 'dcx-btn dcx-full', disabled: busy, onClick: () => act('undo') }, t('back.undo')))
      : !plan ? note(t('back.loading')) : plan.problem ? note(plan.problem) : !plan.total ? note(t('back.none'))
        : h(React.Fragment, null,
          h(FileList, { files: plan.files, total: plan.total, t, end: f => h('span', { className: f.change === 'gone' ? 'dcx-del' : f.change === 'back' ? 'dcx-add' : 'dcx-note' }, t(`back.${f.change}`)) }),
          note(t('back.note')),
          h('button', { type: 'button', className: 'dcx-btn dcx-main dcx-full', disabled: busy, onClick: () => act('rewind') }, t('back.do', { count: plan.total }))))
}
function BackButton(props) {
  const { t, sessionId, messageId, useSession } = props
  const [store, value] = useFiles(sessionId), running = useSession(s => s.running), Portal = usePortal(props)
  // Only where there is something to go back to, and not while files are still changing.
  if (running || !value.messages.has(messageId)) return null
  return h(Popover, { className: 'dcx-icon', label: t('back.label'), Portal, face: h(BackIcon) }, h(BackPanel, { t, store, messageId }))
}

/** DSH's card with the changed files of this answer. It comes a moment later, and not at all when the user turned it off. */
function useCard(spot) {
  const [card, setCard] = useState(null)
  useEffect(() => {
    const tail = spot.current?.closest('[data-turn-tail]')
    if (!tail) return undefined
    const look = () => setCard(tail.querySelector('[data-changed-files]'))
    look()
    const watcher = new MutationObserver(look)
    watcher.observe(tail, { childList: true, subtree: true })
    return () => watcher.disconnect()
  }, [])
  return card
}
/** DSH shows the changes of a file while the mouse rests on it, right over the button. The button stays on top until the mouse has left both. */
function useAbove(card) {
  const [above, setAbove] = useState(false)
  useEffect(() => {
    if (!card) return undefined
    const enter = () => setAbove(true)
    card.addEventListener('pointerenter', enter)
    return () => card.removeEventListener('pointerenter', enter)
  }, [card])
  useEffect(() => {
    if (!above) return undefined
    const look = ({ target }) => { if (!card?.contains(target) && !target.closest?.('[class*="_preview"]')) setAbove(false) }
    document.addEventListener('pointerover', look, true)
    return () => document.removeEventListener('pointerover', look, true)
  }, [above, card])
  return above
}
/** One click takes back what an answer did to the files, another one puts it back. It sits in the card next to the line counts. */
function AnswerButton(props) {
  const { t, sessionId, messageId, useSession } = props
  const [store, value] = useFiles(sessionId), running = useSession(s => s.running)
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState()
  const spot = useRef(null), card = useCard(spot), above = useAbove(card), mark = h('span', { ref: spot, hidden: true })
  useEffect(() => { if (!problem) return undefined; const timer = setTimeout(() => setProblem(undefined), 6000); return () => clearTimeout(timer) }, [problem])
  const answer = value.answers[messageId]
  // Nothing to say when no file changed, or when all of them were changed again later.
  if (!answer || !(answer.undo || answer.redo)) return mark
  const back = answer.undo > 0
  const act = async () => {
    setBusy(true)
    const r = await store.ask('answer', messageId, { back })
    setProblem(r.problem ?? (r.left?.length ? t('answer.left', { count: r.left.length }) : undefined))
    await store.load()
    setBusy(false)
  }
  const names = answer.names.join('\n') + (answer.total > answer.names.length ? `\n${t('files.more', { count: answer.total - answer.names.length })}` : '')
  const label = !back ? t('answer.redo') : answer.undo < answer.total ? t('answer.some', { count: answer.undo }) : t('answer.undo')
  const dom = card && reactDom()
  if (dom) {
    return h(React.Fragment, null, mark, h('style', { href: 'dsh-crossover', precedence: 'medium' }, CSS),
      dom.createPortal(h('div', { className: 'dcx-undo', 'data-undone': !back || undefined, 'data-above': above || undefined },
        (problem || !back) && h('span', { className: 'dcx-note', role: 'status' }, problem ?? t('answer.undone')),
        h('button', { type: 'button', disabled: busy || running, title: names, onClick: act }, h(back ? BackIcon : AgainIcon), label)), card))
  }
  return h(React.Fragment, null, mark,
    h('style', { href: 'dsh-crossover', precedence: 'medium' }, CSS),
    h('button', { type: 'button', className: 'dcx-answer', disabled: busy || running, title: names, onClick: act },
      h(back ? BackIcon : AgainIcon), h('span', null, back ? t('answer.changed', { count: answer.total }) : t('answer.undone')),
      h('b', null, label)),
    problem && h('span', { className: 'dcx-note', role: 'status' }, problem))
}

// ---- while you are away ----
const LONG = 10_000
const permission = () => typeof Notification === 'function' ? Notification.permission : 'denied'
/** Switches notifications on or off, and asks the browser the first time. */
const setNotify = async (set, on) => { if (on && permission() === 'default') await Notification.requestPermission(); set('notify', on) }
/** Only there while an answer takes long, which is when somebody wants to leave. */
function AwayButton({ t, values, set, useSession }) {
  const running = useSession(s => s.running), [long, setLong] = useState(false)
  useEffect(() => { if (!running) { setLong(false); return undefined } const timer = setTimeout(() => setLong(true), LONG); return () => clearTimeout(timer) }, [running])
  if (!long || permission() === 'denied') return null
  const on = values.notify && permission() === 'granted'
  return h(React.Fragment, null, h('style', { href: 'dsh-crossover', precedence: 'medium' }, CSS),
    h('button', { type: 'button', className: 'dcx-icon dcx-head dcx-wide', 'aria-pressed': on, title: t(on ? 'away.on' : 'away.off'), 'aria-label': t(on ? 'away.on' : 'away.off'), onClick: () => void setNotify(set, !on) }, h(BellIcon, { on }), t(on ? 'away.will' : 'away.call')))
}

/** Tells the user when a conversation finishes or waits for them, unless they are looking at DSH. */
function watch(ctx, member, t) {
  const before = new Map()
  const say = (id, what) => {
    const values = member.form.getSnapshot().value
    if (ownerOf('away') !== member || !values?.notify || permission() !== 'granted' || document.hasFocus()) return
    const row = ctx.sessions.list.getSnapshot().byId[id]
    if (!row || row.parentId || row.origin === 'subagent') return
    const note = new Notification(row.displayTitle || 'DSH', { body: t(what), tag: `dsh-crossover-${id}`, silent: !values.sound })
    note.onclick = () => { window.focus(); ctx.get?.('uiWorkspace')?.openSession?.(id); note.close() }
  }
  const look = () => {
    for (const [id, now] of ctx.uiSession.sessionStatus.getSnapshot()) {
      const old = before.get(id)
      before.set(id, { running: now.running, asking: Boolean(now.pendingInteraction) })
      if (!old) continue
      if (!old.asking && now.pendingInteraction) say(id, 'away.ask')
      // The outcome can arrive a moment after the running state.
      else if (old.running && now.running === false && !now.pendingInteraction) setTimeout(() => say(id, ctx.uiSession.sessionStatus.getSnapshot().get(id)?.completionFailed ? 'away.failed' : 'away.done'), 400)
    }
  }
  look()
  return ctx.uiSession.sessionStatus.subscribe(look)
}

// ---- replies ----
function ReplyButton(props) {
  const { t, values, set } = props, Portal = usePortal(props)
  const chosen = [values.language !== 'auto' && (['zh', 'en'].includes(values.language) ? t(`reply.${values.language}`) : values.language), values.length !== 'normal' && t(`reply.${values.length}`)].filter(Boolean)
  const part = (key, options) => h('div', { className: 'dcx-stack' }, h('div', { className: 'dcx-note' }, t(`reply.${key}`)), h(Segments, { label: t(`reply.${key}`), value: values[key], options: options.map(o => [o, t(`reply.${o}`)]), onChange: v => set(key, v) }))
  return h(Popover, { className: 'dcx-chip', label: [t('reply.label'), ...chosen].join(' · '), Portal, face: h(React.Fragment, null, h(ReplyIcon), chosen.join(' · ')) },
    h('div', { className: 'dcx-title' }, t('reply.label')), part('language', ['auto', 'zh', 'en']), part('length', ['short', 'normal', 'detailed']))
}

// ---- settings page ----
/** One row per thing somebody might not want. Everything else works without being set. */
const TOGETHER = ['commands', 'rules', 'skills']
const SETTINGS = { compact: [['compact']], rewind: [['rewind']], away: [['notify'], ['sound', 'notify'], ['awake']], reply: [['reply']], writing: [['writing']], session: [['session']], commands: [['commands']] }
function SettingsPage({ t, values, set }) {
  const rows = EDITION.features.flatMap(f => SETTINGS[f]).filter(([key, needs]) => typeof values[key] === 'boolean' && (!needs || values[needs]))
  const note = key => key === 'notify' && values.notify && permission() === 'denied' ? 'away.blocked' : `set.${key}.note`
  return h(React.Fragment, null, h('style', { href: 'dsh-crossover', precedence: 'medium' }, CSS),
    h('div', { className: 'dcx-list' }, rows.map(([key]) => h('div', { key }, h('span', null, h('b', null, t(`set.${key}`)), h('span', { className: 'dcx-note' }, t(note(key)))),
      h(Switch, { on: values[key], label: t(`set.${key}`), onChange: v => key === 'notify' ? void setNotify(set, v) : (key === 'commands' ? TOGETHER : [key]).forEach(k => set(k, v)) })))))
}

return {
  inject: ['slots', 'locale', 'configForms', 'remote', 'remote.commands'],
  apply(ctx) {
    const ns = EDITION.name, form = ctx.configForms.get(ns)
    const member = { ...EDITION, form }
    ctx.effect(() => ctx.locale.register(ns, TEXT), `${ns} text`)
    ctx.effect(() => { registry.members.add(member); registryChanged(); return () => { registry.members.delete(member); registryChanged() } }, `${ns} buttons`)
    const subscribe = listener => form.subscribe(listener), snapshot = () => form.getSnapshot()
    /** Every installed package that has this setting gets it, so nothing changes when another one takes over. */
    const set = (key, value) => { for (const m of registry.members) if (key in (m.form.getSnapshot().value ?? {})) void m.form.set(key, value) }
    const run = (session, line) => { void ctx.remote.commands.execute(session, line, []) }

    /** Shows a feature only while its setting is on and this package is the one in charge of it. */
    const gate = (feature, Component, shown = () => true) => function CrossoverGate(props) {
      useSyncExternalStore(subscribeRegistry, () => registry.version)
      const { value } = useSyncExternalStore(subscribe, snapshot)
      if (!value || (feature && ownerOf(feature) !== member) || !shown(value)) return null
      return h(Component, { ...props, values: value, set, run })
    }
    const chinese = () => String(ctx.locale.getLocale?.()?.active ?? navigator.language).toLowerCase().startsWith('zh')
    /** Once per start: take over what was set in a package that was there before, and tell the host which language to use. */
    ctx.effect(() => {
      let ready = false
      const language = () => { const { value } = form.getSnapshot(); if (value && (value.ui === 'zh') !== chinese()) void form.set('ui', chinese() ? 'zh' : 'en') }
      const start = () => {
        const { value } = form.getSnapshot()
        if (ready || !value) return
        ready = true
        language()
        for (const other of registry.members) {
          const theirs = other !== member && other.form.getSnapshot().value
          if (theirs) for (const [key, usual] of Object.entries(EDITION.defaults)) if (key in theirs && value[key] === usual && theirs[key] !== usual) void form.set(key, theirs[key])
        }
      }
      const off = [form.subscribe(start), ctx.locale.subscribe?.(() => { if (ready) language() })]
      start()
      return () => { for (const go of off) go?.() }
    }, `${ns} start`)
    const add = (slot, options, component, at = ctx) => at.slots.inject(slot, () => at.slots.register({ name: slot, locale: ns, ...options }, component))
    const has = feature => EDITION.features.includes(feature), id = feature => `${ns}-${feature}`

    if (has('compact')) add('conversation.composer.dock', { id: id('compact'), order: 90 }, gate('compact', CompactPill))
    if (has('reply')) add('conversation.input.left', { id: id('reply'), order: 90 }, gate('reply', ReplyButton, v => v.reply))
    if (has('rewind')) {
      add('conversation.session.header.utilities', { id: id('files'), order: -20 }, gate('rewind', FilesButton, v => v.rewind))
      add('conversation.chat.assistant-actions', { id: id('answer'), order: 90 }, gate('rewind', AnswerButton, v => v.rewind))
      add('conversation.chat.user-actions', { id: id('back'), order: 90 }, gate('rewind', BackButton, v => v.rewind))
    }
    if (has('away')) {
      const t = ctx.locale.bind(ns)
      // DSH before 0.2.3 does not say when a conversation is done, so there the button would promise too much.
      ctx.inject(['slots', 'sessions', 'uiSession', 'uiSession.sessionStatus'], (scoped) => {
        scoped.effect(() => watch(scoped, member, t), `${ns} notifications`)
        add('conversation.session.header.utilities', { id: id('away'), order: -10 }, gate('away', AwayButton), scoped)
      })
    }
    add('plugins.bundle.config', { key: ns }, gate(undefined, SettingsPage))
  },
}
