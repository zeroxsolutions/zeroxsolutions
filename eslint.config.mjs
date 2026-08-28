import nx from '@nx/eslint-plugin';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: ['**/dist', '**/out-tsc', '**/vitest.config.*.timestamp*'],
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
    files: ['**/*.ts', '**/*.tsx', '**/*.cts', '**/*.mts', '**/*.js', '**/*.jsx', '**/*.cjs', '**/*.mjs'],
    rules: {
      // Only the invisible half of the plain-ASCII rule is mechanical: a zero-width space or a BOM is
      // not something a reviewer fails to catch, it is something no reviewer can catch, and it corrupts
      // grep and diffs downstream. The visible glyphs get no check at all - a person reaching for a key
      // does not type an em dash, so a hook would tax every human commit for what only an agent emits.
      'no-irregular-whitespace': 'error',
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Without one, a change inside a body rewrites the .d.ts a consumer compiles against.
      // typescript-eslint ships this in no preset (8.63.0), so taking it is the house's own call.
      '@typescript-eslint/explicit-function-return-type': 'error',
    },
  },
];
