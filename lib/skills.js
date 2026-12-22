/** Offers other tools' skill folders to DSH. DSH's own skills always win a shared name. */
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { stampOf } from './files.js'
import { parseFrontmatter } from './template.js'
import { enabledTools, homes, projectRoot, samePath, TOOLS } from './tools.js'

// Lower ranks win in DSH; its own folders and bundled skills use smaller numbers.
const RANK = 10_000
const PROVIDER = 'crossover'

export function skillFiles(cwd, { h = homes(), tools } = {}) {
  const roots = [], root = cwd ? projectRoot(cwd) : undefined
  const ids = enabledTools(tools)
  if (root && !samePath(root, h.home)) for (const id of ids) for (const path of TOOLS[id].skills ?? []) roots.push({ tool: id, scope: 'project', path: join(root, path) })
  for (const id of ids) for (const path of TOOLS[id].userSkills?.(h) ?? []) roots.push({ tool: id, scope: 'user', path })
  const files = [], real = new Set()
  roots.forEach((folder, index) => {
    let names
    try { names = readdirSync(folder.path).filter(n => !n.startsWith('.')).sort() } catch { return }
    for (const dir of names) {
      const path = join(folder.path, dir, 'SKILL.md'), stamp = stampOf(path)
      if (!stamp) continue
      const target = realpathSync(path)
      if (real.has(target)) continue
      real.add(target)
      files.push({ ...folder, dir, path, stamp, rank: RANK + index })
    }
  })
  return files
}

const off = v => /^(?:false|no|off|0)$/i.test(String(v ?? '')), on = v => /^(?:true|yes|on|1)$/i.test(String(v ?? ''))

export function loadSkill(file) {
  const { meta, body } = parseFrontmatter(readFileSync(file.path, 'utf8'))
  const name = String(meta.name ?? file.dir).trim().toLowerCase()
  const line = v => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
  const description = line(meta.description) || line(body.split('\n').map(l => l.replace(/^#+\s*/, '').trim()).find(Boolean))
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || !description) return undefined
  const whenToUse = line(meta.when_to_use ?? meta.whenToUse)
  return {
    name, description, ...whenToUse ? { whenToUse } : {},
    invocation: { modelInvocable: !on(meta['disable-model-invocation']), userInvocable: !off(meta['user-invocable']) },
    source: `${file.scope}-${file.tool}`, provider: PROVIDER, path: file.path,
    resourceBase: { kind: 'directory', path: dirname(file.path) },
    content: body.trim().replaceAll('${CLAUDE_SKILL_DIR}', dirname(file.path)),
  }
}

/** @returns provider factory for ctx.skills.registerProvider plus a poll that reports changed folders */
export function skillProvider(options, warn) {
  const watched = new Map()
  const files = cwd => options.enabled?.() === false ? [] : skillFiles(cwd || undefined, options)
  const signature = cwd => files(cwd).map(f => `${f.path}|${f.stamp}`).join('\n')
  let control
  return {
    create(given) {
      control = given
      return {
        name: PROVIDER,
        list: async ({ cwd, host }) => {
          if (host !== undefined) return []
          watched.set(cwd ?? '', signature(cwd))
          return files(cwd).flatMap((file) => {
            try {
              const skill = loadSkill(file)
              if (!skill) return []
              const { content: _, ...summary } = skill
              return [{ ...summary, rank: file.rank, locator: file }]
            } catch (error) { warn(`skill ${file.path}: ${error?.message ?? error}`); return [] }
          })
        },
        get: async (candidate) => { try { return loadSkill(candidate.locator) } catch { return undefined } },
      }
    },
    poll() {
      let changed = false
      for (const [cwd, before] of watched) { const now = signature(cwd); if (now !== before) { watched.set(cwd, now); changed = true } }
      if (changed) control?.invalidate()
    },
  }
}
