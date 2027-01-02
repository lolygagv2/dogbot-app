// node tools/media.mjs still|video [apartment|mansion]  -> preview-card picture and loop, rendered by the simulator itself
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import sharp from 'sharp'; import { execFileSync } from 'node:child_process';
const [kind, only] = process.argv.slice(2), W = 960, H = 800, FPS = 20, LOOP = 100, FADE = 14, PAGES = 4;
const root = path.join(os.homedir(), '.cache/ms-playwright'), dir = fs.readdirSync(root).find((d) => d.startsWith('chromium-'));
const b = await chromium.launch({ executablePath: path.join(root, dir, 'chrome-linux64/chrome'), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const SHOT = {
  apartment: { url: '/look.html?env=apartment&time=520&q=high&seed=3', cam: [[2.42, 0.66, -4.66], [2.52, 0.64, -4.56]], at: [[2.72, -0.02, -2.6], [2.70, 0.0, -2.6]], fov: 50, robot: [2.66, -3.72, 0.06], dogs: { elsa: [3.28, -2.95, 3.6, 'sit'], bezik: [2.02, -2.95, 2.55, 'sit'], teddy: [2.72, -2.72, 3.14, 'stand'] } },
  mansion: { url: '/look.html?env=mansion&time=1290&q=high&seed=3', cam: [[0.55, 0.62, -0.95], [0.42, 0.62, -1.15]], at: [[-0.05, 0.22, -5], [-0.02, 0.24, -5]], fov: 50, robot: [0.1, -2.5, 3.35], dogs: { grim: [0.02, -4.35, 0.05, 'stalk'], hex: [-1.15, -3.95, 0.5, 'stand'], morrow: [1.25, -4.05, -0.3, 'sit'] } },
};
const setup = ({ S }) => {
  const s = window.s, v = window.v; s.clearStage(); for (const d of s.dogs) { const p = S.dogs[d.id]; d.reset(); d.auto = false; d.put(p[0], p[1], p[2], p[3]); d.yaw = p[2]; d.gaze = d.feral ? 'robot' : 'robot'; if (d.feral) { d.snarl = d.id === 'grim' ? 1 : 0.5; d.ears = 1; } else { d.wag = d.id === 'teddy' ? 1 : 0.6; d.pant = d.id === 'elsa' ? 0.7 : 0; } v.dogs.get(d.id).rig.snap = true; }
  s.robot.place(S.robot[0], S.robot[1], S.robot[2]); s.env.ambient = () => {}; window.setShot = (k) => { const m = (a, b2) => a.map((q, i) => q + (b2[i] - q) * k), P = m(S.cam[0], S.cam[1]), T = m(S.at[0], S.at[1]); v.free = { p: v.cam.position.clone().set(...P), t: v.cam.position.clone().set(...T), fov: S.fov }; };
};
for (const env of only ? [only] : ['apartment', 'mansion']) {
  const S = SHOT[env], total = kind === 'video' ? LOOP + FADE : 1, out = `.cache/frames_${env}`; fs.mkdirSync(out, { recursive: true }); const n = kind === 'video' ? PAGES : 1;
  await Promise.all(Array.from({ length: n }, async (_, w) => {
    const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => console.log('ERR', String(e))); await p.goto('' + (process.env.BASE ?? 'http://127.0.0.1:5173') + '' + S.url); await p.waitForFunction(() => window.ready === true, null, { timeout: 50000 }); await p.evaluate(setup, { S });
    const a = Math.floor((total * w) / n), z = Math.floor((total * (w + 1)) / n);
    await p.evaluate(([k, fps]) => { window.setShot(0); for (let i = 0; i < 20 + k; i++) { window.s.update(1 / fps); window.v.update(1 / fps); } window.v.render(0); }, [a, FPS]);
    for (let f = a; f < z; f++) { const png = await p.evaluate(([f2, L, fps, bolt]) => { const s = window.s, v = window.v; if (f2 === bolt) s.bus.emit('lightning', { power: 0.9 }); window.setShot(0.5 - 0.5 * Math.cos((f2 / L) * Math.PI * 2)); s.update(1 / fps); v.update(1 / fps); v.render(0); return v.renderer.domElement.toDataURL('image/jpeg', 0.95); }, [f, LOOP, FPS, env === 'mansion' && kind === 'video' ? 46 : -1]); fs.writeFileSync(`${out}/${String(f).padStart(4, '0')}.jpg`, Buffer.from(png.split(',')[1], 'base64')); }
    await p.close();
  }));
  if (kind === 'still') await sharp(`${out}/0000.jpg`).webp({ quality: 82 }).toFile(`public/media/${env}.webp`);
  else {
    for (let i = 0; i < FADE; i++) { const k = (i + 1) / (FADE + 1); const a = await sharp(`${out}/${String(LOOP + i).padStart(4, '0')}.jpg`).ensureAlpha(1 - k).png().toBuffer(); const m = await sharp(`${out}/${String(i).padStart(4, '0')}.jpg`).composite([{ input: a }]).jpeg({ quality: 95 }).toBuffer(); fs.writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, m); }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${out}/%04d.jpg`, '-frames:v', String(LOOP), '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '25', '-preset', 'slow', '-movflags', '+faststart', '-an', `public/media/${env}.mp4`]); await sharp(`${out}/0000.jpg`).webp({ quality: 82 }).toFile(`public/media/${env}.webp`);
  }
  console.log(env, kind, fs.readdirSync('public/media').map((f) => `${f} ${(fs.statSync(`public/media/${f}`).size / 1024).toFixed(0)}KB`).join(', '));
}
await b.close();
