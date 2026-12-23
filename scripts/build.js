/**
 * Writes one installable package per edition: node scripts/build.js
 * Every package is complete on its own and only holds the code of its own features.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS } from '../lib/settings.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = path => readFileSync(join(root, path), 'utf8')
const base = JSON.parse(read('package.json'))

/** Lower ranks win when two installed packages hold the same feature. */
export const EDITIONS = [
  { name: 'dsh-crossover', dir: '.', rank: 0, features: ['compact', 'commands', 'rewind', 'reply', 'writing', 'session', 'away'],
    en: ['Crossover: everything', 'Undo what an answer changed, auto-compact at your own length, get told when it is done, reply style, writing commands, and the commands, rules and skills of other coding tools.'],
    zh: ['Crossover 全家桶', '一点就撤销 AI 的改动、自己设长度的自动压缩、做完叫你、回答语言和长短、写作命令，以及其他编程工具的命令、规则和技能。'] },
  { name: 'dsh-crossover-code', rank: 1, features: ['compact', 'commands', 'rewind', 'session', 'away'],
    en: ['Crossover: coding', 'Undo what an answer changed, auto-compact at your own length, get told when it is done, and the commands, rules and skills of other coding tools.'],
    zh: ['Crossover 编程版', '一点就撤销 AI 的改动、自己设长度的自动压缩、做完叫你，以及其他编程工具的命令、规则和技能。'] },
  { name: 'dsh-crossover-daily', rank: 2, features: ['compact', 'reply', 'writing', 'session', 'away'],
    en: ['Crossover: everyday', 'Auto-compact at your own length, reply language and length, writing commands, and get told when it is done. Nothing about code.'],
    zh: ['Crossover 日常版', '自己设长度的自动压缩、回答语言和长短、写作命令、做完叫你。不含编程功能。'] },
  { name: 'dsh-crossover-compact', rank: 10, features: ['compact'], en: ['Crossover: auto-compact', 'Shorten long conversations at the length you choose, with a button next to the context meter.'], zh: ['Crossover 自动压缩', '对话到你设的长度就压缩，按钮在上下文用量旁边。'] },
  { name: 'dsh-crossover-rewind', rank: 11, features: ['rewind'], en: ['Crossover: undo', 'A button next to the files an answer has changed. One click takes the changes back.'], zh: ['Crossover 撤销改动', '回答改过的文件旁边有个按钮，点一下就撤销。'] },
  { name: 'dsh-crossover-commands', rank: 12, features: ['commands'], en: ['Crossover: other tools', 'Use the commands, rules and skills you wrote for Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Windsurf and Copilot.'], zh: ['Crossover 其他工具的命令', '直接用你为 Claude Code、Codex、Cursor、Gemini CLI、OpenCode、Windsurf、Copilot 写的命令、规则和技能。'] },
  { name: 'dsh-crossover-writing', rank: 13, features: ['reply', 'writing'], en: ['Crossover: writing', 'Reply language and length, plus /translate, /polish, /summarize, /email, /explain and /save.'], zh: ['Crossover 写作', '回答的语言和长短，加上 /translate、/polish、/summarize、/email、/explain、/save。'] },
  { name: 'dsh-crossover-away', rank: 14, features: ['away'], en: ['Crossover: while you are away', 'A notification when the agent is done or needs you, and a computer that stays awake while it works.'], zh: ['Crossover 离开时', '做完了或需要你时发通知叫你，干活时电脑不休眠。'] },
]

const COMMON = ['edition', 'election', 'settings', 'index', 'registrar', 'shared', 'discover', 'files', 'tools', 'template']
const NEEDS = {
  compact: [], away: [], reply: [], rewind: ['snapshots'],
  commands: ['render', 'rules', 'skills'], writing: ['render', 'rules', 'skills'], session: ['render', 'rules', 'skills', 'cost', 'prices'],
}
const FILES = { commands: ['commands/coding'], writing: ['commands/writing'], session: ['commands/session'] }

