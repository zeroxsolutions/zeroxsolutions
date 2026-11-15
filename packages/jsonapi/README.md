# @zeroxsolutions/jsonapi

The [JSON:API v1.1](https://jsonapi.org/) halves that are **not** a response body: content negotiation
on the request, the finder options a guarded query reads as, and document deserialization on the client.

Everything a server puts _in_ a response - the document schemas, the serializers, the `errors[]`
document - is `@zeroxsolutions/response`, and the central `onError` that renders it is
`@zeroxsolutions/server`. The **query families** are `@zeroxsolutions/query`, which speaks this
standard's spelling (`page[limit]`, a comma-separated `sort`, the labelled `filter` grammar,
`fields[TYPE]` and `include`).

Three packages for one standard, split by which side of the exchange each serves: what the client
asks for, what the server answers, and what the caller may address.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi @zeroxsolutions/response
```

No peer dep, and no framework: every export here is a plain function over strings, queries and documents. The
Hono middleware that mounts the negotiation decision is `@zeroxsolutions/server`, which is
what keeps `hono` out of the package an SPA also loads.

## Entry points

| Import                           | Use in                  | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@zeroxsolutions/jsonapi`        | services, gateway       | `negotiateJsonApi` - the whole decision, from `Content-Type`, `Accept` and the `ext` URIs this surface supports (`supportedExtensions`), to the `JsonApiError` to reject with or `null`: 415 where `Content-Type` is the JSON:API media type carrying a parameter beyond `ext`/`profile` or an `ext` outside `supportedExtensions`; 406 where `Accept` holds JSON:API instances and every one carries such a parameter or `ext`; nothing else. `findOptionsOf` - a guarded query to the options `@zeroxsolutions/db`'s finders take                                                                                                                                                                                   |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona), `readResource` / `readCollection` over it - the same flattening, typed off the route's own document - `readRelated` for what an `include` resolved onto a to-one relationship, which no document type can name, and `readRelatedList` for what it resolved onto a to-many, in the relationship's order; `toRequestDocument`, the JSON:API request document a write sends, each relationship wrapped in its relationship object; `ResponseError`, the non-2xx a caller throws once a response has come back, and `errorOf`, which reads one off that response; `refusalsOf`, every error object of a refusal with its pointer, and `refusalsByField`, the field each one is drawn under |

A transport mounts the decision rather than calling it: `jsonApiContentNegotiation` is the Hono adapter
over it, and it lives with the other framework wiring. `negotiateJsonApi` itself takes the surface's
namespace, because the refusal it returns is an error object the surface publishes.

```ts
// one middleware, before the routes - never a per-handler check
import { jsonApiContentNegotiation } from '@zeroxsolutions/server/hono';

app.use('*', jsonApiContentNegotiation({ namespace: 'api' }));
```

A client flattens the envelope ONCE, at the layer that fetches, so nothing downstream reads
`data[i].attributes`. `ResourceOf` / `CollectionOf` derive that flattened shape from the route's own
response type, which is what keeps the model off a hand-written interface:

```ts
// the query layer - the only place the document is spelled
type SubjectList = CollectionOf<InferResponseType<(typeof api.v1.orgs)[':orgId']['subjects']['$get'], 200>>;
if (!res.ok) throw await errorOf(res);
const { data, meta } = readCollection(await res.json());
```

A refused response is read into a `ResponseError` by `errorOf`, never by reading the body by hand. It reads the body
once and parses it as an error document, so `body` holds every error object the server sent, in its order, and is
`null` where the failing tier sent no error document: a proxy's HTML page, an empty body, or JSON of another shape.
Parsed rather than trusted, a body with no `errors` cannot make the throw itself throw.

It reads `Retry-After` too, on every status, into `retryAfterSeconds`: delay-seconds as sent, an HTTP-date as the whole
seconds from the clock's `now()` until it, rounded up and never below 0, and `null` where the header is missing or in
neither form. The clock is the system clock unless the caller passes one, so a spec hands it a fixed one:

```ts
import { ResponseError, errorOf } from '@zeroxsolutions/jsonapi/client';

async function read(res: Response): Promise<unknown> {
  if (!res.ok) throw await errorOf(res);
  return res.json();
}

const refusal = {
  errors: [{ code: 'api.bad_request', source: { pointer: '/data/attributes/name' } }, { code: 'api.conflict' }],
};

try {
  await read(new Response(JSON.stringify(refusal), { status: 422 }));
} catch (error) {
  if (error instanceof ResponseError) {
    error.status; // 422
    error.body?.errors.map((object) => object.code); // ['api.bad_request', 'api.conflict']
    error.retryAfterSeconds; // null
  }
}

(await errorOf(new Response('<html>502 Bad Gateway</html>', { status: 502 }))).body; // null
(await errorOf(new Response(null, { status: 429, headers: { 'Retry-After': '10' } }))).retryAfterSeconds; // 10

const fixed = { now: (): Date => new Date('2026-10-21T07:28:00Z') };
const unavailable = new Response(null, { status: 503, headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:30:00 GMT' } });
(await errorOf(unavailable, fixed)).retryAfterSeconds; // 120
```

