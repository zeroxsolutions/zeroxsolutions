# @zeroxsolutions/jsonapi

Full [JSON:API v1.1](https://jsonapi.org/) building blocks for the ZeroX stack: zod-validated
document / error schemas (isomorphic), a server-side serializer and error handler, and a
client-side deserializer. Runtime-specific code lives behind subpaths so the core stays isomorphic.

The **query families** are not here: they are `@zeroxsolutions/query`, whose `/jsonapi` subpath speaks
this standard's spelling (`page[limit]`, a comma-separated `sort`, the labelled `filter` grammar) over
a permit-list it shares with the plain-JSON spelling. The split is by parser: a bracket key needs a
tokenizer, a JSON family does not, and everything after the parsed tree is one implementation.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi
```

Peer deps: `zod` (core); `hono` is an **optional** peer (only `/server`'s negotiation middleware and
error handler).

## Entry points

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/jsonapi` | anywhere (isomorphic core) | the zod document / resource / relationship / links schemas; the post-serialization document composers (`applyFields`, `mergeIncluded`, `documentResources`) over the `JsonApiDocument` / `ResourceObject` shapes; `JsonApiError` + `BASE_ERROR_CODES` + `buildErrorDocument` |
| `@zeroxsolutions/jsonapi/server` | services, gateway | `createSerializer` + `serializeResource` / `serializeCollection` (ts-japi); `defineErrorMap` + `createDomainErrorResolver` + `createJsonApiErrorHandler` + `errorResponse`; `negotiateJsonApi` (framework-neutral) and the Hono `jsonApiContentNegotiation()` middleware |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona) |

## Quickstart

```ts
// service — serialize a row into a document
import { serializeResource } from '@zeroxsolutions/jsonapi/server';
const doc = await serializeResource('articles', row, { links: { self: `/articles/${row.id}` } });

// service — one central error handler, keyed on the error TYPE the domain threw
import { createJsonApiErrorHandler, createDomainErrorResolver, defineErrorMap } from '@zeroxsolutions/jsonapi/server';
const registry = defineErrorMap([[ClassFull, { ...BASE_ERROR_CODES.CONFLICT, code: 'academics.class.full' }]]);
app.onError(createJsonApiErrorHandler({ resolve: createDomainErrorResolver(registry) }));

// client — read a document back into a plain entity
import { deserializeDocument } from '@zeroxsolutions/jsonapi/client';
const article = deserializeDocument<Article>(doc);
```

The domain throws a plain `Error` subclass carrying only domain data; the registry is the single place
that decides how each type renders on the wire, and an unregistered error is treated as a bug and
rendered as a generic 500.

## API reference

The version-accurate API **is the shipped types** — every export carries TSDoc, compiled into
`dist/**/*.d.ts`. Read it in your editor (hover / Go-to-Definition, which lands in the source via
declaration maps) or at `node_modules/@zeroxsolutions/jsonapi/dist/`. This README deliberately does
not restate the API surface — a hand-copied list drifts from the version; the types never do.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/jsonapi
pnpm nx test @zeroxsolutions/jsonapi
```
