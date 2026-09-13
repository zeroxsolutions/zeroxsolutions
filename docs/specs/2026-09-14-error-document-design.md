# The error document: the whole JSON:API error shape, and one name per act

Measured at zeroxsolutions `561af90`, travel `4804dc0`, agent-plugins `ddbc1f5`.

## Why

`@zeroxsolutions/response` publishes the JSON:API error object's members in its schema, but the helpers
that produce one reach only part of it:

| Member | `JsonApiError` | domain map | upstream map | `createValidationHook` |
| --- | --- | --- | --- | --- |
| `id` | stamped by the handler | stamped by the handler | stamped by the handler | none: it answers without `onError` |
| `links` | none | none | none | none |
| `code` | required | optional | required | yes |
| `detail` | kept in `message`, dropped when equal to `title` | `error.message` | yes | yes |
| `source` | yes | yes | dropped | yes |
| `meta` | none | none | none | param and cookie issues only |

The error document carries `errors` alone, where a success document carries `jsonapi.version`, and
`errorObjectSchema` re-spells `links` as two strings beside the `linkSchema` and `metaSchema` that
`primitives.ts` already publishes.

Travel needed `meta` twice and wrote it by hand both times: `resolveTripError` in
`packages/trip/src/entrypoints/http/error-map.ts`, and `JsonApiErrorWithMeta`, `toTripUpstreamError` and
`resolveApiError` in `packages/api/src/entrypoints/http/error-map.ts`. travel#138 needs it a third time.

The names do not follow one rule either. `toErrorObject` returns an `ErrorObject`, but `toUpstreamError`
returns this surface's error, not an upstream one; `buildErrorDocument` does what `toErrorObject` does
under a second verb; and `ErrorMeta` would gain a member named `meta`.

Each package root re-exports with `export *`, so a helper that only a sibling module imports is public
too, and nothing at the boundary says which leaving name is a value.

This is one breaking release of `response`, `server` and `jsonapi`. Only travel consumes the current line:
classify pins `response` `0.7.3` and `jsonapi` `0.8.4`, and affitrack pins `response` `0.2.2`, all exact.

## The wire document

```ts
// packages/response/src/errors/error-document.ts
export const errorSourceSchema = z
  .object({ pointer: z.string(), parameter: z.string(), header: z.string() })
  .partial();
export type ErrorSource = z.infer<typeof errorSourceSchema>;

export const errorLinksSchema = z.object({ about: linkSchema, type: linkSchema }).partial();
export type ErrorLinks = z.infer<typeof errorLinksSchema>;

export const errorObjectSchema = z
  .object({
    id: z.string(),
    links: errorLinksSchema,
    status: z.string(),
    code: z.string(),
    title: z.string(),
    detail: z.string(),
    source: errorSourceSchema,
    meta: metaSchema,
  })
  .partial();
export type ErrorObject = z.infer<typeof errorObjectSchema>;

export const errorDocumentSchema = z.object({
  errors: z.array(errorObjectSchema).min(1),
  meta: metaSchema.optional(),
  links: z.object({ self: linkSchema, describedby: linkSchema }).partial().optional(),
  jsonapi: jsonApiObjectSchema.optional(),
});
export type ErrorDocument = z.infer<typeof errorDocumentSchema>;
```

The top-level `meta` and `links` have no producer. They are in the schema so that `errorResponse`
publishes the whole document and a client parsing another server's document keeps them.

`JSON_API_VERSION` moves out of `serialize.ts` into `media-type.ts`, because both document kinds now
stamp it. No consumer imports it, so the package root does not list it.

```ts
// packages/response/src/errors/to-error-document.ts (was build-error-document.ts)
export function toErrorObject(error: JsonApiError): ErrorObject;
export function toErrorDocument(errors: ErrorObject | JsonApiError | (ErrorObject | JsonApiError)[]): ErrorDocument;
```

`toErrorObject` renders `detail`, `source`, `links` and `meta` from the fields of the same name, each
only when set. `toErrorDocument` renders `{ errors, jsonapi: { version: JSON_API_VERSION } }` and still
throws on an empty array.

## The throwable

```ts
// packages/response/src/errors/error-registry.ts
export interface ErrorStatus {
  status: number;
  title: string;
}
```

