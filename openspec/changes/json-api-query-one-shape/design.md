## Context

Every claim below was measured against the built packages, not read from source. The commands are
recorded so they can be re-run rather than believed.

**The six members, and which reach anything.** `defineJsonApiQuery(...).parse(raw)` returns
`{ offset, limit, sort, filter, fields, include }`. Four execute; `fields` and `include` are parsed,
permit-listed, rendered back to the wire by `renderJsonApiQuery`, and consumed by nothing. `db`'s
find options carry `with` (drizzle's relational config) but no column selection at all.

**The rename between them.** Handing a parsed query to a finder needs `sort -> orderBy` and
`filter -> filters`. `limit` and `offset` already match. That is the entirety of the "conversion"
the two packages need - two names.

**The duplication is deliberate and documented.** `packages/db/src/utils/filter.spec.ts` carries a
describe block, `FilterNode conforms to the wire package FilterTree`, whose comment reads: "The wire
package parses into `FilterTree` and this toolkit executes `FilterNode`, with no import between them
at runtime - they agree by structure alone." Two type-only assignments are the drift detector, and
`@zeroxsolutions/jsonapi` is a devDependency held for them. `jsonapi`'s `sort.ts` states the other
half: "A single sort instruction - structurally the house `OrderByValue`."

**Why nothing is broken today.** An omitted permit-list permits nothing, so `include` and `fields`
are refused with `400` - which is what the wire standard requires of a server that does not support
them. Conformance is currently obtained by refusal.

**What breaks on the day someone declares one.** The parser accepts, nothing executes, and the
response is a `200` that omits the mandated `included` member and carries every field the caller
asked to exclude. The wire standard's words for those two are `MUST` and `MUST NOT` respectively.

## Goals / Non-Goals

**Goals:**

- One declaration per concept across the two packages, with no drift detector, because there is
  nothing left to drift.
- A parsed query passed to a finder as it stands.
- `include` and `fields` either execute or keep refusing - never accept-and-ignore.

**Non-Goals:**

- Adopting this in any consuming product.
- Pushing `fields` into SQL as a column projection.
- Emitting OpenAPI parameter declarations from the query declaration.
- Anything about how a caller's role or scope reaches a service.

## Decisions

### `db` depends on `jsonapi`, and the other two directions are worse

The shared types must live in one package. Three placements were weighed:

| direction | cost |
| --- | --- |
| **`db` -> `jsonapi`** (chosen) | a consumer using `db` without JSON:API still installs `jsonapi` |
| `jsonapi` -> `db` | the wire package would depend on drizzle - a format library pulling an ORM |
| a third type-only package | cleanest direction, but a third published artifact to version and release for four interfaces |

The chosen direction is acyclic, and it is the one `jsonapi` was already written for: `FilterTree`
is generic in its leaf precisely so an executor supplies the operator vocabulary. `db` supplies
`FilterValue` as that leaf. The third option stays available if a `db` consumer with no JSON:API
surface ever appears; nothing in this change forecloses it.

### The names come from the wire package, not from `db`

`sort` and `filter` win over `orderBy` and `filters` because the wire standard fixes them - `sort`
is a reserved query parameter family, and the object is produced by parsing it. Renaming in the
other direction would mean the wire package renaming a member the standard names.

This is a breaking change to `db`'s exported surface. It is worth taking rather than aliasing,
because an alias is the two-vocabulary state with one of them deprecated, and both stay readable
and reachable for as long as anyone leaves them.

### `baseQuerySchema` is removed rather than deprecated

It states the same four things as the parsed query, under `db`'s names, as a zod object. Keeping it
leaves a consumer choosing between two entry points where one of them - the one that skips the
permit-list - is the shorter path. Its recent history is the argument: within one week it lost its
coercion (breaking every real query string), carried an unrepresentable `undefined` branch (making
any OpenAPI document containing it unemittable), and declared a page cap of 200 against a repository
that clamps at 100. Each was invisible in the declaration and only a real request showed it.

### `fields` is applied at serialization, `include` at the read

The standard constrains the document, not the read: *"an endpoint MUST NOT include additional fields
in resource objects of that type in its response."* Nothing requires the columns to go unread. So
`fields` belongs to the serializer, which is where the existing comment already promised it would
be applied. A `columns` projection in `db` remains an available optimization and is out of scope.

`include` is the opposite: the related rows must actually be fetched, and only `db` holds the
relational schema. So `db` takes the flat path list the wire states and builds the relational fetch,
and `jsonapi` assembles the `included` member from what comes back. The translation from
`["owner", "owner.profile"]` into a nested relational config is a real transform, not a rename, and
it is the one piece of genuine conversion in this change.

### A fieldset is applied by constructing the serializer per request, not by passing options to it

The standard settles the scope: *"A resource object's attributes and its relationships are
collectively called its fields."* So `fields[TYPE]` restricts both, and `projection` - which
ts-japi documents as hiding or showing **attributes** - covers only half of it.

`serialize(data, options)` does merge runtime options over the constructor's and rebuild its
helpers, so a per-request projection is honoured. But the merge is deep, and that decides the
mechanism. Measured against the installed `ts-japi@1.12.3` using its own merge, not a stand-in:

| constructor | runtime | result |
| --- | --- | --- |
| `projection: null` | `{}` | `{}` - the empty fieldset works |
| `projection: {a:1}` | `{}` | `{a:1}` - a static projection cannot be narrowed |
| `relators: {owner, tags}` | `{owner}` | `{owner, tags}` - relationships cannot be narrowed |

A subset passed at runtime unions with what the serializer already holds rather than replacing it.
So the request's fieldset is applied by building the serializer for that request - projection for
the attributes, only the permitted relators for the relationships - and never by handing a subset
to a serializer that already carries a wider set. That path also composes with the `included`
work, which needs those same relators.

### An unresolvable include path is refused by `db`, not left to the driver

Drizzle does raise on a relation its schema does not hold - measured against a real Postgres, both
at the top level and nested - so the silent-widening risk this toolkit already guards against for
filters does not exist here. What it raises is `Cannot read properties of undefined (reading
'referencedTable')`, which names neither the path nor the fact that a relation was the problem.

So the check is worth having for the message alone, and it matches what this toolkit already does
one layer over: an unresolvable filter field raises `UnknownQueryField`, naming the field. A caller
debugging an include gets the same quality of answer as a caller debugging a filter, rather than a
`TypeError` from inside the driver.

## Risks / Trade-offs

- **A breaking release of `db` with no consumer ready.** The published surface changes: two renamed
  members, one removed schema, three types that become aliases. Mitigated only by the release being
  honest about it - a consumer upgrades deliberately, and the compiler names every site.
- **`db` gains a runtime dependency.** A `db` consumer with no JSON:API surface now installs
  `jsonapi`. Accepted, with the third-package escape recorded above.
- **`include` execution is the largest new surface here**, and the one place a bug would be a wrong
  read rather than a refused request. It is also the only part not already implemented on one side
  or the other.
- **Removing the drift assertions removes a real detector.** That is the point - they detect drift
  between two declarations, and after this there is one - but if the merge is done wrong, the thing
  that would have caught it is gone. So the type unification lands before the assertions are
  deleted, not after.

## State Model

Not applicable: no workflow or runtime state is introduced. The query object is a value.

## Migration Plan

Order matters, and each step ends with the gate green so no step depends on the next one landing.

1. **`jsonapi` first, additively.** Apply `fields` at serialization; assemble `included`. Nothing in `db` changes, nothing breaks, and this can release on its own.
2. **`db` consumes `jsonapi`'s types.** Move the dependency, alias the three types to the wire
   package's, keep the member names as they are. The existing drift assertions must still pass -
   this is the step they exist to guard - and only then are they deleted.
3. **`db` renames its two members** and removes `baseQuerySchema`. This is the breaking step and it
   is deliberately last and alone, so the release that carries the break carries nothing else.
4. **`db` executes an include path list.**

Rollback is per step: each is a released version, and a consumer pins the last one that suited it.

## Open Questions

None outstanding. Both were settled by measurement and the answers are recorded in Decisions.
