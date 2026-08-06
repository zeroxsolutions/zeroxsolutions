## Completion Decision

partial - Phase A complete and verified; Phase B (`jsonapi`) not started beyond task 2.1

Plan steps 1-8 and 9 are done. `lint`, `build` and `test` are green across all six projects.
`typecheck` is red, entirely on pre-existing holes plus one instance of the same hole that this change
added - detailed under Residual Risks.

## Commands Run

- `pnpm nx run-many -t lint build test` - 6 projects, 190 tests, all green
- `pnpm nx run-many -t typecheck` - 5 errors, all in spec files (see Residual Risks)
- `pnpm nx test @zeroxsolutions/db` - 39 tests
- `pnpm nx test @zeroxsolutions/jsonapi -- --testPathPatterns=query-params` - 40 tests

## Manual Checks

Three measurements were taken directly rather than recalled, each repeatable:

1. **drizzle-orm 0.45.1's exported surface**, read off the installed
   `sql/expressions/conditions.d.ts`: `notBetween`, `or`, `not`, `between` all exist;
   `like(column, value)` takes **exactly two arguments**, so an `ESCAPE` clause must come from the
   `sql` template. This changed the implementation - assuming an escape parameter would have been
   wrong.
2. **SQLite via `node:sqlite`** (2026-08-06): `LIKE` matched `abc` and `AbC` alike, so it is already
   case-insensitive for ASCII; `ESCAPE '\'` is supported; an unescaped `%` matched 4 of 4 rows.
3. **Postgres via PGlite** (2026-08-06): `LIKE '%turbo%'` matched only `turbo deluxe`, `ILIKE` matched
   `Turbo` too, an unescaped `%` matched all four rows, and `ILIKE ... ESCAPE` worked. This is what
   the retained Postgres tests stand in for; re-run it rather than trusting this line.

**Consumer count, done before breaking anything.** The proposal claimed no product consumed the query
surface. It was wrong, and the correction is in `proposal.md` and `design.md`: `db`'s own two base
repositories call `buildOrderBy`, and AffiTrack's `packages/links` uses `baseQuerySchema`,
`buildFilterConditions`, `assertQueryableFields` and `QueryableFields`. AffiTrack is insulated only
because it pins `^1.5.0` from the registry through the catalog.

## Evidence

**Every guard was seen failing before it existed.**

- The three tree tests failed by returning **every row** - the same silent widening the proposal lists
  as defect 5, reproduced live.
- `contains` / `startsWith` / `endsWith` on SQLite failed with `near "ilike": syntax error`, which is
  the D1-breaking defect executed rather than argued.
- The Postgres escape test failed with SQL carrying `ilike $1` and no `escape` clause.
- `notBetween` failed by returning every row (no such operator).
- The unresolvable-field tests failed with "Received function did not throw", for a filter condition,
  for one nested in a group, and for a sort clause.
- `baseQuerySchema` failed to reject a JSON-encoded `filters` string.

**Two tests were caught passing for the wrong reason and rewritten.**

- `rejects a hidden field nested inside a group` passed against the flat walk, because a group node has
  no `field` and `includes(undefined)` is false - so it threw `InvalidQueryFilter("undefined")` and
  satisfied a type-only assertion without ever reading the child. It now asserts the **message**.
- `runs startsWith on SQLite` used the prefix `TUR`, which matches both `Turbo` and `turbo deluxe`; the
  assertion was wrong, not the code. It now uses `TURBO D`, which is discriminating.

**`assertQueryableFields` had to change with the tree, and that is a security fix, not bookkeeping.**
Adding groups without recursing would have let a condition on a hidden column ride inside an `or` group
straight past the whitelist. Three tests cover it: nested one deep, nested two deep, and a group whose
children are all permitted.

**Mutation proofs, `query-params.ts`** (its 40 tests all passed on first run, since the code predates
them - so passing proved nothing until each guard was broken):

| Guard removed | Tests killed |
| --- | --- |
| `isCustomFamilyBase`'s non-`a-z` requirement | 4 |
| `isInFamily`'s whole-name consumption check | 3 |
| `unprocessableQueryParams`' bare-`fields` refusal | 1 |

Restoring the file returned all 40 to green.

## Residual Risks

- **`typecheck` is red, 5 errors, all in spec files.** Two in `identity` (`bindings/hono.spec.ts`) and
  two in `db` (`base/d1/unit-of-work.spec.ts`) predate this change. The fifth is `db`'s
  `utils/filter.spec.ts` importing `node:sqlite` - **added by this change**, and the same hole as the
  pre-existing one: the root declares `@types/node@20.19.9`, which ships no `sqlite.d.ts`. It is a
  missing type declaration, not a type error - the suite runs green because `@swc/jest` strips types.
  Not fixed here: bumping the root `@types/node` is a workspace-wide decision that was raised and
  rejected in an earlier session, and typecheck was explicitly deferred by the user.
- **Postgres is verified on emitted SQL, not by execution.** PGlite dynamic-imports inside Jest's VM
  and needs `--experimental-vm-modules`; that flag makes Jest treat `uuid@14` as a real ES Module and
  `base/d1/unit-of-work.spec.ts` then fails to load (measured both ways). `uuid@14` is ESM-only with no
  CJS entry, so no `moduleNameMapper` rescues it. The dependency was added, measured, and removed.
- **Phase B is untouched.** The `jsonapi` half still parses `filter` as a JSON-encoded array, still
  drops an empty `fields[TYPE]`, and still refuses no unrecognised parameter. `unprocessableQueryParams`
  exists and is now covered, but nothing calls it yet.
- **`db` and `jsonapi` are not yet held together.** Tasks 3.1 / 3.2 are the type-level conformance
  assertion, and until it exists `FilterNode` and `FilterTree` can drift with nothing reporting it.
- **Nothing has been committed or released.** The `nx release` specifier anomaly from `review.md` is
  still unresolved, so no version claims this break.
