## Context

Five library projects on jest 30 with `@swc/jest`, consumed by one product on vitest. The pre-commit
hook runs `lint build test` - three of the four targets the rules name - and the missing one is the
only target that reads a spec file. Three type errors sit in spec files right now, none ever reported
by a commit.

### Confirmed facts

Measured against installed artifacts and the registry, not recalled:

- **`@nx/vitest@23.1.1` exists** and matches the nx version this workspace was just migrated to.
  AffiTrack runs `@nx/vitest` with `vitest ~4.1.0`.
- **The generator's output is known**, read from AffiTrack's generated `packages/links/vitest.config.mts`:
  `defineConfig` with `root`, `cacheDir`, and a `test` block carrying `name`, `watch: false`,
  **`globals: true`**, `environment: 'node'`, an `include` glob of `{src,tests}/**/*.{test,spec}.*`,
  and v8 coverage. `globals: true` is the load-bearing one: `describe` / `it` / `expect` stay global,
  so **no spec file needs an import added**.
- **AffiTrack registers `@nx/vitest` twice**, scoped by `include` / `exclude`, because one
  registration only produces `test`. This workspace has no e2e projects, so it needs one registration.
- **`@types/node@20` never ships `sqlite.d.ts`** - verified by `npm pack` on 20.19.43 (0 files),
  22.20.1 (1) and 24.13.3 (1). The root declares `20.19.9`; AffiTrack declares `^22.0.0`.
- **`.tool-versions` pins `nodejs 24.14.1`** in this repo, in AffiTrack, and in nx-scaffold. That file
  is the authority on which Node actually runs, and it says 24 everywhere.
- **The errors were 3, and clearing them uncovered 3 more.** `identity` was removed in a preceding
  commit (`@nx/workspace:remove`), taking its two with it, leaving `db`'s
  `base/d1/unit-of-work.spec.ts` (TS2591 `node:sqlite`, TS6138 unused `id`) and `utils/filter.spec.ts`
  (TS2591 `node:sqlite`). Raising `@types/node` then took the count to **4**, not 1: an untyped
  `node:sqlite` had also made the fake's *use* of it uncheckable, and three `bind`/`run`/`all` call
  sites passing `unknown[]` where `SQLInputValue[]` is required became visible at once. Six errors
  were really in the tree, not five - and the count could only be known after the declaration arrived.

## Goals / Non-Goals

**Goals:**

- Four gate targets, with the fourth proven by watching it refuse a commit.
- One runner across both repos, scaffolded by its generator rather than hand-written.
- Every intermediate commit green on all four targets.
- The PGlite-backed Postgres test that jest could not run becomes runnable.

**Non-Goals:**

- No change to AffiTrack, no test rewriting, no release, no coverage thresholds.
- Not AffiTrack's `web-app` typecheck hole - a different plugin refusal in a different repo.

## Decisions

### `@types/node` follows `.tool-versions`, which says 24

`20.x` cannot supply `node:sqlite` at any patch, so two of the three errors are unfixable while it
stands. The version to move to is **not** a judgement call: `.tool-versions` pins `nodejs 24.14.1`,
so `@types/node` goes to `^24`. Types describe the runtime, and the runtime is pinned in a file.

Matching AffiTrack's declared `^22` would have been the wrong instinct, and it is worth naming why:
AffiTrack pins `nodejs 24.14.1` too, so its `^22` under-describes its own runtime. Copying it would
have propagated a mismatch instead of fixing one. **Picking `^24` here is not the same move as the
bump-by-reasoning this repo rejected before** - that one had no reference behind it; this one reads
the version off the file that decides it.

Two follow-ons this change does not take on: AffiTrack's own `@types/node` is a mismatch to raise in
its repo, and this repo's `.tool-versions` pins no `pnpm` where AffiTrack and nx-scaffold both do.

### The typecheck errors are fixed BEFORE the hook gains its fourth target

The hook gates every commit, including this change's own. Adding `typecheck` while any error stands
means nothing commits, so the order is forced: fix, then gate, then migrate. The reverse order has no
green state to work from.

### The runner moves project by project, and the gate is green at each step

