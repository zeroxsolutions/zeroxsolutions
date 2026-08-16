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
import { errorResponse, listResponse, okResponse } from '@zeroxsolutions/response/jsonapi';

responses: {
  200: listResponse('Subjects', 'subjects', subjectAttributesSchema),      // { data: [...], links?, meta? }
  201: okResponse('Subject created', 'subjects', subjectAttributesSchema), // { data: {...}, included?, ... }
  401: errorResponse('Authentication required'),                          // { errors: [...] }
}
```

Both take the **item** schema on a list and wrap it, so no route restates the carrier. The envelope
spelling additionally takes the resource `type`, because the document carries it and a plain body has
nowhere to put it - that is the one place the two subpaths are not interchangeable. A product picks
its spelling once (recorded in its `AGENTS.md`) and writes every route against it.

## Errors

The domain raises a plain `Error` subclass carrying only domain data; the transport decides what it
means on the wire, from a table keyed on the error's **constructor identity**.

```ts
// entrypoints/http/error-map.ts - the transport's type -> wire table
import { defineErrorMap } from '@zeroxsolutions/response/http';

export const academicsErrors = defineErrorMap([[ClassNotFound, { status: 404, code: 'academics.class.not_found' }]]);

// entrypoints/http/app.ts - one central onError per transport
import { createErrorHandler } from '@zeroxsolutions/response/http/server';

app.onError(createErrorHandler(academicsErrors));
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx.

The keying is what the two spellings share, so `defineErrorMap` and `createErrorHandler` exist under
both subpaths with the same names; only the metadata differs (`{ status, code }` for a plain body,
`{ status, title, code? }` for an error object, which needs a `title`). That is why the map is not at
`.` - only `ErrorClass` and the generic `ErrorMap<TMeta>` are genuinely wire-agnostic.

`HttpError` (`/http`) is for a failure whose wire answer is already decided at the throw site - a guard
refusing a caller, or a gateway re-raising the body a fronted service returned.

One failure never reaches that `onError`, and it is the commonest 4xx a public surface emits: on a
rejected parse `@hono/zod-validator` **returns** `c.json(result, 400)` rather than throwing, so Zod's
raw `SafeParseError` is already the response. `createValidationHook` is the seam that catches it.

```ts
// entrypoints/http/app.ts - the same shape for a request the route's own schema rejects
import { createValidationHook } from '@zeroxsolutions/response/http/server';

const app = new OpenAPIHono<AppEnv>({ defaultHook: createValidationHook<AppEnv>() });
```

It reads the status off the validation target - a rejected body is `422`, a rejected
param/query/header/cookie is `400` - and names **every** offending member in `fields`, which is the
only thing that ever populates that member. The target is the validator's own fact rather than a
product's choice, so nothing here is configurable: an option would let two transports answer one
failure two ways, which is the uniformity this package exists to hold.

It is the one name that does **not** have a `/jsonapi` twin yet, and that is an absence rather than an
oversight: no product speaks the envelope spelling today, so its hook would be a second renderer with
nothing rendering through it. A surface that adopts `/jsonapi` adds it - `source.pointer` per issue
into the `errors[]` document - as a normal change.

## Exports

- `.` - `ErrorClass`, `ErrorMap<TMeta>` (types only)
- `./http` - `okResponse` / `listResponse` / `errorResponse`, `apiErrorSchema` / `ApiError` /
  `FieldError`, `defineErrorMap` / `ErrorMeta`, `HttpError`, `codeForStatus`
- `./http/server` - `createErrorHandler`, `createValidationHook` (Hono + `@hono/zod-openapi`; peers)
- `./jsonapi` - `okResponse` / `listResponse` / `errorResponse`, the document schemas
  (`resourceDocument`, `resourceCollectionDocument`, resource objects, links, relationships, `compose`),
  the error document + `JsonApiError` + `BASE_ERROR_CODES`, `defineErrorMap` / `ErrorMeta` /
  `createDomainErrorResolver`, `JSON_API_MEDIA_TYPE`
- `./jsonapi/server` - `createErrorHandler`, `createSerializer`, `serializeResource`,
  `serializeCollection` (Hono; peer)

Content negotiation for the JSON:API media type and the client-side document deserializer are **not**
here - they are request- and client-side, and live in `@zeroxsolutions/jsonapi`.
