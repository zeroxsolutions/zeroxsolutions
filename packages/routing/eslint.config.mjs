import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}',
            // Spec fixtures, which tsconfig.lib.json leaves out of the build, so what they import is a dev dependency.
            '{projectRoot}/src/**/*.testing.ts',
          ],
          // nuqs/server imports React and declares it a peer, so the app's React is the one it must read; no file here imports 'react' itself.
          ignoredDependencies: ['react'],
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
