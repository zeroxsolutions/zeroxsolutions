# A collection query typed from the document it reads

Measured at zeroxsolutions `4d80c83` (`response` 0.12.x, `query` 0.5.1, `db` 9.0.1, the versions travel
installs) and travel `5791136e`.

## Why

A client names what it filters, sorts, selects and includes as bare strings, and nothing between the
document a gateway publishes and the query a client writes checks one against the other:

- `RawFilterCondition` is `{ field: string; operator: string; value: unknown }` and `SortField.field` is
  `string` (`query/src/filter.ts`, `collection-query.ts`). `renderCollectionQuery` is generic over the leaf
  alone, so `{ field: 'openState.statu', operator: 'equal' }` compiles.
- `collectionQuerySchema` declares every parameter `z.string().optional()` on a `looseObject`, because the
  renderer writes positional labels (`filter[f0][condition][path]`) no fixed shape enumerates. hono's
  `InferRequestType` therefore types a route's query as an index signature of strings, and the emitted
  document lists the permitted names in prose only (`Permitted: ...`), so no generated client is typed.
- `jsonApiResource` keeps `type: string` and `relationships: Record<string, RelationshipDef>`, and
  `declaredDocumentShape` answers `Record<string, string[]>` and `string[]`. The runtime already walks the
  relationship graph correctly; its literals are lost before any client could narrow by them.
- A permit's `Field` argument is bound by hand, to the row's keys (`QueryableFields`), so a published path
  such as `openState.status` or `costs.entry.amount` has no type to be checked against and each consumer
  keeps a hand-written tuple of such names.
- `buildFilterConditions` and `buildOrderBy` resolve a name to a top-level column or throw
  `UnknownQueryField`. Every filter no column answers is a hand-written switch in a repository, which is
  why travel's catalogue holds `PLACE_SEARCH_FIELDS` beside `QUERYABLE` and pins `maxDepth: 1`: its switch
  reads the root and nothing below it.

travel shipped the consequence: `filter[openNow]=true`, `filter[activity]` over an unpublished relation, and
a `costCurrency` parameter beside the tree that changes what `filter[entryCost]` matches. A client could
not see that any of them named nothing the document publishes.

## The standard these follow

- JSON:API 1.1 reserves the `filter` family and is agnostic about its strategy. Its Recommendations give
  one form, `filter[<field or association>]=a,b`, several such filters AND-ed.
- The grammar this package parses is the Drupal JSON:API module's (`query/src/filter-params.ts`): a
  shorthand `filter[path]=value` for equality, and a long form of labelled conditions
  (`path`, `operator`, `value`) and groups (`conjunction` `and`/`or`, `memberOf`) nested to any depth.
  A dotted path joins a relationship's name to its field. Nothing here changes the grammar or its depth;
  `maxDepth` stays each permit-list's own bound.
- A relationship path is "a dot-separated ... list of relationship names", and a server that cannot
  identify one "MUST respond with 400". `fields[TYPE]` "refers to the name(s) of the fields", a field being
  an attribute or a relationship, applies to primary and included resources alike, and an empty value
  means no fields.

## 1. Permits named off the response schema (`query`)

`AttributePath<T, Depth extends number = 3>` is every dotted path into `T`, where `T` is the inferred
attributes of a resource: an object steps into its members, an array into its element. The depth bounds
typecheck cost and nothing else.

`permitsFor(attributesSchema)` declares the path-keyed families with completion:

```ts
const p = permitsFor(placeAttributesSchema);

export const placeQueryPermits = {
  filterItem: filterValueSchema,
  filterable: {
    ...p.filter('openState.status', ['equals', 'in']),
    ...p.filter('activities', ['in']),
    ...p.filter('costs.entry.amount', ['lte', 'gte', 'between'], { requires: ['costs.entry.currency'] }),
    ...p.filter('costs.entry.currency', ['equals']),
  },
  ...p.sort(['name', { path: 'costs.entry.amount', requires: ['costs.entry.currency'] }]),
  ...declaredDocumentShape(placeResource),
} as const satisfies CollectionQueryPermits<typeof filterValueSchema, AttributePath<PlaceAttributes>, FilterOperator>;
```

- `p.filter(path, operators)` reads the zod type at `path` at runtime and wraps it in the coercion a query
  string needs (number, boolean, enum from text), so a filter value is always one the attribute holds. A
  path the schema lacks does not compile.
