/**
 * DOC-SURFACE enforcement layer for the ts-js-best-practices stack.
 *
 * Why this file exists: docs drift because nothing forces them at generation
 * time — a model writes the code and moves on; a stub README and an
 * undocumented export both "work". A linter forces the doc surface to exist and
 * to say something. This is the executable form of these rules:
 *   docs-tsdoc-public-api  (TSDoc on every public export = the API SSOT)
 *   clean-doc-public-surface       (WHEN/WHAT to document — the public surface)
 *   clean-jsdoc-house-style        (the canonical skeleton + fixed tag order)
 *   clean-jsdoc-no-type-duplication (intent, never types — no {Type} in .ts)
 *
 * The ruleset below is exactly the one `clean-jsdoc-house-style` prints, plus
 * `require-jsdoc` scoped to the *public surface* (exports) for
 * `clean-doc-public-surface`. TSDoc-on-exports compiles into the shipped
 * `.d.ts` — the version-accurate API reference a consumer (or agent) reads.
 * The README then LINKS to that surface instead of restating it (which drifts).
 *
 * Peer deps in the consuming project:
 *   eslint >= 9   eslint-plugin-jsdoc >= 50   eslint-plugin-tsdoc >= 0.4
 *
 * Usage — flat config, composed in your project's eslint.config.mjs:
 *   import docs from './configs/eslint.config.docs.mjs'
 *   export default [ ...docs ]   // after your base + ts-strict layers
 *
 * Severity is "warn" (guides the author); promote to "error" in CI once the
 * public surface is documented. Type info is NOT required.
 */
import jsdoc from 'eslint-plugin-jsdoc'
import tsdoc from 'eslint-plugin-tsdoc'

const TS = ['**/*.{ts,tsx,mts,cts}']
const TESTS = ['**/*.{test,spec}.{ts,tsx,js,jsx}', '**/__tests__/**']

export default [
  // Base: the TS-aware recommended jsdoc set (no-types, check-param-names,
  // valid-types…). Scoped to TS below so `.js` (@ts-check) keeps its type tags.
  jsdoc.configs['flat/recommended-typescript'],

  {
    files: TS,
    plugins: { tsdoc },
    rules: {
      // ── House style: content + order (clean-jsdoc-house-style) ────────────
      'tsdoc/syntax': 'warn', //                              valid TSDoc syntax
      'jsdoc/sort-tags': 'warn', //                           the fixed tag order
      'jsdoc/require-hyphen-before-param-description': 'warn',
      'jsdoc/informative-docs': 'warn', //     rejects "the id" / echo descriptions
      'jsdoc/no-types': 'error', //     ban {Type} in .ts (clean-jsdoc-no-type-duplication)
      'jsdoc/require-returns-description': 'warn', // IF you write @returns, make it mean something
      'jsdoc/tag-lines': ['warn', 'never', { startLines: 1 }], // blank line after summary

      // The house style OMITS redundant tags — "if a @param/@returns line would
      // only repeat the name/type, delete it" (clean-jsdoc-house-style). So DON'T
      // force a tag per parameter / a @returns on every function (the
      // recommended-typescript base does). Require the DOC to EXIST on the public
      // surface (require-jsdoc, below) and be informative — not tag-completeness.
      'jsdoc/require-param': 'off',
      'jsdoc/require-returns': 'off',
      // TSDoc writes `@throws {@link ErrorType}` (an inline link — see the house
      // skeleton), NOT a jsdoc `@throws {Type}` block. jsdoc/require-throws-type
      // demands the latter, so it conflicts with the house style — `tsdoc/syntax`
      // validates the `{@link}` form instead.
      'jsdoc/require-throws-type': 'off',

      // ── Require docs on the PUBLIC surface (clean-doc-public-surface,
      //    docs-tsdoc-public-api). publicOnly → only exported/public symbols
      //    must be documented; internal helpers are exempt. This is the rule
      //    that turns "TSDoc is the API SSOT" from advice into a gate.
      'jsdoc/require-jsdoc': [
        'warn',
        {
          publicOnly: true,
          enableFixer: false,
          // `require` covers functions/classes; `contexts` adds exported
          // types/interfaces/consts. Each context is `ExportNamedDeclaration > X`
          // (a DIRECT-child selector) so it matches ONLY top-level `export` decls —
          // NOT in-method `const`/`let` locals inside an exported class (a bare
          // `VariableDeclaration` context flags every local, which is wrong), and
          // NOT the same symbol twice (listing both `X` and `ExportNamedDeclaration > X`
          // double-reports). Interface/class METHOD signatures are intentionally
          // not required — the exported type + signature already document them.
          require: { FunctionDeclaration: true, ClassDeclaration: true },
          contexts: [
            'ExportNamedDeclaration > TSInterfaceDeclaration',
            'ExportNamedDeclaration > TSTypeAliasDeclaration',
            'ExportNamedDeclaration > VariableDeclaration',
          ],
        },
      ],
    },
  },

  // Tests don't document a public surface.
  {
    files: TESTS,
    rules: {
      'jsdoc/require-jsdoc': 'off',
      'jsdoc/require-returns-description': 'off',
    },
  },
]
