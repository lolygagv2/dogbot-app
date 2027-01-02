// node tools/pack.mjs <name> : .cache/<name>.glb -> public/assets/<name>.glb (KTX2 + meshopt), lightmap + probe + layout
// Needs the Khronos `ktx` CLI (KTX env var or PATH).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt, listTextureSlots, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import sharp from 'sharp';
const run = promisify(execFile);
const name = process.argv[2], R = path.resolve(import.meta.dirname, '..'), C = `${R}/.cache`, O = `${R}/public/assets`;
const KTX = process.env.KTX ?? 'ktx';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(`${C}/${name}.glb`);
await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }));
const BIG = /floor_oak|checker|damask|rug_persian|dark_planks|herring/;
const texs = doc.getRoot().listTextures();
const kd = `${C}/ktx`; fs.mkdirSync(kd, { recursive: true });
let inB = 0, outB = 0;
const one = async (t) => {
  const slots = listTextureSlots(t), mats = t.listParents().filter((p) => p.propertyType === 'Material').map((m) => m.getName()).join();
  const nor = slots.includes('normalTexture'), srgb = slots.some((s) => /baseColor|emissive/.test(s));
  const big = BIG.test(mats);
  const max = nor ? (big ? 1024 : 512) : srgb ? (big ? 1024 : 512) : 256;
  const src = Buffer.from(t.getImage()); inB += src.length;
  const meta = await sharp(src).metadata();
  const alpha = srgb && meta.hasAlpha && doc.getRoot().listMaterials().some((m) => m.getBaseColorTexture() === t && m.getAlphaMode() !== 'OPAQUE');
  const fit = (v) => Math.max(4, Math.min(max, 2 ** Math.round(Math.log2(v))));
  const w = fit(meta.width), h = fit(meta.height);
  const q = nor ? 190 : srgb ? 150 : 110;
  const key = crypto.createHash('md5').update(src).update(`${w}x${h}${q}${srgb}${alpha}v2`).digest('hex');
  const out = `${kd}/${key}.ktx2`;
  if (!fs.existsSync(out)) {
    const png = `${kd}/${key}.png`;
    let im = sharp(src).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).toColourspace('srgb');
    im = alpha ? im.ensureAlpha() : im.removeAlpha();
    await im.png({ compressionLevel: 1, palette: false }).toFile(png);
    await run(KTX, ['create', '--format', `R8G8B8${alpha ? 'A8' : ''}_${srgb ? 'SRGB' : 'UNORM'}`, '--assign-tf', srgb ? 'srgb' : 'linear', '--generate-mipmap', '--encode', 'basis-lz', '--clevel', '3', '--qlevel', String(q), '--threads', '2', png, out]);
    fs.unlinkSync(png);
  }
  const img = fs.readFileSync(out); outB += img.length;
  t.setImage(img).setMimeType('image/ktx2');
};
const queue = [...texs];
await Promise.all(Array.from({ length: Math.max(2, os.cpus().length >> 1) }, async () => { for (let t; (t = queue.pop());) await one(t); }));
if (texs.length) doc.createExtension(KHRTextureBasisu).setRequired(true);
await doc.transform(weld(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 9, quantizeTexcoord: 14, quantizeColor: 8 }));
fs.mkdirSync(O, { recursive: true });
await io.write(`${O}/${name}.glb`, doc);
const kb = (f) => `${path.basename(f)} ${(fs.statSync(f).size / 1024) | 0} KB`;
const npy = (f) => { const b = fs.readFileSync(f), hl = b.readUInt16LE(8), head = b.subarray(10, 10 + hl).toString(); const [h, w, c] = head.match(/\((\d+), (\d+), (\d+)\)/).slice(1).map(Number); const a = new Float32Array(b.buffer.slice(b.byteOffset + 10 + hl, b.byteOffset + 10 + hl + w * h * c * 4)); return { h, w, c, a }; };
const enc = async (src, out, blur) => {
  if (!fs.existsSync(src)) return;
  const { w, h, a } = npy(src); const d = Buffer.alloc(w * h * 3);
  for (let i = 0; i < a.length; i++) d[i] = Math.min(255, Math.round(Math.sqrt(Math.min(1, Math.max(0, a[i]))) * 255));
  let s = sharp(d, { raw: { width: w, height: h, channels: 3 } }).flip();
  if (blur) s = s.median(3);
  await s.webp({ lossless: true, nearLossless: true, quality: 60, effort: 4 }).toFile(out); console.log(kb(out));
};
await Promise.all([enc(`${C}/${name}_lm.npy`, `${O}/${name}_lm.webp`, true), enc(`${C}/${name}_probe.npy`, `${O}/${name}_probe.webp`, false)]);
if (fs.existsSync(`${C}/${name}.layout.json`)) fs.writeFileSync(`${O}/${name}.layout.json`, JSON.stringify(JSON.parse(fs.readFileSync(`${C}/${name}.layout.json`))));
console.log(kb(`${O}/${name}.glb`), `textures ${texs.length}: ${inB >> 10} -> ${outB >> 10} KB`);
