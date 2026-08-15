# @zeroxsolutions/jsonapi

Full [JSON:API v1.1](https://jsonapi.org/) building blocks for the ZeroX stack: zod-validated
document / error / query schemas (isomorphic), a server-side serializer and error handler, and a
client-side deserializer. Runtime-specific code lives behind subpaths so the core stays isomorphic.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi
```

Peer deps: `zod` (core); `hono` is an **optional** peer (only `/server`'s negotiation middleware and
error handler).

## Entry points

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/jsonapi` | anywhere (isomorphic core) | the zod document / resource / relationship / links schemas; the post-serialization document composers (`applyFields`, `mergeIncluded`, `documentResources`) over the `JsonApiDocument` / `ResourceObject` shapes; `JsonApiError` + `BASE_ERROR_CODES` + `buildErrorDocument`; the query permit-list (`defineJsonApiQuery`, `jsonApiQuerySchema`) and its wire codec (`renderJsonApiQuery` plus the per-family `parsePagination` / `parseSort` / `parseFilterTree` / `parseFields` / `parseInclude`) |
| `@zeroxsolutions/jsonapi/server` | services, gateway | `createSerializer` + `serializeResource` / `serializeCollection` (ts-japi); `defineErrorMap` + `createDomainErrorResolver` + `createJsonApiErrorHandler` + `errorResponse`; `negotiateJsonApi` (framework-neutral) and the Hono `jsonApiContentNegotiation()` middleware |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona) |

## The query surface is a permit-list

`filter`, `sort`, `fields[TYPE]` and `include` name columns and relationships, so what a list endpoint
accepts is declared per endpoint and **an omitted list permits nothing** — a column added to a table
later is refused until someone lists it, rather than exposed until someone hides it.

```ts
import { defineJsonApiQuery, jsonApiQuerySchema } from '@zeroxsolutions/jsonapi';

const spec = {
  maxLimit: 100,
  sortable: ['name', 'createdAt'],
  filterable: { name: { operators: ['equals', 'contains'] } },
  include: ['owner'],
} satisfies JsonApiQuerySpec<never, keyof ArticleRow & string, FilterOperator>;

// route definition: input is the raw bracket params, output is the guarded query
createRoute({ request: { query: jsonApiQuerySchema(spec) } });
// ...so the handler reads a narrowed query with no second call to remember:
const { offset, limit, sort, filter, fields, include } = c.req.valid('query');
```

Bind `JsonApiQuerySpec`'s `Field` and `Op` type parameters as above and a dropped column turns every
list naming it red, while a mistyped operator is a compile error rather than a `400` nobody sees until
a client sends that filter. This package deliberately names **no** operator vocabulary — the executor
does (`@zeroxsolutions/db` ships `FilterOperator`), so the consumer passes its union in.

`renderJsonApiQuery` is the other half: it writes a composed query back out as bracket params, so a
caller and the endpoint it calls round-trip through one shape.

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
