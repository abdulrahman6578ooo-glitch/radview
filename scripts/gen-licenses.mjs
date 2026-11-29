// Generates THIRD_PARTY_LICENSES.txt from node_modules for production dependencies (transitive included).
import fs from 'fs'; import path from 'path'
const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const seen = new Map()
function find(name, from) {
  let dir = from
  while (true) { const p = path.join(dir, 'node_modules', name, 'package.json'); if (fs.existsSync(p)) return path.dirname(p); const up = path.dirname(dir); if (up === dir) return null; dir = up }
}
function walk(name, from) {
  const d = find(name, from); if (!d) return
  const j = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'))
  const key = j.name + '@' + j.version; if (seen.has(key)) return
  let text = ''
  for (const f of fs.readdirSync(d)) if (/^(licen[sc]e|copying|notice)/i.test(f)) { try { text += fs.readFileSync(path.join(d, f), 'utf8') + '\n' } catch {} }
  const lic = typeof j.license === 'string' ? j.license : j.license?.type || (j.licenses || []).map((l) => l.type).join(' OR ') || 'UNKNOWN'
  seen.set(key, { name: j.name, version: j.version, lic, repo: typeof j.repository === 'string' ? j.repository : j.repository?.url || j.homepage || '', text })
  for (const dep of Object.keys({ ...j.dependencies, ...j.optionalDependencies })) walk(dep, d)
}
for (const d of Object.keys(pkg.dependencies)) walk(d, root)
const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
let out = `THIRD-PARTY LICENSES\n====================\nRadView is an independent software project developed by Abdelrahman Osama. It includes only open-source libraries listed below.\nGenerated from node_modules (production dependencies and their dependencies).\n\nSUMMARY\n-------\n`
const byLic = {}; list.forEach((p) => (byLic[p.lic] = (byLic[p.lic] || 0) + 1))
out += Object.entries(byLic).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\nPACKAGES\n--------\n'
out += list.map((p) => `${p.name}@${p.version}  [${p.lic}]  ${p.repo}`).join('\n') + '\n\nFULL TEXTS\n----------\n'
for (const p of list) out += `\n===== ${p.name}@${p.version} (${p.lic}) =====\n${p.text || '(no license file shipped in package; license identifier above from package.json)'}\n`
fs.writeFileSync('THIRD_PARTY_LICENSES.txt', out)
console.log(list.length + ' packages;', JSON.stringify(byLic))
fs.appendFileSync('THIRD_PARTY_LICENSES.txt', '\n\nDATA ATTRIBUTION\n----------------\nBundled sample images are real de-identified studies from The Cancer Imaging Archive (TCIA), licensed CC BY 3.0 / CC BY 4.0. See DATA_SOURCES.md for each collection, DOI and license. Clark K, et al. J Digit Imaging 26(6):1045-1057, 2013. https://doi.org/10.1007/s10278-013-9622-7\n')
