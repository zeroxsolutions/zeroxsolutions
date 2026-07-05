/**
 * Clean-code STRUCTURAL + NAMING enforcement layer for the ts-js-best-practices stack.
 *
 * Why this file exists: models are unreliable at *file decomposition* and
 * *naming* because nothing forces those at generation time — they optimize for
 * "works" inside the file they already have open. A linter does force it. This
 * config makes the two highest-value clean-code defaults mechanical:
 *   1. file / function size  -> the author must split instead of piling into one file
 *   2. naming convention     -> consistent, intent-revealing identifiers
 * It is the executable form of these code-quality rules:
 *   solid-srp-module-cohesion, clean-small-focused-functions,
 *   clean-intention-revealing-names, smell-long-parameter-list, structure-*.
 *
 * Peer deps in the consuming project:
 *   eslint >= 9     typescript-eslint >= 8     typescript >= 5
 *
 * Usage — flat config, in your project's eslint.config.mjs:
 *   import tseslint from 'typescript-eslint'
 *   import cleanCode from './configs/eslint.config.clean-code.mjs'
 *   export default tseslint.config(
 *     ...tseslint.configs.recommended,
 *     ...cleanCode,            // last, so this layer's rules win
 *   )
 *
 * Every threshold is justified inline (the code-quality skill bans voodoo
 * constants). They are conventions, not law — tune to your codebase. Severity is
 * "warn": these guide the author toward splitting/renaming, they are not
 * correctness bugs. Promote to "error" in CI once the tree is clean.
 *
 * Type info is NOT required: none of the selectors used here need a tsconfig
 * `project`, so this stays fast and needs no extra wiring.
 */
import tseslint from 'typescript-eslint'

const SOURCE = ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}']
const TS = ['**/*.{ts,tsx,mts,cts}']
const TESTS = ['**/*.{test,spec}.{ts,tsx,js,jsx}', '**/__tests__/**']

export default [
  // ── 1. File & function decomposition (all source) ─────────────────────────
  // This is the layer that stops "everything in one file". When a file or
  // function trips a cap, the fix is to SPLIT along a responsibility seam, not
  // to bump the number.
  {
    files: SOURCE,
    rules: {
      // Past ~300 lines a file almost always serves more than one reason to
      // change — split along the seams (solid-srp-module-cohesion).
      'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],

      // A function past ~50 lines mixes more than one level of abstraction;
      // extract (clean-small-focused-functions). The skill's prose guidance is
      // ~40 — 50 here leaves headroom so a warning means "genuinely too long".
      // Tighten to 40 to enforce the skill strictly.
      'max-lines-per-function': [
        'warn',
        { max: 50, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],

      // Cyclomatic complexity > 10 (McCabe) is hard to test exhaustively and
      // usually hides a missing abstraction or an unmodeled state machine.
      complexity: ['warn', { max: 10 }],

      // Nesting beyond this is the arrow anti-pattern -> guard clauses /
      // extraction (clean-small-focused-functions, function-early-return-guard).
      // Skill guidance is ~3; 4 is the pragmatic default — tighten to 3 to match
      // the skill exactly.
      'max-depth': ['warn', 4],

      // More than 4 positional params -> options object; named, optional,
      // order-free (smell-long-parameter-list).
      'max-params': ['warn', 4],

      // A "god" file with many top-level classes is a misc bucket. Off by
      // default upstream; uncomment to push "one class, its own file".
      // 'max-classes-per-file': ['warn', 1],
    },
  },

  // ── 2. Naming (TS/TSX) ────────────────────────────────────────────────────
  // Intent-revealing, consistent identifiers (clean-intention-revealing-names,
  // structure-naming-conventions). naming-convention is a typescript-eslint
  // rule, so it is scoped to TS files; the size rules above still cover plain JS.
  {
    files: TS,
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      camelcase: 'off', // superseded by naming-convention below

      '@typescript-eslint/naming-convention': [
        'warn',
        // Catch-all: camelCase unless a more specific selector overrides.
        { selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
        // Vars: camelCase; UPPER_CASE module constants; PascalCase for exported
        // const components / factories (React) and class-like values.
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        // Functions: camelCase, plus PascalCase for React components / HOCs.
        { selector: 'function', format: ['camelCase', 'PascalCase'] },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        // Types / interfaces / enums / type params: PascalCase.
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase'] },
        // Don't fight external API shapes: object/type properties may be anything
        // (snake_case JSON keys, quoted keys, HTTP header names).
        { selector: ['objectLiteralProperty', 'typeProperty'], format: null },
        // Default/namespace imports vary by library.
        { selector: 'import', format: ['camelCase', 'PascalCase'] },
      ],

      // Identifiers must be pronounceable & >= 2 chars. Exceptions are the
      // genuinely-conventional short names (loop indices, coords, comparator
      // args, event/error, throwaway).
      'id-length': [
        'warn',
        // `c` is the near-universal Hono context param; `e` error/event, `t` the
        // i18n/translate fn — all idiomatic single-letter conventions.
        { min: 2, exceptions: ['i', 'j', 'k', 'x', 'y', 'z', 'a', 'b', 'c', 'e', 't', '_'] },
      ],

      // Ban vague "container" names that defeat intent-revealing naming.
      // NOTE: `data` is deliberately NOT banned — TanStack Query / `fetch`
      // legitimately destructure `data`; banning it would fight
      // reactjs-best-practices. Same reasoning keeps common `e`/`err` allowed.
      'id-denylist': [
        'warn',
        'manager',
        'helper',
        'util',
        'utils',
        'temp',
        'tmp',
        'foo',
        'bar',
        'baz',
        'stuff',
        'things',
        'obj',
        'val',
      ],
    },
  },

  // ── 3. Test relaxations ───────────────────────────────────────────────────
  // describe/it blocks are legitimately long and group many cases per file.
  {
    files: TESTS,
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
    },
  },

  // ── Optional add-on (not enabled — needs an extra plugin) ─────────────────
  // Enforcing *filenames* (ban `utils.ts`, force kebab-case) is not possible
  // with core ESLint / typescript-eslint. If you want it, add
  // `eslint-plugin-unicorn` and enable:
  //   'unicorn/filename-case': ['warn', { case: 'kebabCase' }]
  //   'unicorn/prevent-abbreviations': 'warn'
  // (structure-naming-conventions). Left out here to keep peer deps minimal.
]
