## Completion Decision

complete - all 23 tasks done. `lint typecheck build test` green across all five projects, 207
assertions. The gate now runs four targets and has been observed refusing a commit.

Not released. The `nx release` specifier anomaly is still unresolved and is its own change.

## Commands Run

- `pnpm nx run-many -t lint typecheck build test --skip-nx-cache` - after every project move, five
  times, plus at each section boundary. Green at each.
- `pnpm nx test @zeroxsolutions/<project> --skip-nx-cache` - per-project counts, before and after.
- `nx add @nx/vitest@23.1.1`, then `nx g @nx/vitest:configuration --project <p>
  --testEnvironment=node`, dry-run first each time.
- `pnpm remove -w jest @swc/jest ts-jest @types/jest jest-environment-node jest-util @nx/jest`

## Assertion Counts

| Project | jest | vitest |
| --- | --- | --- |
| routing | 3 | 3 |
| typeid | 13 | 13 |
| cosmic | 13 | 13 |
| db | 41 | 42 |
| jsonapi | 136 | 136 |
| **total** | **206** | **207** |

Nothing dropped. `db` gained one - the Postgres metacharacter case added at 5.1.

## The Gate, Proven by Failing

Three steps rather than two, so the hole is observed rather than asserted.

1. With the three-target hook, a commit carrying `TS6138` was **accepted** (`cfc404a`, discarded).
   That is the hole: `typecheck` is the only target that reads a spec file.
2. With `typecheck` added, the same commit was refused:

   ```
   src/base/d1/unit-of-work.spec.ts:114:32 - error TS6138: Property 'id' is declared but its
   value is never read.
   Failed tasks: - @zeroxsolutions/db:typecheck
   husky - pre-commit script failed (code 1)
   ```

3. Removing the error let that very commit through (`a8e8b55`).

## Mutations Run

Each restored to green afterwards.

- **`vi.spyOn` still observes.** Inverting `expect(batchSpy).not.toHaveBeenCalled()` fails with
  `expected "batch" to be called at least once`. Without this the swap could have left a spy that
  passes vacuously, which is the one way a runner rename can silently weaken an assertion.
- **The Postgres case-insensitivity assertion discriminates the dialect.** Forcing
  `caseInsensitiveOperator: false` fails it with `expected [ '2' ] to deeply equal [ '1', '2' ]`
  while every SQLite test stays green - so it is testing `ilike`, not passing for some other reason.

## Findings

Three things measured that the artifacts had wrong or did not anticipate.

1. **Raising `@types/node` took the error count from 3 to 4, not to 1.** An untyped `node:sqlite`
   made the D1 fake's *use* of it uncheckable too; three `bind`/`run`/`all` sites passing `unknown[]`
   where `SQLInputValue[]` is required became visible the moment declarations arrived. Six errors were
   really in the tree. Fixed by narrowing the fake at its own seam - D1 declares `unknown[]`,
   `node:sqlite` accepts less, and adapting between them is what the fake is for.
2. **`@nx/vitest:configuration` emits no `references` entry and has no option for one.** Without
   `{ "path": "./tsconfig.lib.json" }` in `tsconfig.spec.json`, `typecheck` fails TS6307 - the spec
   program cannot see the sources its specs import. Settled against AffiTrack's working vitest
   config rather than by reasoning. Restored by hand in all five projects, each carrying the refusal
   at the declaration.
3. **The generator defaults to `jsdom` and installs it.** These are backend libraries;
   `--testEnvironment=node` is required on every run.

One spec change, reported rather than made quietly: `jest.spyOn` -> `vi.spyOn`, the only `jest.*`
call in the workspace. That is a runner API name, not an assertion - the assertion it feeds is
unchanged, and `vi` is a vitest global so no import was added.

## Residual Risks

- **`@nx/vitest`'s generated config uses `__dirname`**, which Vite's future native config loader will
  not support; every test run prints a warning naming `import.meta.dirname` as the fix. It is
  generator output and AffiTrack's config has the same line, so it is left as generated rather than
  hand-patched. It resolves when nx updates its template.
- **`typescript-eslint` 8.56.1 declares `typescript@">=4.8.4 <6.0.0"` and this workspace runs 6.0.3.**
  Pre-existing, from the nx migration, and unrelated to this change - but pnpm prints it on every
  install, so it is easy to mistake for something this change caused.
