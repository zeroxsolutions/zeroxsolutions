# The error document: the whole JSON:API error shape, and one name per act

Measured at zeroxsolutions `561af90`, travel `4804dc0`, agent-plugins `ddbc1f5`.

## Why

`@zeroxsolutions/response` publishes the JSON:API error object's members in its schema, but the helpers
that produce one reach only part of it:

| Member   | `JsonApiError`                                   | domain map             | upstream map           | `createValidationHook`             |
| -------- | ------------------------------------------------ | ---------------------- | ---------------------- | ---------------------------------- |
| `id`     | stamped by the handler                           | stamped by the handler | stamped by the handler | none: it answers without `onError` |
| `links`  | none                                             | none                   | none                   | none                               |
| `code`   | required                                         | optional               | required               | yes                                |
| `detail` | kept in `message`, dropped when equal to `title` | `error.message`        | yes                    | yes                                |
| `source` | yes                                              | yes                    | dropped                | yes                                |
| `meta`   | none                                             | none                   | none                   | param and cookie issues only       |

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
export const errorSourceSchema = z.object({ pointer: z.string(), parameter: z.string(), header: z.string() }).partial();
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
export function createDomainErrorResolver(map: DomainErrorMap): (error: Error) => ResolvedError | undefined;
```

The resolver stays a function, outside the container. It does no I/O, holds no state and is
deterministic over a constant map, so an app imports it and passes it to `createErrorHandler` once, and a
route or handler spec runs the real one. An interface and a class would add `new`, and a method whose
`this` is lost the moment the method is passed on, and would buy no fake anyone wants.

- **`code` is required.** An answer with no code publishes a failure a client cannot switch on, beside
  every other error of the surface that has one.
- **An entry is an object, not a tuple.** A tuple typed its callbacks against `Error`, so `errorEntry`
  was the only spelling that could read the class's own members. With the object form, a leftover tuple
  fails to compile.
- **The resolver looks the class up by identity**, as today. A hit renders `status`, `code`, `title`,
  `detail: error.message`, and `links`, `source(error)` and `meta(error)` where the answer sets them.

## The upstream map

```ts
// packages/response/src/upstream-error.ts
export interface UpstreamErrorAnswer extends ErrorStatus {
  code: string;
  detail?: string;
  links?: ErrorLinks;
  meta?: (upstream: Meta | undefined) => Meta | undefined;
}

