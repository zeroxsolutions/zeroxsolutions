# The house packages answer JSON:API 1.1 as written

Measured at zeroxsolutions `0e52cbb`, where the published packages are `query` 0.6.0, `response` 0.13.0,
`server` 0.3.5, `jsonapi` 0.11.3 and `db` 9.1.0. Every finding below was probed against those npm tarballs.
The standard is the JSON:API 1.1 text at jsonapi.org/format/1.1 and its Recommendations page. A MUST
there is binding here. A SHOULD is followed unless this spec states why not, and no finding below
relies on such an exception.

## Why

Our products expose JSON:API through these packages, and a client reads JSON:API from the standard, not
from our code. Wherever the packages accept what the standard refuses, answer what it forbids, or spell a
thing its own way, a client written against the standard misreads us without any error. For example,
`page[number]=2` returns page 1, `?sort=zzz` answers 500, and a primary resource appears twice in the
compound document. Twenty-four places break the text. One more (H1) breaks the reading this house takes
where the text leaves the choice to the server. All twenty-five are fixed together, because the gundam
skills will be rewritten to teach exactly what these packages do.

## The rule the packages enforce

A query name, a document member and an HTTP answer are each either what JSON:API 1.1 defines or refused.
Where the standard leaves a choice to the server, this house takes the Recommendations and states them:

- **Filter names.** A `filter[...]` name is an attribute, or a dotted path into one, of the resource the
  collection holds. A relationship is filtered by its id only: `filter[<relationship>]=<id>[,<id>...]`
  (Recommendations, Filtering). A question about a related resource's field is sent to that resource's own
  collection, with `include`.
- **Filter grammar.** `filter[<name>]=<v>[,<v>...]` is the shorthand: one value is `equals`, and a comma
  list is `in`. Every other condition takes the long form, labelled conditions and groups
  (`filter[<label>][condition][path|operator|value|memberOf]` and `[group][conjunction|memberOf]`). The
  long form is a server-defined strategy, which the standard allows. Nothing else parses.
- **Pagination.** Pagination uses `page[offset]` and `page[limit]` and nothing else in the `page` family.

## Query (`@zeroxsolutions/query`)

**Q1. The page family and a bare filter refuse what they cannot read.**
- *Implementation-Specific Query Parameters:* "If a server encounters a query parameter that ... the
  server does not know how to process it as a query parameter from this specification, it MUST return
  400 Bad Request."
- `bracket-params.ts:108` lets any `page[...]` or `filter[...]` name through, `query-parser.ts:23-29` reads
  two of them, and `bracket-params.ts:60` skips a bare `filter`.
- Change: in the `page` family, only `page[offset]` and `page[limit]` pass. `page=2`, `page[number]`,
  `page[offset][x]` and a bare `filter` are each refused with `QueryNotPermitted` naming that parameter.
- `page[offset]` and `page[limit]` must be decimal integers. Any other text is refused, and no longer
  falls back to the default. A limit above `maxLimit` is still clamped: that is the server's page
  strategy, and the `meta.page` the document returns states the limit it used.

**Q2. A malformed fieldset key is refused.**
- Under the same MUST, `bracket-params.ts:109` admits any `fields[...]` name, while `query-parser.ts:44,55`
  reads only `fields[TYPE]`.
- Change: `fields[]` and `fields[a][b]` are refused. The name check tests the `fields[TYPE]` pattern
  itself.

**Q3. `include` and `sort` on an endpoint that supports neither are refused, empty or not.**
- *Inclusion of Related Resources:* "If an endpoint does not support the include parameter, it MUST
  respond with 400 Bad Request to any requests that include it."
- *Sorting:* "If the server does not support sorting as specified in the query parameter sort, it MUST
  return 400 Bad Request."
- Change: when `permits.include` is empty, any `include` key is refused. When `permits.sortable` is empty,
  any `sort` key is refused. `include=` on an endpoint that supports include stays `[]`, meaning a compound
  document with an empty `included`.

**Q4. A comma list in the shorthand is `in`.**
- *Recommendations, Filtering:* "Multiple filter values can be combined in a comma-separated list. For
  example: `GET /comments?filter[post]=1,2`."
