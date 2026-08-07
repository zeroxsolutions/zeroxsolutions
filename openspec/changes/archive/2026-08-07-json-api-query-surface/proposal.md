## Why

The list-query surface is split across two packages that never meet. `@zeroxsolutions/jsonapi`'s
`lib/query/` translates syntax and validates nothing; `@zeroxsolutions/db`'s `assertQueryableFields`
validates but only if a finder remembers to call it. Nothing connects them, and the shortest path is
the unsafe one - `parse-query.ts`'s own docblock says the result "feeds the existing repository
finders directly", which is exactly the wiring with no whitelist in it. Sorting alone is enough to
read a column that is never returned: its order is an oracle a caller can page through.

Six defects were measured while establishing that, none of them about syntax preference:

- `fields[TYPE]=` with an empty value is dropped, so a client asking for **no** fields receives
  **every** field. The spec says an empty value means no fields.
- No `400` on an unrecognised query parameter, which the spec makes a MUST. A typo turns `filter`
  into "no filter" - every row instead of none.
- `contains` / `startsWith` / `endsWith` emit `ilike`, a Postgres-only operator. SQLite answers
  `near "ilike": syntax error`, so all three are unusable on D1 - while the function's own generic
  accepts `SQLiteTable`, so they type-check and fail at runtime.
- LIKE wildcards inside a user value are not escaped: `contains=%` matches every row.
- An unresolvable column is skipped rather than refused, so a filter that cannot be applied widens
  the result instead of failing.
- `filters` is a flat AND list, and `buildFilterConditions(table, filters)` holds one table, so
  neither `OR` nor a relationship path can ever be expressed. Both would need the signature to
  change, which is a second breaking release if it is not done here.

Separately, the wire is not JSON:API at all: `limit`, `offset`, `orderBy`, `filters`, `search`
against the spec's `page[limit]`, `page[offset]`, `sort`, `filter` - and `search` is a name the spec
forbids outright, since a custom parameter's base name must carry a non `a-z` character.

## What Changes

**`@zeroxsolutions/jsonapi`** gains one entry point, `defineJsonApiQuery(spec)`, that returns a
parser bound to a permit-list. It deep-parses the bracket forms itself, because Hono and `hc` hand
over a flat `Record<string, string>` and never decompose `filter[a][condition][path]`. Every list is
a permit-list and an omitted list permits nothing, so a column added to a table later is refused
until someone lists it rather than exposed until someone hides it. `parseFields` gains the spec's
empty-value semantics; unrecognised and ill-named parameters are refused with `400`.

**`@zeroxsolutions/db`** gains a filter tree - a node is a condition or a conjunction group - in
place of the flat array; the flat form stays valid as a root of conditions. `notBetween` is added to
close the operator set. `buildFilterConditions` takes a query context rather than a bare table, so
relationship paths become additive rather than a second break. The three LIKE operators pick their
dialect and escape the user's wildcards; an unresolvable field throws instead of being skipped;
`search` is removed; `serializeQuery` emits the flat bracketed keys an `hc` caller must send.

**The wire** follows the filter structure the Drupal JSON:API module deployed - conditions and groups
addressed by label, joined through `memberOf` - because the base spec reserves `filter` and defines
nothing inside it, and that is the only convention with a large installed base. Operator tokens are
the lowercase names `db` already uses, so one vocabulary exists rather than two with a table between
them.

## Success Criteria

- A query naming a field, operator, resource type or relationship the endpoint did not list is
  refused with `400` before any code that would execute it runs.
- `fields[links]=` returns no fields of that type; the previous behaviour returned all of them.
- An unrecognised or ill-named query parameter is refused with `400`.
- `contains` / `startsWith` / `endsWith` execute on D1 and on Postgres, and a value containing `%`
  or `_` matches those characters literally.
- `(a OR b) AND c` is expressible on the wire and reaches SQL as one condition tree.
- A filter whose field cannot be resolved fails the request; it is never dropped.
- `serializeQuery` output, sent as an `hc` query, parses back to the object it was built from.
- Enabling a relationship path later requires no change to the wire format, `FilterNode`, or
  `buildFilterConditions`' signature.

## Non-Goals

- **Relationship (dot) paths stay refused.** The grammar accepts them and the signature accommodates
  them; the permit-list declines every one. Turning a path on requires deciding how that join
  carries its own tenancy, which is a design question of its own - in this workspace `orders` keys
  `payout_methods` and `account_settings` by user, so a join there needs scoping that a filter clause
  does not supply.
- No cursor pagination. `page[offset]` / `page[limit]` stays; the registered cursor profile is a
  separate change.
- No `search`. It is expressible as a `contains` condition on a named field, which also says which
  field is being searched.
- No product adoption. AffiTrack consumes the released packages in its own change.
- No conjunctions beyond `and` / `or`.

## Capabilities

### New Capabilities

- `jsonapi-query`: the JSON:API query surface - deep parsing of the reserved `filter` and `page`
  families plus `sort`, `include` and `fields`, bound to a per-endpoint permit-list that refuses
  anything unlisted, and type coercion driven by that declaration.
- `db-query`: the persistence query vocabulary - the filter tree, the operator set, dialect-correct
  condition building, and the field whitelist a finder asserts before building SQL.

### Modified Capabilities

- None. No spec under `openspec/specs/` covers either package's query surface today.

## Impact

- Breaking for both packages. `filters` changes type, `search` is removed, `buildFilterConditions`
  changes signature, and requests that previously passed unnoticed now receive `400`.
- The break has two reaches. Inside `db` it lands immediately on both base repositories, which take
  `orderBy?: OrderByValue[]` and call `buildOrderBy` - they are part of this change, not fallout from
  it. Outside, AffiTrack's `packages/links` consumes `baseQuerySchema`, `buildFilterConditions`,
  `assertQueryableFields` and `QueryableFields`, but pins `@zeroxsolutions/db` at `^1.5.0` from the
  registry through the catalog, so it does not move until that entry is bumped on purpose.
- Released through Nx Release as independent versions - a major for `db` at `1.5.0`, a pre-1.0 break
  for `jsonapi` at `0.1.1`; AffiTrack adopts them in its own change by bumping the `catalog:`.
- The wire changes shape for any future client: `page[...]`, `sort`, `filter[...]` replace `limit`,
  `offset`, `orderBy`, `filters`, `search`.