The body is read once, so a caller that reads it too hands `errorOf` a `clone()`. What a screen draws for each
code, and which field a pointer names, is the screen's, so neither is here. Placing them is:

```ts
import { refusalsByField, refusalsOf } from '@zeroxsolutions/jsonapi/client';

const FIELD_OF_POINTER = { '/data/attributes/name': 'name' } as const;

// what the write threw: each error object with its pointer, or one `failed` for a failure that is no refusal
const refused = refusalsOf(error, ({ code }) => keyOf(code), 'errors.failed');
// each refusal under the field its pointer names, the first of two on one field; the rest above, in order
const { fields, above } = refusalsByField(refused, FIELD_OF_POINTER, ({ view }) => view);
```

A pointer names a value in the request document the form built from its fields (JSON:API 1.1, Error Objects),
so a pointer the map does not hold, `/data/attributes` among them, is drawn above the fields.

Only `data` is flattened. `links` and `meta` keep the names the standard gives them, and `meta` stays
free-form - the standard puts no member in it, so a row count there is one surface's own convention.

A resource's own `meta` stays on its model. Where the route's resource declares one (`jsonApiResource`'s `meta`
option), `ResourceOf` and `CollectionOf` type it, so a writer reads each item's version off the list it already
holds:

```ts
// games declares meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row.version as number }) }
const { data } = readCollection(games.collectionDocument.parse(await res.json()));
data[0].meta.version; // number
```

The type comes off the document handed in, so a body typed `any` (`res.json()` unparsed) reads as items with no
`meta`; parse it against the resource's document, or read it through a route-typed client.

A resource that declares none gets no `meta` member in its model's type.

Negotiation raises `JsonApiError` from `@zeroxsolutions/response`, so the refusal renders
through the same central `onError` as every other failure rather than a shape of its own. It names the
offending header in `source` and, in `detail`, what the surface reads or answers in - never the value the
caller sent, which teaches the caller nothing it did not already have.

The decision is the four server rules of JSON:API v1.1 and nothing more:

- **Only the JSON:API media type is judged.** A `Content-Type` naming another type, or none, and an `Accept`
  naming no JSON:API instance, are cases the standard sets no rule for, so they pass. A body the route
  cannot read is refused by the route's own body validation.
- **The body is never consulted.** A `Content-Type` with a disallowed parameter is a 415 on a request with no
  body too, because the standard's rule names the header, not the content. A runtime decides for itself
  whether a bodyless request has a `body` (workerd hands every POST a stream), so a decision keyed on it
  answers differently per runtime.
- **In `Accept`, `q` is a weight, not a parameter.** An instance weighted 0 is still unmodified, so it does
  not make the header a 406.
- **An `ext` URI outside `supportedExtensions` makes that JSON:API instance unusable** - a 415 where it
  names `Content-Type`, or one fewer usable member in `Accept`, which is a 406 where none is left.
  `supportedExtensions` is `negotiateJsonApi`'s fourth parameter: the extension URIs this surface answers
  `ext` requests for, empty by default, which refuses every `ext`.

## A guarded query as a finder's options

`findOptionsOf(query, permits)` turns the query `@zeroxsolutions/query`'s guard answered into the options a base
repository's finder takes, so no route writes a converter of its own. It is called from the controller, and the
finder hands the options to the base unchanged:

```ts
import { findOptionsOf } from '@zeroxsolutions/jsonapi';

const options = findOptionsOf(c.req.valid('query'), placesQueryPermits); // { read, filter, orderBy, limit, offset }
const [rows, total] = await placesRepository.findAllAndCountByTenantId(tenantId, options);
```

A read-one query answers `{ read }` alone. The permits name the `type` the read starts from and the `relationships`
`relationsOf` answers in `@zeroxsolutions/db/utils`; it throws on permits naming no `type`. The `read` is built so:

| The guarded query holds                      | The read loads                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| a column in the type's fieldset              | that column                                                                    |
| a relationship in the fieldset, not included | the related row's primary key, which is the linkage its relationship publishes |
| a facet (`facets`) in the fieldset           | that relation under its own type's fieldset, exactly, its facets read the same |
| an `include` path                            | every relation on it, each under its type's fieldset and its primary key       |
| a computed name given a `ComputedRead`       | the columns and relations it names, whatever the fieldset asked                |

A facet's type may declare facets of its own, such as a step's texts under a revision's steps; each loads where its
parent facet's fieldset names it. A chain of facets leading back to a type it left throws, since it would never end.

The filter, the order and the page window pass through unchanged. The package depends on `@zeroxsolutions/query`
alone: the read names are strings, and `@zeroxsolutions/db` refuses one its table does not hold with `UnknownReadName`.
