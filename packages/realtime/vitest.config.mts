import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defaultExclude, defineConfig } from 'vitest/config';

/**
 * Two projects, one runner. Everything the package holds is pure but for the Durable Object, and the two
 * entry-point specs read `package.json` and the source tree off disk - so the node project is the default
 * and the workerd one takes the specs named for it, which are the ones whose subject is the runtime itself.
 */
const WORKERD_SPECS = 'src/**/*.workerd.spec.ts';

/** How long the stand-in SFU takes to answer, in milliseconds - the width of the window a room awaits in. */
const SFU_LATENCY_MS = 25;

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/packages/realtime',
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
          name: '@zeroxsolutions/realtime',
          globals: true,
          environment: 'node',
          include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
          exclude: [...defaultExclude, WORKERD_SPECS],
        },
      },
      {
        plugins: [
          cloudflareTest({
            main: './test/room-worker.ts',
            miniflare: {
              compatibilityDate: '2026-08-15',
              durableObjects: { ROOM: 'HarnessRoom' },
              // The stand-in SFU. Every outbound fetch is answered here, so the suite reaches no network.
              // It answers slowly on purpose: a real SFU is a round trip, and the window a concurrency spec
              // measures is exactly how long the room spends awaiting one.
              outboundService: async (): Promise<Response> => {
                await new Promise((resolve) => setTimeout(resolve, SFU_LATENCY_MS));
                return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
              },
            },
          }),
        ],
        test: {
          name: '@zeroxsolutions/realtime (workerd)',
          globals: true,
          include: [WORKERD_SPECS],
        },
      },
    ],
  },
}));