- `p.sort` takes scalar leaf paths only, and answers `{ sortable, sortRequires }`: `sortable` the names,
  `sortRequires` the `requires` of each entry that declared one.
- `requires` names filter paths that must stand as siblings in the same `and` group, the implicit root
  included; on a sort they must stand in the root. The guard refuses a leaf or an order missing one with
  `QueryNotPermitted`. A currency in an enclosing or a neighbouring group does not count, because an `or`
  above the amount lets it match alone.
- A computed attribute is in the response schema, so its paths come with it and it is filterable and
  sortable like any other. `computed` keeps its one meaning: a fieldset may name the attribute, and the
  guarded fieldset never carries it.
- A hand-written `CollectionQueryPermits` still type-checks; `permitsFor` is the typed route to one.

## 2. The query schema names its keys (`query`)

`collectionQuerySchema(permits)` builds one key per permitted name, and `resourceQuerySchema` the two
document families of the same list:

| Key                                    | Input type                                                                          | Emitted parameter                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `page[offset]`, `page[limit]`          | numeric string                                                                      | `integer`, `maximum: maxLimit` on the limit                                                          |
| `sort`                                 | `` `${Token}` \| `${Token},${string}` ``, a token being `name` or `-name`           | array, `style: form`, `explode: false`, `items.enum` of every token                                  |
| `fields[<type>]`                       | the same comma list over `fields[type]` and `computed[type]`                        | array with `items.enum`                                                                              |
| `include`                              | the same comma list over `include`                                                  | array with `items.enum`                                                                              |
| `filter[<path>]`                       | one key per path permitting `equals`, typed by that path's `type`                   | one parameter per path, its schema read off `type`                                                   |
| `filter[<label>][condition\|group]...` | template-literal keys (`` `filter[${string}][condition][path]` `` and its siblings) | `filter`, `style: deepObject`, with enums for `path`, for `operator` per path, and for `conjunction` |

A shorthand key spelled wrong matches no declared key and no long-form pattern, since the pattern requires
a `[condition]` or `[group]` segment, so it is a compile error where it is an index-signature hit today.
The output is unchanged: the schema still pipes through the parser and the guard, which stays the runtime
refusal for a client that is not TypeScript.

The renderer writes a root-level `equals` condition in the shorthand and everything else in the long form.

## 3. The document graph keeps its literals (`response`)

`jsonApiResource(type, attributes, { relationships })`, `toOne` and `toMany` keep the type name, the
attribute keys and each relationship's related resource as types. `toOne` and `toMany` infer the loader's
context from the loader and from the related resource rather than from an explicit type argument: an
explicit `toOne<Ctx>(...)` stops TypeScript inferring the related resource, which widens it and drops every
literal below it. An edge declared against the wide `RelatedResource`, which a pair of resources naming each
other still needs on one side, contributes its own name to the paths and nothing below it. Off that graph,
with the runtime's rule that a path never revisits a type:

- `IncludePath<R, Depth = 3>`: every dotted relationship path from `R`.
- `ReachableType<R, Depth>`: the types those paths reach, `R` included.
- `Fieldsets<R, Depth>`: `{ [T in ReachableType]?: (AttributeKey<T> | RelationshipName<T>)[] }`.

`declaredDocumentShape(resource, { maxIncludeDepth = 3 })` answers those types and cuts its runtime walk at
the same depth, which matches `IncludePath` in `db`, the depth a route's relation load reaches. A deeper
path is a permit raising `maxIncludeDepth` on purpose.

A fieldset may name any reachable type whether or not the same query includes it; JSON:API permits it and
tying `fields` to `include` in the type costs more than it catches.

## 4. A client builds the query off the permits (`query`)

```ts
import type { TripQueryPermits } from '<the gateway package>'; // type-only: erased from the browser chunk
import { collectionQuery } from '@zeroxsolutions/query';

const query = collectionQuery<TripQueryPermits>({
  filter: [{ field: 'status', operator: 'in', value: ['upcoming', 'ongoing'] }],
  sort: [{ field: 'startsAt', direction: 'asc' }],
  include: ['items.place.media'],
  fields: { trips: ['name', 'startsAt', 'items'], places: ['name', 'openState'], media: ['url'] },
  offset: 0,
  limit: 20,
});
await client.api.v1.trips.$get({ query });
```

