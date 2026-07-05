/**
 * MODULE + PUBLIC-API discipline layer for the ts-js-best-practices stack.
 *
 * Why this file exists: module/entry hygiene is invisible inside the file the
 * model has open — a default export, a `node:` builtin in isomorphic code, a
 * missing extension all "work" locally and break a consumer. Executable form of:
 *   api-named-exports-only          -> import/no-default-export
 *   module-no-default-from-entry    -> import/no-default-export (entry)
 *   module-explicit-extensions      -> import/extensions  (mostly already forced
 *                                      by moduleResolution:nodenext in the tsconfig
 *                                      baseline — this is belt-and-suspenders)
 *   runtime-no-node-builtins-isomorphic -> no-restricted-imports(node:*)
 *
 * Peer deps: eslint >= 9   eslint-plugin-import >= 2.31 (flat-config support)
 *
 * Usage — flat config, composed after your base + ts-strict layers:
 *   import modules from './configs/eslint.config.modules.mjs'
 *   export default [ ...modules ]
 *
 * NOTE on the node-builtins rule: it is correct ONLY for ISOMORPHIC packages
 * (must run on Workers/browser + Node). For a Node-only package, turn the
 * `no-restricted-imports` rule off in that package's config — it is a
 * per-package decision, so it ships as "warn" and is documented, not blanket-error.
 * Severity "warn"; promote to "error" in CI once clean.
 */
import importPlugin from 'eslint-plugin-import'

const SOURCE = ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}']
const TS = ['**/*.{ts,tsx,mts,cts}']
// Files that legitimately need a default export (tool configs, some framework
// entry conventions). Named-exports discipline is relaxed here.
const DEFAULT_EXPORT_OK = [
  '**/*.config.{ts,js,mjs,cjs}',
  '**/eslint.config.mjs',
  '**/*.stories.{ts,tsx}',
]

export default [
  {
    files: SOURCE,
    plugins: { import: importPlugin },
    rules: {
      // Named exports only — a package's public surface is a set of named
      // symbols, not one default blob (api-named-exports-only,
      // module-no-default-from-entry). Tree-shakeable, greppable, rename-safe.
      'import/no-default-export': 'warn',

      // No Node builtins in isomorphic code (runtime-no-node-builtins-isomorphic).
      // See the header NOTE: turn OFF per-package for Node-only libraries.
      'no-restricted-imports': [
        'warn',
        {
          patterns: [
            {
              group: ['node:*'],
              message:
                'No Node builtins in isomorphic code — use a Web-standard API or inject the capability (runtime-no-node-builtins-isomorphic). Turn this rule off for a Node-only package.',
            },
          ],
        },
      ],
    },
  },

  // Explicit `.js` extensions on relative imports (module-explicit-extensions).
  // Largely already enforced by moduleResolution:nodenext at typecheck; this
  // catches it at lint time too. Scoped to TS.
  {
    files: TS,
    plugins: { import: importPlugin },
    rules: {
      'import/extensions': ['warn', 'ignorePackages', { js: 'always', ts: 'never', tsx: 'never' }],
    },
  },

  // Config/entry files may default-export.
  {
    files: DEFAULT_EXPORT_OK,
    rules: { 'import/no-default-export': 'off' },
  },
]
