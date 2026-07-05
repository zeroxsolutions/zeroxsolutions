import nx from '@nx/eslint-plugin';
// Mechanized rule gates (vendored from ts-js-best-practices plugin — see
// configs/ci-package-gates.md + openspec mechanize-rules-into-gates).
import cleanCode from './configs/eslint.config.clean-code.mjs';
import tsStrict from './configs/eslint.config.ts-strict.mjs';
import docs from './configs/eslint.config.docs.mjs';
import modules from './configs/eslint.config.modules.mjs';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    // Vendored tool configs are not repo source — don't lint them with repo rules.
    ignores: ['**/dist', '**/out-tsc', 'configs/**'],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: [
            {
              sourceTag: '*',
              onlyDependOnLibsWithTags: ['*'],
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
  // ── Mechanized rule gates (composed last so this layer wins) ──────────────
  ...cleanCode, //  size/naming (solid-srp, clean-small-focused-functions, …)
  ...tsStrict, //   types-/style-/async-/error- (no-explicit-any, eqeqeq, …)
  ...docs, //       docs-tsdoc-public-api + jsdoc/tsdoc house style
  ...modules, //    api-named-exports-only, module-*, runtime-no-node-builtins
];
