/**
 * One-shot: fetch SHMU meteogram page and extract <option value="id">label</option>.
 * Run: node scripts/fetch-shmu-stations.mjs
 * Writes public/shmu-stations.json
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const url =
  'https://www.shmu.sk/sk/?page=1&id=meteo_num_mgram&nwp_mesto=31441'

const res = await fetch(url, {
  headers: {
    'User-Agent': 'ParaMeteo/1.0 (https://github.com/local/parameteo; contact: dev@localhost)',
    Accept: 'text/html',
  },
})
if (!res.ok) throw new Error(`HTTP ${res.status}`)
const html = await res.text()

const re = /<option[^>]*value=['"](\d+)['"][^>]*>([^<]*)<\/option>/gi
const stations = []
let m
while ((m = re.exec(html)) !== null) {
  const id = m[1]
  const name = m[2].trim()
  // Skip forecast-time pseudo-options (value 0–9, label like "14.04.2026 12 UTC")
  if (!name || /UTC\s*$/i.test(name)) continue
  if (id.length <= 2 && /^[0-9]+$/.test(id)) continue
  stations.push({ id, name })
}

const outDir = join(__dirname, '..', 'public')
mkdirSync(outDir, { recursive: true })
const outPath = join(outDir, 'shmu-stations.json')
writeFileSync(
  outPath,
  JSON.stringify({ fetchedAt: new Date().toISOString(), stations }, null, 0),
  'utf8',
)
console.log('Wrote', outPath, 'count=', stations.length)