- Change, parser: `filter[<name>]=a,b` reads as `in [a, b]` and `filter[<name>]=a` as `equals a`. A comma
  list on a name that does not grant `in` is refused.
- Change, renderer: a root `in` whose items contain no comma is written `filter[<name>]=a,b`. A root
  `equals` or `in` whose value contains a comma is written in the long form, so the shorthand never
  carries a literal comma. The two-equals-on-one-name fallback to the long form stays.

**Q5. Pagination links repeat the request.**
- *Pagination:* the links address "the first/last/prev/next page of data", so each one is the request it
  answers with only the page changed.
- `collection-links.ts:56` renders the guarded query. The guarded query has already dropped the computed
  field names (`guard-query.ts:116`), and an empty `include` is not rendered (`render-query.ts:94`).
- Change: `collectionLinks` takes the query parameters the client sent and replaces only `page[offset]`
  and `page[limit]`. Every other parameter is copied as received, in the order received.

**Q6. Page arithmetic stays inside the collection.**
- `collection-links.ts:32` sets `prev` to `offset - limit` even past the end. `collection-links.ts:54`
  writes `page[limit]=<total>` when the request carried no limit, and `page[limit]=0` when the total is 0.
  The parser reads that back as 1.
- Change: `prev` is `min(offset - limit, last)`, and is null at offset 0. A link carries `page[limit]` only
  where the request did.

**H1. A relationship filter is declared from the resource, and nothing else can be.**
- `permitsFor` reads attribute paths only. A relationship-id filter is therefore written by hand as a
  string key, and so is any other name (`'ratePlans.refundable'` passes).
- Change: `permitsFor(schema, { resource })` also offers `.relationship(name, operators)`. `name` is typed
  as a key of `resource.relationships`, the operators are limited to `equals` and `in`, and the value is
  an id string.
- `CollectionQueryPermits.filterable` becomes the output type of these helpers. A filterable object
  literal typed by hand no longer satisfies `collectionQuerySchema`'s `P`: the key must come from a
  `permitsFor` entry, which is branded.

## Document (`@zeroxsolutions/response`)

**R1. A primary resource never repeats in `included`.**
- *Compound Documents:* "A compound document MUST NOT include more than one resource object for each type
  and id pair."
- `serialize.ts:115-152` passes the included set through without comparing it to `data`.
- Change: every included object whose `type` and `id` pair is already in `data` is dropped.

**R2. Every id is a string.**
- *Identification:* "The values of the id, type, and lid members MUST be strings."
- `resource.ts:140` and `serialize.ts:81` emit the row's `id` as it is. `document-load.ts:22-25` drops a
  non-string related id silently, so a numeric foreign key becomes `data: null`.
- Change: `Row['id']` is typed `string`. Serializing a row, embedded or loaded, whose id is not a string
  throws `TypeError` naming the resource type. Ids are branded strings (`declaring-an-entity-id`), so a
  number here is a defect to surface, not to coerce.

**R3. The field namespace is enforced at declaration.**
- *Fields:* "a resource can not have an attribute and relationship with the same name, nor can it have an
  attribute or relationship named type or id."
- `resource.ts:94-105` checks nothing.
- Change: `jsonApiResource` throws at declaration when an attribute or a relationship is named `type` or
  `id`, or when an attribute and a relationship share a name. The type parameters reject the same cases,
  so a declaration that would throw does not compile.

**R4. Member names and type values follow the member-name rules.**
- *Member Names:* the allowed characters, and "The following characters MUST NOT be used", which includes
  U+002E PERIOD.
- *Identification:* "The values of type members MUST adhere to the same constraints as member names."
- Change: `jsonApiResource` tests the `type`, each attribute key at every depth of an object schema, and
  each relationship key against those rules, and throws on the first breach.

**R5. An error object carries at least one member.**
- *Error Objects:* the object "MUST contain at least one of: id, links, status, code, title, detail,
  source, meta".
