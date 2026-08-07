## Scope

The whole change, in one plan: `@zeroxsolutions/db`'s filter tree and condition building, then
`@zeroxsolutions/jsonapi`'s bracket parser and permit-list, then the type-level assertion that holds
the two shapes together. Product adoption is out of scope and is AffiTrack's own change.

## Covers

`1.1`-`1.7`, `2.1`-`2.8`, `3.1`-`3.2`, `4.1`-`4.6`, and every Validation Focus item in `review.md`:
VF-refusals, VF-empty-fieldset, VF-dialect-text-matching, VF-round-trip, VF-or-tree,
VF-unresolvable-throws.

## Plan Type

full

Two packages, a breaking signature change, a wire format, and a security boundary whose failure mode
is silent. Every step below is a refusal or a dialect behaviour - the class of thing that passes a
lightweight plan and fails in production.

## Execution Strategy

tdd-required

## Ordered Steps

**Phase A - `db`, the vocabulary (serial; `jsonapi` cannot be written against a shape still moving)**

1. Write the failing tests for the tree: conditions with no group join conjunctively, a group with
   `or` beside a further condition, and a group nested in a group. All three fail - `FilterValue[]`
   has nowhere to put a conjunction.
2. Introduce `FilterNode = FilterValue | FilterGroup` and walk it in `buildFilterConditions`, emitting
   `and(...)` / `or(...)` per group. `(1.1, 1.3)`
3. Write the failing test for `notBetween` excluding a range, then add it to the operator schema with
   both bounds required. Assert `between` still accepts `from` alone and `to` alone. `(1.2)`
4. Write the failing test that runs `contains` against a SQLite-backed database - it fails on
   `near "ilike": syntax error`. Add the `is(table, PgTable)` dialect selection and re-run against both
   dialects. `(1.4)`
5. Write the failing test where a `contains` value of `%` returns every row, then escape `%`, `_` and
   the escape character and emit the `ESCAPE` clause through the `sql` template - drizzle's `like`
   takes no escape argument. `(1.5)`
6. Write the failing tests that a condition on an unresolvable field returns rows as though it had
   been applied, and that a sort on one silently reorders, then replace both `if (!column) continue;`
   sites with a throw naming the field. `(1.6)`
7. Change `buildFilterConditions` to take the options object `{ table, filters }` and carry it through
   the two in-package call sites - `base/d1/repository.ts` and `base/postgres/repository.ts`, which
   also take `orderBy?: OrderByValue[]` and inherit step 6's throw. `(1.3, 1.8)`
8. Remove `search`, drop the JSON-string transforms from `baseQuerySchema`, delete `serializeQuery`.
   `(1.7)`

**Phase B - `jsonapi`, the wire**

9. Land `query-params.ts` behind its own failing tests: legal and illegal member names, each bracket
   form, and a custom base name carrying no non-`a-z` character. `(2.1)`
10. Write the failing test that a flat map containing `filter[cheap][condition][path]` yields nothing,
    then deep-parse the bracket structure. `(2.2)`
11. Write the failing tests for both filter forms - shorthand as an `eq` in the root group, long form
    resolved by label through `memberOf` - then build `FilterTree<Leaf>` from them. `(2.3)`
12. Write the failing test that a declaration with no lists accepts a `sort`, then extend
    `defineJsonApiQuery` with per-field-and-operator filterability, sortable fields, fieldset types,
    relationship paths, page cap and bounds - each an omitted-permits-nothing list. `(2.4, 2.6)`
13. Write the failing test that a numeric field's value arrives as text, then coerce per the declared
    type and refuse what cannot be read as it. `(2.5)`
14. Write the failing test separating the three fieldset states, then implement the spec's empty-value
    semantics and refuse an unpublished field. `(2.7)`
15. Write the failing round-trip test, then add the renderer that emits the flat bracketed map. `(2.8)`

**Phase C - holding the shapes together**

16. Export `FilterTree<Leaf>` from `jsonapi`; add the type-only devDependency in `db`. `(3.1)`
17. Add the type-level conformance assertion, with the comment saying what it is for. Prove it by
    changing `FilterNode`'s conjunction type and watching typecheck fail. `(3.2)`

