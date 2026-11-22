# @zeroxsolutions/response

The response half of the HTTP contract a service and its edge gateway both answer with - the sibling
of `@zeroxsolutions/query`, which owns the query-string half, and shaped the same way: one entry, one
wire spelling.

```ts
import {
  countedCollectionMetaSchema,
  errorResponse,
  jsonApiResource,
  listResponse,
  offsetPaginationLinksSchema,
  okResponse,
  toOne,
} from '@zeroxsolutions/response';

export const subjects = jsonApiResource('subjects', subjectAttributesSchema, {
  relationships: { org: toOne(() => orgs, (row) => row.org) },
});

responses: {
  200: listResponse('Subjects', subjects, {      // { data: [...], included?, links, meta }
    meta: countedCollectionMetaSchema,
    links: offsetPaginationLinksSchema,
  }),
  201: okResponse('Subject created', subjects),  // { data: {...}, included?, ... }
  401: errorResponse('Authentication required'), // { errors: [...] }
}

return c.json(await subjects.serializeMany(rows, { links, meta: { total } }, c.req.valid('query')));
```

A collection declares the `meta` and `links` it sends on every answer, and each one declared is published
as required and typed. `serializeMany` types its document off what it is handed, so a handler that drops
`total` does not compile. A collection that declares neither keeps the standard's optional, free-form
members. `meta.total` is this house's own member: the cursor-pagination profile's `meta.page.total`
describes cursor paging, and these collections page by offset.

Both take the **item** on a list and wrap it, so no route restates the carrier. They take a resource
DECLARATION rather than a bare schema, because a document carries a `type` and its relationships, which
a schema alone has nowhere to put.

The declaration is one value, and the schema a route advertises and the document its handler emits both
come off it: the attribute keys ARE the serializer's projection, so a row member the schema does not
declare cannot reach the wire, and the request's sparse fieldset reaches an `included` resource because
the descriptor builds the related type's serializer from that same request. Two resources may name each
other - a relationship holds a thunk - and one side of such a pair carries an explicit
`JsonApiResource<typeof attributes>`, which is the only thing tsc cannot infer through the cycle.

A resource names its id as the wire carries it with `id`, the wire half of a codec, and that one value holds
every place the type's id appears: `data.id`, a linkage in any resource's `relationships` that points at the
type, an update's `data.id`, a request's linkage, and the ids `readRequestDocument` hands back. Each is typed by
it and parsed against it, so a linkage carrying another type's id fails the document, and a request carrying one
answers 422 at its pointer. An object of the type in `included` is parsed against it and not typed by it: the
union of every type a document reaches, spelled into each route's declaration, outgrows what the compiler will
serialize for a large router. A resource that names
no `id` keeps any text in all of those places. The explicit annotation on one side of a cycle carries the
id as its fifth argument, or a linkage to that side reads as any text.

```ts
const places = jsonApiResource('places', placeAttributesSchema, { id: placeIdSchema.in });
const posts = jsonApiResource('posts', postAttributesSchema, {
  id: postIdSchema.in,
  relationships: {
    place: toOne(
      () => places,
      (row) => row.place,
    ),
  },
});
// output<typeof posts.document>['data']['relationships']['place']['data']['id'] is `place_${string}`
```

`declaredDocumentShape` reads that same declaration back as the permit-list a query guard needs: every
reachable type with the fields it publishes - its attributes and its relationships, as the standard counts
them - and every relationship path a document can compound.
Deriving it is the point - a list written by hand beside the declaration permits a column the resource
stopped publishing, with both halves compiling and both suites green.

```ts
const { fields, include } = declaredDocumentShape(classes); // feeds `@zeroxsolutions/query`'s permits
```

## A collection document, built on the resource

A list route used to assemble its document by hand. It encoded each row through a schema the resource did not
hold, wrote the pagination links with `collectionLinks`, and wrote the counted `meta` - three steps every route
repeated, each one a place to drift. `collection` builds the same document from the resource:

```ts
// Before
return c.json(
  await places.serializeMany(
    items.map((row) => z.encode(placeResponseSchema, row)),
    {
      links: collectionLinks(c.req.path, c.req.query(), { offset: query.offset, limit: query.limit }, total),
      meta: { total },
    },
    query,
  ),
  200,
);

// After
return c.json(await places.collection(items, query).paged(total).linked(c.req.path, c.req.query()).serialize(), 200);
```

