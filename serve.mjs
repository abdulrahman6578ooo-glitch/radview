// Dependency-free static server for the production build (dist/). Usage: node serve.mjs [port]
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const port = +process.argv[2] || +process.env.PORT || 5174
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.zip': 'application/zip', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' }
if (!fs.existsSync(root)) { console.error('dist/ not found. Run "npm run build" first.'); process.exit(1) }
http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0])
  let f = path.normalize(path.join(root, p))
  if (!f.startsWith(root)) { res.writeHead(403); return res.end() }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html')
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
  fs.createReadStream(f).pipe(res)
}).listen(port, '127.0.0.1', () => console.log(`RadView running at http://localhost:${port}`))
