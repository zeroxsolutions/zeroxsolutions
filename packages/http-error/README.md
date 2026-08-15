# @zeroxsolutions/http-error

The HTTP error contract a service and its edge gateway both answer with.

A failure answers `application/json` with `{ code, message, fields? }`: the HTTP status carries the
class of failure, `code` is the machine key a client branches on, and `fields` appears only on a
request rejected member by member. The domain raises a plain `Error` subclass; the transport decides
what it means on the wire.

```ts
// entrypoints/http/error-map.ts - the transport's type -> wire table
import { defineErrorMap } from '@zeroxsolutions/http-error';

export const academicsErrors = defineErrorMap([
  [ClassNotFound, { status: 404, code: 'academics.class.not_found' }],
]);

// entrypoints/http/app.ts - one central onError per transport
import { createErrorHandler } from '@zeroxsolutions/http-error/server';

app.onError(createErrorHandler(academicsErrors));
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx.

`HttpError` is for a failure whose wire answer is already decided at the throw site - a guard refusing
a caller, or a gateway re-raising the body a fronted service returned. `errorResponse(description)`
is the OpenAPI response object to spread into a route's `responses`.

## Exports

- `.` - `apiErrorSchema` / `ApiError` / `FieldError`, `defineErrorMap`, `HttpError`, `errorResponse`
- `./server` - `createErrorHandler` (Hono; peer)
