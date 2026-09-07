# @zeroxsolutions/response

The response half of the HTTP contract a service and its edge gateway both answer with - the sibling
of `@zeroxsolutions/query`, which owns the query-string half, and shaped the same way: a wire-agnostic
core at `.`, one subpath per wire spelling, and the **same three names** in each.

```ts
import { errorResponse, listResponse, okResponse } from '@zeroxsolutions/response/http';

responses: {
  200: listResponse('Subjects', subjectResponseSchema),      // { items, total } - the one list carrier
  201: okResponse('Subject created', subjectResponseSchema), // the projection IS the body
  401: errorResponse('Authentication required'),             // { code, message, fields? }
}
```

```ts
import { errorResponse, jsonApiResource, listResponse, okResponse, toOne } from '@zeroxsolutions/response/jsonapi';

export const subjects = jsonApiResource('subjects', subjectAttributesSchema, {
  relationships: { org: toOne(() => orgs, (row) => row.org) },
});

responses: {
  200: listResponse('Subjects', subjects),       // { data: [...], included?, links? }
  201: okResponse('Subject created', subjects),  // { data: {...}, included?, ... }
  401: errorResponse('Authentication required'), // { errors: [...] }
}

return c.json(await subjects.serializeMany(rows, { links }, c.req.valid('query')));
```

Both take the **item** schema on a list and wrap it, so no route restates the carrier. The envelope
spelling takes a resource DECLARATION rather than a bare schema, because a document carries a `type`
and its relationships and a plain body has nowhere to put either - that is the one place the two
subpaths are not interchangeable. A product picks its spelling once and writes every route against it.

The declaration is one value, and the schema a route advertises and the document its handler emits both
come off it: the attribute keys ARE the serializer's projection, so a row member the schema does not
declare cannot reach the wire, and the request's sparse fieldset reaches an `included` resource because
the descriptor builds the related type's serializer from that same request. Two resources may name each
other - a relationship holds a thunk - and one side of such a pair carries an explicit
`JsonApiResource<typeof attributes>`, which is the only thing tsc cannot infer through the cycle.

`declaredDocumentShape` reads that same declaration back as the permit-list a query guard needs: every
reachable type with the attributes it publishes, and every relationship path a document can compound.
Deriving it is the point - a list written by hand beside the declaration permits a column the resource
stopped publishing, with both halves compiling and both suites green.

```ts
const { fields, include } = declaredDocumentShape(classes); // feeds `@zeroxsolutions/query`'s permits
```

## Errors

The domain raises a plain `Error` subclass carrying only domain data; the transport decides what it
means on the wire, from a table keyed on the error's **constructor identity**.

```ts
// entrypoints/http/error-map.ts - the transport's type -> wire table
import { defineErrorMap } from '@zeroxsolutions/response/http';

export const academicsErrors = defineErrorMap([[ClassNotFound, { status: 404, code: 'academics.class.not_found' }]]);

// entrypoints/http/app.ts - one central onError per transport
import { createErrorHandler } from '@zeroxsolutions/server/hono/http';

app.onError(createErrorHandler({ category: ['academics', 'http'], errors: academicsErrors }));
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx.

The keying is what the two spellings share, so `defineErrorMap` exists under both subpaths with the same
name. The metadata differs - `{ status, code }` for a plain body, `{ status, title, code? }` for an error
object, which needs a `title` - and so does the wiring the handler takes: `/http`'s takes the map itself,
while `/jsonapi`'s takes `{ resolve, requestId }` and the map reaches it through
`createDomainErrorResolver(map)`.

The `onError` handler itself is not in this package. It is a `hono` `ErrorHandler`, and keeping it out is
what leaves this one with no framework peer but a type: `createErrorHandler` and `createValidationHook`
ship from `@zeroxsolutions/server/hono/{http,jsonapi}`, one subpath per spelling, taking the map this
package defines.

```ts
import { createDomainErrorResolver, defineErrorMap } from '@zeroxsolutions/response/jsonapi';
import { createErrorHandler } from '@zeroxsolutions/server/hono/jsonapi';

const errors = defineErrorMap([
  [ClassNotFound, { status: 404, title: 'Not Found', code: 'academics.class.not_found' }],
]);

app.onError(createErrorHandler({ category: ['academics', 'http'], resolve: createDomainErrorResolver(errors) }));
```

`HttpError` (`/http`) is for a failure whose wire answer is already decided at the throw site - a guard
refusing a caller, or a gateway translating what a fronted service returned.

## A fronted service's failure

A gateway never re-emits the body a service below it rendered: that `code` names a namespace the public
contract never declared, and that message was written for the gateway, which is the service's only caller.
So the gateway owns a **second** map - keyed by the upstream `code`, because a rendered document carries no
class and `defineErrorMap` resolves by constructor identity, which cannot reach one.

It is a plain object, not a `Map`: the key is a string the source spells literally, so an object literal
already carries the lookup and the literal keys. An entry earns its place by producing an answer no other
entry produces - two keys reaching one `{ status, code }` is the fallback's job.

```ts
// entrypoints/http/upstream-error-map.ts - the gateway answers in ITS OWN vocabulary, and the status moves
// with it: a lifecycle the public contract never published is no conflict to the caller, it is an absence.
// The same word on both sides means you renamed a namespace and relayed.
import type { UpstreamErrorMap, UpstreamErrorMeta } from '@zeroxsolutions/response/http';

