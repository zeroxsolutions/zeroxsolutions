## Readiness Decision

ready with conditions

The design is settled and every claim it rests on was measured rather than recalled - drizzle 0.45.1's
exported condition helpers and `like`'s two-argument signature read off the installed `.d.ts`, and
SQLite's `LIKE` case-insensitivity, `ESCAPE` support and unescaped-wildcard behaviour run on
`node:sqlite`. What holds it to "with conditions" is listed under Blocked By: neither item stops
implementation, and both stop a release.

## Execution Mode

tdd-required

Every requirement in both specs is a refusal, a dialect behaviour, or a round-trip - each is a test
that must be seen failing for its own reason before the code exists, or it proves nothing. The five
guards already in `define-query.spec.ts` were each proven by mutation; the ones added here get the
same treatment.

## Verification Mode

retained-required

The measurements this design depends on are the kind that go stale silently: a drizzle upgrade could
give `like` an escape argument, and a dialect's `LIKE` collation is not a promise. Each stays a
retained test, so the next reader re-runs it instead of trusting the date on this file.

## Parallelization Mode

serial-only

`db` lands first and `jsonapi` second. The type-level conformance assertion cannot be written until
both shapes exist, and writing `jsonapi`'s parser against a `FilterNode` that is still being reshaped
means writing it twice.

## Worktree Mode

same-tree

The work continues on `feat/json-api-query-guard`, where `defineJsonApiQuery` and `query-params.ts`
already sit. A second worktree would split one change across two.

## Blocked By

- **Release, not implementation:** `nx release --specifier minor` on `0.1.1` produced `0.1.2` in a dry
  run instead of `0.2.0`. Until that is understood, no version number honestly signals this break.
- **`db`'s typecheck is red before this change:** 4 pre-existing errors, 3 of them `SQLInputValue`
  masked by the `node:sqlite` module. The conformance assertion this change adds is a typecheck-only
  guard, so it is invisible until those are cleared. Deferred by the user; recorded here because the
  guard's value depends on it.

## Validation Focus

- **The refusals, each proven by removing its guard.** Unlisted field, unlisted operator on a listed
  field, unlisted resource type, any relationship path, unrecognised parameter name, value the
  declared type cannot hold, tree past its depth or node cap. A permit-list that is never exercised
  against a value it should refuse is a permit-list nobody knows is empty.
- **`fields[TYPE]=` with an empty value.** The result must record the type with no fields and stay
  distinguishable from the type not being mentioned - the current behaviour returns every field, so
  the test must separate three states, not two.
- **Text matching on both dialects, executed rather than asserted about.** `contains`, `startsWith`,
  `endsWith` against a SQLite-backed database and against Postgres, plus a value that is only `%`
  matching one row rather than all of them.
- **The round trip.** A query object with a page window, sort clauses and a group of alternatives,
  rendered to the flat map and parsed back by the same declaration, equal to what it started as.
- **`(a OR b) AND c` reaching SQL as one condition**, not three ANDed.
- **The unresolvable field throws** and no result is returned as though the condition had applied.

## Key Risks

- **The two packages agree by structure, not by the compiler.** `jsonapi`'s generic `FilterTree<Leaf>`
  and `db`'s concrete `FilterNode` are held together by one type-level assertion behind a type-only
  devDependency. Delete the assertion - or the devDependency, which reads as unused - and the shapes
  drift with nothing reporting it.
- **A permit-list is per endpoint, so it is per endpoint to get wrong.** The direction of failure is
  safe (an undeclared list refuses everything, giving a `400` rather than a leak), but an endpoint
  that over-declares is indistinguishable at the gate from one that declared correctly.
- **Sorting is the exposure that does not look like one.** It is easy to treat `sortable` as an
  ergonomics list rather than a disclosure list; the specs make it a refusal for that reason.
- **The bounds are defaults, not measurements.** Depth and node caps were chosen, not derived from a
  cost curve. They bound the work; they are not calibrated to it.
- **`between`'s two shapes.** It stays open-ended, `notBetween` does not. That asymmetry is deliberate
  and is exactly the kind of thing a later edit "tidies" into symmetry, turning an open-ended
  exclusion into something the operator set already expresses as `lt` or `gt`.
