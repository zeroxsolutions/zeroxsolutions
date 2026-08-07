## 1. Clear the way for the fourth target

- [x] 1.1 Raise `@types/node` to `^24`, the major `.tool-versions` pins (`nodejs 24.14.1`). Confirm
      the two `node:sqlite` TS2591 errors clear, and that no project gained an error from the jump.
      Commit alone - a four-major bump touching every project deserves its own revert.
      Done at `^24.13.3`. The jump DID gain errors: three TS2345 in the same spec, because a typed
      `node:sqlite` makes the fake's use of it checkable for the first time. Fixed at the seam.
- [x] 1.2 Fix `db`'s remaining error: the unused `id` in `base/d1/unit-of-work.spec.ts:113`.
- [x] 1.3 `identity` removed in a preceding commit, taking its two `src/bindings/hono.spec.ts` errors
      with it. Five projects remain.
- [x] 1.4 Confirm `pnpm nx run-many -t typecheck` is green across the five remaining projects.

## 2. Close the gate

- [x] 2.1 Add `typecheck` to `.husky/pre-commit`, between `lint` and `build`.
- [x] 2.2 Prove it refuses: reintroduce one error fixed in section 1, attempt a commit, confirm the
      hook rejects it and names the file and line, remove the error, confirm the commit proceeds.
      Proven in three steps, not two: the error was first committed successfully under the
      three-target hook, so the hole is observed rather than asserted. Output in the 2.1 commit body.

## 3. Move the runner, project by project

- [x] 3.1 Install `vitest` and `@nx/vitest` at the root and register `@nx/vitest` once in `nx.json`
      with `testTargetName: test`. One registration, not AffiTrack's two - it needs the second only
      for its `*-e2e` projects, and this workspace has none.
      Done via `nx add @nx/vitest@23.1.1`, whose init generator wrote the registration. It carries a
      `ciTargetName: test-ci` AffiTrack's older 23.0.1 registration lacks - kept as generated.
- [x] 3.2 `routing` (3 tests): `nx g @nx/vitest:configuration --dry-run` first, read the file list,
      then run it; delete `jest.config.cts` and `.spec.swcrc`; all four targets green; commit.
- [x] 3.3 `typeid` (13 tests), same sequence.
- [x] 3.4 `cosmic` (13 tests), same sequence.
- [x] 3.5 `db` (41 tests), same sequence.
- [x] 3.6 `jsonapi` (136 tests), same sequence. Largest last, so a systemic problem surfaces on the
      3-test project rather than the 136-test one.

## 4. Remove what jest left

- [x] 4.1 Drop `jest`, `@swc/jest`, `ts-jest`, `@types/jest`, `jest-environment-node` and `jest-util`
      from the root; confirm no `jest.config.cts`, `.spec.swcrc`, or `jest.preset.js` remains.
- [x] 4.2 Remove the two `eslint-disable` directives eslint already reports as unused in
      `cosmic/jest.config.cts` and `typeid/jest.config.cts` - they go with the files, which clears the
      only two lint warnings the workspace currently emits.

## 5. Collect the payoff

- [x] 5.1 Re-add `@electric-sql/pglite` to `db` and raise the Postgres assertions in
      `utils/filter.spec.ts` from emitted-SQL back to execution.
- [x] 5.2 Run `db`'s whole suite in one command and confirm the PGlite tests and
      `base/d1/unit-of-work.spec.ts` pass together - the pair jest could not satisfy at once.
- [x] 5.3 Update `openspec/changes/json-api-query-surface/design.md`, whose "Confirmed API shapes"
      section records that an in-process Postgres cannot run here. That stops being true at 5.2.

## 6. Record where the split ended

- [x] 6.1 While sections 3 to 5 are in flight, keep an `AGENTS.md` naming which projects have moved
      and what closes the split.
- [x] 6.2 Once every project has moved, reduce it to the steady-state statement: one runner, vitest,
      and the four gate targets. A document written as temporary scaffolding is the kind that
      survives stale.

## 7. Validation

- [x] 7.1 Assertion counts per project match before and after: 3 / 13 / 13 / 41 / 136, 206 in total -
      measured after the `identity` removal, not derived from the earlier 233. A drop is a silently
      skipped suite, which reads as a faster test run.
      After: 3 / 13 / 13 / **42** / 136 = 207. Nothing dropped; `db` gained one, the Postgres
      metacharacter case added at 5.1. Every other project is identical.
- [x] 7.2 No spec file gained an import. `globals: true` is what makes this a config change rather
      than a 30-file edit; an added `import { describe }` means the config is wrong.
      Verified across the five move commits: exactly one source line changed workspace-wide,
      `jest.spyOn` -> `vi.spyOn`. No import added anywhere.
- [x] 7.3 All four targets green after every individual project move, not only after the last.
- [x] 7.4 Rule-audit the diff in both directions before each commit.