`BASE_ERROR_CODES` keeps its entries and checks them with `satisfies Record<string, ErrorStatus>`.

```ts
// packages/response/src/errors/jsonapi-error.ts
export interface JsonApiErrorInit extends ErrorStatus {
  code: string;
  detail?: string;
  source?: ErrorSource;
  links?: ErrorLinks;
  meta?: Meta;
}

export class JsonApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly code: string;
  readonly detail?: string;
  readonly source?: ErrorSource;
  readonly links?: ErrorLinks;
  readonly meta?: Meta;
  constructor(init: JsonApiErrorInit);
}
```

`message` stays `detail ?? title`, so a log line naming the error reads the same as before. `detail` is
a field of its own, so a detail equal to the title now renders instead of being dropped.

No producer sets `id`: the handler stamps the request id, so an error object carries the id the request's
log lines carry.

## The domain map

```ts
// packages/response/src/error-map.ts - ErrorClass unchanged beside these
export type DomainErrorMap = ReadonlyMap<ErrorClass, DomainErrorAnswer>;
export type UpstreamErrorMap = Readonly<Record<string, UpstreamErrorAnswer>>;
```

```ts
// packages/response/src/domain-error-resolver.ts
export interface DomainErrorAnswer<E extends Error = Error> extends ErrorStatus {
  code: string;
  links?: ErrorLinks;
  source?: (error: E) => ErrorSource;
  meta?: (error: E) => Meta;
}

export interface DomainErrorEntry {
  readonly type: ErrorClass;
  readonly answer: DomainErrorAnswer;
}

export function errorEntry<E extends Error>(type: ErrorClass<E>, answer: DomainErrorAnswer<E>): DomainErrorEntry;
export function defineErrorMap(entries: Iterable<DomainErrorEntry>): DomainErrorMap;

export class DomainErrorResolver implements IErrorResolver {
  constructor(map: DomainErrorMap);
  resolve(error: Error): ResolvedError | undefined;
}
```

```ts
// packages/response/src/errors/resolved-error.ts
export interface ResolvedError {
  status: number;
  errors: ErrorObject[];
}

export interface IErrorResolver {
  resolve(error: Error): ResolvedError | undefined;
}
```

- **`code` is required.** An answer with no code publishes a failure a client cannot switch on, beside
  every other error of the surface that has one.
- **An entry is an object, not a tuple.** A tuple typed its callbacks against `Error`, so `errorEntry`
  was the only spelling that could read the class's own members. With the object form, a leftover tuple
  fails to compile.
- **`resolve` looks the class up by identity**, as today. A hit renders `status`, `code`, `title`,
  `detail: error.message`, and `links`, `source(error)` and `meta(error)` where the answer sets them.
- **The resolver takes no `Context`.** No consumer's resolve hook reads one (travel's six take the error
  alone).

## The upstream map

```ts
// packages/response/src/upstream-error.ts
export interface UpstreamErrorAnswer extends ErrorStatus {
  code: string;
  detail?: string;
  links?: ErrorLinks;
  meta?: (upstream: Meta | undefined) => Meta | undefined;
}

export class UpstreamErrorTranslator {
  constructor(answers: UpstreamErrorMap, fallback: Omit<UpstreamErrorAnswer, 'meta'>);
  translate(document: ErrorDocument): JsonApiError;
}
```

`translate` reads the document's first error:

1. No answer for its `code` (or no `code` at all): the fallback.
2. An answer with no `meta` callback: the answer. The upstream's `meta`, `source`, `detail` and `links`
   are dropped, whatever they held.
3. An answer with a `meta` callback: the callback gets the upstream error's `meta`. A record renders as
   this error's `meta`. `undefined` answers the fallback, because a mapped code missing the data its
   contract promises is an answer the gateway does not recognise.

The callback is where an upstream member survives, so it parses what the upstream promises and
re-encodes ids for this wire. Nothing is copied through by default. It returns what the parse produced,
never `upstream` as received: the schema is what keeps a member the service adds later from crossing.

Only the first error is read. A service answers several errors only for a rejected parse, and those
name the service's request shape, which this surface drops like `source`.

## The server

```ts
// packages/server/src/error-handler.ts
export interface ErrorHandlerOptions extends SurfaceVocabulary {
  category: readonly string[];
  resolver?: IErrorResolver;
  requestId?: (c: Context) => string | undefined | null;
}
```

