## 1. `@zeroxsolutions/db` - the persistence vocabulary

- [x] 1.1 Replace the flat `FilterValue[]` with a tree: `FilterNode = FilterValue | FilterGroup`,
      a group carrying `conjunction: 'and' | 'or'` and `children: FilterNode[]`. A bare list of
      conditions stays valid as the root and joins conjunctively.
- [x] 1.2 Add `notBetween` to `filterOperatorSchema` and `filterValueSchema`, requiring both bounds -
      `between` keeps its open-ended form (`from` only, `to` only, or both).
- [x] 1.3 Change `buildFilterConditions(table, filters)` to take one options object,
      `buildFilterConditions({ table, filters })`, and walk the tree, emitting `and(...)` / `or(...)`
      per group. The object is what makes a later `relations` field additive; that field is not
      shipped now, having nothing behind it while dot-paths stay refused.
- [x] 1.4 Select the dialect with `is(table, PgTable)`: `ilike` on Postgres, `like` elsewhere - SQLite
      already matches case-insensitively for ASCII, so no operator help is needed there.
- [x] 1.5 Escape `%`, `_` and the escape character itself in every `contains` / `startsWith` /
      `endsWith` value, and emit an explicit `ESCAPE` clause through the `sql` template, since
      drizzle's `like` takes no escape argument.
- [x] 1.6 Throw, naming the field, where a condition's field cannot be resolved in the context -
      replacing the `if (!column) continue;` that silently widens the result. Do the same for the
      `continue` in `buildOrderBy`, which silently reorders instead.
- [x] 1.7 Remove `search` from `baseQuerySchema`, drop the JSON-string transforms on `filters` and
      `orderBy` so the schema validates decoded objects, and delete `serializeQuery` (it moves to
      `jsonapi` in 2.8).
- [x] 1.8 Carry the change through `db`'s own consumers - `base/d1/repository.ts` and
      `base/postgres/repository.ts` both declare `orderBy?: OrderByValue[]` and call `buildOrderBy`,
      so 1.6 changes their behaviour and they are part of this change rather than fallout from it.

## 2. `@zeroxsolutions/jsonapi` - the wire

- [x] 2.1 Land `query-params.ts` (member-name grammar, family matcher, `unprocessableQueryParams`) and
      cover it - legal and illegal member names, bracket forms, and a custom base name with no
      non-`a-z` character.
- [x] 2.2 Deep-parse the flat `Record<string, string>` into the bracket structure, since Hono and `hc`
      decompose nothing in either direction.
- [x] 2.3 Parse the filter forms into `FilterTree<Leaf>`: the shorthand `filter[field]=value` as an
      `eq` condition in the root group, and the long form's `[label][condition][path|operator|value|
      memberOf]` plus `[label][group][conjunction]` resolved into the tree by label.
- [x] 2.4 Extend `defineJsonApiQuery` to declare filterability **per field and per operator**, sortable
      fields, sparse-fieldset types with their fields, relationship paths, the page cap, and depth /
      node bounds - every list a permit-list, an omitted list permitting nothing.
- [x] 2.5 Coerce each value to the type its field was declared to hold, refusing with `400` where the
      text cannot be read as that type.
- [x] 2.6 Refuse with `400`: an unrecognised or ill-named query parameter, an unlisted field, operator,
      resource type or relationship path, an undeclared conjunction, and a tree past its bounds.
- [x] 2.7 Give `fields[TYPE]` the spec's empty-value semantics - an empty value records the type with
      no fields, distinct from the type being absent - and refuse a field the type does not publish.
- [x] 2.8 Add the renderer that emits the flat bracketed map an `hc` caller must send, replacing `db`'s
      `serializeQuery`.

## 3. Holding the two shapes together

- [x] 3.1 Export `FilterTree<Leaf>` from `jsonapi` and add the type-only devDependency on it in `db`.
- [x] 3.2 Assert at type level in `db` that `FilterNode` conforms to `FilterTree<FilterValue>`, with a
      comment saying what the assertion is for - a devDependency only a type test uses reads as unused
      and gets deleted.

## 4. Validation

- [x] 4.1 Prove each refusal by mutation: remove the guard, watch exactly its own test fail, restore.
      Covers unlisted field, unlisted operator on a listed field, unlisted type, any relationship path,
      unrecognised parameter, uncoercible value, and both bounds.
- [x] 4.2 Separate the three fieldset states in one test: `fields[TYPE]=` empty, `fields[TYPE]=a,b`,
      and the type unmentioned.
- [x] 4.3 Execute `contains` / `startsWith` / `endsWith` against a real SQLite and assert a value of
      `%` matches one row, not all. Postgres was verified on the emitted SQL and its bound parameters
      at the time, a jest constraint; it runs against a real Postgres now - see
      `jest-to-vitest-and-typecheck-gate`.
- [x] 4.4 Round-trip a query object carrying a page window, sort clauses and a group of alternatives
      through render then parse, and assert equality with the original.
- [x] 4.5 Assert `(a OR b) AND c` reaches SQL as one nested condition, and that an unresolvable field
      throws rather than returning rows - for a filter condition and for a sort clause alike.
- [x] 4.6 Run `pnpm nx run-many -t lint typecheck build test` and rule-audit the staged diff in both
      directions before committing. Held open while `typecheck` was red on 5 pre-existing spec-file
      errors; all four green since `jest-to-vitest-and-typecheck-gate`.
