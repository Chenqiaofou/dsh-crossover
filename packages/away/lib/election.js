/**
 * Lets several packages of this project be installed together. Each feature runs once per DSH: the package with the
 * lowest rank runs it and the others stand by, ready to take over when it is removed or turned off.
 */
const KEY = Symbol.for('dsh-crossover.election.v1')
const table = globalThis[KEY] ??= new WeakMap()

/**
 * @param root - DSH's root context; without one, everything in this process counts as one DSH
 * @param member - { rank, name, change(active) }
 * @returns a function that leaves again
 */
export function join(root = table, feature, member) {
  if (!table.has(root)) table.set(root, new Map())
  const features = table.get(root)
  if (!features.has(feature)) features.set(feature, { members: new Set(), active: undefined })
  const seat = features.get(feature)
  const elect = () => {
    const next = [...seat.members].sort((a, b) => a.rank - b.rank || (a.name < b.name ? -1 : 1))[0]
    if (next === seat.active) return
    const before = seat.active
    seat.active = next
    before?.change(false)
    next?.change(true)
  }
  seat.members.add(member)
  elect()
  return () => { if (seat.members.delete(member)) elect() }
}
