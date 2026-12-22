/** Bounded directory listing shared by commands, rules and skills. */
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_DEPTH = 6
const MAX_FILES = 500
export const MAX_BYTES = 256 * 1024

export function stampOf(path) {
  try { const s = statSync(path); return s.isFile() && s.size <= MAX_BYTES ? `${s.mtimeMs}:${s.size}` : undefined } catch { return undefined }
}

/** Files under dir whose name ends with extension, in name order. Hidden entries and linked folders are skipped. */
export function walk(dir, { extension = '.md', flat = false } = {}, depth = 0, out = []) {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
    if (out.length >= MAX_FILES) return out
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) { if (!flat && depth < MAX_DEPTH) walk(path, { extension, flat }, depth + 1, out); continue }
    if (!entry.name.toLowerCase().endsWith(extension) || /^readme\.md$/i.test(entry.name)) continue
    const stamp = stampOf(path)
    if (stamp) out.push({ path, stamp })
  }
  return out
}
