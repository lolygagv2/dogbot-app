// node tools/ui.mjs out.png  WxH@touch|url|js...   -> UI contact sheet of the real app page. js runs after the session is ready.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import sharp from 'sharp';
const [out, ...jobs] = process.argv.slice(2), root = path.join(os.homedir(), '.cache/ms-playwright'), dir = fs.readdirSync(root).find((d) => d.startsWith('chromium-'));
const b = await chromium.launch({ executablePath: path.join(root, dir, 'chrome-linux64/chrome'), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const base = process.env.BASE ?? 'http://127.0.0.1:5173';
const imgs = await Promise.all(jobs.map(async (j) => {
  const [sz, url, js] = j.split('|'), [w, h] = sz.split('x').map(Number); const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), p = await c.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', url, String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', url, m.text().slice(0, 300)); }); p.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) console.log('EXTERNAL', r.url()); });
  await p.goto(base + url); if (/env=/.test(url)) try { await p.waitForFunction(() => window.wimz?.session?.ready, null, { timeout: 55000 }); } catch { console.log('TIMEOUT', url); } else await p.waitForTimeout(900);
  if (js) { try { const r = await p.evaluate(`(async()=>{const S=window.wimz.session,s=S?.sim,wait=(t)=>new Promise(r=>setTimeout(r,t));const run=(sec)=>{for(let i=0;i<sec*20;i++)s.update(.05)};${js}})()`); if (r !== undefined) console.log(JSON.stringify(r)); } catch (e) { console.log('JS', String(e).slice(0, 300)); } }
  await p.waitForTimeout(1500); const s = await p.screenshot({ timeout: 60000 }); await c.close(); return { s, w, h };
}));
let x = 0, y = 0, rh = 0, W = 0; const put = []; for (const i of imgs) { if (x && x + i.w > 1900) { x = 0; y += rh + 8; rh = 0; } put.push({ input: i.s, left: x, top: y }); x += i.w + 8; rh = Math.max(rh, i.h); W = Math.max(W, x); }
await sharp({ create: { width: W, height: y + rh, channels: 3, background: '#555' } }).composite(put).png().toFile(out); await b.close();
