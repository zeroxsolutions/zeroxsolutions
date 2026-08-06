## Scope

The whole change: clear the five spec-file type errors, add `typecheck` to the pre-commit hook, move
all six projects from jest to vitest one at a time, remove jest, and collect the one payoff the runner
change buys - a Postgres test that executes.

## Covers

`1.1`-`1.4`, `2.1`-`2.2`, `3.1`-`3.7`, `4.1`-`4.2`, `5.1`-`5.3`, `6.1`-`6.2`, `7.1`-`7.4`, and every
Validation Focus item in `review.md`: VF-gate-refuses, VF-assertion-counts, VF-four-targets-per-step,
VF-pglite-and-uow-together, VF-no-spec-imports.

## Plan Type

full

Every step edits shared root config, one step is blocked on a decision, and the whole method is
"green at each commit" - which only works if each step names its own check.

## Execution Strategy

tdd-required

Only for the gate, which is the change's one new behaviour and is a refusal. The runner move carries
existing tests without changing what they assert; its check is the assertion count, not a new test.

## Ordered Steps

**Phase A - clear the way (the hook still runs three targets, so these can land)**

1. Raise `@types/node` to `^24`. Run typecheck across all six projects and diff the error list against
   today's five. `(1.1)`
2. Fix `db`'s unused `id` at `base/d1/unit-of-work.spec.ts:113`. `(1.2)`
3. **Wait for the `identity` deletion** another session is pushing, and rebase onto it. Its two errors
   leave with the package; edit neither its code nor its tests. `(1.3)`
4. Confirm `nx run-many -t typecheck` is green across the five remaining projects. `(1.4)`

**Phase B - close the gate (red first, and deliberately)**

5. Add `typecheck` to `.husky/pre-commit`. `(2.1)`
6. Reintroduce one error from Phase A, attempt a commit, watch it be refused, remove it, watch the
   commit pass. `(2.2)`

**Phase C - move the runner (each step is a commit, each commit is green on four targets)**

7. Install `vitest` and `@nx/vitest`; register the plugin once in `nx.json`. `(3.1)`
8. `routing` - dry-run, read the file list, generate, delete the jest config, four targets, commit. `(3.2)`
9. `typeid`, then `cosmic`, then `db`, then `jsonapi` - the same sequence each time, ascending by test
   count. `(3.3-3.6)`

**Phase D - remove and collect**

10. Drop the six jest dependencies and every residual config file. `(4.1, 4.2)`
11. Re-add PGlite to `db`; raise the Postgres assertions from emitted-SQL to execution. `(5.1)`
12. Run `db`'s whole suite in one command - PGlite and `unit-of-work.spec.ts` together. `(5.2)`
13. Correct `json-api-query-surface/design.md`, which records that an in-process Postgres cannot run
    here. Step 12 makes that false. `(5.3)`
14. Reduce `AGENTS.md` to its steady state. `(6.2)`

## Validation Per Step

1. The error list shrinks by exactly the two `node:sqlite` TS2591 entries and gains nothing. A new
   error anywhere means the major jump moved something else - report it before continuing.
2. `db` typecheck reports only what step 1 left.
3. `identity` is gone from `nx show projects` and from the workspace globs; nothing in this repo
   referenced it, so nothing else should move.
4. Five projects, zero errors.
5. Hook file lists four targets in order.
6. Red: commit refused, message names file and line. Green: same commit accepted once the error is
   gone. Both observed, not assumed.
7. `nx show project @zeroxsolutions/routing --json` reports a `test` target from the new plugin.
8. `routing`: 3 assertions pass; `lint typecheck build test` all green; no `import { describe }`
   appeared in any spec.
9. Per project: assertion count matches (13 / 13 / 41 / 136), four targets green, no spec import
   added. A project that fails here leaves the previously moved ones green and committable.
10. No `jest` string in any `package.json`; no `jest.config.cts`, `.spec.swcrc` or `jest.preset.js` on
    disk; full gate green.
11. The Postgres tests fail first against the old SQL-shape assertions, then pass once raised.
12. One command, both suites, both green. Separately proves nothing - jest could run either alone.
13. The stale paragraph is gone, not annotated.
14. `AGENTS.md` carries no in-flight section.

## Files / Owners

- `package.json` - `@types/node`, the vitest deps in, the jest deps out
- `.husky/pre-commit` - the fourth target
- `nx.json` - the `@nx/vitest` registration
- `packages/*/vitest.config.mts` - generated, six of them
- `packages/*/tsconfig.spec.json` - `types` moves from `["jest", "node"]` to the vitest set
- `packages/*/jest.config.cts`, `packages/*/.spec.swcrc`, `jest.preset.js` - deleted
- `packages/identity/src/bindings/hono.spec.ts`, `packages/db/src/base/d1/unit-of-work.spec.ts` - the fixes
- `packages/db/src/utils/filter.spec.ts` - Postgres raised to execution
- `openspec/changes/json-api-query-surface/design.md` - the claim step 12 falsifies
- `AGENTS.md` - new, then reduced

## Completion Checkpoint

The hook runs four targets and has been seen refusing a commit. No jest dependency or config file
remains. Every project's `test` target runs vitest and passes the same assertion count it did on jest.
`db` runs PGlite and `unit-of-work.spec.ts` in one green suite. `AGENTS.md` states the steady state
with no in-flight section, and no document still claims an in-process Postgres cannot run here.

Not in scope for completion: any release, and AffiTrack's own `@types/node` mismatch.

## Completion Verification

Verification Mode is retained-required, so the evidence stays executable in the repository:

- **The PGlite-plus-`unit-of-work` pair is a retained test, not a recorded result.** It is the entire
  concrete payoff of the runner change; written down, nobody re-runs it, and the next person to hit a
  jest-shaped constraint will not know it was lifted.
- **The gate's refusal is recorded with its output** - which error was reintroduced, what the hook
  printed, and that removing it let the commit through. A gate nobody has watched refuse is
  indistinguishable from one that is misconfigured.
- **Assertion counts per project, before and after**, in the verification note. The number is the only
  evidence the migration preserved behaviour rather than skipping suites.

## Execution Notes

Phase A can land before the `identity` decision arrives - steps 1 and 2 are independent of it. Only
step 5 must wait, because adding `typecheck` to the hook while any error stands means nothing in the
workspace can commit, including the fix itself.
