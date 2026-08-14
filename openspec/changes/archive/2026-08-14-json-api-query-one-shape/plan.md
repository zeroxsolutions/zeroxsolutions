## Scope

The whole change, as four releases in order. Each group ends on a released version with the gate
green, so no group depends on the next landing and a consumer can stop at any of them.

The ordering is load-bearing in one place and it is easy to get backwards: the structural-agreement
assertions in `db` are the guard for the type unification (group 3) and are deleted only after it
passes. Moving their deletion earlier removes the detector from the step that needs it.

## Covers

`1.1`, `1.2`, `2.1`-`2.8`, `3.1`-`3.5`, `4.1`-`4.6`, `5.1`-`5.5`, `6.1`-`6.5`, and the Validation
Focus items: rename completeness, assertion-deletion ordering, document-shape proof, undeclared-case
refusal, published break stated.

## Plan Type

full

Cross-package, four published releases, one of them breaking, and two members with no execution
today whose absence nothing currently reports.

## Execution Strategy

tdd-required

## Ordered Steps

1. Read the serializer's projection to settle whether a fieldset reaches relationship members;
   record the answer in design and write group 2's scenarios against it. Settle the
   not-a-database-relation question the same way. `[1.1, 1.2]`
2. Replace the custom-family acceptance spec with one asserting no declaration can permit a
   non-standard parameter; remove `customFamilies`, the argument it feeds, and `isCustomFamilyBase`.
   Manufacture the red by restoring the option. `[2.1, 2.2]`
3. Red on sparse fieldsets: assert a serialized document carries no field outside a requested set,
   plus the empty-fieldset and unmentioned-type cases; watch each fail. `[2.3]`
4. Apply the fieldset at serialization. `[2.4]`
5. Red on include: assert a document carries `included` for a declared path, and carries it empty
   when the relationship holds nothing; watch both fail. `[2.5]`
6. Assemble `included` from the related resources. `[2.6]`
7. Assert the undeclared cases still refuse with `400` - manufacture the red by declaring the path,
   confirm the refusal returns when it is undeclared again. `[2.7]`
8. Gate green cold, release `jsonapi` - a BREAKING version, since an option was removed. `[2.8, 6.1]`
9. Move `@zeroxsolutions/jsonapi` to dependencies; alias the three `db` types to the wire package's,
    keeping current member names. `[3.1, 3.2]`
10. Run the structural-agreement assertions unchanged - they must pass here. Only then delete that
    describe block and the comment defending it. `[3.3, 3.4]`
11. Gate green cold, release `db`. `[3.5, 6.1]`
12. Red on the rename: assert a parsed query object is accepted by a finder as it stands; watch it
    fail to type-check. `[4.1]`
13. Rename `orderBy` to `sort` and `filters` to `filter` across the query utilities and both
    dialects' find options. No alias. `[4.2]`
14. Red on the second vocabulary: assert one shape describes a list query; watch it fail while
    `baseQuerySchema` exists. Remove `baseQuerySchema` and `BaseQuery`. `[4.3, 4.4]`
15. Update `repo-extend-baserepository`, which names the current API and is read by five
    repositories. `[4.5]`
16. Gate green cold, release `db` with each moved member named. `[4.6, 6.1, 6.5]`
17. Red on include execution: assert a finder given a path fetches the related rows, and that a
    nested path preserves its nesting; watch both fail. `[5.1]`
18. Resolve the flat path list into the relational fetch. `[5.2]`
19. Red on an unresolvable path: assert it raises naming the path rather than returning rows as
    though fetched; watch it fail. `[5.3]`
20. Raise on an unresolvable path, consistent with the existing unresolvable-filter-field failure.
    `[5.4]`
21. Gate green cold, release `db`. `[5.5, 6.1]`
22. End to end against the built packages: one JSON:API query string parses, reaches a finder
    unchanged, and produces a document whose `included` and field set match what was asked. `[6.4]`

## Validation Per Step

1. The answers are written into design's Decisions, not held in the session.
2. A removal has no natural red, so the red is manufactured: restore the option and confirm the new
   spec fails. Grep for `customFamilies` and `isCustomFamilyBase`: zero hits outside the changelog.
3. Three separate reds, each for its own reason.
3. Green; assert on the **document**, never on the parse result.
4. Two reds; the empty case is a distinct assertion, since a present-but-empty `included` is what
   the standard requires and an absent one passes a careless check.
5. Green.
6. The refusal is observed returning after the declaration is removed - otherwise this asserts
   nothing about the undeclared path.
7. `pnpm nx run-many -t lint typecheck build test --skip-nx-cache`; published version matches the
   manifest.
8. Typecheck is the check here: the aliases either unify or they do not.
9. **The assertions pass BEFORE deletion.** If they fail, the aliasing is wrong and the deletion
   must not proceed.
10. Gate cold; `db` consumers unaffected - no name has moved yet.
11. Red is a type error at the call site, read and confirmed to be about the member names.
12. Grep the exported surface for `orderBy` and `filters`: zero hits, including aliases.
13. Grep for `baseQuerySchema` and `BaseQuery`: zero hits.
14. The rule's cited API matches the shipped one; the submodule pointer bumps follow separately.
15. Gate cold; the release names every moved member.
16. Two reds, each read.
17. Green against a real disposable database, not a mock - a mocked client validates no SQL.
18. Red read; confirm it fails on the raise, not on setup.
19. Green.
21. Gate cold.
21. Run against `dist`, not source, so what a consumer installs is what was proved.

## Files / Owners

- `packages/jsonapi/src/lib/serialize/create-serializer.ts` - the fieldset the comment already
  promised would be applied downstream
- `packages/jsonapi/src/lib/document/` - the `included` member
- `packages/db/package.json` - dependency move
- `packages/db/src/utils/filter.ts` - type aliases, the renames, `baseQuerySchema` removal
- `packages/db/src/utils/filter.spec.ts` - the structural-agreement block, deleted at step 11
- `packages/db/src/base/d1/repository.ts`, `packages/db/src/base/postgres/repository.ts` - find
  option member names, include execution
- `.agents/rules/repo-extend-baserepository.md` - shared by five repositories

## Completion Verification

Retained, per the review's verification mode. The two members with no execution today are the ones
where "refuses because undeclared" and "accepts and ignores" look identical from a green suite, so
the retained assertions are what tell those apart later. Each must assert on document shape.

## Completion Checkpoint

- Groups 2, 3, 4 and 5 each released, gate green cold at each.
- No `orderBy`, `filters`, `baseQuerySchema` or `BaseQuery` in `db`'s exported surface, and no alias
  preserving them.
- No type in `db` restates a type in `jsonapi`, and no assertion exists to compare them.
- A declared `include` yields `included`; a declared `fields[TYPE]` yields resource objects carrying
  nothing outside the set; an endpoint declaring neither still answers `400`.
- Every added test observed red for its own reason first.
- `openspec validate json-api-query-one-shape` passes.

## Execution Notes

Two traps already hit in this area this week, both of which produced a green suite proving nothing:
an assertion whose two sides read the same constant, and an extraction that covered fewer members
than intended while its count assertion still passed. State numbers in tests; name members, do not
count them.
