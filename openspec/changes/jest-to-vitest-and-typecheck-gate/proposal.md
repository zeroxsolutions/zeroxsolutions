## Why

Two separate problems that share one fix, and neither is visible from a green build.

**The gate has three targets where the rules name four.** `.husky/pre-commit` runs
`lint build test`. `typecheck` is missing, and it is the one target that reads a spec file: the lib
build excludes `*.spec.ts`, and `@swc/jest` transpiles per file, stripping types without checking
them. So a type error in a spec passes every check this repo runs, and errors accumulate there
silently because nothing ever reports them. Measured: **5 errors, all in spec files**, in two projects
- and none had ever been reported by a commit. Two left with `identity` when that package was removed,
so **3 remain**, all in `db`: two in `base/d1/unit-of-work.spec.ts`, one in `utils/filter.spec.ts`.
That an unrelated deletion cleared 40% of them is the point, not a consolation - nobody was tracking
the number because nothing was counting it.

**The workspace runs a different test runner from the product that consumes it.** These libraries are
on jest; AffiTrack, the only consumer, is on vitest. That split costs twice - every tooling decision
gets made twice, and a test-shaped question answered in one repo does not transfer to the other. It
also has a concrete cost already paid in this repo: a PGlite-backed Postgres test could not run,
because PGlite dynamic-imports inside jest's VM and needs `--experimental-vm-modules`, and that flag
makes jest treat `uuid@14` as a real ES Module, breaking a passing suite. Both were measured.
Vitest is ESM-native and needs no such flag, so the constraint that forced Postgres verification down
to SQL-shape assertions is a jest constraint, not a fact about the problem.

Neither problem is urgent alone. Together they are one change: moving runner and closing the gate
touch the same files, and doing them separately means editing every `tsconfig.spec.json` twice.

## What Changes

**The gate gains its fourth target.** `typecheck` joins `lint build test` in the husky hook, and the
3 remaining errors are fixed rather than suppressed. Two of them - `node:sqlite` having no type
declarations - are not a code defect but a `@types/node@20.19.9` that predates the module; resolving
that is a version decision, made explicitly rather than by a bare bump.

**Every project moves from jest to vitest**, through `@nx/vitest`'s configuration generator rather
than by hand-written config, matching what AffiTrack already runs. `jest.config.cts`, `.spec.swcrc`,
and the jest, `@swc/jest`, `ts-jest` and `@types/jest` dependencies go with it.

**The move lands project by project with the gate green at each step.** A whole-workspace conversion
in one commit has no green state to fall back to, so one failure leaves every project un-runnable.

**The split gets a recorded end.** This repo has no `AGENTS.md`, so a half-finished migration would
be indistinguishable from deliberate drift. One is added, naming which projects have moved and what
closes the split - and it is deleted or reduced to the steady state once every project has moved.

## Success Criteria

- `pnpm nx run-many -t lint typecheck build test` is green, and the husky hook runs all four.
- Deleting a `typecheck` fix and committing is refused by the hook - the gate is proven by failing.
- Every project's `test` target runs vitest; no `jest.config.cts` and no jest dependency remains.
- Test count does not drop: 206 assertions pass before and after, per project.
- A PGlite-backed Postgres test runs, and `base/d1/unit-of-work.spec.ts` still passes alongside it -
  the pair that jest could not satisfy at once.
- Each intermediate commit is green on all four targets, not just the last one.

## Non-Goals

- **No AffiTrack change.** It is already on vitest and consumes these packages from the registry.
- **No test rewriting.** Specs move as they are; a spec that needs editing to pass under vitest is a
  finding to report, not a licence to change what it asserts.
- **No release.** The `nx release` specifier anomaly is unresolved and is its own change.
- **Not AffiTrack's `web-app` typecheck hole.** `@nx/js/typescript` declines a Next project outright;
  that is a different problem in a different repo.
- No coverage thresholds, no reporter changes, no CI workflow restructuring.

## Capabilities

### New Capabilities

- `workspace-gate`: what the pre-commit gate must run, what each target is responsible for proving,
  and the rule that a spec file is type-checked by something.
- `test-runner`: which runner every project uses, that it is one runner per workspace, and what a
  runner migration must record while it is in flight.

### Modified Capabilities

- None. No spec under `openspec/specs/` covers the gate or the runner today.

## Impact

- **Every project.** All five get a new test config and lose their jest one; all five
  `tsconfig.spec.json` files are touched.
- **The pre-commit hook**, which gets slower by one target. That is the cost of the gate being honest.
- **Root `package.json`**: jest, `@swc/jest`, `ts-jest`, `@types/jest`, `jest-environment-node` and
  `jest-util` out; `vitest` and `@nx/vitest` in. `@types/node` is a decision this change must make,
  not inherit - `20.19.9` is declared at the root and lacks `node:sqlite`.
- **No published artifact changes.** Test tooling is devDependency-only; `dist` is untouched, so no
  consumer sees this.
- **Nothing in CI changes shape** - the workflow already invokes nx targets by name, and the names
  do not change.