// The page DSH shows for an installed package: Markdown only, so the pictures are the light ones.
const CARDS = {
  rewind: ['undo', 'The button sits next to the files an answer has changed. One click takes the changes back, another puts them in again.', '按钮就在回答改过的文件旁边。点一下撤销，再点一下恢复。'],
  compact: ['compact', 'Click the context meter below the message box and drag. Long conversations are shortened at that length.', '点输入框下面的上下文用量，拖动滑块。对话到这个长度就自动压缩。'],
  away: ['away', 'Shows up once an answer has been running for 10 seconds. Click it and get a notification at the end.', '回答跑了 10 秒以上才出现，点一下，做完会发通知叫你。'],
  reply: ['reply', 'A button in the message box for the language and the length of answers.', '输入框里的按钮，选回答的语言和长短。'],
  commands: ['commands', 'Type / to see the commands you wrote for other tools. Their rules and skills count as well.', '输入 / 就能看到你为其他工具写的命令，它们的规则和技能也会照着做。'],
  writing: ['writing', 'Type / for /polish, /translate, /summarize, /email, /explain and /save.', '输入 / 可以用 /polish、/translate、/summarize、/email、/explain、/save。'],
}
// DSH shows the description above it, so it starts with the first picture.
const about = (e, zh, dir) => `${Object.keys(CARDS).filter(f => e.features.includes(f)).map(f => `![${CARDS[f][zh ? 2 : 1]}](${dir}${CARDS[f][0]}${zh ? '-zh' : ''}-light.svg)\n\n${CARDS[f][zh ? 2 : 1]}\n`).join('\n')}\n[${zh ? '全部说明' : 'Everything else'}](${base.homepage.replace('#readme', zh ? '/blob/main/README.zh-CN.md' : '')})\n`

const minifyCss = css => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '').trim()
export function client({ name, rank, features }) {
  const text = read('client/text.js').replace(/^\/\/.*\n/, ''), css = minifyCss(read('client/style.css'))
  return `/** Generated by scripts/build.js from client/. */
window.__ModuleLoader__.load({ id: ${JSON.stringify(name)}, factory(require) {
const EDITION = ${JSON.stringify({ name, rank, features, defaults: Object.assign({}, ...features.map(f => DEFAULTS[f])) })}
const CSS = ${JSON.stringify(css)}
${text}${read('client/main.js')}} })
`
}

function build(e) {
  const out = e.dir ?? `packages/${e.name.replace('dsh-crossover-', '')}`, at = (...p) => join(root, out, ...p)
  const put = (path, text) => { mkdirSync(dirname(at(path)), { recursive: true }); writeFileSync(at(path), text) }
  if (!e.dir) {
    rmSync(at(), { recursive: true, force: true })
    for (const f of new Set([...COMMON, ...e.features.flatMap(f => NEEDS[f])])) put(`lib/${f}.js`, read(`lib/${f}.js`))
    // The prompts of these share the command runner.
    for (const f of new Set([...e.features, ...e.features.some(f => f === 'writing' || f === 'session') ? ['commands'] : []])) put(`lib/features/${f}.js`, read(`lib/features/${f}.js`))
    for (const f of e.features.flatMap(f => FILES[f] ?? [])) cpSync(join(root, f), at(f), { recursive: true })
    for (const f of ['LICENSE', 'icon.svg']) put(f, read(f))
  }
  put('lib/edition.js', `/** What this package contains. Written by scripts/build.js. */\nexport const edition = ${JSON.stringify({ name: e.name, rank: e.rank, features: e.features })}\n`)
  put('client.js', client(e))
  put('cordis.patch.yml', `- insert:\n    - id: ${e.name}\n      name: ${e.name}\n`)
  for (const [lang, [title, description]] of Object.entries({ en: e.en, zh: e.zh })) put(`locale/${lang}.json`, `${JSON.stringify({ meta: { title, description, detail: `docs/about.${lang}.md` } }, null, 2)}\n`)
  for (const lang of ['en', 'zh']) put(`docs/about.${lang}.md`, about(e, lang === 'zh', ''))
  if (e.dir) return e
  const manifest = { ...base, name: e.name, description: e.en[1], repository: { ...base.repository, directory: out }, files: base.files.filter(f => !/README|DETAILS/.test(f) && (f !== 'commands' || e.features.some(x => FILES[x]))).concat('README.md') }
  delete manifest.scripts
  put('package.json', `${JSON.stringify(manifest, null, 2)}\n`)
  for (const f of e.features.filter(f => CARDS[f])) for (const z of ['', '-zh']) put(`docs/${CARDS[f][0]}${z}-light.svg`, read(`docs/${CARDS[f][0]}${z}-light.svg`))
  put('README.md', `# ${e.en[0]}\n\n${e.en[1]}\n\n${about(e, false, 'docs/')}`)
  return e
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(EDITIONS.map(build).map(e => `${e.name}: ${e.features.join(', ')}`).join('\n'))
