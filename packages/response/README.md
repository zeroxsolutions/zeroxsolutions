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
import { createErrorHandler } from '@zeroxsolutions/response/http/server';

app.onError(createErrorHandler({ category: ['academics', 'http'], errors: academicsErrors }));
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx.

The keying is what the two spellings share, so `defineErrorMap` and `createErrorHandler` exist under
both subpaths with the same names. The metadata differs - `{ status, code }` for a plain body,
`{ status, title, code? }` for an error object, which needs a `title` - and so does the wiring: `/http`
takes the map itself, while `/jsonapi` takes `{ resolve, requestId }` and the map reaches it through
`createDomainErrorResolver(map)`. That is why the map is not at `.` - only `ErrorClass` and the generic
`ErrorMap<TMeta>` are genuinely wire-agnostic.

```ts
import { createDomainErrorResolver, defineErrorMap } from '@zeroxsolutions/response/jsonapi';
import { createErrorHandler } from '@zeroxsolutions/response/jsonapi/server';

const errors = defineErrorMap([
  [ClassNotFound, { status: 404, title: 'Not Found', code: 'academics.class.not_found' }],
]);

app.onError(createErrorHandler({ category: ['academics', 'http'], resolve: createDomainErrorResolver(errors) }));
```

`HttpError` (`/http`) is for a failure whose wire answer is already decided at the throw site - a guard
refusing a caller, or a gateway re-raising the body a fronted service returned.

One failure never reaches that `onError`, and it is the commonest 4xx a public surface emits: on a
rejected parse `@hono/zod-validator` (0.9.0) **returns** `c.json(result, 400)` rather than throwing, so
the raw Zod result is already the response. `createValidationHook` is the seam that catches it.

```ts
// entrypoints/http/app.ts - the same shape for a request the route's own schema rejects
import { createValidationHook } from '@zeroxsolutions/response/http/server';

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

- `.` - `ErrorClass`, `ErrorMap<TMeta>` (types only)
- `./http` - `okResponse` / `listResponse` / `errorResponse`, `apiErrorSchema` / `fieldErrorSchema` /
  `ApiError` / `FieldError`, `defineErrorMap` / `ErrorMeta`, `HttpError`, `codeForStatus`
- `./http/server` - `createErrorHandler`, `createValidationHook` (Hono + `@hono/zod-openapi` +
  `@logtape/logtape`; peers). `createErrorHandler` takes the ISOLATE's own logging `category`, so
  the unmapped-500 line lands on a tree that isolate already configured a sink on.
- `./jsonapi` - `okResponse` / `listResponse` / `errorResponse` + the `JsonApiResponse` they return
  (exported so a consumer's declaration emit can name it); the resource declaration
  (`jsonApiResource`, `toOne` / `toMany`) and the pieces it is built from (the document and
  resource-object schemas, the link and identifier primitives, `createSerializer` /
  `serializeResource` / `serializeCollection`); the error document + `JsonApiError` +
  `BASE_ERROR_CODES` + `buildErrorDocument` / `toErrorObject`; `defineErrorMap` / `ErrorMeta` /
  `createDomainErrorResolver`; `JSON_API_MEDIA_TYPE`
- `./jsonapi/server` - `createErrorHandler`, `createValidationHook` (Hono + `@hono/zod-openapi` +
  `@logtape/logtape`; peers). `createErrorHandler` takes the ISOLATE's own logging `category` for the
  same reason its `/http` twin does.

Content negotiation for the JSON:API media type and the client-side document deserializer are **not**
here - they are request- and client-side, and live in `@zeroxsolutions/jsonapi`.
