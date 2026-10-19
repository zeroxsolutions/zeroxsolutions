import { defineConfig } from 'vitest/config';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/packages/db',
  test: {
    name: '@zeroxsolutions/db',
    watch: false,
    globals: true,
    environment: 'node',
    // A postgres container, and its image pull on a cold machine, outrun vitest's 5s default.
    testTimeout: 180_000,
    hookTimeout: 180_000,
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
