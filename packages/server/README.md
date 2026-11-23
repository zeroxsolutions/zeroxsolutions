# @zeroxsolutions/server

What holds on any stack, and the Hono handlers built on it. The root holds the rules that hold whatever
serves the request; `@zeroxsolutions/server/hono` holds Hono's adapters of them, as `queue` and
`queue/cloudflare` do. A second framework imports the root and writes only its own adapter.

| Entry                         | Holds                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `@zeroxsolutions/server`      | `recordHttpServerSpan`, `HttpServerAnswer`, `PermissionRefused`, `Unauthenticated`, `SurfaceVocabulary` |
| `@zeroxsolutions/server/hono` | every handler below; the root imports no `hono`                                                         |

A concern package holds the DECISION as a plain function over values; the Hono entry holds the handler
that calls it. That split is what leaves the concern packages framework-free.

| Holds (`/hono`)                                                           | Wires the decisions in                                                     |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `createEnvironment`                                                       | the worker's own `bindingsSchema` - no package owns a worker's bindings    |
| `createErrorHandler`, `createValidationHook`, `jsonApiContentNegotiation` | `@zeroxsolutions/response`, `@zeroxsolutions/jsonapi`                      |
| `traceRequest`                                                            | `recordHttpServerSpan`, with the runtime's own span passed as `activeSpan` |

## What the split bought

| Package                    | Peers before                                           | Peers now                                                                     |
| -------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `@zeroxsolutions/jsonapi`  | `hono`                                                 | none - plain functions over strings and documents, which is what an SPA loads |
| `@zeroxsolutions/response` | `@hono/zod-openapi`, `@logtape/logtape`, `hono`, `zod` | `zod` - `hono` left with the plain spelling                                   |

That is the test for anything else moving here: it moves when the move DROPS a framework peer from the
package it left. `auth()` and `permission()` do not - the provider's own surface decides them, and
`hasPermission` is a call rather than a shape. Neither does `dependencies()`, which registers one
context's own tokens and so has nothing to share.

## Install

```sh
pnpm add @zeroxsolutions/server
```

`hono`, `zod` and `@logtape/logtape` are peers - the worker already declares them.
`@zeroxsolutions/jsonapi`, `@zeroxsolutions/query` and `@zeroxsolutions/response` come with it, as
dependencies: this package CALLS them rather than reading a host's instance.

## Quickstart

`createEnvironment` builds the gate that refuses a request whose bindings do not match the schema the
transport declares its `Bindings` from:

```ts
// packages/<context>/src/entrypoints/http/middlewares/environment.ts
import { createEnvironment } from '@zeroxsolutions/server/hono';
import { LOG_CATEGORY } from '../../../lib/constants/index.js';
import { bindingsSchema, type AppEnvironment } from '../env.js';

/** Refuses a request whose environment does not match `bindingsSchema`, before any other middleware reads a field. */
export const environment = createEnvironment<AppEnvironment>({
  schema: bindingsSchema,
  category: LOG_CATEGORY,
});
```

The mount site is unchanged, because the binder returns a factory rather than the middleware:

```ts
// entrypoints/http/app.ts - first, so a missing binding is named once rather than at first use
app.use('*', environment());
```

A rejected parse logs `app.env.invalid` with the failing PATHS and the request id, then throws an error
carrying no field name - which input an operator failed to set is not the caller's business, and the
transport's `onError` renders it as a bare 500.

`jsonApiContentNegotiation` binds to nothing of the product's - the media type and the parameter rule
are the standard's, identical on every surface answering it. It takes the surface's `namespace` for the
same reason the other two do: a refusal it mints is an error object like any other, and a client reading
`not_acceptable` beside `api.place.not_found` cannot tell which surface spoke.

```ts
// entrypoints/http/app.ts - one middleware, before the routes, never a per-handler check
import { jsonApiContentNegotiation } from '@zeroxsolutions/server/hono';

app.use('*', jsonApiContentNegotiation({ namespace: 'api' }));
```

It refuses with `JsonApiError`, so the refusal renders through the same central `onError` as every other
failure. `@zeroxsolutions/jsonapi`'s README carries the two decisions the headers alone do not settle -
why `Content-Type` is read on a write only, and why an empty `Accept` is refused.

## One error seat

`createErrorHandler` is the app's `onError`, and every failure renders through it as one
`application/vnd.api+json` error document carrying `jsonapi: { version: '1.1' }`. It asks, in order:

1. a query the permit-list refused (`QueryNotPermitted`), answered `400` as
   `<namespace>.query_not_permitted`, naming the parameter in `source.parameter`, before `resolve` sees it;
2. a request document the route does not accept (`RequestConflict` / `RequestForbidden` from
   `@zeroxsolutions/response`, which its `requestDocumentSchema` and `readRequestDocument` throw),
   answered `409` as `<namespace>.request_conflict` or `403` as `<namespace>.request_forbidden`, naming the
   member in `source.pointer`, before `resolve` sees it;
3. `resolve(err, c)` - where a surface's domain error map answers, through
   `@zeroxsolutions/response`'s `createDomainErrorResolver`;