A whole-workspace conversion in one commit has no fallback: one failure leaves every project
un-runnable. Order runs cheapest-first to surface a systemic problem early - `routing` (3 tests),
`typeid` (13), `cosmic` (13), `db` (41), `jsonapi` (136). If the first project reveals that vitest
cannot run these suites at all, four projects are still untouched.

### Config comes from `@nx/vitest`'s configuration generator, dry-run first

Not hand-written and not copied from AffiTrack. A copied config drifts from what the generator would
write, and the difference only surfaces the next time someone regenerates. AffiTrack's output is the
**reference to compare against**, not the source to copy.

### jest is removed only after the last project moves

`jest`, `@swc/jest`, `ts-jest`, `@types/jest`, `jest-environment-node`, `jest-util`, each
`jest.config.cts` and each `.spec.swcrc` come out in one final step. Removing them earlier breaks
every project that has not moved yet.

### An `AGENTS.md` is added for the duration, then reduced

This repo has none, so a migration that stalls half-way is indistinguishable from a deliberate split,
and the unmoved half becomes the steady state by default. The document names which projects have
moved and what closes the split; when the last one moves, that section goes and only the steady-state
statement remains.

### PGlite is re-added only after `db` moves

It was added, measured and removed during the query-surface change because jest could not load it
without a flag that broke `base/d1/unit-of-work.spec.ts`. Re-adding it is the proof that the runner
change bought something concrete, and it must be verified by running **both** suites together - the
pair jest could not satisfy at once.

## Risks / Trade-offs

- **One project's red typecheck blocks the hook for every other project.** That is what `identity`
  demonstrated before it was removed, and it stays true of the three remaining errors: the gate is
  all-or-nothing, so `db` alone can hold the fourth target back from the whole workspace.
- **`globals: true` hides a real difference.** It keeps specs unedited, which is the goal, but it also
  means nothing in the diff records that the globals now come from vitest. A reader grepping for
  `describe` finds no import in either world.
- **vitest strips types too.** esbuild does not type-check, exactly as `@swc/jest` did not. The runner
  change does **not** close the hole - only adding `typecheck` to the hook does. Conflating the two
  would leave the hole open under a new name.
- **The hook gets slower by one target.** `typecheck` depends on `build`, so it is not free. That is
  the cost of the gate being honest about what it proves.
- **Five `tsconfig.spec.json` files change `types`** from `["jest", "node"]` to the vitest set. A
  project whose spec relied on a jest-only global fails at that step rather than at the end.

## Migration Plan

1. Raise `@types/node` to `^24`, matching the `nodejs 24.14.1` that `.tool-versions` pins. Expect the
   two `node:sqlite` errors to clear - and expect the count to rise, not fall to 1: the declaration
   also makes the spec's use of the module checkable.
2. Fix what step 1 exposed, and `db`'s unused `id`.
3. Add `typecheck` to `.husky/pre-commit`; prove it by reintroducing one fixed error and watching the
   commit be refused.
4. Install `@nx/vitest` and `vitest`; register the plugin in `nx.json`.
5. Per project, cheapest first: `nx g @nx/vitest:configuration --dry-run`, read the file list, run it,
   delete that project's `jest.config.cts` and `.spec.swcrc`, run all four targets, commit.
6. Remove the jest dependencies and any residual config; run the full gate.
7. Re-add PGlite to `db` and raise the Postgres assertions from SQL-shape back to execution, with
   `base/d1/unit-of-work.spec.ts` passing alongside.
8. Reduce `AGENTS.md` to its steady-state statement.

Rollback is per step: every commit is green on four targets, so any step can be reverted alone.

## Open Questions

- **When does AffiTrack stop depending on `identity`?** Its source is gone from this repo, but
  AffiTrack still resolves `0.1.0` from the registry at 8 sites including the auth gate and RBAC, and
  0.1.0 stays published. So nothing is broken and nothing is maintained either. Answering it is the
  Better Auth migration, not this change.
- **Should `nx.json` register `@nx/vitest` once or twice?** AffiTrack needs two because it has `*-e2e`
  projects. This workspace has none today, so one registration is correct now - and will be wrong the
  day an e2e project appears.