`createErrorHandler` dispatches in this order:

1. `resolver.resolve(err)`
2. the validation hook's rejection
3. a `JsonApiError`, through `toErrorObject`
4. otherwise, by status, logged as today

Every branch renders through `toErrorDocument` and has its `id` stamped.

`createValidationHook` keeps its options and the error objects it builds, but throws them instead of
answering. They travel as an internal `RequestInvalid` error class (`status`, `errors`) that `index.ts`
does not export. The request id is only known to the handler, so a 400 or 422 answered outside
`onError` is the one error without an `id`.

The hook is still passed to the `OpenAPIHono` constructor, since without it `@hono/zod-validator`
answers its own 400. It now requires `createErrorHandler` on the same app: without the handler, hono
answers the thrown rejection with a text 500.

## What each package root publishes

These entries stop using `export *` and list every name they publish, marked `type` where it is one:

- `response`: `src/index.ts`
- `server`: `src/index.ts`
- `jsonapi`: `src/index.ts` and the `./client` entry

A name is listed when a consumer imports it or a published signature names it. A module keeps its
`export` keyword wherever a sibling module imports it, because only the entry decides what leaves.

Not listed (0 imports in travel, classify and the other packages here, and no published signature names
them):

| Package | Names |
| --- | --- |
| `response` | `createSerializer`, `serializeResource`, `serializeCollection`, `reachableResources` |
| `response` | `resourceObjectSchema`, `resourceDocumentSchema`, `collectionDocumentSchema`, `relationshipSchema`, `relationshipsSchema` |
| `response` | `linkSchema`, `metaSchema`, `resourceLinksSchema`, `paginationLinksSchema`, `resourceIdentifierSchema`, `jsonApiObjectSchema`, `errorSourceSchema`, `errorLinksSchema`, `errorObjectSchema`, `JSON_API_VERSION` |
| `jsonapi` | `parseMediaType`, `isJsonApiWithDisallowedParams`, `ParsedMediaType` |

Why each group leaves, or stays:

- **Serializer functions and schema builders leave.** They are what `jsonApiResource` is built from. A
  consumer calling one serializes or declares a document a second way, beside the resource's own
  `serialize`, `document` and `collectionDocument`.
- **Schema consts leave; their inferred types stay listed** (`Meta`, `Link`, `ResourceLinks`,
  `ErrorObject`, `ErrorSource`, `ErrorLinks`).
- **`errorDocumentSchema` stays listed.** `errorResponse` returns
  `JsonApiResponse<typeof errorDocumentSchema>`, and a consumer's declaration emit names it.
- **The two media type helpers leave.** They are `negotiateJsonApi`'s internals, and `server` calls
  `negotiateJsonApi` alone.
- **`jsonapi`'s client names stay.** Classify's web app imports them.

`jsonapi`'s `./client` entry targets `./dist/client.js`, a file that re-exports two folders,
`lib/deserialize/` and `lib/failure/`. The fix:

- Both folders move under `src/client/`.
- `src/client/index.ts` becomes the entry, at `./dist/client/index.js`.
- `src/client.ts` is deleted.
- The subpath name and its conditions do not change.

## Names

| Before | After |
| --- | --- |
| `ErrorCodeMeta` | `ErrorStatus` |
| `ErrorRegistry` | removed (no consumer) |
| `ErrorLike` | removed (no consumer) |
| `buildErrorDocument` | `toErrorDocument` |
| `ErrorMap<TMeta>` | `DomainErrorMap` |
| `UpstreamErrorMap<TMeta>` | `UpstreamErrorMap` |
| `ErrorMeta<E>` | `DomainErrorAnswer<E>` |
| `errorEntry(type, meta)` returning a tuple | `errorEntry(type, answer)` returning `DomainErrorEntry` |
| `createDomainErrorResolver(map)` | `new DomainErrorResolver(map)` |
| `UpstreamErrorMeta` | `UpstreamErrorAnswer` |
| `toUpstreamError(map, document, fallback)` | `new UpstreamErrorTranslator(map, fallback).translate(document)` |
| `ErrorHandlerOptions.resolve` | `ErrorHandlerOptions.resolver` |
| the names in "What each package root publishes" | not listed by the package root |
| - | `ErrorLinks`, `IErrorResolver` |

