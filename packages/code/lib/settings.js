/** Settings of every feature. A package only offers the ones its own features use. */
import { edition } from './edition.js'

export const DEFAULTS = {
  compact: { compact: true, compactAt: 200_000, compactKeep: 20_000, relayGuard: true },
  commands: { commands: true, rules: true, skills: true, shell: true, bundled: true },
  rewind: { rewind: true },
  reply: { reply: true, language: 'auto', length: 'normal' },
  writing: { writing: true },
  session: { session: true, dollar: 0 },
  away: { notify: true, sound: false, awake: false },
}
export const LENGTHS = ['short', 'normal', 'detailed']
const defaults = Object.assign({ ui: '' }, ...edition.features.map(f => DEFAULTS[f]))

async function schema() {
  let z
  // Part of DSH. Without it (in the unit tests) the settings are simply not checked.
  try { z = (await import('@deepseek-ai/schemastery')).default } catch { return undefined }
  const number = { compactAt: () => z.natural(), compactKeep: () => z.natural(), dollar: () => z.number() }
  const fields = {}
  for (const [key, value] of Object.entries(defaults)) {
    const type = number[key]?.() ?? (key === 'length' ? z.union(LENGTHS) : typeof value === 'boolean' ? z.boolean() : z.string())
    const field = type.default(value)
    // Without live settings the buttons stay away and the values are read from the configuration file.
    fields[key] = field.volatile?.() ?? field
  }
  // Changing these restarts the plugin, which is fine: they are edited by hand.
  if (edition.features.includes('commands')) { fields.tools = z.array(z.string()); fields.allow = z.array(z.string()) }
  // Your own prices: { model: [currency, input, output, cache read, cache write] }, per million tokens.
  if (edition.features.includes('session') && z.dict) fields.prices = z.dict(z.array(z.any()))
  return z.object(fields)
}
export const Config = await schema()

/** Live values: a change made in the app counts from the next read. */
export function reader(config = {}) {
  return (key) => {
    const value = config[key], now = value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
    return now ?? defaults[key]
  }
}
