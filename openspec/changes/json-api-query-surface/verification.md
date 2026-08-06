## Completion Decision

complete - all 23 tasks done, `lint` / `build` / `test` green across all six projects (233 tests).
`typecheck` is red on 5 errors, none of them this change's logic; detailed under Residual Risks.

Not released. The `nx release` specifier anomaly from `review.md` is unresolved, so no version yet
claims this break.

## Commands Run

- `pnpm nx run-many -t lint build test` - 6 projects, 233 tests, green
- `pnpm nx run-many -t typecheck --skip-nx-cache` - 5 errors, all in spec files
- `pnpm nx sync` - needed once, after the type-only devDependency added a project reference

## Manual Checks

Four measurements taken directly rather than recalled, each repeatable:

1. **drizzle-orm 0.45.1's exported surface**, read off the installed `conditions.d.ts`: `notBetween`,
   `or`, `not`, `between` exist; `like(column, value)` takes **exactly two arguments**, so an `ESCAPE`
   clause must come from the `sql` template. Assuming an escape parameter would have been wrong.
2. **SQLite via `node:sqlite`** (2026-08-06): `LIKE` matched `abc` and `AbC` alike, so it is already
   case-insensitive for ASCII; `ESCAPE '\'` works; an unescaped `%` matched 4 of 4 rows.
3. **Postgres via PGlite** (2026-08-06): `LIKE '%turbo%'` matched only `turbo deluxe`, `ILIKE` matched
   `Turbo` too, an unescaped `%` matched all four, `ILIKE ... ESCAPE` worked. The retained Postgres
   tests stand in for this; re-run it rather than trusting this line.
4. **Consumer count, before breaking anything.** The proposal claimed no product consumed the surface
   and was wrong: `db`'s own two base repositories call `buildOrderBy`, and AffiTrack's
   `packages/links` uses `baseQuerySchema`, `buildFilterConditions`, `assertQueryableFields` and
   `QueryableFields`. AffiTrack is insulated only by pinning `^1.5.0` from the registry through the
   catalog. Corrected in `proposal.md` and `design.md`.

## Evidence

**Every guard was seen failing before it existed.**

- The three tree tests failed by returning **every row** - the proposal's defect 5 reproduced live.
- `contains` / `startsWith` / `endsWith` on SQLite failed with `near "ilike": syntax error`: the
  D1-breaking defect executed rather than argued.
- The Postgres escape test failed with SQL carrying `ilike $1` and no `escape` clause.
- `notBetween` failed by returning every row.
- The unresolvable-field tests failed with "did not throw" - for a condition, one nested in a group,
  and a sort clause.
- `baseQuerySchema` failed to reject a JSON-encoded `filters` string.
- Every `parseFilterTree` test failed with "parseFilterTree is not a function".
- The `defineJsonApiQuery` rewrite began from 9 failing tests, because deleting `parseFilter` broke
  the old surface outright.

**Three tests were caught passing for the wrong reason and rewritten.**

- `rejects a hidden field nested inside a group` passed against the flat walk: a group node has no
  `field`, so `includes(undefined)` is false and it threw `InvalidQueryFilter("undefined")`, which
  satisfies a type-only assertion without ever reading the child. It now asserts the **message**.
- `runs startsWith on SQLite` used the prefix `TUR`, which matches both `Turbo` and `turbo deluxe`;
  the assertion was wrong, not the code. Now `TURBO D`, which discriminates.
- Three `MalformedQueryParam` tests passed before the class existed, because `toThrow(undefined)`
  means "throws anything". Each is mutation-proven below.

**`assertQueryableFields` had to change with the tree, and that is a security fix.** Adding groups
without recursing would have let a condition on a hidden column ride inside an `or` group past the
whitelist. Three tests cover it: nested one deep, two deep, and a group whose children are all
permitted.

**Mutation proofs.** Every guard removed in turn; each killed tests; restoring returned to green.

| Guard removed | Tests killed |
| --- | --- |
| `isCustomFamilyBase`'s non-`a-z` requirement | 4 |
| `isInFamily`'s whole-name consumption check | 3 |
| `unprocessableQueryParams`' bare-`fields` refusal | 1 |
| `parseBracketFamily`'s empty-segment check | 1 |
| `parseBracketFamily`'s value-then-branch check | 1 |
| `parseBracketFamily`'s already-occupied check | 1 |
| filter field permit-list | 3 |
| filter operator permit-list | 1 |
| unrecognised-parameter refusal | 2 |
| sparse-fieldset type permit-list | 2 |
| `include` permit-list | 2 |
| value-typing refusal | 1 |
| undeclared-group refusal | 1 |
| conjunction permit-list | 1 |
| filter-tree depth bound | 2 |
| filter-tree node-count bound | 1 |
| group cycle detection | **the suite never terminates** |

The last one is the strongest result here: without `assertAcyclic`, two groups naming each other send
`childrenOf`'s parent walk into an infinite loop. The failure mode is a hung worker, not a wrong
answer, so it would not have shown up as a failing assertion.

**The cross-package conformance assertion fires, and was proven in isolation.** Breaking
`FilterGroup.conjunction` inside `db` is caught by `db`'s own zod schema, which proves nothing about
the assertion. Drifting **jsonapi's** `FilterTreeGroup.conjunction` to `'and' | 'or' | 'xor'`, leaving
`db` untouched, produces exactly one new error - `src/utils/filter.spec.ts(268,11)`, the assignment
that exists for this. That is the drift it is there to catch.

**A green-looking typecheck that never ran.** After the devDependency landed, `nx typecheck` aborted
with "The workspace is out of sync" and reported zero errors - which read as clean. `nx sync` was
needed before the target executed at all. Worth knowing: a typecheck reporting nothing is not
necessarily a typecheck that passed.

## Residual Risks

- **`typecheck` is red, 5 errors, all in spec files.** Two in `identity` (`bindings/hono.spec.ts`) and
  two in `db` (`base/d1/unit-of-work.spec.ts`) predate this change. The fifth is `db`'s
  `utils/filter.spec.ts` importing `node:sqlite` - **added here**, and the same hole: the root
  declares `@types/node@20.19.9`, which ships no `sqlite.d.ts`. A missing declaration, not a type
  error; the suite is green because `@swc/jest` strips types. Not fixed here - bumping the root
  `@types/node` is a workspace-wide decision raised and rejected in an earlier session, and the
  pre-commit hook does not run `typecheck` anyway. That hook gap is its own outstanding item.
- **The conformance assertion is held by a devDependency that reads as unused.** Nothing imports
  `@zeroxsolutions/jsonapi` in `db`'s shipped code - only two type positions in one spec file. Removing
  it as "unused" silently frees the two shapes to drift.
- **Postgres is verified on emitted SQL, not by execution.** PGlite dynamic-imports inside Jest's VM
  and needs `--experimental-vm-modules`; that flag makes Jest treat `uuid@14` as a real ES Module and
  `base/d1/unit-of-work.spec.ts` then fails to load (measured both ways). `uuid@14` is ESM-only with no
  CJS entry, so no `moduleNameMapper` rescues it.
- **The unguarded `parseJsonApiQuery` was deleted, not deprecated.** Leaving an unguarded parser beside
  a guarded one means someone reaches for the shorter name. Any out-of-repo caller breaks outright,
  which is the intended failure - silently keeping the permit-list-free path was the alternative.
- **Nothing is released and no product has adopted this.** AffiTrack's `packages/links` still compiles
  against `@zeroxsolutions/db@^1.5.0` from the registry and will need its own change.
