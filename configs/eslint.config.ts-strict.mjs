/**
 * TYPE + STYLE strictness layer for the ts-js-best-practices stack.
 *
 * Why this file exists: these are correctness/consistency defaults a model
 * routinely forgets mid-generation — an `any` slips into a public signature, a
 * `==` sneaks in, a promise floats. Each maps 1:1 to a typescript-eslint / core
 * rule, so a linter enforces them deterministically. Executable form of:
 *   types-no-any-in-public-api      -> @typescript-eslint/no-explicit-any
 *   types-import-export-type        -> consistent-type-imports / -exports
 *   types-no-namespace              -> no-namespace, triple-slash-reference
 *   types-no-enum-prefer-as-const   -> no-restricted-syntax(enum), prefer-literal-enum-member
 *   style-strict-equality           -> eqeqeq
 *   style-const-default             -> prefer-const, no-var
 *   style-no-mutation               -> no-param-reassign (full immutability = eslint-plugin-functional, opt-in)
 *   async-no-floating-promises      -> @typescript-eslint/no-floating-promises  (needs type info)
 *   error-no-swallow                -> no-empty(catch), no-useless-catch, only-throw-error (needs type info)
 *   obs-no-direct-stdio             -> no-console
 *
 * Peer deps: eslint >= 9   typescript-eslint >= 8   typescript >= 5
 *
 * Usage — flat config, composed after your base layer:
 *   import tseslint from 'typescript-eslint'
 *   import tsStrict from './configs/eslint.config.ts-strict.mjs'
 *   export default tseslint.config(...tseslint.configs.recommended, ...tsStrict)
 *
 * Two tiers: the SYNTACTIC block needs no tsconfig; the TYPE-AWARE block needs
 * `parserOptions.projectService` (a resolvable tsconfig). If you don't run
 * type-aware lint, drop only the last block — the rest still enforces.
 * Severity "warn"; promote to "error" in CI once clean.
 */
import tseslint from 'typescript-eslint'

const SOURCE = ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}']
const TS = ['**/*.{ts,tsx,mts,cts}']
const TESTS = ['**/*.{test,spec}.{ts,tsx,js,jsx}', '**/__tests__/**']

export default [
  // ── 1. Syntactic style (all source, no type info) ─────────────────────────
  {
    files: SOURCE,
    rules: {
      // Reference equality, not coercion — `==` only for the `== null` idiom
      // (style-strict-equality).
      eqeqeq: ['warn', 'always', { null: 'ignore' }],
      // Default to `const`; `let` only when reassigned; never `var`
      // (style-const-default).
      'prefer-const': 'warn',
      'no-var': 'warn',
      // Don't mutate inputs — the enforceable core of style-no-mutation (full
      // immutability needs eslint-plugin-functional; left opt-in to keep deps minimal).
      'no-param-reassign': ['warn', { props: true }],
      // A library doesn't write to stdio directly — inject a logger
      // (obs-no-direct-stdio). Relaxed in tests below.
      'no-console': 'warn',
      // Never silently swallow — an empty catch hides failures (error-no-swallow).
      'no-empty': ['warn', { allowEmptyCatch: false }],
      'no-useless-catch': 'warn',
    },
  },

  // ── 2. Type & import syntax (TS, no type info) ────────────────────────────
  {
    files: TS,
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // No `any` bleeding into the API (types-no-any-in-public-api). Repo-wide is
      // the pragmatic gate; the highest-value target is exported signatures.
      '@typescript-eslint/no-explicit-any': 'warn',
      // `import type` vs `import` is explicit and separated (types-import-export-type),
      // which pairs with verbatimModuleSyntax in the tsconfig baseline.
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      // No `namespace` / triple-slash (types-no-namespace) — ES modules instead.
      '@typescript-eslint/no-namespace': 'warn',
      '@typescript-eslint/triple-slash-reference': 'warn',
      // Prefer `as const` object + union over `enum` (types-no-enum-prefer-as-const):
      // enums break isolatedModules (const enum) and add runtime weight.
      'no-restricted-syntax': [
        'warn',
        {
          selector: 'TSEnumDeclaration',
          message:
            'Prefer an `as const` object + a union type over `enum` (types-no-enum-prefer-as-const).',
        },
      ],
      '@typescript-eslint/prefer-literal-enum-member': 'warn',
    },
  },

  // ── 3. TYPE-AWARE (TS, needs parserOptions.projectService) ────────────────
  // Drop ONLY this block if you don't run type-aware lint. These cannot be
  // computed syntactically.
  {
    files: TS,
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // Every promise is awaited / returned / explicitly voided
      // (async-no-floating-promises) — the highest-value async correctness gate.
      '@typescript-eslint/no-floating-promises': 'warn',
      // Throw Errors, not strings/objects (error-no-swallow / typed errors).
      '@typescript-eslint/only-throw-error': 'warn',
      // `export type` for type-only re-exports (types-import-export-type).
      '@typescript-eslint/consistent-type-exports': 'warn',
    },
  },

  // ── 4. Test relaxations ───────────────────────────────────────────────────
  {
    files: TESTS,
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'no-restricted-syntax': 'off',
    },
  },
]
