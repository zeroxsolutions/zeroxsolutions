## Readiness Decision

ready with conditions

The runner half is fully specified and every fact it rests on was measured - the generator's output
read from AffiTrack's generated config, `@nx/vitest@23.1.1`'s existence, and which `@types/node`
majors ship `sqlite.d.ts`. The gate half has one unanswered question that blocks a specific step, not
the change: see Blocked By.

## Execution Mode

tdd-required

The one new behaviour here is the gate itself, and it is a refusal. A gate that has never rejected
anything is indistinguishable from a misconfigured one, so step 3 is written as red-then-green:
reintroduce a fixed error, watch the commit be refused, remove it, watch the commit pass. The runner
move is not TDD - it moves existing tests without changing what they assert, and the assertion count
is the check.

## Verification Mode

retained-required

Two claims here decay silently and must stay executable rather than recorded. That vitest can run a
PGlite-backed Postgres test **alongside** `base/d1/unit-of-work.spec.ts` is the entire concrete payoff
of the runner change; if it is only written down, nobody re-runs it. And the assertion counts per
project are the only evidence the migration preserved behaviour.

## Parallelization Mode

serial-only

Every step edits shared root config - `package.json`, `nx.json`, `tsconfig.base.json`, the lockfile,
the husky hook. Two projects converted in parallel conflict on that surface even though the projects
are unrelated.

## Worktree Mode

same-tree

One sequence of small commits, each green. A worktree buys isolation this change cannot use, because
its whole method is landing on the shared config one step at a time.

## Blocked By

- **`identity`'s two type errors, and only for step 3.** They must be resolved before `typecheck`
  joins the hook, because until then nothing in the workspace can commit. Deleting the package is
  ruled out by measurement - AffiTrack's `packages/api` imports it at 8 sites including the auth gate
  and RBAC. The remaining two options differ in kind, not degree: fixing them costs a small edit to a
  package that is load-bearing today; excluding `identity` from `typecheck` reopens, for one project,
  the exact hole this change exists to close. Steps 1, 2 (for `db`), and 4 onward are not blocked.

## Validation Focus

- **The gate refuses.** Reintroduce one fixed type error, attempt a commit, confirm refusal names the
  file and line, remove it, confirm the commit proceeds. Nothing else proves the fourth target is
  wired.
- **Assertion counts per project, before and after each move.** 3 / 13 / 13 / 27 / 41 / 136 today. A
  drop is a silently skipped suite, which reads as a faster test run.
- **All four targets after every single project move**, not only after the last. A step that leaves
  `typecheck` red has broken the workspace for the next step.
- **PGlite and `unit-of-work.spec.ts` green in the same run.** Separately proves nothing: jest could
  run either one, just never both.
- **No spec file gained an import.** `globals: true` is what makes the move a config change rather
  than a 30-file edit; a spec that needed `import { describe }` added means the config is wrong.

## Key Risks

- **The runner change does not close the typecheck hole, and the two are easy to conflate.** vitest
  uses esbuild, which strips types without checking them exactly as `@swc/jest` did. Only adding
  `typecheck` to the hook closes it. A reader who remembers this change as "we moved to vitest and
  fixed typecheck" will assume the runner did the work and may drop the hook line later.
- **`@types/node` 20 to ^24 is a root-level bump touching every project.** The version is not a
  judgement call - `.tool-versions` pins `nodejs 24.14.1` - but a four-major jump can surface
  unrelated type errors anywhere the moment it lands. That is why it is step 1, alone and committed
  on its own.
- **Six `tsconfig.spec.json` files change their `types` array.** A spec relying on a jest-only global
  fails at its own project's step - which is the design working, but it will look like the migration
  breaking things.
- **`AGENTS.md` is added to be deleted.** A document written as temporary scaffolding is exactly the
  kind that survives, stale, long after its section stopped being true. Step 8 exists for it and is
  the easiest step to skip.
- **One `@nx/vitest` registration is correct today and wrong later.** AffiTrack needs two because it
  has `*-e2e` projects; this workspace has none. The day one appears, its `test` target silently will
  not exist.
