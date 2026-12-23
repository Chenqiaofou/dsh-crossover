/** Finds command files on disk and decides which name each one gets. */
import { readFileSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { walk } from './files.js'
import { parseFrontmatter, parseTomlStrings } from './template.js'
import { enabledTools, homes, projectChain, samePath, TOOLS } from './tools.js'

export const bundled = set => ({ scope: 'bundled', tool: 'claude', path: fileURLToPath(new URL(`../commands/${set}`, import.meta.url)) })

/** Directories to read, strongest first: nearest project folder, then user folders. */
export function commandRoots(cwd, { h = homes(), tools } = {}) {
  const ids = enabledTools(tools), roots = []
  for (const dir of cwd ? projectChain(cwd) : []) {
    if (samePath(dir, h.home)) continue
    for (const id of ids) for (const path of TOOLS[id].commands) roots.push({ scope: 'project', tool: id, path: join(dir, path) })
  }
  for (const id of ids) for (const path of TOOLS[id].userCommands(h)) roots.push({ scope: 'user', tool: id, path })
  return roots
}

/** DSH allows lowercase letters, digits, "-" and "_", starting with a letter; frontend/Button.md becomes frontend-button. */
export function commandName(root, file, extension = '.md') {
  const name = relative(root, file).slice(0, -extension.length).split(sep).join('-')
    .toLowerCase().replace(/[\s:.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  return /^[a-z][a-z0-9_-]*$/.test(name) ? name : undefined
}

/** List files under the given roots plus a signature that changes whenever any of them does. */
export function scan(roots) {
  const files = roots.flatMap(root => walk(root.path, TOOLS[root.tool]).map(file => ({ ...root, root: root.path, ...file })))
  return { files, signature: files.map(f => `${f.path}|${f.stamp}`).join('\n') }
}

/** Bundled prompts come in both languages, so what appears in the conversation is in the user's own. */
export const inLanguage = (body, chinese) => { const [english, other] = body.split(/^<!-- 中文 -->\n/m); return chinese && other ? other : english }

const oneLine = v => typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : undefined

export function load(path, tool = 'claude') {
  const source = readFileSync(path, 'utf8')
  let meta, body
  if (tool === 'gemini') {
    const { prompt, ...rest } = parseTomlStrings(source)
    if (prompt === undefined) throw new Error('it has no prompt = "..." entry')
    meta = rest; body = prompt
  } else ({ meta, body } = parseFrontmatter(source))
  const first = body.split('\n').map(l => l.replace(/^#+\s*/, '').trim()).find(l => l && !/^(?:!|@\{|```)/.test(l))
  const description = (oneLine(meta.description) ?? first ?? basename(path)).slice(0, 200), hint = oneLine(meta['argument-hint'])
  return { meta, body, description, hint, zh: { description: oneLine(meta['description-zh']) ?? description, hint: oneLine(meta['argument-hint-zh']) ?? hint } }
}

/**
 * Give every command file a name.
 * - The same tool defining a name twice: the nearer file wins, as it does in that tool.
 * - Two tools sharing a name: the first keeps it, the other becomes <tool>-<name>. Identical copies are dropped.
 * - A name in `taken` (DSH or another plugin): the file becomes <tool>-<name>; a bundled prompt gives way.
 */
export function resolveCommands(files, taken = new Set()) {
  const commands = new Map(), skipped = [], own = new Map()
  const loaded = []
  for (const file of files) {
    const name = commandName(file.root, file.path, TOOLS[file.tool].extension)
    if (name === undefined) { skipped.push({ path: file.path, reason: 'its name has characters DSH does not allow (use a-z, 0-9, - and _)' }); continue }
    const key = `${file.tool}/${name}`
    if (own.has(key)) { if (file.scope !== 'bundled') skipped.push({ path: file.path, reason: `replaced by ${own.get(key)}` }); continue }
    try { loaded.push({ name, source: file.source, scope: file.scope, tool: file.tool, path: file.path, ...load(file.path, file.tool) }); own.set(key, file.path) }
    catch (error) { skipped.push({ path: file.path, reason: String(error?.message ?? error) }) }
  }
  const later = []
  for (const command of loaded) {
    const holder = commands.get(command.name)
    if (!holder && !taken.has(command.name)) commands.set(command.name, command)
    else if (command.scope === 'bundled') continue
    else if (holder && holder.body.trim() === command.body.trim()) skipped.push({ path: command.path, reason: `same text as ${holder.path}` })
    else later.push(command)
  }
  for (const command of later) {
    const name = `${command.tool}-${command.name}`
    if (commands.has(name) || taken.has(name)) skipped.push({ path: command.path, reason: `both /${command.name} and /${name} are taken` })
    else commands.set(name, { ...command, name, renamedFrom: command.name })
  }
  return { commands, skipped }
}