- `errors/error-document.ts:19-30` is `.partial()`.
- Change: `errorObjectSchema` refines to at least one member, and `toErrorDocument([{}])` throws.

**R6. A foreign key is a relationship, not an attribute.**
- *Attributes:* "Keys that reference related resources (e.g. author_id) SHOULD NOT appear as attributes.
  Instead, relationships SHOULD be used."
- Change: `jsonApiResource` throws at declaration on an attribute named `<relationship>Id` or
  `<relationship>_id` for one of its own relationships.
- A foreign key with no relationship declared cannot be detected. The gundam skill states the rule, and
  the travel adoption audits for it.

**R7. The document schemas read exactly the standard's top level and members.**
- *Top Level:* "The members data and errors MUST NOT coexist in the same document."
- `document.ts:92-111` and `error-document.ts:39-44` accept `{ data, errors }`. `document.ts:61` requires
  `attributes`, which is a MAY. `primitives.ts:62-65` drops `jsonapi.ext` and `jsonapi.profile`. The links
  schemas drop `describedby` (`document.ts:95,108`). Relationship links carry no pagination
  (`relationship.ts:100`).
- Change:
  - A data document schema refuses `errors`, and an error document schema refuses `data`.
  - `attributes` is optional.
  - `jsonapi` accepts `ext` and `profile`.
  - Top-level links accept `describedby`.
  - Relationship links accept `first`, `last`, `prev` and `next`.

**R8. `self` repeats the request.**
- The standard's `self` note says the link "must contain the query parameters provided by the client".
- Q5 builds every link, `self` included, from the parameters received, so this finding is closed by Q5
  and Q6. It keeps its own spec case: with total 0 and no limit, `self` carries no `page[limit]=0`.

**R9. A created resource answers with its location.**
- *Creating Resources, 201 Created:* "The response SHOULD include a Location header identifying the
  location of the newly created resource."
- No helper exists, and travel's 201 routes set none.
- Change: `response` exports `createdResponse(c, document, location)`, which answers 201 with that
  document and `Location: <location>`.
- This is S10 in the audit. It lives in `response` because the document is what it sends.

## HTTP (`@zeroxsolutions/jsonapi` negotiation, `@zeroxsolutions/server`)

**S1. A quality value is a weight, not a media type parameter.**
- *Server Responsibilities:* servers "MUST ignore instances of that media type which are modified by a
  media type parameter other than ext or profile".
- `jsonapi/src/lib/negotiation/media-type.ts:16-18` reads `q` as such a parameter, so
  `application/vnd.api+json;q=0.9` answers 406.
- Change: parameters end at `q`, as in RFC 9110 12.4.2. `q=0` makes that member not acceptable.

**S2. An unsupported extension answers 415 or 406.**
- *Server Responsibilities:* "...parameter contains an unsupported extension URI, the server MUST respond
  with a 415". "If every instance ... is modified by the ext parameter and each contains at least one
  unsupported extension URI, the server MUST also respond with a 406".
- `media-type.ts:4` and `negotiate.ts:33,45` never read the value of `ext`.
- Change: the negotiator takes a supported-extension set, empty by default. An `ext` URI outside it makes
  a Content-Type 415 and makes that Accept member unacceptable.

**S3. A refused query answers 400 with `source.parameter`, from the library.**
- *Implementation-Specific Query Parameters:* "it MUST return 400 Bad Request". *Error Objects:*
  "parameter: a string indicating which URI query parameter caused the error."
- `server/src/error-handler.ts:69-90` has no step for `QueryNotPermitted`, so it falls to 500. Every travel
  error map adds 400 but no `source`.
- Change: `createErrorHandler` claims `QueryNotPermitted` itself. It answers 400 with `code`
  `<namespace>.query_not_permitted`, `detail` taken from the error, and `source: { parameter }`. A consumer
  error map no longer lists it, and one that still does is ignored for that error.

**S4. Only a JSON:API body is labelled JSON:API, and an unmatched route answers an error document.**
- *Fetching, Other Responses:* "A server MUST prepare responses ... in accordance with HTTP semantics."
- `server/src/content-negotiation.ts:25` stamps every response. That includes a text body, a 204, and
  Hono's plain-text 404.