export function createUpstreamErrorTranslator(
  answers: UpstreamErrorMap,
  fallback: Omit<UpstreamErrorAnswer, 'meta'>,
): (document: ErrorDocument) => JsonApiError;
```

A function for the same reason as the resolver. The map and the fallback are constants per fronted
service, so the factory binds them once and every route imports the result. What a route spec fakes is
the service binding below it, which the container already holds.

The translator reads the document's first error:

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

`ErrorHandlerOptions` does not change.

`createErrorHandler` dispatches in this order:

1. `resolve(err, c)`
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

| Package    | Names                                                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `response` | `createSerializer`, `serializeResource`, `serializeCollection`, `reachableResources`                                                                                                                            |
| `response` | `resourceObjectSchema`, `resourceDocumentSchema`, `collectionDocumentSchema`, `relationshipSchema`, `relationshipsSchema`                                                                                       |
| `response` | `linkSchema`, `metaSchema`, `resourceLinksSchema`, `paginationLinksSchema`, `resourceIdentifierSchema`, `jsonApiObjectSchema`, `errorSourceSchema`, `errorLinksSchema`, `errorObjectSchema`, `JSON_API_VERSION` |
| `jsonapi`  | `parseMediaType`, `isJsonApiWithDisallowedParams`, `ParsedMediaType`                                                                                                                                            |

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

| Before                                          | After                                                    |
| ----------------------------------------------- | -------------------------------------------------------- |
| `ErrorCodeMeta`                                 | `ErrorStatus`                                            |
| `ErrorRegistry`                                 | removed (no consumer)                                    |
| `ErrorLike`                                     | removed (no consumer)                                    |
| `buildErrorDocument`                            | `toErrorDocument`                                        |
| `ErrorMap<TMeta>`                               | `DomainErrorMap`                                         |
| `UpstreamErrorMap<TMeta>`                       | `UpstreamErrorMap`                                       |
| `ErrorMeta<E>`                                  | `DomainErrorAnswer<E>`                                   |
| `errorEntry(type, meta)` returning a tuple      | `errorEntry(type, answer)` returning `DomainErrorEntry`  |
| `UpstreamErrorMeta`                             | `UpstreamErrorAnswer`                                    |
| `toUpstreamError(map, document, fallback)`      | `createUpstreamErrorTranslator(map, fallback)(document)` |
| the names in "What each package root publishes" | not listed by the package root                           |
| -                                               | `ErrorLinks`                                             |

The rules behind the table:

- A `to<X>` function returns an X.
- A declaration helper is a noun or `define<X>`.
- A `create<X>` factory returns the function it builds. A class with an `I` interface is kept for what
  the container resolves by token.
- An "answer" is what this surface renders for one key.
- An "entry" is a key paired with its answer, as a `Map` entry is.

Unchanged:

- `JsonApiError`, `toErrorObject`, `ErrorObject`, `ErrorDocument`, `ErrorSource`, `ResolvedError`,
  `ErrorClass`, `errorResponse`, `createDomainErrorResolver`, and `ErrorHandlerOptions` with its `resolve`.
- `BASE_ERROR_CODES`: its keys are the suffixes `createErrorHandler` mints codes from.

## Effect on a surface's wire

Nothing is removed or renamed, so no route mints a major:

- Every error document gains `jsonapi: { version: '1.1' }`.
- A 400 or 422 from the validation hook gains `id` wherever the app configures `requestId`.
- A `JsonApiError` whose `detail` equals its `title` now renders the `detail`.

## Release

- **Branch.** One branch in zeroxsolutions.
- **Commits.** `refactor(response)!`, `refactor(server)!` and `refactor(jsonapi)!`, each with a
  `BREAKING CHANGE:` footer naming what a consumer changes, so the changelog carries the migration. For
  `server` that is the validation hook now needing `createErrorHandler` on the same app.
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

A skill edit fixes why a reader went wrong, not only the line they copied. Each entry names:

- **Reading it produced.** What the old text led a reader to write.
- **Failure kind.** This decides the form of the fix:
  - a shape that came out wrong gets a recipe;
  - an element the recipe left out gets a slot in it;
  - a choice that depends on a fact gets a condition keyed to that fact;
  - one question answered by two skills keeps one answer, and the other names it.
- **Rests on.** A released version for a behaviour, or the chain of files for a claim about house code.

### `plugins/gundam/skills/composing-a-hono-app/SKILL.md`, lines 130-142 and 285-296 (what the container holds)

- **Reading it produced.**
  - The section keys the container to what the request decides: "Register what the request decides",
    and a `register` "could not have been known before the request".
  - Its own `dependencies()` example (lines 91-92) registers `ID_GENERATOR` and `CLOCK`, which are known
    before any request.
  - So the stated rule cannot say why those two belong in the container and a translator bound once per
    service does not. That gap is where this spec's question about the error translator came from.
- **Failure kind.** A choice that depends on a fact.
- **Change.**
  - The section states one condition, and "When NOT to reach for the container" names it rather than a
    second one. A value is registered when it:
    - does I/O (a database, a service binding, a queue, a model);
    - holds state (a unit of work);
    - is nondeterministic (a clock, an id generator);
    - or is decided by the request (the request id, a value read off `c.env`).
  - These are what a test replaces with a fake or pins.
  - Logic over constants (an error map, a translator, a schema, a domain rule) is imported, and its test
    runs the real thing.
- **Rests on.**
  - Cosmic Python (`cosmicpython/book`), chapter 3 at `5574eb4`, box "So Which Do We Use In This Book?":
    "Our domain model is entirely free of dependencies and side effects, so that's our functional core
    ... we use dependency injection to provide those services with stateful components".
  - Chapter 13 at `520d63a`, "Aren't Explicit Dependencies Totally Weird and Java-y?": an imported
    `email.send` becomes an explicit dependency because every test reaching it has to patch its side
    effect.
  - Chapter 4: `flask_app.py` maps `OutOfStock` and `InvalidSku` to a 400 inline, with the entrypoint
    importing them.
  - "Time and identity come from ports" in `writing-unit-tests`.

### `plugins/gundam/skills/writing-typescript/SKILL.md`, lines 336-364 (the form)

- **Reading it produced.** The table maps "Strategy, Command, Factory Method, Abstract Factory" to "a
  function or closure", and gives the class form to Adapter alone, "and the container is why". So
  "class or function" for the error resolver and translator had two answers:
  - this table said function;
  - a rule carried over from the mail and queue adapters said a house package API is an interface and
    a class.

  Neither answer was keyed to the fact that decides it, and the table's Command row contradicts the
  house's commands, which are classes.

- **Failure kind.** A choice that depends on a fact.
- **Change.** The section opens on the condition, before the table. What goes into the container is
  settled by `composing-a-hono-app`, which the section names without restating. Given that:
  - **A port the container holds** is an `I` interface, because a fake takes its place in a test.
  - **Its implementation is a class** when the container constructs it through `@injectable({ token })`,
    because the decorator attaches to a class.
  - **A value the entrypoint hands the container with `useValue`** (a binding, `systemClock`) is
    whatever satisfies the port. An object literal is fine.
  - **Outside the container, a class** is what a dispatcher finds by its constructor: a command or event
    the bus routes, or a domain error an error map keys.
  - **Everything else** a caller calls or passes takes the form the table gives. The Command row names
    the deferred call a caller holds, not the bus command.
- **Rests on.**
  - `@injectable` attaches to a class, and a concrete self-registers under its token.
  - `packages/cosmic/src/lib/clock.ts:7` exports `systemClock: IClock` as an object literal, and every
    travel `dependencies()` registers it with `useValue`.
  - `packages/cosmic/src/lib/message-bus.ts:43` finds a handler by `command.constructor`.
  - `defineErrorMap` keys its map by constructor.
  - Cosmic Python chapter 13 at `520d63a`, "Two types of dependencies": the injected UoW is an abstract
    base class, and `send_mail` and `publish` are plain `Callable`s. Injection does not make a dependency
    a class.

### `plugins/gundam/skills/calling-another-service/SKILL.md`, lines 72-145

- **Reading it produced.** The only translation path shown is `toUpstreamError`, which keeps nothing of
  the upstream error but its code, and the section never says how a caller keeps a member it acts on.
  The trip gateway needed `days` and wrote `JsonApiErrorWithMeta`, `toTripUpstreamError` and
  `resolveApiError` around the helper.
- **Failure kind.** An element the recipe left out.
- **Change.** The recipe gains the `meta` slot:
  - Answers `satisfies UpstreamErrorAnswer`, and the map `satisfies UpstreamErrorMap`.
  - One `createUpstreamErrorTranslator(<MAP>, <FALLBACK>)` per map-and-fallback pair, beside the map.
  - The route throws `translate<Service>UpstreamError(body)`.
  - The `meta` callback parses what the upstream promises and returns the parse's result with ids
    re-encoded, never the upstream record as received. It returns `undefined` to answer the fallback.
  - Line 140's `fields` becomes `source`, the member the upstream document carries.
- **Rests on.** `@zeroxsolutions/response` at the released version: the translator reads the first error,
  and a callback's `undefined` answers the fallback.

### `plugins/gundam/skills/composing-house-packages/SKILL.md`, line 39

- **Change.** The import names `defineErrorMap` and `createUpstreamErrorTranslator`, as the released
  package exports them.

### `plugins/gundam/skills/composing-a-hono-app/SKILL.md`, lines 330-409 (the error map)

- **Reading it produced.**
  - Line 348 ("An entry is a plain `[ErrorClass, meta]` tuple") and line 369 ("`code` optional") let a
    map carry two spellings and a code-less answer.
  - The section has no slot for the error's own data, so the trip service wrapped the resolver in
    `resolveTripError` to add `meta`.
  - The spec pattern at lines 397-400 resolves `Object.create(E.prototype)`, which holds only while no
    answer reads the error's fields.
- **Failure kind.** A shape that came out wrong.
- **Change.** The recipe, in order:
  - Every entry is `errorEntry(<Class>, { status, title, code })`, with `title` and `code` both
    required, and a `meta` callback reading the error's own data where a client acts on it.
  - Line 380 gives the dispatch order: `resolve`, the validation hook's rejection, a `JsonApiError`, then
    the status.
  - Lines 384-387 say a rejected parse reaches `onError`, because the hook throws. The hook is still
    passed to the constructor, and needs `createErrorHandler` on the same app.
  - The spec pattern checks membership with `<context>Errors.has(E)`, because a `meta` callback reading
    the class's fields (`[...error.days]`) throws on an instance that has none.
- **Rests on.**
  - `@zeroxsolutions/server` at the released version, for the hook and the dispatch order.
  - The map `defineErrorMap` returns is keyed by constructor, which is what membership reads.

### `plugins/gundam/skills/releasing-a-library/SKILL.md`, lines 121-123 and 334

- **Reading it produced.** "An entry that re-exports a hand-picked subset says the FOLDER was split
  wrong" answers what a root publishes. The rule for `src/index.ts` answers the same question: list every
  name, and stop exporting from the barrel what must not ship. With two answers, an internal helper had
  no way off the surface, so `export *` stood in `response`, `server` and `jsonapi`.
- **Failure kind.** One question answered by two skills.
- **Change.**
  - The line keeps its own artifact, the subpath: code that must not reach a consumer's load is split
    into its own folder and subpath.
  - For what a root lists, it names `starting-a-bounded-context` and stops.
- **Rests on.** `packages/response/src/index.ts` and `packages/server/src/index.ts` at `561af90`, where
  every line is an `export *`.

## Travel adoption

A travel change after the release. Several sessions change travel at once, so each row is a search to run
when the adoption starts. The counts are examples measured at `4804dc0`, not the list.

| Find                                                                                                                     | Target                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rg -n 'toUpstreamError\(' packages apps -g '*.ts'` (11 files)                                                           | One `createUpstreamErrorTranslator(<MAP>, <FALLBACK>)` per pair, exported from the `entrypoints/http/error-map.ts` holding the map. It is named `translate` plus the map's name in PascalCase with `Errors` made singular (`TRIP_UPSTREAM_ERRORS` becomes `translateTripUpstreamError`). The call site becomes `throw translateTripUpstreamError(body)`. |
| `rg -n 'JsonApiErrorWithMeta\|toTripUpstreamError\|resolveApiError\|resolveTripError' packages apps -g '*.ts'` (8 files) | Deleted. The trip service's entry gains `meta: (error) => ({ days: [...error.days] })`. The gateway's `trip.days_still_planned` answer gains a `meta` callback returning `tripDaysStillPlannedMetaSchema.safeParse(upstream)`'s data, or `undefined` when it fails.                                                                                      |
| `rg -n 'buildErrorDocument\(' packages apps -g '*.ts'` (10 files)                                                        | `toErrorDocument(`                                                                                                                                                                                                                                                                                                                                       |
| `rg -n 'Object\.create\(type\.prototype\)' packages -g '*error-map.spec.ts'` (3 files)                                   | `<map>.has(type)`                                                                                                                                                                                                                                                                                                                                        |
| `rg -n 'UpstreamErrorMeta' packages apps -g '*.ts'` (2 files)                                                            | `UpstreamErrorAnswer`, and `UpstreamErrorMap<UpstreamErrorMeta>` becomes `UpstreamErrorMap`                                                                                                                                                                                                                                                              |
| `rg -n -U 'toEqual\(\{\s*errors' packages apps -g '*.ts'` (26 sites)                                                     | The body gains `jsonapi: { version: '1.1' }`. A validation 400 or 422 also gains `id: expect.any(String)`.                                                                                                                                                                                                                                               |
| ``rg -n 'No `jsonapi` member' packages apps -g '*.ts'`` (2 sites)                                                        | The comment is deleted, since it describes the document before this release.                                                                                                                                                                                                                                                                             |
| `@zeroxsolutions/response` and `@zeroxsolutions/server` in `pnpm-workspace.yaml`                                         | The versions the release run printed                                                                                                                                                                                                                                                                                                                     |