export const placeUpstreamErrors = {
  'place.place.not_published': { status: 404, code: 'api.place.unavailable', message: 'This place is not available.' },
} satisfies UpstreamErrorMap<UpstreamErrorMeta>;
```

```ts
// entrypoints/http/routes/places.ts - the route declares EVERY status it can emit, including its own 500, or
// `ok` has nothing to narrow to. `ok` is typed `U extends SuccessStatusCode ? true : false` per declared
// status (hono@4.13.3 dist/types/client/types.d.ts:108), so `!ok` IS the error arm - a `status !== 200` test
// calls a declared 201 or 204 a failure.
import { toUpstreamError, type ApiError } from '@zeroxsolutions/response/http';

const upstream = await c.var.place.v1.places[':placeId'].$get({ param });
if (!upstream.ok) {
  const body: ApiError = await upstream.json();
  // 502, not 500: reaching the fallback means the gateway did not RECOGNISE what its dependency said, which
  // is what 502 states - 500 would claim the gateway itself broke, and a client retries the two differently.
  throw toUpstreamError(placeUpstreamErrors, body, { status: 502, code: 'api.upstream_failed', message: '...' });
}
```

`toUpstreamError` drops the upstream `fields` with the rest: those paths name the SERVICE's request shape,
not the one this caller sent, so echoing them would point a client at members it has no way to correct. The
`/jsonapi` twin carries the same three names and reads the code off the document's FIRST error object,
because `createErrorHandler` renders exactly one error per failure.

One failure never reaches that `onError`, and it is the commonest 4xx a public surface emits: on a
rejected parse `@hono/zod-validator` (0.9.0) **returns** `c.json(result, 400)` rather than throwing, so
the raw Zod result is already the response. `createValidationHook` is the seam that catches it.

```ts
// entrypoints/http/app.ts - the same shape for a request the route's own schema rejects
import { createValidationHook } from '@zeroxsolutions/server/hono/http';

const app = new OpenAPIHono<AppEnvironment>({ defaultHook: createValidationHook<AppEnvironment>() });
```

It reads the status off the validation target - a `json` or `form` target is `422`, a
param/query/header/cookie one is `400` - and names **every** offending member in `fields`, not just the
first. It is the only thing that *derives* that member; a `HttpError` thrown with `fields` already in
its body is re-emitted verbatim, that body included. The target is the validator's own fact rather than
a product's choice, so nothing here is configurable: an option would let two transports answer one
failure two ways, which is the uniformity this package exists to hold.

The `/jsonapi` twin renders the same failure as one `errors[]` document, one object per issue, and
locates each by the slot it was read from: a body member as `source.pointer`, a query member as
`source.parameter`, a header as `source.header`. A path segment gets `meta` instead - the spec defines
those three members and none of them means a path segment, so borrowing one would say something false.

## Exports

Two subpaths, no root: `ErrorClass`, `ErrorMap<TMeta>` and `UpstreamErrorMap<TMeta>` are wire-agnostic but
are re-exported from BOTH, so each subpath's emitted declarations are self-contained and a consumer never
imports two paths to name one return type.
- `./http` - `okResponse` / `listResponse` / `errorResponse`, `apiErrorSchema` / `fieldErrorSchema` /
  `ApiError` / `FieldError`, `defineErrorMap` / `ErrorMeta`, `HttpError`, `codeForStatus`;
  `UpstreamErrorMeta` / `toUpstreamError`
- `./jsonapi` - `okResponse` / `listResponse` / `errorResponse` + the `JsonApiResponse` they return
  (exported so a consumer's declaration emit can name it); the resource declaration
  (`jsonApiResource`, `toOne` / `toMany`) and the pieces it is built from (the document and
  resource-object schemas, the link and identifier primitives, `createSerializer` /
  `serializeResource` / `serializeCollection`); the error document + `JsonApiError` +
  `BASE_ERROR_CODES` + `buildErrorDocument` / `toErrorObject`; `defineErrorMap` / `ErrorMeta` /
  `createDomainErrorResolver` and the `ResolvedError` it returns; `UpstreamErrorMeta` /
  `toUpstreamError`; `JSON_API_MEDIA_TYPE`

`zod` and `hono` are the only peers, and `hono` only as a type: `ContentfulStatusCode` is what
`c.json(body, status)` accepts, so `HttpError` and both error maps derive their status from it rather than
respelling the union and drifting from it.

The content-negotiation DECISION for the JSON:API media type and the client-side document deserializer
are **not** here - they are request- and client-side, and live in `@zeroxsolutions/jsonapi`. Everything
that is a Hono handler - the two `onError`s, the two `defaultHook`s, the negotiation middleware - is
`@zeroxsolutions/server/hono/*`.