- Change: the header is set only on a response that has a body and no Content-Type of its own.
  `server` exports `jsonApiNotFound(namespace)`, a `notFound` handler that answers 404 with an error
  document, and the composition helper installs it.

**S5. A 401 names its challenge.**
- RFC 9110 15.5.2, bound by the same *Other Responses* sentence: "The server generating a 401 response
  MUST send a WWW-Authenticate header field."
- `error-handler.ts:74-76` sets none. `error-handler.ts:88` drops the headers of an `HTTPException`'s own
  response.
- Change: `createErrorHandler` takes `authenticationChallenge`, for example `'Bearer'`, and sets it on
  every 401 from `Unauthenticated`. An `HTTPException` carrying a response keeps that response's headers.

**S6. A wildcard does not hide modified JSON:API instances.**
- *Server Responsibilities:* "If all instances of that media type are modified with a media type
  parameter other than ext or profile, servers MUST respond with a 406."
- `negotiate.ts:9` accepts `*/*` before it judges the JSON:API instances.
- Change: when an Accept header names the JSON:API media type at all, only those instances decide.

**S7. An error source points at something that exists.**
- *Error Objects:* the pointer "MUST point to a value in the request document that exists".
- `server/src/validation-hook.ts:51` falls back to the target's name, which gives `/json`.
- Change: an issue with an empty path gives pointer `""` (the whole document) for a body, and no `source`
  for query or header targets.

**S8. Content-Type is judged as a Content-Type.**
- *Content Negotiation:* "Clients and servers MUST send all JSON:API payloads using the JSON:API media
  type in the Content-Type header."
- `negotiate.ts:33` reuses the Accept rules, so `*/*` passes. `content-negotiation.ts:21` lets a body
  through with no Content-Type.
- Change: a request body needs exactly `application/vnd.api+json`, with `ext` and `profile` the only
  allowed parameters. A body without a Content-Type answers 415.

**S9. A route's query schema refuses what it does not read.**
- Under the Q1 MUST, a route whose query is a plain `z.object` drops unknown keys unseen.
- Change: the validation hook refuses, with 400 and `source.parameter`, any query key the parsed schema
  does not declare. For a `ZodObject` query target it reads the keys from the schema's shape. A house
  query schema already refuses its own unknown keys, and the hook leaves it alone.

## Release

| Package | From | To | Breaking for a consumer |
| --- | --- | --- | --- |
| `query` | 0.6.0 | 0.7.0 | Q1-Q4 refuse inputs accepted today; H1 makes hand-written `filterable` literals stop compiling; `collectionLinks` takes the received parameters |
| `response` | 0.13.0 | 0.14.0 | R2-R4, R6 throw at declaration or serialization; R7 schemas stricter |
| `jsonapi` | 0.11.3 | 0.12.0 | S1, S2, S6, S8 change negotiation answers |
| `server` | 0.3.5 | 0.4.0 | S3-S5, S7, S9 change status codes and headers; `authenticationChallenge` is a required option |

nx turns a breaking change on a 0.x package into a minor bump, which is what the table shows. `db`
depends on `query` and takes a patch. Each package is released through the scoped version, changelog and
publish subcommands.

## Testing

Each finding gets one spec case in its package that fails on the published version and passes after the
fix. The case is written from the probe the audit ran, with the same input and the same observed output.
Type-level changes (R3, H1) get `@ts-expect-error` cases, checked by the package's `typecheck` target.
The negotiation findings (S1, S2, S6, S8) run as a table over the Accept and Content-Type values the
audit probed. The gate is the whole repository cold: `lint typecheck build test` across all projects.

## What travel does after this

The travel adoption spec (spec 3) takes these releases. It then removes `QueryNotPermitted` from every
error map, installs `jsonApiNotFound`, sets `authenticationChallenge`, answers 201 through
`createdResponse`, and re-declares every permit through `permitsFor`. That last step is the audit of
every filter, sort, field and include name against the published document, and every name that fails it
is fixed there.
