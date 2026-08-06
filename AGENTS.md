# AGENTS.md

House libraries for the zeroxsolutions platform. Five published packages, no deployables.

## Test runner and gate

One runner: **vitest**, via `@nx/vitest`, the runner AffiTrack (the only consumer) also uses. Four
gate targets - `lint typecheck build test` - in `.husky/pre-commit`. `typecheck` is the one that
reads a spec file: the lib build excludes `*.spec.ts` and the runner's transpiler strips types
without checking them, so without it a type error in a spec passes every check this repo runs.

Adding a project, two things `@nx/vitest:configuration` will not do for you:

- **It emits no `references` entry and has no option for one.** Add
  `{ "path": "./tsconfig.lib.json" }` to the project's `tsconfig.spec.json` or `typecheck` fails
  TS6307 - the spec program cannot see the sources its specs import.
- **Pass `--testEnvironment=node`.** It defaults to `jsdom` and installs it; these are backend
  libraries and none of them wants a DOM.
