/**
 * dsh-crossover: comforts from other AI tools for DeepSeek Harness.
 * This file only decides which features run. Their code is loaded when they are first needed.
 */
import { edition } from './edition.js'
import { join } from './election.js'
import { Registrar } from './registrar.js'
import { Config, reader } from './settings.js'

export const name = edition.name
export const inject = ['commands', 'agents']
export { Config }

/** Which settings turn each feature on; one is enough. */
const FEATURES = {
  compact: { load: () => import('./features/compact.js'), on: ['compact', 'relayGuard'] },
  commands: { load: () => import('./features/commands.js'), on: ['commands', 'rules', 'skills'] },
  writing: { load: () => import('./features/writing.js'), on: ['writing'] },
  session: { load: () => import('./features/session.js'), on: ['session'] },
  rewind: { load: () => import('./features/rewind.js'), on: ['rewind'] },
  reply: { load: () => import('./features/reply.js'), on: ['reply'] },
  away: { load: () => import('./features/away.js'), on: ['awake'] },
}

export function apply(ctx, config = {}) {
  const get = reader(config)
  const warn = text => ctx.logger?.warn?.(`[${name}] ${text}`)
  let registrar
  /** What the user reads follows the language of the app, which the browser half reports. */
  const l = (en, zh) => get('ui') === 'zh' ? zh : en
  /** What /doctor asks every running feature: agent -> [{ ok, text }]; ok is undefined for a plain fact. */
  const checks = new Set()
  const env = { get, warn, l, config, name, checks, get registrar() { return registrar ??= new Registrar(ctx, warn, l) } }

  const seats = edition.features.map((id) => {
    const feature = FEATURES[id]
    let elected = false, fiber, busy = Promise.resolve()
    const sync = () => {
      busy = busy.then(async () => {
        const wanted = elected && feature.on.some(key => get(key) === true)
        if (wanted && !fiber) {
          const { start, needs = [] } = await feature.load()
          // A service this DSH version lacks only keeps this one feature off.
          fiber = ctx.inject(needs, (scoped) => { try { return start(scoped, env) } catch (error) { env.warn(`${id} is off: ${error?.message ?? error}`) } })
        } else if (!wanted && fiber) {
          const old = fiber
          fiber = undefined
          await old.dispose()
        }
      }).catch(error => warn(`${id} could not be ${fiber ? 'stopped' : 'started'}: ${error?.message ?? error}`))
      return busy
    }
    return { id, sync, change: (active) => { elected = active; void sync() } }
  })

  ctx.effect(() => {
    const leave = seats.map(seat => join(ctx[Symbol.for('cordis.root')], seat.id, { rank: edition.rank, name, change: seat.change }))
    return () => { for (const go of leave) go() }
  }, `${name} features`)
  ctx.on('loader/volatile-update', () => { for (const seat of seats) void seat.sync(); registrar?.soon() })
}
