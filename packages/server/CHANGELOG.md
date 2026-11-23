## 0.9.0 (2026-11-23)

### 🚀 Features

- ⚠️ **server:** write spans through ISpan and log exceptions by semconv ([3f62fd0](https://github.com/zeroxsolutions/zeroxsolutions/commit/3f62fd0))

### ⚠️ Breaking Changes

- **server:** write spans through ISpan and log exceptions by semconv ([3f62fd0](https://github.com/zeroxsolutions/zeroxsolutions/commit/3f62fd0))
  RequestSpan is removed. recordHttpServerSpan takes an
  ISpan from @zeroxsolutions/telemetry, and traceRequest's activeSpan
  must return one and may no longer return undefined or null: on
  Workers, activeSpan: () => CloudflareSpan.from(tracing.getActiveSpan()),
  with CloudflareSpan from @zeroxsolutions/telemetry/cloudflare. The
  http.error.answered log line's keys move from type and message to
  exception.type and exception.message; a query, alert or dashboard
  reading the old keys must read the new ones. The values are
  unchanged, except that an empty message is now omitted rather than
  logged as ''.

### ❤️ Thank You

- Lương Văn Tú

## 0.8.2 (2026-11-22)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.8.1 (2026-11-15)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.8.0 (2026-11-11)

### 🚀 Features

- ⚠️ **server:** move the hono handlers to a subpath ([fcada56](https://github.com/zeroxsolutions/zeroxsolutions/commit/fcada56))

### ⚠️ Breaking Changes

- **server:** move the hono handlers to a subpath ([fcada56](https://github.com/zeroxsolutions/zeroxsolutions/commit/fcada56))
  the Hono handlers and their option types moved to @zeroxsolutions/server/hono.
  - import { traceRequest, createErrorHandler, createEnvironment, jsonApiContentNegotiation, NEGOTIATION_RESPONSES, jsonApiNotFound, createValidationHook } from '@zeroxsolutions/server';
  * import { traceRequest, createErrorHandler, createEnvironment, jsonApiContentNegotiation, NEGOTIATION_RESPONSES, jsonApiNotFound, createValidationHook } from '@zeroxsolutions/server/hono';
  - import type { TraceRequestOptions, ErrorHandlerOptions, EnvironmentOptions, NotFoundOptions } from '@zeroxsolutions/server';
  * import type { TraceRequestOptions, ErrorHandlerOptions, EnvironmentOptions, NotFoundOptions } from '@zeroxsolutions/server/hono';
    PermissionRefused, Unauthenticated, SurfaceVocabulary and RequestSpan stay at the root, beside the new recordHttpServerSpan.

### ❤️ Thank You

- luongvantuit

## 0.7.1 (2026-11-10)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.7.0 (2026-11-10)

### 🚀 Features

- ⚠️ **server:** name the request's span by its route template ([e6b922d](https://github.com/zeroxsolutions/zeroxsolutions/commit/e6b922d))
- **server:** write the fields a resolved error logs ([6a53f5d](https://github.com/zeroxsolutions/zeroxsolutions/commit/6a53f5d))

### 🩹 Fixes

- **server:** name the span's route where a middleware answered ([f3cc2ed](https://github.com/zeroxsolutions/zeroxsolutions/commit/f3cc2ed))

### ⚠️ Breaking Changes

- **server:** name the request's span by its route template ([e6b922d](https://github.com/zeroxsolutions/zeroxsolutions/commit/e6b922d))
  hono peer floor is now ^4.8.0 (hono/route)

### ❤️ Thank You

- luongvantuit

## 0.6.8 (2026-10-23)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.7 (2026-10-22)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.6 (2026-10-21)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.5 (2026-10-21)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.4 (2026-10-20)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.3 (2026-10-19)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.2 (2026-10-18)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.6.1 (2026-10-06)

No code changes. It depends on @zeroxsolutions/response, so its version follows response 0.14.4.

## 0.6.0 (2026-10-05)

### 🚀 Features

- ⚠️ **server:** answer an update a resource does not support 403 ([7607c77](https://github.com/zeroxsolutions/zeroxsolutions/commit/7607c77))

### ⚠️ Breaking Changes

- **server:** answer an update a resource does not support 403 ([7607c77](https://github.com/zeroxsolutions/zeroxsolutions/commit/7607c77))
  jsonApiNotFound throws instead of rendering, so a surface
  installing it installs createErrorHandler as its onError.
  Refs: zeroxsolutions/travel#283

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.5.3 (2026-10-03)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.5.2 (2026-09-30)

### 🚀 Features

- **server:** answer a refused request document 409 or 403 ([3792166](https://github.com/zeroxsolutions/zeroxsolutions/commit/3792166))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.5.1 (2026-09-29)

### 🚀 Features

- **server:** name accept in vary on every negotiated response ([9978fd6](https://github.com/zeroxsolutions/zeroxsolutions/commit/9978fd6))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.5.0 (2026-09-29)

### 🩹 Fixes

- ⚠️ **server:** read the negotiation headers, never the request body ([cf83e29](https://github.com/zeroxsolutions/zeroxsolutions/commit/cf83e29))

### ⚠️ Breaking Changes

- **server:** read the negotiation headers, never the request body ([cf83e29](https://github.com/zeroxsolutions/zeroxsolutions/commit/cf83e29))
  jsonApiContentNegotiation no longer refuses a body sent
  with no Content-Type or in another media type, and judges a Content-Type
  on a bodyless request too. NEGOTIATION_RESPONSES describes the two
  refusals that remain.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.4.1 (2026-09-28)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.4.0 (2026-09-28)

### 🚀 Features

- ⚠️ **server:** challenge a 401 and keep a thrown response's headers ([e252634](https://github.com/zeroxsolutions/zeroxsolutions/commit/e252634))
- ⚠️ **server:** answer a refused query as 400 with its parameter ([61ffe94](https://github.com/zeroxsolutions/zeroxsolutions/commit/61ffe94))

### 🩹 Fixes

- **server:** name the challenge on every 401 ([0a0b2af](https://github.com/zeroxsolutions/zeroxsolutions/commit/0a0b2af))
- ⚠️ **server:** point error sources at what exists, name unknown keys ([44d2116](https://github.com/zeroxsolutions/zeroxsolutions/commit/44d2116))
- ⚠️ **server:** label only json:api bodies and answer unmatched routes ([a6d3a08](https://github.com/zeroxsolutions/zeroxsolutions/commit/a6d3a08))

### ⚠️ Breaking Changes

- **server:** point error sources at what exists, name unknown keys ([44d2116](https://github.com/zeroxsolutions/zeroxsolutions/commit/44d2116))
  a missing member points at its parent; a whole-target
  issue carries pointer "" for a body and no source otherwise; an
  unrecognized query key is its own 400.
- **server:** label only json:api bodies and answer unmatched routes ([a6d3a08](https://github.com/zeroxsolutions/zeroxsolutions/commit/a6d3a08))
  a body with no Content-Type is 415, and a response of
  another media type keeps its own header.
- **server:** challenge a 401 and keep a thrown response's headers ([e252634](https://github.com/zeroxsolutions/zeroxsolutions/commit/e252634))
  createErrorHandler requires authenticationChallenge.
- **server:** answer a refused query as 400 with its parameter ([61ffe94](https://github.com/zeroxsolutions/zeroxsolutions/commit/61ffe94))
  QueryNotPermitted is answered by the library before resolve, as <namespace>.query_not_permitted.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.3.5 (2026-09-27)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.3.4 (2026-09-27)

### 🚀 Features

- **server:** declare the refusals content negotiation answers ([b137598](https://github.com/zeroxsolutions/zeroxsolutions/commit/b137598))

### 🩹 Fixes

- **server:** stop repeating an unclaimed 500's title as its detail ([64c67d9](https://github.com/zeroxsolutions/zeroxsolutions/commit/64c67d9))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

# @zeroxsolutions/server@0.3.3 (2026-09-18)

### 🚀 Features

- **server:** answer a guard's refusal from the one error handler ([d4ae306](https://github.com/zeroxsolutions/zeroxsolutions/commit/d4ae306))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.3.2 (2026-09-18)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.3.1 (2026-09-18)

### 🚀 Features

- **server:** log every error the handler answers ([c003f8e](https://github.com/zeroxsolutions/zeroxsolutions/commit/c003f8e))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.3.0 (2026-09-13)

### 💅 Refactors

- ⚠️ **server:** render a rejected request through the error handler ([59b6f32](https://github.com/zeroxsolutions/zeroxsolutions/commit/59b6f32))

### ⚠️ Breaking Changes

- **server:** render a rejected request through the error handler ([59b6f32](https://github.com/zeroxsolutions/zeroxsolutions/commit/59b6f32))
  `createValidationHook` throws the rejection instead of
  answering it, so an app passing it to `OpenAPIHono` also needs
  `createErrorHandler` as its `onError`; without one hono answers the
  rejection with a text 500. The hook's type is now
  `Hook<unknown, E, string, undefined>`. The handler asks `resolve` before
  it renders the rejection, so a `resolve` answering every error now
  answers validation failures too. Where `requestId` is configured, a
  validation 400 or 422 carries it as each error object's `id`, and every
  error document the handler renders carries `jsonapi: { version: '1.1' }`.

### ❤️ Thank You

- Claude Sonnet 5
- Lương Văn Tú

## 0.2.4 (2026-09-13)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.2.3 (2026-09-13)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.2.2 (2026-09-13)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.11.2
- Updated @zeroxsolutions/jsonapi to 0.10.2

## 0.2.1 (2026-09-07)

Repackaged only, no source change: the previous tarball still carried the pre-flatten `dist/hono/http/` and `dist/hono/jsonapi/` tree, which `tsc --build` leaves behind when a source file is renamed away. 48 entries down to 21.

## 0.2.0 (2026-09-07)

### 🚀 Features

- ⚠️ **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))

### ⚠️ Breaking Changes

- **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))
  createErrorHandler, createValidationHook and
  jsonApiContentNegotiation take a required `namespace`; negotiateJsonApi takes it
  as a third argument. Codes these mint are now `<namespace>.<name>`.

### ❤️ Thank You

- Lương Văn Tú

## 0.1.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️ Breaking Changes

- **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 0.0.3 (2026-09-07)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.0.2 (2026-09-07)

### 🚀 Features

- **server:** add the package holding every house Hono handler ([2b1f05d](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b1f05d))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú
