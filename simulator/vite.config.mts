import { defineConfig } from 'vite';
// The build goes straight into the Flutter app's assets. WIMZ_OUT=dist makes a copy for a website instead.
// three.js also emits its own copy of the Basis transcoder; the patched one in public/basis is the one in use.
const oneTranscoder = { name: 'one-transcoder', generateBundle(_: unknown, b: Record<string, unknown>): void { for (const k of Object.keys(b)) if (k.includes('basis_transcoder')) delete b[k]; } };
export default defineConfig({ plugins: [oneTranscoder], base: './', server: { port: 5173, strictPort: true }, build: { outDir: process.env.WIMZ_OUT ?? '../assets/simulator', emptyOutDir: true, assetsDir: 'app', target: ['safari15', 'chrome100'], modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1200 } });
