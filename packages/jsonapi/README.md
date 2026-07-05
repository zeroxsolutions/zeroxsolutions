# @zeroxsolutions/jsonapi

Full [JSON:API v1.1](https://jsonapi.org/) building blocks for the ZeroX stack: zod-validated
document / error / query schemas (isomorphic), a server-side serializer, and a client-side
deserializer. Runtime-specific code lives behind subpaths so the core stays isomorphic.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi
```

Peer deps: `zod` (core); `hono` is an **optional** peer (only the `/server` negotiation middleware).

## Entry points

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/jsonapi` | anywhere (isomorphic core) | error registry + `buildErrorDocument`; zod document / resource / relationship / links schemas; query parsers (`parseJsonApiQuery` + pagination / sort / filter / fields / include) |
| `@zeroxsolutions/jsonapi/server` | services, gateway | `createSerializer` + `serializeResource` / `serializeCollection` (ts-japi); `negotiateJsonApi` (framework-neutral) + the Hono `jsonApiContentNegotiation()` middleware |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona) |

## Quickstart

```ts
// service — parse a JSON:API query, serialize a row into a document
import { parseJsonApiQuery } from '@zeroxsolutions/jsonapi';
import { serializeResource } from '@zeroxsolutions/jsonapi/server';

const query = parseJsonApiQuery(url.searchParams); // { page, sort, filter, fields, include }
const doc = await serializeResource('articles', row, { links: { self: `/articles/${row.id}` } });

// client — read a document back into a plain entity
import { deserializeDocument } from '@zeroxsolutions/jsonapi/client';
const article = deserializeDocument<Article>(doc);
```

## API reference

The version-accurate API **is the shipped types** — every export carries TSDoc, compiled into
`dist/**/*.d.ts`. Read it in your editor (hover / Go-to-Definition, which lands in the source via
declaration maps) or at `node_modules/@zeroxsolutions/jsonapi/dist/`. This README deliberately does
not restate the API surface — a hand-copied list drifts from the version; the types never do.