The document is the one `serializeMany` answers for those members, so the route's
`listResponse(..., { meta: countedCollectionMetaSchema, links: offsetPaginationLinksSchema })` is unchanged.
`paged(total)` takes the window from the guarded query itself, its clamped `limit` included, and the links and the
meta both read that one window.

**The row codec, declared once.** A resource that declares `row` - the codec from a row as the domain holds it to
the row the resource publishes, its `id`, its attributes and the member each relationship reads - takes domain rows,
and `collection` encodes each through it. That is the `<entity>WithRelationsResponseSchema` a route used to hand
`z.encode`, so it also drops every member it does not declare. Its wire side has to declare `id` and every
attribute, or the declaration throws naming the one missing. A resource with no `row` takes wire rows, as
`serializeMany` does.

```ts
const places = jsonApiResource('places', placeResponseSchema.omit({ id: true, region: true }), {
  id: placeResponseSchema.shape.id.in,
  row: placeResponseSchema,
  relationships: {
    region: toOne(
      () => regions,
      (row) => row['region'],
    ),
  },
});
```

**A loader of a type that declares `row` speaks domain rows.** It is handed the ids decoded through the codec's `id`
and answers domain rows, which the document encodes through the codec - on `collection`, `serializeMany` and
`serialize` alike. A loader still answering wire rows is refused with a `RowEncodingError` naming the type, so
adopting `row` and changing that type's loaders land together. A loader of a type with no `row` is called as before.

```ts
// Before: the loader decoded the ids it was handed and encoded the rows it answered
const uuids = ids.map((id) => placeResponseSchema.shape.id.parse(id));
return rows.map((place) => z.encode(placeResponseSchema, place));

// After: ids arrive as the domain holds them, and rows leave the same way
return readPlaces(ids);
```

A member a route computed after encoding is computed on the domain rows instead and declared in the codec, so
the codec describes the whole published row.

### A read whose criteria came in the request body

A read served by the HTTP QUERY method (RFC 10008) takes its criteria in the request body so that a personal value,
such as an email in `filter[email]`, stays out of every URL; RFC 10008 section 4 asks the same of any URL the server
hands back. Such a read leaves out `linked`:

```ts
const query = collectionQuerySchema(permits).parse(await c.req.parseBody());
return c.json(await people.collection(items, query).paged(total).meta({ facets }).serialize(), 200);
// { data, meta: { total, page: { offset, limit }, facets } } - and no links
```

A link is a GET URL, so it would either copy the criteria back into `self` and `next`, or, without them, ask for a
page of the unfiltered collection. JSON:API 1.1's note on `self` says the link must carry every query parameter that
produced the document, filtering included, and json-api/json-api#1502 says the same of the pagination links. The
same version makes `self` and every pagination link optional, so the page carries its window in `meta` instead, as
`pagedCollectionMetaSchema` declares, and the client sends `page[offset]` = `offset + limit` back in its next body
while that is below `total` - the way Elasticsearch's `search_after` and Google's AIP-158 page tokens page a search.
The route declares `listResponse(..., { meta: pagedCollectionMetaSchema.extend({ facets: facetsSchema }) })` and
`createRoute({ method: 'query', ... })`; the OpenAPI 3.2 document that can publish a `query` operation waits for
honojs/middleware#2136.

A shareable link for such a read needs a URL that names the query without its criteria: a stored query the server
answers with a GET-able `Location` (RFC 10008 section 2.4), as json-api/json-api#784 proposes. Its links are that URL
plus `page[...]`. It needs a store with an expiry and an owner, and is a later opt-in.

### What the builder checks

Each step answers a new builder and leaves the one it was called on as it was, and the steps may come in any order.
A step called again sets its value again and the last call wins: a second `paged` or `linked` replaces the first, and
a `meta` member set twice keeps the later value. `serialize` checks the final state and throws a
`CollectionBuildError` before any loader runs:

| Given                                                     | Refusal                                           |
| --------------------------------------------------------- | ------------------------------------------------- |
| `linked` without `paged`                                  | a `last` link cannot be written without the total |
| `paged` on a query with no `offset` and `limit`           | there is no window to page by                     |
| a total that is not a non-negative integer                | the total is refused as given                     |
| `meta` naming `total`, or `page` on a page that writes it | `paged` writes that member                        |
| a row whose encoded id the resource's `id` refuses        | the codec and the id disagree                     |