The rules behind the table:

- A `to<X>` function returns an X.
- A declaration helper is a noun or `define<X>`.
- A seam that runs per request is an interface and a class.
- An "answer" is what this surface renders for one key.
- An "entry" is a key paired with its answer, as a `Map` entry is.

Unchanged:

- `JsonApiError`, `toErrorObject`, `ErrorObject`, `ErrorDocument`, `ErrorSource`, `ResolvedError`,
  `ErrorClass`, `errorResponse`.
- `BASE_ERROR_CODES`: its keys are the suffixes `createErrorHandler` mints codes from.

## Effect on a surface's wire

Nothing is removed or renamed, so no route mints a major:

- Every error document gains `jsonapi: { version: '1.1' }`.
- A 400 or 422 from the validation hook gains `id` wherever the app configures `requestId`.
- A `JsonApiError` whose `detail` equals its `title` now renders the `detail`.

## Release

- **Branch.** One branch in zeroxsolutions.
- **Commits.** `refactor(response)!`, `refactor(server)!` and `refactor(jsonapi)!`, each with a
  `BREAKING CHANGE:` footer listing the names above, so the changelog carries the migration.
- **Release run.**
  - `nx release` bumps `response`, `server` and `jsonapi` for their breaking changes.
  - All three publish from that one run. `server` and `jsonapi` pin `response` exactly, and a second
    `response` copy in a consumer makes `instanceof JsonApiError` miss in the handler.
- **Versions.** Read off the run.
- **Docs in the same change.**
  - `packages/response/README.md`, sections "Errors", "A fronted service's failure" and "Exports".
    Three of their examples no longer compile or say what the code does:
    - a map entry with no `title`;
    - an upstream answer with `message`;
    - a validation hook that "names every offending member in `fields`".
  - The "Exports" section lists what the root now lists, without the document and resource-object
    schemas, the link and identifier primitives, or `createSerializer` / `serializeResource` /
    `serializeCollection`.
  - `packages/server/README.md`: the dispatch order.
  - `packages/jsonapi/README.md`, line 29: the root's row drops `parseMediaType` /
    `isJsonApiWithDisallowedParams`.

## Skills (agent-plugins)

Each change names the line that produced the defect.

### `plugins/gundam/skills/calling-another-service/SKILL.md`, lines 73-141

- **Defect.** The only translation path shown is `toUpstreamError`, and the section gives a caller no way
  to keep an upstream member it acts on. The trip gateway wrote `JsonApiErrorWithMeta`,
  `toTripUpstreamError` and `resolveApiError` by hand to keep `days`.
- **Change.**
  - Answers `satisfies UpstreamErrorAnswer`, and the map `satisfies UpstreamErrorMap`.
  - One `UpstreamErrorTranslator` per map-and-fallback pair, beside the map.
  - The route throws `<translator>.translate(body)`.
  - A paragraph on the `meta` callback: parse what the upstream promises, return the parse's result
    with ids re-encoded (never the upstream record as received), and return `undefined` to answer the
    fallback.
  - Line 140's `fields` becomes `source`.

### `plugins/gundam/skills/composing-house-packages/SKILL.md`, line 39

- **Change.** The import names `defineErrorMap` and `UpstreamErrorTranslator`.

### `plugins/gundam/skills/composing-a-hono-app/SKILL.md`

- **Defect.**
  - Line 348 ("An entry is a plain `[ErrorClass, meta]` tuple") and line 369 ("`code` optional") allowed
    two spellings and a code-less answer.
  - The section offers no `meta`, which is how `resolveTripError` came to wrap the resolver.
- **Change.**
  - Line 49 mounts `resolver: new DomainErrorResolver(<context>Errors)`.
  - Lines 339-370 spell every entry with `errorEntry` and show a `meta` callback reading the error's own
    data. The `title`/`code` paragraph says both are required.
  - Line 380 gives the dispatch order above.
  - Lines 384-387: a rejected parse now reaches `onError` because the hook throws. The hook is still
    passed to the constructor, and it needs the handler.
  - Lines 397-400: the spec pattern checks membership with `<context>Errors.has(E)`. It no longer
    resolves `Object.create(E.prototype)`, because a `meta` callback reading the class's fields
    (`[...error.days]`) throws on an instance that has none.

