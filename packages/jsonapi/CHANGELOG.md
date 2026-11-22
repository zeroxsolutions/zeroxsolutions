## 0.15.2 (2026-11-22)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.15.1 (2026-11-15)

### 🚀 Features

- **jsonapi:** read a to-many include and default errorOf's clock ([67910bd](https://github.com/zeroxsolutions/zeroxsolutions/commit/67910bd))

### ❤️ Thank You

- Lương Văn Tú

## 0.15.0 (2026-11-11)

### 🚀 Features

- ⚠️ **jsonapi:** keep each resource meta on the model a client reads ([0a14f18](https://github.com/zeroxsolutions/zeroxsolutions/commit/0a14f18))

### ⚠️ Breaking Changes

- **jsonapi:** keep each resource meta on the model a client reads ([0a14f18](https://github.com/zeroxsolutions/zeroxsolutions/commit/0a14f18))
  readResource and readCollection infer from the document; a caller passing an explicit <A> passes the document type instead:
  `readResource<Game>(doc)` becomes `readResource<ResourceDocument<Game>>(doc)`, and `readCollection<Game>(doc)` becomes `readCollection<CollectionDocument<Game>>(doc)`.

### ❤️ Thank You

- luongvantuit

## 0.14.2 (2026-11-10)

### 🚀 Features

- **jsonapi:** place a refused write's error objects by their pointers ([c33c74e](https://github.com/zeroxsolutions/zeroxsolutions/commit/c33c74e))

### ❤️ Thank You

- Lương Văn Tú

## 0.14.1 (2026-11-10)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.14.0 (2026-10-23)

### 🚀 Features

- ⚠️ **jsonapi:** carry a refusal as ResponseError with its Retry-After ([b176c1f](https://github.com/zeroxsolutions/zeroxsolutions/commit/b176c1f))

### ⚠️ Breaking Changes

- **jsonapi:** carry a refusal as ResponseError with its Retry-After ([b176c1f](https://github.com/zeroxsolutions/zeroxsolutions/commit/b176c1f))
  ApiError is renamed ResponseError, with no alias left
  behind; its constructor takes retryAfterSeconds as a third argument;
  errorOf takes a clock ({ now(): Date }) as its second argument, and the
  response it reads must carry headers.
  Refs: #76

### ❤️ Thank You

- Lương Văn Tú

## 0.13.8 (2026-10-22)

### 🚀 Features

- **jsonapi:** read a refused response into an api error ([723fa9a](https://github.com/zeroxsolutions/zeroxsolutions/commit/723fa9a))

### 💅 Refactors

- **jsonapi:** name the refused-response read errorOf ([7bd0c02](https://github.com/zeroxsolutions/zeroxsolutions/commit/7bd0c02))

### ❤️ Thank You

- Lương Văn Tú

## 0.13.7 (2026-10-21)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.13.6 (2026-10-21)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.13.5 (2026-10-20)

### 🚀 Features

- **jsonapi:** read a facet's own facets where its fieldset names them ([a370c97](https://github.com/zeroxsolutions/zeroxsolutions/commit/a370c97))

### ❤️ Thank You

- Lương Văn Tú

## 0.13.4 (2026-10-19)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.13.3 (2026-10-18)

### 🚀 Features

- **jsonapi:** turn a guarded query into a finder's options ([9f5f895](https://github.com/zeroxsolutions/zeroxsolutions/commit/9f5f895))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 0.13.2 (2026-10-06)

No code changes. It depends on @zeroxsolutions/response, so its version follows response 0.14.4.

## 0.13.1 (2026-09-30)

### 🚀 Features

- **jsonapi:** build the request document a client sends ([20ca1a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/20ca1a6))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.13.0 (2026-09-29)

### 🩹 Fixes

- ⚠️ **jsonapi:** negotiate by the four json:api server rules alone ([67f4529](https://github.com/zeroxsolutions/zeroxsolutions/commit/67f4529))

### ⚠️ Breaking Changes

- **jsonapi:** negotiate by the four json:api server rules alone ([67f4529](https://github.com/zeroxsolutions/zeroxsolutions/commit/67f4529))
  negotiateJsonApi returns null for a Content-Type that
  is not the JSON:API media type (or absent), and for an Accept that holds
  no JSON:API instance. A route refuses a body it cannot read through its
  own body validation.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.12.1 (2026-09-28)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.12.0 (2026-09-28)

### 🩹 Fixes

- **jsonapi:** read every content-type parameter, q included ([07f81b9](https://github.com/zeroxsolutions/zeroxsolutions/commit/07f81b9))
- ⚠️ **jsonapi:** negotiate ext, q, wildcards and content-type per spec ([2e2ffad](https://github.com/zeroxsolutions/zeroxsolutions/commit/2e2ffad))
- **jsonapi:** read q as a weight when parsing a media type ([5403c39](https://github.com/zeroxsolutions/zeroxsolutions/commit/5403c39))

### ⚠️ Breaking Changes

- **jsonapi:** negotiate ext, q, wildcards and content-type per spec ([2e2ffad](https://github.com/zeroxsolutions/zeroxsolutions/commit/2e2ffad))
  a Content-Type wildcard or a missing Content-Type is 415; an unsupported ext is 415 or 406; a wildcard no longer hides modified JSON:API Accept members; q=0 refuses a member.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.11.3 (2026-09-27)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.11.2 (2026-09-27)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.11.1 (2026-09-18)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.11.0 (2026-09-13)

### 💅 Refactors

- ⚠️ **jsonapi:** list the names each entry publishes ([3746762](https://github.com/zeroxsolutions/zeroxsolutions/commit/3746762))

### ⚠️ Breaking Changes

- **jsonapi:** list the names each entry publishes ([3746762](https://github.com/zeroxsolutions/zeroxsolutions/commit/3746762))
  the root no longer exports `parseMediaType`,
  `isJsonApiWithDisallowedParams` or `ParsedMediaType`; `negotiateJsonApi`
  is the negotiation decision. `./client` publishes the same names as
  before, from `dist/client/index.js`.

### ❤️ Thank You

- Claude Sonnet 5
- Lương Văn Tú

## 0.10.4 (2026-09-13)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.10.3 (2026-09-13)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.10.2 (2026-09-13)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.11.2

## 0.10.1 (2026-09-07)

Version bump only, to take the repackaged `@zeroxsolutions/response`.

## 0.10.0 (2026-09-07)

### 🚀 Features

- ⚠️ **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))

### ⚠️ Breaking Changes

- **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))
  createErrorHandler, createValidationHook and
  jsonApiContentNegotiation take a required `namespace`; negotiateJsonApi takes it
  as a third argument. Codes these mint are now `<namespace>.<name>`.

### ❤️ Thank You

- Lương Văn Tú

## 0.9.2 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️ Breaking Changes

- **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 0.9.1 (2026-09-07)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.9.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **jsonapi:** widen negotiation, move its middleware out ([d28eb2b](https://github.com/zeroxsolutions/zeroxsolutions/commit/d28eb2b))

### ⚠️ Breaking Changes

- **jsonapi:** widen negotiation, move its middleware out ([d28eb2b](https://github.com/zeroxsolutions/zeroxsolutions/commit/d28eb2b))
  jsonApiContentNegotiation is no longer exported here; it is
  @zeroxsolutions/server. negotiateJsonApi answers 415 for any
  Content-Type that is not the JSON:API media type, and 406 for an Accept naming
  no range this surface answers, an empty one included - headers that previously
  passed. Its errors now carry `detail` and `source`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.8.4 (2026-09-03)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.7.3

## 0.8.3 (2026-09-03)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.7.2

## 0.8.2 (2026-09-03)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.7.1

## 0.8.1 (2026-09-02)

### 🚀 Features

- **jsonapi:** read the related model an include resolved ([6faf408](https://github.com/zeroxsolutions/zeroxsolutions/commit/6faf408))

### ❤️ Thank You

- Lương Văn Tú

## 0.8.0 (2026-09-02)

### 🚀 Features

- **jsonapi:** carry a failed response as ApiError on the client half ([71e9554](https://github.com/zeroxsolutions/zeroxsolutions/commit/71e9554))

### 🩹 Fixes

- ⚠️ **jsonapi:** shape the collection model on the document, not the other spelling ([4ae8d26](https://github.com/zeroxsolutions/zeroxsolutions/commit/4ae8d26))
- **jsonapi:** add the reader source the previous commit left untracked ([7399114](https://github.com/zeroxsolutions/zeroxsolutions/commit/7399114))

### ⚠️ Breaking Changes

- **jsonapi:** shape the collection model on the document, not the other spelling ([4ae8d26](https://github.com/zeroxsolutions/zeroxsolutions/commit/4ae8d26))
  `Collection.items` is `Collection.data`, and `Collection.total`
  is gone - read `meta` for it.

### ❤️ Thank You

- Lương Văn Tú

## 0.7.9 (2026-09-02)

### 🚀 Features

- **jsonapi:** read a document into a model typed off the route ([02d2205](https://github.com/zeroxsolutions/zeroxsolutions/commit/02d2205))

### ❤️ Thank You

- Lương Văn Tú

## 0.7.8 (2026-09-02)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.7.0

## 0.7.7 (2026-09-02)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.6.1

## 0.7.6 (2026-09-02)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.6.0

## 0.7.5 (2026-09-02)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.5.0

## 0.7.4 (2026-08-31)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.4.0

## 0.7.3 (2026-08-31)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.3.0

## 0.7.2 (2026-08-29)

### 💅 Refactors

- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.2.2

### ❤️ Thank You

- Lương Văn Tú

## 0.7.1 (2026-08-28)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.2.1

## 0.6.0 (2026-08-16)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.5.0 (2026-08-15)

### 🚀 Features

- **jsonapi:** let the query guard raise a plain typed error ([3d2084d](https://github.com/zeroxsolutions/zeroxsolutions/commit/3d2084d))

### ❤️ Thank You

- Claude Opus 5
- Lương Văn Tú

## 0.4.1 (2026-08-15)

### 🚀 Features

- **jsonapi:** compose a serialized document, not just validate one ([2135153](https://github.com/zeroxsolutions/zeroxsolutions/commit/2135153))

### ❤️ Thank You

- Claude Opus 5
- Lương Văn Tú

## 0.4.0 (2026-08-14)

### 🚀 Features

- ⚠️ **jsonapi:** bind the permit-list to a row and an operator vocabulary, and pipe the schema through it ([5f824d0](https://github.com/zeroxsolutions/zeroxsolutions/commit/5f824d0))
- **jsonapi:** declare a list endpoint's query parameters from its permit-list ([bb3c3c8](https://github.com/zeroxsolutions/zeroxsolutions/commit/bb3c3c8))

### ⚠️ Breaking Changes

- **jsonapi:** bind the permit-list to a row and an operator vocabulary, and pipe the schema through it ([5f824d0](https://github.com/zeroxsolutions/zeroxsolutions/commit/5f824d0))
  `jsonApiQuerySchema` now returns a piped schema whose output is
  `GuardedJsonApiQuery`, not the raw query map. Unreleased, so no consumer is affected.
  The two type-level checks are pinned by `@ts-expect-error` in a spec, watched failing
  first: unbinding the generics turns both directives into "unused", which is the whole
  failure mode a type test has.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.3.1 (2026-08-08)

### 🩹 Fixes

- **jsonapi:** state that an included resource needs its own serializer built from the query ([803aa30](https://github.com/zeroxsolutions/zeroxsolutions/commit/803aa30))
- **db:** declare the query types once, in the package that owns the wire ([1c3498c](https://github.com/zeroxsolutions/zeroxsolutions/commit/1c3498c))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 0.3.0 (2026-08-08)

### 🚀 Features

- ⚠️ **jsonapi:** shape the document by the query, and close the escape hatch ([79da0f2](https://github.com/zeroxsolutions/zeroxsolutions/commit/79da0f2))

### ⚠️ Breaking Changes

- **jsonapi:** shape the document by the query, and close the escape hatch ([79da0f2](https://github.com/zeroxsolutions/zeroxsolutions/commit/79da0f2))
  `customFamilies` removed from `JsonApiQuerySpec`, its
  argument removed from `unprocessableQueryParams`, and `isCustomFamilyBase` no
  longer exported. No declaration can accept a parameter outside the families
  the wire standard defines.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 0.2.0 (2026-08-06)

### 🚀 Features

- ⚠️ **jsonapi:** bind the list query to a permit-list and parse the filter tree ([2c212b0](https://github.com/zeroxsolutions/zeroxsolutions/commit/2c212b0))
- **jsonapi:** screen query parameters against the standard's grammar ([e7bd26c](https://github.com/zeroxsolutions/zeroxsolutions/commit/e7bd26c))
- **jsonapi:** refuse a query the endpoint did not permit ([1dd1df6](https://github.com/zeroxsolutions/zeroxsolutions/commit/1dd1df6))

### ⚠️ Breaking Changes

- **jsonapi:** bind the list query to a permit-list and parse the filter tree ([2c212b0](https://github.com/zeroxsolutions/zeroxsolutions/commit/2c212b0))
  `parseJsonApiQuery` and `parseFilter` are removed;
  `filterable` entries are `{ operators, type }` rather than a bare operator
  list; `filter` is a bracketed family, not a JSON-encoded array; queries
  that previously passed unnoticed now receive 400.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 0.1.1 (2026-07-15)

### 🚀 Features

- **jsonapi:** allow typing the compound-document included array ([f1faa07](https://github.com/zeroxsolutions/zeroxsolutions/commit/f1faa07))

### ❤️ Thank You

- Claude Opus 4.8
- Lương Văn Tú

## 0.1.0 (2026-07-08)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.0.4 (2026-07-06)

### 🚀 Features

- **jsonapi:** add a server error handler + error response to /server ([18eedc2](https://github.com/zeroxsolutions/zeroxsolutions/commit/18eedc2))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú

## 0.0.3 (2026-07-05)

This was a version bump only for @zeroxsolutions/jsonapi to align it with other projects, there were no code changes.

## 0.0.2 (2026-07-05)

### 🚀 Features

- **jsonapi:** extract framework-neutral negotiateJsonApi() from the Hono middleware ([e88d8ea](https://github.com/zeroxsolutions/zeroxsolutions/commit/e88d8ea))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú

## 0.0.1 (2026-07-05)

### 🚀 Features

- ⚠️ add JSON:API v1.1 toolkit and routing lib, dissolve common ([53545a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/53545a6))

### ⚠️ Breaking Changes

- add JSON:API v1.1 toolkit and routing lib, dissolve common ([53545a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/53545a6))
  @zeroxsolutions/common is removed. Its error/response
  schemas move to @zeroxsolutions/jsonapi; its path/is-match helpers move to
  @zeroxsolutions/routing.

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú
