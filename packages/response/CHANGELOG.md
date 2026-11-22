## 0.14.10 (2026-11-22)

### 🚀 Features

- **response:** build a collection document on the resource ([28565f2](https://github.com/zeroxsolutions/zeroxsolutions/commit/28565f2))

### 🩹 Fixes

- **response:** let a builder step called again replace its value ([0050f53](https://github.com/zeroxsolutions/zeroxsolutions/commit/0050f53))

### ❤️ Thank You

- Lương Văn Tú

## 0.14.9 (2026-11-11)

### 🚀 Features

- **response:** carry a declared meta on each resource object ([3b8722a](https://github.com/zeroxsolutions/zeroxsolutions/commit/3b8722a))

### ❤️ Thank You

- luongvantuit

## 0.14.8 (2026-11-10)

### 🚀 Features

- **response:** let an error map entry name the fields its line logs ([1d44f11](https://github.com/zeroxsolutions/zeroxsolutions/commit/1d44f11))
- **response:** type a linkage and a request by the id it points at ([3a2a169](https://github.com/zeroxsolutions/zeroxsolutions/commit/3a2a169))

### ❤️ Thank You

- luongvantuit

## 0.14.7 (2026-10-21)

### 🚀 Features

- **response:** let an upstream answer state its own source ([fdc8078](https://github.com/zeroxsolutions/zeroxsolutions/commit/fdc8078))

### ❤️ Thank You

- Lương Văn Tú

## 0.14.6 (2026-10-21)

### 🚀 Features

- **response:** type a resource's data.id through a declared id schema ([3dd4f2c](https://github.com/zeroxsolutions/zeroxsolutions/commit/3dd4f2c))

### ❤️ Thank You

- luongvantuit

## 0.14.5 (2026-10-19)

### 🚀 Features

- **response:** hold every error answer to the codes a transport publishes ([0824f8e](https://github.com/zeroxsolutions/zeroxsolutions/commit/0824f8e))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 0.14.4 (2026-10-06)

### 🩹 Fixes

- **response:** publish the link and error document as components ([645a8a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/645a8a6))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 0.14.3 (2026-09-30)

### 🚀 Features

- **response:** declare a write's request document off its resource ([3eea112](https://github.com/zeroxsolutions/zeroxsolutions/commit/3eea112))

### 🩹 Fixes

- **response:** refuse an update that names an attribute with a default ([4e9ee0a](https://github.com/zeroxsolutions/zeroxsolutions/commit/4e9ee0a))
- **response:** accept the request members JSON:API defines ([35e8395](https://github.com/zeroxsolutions/zeroxsolutions/commit/35e8395))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.14.2 (2026-09-29)

### 🩹 Fixes

- **response:** permit the fields of every declaration a type is reached by ([2ac6992](https://github.com/zeroxsolutions/zeroxsolutions/commit/2ac6992))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.14.1 (2026-09-28)

### 🚀 Features

- **response:** type a serialized collection by the members it was handed ([5f1a2f5](https://github.com/zeroxsolutions/zeroxsolutions/commit/5f1a2f5))
- **response:** let a collection response declare its meta and links ([7286ca3](https://github.com/zeroxsolutions/zeroxsolutions/commit/7286ca3))
- **response:** ship the counted meta and offset links a collection sends ([44adb03](https://github.com/zeroxsolutions/zeroxsolutions/commit/44adb03))

### 🩹 Fixes

- **response:** refuse a serialized collection that may lack a declared member ([f2e2c4f](https://github.com/zeroxsolutions/zeroxsolutions/commit/f2e2c4f))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.14.0 (2026-09-28)

### 🚀 Features

- **response:** answer a created resource with its location ([e9c0086](https://github.com/zeroxsolutions/zeroxsolutions/commit/e9c0086))
- ⚠️ **response:** refuse a declaration the standard's field rules forbid ([30e6b77](https://github.com/zeroxsolutions/zeroxsolutions/commit/30e6b77))

### 🩹 Fixes

- ⚠️ **response:** walk a pipe's input when checking member names ([0949d22](https://github.com/zeroxsolutions/zeroxsolutions/commit/0949d22))
- **response:** match link types to their schemas ([0f7c79b](https://github.com/zeroxsolutions/zeroxsolutions/commit/0f7c79b))
- ⚠️ **response:** refuse a resource id that is not a string ([57f60ab](https://github.com/zeroxsolutions/zeroxsolutions/commit/57f60ab))
- **response:** keep a primary resource out of included ([c38859f](https://github.com/zeroxsolutions/zeroxsolutions/commit/c38859f))
- ⚠️ **response:** read only the document members the standard defines ([fc5c51a](https://github.com/zeroxsolutions/zeroxsolutions/commit/fc5c51a))
- ⚠️ **response:** refuse an error object that carries no member ([7d888ed](https://github.com/zeroxsolutions/zeroxsolutions/commit/7d888ed))

### ⚠️ Breaking Changes

- **response:** walk a pipe's input when checking member names ([0949d22](https://github.com/zeroxsolutions/zeroxsolutions/commit/0949d22))
  a nested attribute member name that breaks the
  standard's member-name rule, and sits behind a .transform() or
  .pipe(), now throws at jsonApiResource's own declaration where it
  previously passed unchecked.
- **response:** refuse a declaration the standard's field rules forbid ([30e6b77](https://github.com/zeroxsolutions/zeroxsolutions/commit/30e6b77))
  jsonApiResource throws, and fails to compile, on a field named type or id, a name shared by an attribute and a relationship, an illegal member name, or a foreign-key attribute beside its relationship.
- **response:** refuse a resource id that is not a string ([57f60ab](https://github.com/zeroxsolutions/zeroxsolutions/commit/57f60ab))
  Row['id'] is typed string, and serializing a row, embedded row or foreign key whose id is not a string throws TypeError.
- **response:** read only the document members the standard defines ([fc5c51a](https://github.com/zeroxsolutions/zeroxsolutions/commit/fc5c51a))
  a data document carrying errors, an error document carrying data, and an empty relationship object are refused.
- **response:** refuse an error object that carries no member ([7d888ed](https://github.com/zeroxsolutions/zeroxsolutions/commit/7d888ed))
  toErrorDocument throws on an empty error object.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.13.0 (2026-09-27)

### 🚀 Features

- ⚠️ **response:** type the fieldsets and include paths a document answers ([98bbb58](https://github.com/zeroxsolutions/zeroxsolutions/commit/98bbb58))
- ⚠️ **response:** keep a resource's type, attributes and relationships as literals ([738889e](https://github.com/zeroxsolutions/zeroxsolutions/commit/738889e))

### 🩹 Fixes

- ⚠️ **response:** pin an include path stopping at a wide edge ([515a3e9](https://github.com/zeroxsolutions/zeroxsolutions/commit/515a3e9))

### ⚠️ Breaking Changes

- **response:** pin an include path stopping at a wide edge ([515a3e9](https://github.com/zeroxsolutions/zeroxsolutions/commit/515a3e9))
  jsonApiResource's type parameters moved from <A, C> to
  <T, A, R, C>, so an explicit `jsonApiResource<typeof attrs, Ctx>` no
  longer compiles; remove the type arguments and let inference type it.
  The exported ResourceOptions<C> is now ResourceOptions<R>.
  BREAKING CHANGE: an explicit toOne<Ctx> or toMany<Ctx> no longer
  compiles; remove the type argument.
- **response:** type the fieldsets and include paths a document answers ([98bbb58](https://github.com/zeroxsolutions/zeroxsolutions/commit/98bbb58))
  declaredDocumentShape answers typed fieldsets and include
  paths, walks at most three relationships by default, and answers a fieldset
  only for a type a kept path reaches. DeclaredDocumentShape is removed;
  TypedDocumentShape replaces it.
- **response:** keep a resource's type, attributes and relationships as literals ([738889e](https://github.com/zeroxsolutions/zeroxsolutions/commit/738889e))
  toOne and toMany take the related resource as their first type
  parameter and infer the loader context; a call passing the context explicitly,
  toOne<Ctx>(...), no longer compiles and drops the explicit argument.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.12.2 (2026-09-27)

### 🚀 Features

- **response:** declare a refusal's Retry-After off errorResponse ([53cc8d1](https://github.com/zeroxsolutions/zeroxsolutions/commit/53cc8d1))
- **response:** add the status a refused burst answers with ([910c52d](https://github.com/zeroxsolutions/zeroxsolutions/commit/910c52d))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.12.1 (2026-09-18)

### 🚀 Features

- **response:** load a relationship from the service that holds it ([98cef38](https://github.com/zeroxsolutions/zeroxsolutions/commit/98cef38))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.12.0 (2026-09-13)

### 💅 Refactors

- ⚠️ **response:** list the names the package root publishes ([7b8a95d](https://github.com/zeroxsolutions/zeroxsolutions/commit/7b8a95d))
- ⚠️ **response:** answer mapped errors with links and meta ([b78bc08](https://github.com/zeroxsolutions/zeroxsolutions/commit/b78bc08))
- ⚠️ **response:** render every member of a JSON:API error object ([ca0c551](https://github.com/zeroxsolutions/zeroxsolutions/commit/ca0c551))

### ⚠️ Breaking Changes

- **response:** list the names the package root publishes ([7b8a95d](https://github.com/zeroxsolutions/zeroxsolutions/commit/7b8a95d))
  the root no longer exports `createSerializer`,
  `serializeResource`, `serializeCollection`, `reachableResources`,
  `resourceObjectSchema`, `resourceDocumentSchema`,
  `collectionDocumentSchema`, `relationshipSchema`, `relationshipsSchema`,
  `linkSchema`, `metaSchema`, `resourceLinksSchema`, `paginationLinksSchema`,
  `resourceIdentifierSchema`, `jsonApiObjectSchema`, `errorSourceSchema` or
  `errorObjectSchema`. Their inferred types stay listed. A resource's own
  `document`, `collectionDocument`, `serialize` and `serializeMany` declare
  and render its documents; the schema consts have no public replacement.
- **response:** answer mapped errors with links and meta ([b78bc08](https://github.com/zeroxsolutions/zeroxsolutions/commit/b78bc08))
  `ErrorMeta` is `DomainErrorAnswer`, whose `code` is
  required. `defineErrorMap` takes `DomainErrorEntry` objects, which
  `errorEntry(type, answer)` builds, in place of `[type, meta]` tuples.
  `ErrorMap<TMeta>` is `DomainErrorMap`, and `UpstreamErrorMap` takes no
  type argument. `UpstreamErrorMeta` is `UpstreamErrorAnswer`, and
  `toUpstreamError(map, document, fallback)` is
  `createUpstreamErrorTranslator(map, fallback)(document)`.
- **response:** render every member of a JSON:API error object ([ca0c551](https://github.com/zeroxsolutions/zeroxsolutions/commit/ca0c551))
  `buildErrorDocument` is `toErrorDocument`, and the
  document it renders carries `jsonapi: { version: '1.1' }`.
  `ErrorCodeMeta` is `ErrorStatus`; `ErrorRegistry` and `ErrorLike` are
  removed. An error object's `links.about` and `links.type` are link values
  rather than strings. A `JsonApiError` whose `detail` equals its `title`
  now renders that `detail`.

### ❤️ Thank You

- Claude Sonnet 5
- Lương Văn Tú

## 0.11.4 (2026-09-13)

This was a version bump only for @zeroxsolutions/response to align it with other projects, there were no code changes.

## 0.11.3 (2026-09-13)

### 🚀 Features

- **response:** publish relationship names in the declared fieldsets ([211ab15](https://github.com/zeroxsolutions/zeroxsolutions/commit/211ab15))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.11.2 (2026-09-13)

### 🩹 Fixes

- **response:** key a resource's kept serializers by the shape asked for, and bound them ([f746e8d](https://github.com/zeroxsolutions/zeroxsolutions/commit/f746e8d))
- **response,repo:** stop shipping the outputs a rename left in dist ([e64aa02](https://github.com/zeroxsolutions/zeroxsolutions/commit/e64aa02))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.11.1 (2026-09-07)

Repackaged only, no source change: the previous tarball still carried the pre-flatten `dist/http/`, `dist/jsonapi/` and `dist/lib/shared/` tree, which `tsc --build` leaves behind when a source file is renamed away. 138 entries down to 57.

## 0.11.0 (2026-09-07)

### 🚀 Features

- ⚠️ **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))

### 💅 Refactors

- ⚠️ **query,response:** drop the seams the second spelling paid for ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))

### ⚠️ Breaking Changes

- **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))
  createErrorHandler, createValidationHook and
  jsonApiContentNegotiation take a required `namespace`; negotiateJsonApi takes it
  as a third argument. Codes these mint are now `<namespace>.<name>`.
- **query,response:** drop the seams the second spelling paid for ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))
  @zeroxsolutions/query no longer exports CollectionQueryParser,
  CollectionQueryRenderer, collectionLinksWith, collectionQueryParser, parseSort,
  parseFields, parseInclude or parsePagination. collectionLinks and
  parseCollectionQuery / parseResourceQuery replace them. No in-house repo
  imported any of the eight, but the caret range would otherwise carry the
  removal into one as a patch.

### ❤️ Thank You

- Lương Văn Tú

## 0.10.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️ Breaking Changes

- **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 0.9.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **response:** key the upstream map by string, drop its builder ([d5c5e6b](https://github.com/zeroxsolutions/zeroxsolutions/commit/d5c5e6b))

### ⚠️ Breaking Changes

- **response:** key the upstream map by string, drop its builder ([d5c5e6b](https://github.com/zeroxsolutions/zeroxsolutions/commit/d5c5e6b))
  defineUpstreamErrorMap is gone from both spellings. Declare the
  map as an object literal with `satisfies UpstreamErrorMap<UpstreamErrorMeta>`;
  toUpstreamError takes it unchanged.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.8.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **response:** move the Hono handlers out, translate upstream errors ([ce60636](https://github.com/zeroxsolutions/zeroxsolutions/commit/ce60636))

### ⚠️ Breaking Changes

- **response:** move the Hono handlers out, translate upstream errors ([ce60636](https://github.com/zeroxsolutions/zeroxsolutions/commit/ce60636))
  the ./http/server and ./jsonapi/server subpaths are gone -
  createErrorHandler and createValidationHook are @zeroxsolutions/server/http
  and @zeroxsolutions/server. Both remaining subpaths resolve to
  dist/<entry> rather than dist/lib/<entry>, so a consumer reaching past the
  exports map into dist/ breaks.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.7.3 (2026-09-03)

### 🚀 Features

- **response:** let an error map name the request slot it blames ([27cc0c6](https://github.com/zeroxsolutions/zeroxsolutions/commit/27cc0c6))

### ❤️ Thank You

- Lương Văn Tú

## 0.7.2 (2026-09-03)

### 🚀 Features

- **response:** bring the link value up to the version its documents claim ([b8e3a25](https://github.com/zeroxsolutions/zeroxsolutions/commit/b8e3a25))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.7.1 (2026-09-03)

### 🚀 Features

- **response:** read a resource declaration back as a document permit-list ([2b6763a](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b6763a))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.7.0 (2026-09-02)

### 🚀 Features

- ⚠️ **response:** type /jsonapi's documents off the resource's attributes ([1dcf923](https://github.com/zeroxsolutions/zeroxsolutions/commit/1dcf923))

### ⚠️ Breaking Changes

- **response:** type /jsonapi's documents off the resource's attributes ([1dcf923](https://github.com/zeroxsolutions/zeroxsolutions/commit/1dcf923))
  `serialize` returns `ResourceDocument<A>` and `serializeMany`
  `CollectionDocument<A>` instead of `Row`, and `okResponse`/`listResponse` are
  generic in the resource's attribute schema.

### ❤️ Thank You

- Lương Văn Tú

## 0.6.1 (2026-09-02)

### 🩹 Fixes

- **response:** export the response object /jsonapi's three helpers return ([f45fd15](https://github.com/zeroxsolutions/zeroxsolutions/commit/f45fd15))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.6.0 (2026-09-02)

### 🚀 Features

- ⚠️ **response:** bring /jsonapi's server half up to /http's ([a40fed4](https://github.com/zeroxsolutions/zeroxsolutions/commit/a40fed4))

### ⚠️ Breaking Changes

- **response:** bring /jsonapi's server half up to /http's ([a40fed4](https://github.com/zeroxsolutions/zeroxsolutions/commit/a40fed4))
  /jsonapi/server's createErrorHandler now requires `category`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.5.0 (2026-09-02)

### 🚀 Features

- ⚠️ **response:** declare each JSON:API resource once ([748e006](https://github.com/zeroxsolutions/zeroxsolutions/commit/748e006))
- ⚠️ **db:** let each table declare its own id column ([eca4aca](https://github.com/zeroxsolutions/zeroxsolutions/commit/eca4aca))

### ⚠️ Breaking Changes

- **response:** declare each JSON:API resource once ([748e006](https://github.com/zeroxsolutions/zeroxsolutions/commit/748e006))
  `/jsonapi`'s `okResponse` / `listResponse` take a resource
  declaration instead of `(type, attributesSchema)`. `resourceDocument`,
  `resourceCollectionDocument`, `applyFields`, `mergeIncluded`,
  `documentResources` and `ResourceObject` are removed - the descriptor covers
  them. `/jsonapi/server` now exports only `createErrorHandler`; the serializer
  entry points moved behind the descriptor.
- **db:** let each table declare its own id column ([eca4aca](https://github.com/zeroxsolutions/zeroxsolutions/commit/eca4aca))
  `baseTable` is removed - take `idColumn` and spread
  `timestamps`. `defaultIndexedBaseColumns` is now `timestampIndexes` and
  `BaseTableShape` is `TimestampColumns`; both were named for the removed concept.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.4.0 (2026-08-31)

### 🚀 Features

- ⚠️ **response:** take the isolate's own logging category, not the library's ([3409798](https://github.com/zeroxsolutions/zeroxsolutions/commit/3409798))

### ⚠️ Breaking Changes

- **response:** take the isolate's own logging category, not the library's ([3409798](https://github.com/zeroxsolutions/zeroxsolutions/commit/3409798))
  `createErrorHandler` takes one options object and `category` is
  required - `createErrorHandler(errors)` becomes
  `createErrorHandler({ category, errors })`. Required rather than defaulted
  because a default is what made the silence invisible.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.3.0 (2026-08-31)

### 🚀 Features

- ⚠️ **response:** write the unhandled 500 through logtape, under the caller's id ([fdcb75b](https://github.com/zeroxsolutions/zeroxsolutions/commit/fdcb75b))

### ⚠️ Breaking Changes

- **response:** write the unhandled 500 through logtape, under the caller's id ([fdcb75b](https://github.com/zeroxsolutions/zeroxsolutions/commit/fdcb75b))
  `@logtape/logtape` is a new peer of `./http/server`, and the
  unhandled-500 line is silent in an isolate that never calls `configureSync`.
  It previously always reached stdout.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.2.2 (2026-08-29)

### 💅 Refactors

- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### ❤️ Thank You

- Lương Văn Tú

## 0.2.1 (2026-08-28)

### 🚀 Features

- **response:** render a rejected request in the surface's own error shape ([bdece2a](https://github.com/zeroxsolutions/zeroxsolutions/commit/bdece2a))

### 🩹 Fixes

- **response:** treat an empty projection as publishing nothing ([ffb0bb5](https://github.com/zeroxsolutions/zeroxsolutions/commit/ffb0bb5))
- **db,response:** stop advertising a root entry neither package has ([18abe7e](https://github.com/zeroxsolutions/zeroxsolutions/commit/18abe7e))

### ❤️ Thank You

- Claude Opus 5
- Lương Văn Tú

## 0.1.0 (2026-08-15)

### 🚀 Features

- **http-error:** the HTTP error contract every transport answers with ([6d94faa](https://github.com/zeroxsolutions/zeroxsolutions/commit/6d94faa))

### ❤️ Thank You

- Claude Opus 5
- Lương Văn Tú
