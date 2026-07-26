import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    // Core must stay provider- and framework-agnostic: no SDK or framework
    // imports inside `src/core`. The agnostic surface is the contract; a leak
    // here breaks the provider-swap story (spec: identity-core). The same rule
    // guards `index.ts` (the `.` entry) since it is the core barrel.
    files: ['src/core/**/*.ts', 'src/index.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@clerk/backend', message: 'core must stay provider-agnostic; move this into src/providers/clerk.ts' },
            { name: 'firebase-admin', message: 'core must stay provider-agnostic; move this into src/providers/firebase.ts' },
            { name: 'firebase-admin/auth', message: 'core must stay provider-agnostic; move this into src/providers/firebase.ts' },
            { name: 'hono', message: 'core must stay framework-agnostic; move this into src/bindings/hono.ts' },
            { name: 'hono/factory', message: 'core must stay framework-agnostic; move this into src/bindings/hono.ts' },
            { name: 'next', message: 'core must stay framework-agnostic; move this into a future ./next binding' },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: ['{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}'],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
  {
    ignores: ['**/out-tsc'],
  },
];