## A resource's meta

A resource declares the `meta` each of its resource objects carries with `meta`: the schema the documents
advertise, and how to read it off a row. A collection read hands a writer each item's concurrency version this way,
in the item itself rather than in a column the attributes would have to publish.

```ts
export const games = jsonApiResource('games', gameAttributesSchema, {
  meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row.version as number }) },
});

const doc = await games.serializeMany(rows); // doc.data[i].meta is { version: number }
```

Every object of the type carries it, primary or under `included`, and a sparse fieldset does not drop it, since the
standard's fieldsets name fields and `meta` is none. The schema makes the member required and typed in `document`,
`collectionDocument` and the `okResponse` and `listResponse` built from them, so a route advertises the meta its
handler sends. A linkage pointing at the type carries no meta: its related row may be only the id its parent held. A
resource that declares no `meta` publishes none, and its documents keep the standard's optional, free-form member.

## A relationship another service holds

Where the related rows are not on the row this handler loaded, the relationship declares how to load
them, and the serializer calls that loader when a request includes it. Nothing composes in the route.

```ts
export const trips = jsonApiResource('trips', tripAttributesSchema, {
  relationships: {
    place: toOne(
      () => places, // the resource the loaded rows are published as
      (row) => row.placeId, // beside a loader this reads the ID off the row, not the row
      { load: (ids, context: TripDocumentContext) => context.catalogue.places.byIds(ids) },
    ),
  },
});

// the serialize call carries what the loaders may call, and the compiler asks for it
return c.json(await trips.serializeMany(rows, { links }, query, { catalogue: c.var.catalogue }));
```

The loader is called ONCE per document, with every id the page carries for that relationship,
deduplicated and in no order, so a page of fifty trips costs one call upstream rather than fifty. It is
called only where the request's `include` names the relationship: a document that includes nothing makes
no call at all, and still publishes the identifier, which is the key its own row carried.

| The loader                            | What the document carries                                             |
| ------------------------------------- | --------------------------------------------------------------------- |
| answers a row for an id               | that identifier, and the row under `included`                         |
| answers no row for an id it was given | that identifier, and nothing under `included`                         |
| throws                                | nothing; the failure comes out of `serialize` for the route to answer |

An id with no row back is how a row this caller may not see stays out of the document. Dropping the
identifier with it would tell the client the trip has no place, which the row it was read off does not
say, so including a relationship never changes the `data` a client reads. A loader's failure is left
alone because the loader is the route's own call on another service, and the upstream error map below
is what turns it into an answer.

