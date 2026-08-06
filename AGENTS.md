# AGENTS.md

House libraries for the zeroxsolutions platform. Five published packages, no deployables.

## Test runner - migration in flight

The workspace is moving from **jest** to **vitest**, the runner AffiTrack (the only consumer)
already uses. Two runners is not the steady state and not a deliberate split.

| Project | Runner |
| --- | --- |
| `@zeroxsolutions/routing` | vitest |
| `@zeroxsolutions/typeid` | vitest |
| `@zeroxsolutions/cosmic` | vitest |
| `@zeroxsolutions/db` | vitest |
| `@zeroxsolutions/jsonapi` | vitest |

**What closes the split:** every project on vitest, the jest dependencies and every
`jest.config.cts` / `.spec.swcrc` / `jest.preset.js` removed, and this section deleted - leaving only
the steady-state statement below.

Two things the migration measured that a later reader would otherwise re-derive:

- **`@nx/vitest:configuration` emits no `references` entry and has no option for one.** A project's
  `tsconfig.spec.json` needs `{ "path": "./tsconfig.lib.json" }` or `typecheck` fails TS6307 - the
  spec program cannot see the sources its specs import. Restored by hand per project, with the
  refusal named at the declaration.
- **Pass `--testEnvironment=node`.** The generator defaults to `jsdom` and installs it; these are
  backend libraries and none of them wants a DOM.

## Steady state

One runner (vitest, via `@nx/vitest`), and four gate targets - `lint typecheck build test` - in
`.husky/pre-commit`. `typecheck` is the one that reads a spec file: the lib build excludes `*.spec.ts`
and the test runner's transpiler strips types without checking them.
