// node tools/serve.mjs [dir] [port]   Serves a built copy the way the app does: same page policy, no dev server.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const dir = path.resolve(process.argv[2] ?? '../assets/simulator'), port = Number(process.argv[3] ?? 5190), T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json' };
const src = fs.readFileSync(new URL('../../lib/core/simulator/simulator_asset_server.dart', import.meta.url), 'utf8'), at = src.indexOf('contentPolicy ='), csp = [...src.slice(at, src.indexOf('";', at) + 1).matchAll(/"([^"]*)"/g)].map((m) => m[1]).join('');
http.createServer((q, r) => {
  const f = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!f.startsWith(dir) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  const b = fs.readFileSync(f), h = { 'content-type': T[path.extname(f)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', ...(f.endsWith('.html') && csp ? { 'content-security-policy': csp } : {}) }, m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
  if (m) { const a = +m[1], z = m[2] ? Math.min(+m[2], b.length - 1) : b.length - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${z}/${b.length}` }).end(b.subarray(a, z + 1)); } else r.writeHead(200, h).end(b);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}  policy: ${csp ?? 'NONE'}`));
