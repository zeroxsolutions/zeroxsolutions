# @zeroxsolutions/jsonapi

The [JSON:API v1.1](https://jsonapi.org/) halves that are **not** a response body: content negotiation
on the request, and document deserialization on the client.

Everything a server puts *in* a response - the document schemas, the serializers, the `errors[]`
document, the central `onError` - is `@zeroxsolutions/response/jsonapi`, beside the plain-projection
spelling of the same three descriptors. The **query families** are `@zeroxsolutions/query`, whose
`/jsonapi` subpath speaks this standard's spelling (`page[limit]`, a comma-separated `sort`, the
labelled `filter` grammar) over a permit-list it shares with the plain-JSON spelling.

Three packages for one standard, split by which side of the exchange each serves: what the client
asks for, what the server answers, and what the caller may address.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi @zeroxsolutions/response
```

Peer dep: `hono` (the negotiation middleware).

## Entry points

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/jsonapi` | services, gateway | `parseMediaType` / `isJsonApiWithDisallowedParams`, the framework-neutral `negotiateJsonApi`, and the Hono `jsonApiContentNegotiation()` middleware - 415 on a parameterized request media type, 406 when every `Accept` is parameterized |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona), `readResource` / `readCollection` over it - the same flattening, typed off the route's own document - `readRelated` for what an `include` resolved, which no document type can name; and `ApiError`, the non-2xx a caller throws once a response has come back |

```ts
// one middleware, before the routes - never a per-handler check
import { jsonApiContentNegotiation } from '@zeroxsolutions/jsonapi';

app.use('*', jsonApiContentNegotiation());
```

A client flattens the envelope ONCE, at the layer that fetches, so nothing downstream reads
`data[i].attributes`. `ResourceOf` / `CollectionOf` derive that flattened shape from the route's own
response type, which is what keeps the model off a hand-written interface:

```ts
// the query layer - the only place the document is spelled
type SubjectList = CollectionOf<InferResponseType<(typeof api.v1.orgs)[':orgId']['subjects']['$get'], 200>>;
if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
const { data, meta } = readCollection(await res.json());
```

Only `data` is flattened. `links` and `meta` keep the names the standard gives them, and `meta` stays
free-form - the standard puts no member in it, so a row count there is one surface's own convention.

Negotiation raises `JsonApiError` from `@zeroxsolutions/response/jsonapi`, so the refusal renders
through the same central `onError` as every other failure rather than a shape of its own.
