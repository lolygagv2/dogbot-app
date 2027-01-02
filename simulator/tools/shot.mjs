// node tools/shot.mjs out.png WxH url [url...]  -> contact sheet; renders in parallel
import { chromium } from 'playwright-core';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import sharp from 'sharp';
const [out, size, ...urls] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const root = path.join(os.homedir(), '.cache/ms-playwright');
const dir = fs.readdirSync(root).find((d) => d.startsWith('chromium-'));
const b = await chromium.launch({ executablePath: path.join(root, dir, 'chrome-linux64/chrome'), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const base = process.env.BASE ?? 'http://127.0.0.1:5173';
const seen = new Set(); const log = (k, u, t) => { const id = t.slice(0, 260); if (seen.has(id) || seen.size > 5) return; seen.add(id); console.log(k, u, t.replace(/\s+/g, ' ').slice(0, 420)); };
const imgs = await Promise.all(urls.map(async (u) => {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', (e) => log('PAGEERROR', u, String(e)));
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|shader/i.test(m.text()))) log(m.type(), u, m.text()); });
  await p.goto(base + u);
  try { await p.waitForFunction(() => window.ready === true, null, { timeout: 50000 }); } catch { console.log('TIMEOUT', u); }
  const s = await p.screenshot(); await p.close(); return s;
}));
const cols = Math.ceil(Math.sqrt(imgs.length)), rows = Math.ceil(imgs.length / cols);
await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: '#000' } }).composite(imgs.map((input, i) => ({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h }))).png().toFile(out);
await b.close();
