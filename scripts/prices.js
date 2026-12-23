/**
 * Writes lib/prices.js: node scripts/prices.js <folder with the catalog>
 * The catalog is dist/providers/data in the npm package @earendil-works/pi-ai, which DSH uses as well. DeepSeek's prices are
 * kept by hand in lib/cost.js, because they depend on the time of day.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [folder] = process.argv.slice(2)
const MAKERS = ['anthropic', 'openai', 'google', 'xai', 'moonshotai', 'zai', 'minimax', 'mistral', 'meta', 'xiaomi', 'ant-ling']
const plain = id => id.toLowerCase().replaceAll('.', '-'), four = c => [c.input, c.output, c.cacheRead ?? 0, c.cacheWrite ?? 0]
const lines = new Map()
for (const maker of MAKERS) {
  for (const models of Object.values(JSON.parse(readFileSync(join(folder, `${maker}.json`), 'utf8')))) {
    for (const { id, type = 'chat', cost } of Object.values(models)) {
      // A model with several entries keeps the one with a price for its output.
      if (type !== 'chat' || !cost?.input || !cost.output) continue
      const tier = cost.tiers?.[0]
      lines.set(plain(id), [plain(id), ...four(cost), ...tier ? [tier.inputTokensAbove, ...four(tier)] : []].join(' '))
    }
  }
}
writeFileSync(new URL('../lib/prices.js', import.meta.url), `/**
 * List prices in US dollars per million tokens, as of ${new Date().toISOString().slice(0, 10)}. Written by scripts/prices.js.
 * model input output cache-read cache-write, then the same four for requests above a number of tokens
 */
export const PRICES = \`
${[...lines.values()].sort().join('\n')}
\`
`)
console.log(`${lines.size} models`)
