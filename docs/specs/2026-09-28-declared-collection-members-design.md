# A collection response that declares its meta and links

Measured at zeroxsolutions `432cf22`, travel `e97958eb`. Refs: travel#284.

## Why

`listResponse(description, resource)` declares a collection's `meta` as `metaSchema`, a record of
unknowns, and its `links` as `paginationLinksSchema`, where every key is optional and each value is a
string, a link object or null (`src/document.ts:119-129`, `src/primitives.ts`). travel serves much
narrower shapes than that:

- 13 collection routes across its two gateways send `meta: { total }` on every answer.
- `GET /v1/places` also sends `meta.facets` when the caller asks for facet counts.
- Every collection sends all five links from `collectionLinks` (`@zeroxsolutions/query`): `self`,
  `first` and `last` as strings, and `prev` and `next` as a string or null.

Both of travel's typed surfaces read their types from the declared schema, so neither can see what is
actually sent:

- The OpenAPI document at `/api/doc` publishes no `total` and no `facets` (travel#284).
- Hono RPC clients infer response bodies with `z.infer` over that same schema (`@hono/zod-openapi`
  1.6.1, `ExtractContent`). Because of that, travel's frontends check `typeof total === 'number'` in
  `web-app/src/queries/trips.ts:88` and `back-office-app/.../sent-email-list-query.ts:112`, and read
  `links.next` as `string | object | null` in two more places.

travel cannot narrow the schema on its own side. `collectionDocument` is a `z.strictObject` cast to
`ZodType`, so `.extend` is not available, and a document schema written by hand in travel would be a
second copy of what this package builds.

## What JSON:API allows

- `meta` holds "non-standard meta-information", and "Any members MAY be specified within `meta`
  objects". A route that declares its own `meta` is therefore publishing its own vocabulary, which the
  standard permits.
- `total` is not a standard member. The cursor-pagination profile defines `meta.page.total`, but only
  for its cursor strategy (`page[size]`, `page[after]`). This house pages by `page[offset]` and
  `page[limit]`, so `meta.total` stays as it is. Moving it would be a breaking change and is not part
  of this work.
- A pagination link that is unavailable "MUST either be omitted or have a `null` value". With offset
  paging, `first` and `last` always exist, so they are strings, and `prev` and `next` are a string or
  null.

## The change

```ts
// src/api-response.ts
export function listResponse<A extends ZodObject, C, M extends ZodType<Meta> = never, L extends ZodType<PaginationLinks> = never>(
  description: string,
  resource: JsonApiResource<A, C>,
  members?: { meta?: M; links?: L },
): JsonApiResponse<ZodType<CollectionDocument<output<A>, ...>>>;
```

The `...` stands for the declared members' output types. The plan writes out the conditional type.

- **A declared member is required**, with the output type of its schema. A member that is not
  declared stays as it is today (`metaSchema.optional()`, `paginationLinksSchema.optional()`). Every
  existing call therefore compiles and publishes the same thing it did before, so the change is
  additive.
- **`meta` must be a zod schema whose output is assignable to `Meta`, and `links` one whose output is
  assignable to `PaginationLinks`** (`ZodType<Meta>`, `ZodType<PaginationLinks>`). A `links` schema that shares no key with the standard's, such as
  `z.object({ nextPage })`, fails to compile at the call. One that adds a key beside a standard one
  compiles, so the check catches a wrong schema, not every extra key.
- **`meta` is not made strict.** The schema the route passes lists the members that route promises to
  send. `listResponse` adds no rule of its own on top of it.
- **`collectionDocumentSchema(root, members?)`** builds the document with the declared members.
  `resource.collectionDocument` stays the undeclared default and is still cached per resource. Each
  `listResponse` call that declares members builds its own schema.
- **`serializeMany` is generic over the extras passed to it** and returns a `CollectionDocument` typed
  with those members. Hono then checks that return against the declared schema, so a handler that
  drops `total`, or sends `facets` in the wrong shape, fails typecheck.

Two shapes every consumer would otherwise write themselves go in `src/primitives.ts`, beside
`paginationLinksSchema`:

```ts
/**
 * The `meta` of a collection that counts its rows: `total` is how many match the read, across every page.
 *
 * This is house vocabulary, not the cursor-pagination profile's `meta.page.total`. That profile
 * describes cursor paging, and this house pages by `page[offset]` and `page[limit]`.
 */
export const countedCollectionMetaSchema = z.object({ total: z.number().int().nonnegative() });

/**
 * The links an offset-paged collection always carries. `first` and `last` always exist under offset
 * paging, so they are strings; `prev` and `next` are null where there is no such page.
 */
export const offsetPaginationLinksSchema = z.object({
  self: z.string(),
  first: z.string(),
  last: z.string(),
  prev: z.string().nullable(),
  next: z.string().nullable(),
});
```

A route with more to say extends one of them: `countedCollectionMetaSchema.extend({ facets: ... })`.

`response` does not depend on `query`, so nothing in this package ties `offsetPaginationLinksSchema`
to `collectionLinks`. travel's route tests pin that link: a route's output has to typecheck against
the declared schema, and the `/api/doc` read has to show the members.

## Testing

In `src/api-response.spec.ts` and `src/document.spec.ts`:

- A collection with declared `meta` parses a document carrying `{ total: 3 }`, and refuses one with no
  `meta` and one whose `total` is `-1`.
- `z.toJSONSchema` of that response's schema lists `meta` as required, and `meta.properties.total` as
  an integer with minimum 0.
- A collection with declared `links` refuses a link object for `next`, and accepts `next: null`.
- An undeclared collection still parses a document with no `meta` and with `meta: { anything: 1 }`,
  the same as the published version does.

Type-level cases (`@ts-expect-error`), checked by the package's `typecheck` target:

- The result of `serializeMany` with `meta: {}` is not assignable to a declared `total`.
- `links: z.object({ nextPage: z.string() })` fails to compile at `listResponse`.

The gate is the whole repository, run cold: `lint typecheck build test` across all projects.

## Release

`response` 0.15.0 is a minor release, cut through the scoped `version`, `changelog --from` and
`publish` subcommands. `jsonapi` and `server` take a dependency patch. travel takes the release in its
adoption of the conformance releases (travel#283), bumping straight to 0.15.0. Its routes declare their
members in travel#284's own change.

## Out of scope

- `meta.page`. `query-parser.ts:21` promises it, but no package emits it. The comment is being fixed on
  `feat/relationships-of`.
- `meta` on a single-resource document. No route sends one.
- The travel routes and their frontends: travel's
  `docs/superpowers/specs/2026-09-28-declared-collection-members-design.md`.