The context is how a loader reaches a client bound to THIS request. A resource is declared once at
module scope and can close over nothing request-shaped, so the serialize call hands it over, and its
type is inferred from the loaders the declaration reaches: a resource that reaches one does not compile
without it, and a resource that reaches none takes no such argument. One document therefore loads under
one context type, including through a relationship whose own rows came off the row above it
(`include=days.place` loads every day's place in one call).

## Errors

The domain raises a plain `Error` subclass carrying only domain data; the transport decides what it
means on the wire, from a table keyed on the error's **constructor identity**.

```ts
// entrypoints/http/error-map.ts - the transport's type -> wire table
import { defineErrorMap, errorEntry } from '@zeroxsolutions/response';

export const academicsErrors = defineErrorMap([
  errorEntry(ClassNotFound, { status: 404, title: 'Not Found', code: 'academics.class.not_found' }),
  errorEntry(ClassFull, {
    status: 409,
    title: 'Conflict',
    code: 'academics.class.full',
    meta: (error) => ({ capacity: error.capacity }), // `capacity` is typed off ClassFull
  }),
]);
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx. A
subclass of a mapped class is not mapped either - the lookup is identity, never `instanceof`.

An answer is `{ status, title, code }`, all three required: an error object needs a `title`, and the
`code` is this transport's own word for the failure, never the domain's. `errorEntry` infers the class, so
an answer's optional members read what that class carries:

- `meta` renders the error's own data a client acts on, in the member the standard gives it, rather than
  a `detail` a client would have to parse;
- `source` names the request slot to blame;
- `links` points at a page about the problem;
- `logged` returns, from the error, the fields its log line carries besides its own.

The rendered error object carries the error's `message` as `detail`.

The `onError` handler itself is not in this package. It is a `hono` `ErrorHandler`, and keeping it out is
what leaves this one with no framework peer: `createErrorHandler` and `createValidationHook` ship from
`@zeroxsolutions/server`, and the map reaches the handler through `createDomainErrorResolver(map)`.

```ts
// entrypoints/http/app.ts - one central onError per transport
import { createDomainErrorResolver } from '@zeroxsolutions/response';
import { createErrorHandler } from '@zeroxsolutions/server/hono';

app.onError(
  createErrorHandler({
    namespace: 'academics', // every code THESE handlers mint carries it, so one surface has one vocabulary
    category: ['academics', 'http'],
    resolve: createDomainErrorResolver(academicsErrors),
    authenticationChallenge: 'Bearer',
  }),
);
```

`JsonApiError` is for a failure whose wire answer is already decided at the throw site - a guard refusing
a caller, or a gateway translating what a fronted service returned. It takes a `BASE_ERROR_CODES` entry
for its `{ status, title }` and this transport's own `code` beside it, and may carry `detail`, `source`,
`links` and `meta`.

```ts
throw new JsonApiError({ ...BASE_ERROR_CODES.FORBIDDEN, code: '<context>.forbidden' });
// the spread FIRST: the entry carries no `code` today, and the explicit one has to win the day it does
```

Every error document renders through `toErrorDocument`, which stamps `jsonapi: { version: '1.1' }` as a
success document carries it. No producer sets an error object's `id`: the handler stamps the request id,
so a client quotes the id the request's log lines carry.

## A fronted service's failure

A gateway never re-emits the body a service below it rendered: that `code` names a namespace the public
contract never declared, and that message was written for the gateway, which is the service's only caller.
So the gateway owns a **second** map - keyed by the upstream `code`, because a rendered document carries no
class and `defineErrorMap` resolves by constructor identity, which cannot reach one.

It is a plain object, not a `Map`: the key is a string the source spells literally, so an object literal
already carries the lookup and the literal keys. An entry earns its place by producing an answer no other
entry produces - two keys reaching one `{ status, code }` is the fallback's job.

```ts
// entrypoints/http/error-map.ts - the gateway answers in ITS OWN vocabulary, and the status moves with it:
// a lifecycle the public contract never published is no conflict to the caller, it is an absence.
import {
  createUpstreamErrorTranslator,
  type Meta,
  type UpstreamErrorAnswer,
  type UpstreamErrorMap,
} from '@zeroxsolutions/response';

// 502, not 500: reaching the fallback means the gateway did not RECOGNISE what its dependency said, which is
// what 502 states - 500 would claim the gateway itself broke, and a client retries the two differently.
export const PLACE_UPSTREAM_FALLBACK = {
  status: 502,
  title: 'Bad Gateway',
  code: 'api.upstream_failed',
} as const satisfies UpstreamErrorAnswer;

export const PLACE_UPSTREAM_ERRORS = {
  'place.place.not_published': {
    status: 404,
    title: 'Not Found',
    code: 'api.place.unavailable',
    detail: 'This place is not available.',
  },
  'place.place.full': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.full',
    // the return type is spelled: a callback in an object checked by `satisfies` alone is not a typed function
    // expression to @typescript-eslint/explicit-function-return-type
    meta: (upstream): Meta | undefined => {
      const parsed = placeFullMetaSchema.safeParse(upstream); // what the service promises, and nothing else
      return parsed.success ? parsed.data : undefined;
    },
  },
} satisfies UpstreamErrorMap;

export const translatePlaceUpstreamError = createUpstreamErrorTranslator(
  PLACE_UPSTREAM_ERRORS,
  PLACE_UPSTREAM_FALLBACK,
);
```

A route throws what the translator returns, so the one `onError` renders it like every other failure:

```ts
// entrypoints/http/routes/places.ts - the route declares EVERY status it can emit, including its own 500, or
// `ok` has nothing to narrow to. `ok` is typed `U extends SuccessStatusCode ? true : false` per declared
// status (hono@4.13.3 dist/types/client/types.d.ts:108), so `!ok` IS the error arm - a `status !== 200` test
// calls a declared 201 or 204 a failure.
import type { ErrorDocument } from '@zeroxsolutions/response';

