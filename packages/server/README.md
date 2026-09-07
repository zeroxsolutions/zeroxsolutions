# @zeroxsolutions/server

Every Hono handler the house ships: the middlewares, the two `onError`s and the two `defaultHook`s a
worker wires before its routes. A concern package holds the DECISION as a plain function over values;
this one holds the handler that calls it. That split is what leaves the concern packages framework-free.

| Subpath | Holds | Wires the decisions in |
| --- | --- | --- |
| `/hono` | `createEnvironment` | the worker's own `bindingsSchema` - no package owns a worker's bindings |
| `/hono/http` | `createErrorHandler`, `createValidationHook` | `@zeroxsolutions/response/http` |
| `/hono/jsonapi` | `createErrorHandler`, `createValidationHook`, `jsonApiContentNegotiation` | `@zeroxsolutions/response/jsonapi`, `@zeroxsolutions/jsonapi` |

One subpath per wire spelling, because both spellings publish the same two names and a worker answers in
exactly one; `/hono` carries only what neither spelling owns.

## What the split bought

| Package | Peers before | Peers now |
| --- | --- | --- |
| `@zeroxsolutions/jsonapi` | `hono` | none - plain functions over strings and documents, which is what an SPA loads |
| `@zeroxsolutions/response` | `@hono/zod-openapi`, `@logtape/logtape`, `hono`, `zod` | `hono`, `zod` - and `hono` only as a type, `ContentfulStatusCode` |

That is the test for anything else moving here: it moves when the move DROPS a framework peer from the
package it left. `auth()` and `permission()` do not - the provider's own surface decides them, and
`hasPermission` is a call rather than a shape. Neither does `dependencies()`, which registers one
context's own tokens and so has nothing to share.

## Install

```sh
pnpm add @zeroxsolutions/server
```

`hono`, `zod` and `@logtape/logtape` are peers - the worker already declares them.
`@zeroxsolutions/jsonapi` and `@zeroxsolutions/response` come with it, as dependencies: this package
CALLS them rather than reading a host's instance. A worker answering plain projections imports
`/hono/http` and never loads the JSON:API subpath at all.

## Quickstart

`createEnvironment` builds the gate that refuses a request whose bindings do not match the schema the
transport declares its `Bindings` from:

```ts
// packages/<context>/src/entrypoints/http/middlewares/environment.ts
import { createEnvironment } from '@zeroxsolutions/server/hono';
import { LOG_CATEGORY } from '../../../lib/constants/index.js';
import { bindingsSchema, type AppEnvironment } from '../env.js';

/** Refuses a request whose environment does not match `bindingsSchema`, before any other middleware reads a field. */
export const environment = createEnvironment<AppEnvironment>({ schema: bindingsSchema, category: LOG_CATEGORY });
```

The mount site is unchanged, because the binder returns a factory rather than the middleware:

```ts
// entrypoints/http/app.ts - first, so a missing binding is named once rather than at first use
app.use('*', environment());
```

A rejected parse logs `app.env.invalid` with the failing PATHS and the request id, then throws an error
carrying no field name - which input an operator failed to set is not the caller's business, and the
transport's `onError` renders it as a bare 500.

`jsonApiContentNegotiation` takes no binder, because it binds to nothing: the media type and the
parameter rule are the standard's, identical on every surface answering it.

```ts
// entrypoints/http/app.ts - one middleware, before the routes, never a per-handler check
import { jsonApiContentNegotiation } from '@zeroxsolutions/server/hono/jsonapi';

app.use('*', jsonApiContentNegotiation());
```

It refuses with `JsonApiError`, so the refusal renders through the same central `onError` as every other
failure. `@zeroxsolutions/jsonapi`'s README carries the two decisions the headers alone do not settle -
why `Content-Type` is read on a write only, and why an empty `Accept` is refused.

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
