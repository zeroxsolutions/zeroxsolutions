# A collection document built on the resource

Measured at zeroxsolutions `45c39a9` (origin/master) and travel `master`, on 2026-11-22.

## Approval

Approved by the owner on 2026-11-22, in their words: "approve". The owner settled the open questions
(section 8) as follows:

1. Rows a relationship's loader answers are always encoded where the related resource declares `row`.
2. Option A: `@zeroxsolutions/response` depends on `@zeroxsolutions/query`.
3. A member computed after encoding (travel's `withSpendingTotals`) is computed on domain rows instead,
   and declared in the codec.
4. The codec option is named `row`.
5. No OpenAPI 3.2 generator workaround. A QUERY route declares `createRoute({ method: 'query' })`, and its
   3.2 document waits for honojs/middleware#2136.

A later ruling, also on 2026-11-22, in the owner's words: ".meta theo nguyên tắc của builder pattern" (`.meta`
follows the builder pattern's rules). A step called again sets its value again and the last call wins. A `meta`
member set twice keeps the later value, and a second `.paged()` or `.linked()` replaces the first instead of being
refused. `serialize()` still checks the final state, so the refusal of two different totals or requests (section
2.3) is withdrawn.

This replaces PR #105, which narrowed `collectionLinks` (`families`) and then added
`collectionPageMeta`. Both are dropped; the two form-body specs from that PR are kept.

## 1. What the code says today

### 1.1 A resource's `attributes` is not a codec, and the resource holds no encode direction

- `jsonApiResource` (`packages/response/src/resource.ts`) reads `attributes` for two things only:
  - its keys, which become a ts-japi projection;
  - the document schemas.

  `serialize` and `serializeMany` hand the rows to ts-japi as given, with no `parse` and no `encode`.

- `options.id` is wire-only by its own docblock: "Pass the wire half of a codec (a TypeID codec's `.in`),
  never the codec". travel passes `provinceResponseSchema.shape.id.in`.
- A relationship's `read` is an arbitrary function (`(row) => row['region']`, `(row) => row['placeId']`),
  so the resource cannot say which row member feeds which relationship.
- The codec that exists is the route module's `<entity>ResponseSchema` /
  `<entity>WithRelationsResponseSchema`. It is `id` (a TypeID codec) + the attributes + one member per
  relationship. travel's `provinceResponseSchema` and `itemResponseSchema`
  (`packages/api/src/entrypoints/{staff,customer}/schema/`) show it, and the routes apply it by hand:
  `items.map((row) => z.encode(countryResponseSchema, row))`. travel has 71 files calling
  `collectionLinks(` and 76 calling `serializeMany(`.
- So the codec has to be handed to `jsonApiResource` once (section 2.1).
- `z.encode` also strips members the schema does not declare, which travel's `customer/routes/index.ts`
  relies on. The builder keeps that, because it calls `z.encode`.

### 1.2 The loaders

`RelationshipLoader<C>` is `(ids, context) => Promise<readonly Row[]>`. `loadRelated`
(`packages/response/src/document-load.ts`) does the following:

- it hands the loader the ids `read` takes off the **already encoded** primary rows, so these are wire
  ids;
- it checks each answered row with `assertRowId`;
- it keeps each answered row as it is.

travel's place loader is `publishedPlacesOf` (`packages/api/src/entrypoints/customer/catalogue.ts`). It
encodes by hand at both ends:

- it decodes each wire id (`placeResponseSchema.shape.id.parse(id)`);
- it reads the catalogue;
- it encodes every row (`read.flat().map((place) => z.encode(placeResponseSchema, ...))`).

### 1.3 Style in the house

- Declarations are values: `jsonApiResource`, `toOne`, `toMany`, `listResponse`, `permitsFor`, and
  `defineSearch` (`packages/routing/src/search/define-search.ts`). There is no `defineResource`.
- No fluent chain exists yet. `defineSearch` returns an object of functions named for what they return,
  one of them a past participle (`carried`). `paged` and `linked` follow `carried`, `collection` follows
  the resource's `collectionDocument`, and `serialize(...context)` reuses the resource's verb.

### 1.4 How the document type follows the members today

- `serializeMany<X extends CollectionExtras>` returns `CollectionDocumentFor<output<A>, X, I, ...>`.
- `CollectionDocumentFor` reads `[X] extends [{ meta: infer M }]` and `[X] extends [{ links: infer L }]`.
  A member that was passed is present and typed exactly as passed.
- `listResponse(..., { meta, links })` declares the same document from the schemas. A handler's document
  checks against it (`collection-members.types.spec.ts`).
- The builder therefore only has to arrive at the same `X`. Its result type is the existing
  `CollectionDocumentFor`, and nothing new about it needs proving.

### 1.5 Routes that touch the rows or the document around the serializer

travel's trip list (`customer/routes/trips.ts`) does three things around the serializer:

- it encodes each row;
- it passes the encoded rows through `withSpendingTotals`, which adds an edge-computed member;
- it post-processes the document with `withCans`.

The builder's result is a plain document, so `withCans` still applies after it. A member computed
**between** encoding and serializing has nowhere to go in a builder that encodes. It is computed on the
domain rows instead and declared in the codec (settled question 3).

## 2. The API, in `@zeroxsolutions/response`

### 2.1 The codec, declared once (`src/resource.ts`)

```ts
export interface ResourceOptions<R, I extends string = string, M extends Record<string, unknown> = never, D = never> {
  relationships?: R;
  id?: ZodType<I, I>;
  meta?: ResourceMeta<I, M>;
  /**
   * The codec from a row as the domain holds it to the row this resource serializes: its `id`, its attributes, and
   * the member each relationship's `read` takes. Every row the builder serializes, primary or loaded, is encoded
   * through it. Omitted, rows are taken as wire rows, as `serializeMany` takes them.
   */
  row?: ZodType<D, Row<I>>; // output: the domain row; input: the wire row. z.encode(row, domain) is the wire row.
}
```

The name is free (`row` here). Declaring it is checked once, in `assertDeclaration`. The codec must be
an object schema, or a pipe or codec ending in one, whose wire side declares `id` and every attribute
name. Otherwise the declaration throws, naming the missing member. Relationship members cannot be
checked there, because `read` is arbitrary. The proof plan in section 7.2 covers them.

### 2.2 The builder (`src/collection-builder.ts`, exported from `src/index.ts`)

```ts
/** The structural part of a guarded query the builder reads: the document's shape and the page window. */
export interface CollectionRequest extends RequestedDocumentShape {
  offset?: number;
  limit?: number;
}

export interface JsonApiResource<A, C, T, R, I, O, D = never> {
  // ...every existing member unchanged...
  /** Starts one read's collection document. Domain rows where the resource declares `row`; wire rows otherwise. */
  collection(rows: readonly RowOf<I, D>[], query?: CollectionRequest): CollectionBuilder<A, C, T, R, I, O, {}>;
}

/**
 * One collection document being built. Each method answers a new builder and leaves this one as it was, so a
 * builder can be shared and branched. Any method may be called in any order; a step called again sets its value again,
 * the last call winning, and `serialize` checks the final state.
 */
export interface CollectionBuilder<A, C, T, R, I, O, X extends CollectionExtras> {
  /** Counts the collection and pages it by the query's own window: `meta.total`, and the window links and meta use. */
  paged(total: number): CollectionBuilder<A, C, T, R, I, O, Paged<X>>;
  /** Adds `self` and the pagination links: the GET request received, with only `page[offset]` changed. */
  linked(
    path: string,
    received: Readonly<Record<string, string | undefined>>,
  ): CollectionBuilder<A, C, T, R, I, O, Linked<X>>;
  /** Adds the route's own top-level meta members; called again, it adds more. */
  meta<const N extends Record<string, unknown>>(members: N): CollectionBuilder<A, C, T, R, I, O, WithMeta<X, N>>;
  /**
   * Builds the document, after checking what the builder was given.
   *
   * @throws CollectionBuildError naming what is missing or contradictory (section 2.3)
   */
  serialize(
    ...context: LoadContextArguments<C>
  ): Promise<CollectionDocumentFor<output<A>, Final<X>, I, Linkages<T, R, I>, O>>;
}
```

The type-level state lives in `X`. It uses three marker keys, which `Final<X>` strips:

- `Paged<X>` records `paged: true` and adds `{ total: number }` to the meta.
- `Linked<X>` records `linked: true` and sets `links: CollectionLinks`.
- `WithMeta<X, N>` intersects `N` into the meta, so every member added is in the result type.
- `Final<X>` decides the page's meta from the markers:
  - **paged and linked** (today's GET) gives `meta: { total: number } & N`;
  - **paged and not linked** (a body query) gives `meta: PagedCollectionMeta & N`;
  - **not paged** gives `meta: N`, or no meta member when nothing was added.

`src/primitives.ts` adds the extended counted meta:

```ts
/** A counted page sent without links: the total, and the window the read served. */
export const pagedCollectionMetaSchema = countedCollectionMetaSchema.extend({
  page: z.object({ offset: z.number().int().nonnegative(), limit: z.number().int().nonnegative() }),
});
export type PagedCollectionMeta = z.output<typeof pagedCollectionMetaSchema>;
```

A route with its own members declares `pagedCollectionMetaSchema.extend({ ... })` (or
`countedCollectionMetaSchema.extend(...)` for GET) in `listResponse`. The builder's `.meta({...})`
result then checks against that.

### 2.3 What `serialize()` checks at runtime

The builder records what it was given. `serialize` throws `CollectionBuildError` (an `Error` subclass
exported from response) before loading anything. The cases:

| Given                                                                    | Error                                                                              |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `.linked(...)` without `.paged(total)`                                   | `linked() needs paged(total): a last link cannot be written without the total`     |
| `.paged(total)` with a query lacking a numeric `offset` and `limit`      | `paged() needs the guarded query's offset and limit; collection() was handed none` |
| `total` not a non-negative safe integer                                  | `paged() takes a non-negative integer total; got <value>`                          |
| `.meta({...})` naming `total`, or naming `page` on a page that writes it | `meta() cannot set "<name>"; paged() writes it`                                    |
| a row whose encoded `id` fails the resource's `id` schema                | `a "<type>" row encodes to id "<id>", which its id schema refuses`                 |

Types help where it costs nothing. The result type follows the markers, so a GET chain types `links`
and a body-query chain does not. The ordering rules above are enforced only at runtime, as the owner
asked.

## 3. Where each piece lives

| Piece                                                                                                                     | Package / file                                    | New or kept                                 |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------- |
| `ResourceOptions.row`, `JsonApiResource.collection`                                                                       | response `src/resource.ts`                        | new, optional                               |
| `CollectionBuilder`, `CollectionRequest`, `CollectionBuildError`                                                          | response `src/collection-builder.ts`              | new                                         |
| Encoding loaded rows through the related resource's `row`                                                                 | response `src/document-load.ts`, in `loadRelated` | new behaviour, only where `row` is declared |
| `pagedCollectionMetaSchema`, `PagedCollectionMeta`                                                                        | response `src/primitives.ts`                      | new                                         |
| `collectionLinks`, `pageOffsets`, `pageOffsetOf`, `CollectionLinks`                                                       | query `src/collection-links.ts`                   | kept, unchanged                             |
| `serialize`, `serializeMany`, `CollectionExtras`, `RequestedDocumentShape`, `listResponse`, `countedCollectionMetaSchema` | response                                          | kept, unchanged                             |
| `@zeroxsolutions/query` dependency                                                                                        | response `package.json`                           | new (section 4)                             |
| The two form-body specs                                                                                                   | query, on `feat/collection-builder` as `d93199d`  | kept                                        |

## 4. The query dependency, in release terms, against the jsonapi alternative

**What it means in practice.** Today the packages that depend on `@zeroxsolutions/query` are db,
jsonapi, routing and server. A query release (any `fix` or `feat` in it) makes `nx release` bump each of
them, and the ones that depend on those, by at least a patch.

If response depends on query, **response joins that list**. Every query release then also republishes
response. jsonapi and server already depend on query, so they are bumped anyway, and the net cost is
**one more package, response, released per query release**. A consumer such as travel or AffiTrack
installing response also installs query, which it already installs for its routes.

Two rules from CLAUDE.md apply to that extra package:

- a scoped release (`--projects`) still versions and tags response, so it must be published too;
- response's dependency range must be bumped with each query release, which `nx release` does, never
  a hand edit.

**The alternatives.**

| Option                                                         | No new edge                             | Method on the resource                    | One `page[offset]` writer                           | Cost                                                                                                                                    |
| -------------------------------------------------------------- | --------------------------------------- | ----------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| A. response depends on query (chosen)                          | no                                      | yes                                       | yes                                                 | response is released with every query release                                                                                           |
| B. builder in `@zeroxsolutions/jsonapi`, which depends on both | yes                                     | no: `collectionOf(resource, rows, query)` | yes                                                 | a second import site; the builder cannot be `resource.collection(...)`; jsonapi already re-releases on every query and response release |
| C. copy the link writer into response                          | yes                                     | yes                                       | no: two writers against one reader (`pageOffsetOf`) | the copies can drift; commit `82fa843` put writer and reader in one file to stop exactly that                                           |
| D. move `collectionLinks` into response                        | no: query would then depend on response | yes                                       | yes                                                 | frontends importing `pageOffsetOf` from query would pull in response and ts-japi                                                        |

The owner's chain is a method on the resource, and only A keeps that with one writer, so A was chosen.

## 5. Before and after

### 5.1 A GET route (travel `packages/api/src/entrypoints/staff/routes/countries.ts`)

Before:

```ts
const { items, total } = await upstream.json();
return c.json(
  await countryResource.serializeMany(
    items.map((row) => z.encode(countryResponseSchema, row)),
    {
      links: collectionLinks(c.req.path, c.req.query(), { offset: query.offset, limit: query.limit }, total),
      meta: { total },
    },
    query,
  ),
  200,
);
```

After. The resource declares `row: countryResponseSchema` once, in `schema/countries.ts`:

```ts
const { items, total } = await upstream.json();
return c.json(
  await countryResource.collection(items, query).paged(total).linked(c.req.path, c.req.query()).serialize(),
  200,
);
```

The document is identical, and the route's `listResponse(..., { meta: countedCollectionMetaSchema, links:
offsetPaginationLinksSchema })` is unchanged.

### 5.2 A QUERY route (body criteria), with a route meta member

Before (the shape PR #105 would have led to):

```ts
const query = collectionQuerySchema(permits).parse(await c.req.parseBody());
const { items, total, facets } = await read(query);
const document = await peopleResource.serializeMany(
  items.map((row) => z.encode(personResponseSchema, row)),
  undefined,
  query,
);
return c.json({
  ...document,
  meta: { ...collectionPageMeta({ offset: query.offset, limit: query.limit }, total), facets },
});
```

After:

```ts
const query = collectionQuerySchema(permits).parse(await c.req.parseBody());
const { items, total, facets } = await read(query);
return c.json(await peopleResource.collection(items, query).paged(total).meta({ facets }).serialize(), 200);
// { data, meta: { total, page: { offset, limit }, facets } }, with no `links`, so no URL carries the criteria
```

The route declares `listResponse(..., { meta: pagedCollectionMetaSchema.extend({ facets: facetsSchema })
})`.

### 5.3 A loader (travel `customer/catalogue.ts` and the `items.place` relationship)

Before. The loader decodes the ids it is given and encodes the rows it answers:

```ts
// schema/trips.ts
place: toOne(() => placeResource, (row) => row['placeId'], { load: (ids, { places }: PlaceLoad) => places(ids) }),