const upstream = await c.var.place.v1.places[':placeId'].$get({ param });
if (!upstream.ok) {
  const body: ErrorDocument = await upstream.json();
  throw translatePlaceUpstreamError(body);
}
```

The translator reads the code off the document's FIRST error object, because `createErrorHandler` renders
exactly one error per failure. Of that error it keeps only what an answer's `meta` reads: its `source`
pointers name the SERVICE's request shape, not the one this caller sent, so echoing them would point a
client at members it has no way to correct.

An answer can state a `source` of its own instead, in this transport's request terms. It is fixed per
upstream code, so it suits a refusal whose slot is the same on every occurrence; a slot that varies per
occurrence (one member of a list, say) has no way through, since the upstream error's `source` is the only
place that varies and it describes the wrong request. The fallback states none.

A `meta` callback returns its parse, never `upstream` as received - the schema is what keeps a member the
service adds later from crossing. Returning `undefined` answers the fallback: a mapped code missing the
data its contract promises is an answer the gateway does not recognise.

A request the route's own schema rejects reaches that same `onError`. `@hono/zod-validator` (0.9.0)
answers a rejected parse with its own `c.json(result, 400)` unless a hook answers or throws first, so
`createValidationHook` is passed to the constructor, and it throws the rejection for `createErrorHandler`
to render.

```ts
// entrypoints/http/app.ts - the same shape for a request the route's own schema rejects
import { createValidationHook } from '@zeroxsolutions/server/hono';

const app = new OpenAPIHono<AppEnvironment>({
  defaultHook: createValidationHook<AppEnvironment>({ namespace: 'academics' }),
});
```

It reads the status off the validation target - a `json` or `form` target is `422`, a
param/query/header/cookie one is `400` - and renders **every** offending member as its own error object,
not just the first. The target is the validator's own fact rather than a product's choice, so nothing here
is configurable: an option would let two transports answer one failure two ways, which is the uniformity
this package exists to hold.

It locates each issue by the slot it was read from: a body member as `source.pointer`, a query member as
`source.parameter`, a header as `source.header`. A path segment gets `meta` instead - the spec defines
those three members and none of them means a path segment, so borrowing one would say something false.

## Holding every answer to the codes a transport publishes

A transport that publishes its error codes as a list binds that list once, and every answer it throws,
translates or maps then spells one of them or fails to compile. Each fronted service's list keys its
translator the same way, so an upstream key the service never renders is a compile error rather than a
document that silently answers the fallback.

```ts
// entrypoints/http/error-map.ts
import { BASE_ERROR_CODES, createJsonApiErrors } from '@zeroxsolutions/response';
import { CATALOGUE_ERROR_CODES } from '@<scope>/catalogue/schema';
import { API_ERROR_CODES } from '../../lib/schema/errors.js';

const { error, translator, entry } = createJsonApiErrors(API_ERROR_CODES);