travel#138 then carries notification's error data as `meta` callbacks on these answers.

### Repositories register themselves

Travel already puts only I/O, state, nondeterminism and request-decided values in its containers. Three
packages still construct repositories by hand: traveller, catalogue and notification. That
construction is a second place to keep in step with each repository's constructor. The unit of work's
scope also never registers `TOKENS.TRANSACTION` in traveller and catalogue, so an aggregate repository
there cannot declare the executor it runs on. This part needs nothing from the release, so it can land
first. Measured at `4804dc0`:

| Find                                                                                                                                                                                                                         | Target                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `for f in packages/*/src/lib/repositories/*-repository.ts; do rg -q '@injectable' "$f" \|\| echo "$f"; done` (8 files: catalogue 4, notification 2, traveller 2)                                                             | A read repository takes `@injectable({ token: TOKENS.<ENTITY>_REPOSITORY })` and `@inject(TOKENS.DATABASE)` on its constructor parameter. An aggregate repository takes `@injectable({ token: TOKENS.<ENTITY>_AGGREGATE_REPOSITORY })` and `@inject(TOKENS.TRANSACTION)`. |
| `rg -n 'useValue: new [A-Za-z]*Repository\(' packages -g '*.ts' -g '!*.spec.ts' -g '!*.testing.ts'` (14 sites, in the HTTP `dependencies.ts` of all three and in notification's `intake`, `delivery` and `abandonment` apps) | The line is deleted. The entrypoint imports `lib/repositories/index.js` for its evaluation alone, as `packages/trip/src/entrypoints/http/middlewares/dependencies.ts` does. The unit of work's scope registers `TOKENS.TRANSACTION` with the `tx`.                        |
| `rg -n 'TRANSACTION:' packages/*/src/lib/constants/tokens.ts` (absent in traveller and catalogue)                                                                                                                            | `TRANSACTION: '<context>.transaction' as InjectionToken<Executor<typeof schema>>`                                                                                                                                                                                         |

Three things to hold during the move:

- **No `sideEffects` field.** None of the three packages declares one, and none may: the
  evaluation-only import is what registers the classes, and a bundler told the package has no side
  effects drops it.
- **Fixtures keep their `new`.** A `*.testing.ts` fixture that constructs repositories
  (`packages/notification/src/lib/handlers/handlers.testing.ts`) is the test's own composition root.
- **The e2e suites are the check.** A class that loses its decorator still passes its own spec and is
  absent at resolve. So the check is `catalogue-service-e2e`, `traveller-service-e2e`,
  `notification-service-e2e` and the three notification consumer e2e suites, each run against the
  bundle.

## Tests

- **`response`**
  - The error document schema accepts a link object under `links.about` and `links.type`, and a top-level
    `meta`, `links` and `jsonapi`.
  - `toErrorObject` renders each of `detail`, `source`, `links` and `meta` when set and omits it when
    not. A detail equal to the title renders.
  - `toErrorDocument` carries `jsonapi.version` `1.1` and throws on an empty array.
  - The resolver `createDomainErrorResolver` builds renders an answer's `links`, `source` and `meta`. It
    answers `undefined` for an unmapped class and for a subclass of a mapped one.
  - The translator `createUpstreamErrorTranslator` builds:
    - a mapped code;
    - an unmapped code and a missing code;
    - an answer with no callback dropping an upstream `meta`;
    - a callback's record rendering;
    - a callback's `undefined` answering the fallback.
- **`server`**
  - The handler asks `resolve` before the validation hook's rejection and a `JsonApiError`.
  - A validation hook rejection renders through the handler with `id` stamped, the JSON:API content
    type, and no log line.
  - The validation hook spec mounts `createErrorHandler` and asserts the same error objects and
    statuses. The `id` is asserted once, in the handler spec.
