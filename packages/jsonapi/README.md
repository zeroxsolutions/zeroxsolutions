# @zeroxsolutions/jsonapi

The [JSON:API v1.1](https://jsonapi.org/) halves that are **not** a response body: content negotiation
on the request, and document deserialization on the client.

Everything a server puts _in_ a response - the document schemas, the serializers, the `errors[]`
document - is `@zeroxsolutions/response`, and the central `onError` that renders it is
`@zeroxsolutions/server`. The **query families** are `@zeroxsolutions/query`, which speaks this
standard's spelling (`page[limit]`, a comma-separated `sort`, the labelled `filter` grammar,
`fields[TYPE]` and `include`).

Three packages for one standard, split by which side of the exchange each serves: what the client
asks for, what the server answers, and what the caller may address.

## Install

```sh
pnpm add @zeroxsolutions/jsonapi @zeroxsolutions/response
```

No peer dep, and no framework: every export here is a plain function over strings and documents. The
Hono middleware that mounts the negotiation decision is `@zeroxsolutions/server`, which is
what keeps `hono` out of the package an SPA also loads.

## Entry points

| Import                           | Use in                  | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@zeroxsolutions/jsonapi`        | services, gateway       | `negotiateJsonApi` - the whole decision, from `Content-Type`, `Accept` and the `ext` URIs this surface supports (`supportedExtensions`), to the `JsonApiError` to reject with or `null`: 415 where `Content-Type` is the JSON:API media type carrying a parameter beyond `ext`/`profile` or an `ext` outside `supportedExtensions`; 406 where `Accept` holds JSON:API instances and every one carries such a parameter or `ext`; nothing else |
| `@zeroxsolutions/jsonapi/client` | SPA, external consumers | `deserializeDocument` (jsona), `readResource` / `readCollection` over it - the same flattening, typed off the route's own document - `readRelated` for what an `include` resolved, which no document type can name; `toRequestDocument`, the JSON:API request document a write sends, each relationship wrapped in its relationship object; and `ApiError`, the non-2xx a caller throws once a response has come back                         |

A transport mounts the decision rather than calling it: `jsonApiContentNegotiation` is the Hono adapter
over it, and it lives with the other framework wiring. `negotiateJsonApi` itself takes the surface's
namespace, because the refusal it returns is an error object the surface publishes.

```ts
// one middleware, before the routes - never a per-handler check
import { jsonApiContentNegotiation } from '@zeroxsolutions/server';

app.use('*', jsonApiContentNegotiation({ namespace: 'api' }));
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

Negotiation raises `JsonApiError` from `@zeroxsolutions/response`, so the refusal renders
through the same central `onError` as every other failure rather than a shape of its own. It names the
offending header in `source` and, in `detail`, what the surface reads or answers in - never the value the
caller sent, which teaches the caller nothing it did not already have.

The decision is the four server rules of JSON:API v1.1 and nothing more:

- **Only the JSON:API media type is judged.** A `Content-Type` naming another type, or none, and an `Accept`
  naming no JSON:API instance, are cases the standard sets no rule for, so they pass. A body the route
  cannot read is refused by the route's own body validation.
- **The body is never consulted.** A `Content-Type` with a disallowed parameter is a 415 on a request with no
  body too, because the standard's rule names the header, not the content. A runtime decides for itself
  whether a bodyless request has a `body` (workerd hands every POST a stream), so a decision keyed on it
  answers differently per runtime.
- **In `Accept`, `q` is a weight, not a parameter.** An instance weighted 0 is still unmodified, so it does
  not make the header a 406.
- **An `ext` URI outside `supportedExtensions` makes that JSON:API instance unusable** - a 415 where it
  names `Content-Type`, or one fewer usable member in `Accept`, which is a 406 where none is left.
  `supportedExtensions` is `negotiateJsonApi`'s fourth parameter: the extension URIs this surface answers
  `ext` requests for, empty by default, which refuses every `ext`.