export const translateCatalogueError = translator(
  CATALOGUE_ERROR_CODES,
  { 'catalogue.place.not_found': { status: 404, title: 'Not Found', code: 'api.place.not_found' } },
  { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' },
);

throw error({ ...BASE_ERROR_CODES.FORBIDDEN, code: 'api.forbidden' });
```

A mapped answer states where in the client's request the refusal belongs with `source`, one of the
standard's `pointer`, `parameter` or `header`. JSON:API holds a `pointer` to "a value in the request
document that exists", so it names the member this transport's client sent, never the one the service
was sent:

```ts
// entrypoints/http/error-map.ts - the client names the place by its slug; the service was sent its id
export const translateCatalogueWriteError = translator(
  CATALOGUE_ERROR_CODES,
  {
    'catalogue.place.not_found': {
      status: 422,
      title: 'Unprocessable Entity',
      code: 'api.place.not_found',
      source: { pointer: '/data/attributes/placeSlug' },
    },
  },
  { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' },
);
```

The translated error renders `source: { pointer: '/data/attributes/placeSlug' }` whatever `source` the
service's error carried, and a member the standard does not define, `pointr`, does not compile.

The lists are values rather than type arguments: with nothing passed there is no list to fall back on,
where a type argument left out would widen to `string`. Neither is read at runtime. `error` also refuses
a key its answer does not declare, so a misspelled `detial` does not compile, and a thrown answer's `meta`
is data, never the reader an upstream answer carries. `entry` is `errorEntry` with its code held to the
same list. A constant passed to `error` keeps its literal code with `as const` or
`satisfies ErrorAnswer<...>`; without either, `code` widens to `string` and the call does not compile.

## A request document

A write's body is declared off the same resource the route answers with, so the document a client reads
and the one it writes cannot drift:

```ts
import { readRequestDocument, requestDocumentSchema } from '@zeroxsolutions/response';

export const createItemDocument = requestDocumentSchema(itemResource, 'create', {
  attributes: ['startsAt', 'durationMinutes'],
  relationships: ['place'],
});

// in the handler; relationships.place is the id the linkage named, or null
const { attributes, relationships } = readRequestDocument(c.req.valid('json'));
```

`attributes` and `relationships` name what a client may write, checked against the resource at compile
time. A `'create'` requires `data.type`, refuses `data.id`, and keeps each named attribute as optional as
its schema makes it; it requires `attributes` itself only where one named attribute is required. An `'update'` requires `data.type` and `data.id`, and every member is optional: a
missing one keeps its current value. So an update throws when it is declared if it names an attribute
whose schema fills a value for a missing key - a `.default()`, a `.prefault()` or a `.catch()`, beneath
any wrapper - since the fill would overwrite the stored value; drop the default from the resource's
attribute, or leave the attribute out of the update. An attribute whose schema is async is not checked,
since a sync parse cannot run it. The schema throws `RequestConflict` for a `type` other than the
endpoint's, and `RequestForbidden` for a client id on a create or a member the route does not write. It
throws from its first step, out of `safeParse` as well, so `@zeroxsolutions/server`'s error handler
answers them 409 and 403. A member that fails its own schema stays the validation hook's 422, at
`/data/attributes/<name>`. On an update, `readRequestDocument(document, { id })` throws `RequestConflict`
when `data.id` is not the id the URL names.

The other members JSON:API 1.1 defines for a request are accepted, and nothing reads them: `lid`, `meta`
and `links` on the resource object, `meta` and `links` on a relationship object, `lid` and `meta` on an
identifier, and the top-level `meta` and `jsonapi`. A member the standard does not define still fails the
schema, so it is a 422.

## Exports

One root, no subpath, and `src/index.ts` lists every name it publishes:

- `okResponse` / `listResponse` / `errorResponse`, the `JsonApiResponse` they return (exported so a
  consumer's declaration emit can name it), `errorDocumentSchema`, which `errorResponse` returns
  inside it, and `countedCollectionMetaSchema` / `pagedCollectionMetaSchema` / `offsetPaginationLinksSchema`,
  which a collection route passes to `listResponse`;
- the resource declaration - `jsonApiResource`, `toOne` / `toMany`, `declaredDocumentShape` - and the
  types their signatures name;
- the collection builder's types, `CollectionBuildError`, which its `serialize` throws, and `RowEncodingError`,
  which a row codec's refusal throws;
- the request document - `requestDocumentSchema`, `readRequestDocument`, the types their signatures name,
  and `RequestConflict` / `RequestForbidden`, which its checks throw;
- the error document's types, `JsonApiError`, `BASE_ERROR_CODES`, `toErrorObject` / `toErrorDocument`;
- `defineErrorMap` / `errorEntry` / `createDomainErrorResolver` and `createUpstreamErrorTranslator`, with
  the answer, entry and map types they take;
- `createJsonApiErrors`, the `JsonApiErrors` it returns, and `ErrorAnswer`, `CodedUpstreamErrorAnswer`
  and `CodedDomainErrorAnswer`, the answers it takes;
- `JSON_API_MEDIA_TYPE`.

The document and resource-object schemas, the other link and identifier primitives and the serializer
functions are what `jsonApiResource` is built from, and the root does not publish them: a resource's own
`document`, `collectionDocument`, `serialize` and `serializeMany` are the one way to declare and render a
document.

`zod` is the only peer. `@zeroxsolutions/query` is a dependency, for the `collectionLinks` a linked page writes,
so every query release also releases this package. `hono` left with the plain spelling: nothing here needs its
`ContentfulStatusCode`, because a JSON:API status is carried by the error object.

The content-negotiation DECISION for the JSON:API media type and the client-side document deserializer
are **not** here - they are request- and client-side, and live in `@zeroxsolutions/jsonapi`. Everything
that is a Hono handler - the `onError`, the `defaultHook`, the negotiation middleware - is
`@zeroxsolutions/server`.
