/** Parsing of command files from each tool. No DSH dependency, so it can be tested alone. */

const unquote = (s) => {
  const t = s.trim()
  if (t.length > 1 && t[0] === '"' && t.endsWith('"')) return t.slice(1, -1).replace(/\\(["\\])/g, '$1')
  if (t.length > 1 && t[0] === "'" && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'")
  return t.replace(/\s+#.*$/, '')
}

/** Read the small YAML subset command files use: scalars, [a, b], "- item" lists and | or > blocks. */
export function parseFrontmatter(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const match = /^---[ \t]*\n([\s\S]*?)(?<=\n)---[ \t]*(?:\n|$)/.exec(text)
  if (!match) return { meta: {}, body: text }
  const meta = {}
  const lines = match[1].split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z][\w-]*):(?:[ \t]+(.*)|[ \t]*)$/.exec(lines[i])
    if (!m) continue
    const raw = (m[2] ?? '').trim()
    const block = []
    while (i + 1 < lines.length && (/^[ \t]+\S/.test(lines[i + 1]) || /^-[ \t]/.test(lines[i + 1])
      || (lines[i + 1].trim() === '' && /^[|>]/.test(raw)))) block.push(lines[++i].trim())
    if (/^[|>][+-]?$/.test(raw)) meta[m[1]] = block.join(raw[0] === '|' ? '\n' : ' ').trim()
    else if (raw === '' && block.length) meta[m[1]] = block.filter(l => /^-/.test(l)).map(l => unquote(l.replace(/^-\s*/, '')))
    else if (/^\[.*\]$/.test(raw) && m[1] !== 'argument-hint') meta[m[1]] = raw.slice(1, -1).split(',').map(unquote).filter(Boolean)
    else meta[m[1]] = unquote([raw, ...block].join(' '))
  }
  return { meta, body: text.slice(match[0].length) }
}

/** Split arguments the way a shell would, so "two words" is one argument. */
export function splitArguments(raw) {
  const out = []
  let current = '', open = false, quote = ''
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quote) {
      if (c === quote) quote = ''
      else if (c === '\\' && quote === '"' && /["\\]/.test(raw[i + 1] ?? '')) current += raw[++i]
      else current += c
    } else if ((c === '"' || c === "'") && raw.indexOf(c, i + 1) !== -1) { quote = c; open = true }
    else if (/\s/.test(c)) { if (open) out.push(current); current = ''; open = false }
    else { current += c; open = true }
  }
  if (open) out.push(current)
  return out
}

const asList = (v) => Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/).filter(Boolean) : []

/**
 * Build a one-pass argument substituter. Inserted values are never scanned again.
 * `state.used` becomes true once a placeholder receives an argument.
 */
export function argumentSubstituter(rawArgs, names, state = { used: false }) {
  const args = splitArguments(rawArgs)
  const named = new Map(asList(names).filter(n => /^[A-Za-z_]\w*$/.test(n)).map((n, i) => [n, i]))
  const alternatives = ['ARGUMENTS\\[(\\d+)\\]', '(ARGUMENTS)\\b', '(\\d+)(?!\\w)']
  if (named.size) alternatives.push(`(${[...named.keys()].sort((a, b) => b.length - a.length).join('|')})\\b`)
  const pattern = new RegExp(`(\\\\*)\\$(?:${alternatives.join('|')})`, 'g')
  const substitute = text => text.replace(pattern, (whole, slashes, index, all, short, name) => {
    if (slashes.length === 1) return whole.slice(1)
    if (all) { if (rawArgs) state.used = true; return slashes + rawArgs }
    if (name !== undefined && named.has(name)) { state.used = true; return slashes + (args[named.get(name)] ?? '') }
    const value = args[Number(index ?? short)]
    if (value === undefined) return whole
    state.used = true
    return slashes + value
  })
  return { substitute, state }
}

/** Cut a body into text and shell segments: !`cmd` at line start or after whitespace, and ```! blocks. */
export function segments(body) {
  const out = []
  const pattern = /^```!([^\n]*)\n([\s\S]*?)\n?^```[ \t]*$|(?<=^|\s)!`([^`\n]+)`/gm
  let last = 0
  for (const m of body.matchAll(pattern)) {
    if (m.index > last) out.push({ kind: 'text', text: body.slice(last, m.index) })
    out.push({ kind: 'shell', command: (m[3] ?? [m[1].trim(), m[2]].filter(Boolean).join('\n')).trim(), source: m[0] })
    last = m.index + m[0].length
  }
  if (last < body.length) out.push({ kind: 'text', text: body.slice(last) })
  return out
}

/** Bash rules out of `allowed-tools`: true means any command, otherwise a list of patterns. */
export function shellRules(allowedTools) {
  const text = Array.isArray(allowedTools) ? allowedTools.join(', ') : allowedTools ?? ''
  const rules = []
  for (const m of text.matchAll(/(?<![\w-])(?:Bash|PowerShell)(?:\(([^)]*)\))?(?![\w-])/g)) {
    if (m[1] === undefined || m[1].trim() === '*' || m[1].trim() === ':*') return true
    rules.push(m[1].trim())
  }
  return rules
}

/**
 * Split a command line on shell operators. Returns undefined when it uses anything a prefix rule cannot judge.
 * @param powershell - there a backslash is an ordinary character, and curly quotes are quotes
 */
export function simpleCommands(line, powershell = false) {
  if (powershell && /[\u2018-\u201e]/.test(line)) return undefined
  const parts = []
  let current = '', quote = ''
  // Harmless redirections, removed before looking for real ones.
  const text = line.replace(/(?<=\s)(?:2>&1|2>\/dev\/null|>\/dev\/null)(?=\s|$)/g, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote === "'") { if (c === "'") quote = ''; current += c; continue }
    if (c === '\\' && !powershell) { current += c + (text[++i] ?? ''); continue }
    if (c === '`' || (c === '$' && /[({]/.test(text[i + 1] ?? ''))) return undefined
    if (quote) { if (c === quote) quote = ''; current += c; continue }
    if (c === '"' || c === "'") { quote = c; current += c; continue }
    // $'...' and $"..." have rules of their own for where they end.
    if (/[<>(){}]/.test(c) || (c === '$' && /['"]/.test(text[i + 1] ?? ''))) return undefined
    if (/[;&|\n]/.test(c)) { parts.push(current); current = ''; continue }
    current += c
  }
  if (quote) return undefined
  parts.push(current)
  return parts.map(p => p.trim()).filter(Boolean)
}

/** Whether every part of a command line is covered by the file's own allowed-tools. */
export function shellAllowed(line, rules, powershell = false) {
  if (rules === true) return true
  const parts = simpleCommands(line, powershell)
  if (!parts?.length) return false
  return parts.every(part => part === 'true' || rules.some((rule) => {
    const prefix = rule.endsWith(':*') ? rule.slice(0, -2) : /^[^*]* \*$/.test(rule) ? rule.slice(0, -2) : undefined
    if (prefix !== undefined) return part === prefix || part.startsWith(prefix + ' ')
    const glob = rule.split('*').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
    return new RegExp(`^${glob}$`, 's').test(part)
  }))
}

/** File references: @path at line start or after whitespace, outside code spans. */
export function fileReferences(text) {
  const plain = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, s => ' '.repeat(s.length))
  return [...new Set([...plain.matchAll(/(?<=^|[\s(])@("[^"\n]+"|[^\s"`<>|]+)/g)]
    .map(m => m[1].replace(/^"|"$/g, '').replace(/[),.;:!?，。；：！？、]+$/, '')).filter(Boolean))]
}

/** Top-level string entries of a TOML file, which is all a Gemini CLI command uses. */
export function parseTomlStrings(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const out = {}
  const escapes = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' }
  const unescape = s => s.replace(/\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8})|([btnfr"\\]))/g, (_, u, U, c) => c ? escapes[c] : String.fromCodePoint(parseInt(u ?? U, 16)))
  const entry = /[ \t]*(?:#[^\n]*|(\[)[^\n]*|"?([\w-]+)"?[ \t]*=[ \t]*(?:"""\n?((?:\\[\s\S]|(?!""")[^\\])*"{0,2})"""|\'\'\'\n?([\s\S]*?\'{0,2})\'\'\'(?!\')|"((?:\\.|[^"\\\n])*)"|'([^'\n]*)'|[^\n]*)[ \t]*(?:#[^\n]*)?)?(?:\n|$)/y
  while (entry.lastIndex < text.length) {
    const at = entry.lastIndex, m = entry.exec(text)
    if (!m || m[1] || entry.lastIndex === at) break
    const value = m[3] !== undefined ? unescape(m[3].replace(/\\[ \t]*\n\s*/g, '')) : m[4] ?? (m[5] !== undefined ? unescape(m[5]) : m[6])
    if (m[2] && value !== undefined) out[m[2]] = value
  }
  return out
}

/** Codex prompts: $1-$9, $ARGUMENTS, NAME=value for $NAME, and $$ for a dollar sign. */
export function codexSubstitute(text, raw, hint = '') {
  const words = splitArguments(raw), named = new Map(), positional = []
  for (const word of words) { const m = /^([A-Z][A-Z0-9_]*)=([\s\S]*)$/.exec(word); if (m) named.set(m[1], m[2]); else positional.push(word) }
  const declared = new Set([...hint.matchAll(/\b([A-Z][A-Z0-9_]*)=/g)].map(m => m[1]))
  let used = false
  const out = text.replace(/\$(?:(\$)|(ARGUMENTS)\b|([1-9])(?!\d)|([A-Z][A-Z0-9_]*)\b)/g, (whole, dollar, all, index, name) => {
    if (dollar) return '$'
    if (all) { used = true; return raw }
    if (index) { used = true; return positional[index - 1] ?? '' }
    if (!named.has(name) && !declared.has(name)) return whole
    used = true
    return named.get(name) ?? ''
  })
  return { text: out, used }
}

/** OpenCode: $ARGUMENTS, and $1, $2... where the highest number takes everything that is left. */
export function opencodeSubstituter(raw, body) {
  const words = splitArguments(raw)
  const highest = Math.max(0, ...[...body.matchAll(/\$(\d+)/g)].map(m => Number(m[1])))
  const used = highest > 0 || body.includes('$ARGUMENTS')
  const substitute = text => text.replace(/\$(?:ARGUMENTS|(\d+))/g, (_, n) => n === undefined ? raw
    : Number(n) === highest ? words.slice(highest - 1).join(' ') : words[n - 1] ?? '')
  return { substitute, used }
}

/** Gemini CLI: cut out !{command} and @{path}, whose braces must balance. */
export function geminiSegments(body) {
  const out = []
  let last = 0
  for (let i = 0; i < body.length - 1; i++) {
    if (body[i + 1] !== '{' || (body[i] !== '!' && body[i] !== '@')) continue
    let depth = 0, end = i + 1
    for (; end < body.length; end++) { if (body[end] === '{') depth++; else if (body[end] === '}' && --depth === 0) break }
    if (depth !== 0) break
    if (i > last) out.push({ kind: 'text', text: body.slice(last, i) })
    const inner = body.slice(i + 2, end).trim()
    out.push(body[i] === '!' ? { kind: 'shell', command: inner } : { kind: 'file', path: inner, text: body.slice(i, end + 1) })
    last = end + 1; i = end
  }
  if (last < body.length) out.push({ kind: 'text', text: body.slice(last) })
  return out
}

/** Two things command files often use that Windows PowerShell does not know: "|| true" at the end, and /dev/null. */
export function forPowershell(line) {
  const command = line.replace(/\s*\|\|\s*true\s*$/, '')
  return { command: command.replace(/(?<=\s)(2?)>\s*\/dev\/null(?=\s|$)/g, '$1>$$null'), mayFail: command !== line }
}

/** One shell word, whatever the text contains. PowerShell also takes curly quotes for quotes. */
export const shellQuote = (text, powershell = process.platform === 'win32') => powershell ? `'${text.replace(/['\u2018-\u201b]/g, '$&$&')}'` : `'${text.replaceAll("'", `'\\''`)}'`