### `plugins/gundam/skills/releasing-a-library/SKILL.md`, lines 121-123 and 334

- **Defect.** "An entry that re-exports a hand-picked subset says the FOLDER was split wrong" contradicts
  the other rule for `src/index.ts`: list every name, and stop exporting from the barrel whatever must
  not ship. Read together, the two rules gave an internal helper no way to leave the surface, so
  `export *` stood.
- **Change.** The line governs code that must not reach a consumer's load, which is split into its own
  folder and subpath. It does not govern a root listing its names: a helper that ships inside the bundle
  but is no one's API is left off that list.

## Travel adoption

A travel change after the release. Several sessions change travel at once, so each row is a search to run
when the adoption starts. The counts are examples measured at `4804dc0`, not the list.

| Find | Target |
| --- | --- |
| `rg -n 'toUpstreamError\(' packages apps -g '*.ts'` (11 files) | One `new UpstreamErrorTranslator(<MAP>, <FALLBACK>)` per pair, exported from the `entrypoints/http/error-map.ts` holding the map. It is named for the map in camelCase with `Translator` for `Errors` (`TRIP_UPSTREAM_ERRORS` becomes `tripUpstreamTranslator`). The call site becomes `throw <translator>.translate(body)`. |
| `rg -n 'JsonApiErrorWithMeta\|toTripUpstreamError\|resolveApiError\|resolveTripError' packages apps -g '*.ts'` (8 files) | Deleted. The trip service's entry gains `meta: (error) => ({ days: [...error.days] })`. The gateway's `trip.days_still_planned` answer gains a `meta` callback returning `tripDaysStillPlannedMetaSchema.safeParse(upstream)`'s data, or `undefined` when it fails. |
| `rg -n 'createDomainErrorResolver\(' packages apps -g '*.ts'` (9 files) | `new DomainErrorResolver(<map>)` |
| `rg -n 'resolve: ' packages/*/src/entrypoints/http/app.ts` (6 files) | `resolver: new DomainErrorResolver(<map>)` |
| `rg -n 'buildErrorDocument\(' packages apps -g '*.ts'` (10 files) | `toErrorDocument(` |
| `rg -n 'Object\.create\(type\.prototype\)' packages -g '*error-map.spec.ts'` (3 files) | `<map>.has(type)` |
| `rg -n 'UpstreamErrorMeta' packages apps -g '*.ts'` (2 files) | `UpstreamErrorAnswer`, and `UpstreamErrorMap<UpstreamErrorMeta>` becomes `UpstreamErrorMap` |
| `rg -n -U 'toEqual\(\{\s*errors' packages apps -g '*.ts'` (26 sites) | The body gains `jsonapi: { version: '1.1' }`. A validation 400 or 422 also gains `id: expect.any(String)`. |
| ``rg -n 'No `jsonapi` member' packages apps -g '*.ts'`` (2 sites) | The comment is deleted, since it describes the document before this release. |
| `@zeroxsolutions/response` and `@zeroxsolutions/server` in `pnpm-workspace.yaml` | The versions the release run printed |

travel#138 then carries notification's error data as `meta` callbacks on these answers.

## Tests

- **`response`**
  - The error document schema accepts a link object under `links.about` and `links.type`, and a top-level
    `meta`, `links` and `jsonapi`.
  - `toErrorObject` renders each of `detail`, `source`, `links` and `meta` when set and omits it when
    not. A detail equal to the title renders.
  - `toErrorDocument` carries `jsonapi.version` `1.1` and throws on an empty array.
  - `DomainErrorResolver` renders an answer's `links`, `source` and `meta`. It answers `undefined` for an
    unmapped class and for a subclass of a mapped one.
  - `UpstreamErrorTranslator`:
    - a mapped code;
    - an unmapped code and a missing code;
    - an answer with no callback dropping an upstream `meta`;
    - a callback's record rendering;
    - a callback's `undefined` answering the fallback.
- **`server`**
  - The handler asks `resolver` first.
  - A validation hook rejection renders through the handler with `id` stamped, the JSON:API content
    type, and no log line.
  - The validation hook spec mounts `createErrorHandler` and asserts the same error objects and
    statuses. The `id` is asserted once, in the handler spec.
