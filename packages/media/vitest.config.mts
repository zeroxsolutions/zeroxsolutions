import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defaultExclude, defineConfig } from 'vitest/config';

/** The specs that reach a binding, which only the Workers runtime provides. */
const WORKERD_SPECS = 'src/**/*.workerd.spec.ts';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/packages/media',
  test: {
    watch: false,
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
    projects: [
      {
        test: {
          name: '@zeroxsolutions/media',
          globals: true,
          environment: 'node',
          include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: [...defaultExclude, WORKERD_SPECS],
        },
      },
      {
        plugins: [
          cloudflareTest({
            miniflare: {
              compatibilityDate: '2026-08-20',
              compatibilityFlags: ['nodejs_compat'],
              // The runtime's own local R2 namespace and offline Images binding.
              r2Buckets: ['IMAGE_BUCKET'],
              images: { binding: 'IMAGES' },
            },
          }),
        ],
        test: {
          name: '@zeroxsolutions/media (workerd)',
          globals: true,
          include: [WORKERD_SPECS],
          // Every case re-encodes through sharp in the Node process beside the isolate.
          testTimeout: 30_000,
        },
      },
    ],
  },
}));