**Phase D - proving the guards**

18. Mutation-prove every refusal: remove each guard in turn, confirm exactly its own test fails,
    restore. `(4.1)`
19. Run the gate and rule-audit the diff in both directions. `(4.6)`

## Validation Per Step

1. Three tests red for the right reason - no conjunction to express, not a type error.
2. All three green; a bare condition list still joins with `AND`.
3. Red then green; rows inside the range do not match; `between`'s two open forms still pass.
4. Red on the SQLite syntax error specifically; green on both dialects, matching `AbC` for `abc`.
5. Red with 4 of 4 rows returned; green with 1 of 4; `_` likewise literal.
6. Red returning rows and red returning them unordered; green raising an error naming the field in both.
7. Typecheck clean at both in-package call sites; the tree tests still pass through the new signature;
   the base repositories' own tests still pass.
8. No `search` anywhere; `baseQuerySchema` rejects a JSON string where an object is required.
9. Each grammar case red before its implementation; a base name of `search` refused.
10. Red returning an unparsed flat key; green yielding the nested structure.
11. Both forms green; two labelled conditions on one field survive as two conditions.
12. Red accepting the sort; green refusing with `400` and naming the parameter. A page window still
    resolves without any permit-list - it needs none.
13. Red carrying a string; green carrying a number; an unreadable value refused with `400`.
14. Three states distinguishable in one test; an unpublished field refused.
15. Rendered map parses back equal to the original object, filter tree included.
16. `db` builds with no runtime import of `jsonapi` - verify the emitted bundle, not the source.
17. Assertion fails on a deliberate shape change, passes when reverted.
18. Each mutation fails exactly one test and no others.
19. `pnpm nx run-many -t lint typecheck build test` green; audit stated, not implied.

## Files / Owners

- `packages/db/src/utils/filter.ts` - tree, operators, dialect, escaping, throw, signature
- `packages/db/src/utils/filter.spec.ts` - Phase A tests, both dialects
- `packages/db/package.json` - type-only devDependency on `jsonapi`
- `packages/jsonapi/src/lib/query/query-params.ts` (+ spec) - member-name grammar and screening
- `packages/jsonapi/src/lib/query/define-query.ts` (+ spec) - declaration, permit-lists, bounds
- `packages/jsonapi/src/lib/query/parse-query.ts` - bracket decomposition, filter forms, coercion
- `packages/jsonapi/src/lib/query/fields.ts` - empty-value semantics
- `packages/jsonapi/src/lib/query/index.ts` - the barrel, including `FilterTree` and the renderer

## Completion Checkpoint

Both packages build and test green; the four-target gate passes. Every requirement in
`specs/jsonapi-query/spec.md` and `specs/db-query/spec.md` has a test, and every refusal has been seen
failing with its guard removed. `search`, `limit`, `offset`, `orderBy` and `filters` no longer appear
on any wire; `page[...]`, `sort`, `filter[...]`, `fields[...]`, `include` do. No product has been
changed. Release is deliberately not part of completion - the version anomaly in `review.md` is
unresolved.

## Completion Verification

Verification Mode is retained-required, so the evidence stays in the repository rather than in this
document:

- The dialect behaviours are retained tests, executed against both databases, not assertions about
  them. A drizzle upgrade that gives `like` an escape argument, or a collation change, must fail a
  test rather than quietly invalidate `design.md`'s Confirmed API shapes.
- The mutation proofs from step 18 are recorded in the change's verification note: which guard was
  removed, which test failed, and that nothing else did. A guard whose removal breaks nothing is
  reported as such rather than left in place looking load-bearing.
- The `%`-as-a-value case and the empty-fieldset case stay as named tests, because both are behaviours
  a reasonable refactor would "simplify" back into the defect.

## Execution Notes

Phase A and Phase B are serial by dependency, not by preference - `jsonapi`'s parser returns the shape
`db` consumes, and writing it against a moving `FilterNode` means writing it twice.
