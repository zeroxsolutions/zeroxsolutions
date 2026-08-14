## 1. Settle the two open questions by reading, not deciding

- [x] 1.1 Read the serializer to establish whether its projection reaches relationship members or
      attributes only; record the answer in design's Open Questions and write the fieldset scenarios
      against what it actually does
- [x] 1.2 Establish what an include path should do when it names something that is not a database
      relation - `db` raises, or the consumer declares no such path - and record which

## 2. `jsonapi` - remove the escape hatch, then connect the two dead members

Returning a custom family's value was the original 2.1/2.2 and is gone: it was proposed while a
consumer was still expected to send a `scope` parameter, and the design then placed that scope in
the caller's role and in the path the gateway calls. Rather than leave an option no caller uses,
the option itself goes - which makes this group breaking rather than purely additive.

- [x] 2.1 Replace the spec asserting a declared custom family is accepted with one asserting no
      declaration can permit a non-standard parameter
- [x] 2.2 Remove `customFamilies` from the query declaration, the `customFamilies` argument of the
      unrecognised-parameter check, and `isCustomFamilyBase` with its specs - then manufacture the
      red by restoring the option and watching the new spec fail
- [x] 2.3 Red: a restricted fieldset is parsed and the serialized document still carries every field
- [x] 2.4 Apply the requested fieldset at serialization, honouring the empty-fieldset and
      unmentioned-type cases - and the relationship half, which the standard counts as a field too
- [x] 2.5 Red: a declared include path yields a document with no `included` member
- [x] 2.6 Assemble `included` from the related resources handed to the serializer, present even when
      the relationship holds nothing
- [x] 2.7 Confirm the undeclared cases still refuse with `400`, unchanged
- [x] 2.8 Gate green, then release - `jsonapi@0.3.0`. The break bumps the minor because nx follows
      semver's 0.x convention, not the major this change first assumed

## 3. `db` consumes the wire package's types - no rename yet

- [x] 3.1 Move `@zeroxsolutions/jsonapi` from devDependencies to dependencies
- [x] 3.2 Alias `FilterGroup` / `FilterNode` / `OrderByValue` to `FilterTreeGroup<FilterValue>` /
      `FilterTree<FilterValue>` / `SortField`, keeping the current member names
- [x] 3.3 Run the existing structural-agreement assertions - they are the guard for exactly this
      step and must pass before they are removed
- [x] 3.4 Delete the structural-agreement describe block and the comment defending it, now that one
      declaration remains. They became tautologies the moment the alias landed and could no longer
      fail, so the alias was proved load-bearing another way: pointing it at the wrong leaf
      (`FilterTree<string>`) fails typecheck with 9 errors
- [x] 3.5 Gate green, then release - `db@2.0.5`, scoped with an explicit specifier so the release
      did not widen to the four projects this change never touched

## 4. `db` speaks the wire package's names - the breaking step, alone

- [x] 4.1 Red: a parsed query object handed to a finder does not type-check - and, worse, the
      runtime half returned every row, the filter silently dropped
- [x] 4.2 Rename `orderBy` to `sort` and `filters` to `filter` across the query utilities and both
      dialects' find options, leaving no alias behind - which also took `OrderByValue`, a pure
      rename of `SortField` adding nothing, and `orderByValueSchema`, dead once `baseQuerySchema`
      went. `FilterNode` / `FilterGroup` stay: they bind the generic to this toolkit's leaf
      vocabulary rather than merely renaming it
- [x] 4.3 Red: two objects still describe a list query
- [x] 4.4 Remove `baseQuerySchema` and its inferred `BaseQuery` - and replace the page-cap assertion
      it carried with one that executes the read, since the clamp lives in the repository and was
      otherwise left untested
- [x] 4.5 Update the `repo-extend-baserepository` rule text, which names the current API and is read
      by five repositories - it named no renamed symbol, so what it gained is the property the
      rename created: the parse result is the finder's options, never mapped member by member
- [x] 4.6 Gate green, then release, with each moved member named in the release - `db@3.0.0`

## 5. `db` executes an include path list

- [x] 5.1 Red: a finder given a single-segment relationship path fetches no related rows
- [x] 5.2 Resolve a flat path list into the relational fetch, preserving nesting for a path reached
      through another relation - the one trap being that a relation names its target by TABLE name
      while the relational schema is keyed by EXPORT name, so the two are mapped rather than
      equated; the spec's tables give them different names for exactly that reason
- [x] 5.3 Red: a path the schema cannot resolve returns rows as though it had been fetched
- [x] 5.4 Raise on an unresolvable path, naming it, consistent with how an unresolvable filter field
      already fails - naming the whole path, not the failing segment, which is what tells a caller
      where in a nested path it went wrong
- [x] 5.5 Gate green, then release - `db@3.1.0`

## 6. Validation

- [x] 6.1 `pnpm nx run-many -t lint typecheck build test --skip-nx-cache` green after each of
      groups 2, 3, 4 and 5 - not only at the end
- [x] 6.2 Every test added in groups 2, 4 and 5 observed failing for its own reason before its fix,
      and for a test covering existing behaviour, the red manufactured by reintroducing the defect.
      Two of those mutations first read as "the test does not bite" and were wrong: one had been
      applied to a line an early return made unreachable, the other had not applied at all. A
      mutation is evidence only once it is confirmed to have landed
- [x] 6.3 No assertion added here has both sides reading the same constant, and no guard asserts a
      count where it should name the members it covers - the surviving counts are row counts, where
      the count IS the property (a silent page clamp)
- [x] 6.4 End to end against the built packages: a JSON:API query string parses, reaches a finder
      unchanged, and produces a document whose `included` and field set match what was asked. Proved
      not vacuous by two negatives: dropping the spread at the filter call site returned both rows,
      and withholding the parse from the serializer put `secret` on the wire
- [x] 6.5 `openspec validate json-api-query-one-shape` passes and each published version's break is
      stated in its release, member by member