- A condition is a union discriminated on `field`. `operator` is one the permit grants that field, and
  `value` is the field's domain type in the shape its operator takes: a list for `in` and `notIn`,
  `{ from?, to? }` for `between` and `notBetween`, nothing for `isNull` and `isNotNull`, a scalar otherwise.
- A group, `{ conjunction, children }`, is typed only where `P['maxDepth']` is a literal above 1, and nests
  no deeper than it. `maxNodes` and `requires` stay runtime checks.
- `sort`, `fields` and `include` take the names part 1 and part 3 declare. `include: ['items.media']`,
  `fields: { places: ['openState.status'] }` and `fields: { regions: [...] }` from a trip do not compile.
- The result's type is the route's own query input from part 2, so hono takes it uncast.
- `renderCollectionQuery<P>(query)` renders a query typed the same way, which is what a gateway forwarding
  a guarded `PermittedCollectionQuery<..., ServicePermits>` to its service passes. No overload takes bare
  strings.

## 5. A resolver per path no column holds (`db`)

```ts
const resolvers = {
  'openState.status': (leaf) => openStateCondition(leaf, now),
  activities: (leaf) => facetCondition(leaf, activitiesTable),
  'costs.entry.amount': (leaf) => compare(entryCostAmount(), leaf),
  'costs.entry.currency': (leaf) => compare(entryCostCurrency(), leaf),
} satisfies FilterResolvers<typeof placesTable, typeof placeQueryPermits>;

buildFilterConditions({ table: placesTable, filter: query.filter, resolvers });
buildOrderBy(placesTable, query.sort, { resolvers: { 'costs.entry.amount': () => entryCostAmount() } });
```

- A leaf resolves to the resolver keyed by its exact path, else to the column of that name, else
  `UnknownQueryField`: a leaf is never skipped, because a skipped condition widens the result.
- The resolver runs at every level of the tree, so an `or` group over computed paths works with nothing
  written for it.
- `FilterResolvers<Table, P>` requires one resolver for each filterable path that is not a column and
  refuses a key the permit does not grant, so a path permitted without an expression, or an expression for
  a path nobody permits, fails to compile. `assertQueryableFields` accepts the resolver keys.
- Both new arguments are optional, so an existing call is unchanged. Ordering keeps its null placement and
  direction handling.
- Out of scope: deriving joins or `EXISTS` from drizzle relations by path. The resolvers are explicit, and
  nothing has asked for a second derivation.

## Release and order

| Package                    | Bump  | Why                                                              |
| -------------------------- | ----- | ---------------------------------------------------------------- |
| `@zeroxsolutions/response` | major | `jsonApiResource` and `declaredDocumentShape` change their types |
| `@zeroxsolutions/query`    | 1.0.0 | the schema's input, the renderer's signature and the new builder |
| `@zeroxsolutions/db`       | minor | two optional arguments and a new type                            |

Built and released in that order, since `query` reads `response`'s graph types and `db` reads `query`'s
permit types. Each release is scoped to its package, from a clean tree with `dist` deleted first.

The travel changes that adopt this (the place wire, the region `createdAt` order, the gateways' exported
permit types, every client call site) are their own spec.

## Testing

| What                                         | Level                          | What it asserts                                                                                                                |
| -------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| every compile error promised in parts 1 to 5 | type spec (`*.types.spec.ts`)  | `@ts-expect-error` on each wrong name, operator, value shape, include path and fieldset member, and a passing case beside each |
| `permitsFor`                                 | unit                           | the coerced type at a path, `requires` refusals in the root, in a nested `and`, and across an `or`                             |
| the renderer                                 | unit                           | shorthand for a root `equals`, long form otherwise, and render-then-parse returns the query given                              |
| the emitted document                         | unit, over `@hono/zod-openapi` | the enums and one `filter[path]` parameter per equality path                                                                   |
| resolvers                                    | integration, real Postgres     | a resolved leaf at the root and inside an `or` group, an unresolved non-column name refused, a resolved order                  |

## First step of the plan

Before any other code: a spike that declares one object with explicit keys and a template-literal record
for the long form, reads it back through hono's `InferRequestType`, and emits it through
`@hono/zod-openapi` with a nested `deepObject`. If either half fails, the long form falls back to an
untyped catch-all, the builder alone types a grouped tree, and part 2 says so; the shorthand keys stay
typed either way.