// catalogue.ts
export async function publishedPlacesOf(catalogue, ids, query, locale): Promise<readonly Row[]> {
  const uuids = ids.map((id) => servicePlaceQueryPermits.filterable.id.type.parse(placeResponseSchema.shape.id.parse(id)));
  // ...read the catalogue page by page...
  return read.flat().map((place) => z.encode(placeResponseSchema, withPickedText(place, locale)));
}
```

After. `placeResource` declares `row: placeResponseSchema`. The load pass decodes the ids before the
call and encodes the rows after it, through that codec's `id` and the codec itself:

```ts
// schema/trips.ts - unchanged
place: toOne(() => placeResource, (row) => row['placeId'], { load: (ids, { places }: PlaceLoad) => places(ids) }),

// catalogue.ts - domain in, domain out
export async function publishedPlacesOf(catalogue, ids, query, locale): Promise<readonly PlaceRow[]> {
  const uuids = ids.map((id) => servicePlaceQueryPermits.filterable.id.type.parse(id)); // ids arrive as uuids
  // ...read the catalogue page by page...
  return read.flat().map((place) => withPickedText(place, locale));
}
```

The rule is that **a loader of a resource that declares `row` speaks domain rows in both directions**.

- The load pass decodes each id it read off the encoded primary rows through the related codec's `id`,
  calls the loader, and encodes each answered row through the related codec.
- A loader of a resource without `row` is called exactly as today.
- A loader that still answers wire rows fails loudly. `z.encode` refuses a TypeID where it expects a
  uuid, and the load pass rethrows that as `CollectionBuildError`:
  `the "places" loader answered a row its row codec cannot encode; a loader of a resource declaring row answers domain rows`.
  So adopting `row` on a resource and changing its loaders land in one PR.

## 6. A QUERY route in the OpenAPI document (read from the published packages)

- **`@asteasolutions/zod-to-openapi` 9.0.0** (2026-07-14) added `OpenApiGeneratorV32` and "support the
  `query` HTTP method on routes". Its release notes say so, and 9.1.0's `openapi-registry.d.ts` has
  `type Method = ... | 'query'`.
- **`@hono/zod-openapi` 1.6.0** (2026-08-13) is the first release depending on `^9.1.0`; 1.5.3 depended
  on `^8.5.0`. From 1.6.0, `createRoute({ method: 'query', ... })` type-checks.
  - `openapi()` registers it through `this.on([route.method], ...)`, which hono 4.12.27 upper-cases to
    `QUERY`.
  - The latest release, 1.6.3 (2026-09-04), still exposes only `getOpenAPIDocument` (3.0) and
    `getOpenAPI31Document`. Their generators write the operation under a `query` key in the path item,
    and that key exists only in OpenAPI 3.2. I read this from the code and did not run it.
  - honojs/middleware PR #2136, "add doc32() and getOpenAPI32Document() for OpenAPI 3.2", is open
    (opened 2026-09-08).
- **Until #2136 ships**, a 3.2 document can be generated as
  `new OpenApiGeneratorV32(app.openAPIRegistry.definitions).generateDocument(...)`. `openAPIRegistry` is
  public in 1.6.3's typings, and zod-to-openapi 9.1.0 is already its dependency.
- This repo resolves `@hono/zod-openapi` 1.6.0 (devDependency `^1.4.0`). travel's resolved version was
  not checked.

## 7. Test plan

Every existing spec stays as it is, and each new spec is seen failing first.

### 7.1 Behaviour (`packages/response/src/collection-builder.spec.ts`)

Each is red at first on "collection is not a function".

1. **The GET document is today's.**
   `collection(rows, query).paged(total).linked(path, received).serialize()` `toEqual`s
   `serializeMany(rows, { links: collectionLinks(path, received, { offset, limit }, total), meta: { total } }, query)`.
   This is checked for a flat resource and with an included to-one.
2. **The order does not matter.** `.linked(...).paged(total)`, `.paged(total).linked(...)` and
   `.meta(m).paged(total).linked(...)` serialize the same document.
3. **The window comes from the query.** With `query.limit` 100 and `page[limit]=500` received, `next`
   steps by 100.
4. **The body query writes no links.** With `filter[email]` in the received body, the document has no
   `links` key, its meta equals `{ total, page: { offset, limit } }` and parses under
   `pagedCollectionMetaSchema`, and its JSON holds no email.
5. **`.meta()` adds members.** `.meta({ facets }).meta({ took })` puts both in meta, beside `total` (and
   `page` where there are no links).
6. **Runtime refusals, one test per row of the section 2.3 table.** Each throws `CollectionBuildError`
   with that message, and no loader is called.
7. **No paging.** `collection(rows, query).serialize()` equals `serializeMany(rows, undefined, query)`.
8. **No `row` means today's rows.** A resource without `row` takes wire rows and answers what
   `serializeMany` answers.
9. **The loader contract.**
   - Where the related resource declares `row`, the loader receives decoded ids and answers domain
     rows, and `included` carries them encoded.
   - A loader answering wire rows throws the section 5.3 error.
   - Where the related resource declares no `row`, the loader receives and answers what it does today.
   - `serialize(context)` passes the context to the loader.

### 7.2 Proof that encoding yields a valid JSON:API resource (`collection-builder.spec.ts`, its own `describe`)

The fixture is a resource declared with a TypeID `row` codec that has:

- one attribute that is a codec (an ISO date encoded to text);
- a to-one read off the row (`region`);
- a to-many loaded through a loader;
- a member the codec does not declare.

For documents built from domain rows:

1. **The document parses.** `resource.collectionDocument.parse(document)` and
   `listResponse(...)`'s declared schema both accept it. Those schemas are built from `type`,
   `attributes`, `id` and the relationships.
2. **Ids are in wire spelling.** Each `data[i].id` is the wire spelling and passes `resource.id`, and
   each `data[i].type` is the declared type.
3. **Attributes are exactly the declared ones.** The keys of `data[i].attributes` are a subset of
   `attributes.shape` keys, the codec attribute is in its wire form, and the undeclared member is in
   neither `attributes` nor anywhere in the JSON.
4. **Linkage is right.** Each relationship's linkage is `{ type: related.type, id }`, with `id` passing
   `related.id`.
5. **`included` is right.** Each `included` object parses under the related resource's `resourceObject`,
   with no primary duplicated (as today).
6. **The declaration check works.** A `row` codec missing `id`, or missing an attribute name, makes
   `jsonApiResource` throw at declaration and name the member.

### 7.3 Types (`packages/response/src/collection-builder.types.spec.ts`)

Each is red at first on the missing member. They compile under `typecheck`:

- The GET chain is assignable to the document declared by
  `listResponse(..., { meta: countedCollectionMetaSchema, links: offsetPaginationLinksSchema })`.
- The body-query chain with `.meta({ facets })` is assignable to
  `listResponse(..., { meta: pagedCollectionMetaSchema.extend({ facets }) })`. Assigning it to a
  declaration that requires `links` is a `@ts-expect-error`.
- `document.meta.facets` is typed as passed.
- Passing a wire row where `row` is declared is a `@ts-expect-error`, and so is passing a domain row
  where it is not.

### 7.4 Gate

`nx run-many -t lint typecheck build test` over response, query, jsonapi and server. `lint-deps` (knip)
has to see the new query dependency declared.

## 8. Settled questions

All five open questions were settled with the approval above.
