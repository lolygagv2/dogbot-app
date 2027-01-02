import { defineConfig } from 'vitest/config';
export default defineConfig({ root: '..', cacheDir: 'simulator/.cache/vitest', test: { globals: true, include: ['test/simulator_web/**/*.test.mts'], testTimeout: 60000 }, server: { fs: { allow: ['..'] } } });