4. a request a guard refused - `Unauthenticated`, answered `401` as `<namespace>.unauthenticated`, or
   `PermissionRefused`, answered `403` as `<namespace>.forbidden`;
5. a request the validation hook rejected, one error object per issue;
6. a `JsonApiError`, rendered as it was thrown;
7. otherwise the status alone - a hono `HTTPException` at its own, anything else as a 500.

Whichever step answers, the handler writes one `http.error.answered` line under `category` before the
document goes out, at the level the answered status class decides: a 5xx at error, anything else at
warn. The line carries the request id, the method, the path, the answered status, the step that claimed
the failure (`query`, `request`, `resolve`, `auth`, `validation`, `jsonapi`, `status`) and the error as
OpenTelemetry's exception log record names it, `exception.type` (its `name`) and `exception.message`
(left out where empty), from `exceptionOf` in `@zeroxsolutions/telemetry`, then the `logged` fields of the error map entry that answered, if it names any; where a
field name appears in both, the handler's own wins. Without it a mapped 500 or a guard's 403 reaches the client with nothing in the log for an
operator to join it to.

The `requestId` option's value becomes the `id` of each error object that carries none, so a client
quotes the id the request's log lines carry.

`createValidationHook` throws its rejection rather than answering, which is what puts a 400 or 422 on
that same path. It is still passed to the `OpenAPIHono` constructor, because without a hook
`@hono/zod-validator` (0.9.0) answers a rejected parse with its own raw 400. And it needs
`createErrorHandler` on the same app: hono answers an error no `onError` catches with a text 500.

```ts
// entrypoints/http/app.ts
const app = new OpenAPIHono<AppEnvironment>({
  defaultHook: createValidationHook({ namespace: 'api' }),
});
app.onError(
  createErrorHandler({
    namespace: 'api',
    category: LOG_CATEGORY,
    resolve: createDomainErrorResolver(apiErrors),
    requestId: (c) => c.var.requestId,
    authenticationChallenge: 'Session realm="api"',
  }),
);
```

`jsonApiNotFound({ namespace, routes })` is `app.notFound(...)` - the answer for a request no route
matched. It throws rather than rendering, so `createErrorHandler` answers it, writes its
`http.error.answered` line and stamps its request id; an app installing it installs
`createErrorHandler` too, or hono answers the throw with a text 500.

A PATCH to a path one of `routes` serves for another method throws `RequestForbidden` at `/data`,
answered `403` as `<namespace>.request_forbidden`, because JSON:API 1.1 answers an update a resource
does not support 403. Anything else, and every request when `routes` is left out, throws a 404
`HTTPException`, answered as `<namespace>.not_found`. `routes` is the app's own `app.routes`, read on
the first unmatched request; middleware (method `ALL`) serves no path, and a trailing slash the app
does not serve stays a 404.

```ts
// entrypoints/http/app.ts, after app.onError(createErrorHandler(...))
app.notFound(jsonApiNotFound({ namespace: 'api', routes: app.routes }));
```

## The request's span

`recordHttpServerSpan(span, { method, route, status })` is the rule, and it holds on any framework: it names
the request's server span `<METHOD> <route template>` with `http.route` set to the template. A 5xx answer
fails the span with its status as `error.type`; a 4xx answer leaves it unfailed. Where `route` is omitted the
name is the method alone. A framework's adapter reads those three from its own request and calls it. The
span is the `ISpan` port from `@zeroxsolutions/telemetry`, which one adapter per runtime implements.

`traceRequest({ activeSpan })` is the Hono adapter: it reads the matched route after the answer exists and
calls the rule. `activeSpan` returns the runtime's span as an `ISpan`; on Workers, `CloudflareSpan.from`
answers `untracedSpan` where the runtime has none, so nothing is written. It needs hono 4.8.0 or later for
`hono/route`.

```ts
import { tracing } from 'cloudflare:workers';
import { traceRequest } from '@zeroxsolutions/server/hono';
import { CloudflareSpan } from '@zeroxsolutions/telemetry/cloudflare';

app.use('*', traceRequest({ activeSpan: () => CloudflareSpan.from(tracing.getActiveSpan()) }));
```

On OpenTelemetry, `activeSpan: () => OpenTelemetrySpan.from(trace.getActiveSpan())`, with
`OpenTelemetrySpan` from `@zeroxsolutions/telemetry/opentelemetry`.

## Why a binder rather than a ready middleware

The schema and the log category are the package's, not the library's: the schema is what the transport
declares its `Bindings` from, and the category names that worker's isolate. A ready middleware would
have to read both from somewhere global. Binding them once, at the module that owns them, keeps the
type flowing (`createEnvironment<AppEnvironment>`) and leaves the mount site the shape a middleware
module already has - a factory named for its file, called where it is mounted.

## API reference

The version-accurate API **is the shipped types** - every export carries TSDoc compiled into
`dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/server/dist/`. This README
does not restate the API: the types are the source of truth and never drift from the version.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/server
pnpm nx test @zeroxsolutions/server
```
