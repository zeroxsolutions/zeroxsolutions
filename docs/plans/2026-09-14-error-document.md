# The Error Document Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship one breaking release of `@zeroxsolutions/response`, `server` and `jsonapi` that renders the whole JSON:API error object, names each act once and lists what each root publishes, then teach the gundam skills the same shapes.

**Architecture:** Five commits on one branch, each inside one package so nx attributes it to that package alone: response's wire document, response's maps, server's error seat, response's root list, jsonapi's entries. A transient `buildErrorDocument` alias keeps server green between the first response commit and its own. One `nx release` run publishes all three; the skill edits in agent-plugins name the versions that run printed.

**Tech Stack:** TypeScript 6.0.3, zod 4, hono 4.12 with @hono/zod-openapi 1.6.0 and @hono/zod-validator 0.9.0, vitest 4.1, nx 23.1.1 release.

**Spec:** `docs/specs/2026-09-14-error-document-design.md`

## Where this plan departs from the spec

Each departure follows a gundam skill over the spec, as `reaching-for-a-skill` requires.

- **jsonapi's client modules move INTO `src/client/`, not as two folders under it.** The spec moves
  `lib/deserialize/` and `lib/failure/` under `src/client/`, which leaves `src/client/` holding a barrel
  and two folders, and `failure/index.ts` re-exporting one sibling. `releasing-a-library`: "The folder
  must already exist because code lives in it"; `starting-a-bounded-context`: "no barrel re-exports a
  single sibling file".
- **The validation hook spec asserts the stamped `id`, not the handler spec.** It is the one observable
  that differs between a hook that throws and a hook that answers itself, so without it no test turns
  red when the hook stops reaching `onError` (`writing-unit-tests`, the Iron Law). The handler spec
  asserts the rejection's status, content type, error objects and silence.
- **The release commits are five, not three.** The pre-commit hook runs the whole-repo gate, so every
  commit must be green; splitting response into three commits keeps each one inside its package
  (`CLAUDE.md`, "Keep a `fix`/`feat` commit inside its package").

## Global Constraints

| Constraint                                                         | Check                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `export *` in the four entries                                  | `rg -n 'export \*' packages/response/src/index.ts packages/server/src/index.ts packages/jsonapi/src/index.ts packages/jsonapi/src/client/index.ts` prints nothing (after Task 5)                                                                                                 |
| The retired names are gone from source and docs                    | `rg -n 'buildErrorDocument\|toUpstreamError\|ErrorCodeMeta\|ErrorRegistry\|ErrorLike\|UpstreamErrorMeta\|\bErrorMeta\b\|\bErrorMap<' packages --glob '!**/CHANGELOG.md' --glob '!**/dist/**' --glob '!**/out-tsc/**' --glob '!**/node_modules/**'` prints nothing (after Task 4) |
| Every authored character is ASCII                                  | `git diff --name-only master... \| xargs grep -nP '[^\x00-\x7F]'` prints nothing                                                                                                                                                                                                 |
| Each `refactor` commit touches only its own package                | `git show --stat --format= HEAD` lists paths under one `packages/<pkg>/` only                                                                                                                                                                                                    |
| Commit subject is 72 characters or fewer                           | `git log -1 --format=%s \| awk '{ exit length($0) > 72 }'` exits 0                                                                                                                                                                                                               |
| The gate is green on the runner's own line, with the project count | `grep -q 'Successfully ran targets lint, typecheck, build, test for 12 projects' "$LOG"`                                                                                                                                                                                         |
| No package gains or changes `sideEffects`                          | `git diff master... -- 'packages/*/package.json' \| grep -c sideEffects` prints 0                                                                                                                                                                                                |
| No `version` field is edited by hand                               | `git diff master... -- 'packages/*/package.json' \| grep -c '"version"'` prints 0 before Task 6                                                                                                                                                                                  |

Standing rules for every task: stage by path, write the message to a file under the session scratchpad
and pass `-F`, never `--no-verify` or `HUSKY=0`, never a bare `git stash`. Commands run from
`/Users/tus/ZeroXSolutions/zeroxsolutions`. `$SCRATCH` is the session scratchpad directory.

---

### Task 0: Branch and commit this plan

- [ ] **Step 1: Commit the plan on master**

```bash
cat > "$SCRATCH/plan-msg.txt" <<'EOF'
docs: plan the error document release

Why: the design touches three packages and a skill corpus, and the
pre-commit gate runs the whole repo, so the order of the commits is
what keeps each one green and inside its package.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git add -- docs/plans/2026-09-14-error-document.md
git commit -F "$SCRATCH/plan-msg.txt" -- docs/plans/2026-09-14-error-document.md
```

- [ ] **Step 2: Branch**

```bash
git switch -c refactor/error-document
```

---

### Task 1: response - the wire document, the throwable, `toErrorDocument`

**Files:**

- Modify: `packages/response/src/errors/error-document.ts`
- Create: `packages/response/src/errors/error-document.spec.ts`
- Modify: `packages/response/src/errors/error-registry.ts`
- Modify: `packages/response/src/errors/jsonapi-error.ts`
- Rename: `packages/response/src/errors/build-error-document.ts` -> `to-error-document.ts`
- Rename: `packages/response/src/errors/build-error-document.spec.ts` -> `to-error-document.spec.ts`
- Modify: `packages/response/src/errors/index.ts`
- Modify: `packages/response/src/media-type.ts`
- Modify: `packages/response/src/serialize.ts:84-86`
- Modify: `packages/response/src/upstream-error.ts:3,7` (the `ErrorCodeMeta` import only)

**Interfaces:**

- Produces: `ErrorStatus { status: number; title: string }`; `ErrorLinks`; `ErrorObject.links` as
  `{ about?: Link; type?: Link }`; `ErrorDocument` with optional `meta`, `links`, `jsonapi`;
  `JsonApiErrorInit` with `detail?`, `source?`, `links?: ErrorLinks`, `meta?: Meta`; `JsonApiError`
  with readonly `detail`, `source`, `links`, `meta`; `toErrorObject(error: JsonApiError): ErrorObject`;
  `toErrorDocument(errors: ErrorObject | JsonApiError | (ErrorObject | JsonApiError)[]): ErrorDocument`;
  `JSON_API_VERSION` in `media-type.ts`; a deprecated `buildErrorDocument` alias that Task 4 deletes.

- [ ] **Step 1: Move the spec file and write the failing tests**

```bash
git mv packages/response/src/errors/build-error-document.ts packages/response/src/errors/to-error-document.ts
git mv packages/response/src/errors/build-error-document.spec.ts packages/response/src/errors/to-error-document.spec.ts
```

Replace the whole of `packages/response/src/errors/to-error-document.spec.ts`:

```ts
import { BASE_ERROR_CODES } from './error-registry.js';
import { JsonApiError } from './jsonapi-error.js';
import { toErrorDocument, toErrorObject } from './to-error-document.js';

describe('toErrorObject', () => {
  it('renders the members every error carries, and no optional member it does not set', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.NOT_FOUND, code: 'thing.not_found' });

    expect(toErrorObject(error)).toStrictEqual({ status: '404', code: 'thing.not_found', title: 'Not Found' });
  });

  it('renders detail, source, links and meta where the error sets them', () => {
    const error = new JsonApiError({
      ...BASE_ERROR_CODES.CONFLICT,
      code: 'thing.still_held',
      detail: 'Two holders still hold the thing.',
      source: { pointer: '/data/attributes/holder' },
      links: { type: 'https://example.com/problems/still-held' },
      meta: { holders: ['a', 'b'] },
    });

    expect(toErrorObject(error)).toStrictEqual({
      links: { type: 'https://example.com/problems/still-held' },
      status: '409',
      code: 'thing.still_held',
      title: 'Conflict',
      detail: 'Two holders still hold the thing.',
      source: { pointer: '/data/attributes/holder' },
      meta: { holders: ['a', 'b'] },
    });
  });

  it('renders a detail that repeats the title', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.FORBIDDEN, code: 'thing.forbidden', detail: 'Forbidden' });

    expect(toErrorObject(error).detail).toBe('Forbidden');
  });
});

describe('toErrorDocument', () => {
  it('stamps the JSON:API version the document is written to', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.NOT_FOUND, code: 'thing.not_found' });

    expect(toErrorDocument(error)).toStrictEqual({
      errors: [{ status: '404', code: 'thing.not_found', title: 'Not Found' }],
      jsonapi: { version: '1.1' },
    });
  });

  it('keeps ready error objects beside thrown ones, in order', () => {
    const document = toErrorDocument([
      { status: '422', code: 'thing.invalid', detail: 'Required', source: { pointer: '/data/attributes/name' } },
      new JsonApiError({ ...BASE_ERROR_CODES.UNPROCESSABLE_ENTITY, code: 'thing.invalid' }),
    ]);

    expect(document.errors).toStrictEqual([
      { status: '422', code: 'thing.invalid', detail: 'Required', source: { pointer: '/data/attributes/name' } },
      { status: '422', code: 'thing.invalid', title: 'Unprocessable Entity' },
    ]);
  });

  it('refuses an empty list, which is not a legal error document', () => {
    expect(() => toErrorDocument([])).toThrow();
  });
});
```

Create `packages/response/src/errors/error-document.spec.ts`:

```ts
import { errorDocumentSchema } from './error-document.js';

describe('errorDocumentSchema', () => {
  it('keeps a link object under the `about` and `type` links of an error object', () => {
    const document = {
      errors: [
        {
          status: '409',
          links: {
            about: { href: 'https://example.com/errors/1', title: 'This occurrence' },
            type: 'https://example.com/problems/conflict',
          },
        },
      ],
    };

    expect(errorDocumentSchema.parse(document)).toStrictEqual(document);
  });

  it('keeps the top-level `meta`, `links` and `jsonapi` members', () => {
    const document = {
      errors: [{ status: '500' }],
      meta: { retryable: false },
      links: { self: '/v1/things', describedby: { href: '/docs/errors' } },
      jsonapi: { version: '1.1' },
    };

    expect(errorDocumentSchema.parse(document)).toStrictEqual(document);
  });
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `pnpm nx test @zeroxsolutions/response`
Expected: FAIL - `toErrorDocument` is not exported from `./to-error-document.js`, and both
`errorDocumentSchema` tests fail (`links.about` refuses an object; the top-level members are stripped).

- [ ] **Step 3: Write the wire document**

Replace the whole of `packages/response/src/errors/error-document.ts`:

```ts
import { z } from 'zod';
import { jsonApiObjectSchema, linkSchema, metaSchema } from '../primitives.js';

/** Where in the request a JSON:API error originates (spec: error object `source`). */
export const errorSourceSchema = z
  .object({
    pointer: z.string(),
    parameter: z.string(),
    header: z.string(),
  })
  .partial();
export type ErrorSource = z.infer<typeof errorSourceSchema>;

/** An error object's `links`: a page about this occurrence, and a page about its type of problem. */
export const errorLinksSchema = z.object({ about: linkSchema, type: linkSchema }).partial();
export type ErrorLinks = z.infer<typeof errorLinksSchema>;

/** A single JSON:API error object; every member is optional, and nothing here enforces the spec's at-least-one. */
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

/**
 * A JSON:API error document - a top-level `errors` array of at least one member, which never carries `data`.
 *
 * Nothing here renders the top-level `meta` or `links`. They are declared so the schema `errorResponse` publishes is
 * the whole document, and a client parsing another server's document keeps them.
 */
export const errorDocumentSchema = z.object({
  errors: z.array(errorObjectSchema).min(1),
  meta: metaSchema.optional(),
  links: z.object({ self: linkSchema, describedby: linkSchema }).partial().optional(),
  jsonapi: jsonApiObjectSchema.optional(),
});
export type ErrorDocument = z.infer<typeof errorDocumentSchema>;
```

- [ ] **Step 4: Write the status, the throwable and the renderers**

Replace the whole of `packages/response/src/errors/error-registry.ts`:

```ts
/** The HTTP status and human-readable title an error answers with. */
export interface ErrorStatus {
  status: number;
  title: string;
}

/** The transport-level failures every service shares, rendered by status; a domain error maps by its TYPE instead. */
export const BASE_ERROR_CODES = {
  BAD_REQUEST: { status: 400, title: 'Bad Request' },
  UNAUTHORIZED: { status: 401, title: 'Unauthorized' },
  FORBIDDEN: { status: 403, title: 'Forbidden' },
  NOT_FOUND: { status: 404, title: 'Not Found' },
  NOT_ACCEPTABLE: { status: 406, title: 'Not Acceptable' },
  CONFLICT: { status: 409, title: 'Conflict' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, title: 'Unsupported Media Type' },
  UNPROCESSABLE_ENTITY: { status: 422, title: 'Unprocessable Entity' },
  INTERNAL_SERVER_ERROR: { status: 500, title: 'Internal Server Error' },
  BAD_GATEWAY: { status: 502, title: 'Bad Gateway' },
} as const satisfies Record<string, ErrorStatus>;
```

Replace the whole of `packages/response/src/errors/jsonapi-error.ts`:

```ts
import type { Meta } from '../primitives.js';
import type { ErrorLinks, ErrorSource } from './error-document.js';
import type { ErrorStatus } from './error-registry.js';

/** The fields required to throw a {@link JsonApiError} - a registry entry plus its `code` and context. */
export interface JsonApiErrorInit extends ErrorStatus {
  code: string;
  /** Human-readable, request-specific explanation; the error's `message` falls back to the title without one. */
  detail?: string;
  /** Where in the request the error originates. */
  source?: ErrorSource;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /** The data a client acts on that no other member carries. */
  meta?: Meta;
}

/** A throwable error carrying the members of a JSON:API error object, which `onError` renders into a document. */
export class JsonApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly code: string;
  readonly detail?: string;
  readonly source?: ErrorSource;
  readonly links?: ErrorLinks;
  readonly meta?: Meta;

  constructor(init: JsonApiErrorInit) {
    super(init.detail ?? init.title);
    this.name = 'JsonApiError';
    this.status = init.status;
    this.title = init.title;
    this.code = init.code;
    this.detail = init.detail;
    this.source = init.source;
    this.links = init.links;
    this.meta = init.meta;
  }
}
```

Replace the whole of `packages/response/src/errors/to-error-document.ts`:

```ts
import { JSON_API_VERSION } from '../media-type.js';
import { errorDocumentSchema, type ErrorDocument, type ErrorObject } from './error-document.js';
import { JsonApiError } from './jsonapi-error.js';

/** Projects a {@link JsonApiError} onto a JSON:API error object (status stringified per spec), each optional member where set. */
export function toErrorObject(error: JsonApiError): ErrorObject {
  return {
    ...(error.links !== undefined ? { links: error.links } : {}),
    status: String(error.status),
    code: error.code,
    title: error.title,
    ...(error.detail !== undefined ? { detail: error.detail } : {}),
    ...(error.source !== undefined ? { source: error.source } : {}),
    ...(error.meta !== undefined ? { meta: error.meta } : {}),
  };
}

/**
 * Renders one or more errors as a validated JSON:API error document, stamped with the spec version it is written to.
 *
 * @throws a `ZodError` on an empty array, which is not a legal error document
 */
export function toErrorDocument(errors: ErrorObject | JsonApiError | (ErrorObject | JsonApiError)[]): ErrorDocument {
  const list = Array.isArray(errors) ? errors : [errors];
  const objects = list.map((error) => (error instanceof JsonApiError ? toErrorObject(error) : error));
  return errorDocumentSchema.parse({ errors: objects, jsonapi: { version: JSON_API_VERSION } });
}

/** @deprecated Use {@link toErrorDocument}. */
export const buildErrorDocument = toErrorDocument;
```

Replace the whole of `packages/response/src/errors/index.ts`:

```ts
export * from './error-document.js';
export * from './resolved-error.js';
export * from './error-registry.js';
export * from './jsonapi-error.js';
export * from './to-error-document.js';
```

Replace the whole of `packages/response/src/media-type.ts`:

```ts
/** The JSON:API media type - the one every response of this spelling is served as. */
export const JSON_API_MEDIA_TYPE = 'application/vnd.api+json';

/** The spec version every document this package emits is written to; ts-japi's own default is `1.0`. */
export const JSON_API_VERSION = '1.1';
```

In `packages/response/src/serialize.ts`, delete these two lines (84-86 region):

```ts
/** The spec version every document this package emits is written to; ts-japi's own default is `1.0`. */
const JSON_API_VERSION = '1.1';
```

and add below the existing `import type { PaginationLinks } from './primitives.js';`:

```ts
import { JSON_API_VERSION } from './media-type.js';
```

In `packages/response/src/upstream-error.ts`, replace `import type { ErrorCodeMeta } from './errors/error-registry.js';`
with `import type { ErrorStatus } from './errors/error-registry.js';`, and `export interface UpstreamErrorMeta extends ErrorCodeMeta {`
with `export interface UpstreamErrorMeta extends ErrorStatus {`. Task 2 rewrites the rest of the file.

- [ ] **Step 5: Run the tests and typecheck, and see them pass**

Run: `pnpm nx run-many -t typecheck test -p @zeroxsolutions/response @zeroxsolutions/server @zeroxsolutions/jsonapi`
Expected: `Successfully ran targets typecheck, test for 3 projects`.

- [ ] **Step 6: Commit**

```bash
cat > "$SCRATCH/task1-msg.txt" <<'EOF'
refactor(response)!: render every member of a JSON:API error object

Why: the error document published an error object's `links` as two
strings and had no top-level `meta`, `links` or `jsonapi`, and a
`JsonApiError` could carry neither `links` nor `meta`, so travel wrote an
error subclass by hand to put `meta` on the wire. `toErrorObject` also
dropped a `detail` equal to the title, and `buildErrorDocument` did under
a second verb what `toErrorObject` does.

BREAKING CHANGE: `buildErrorDocument` is `toErrorDocument`, and the
document it renders carries `jsonapi: { version: '1.1' }`.
`ErrorCodeMeta` is `ErrorStatus`; `ErrorRegistry` and `ErrorLike` are
removed. An error object's `links.about` and `links.type` are link values
rather than strings. A `JsonApiError` whose `detail` equals its `title`
now renders that `detail`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git add -- packages/response/src/errors/error-document.spec.ts
git commit -F "$SCRATCH/task1-msg.txt" -- packages/response/src/errors packages/response/src/media-type.ts packages/response/src/serialize.ts packages/response/src/upstream-error.ts
git show --stat --format= HEAD
```

Expected: the hook's gate prints `Successfully ran targets lint, typecheck, build, test for 12 projects`,
and the stat lists paths under `packages/response/` only, including both renames.

---

### Task 2: response - the domain answer and the upstream translator

**Files:**

- Modify: `packages/response/src/error-map.ts`
- Modify: `packages/response/src/domain-error-resolver.ts`
- Modify: `packages/response/src/domain-error-resolver.spec.ts`
- Modify: `packages/response/src/upstream-error.ts`
- Modify: `packages/response/src/upstream-error.spec.ts`

**Interfaces:**

- Consumes: `ErrorStatus`, `ErrorLinks`, `ErrorSource`, `ErrorDocument`, `JsonApiError`, `toErrorObject`
  from Task 1; `Meta` from `primitives.ts`.
- Produces:
  - `DomainErrorMap = ReadonlyMap<ErrorClass, DomainErrorAnswer>`;
  - `UpstreamErrorMap = Readonly<Record<string, UpstreamErrorAnswer>>`;
  - `DomainErrorAnswer<E extends Error = Error> extends ErrorStatus { code: string; links?: ErrorLinks; source?: (error: E) => ErrorSource; meta?: (error: E) => Meta }`;
  - `DomainErrorEntry { readonly type: ErrorClass; readonly answer: DomainErrorAnswer }`;
  - `errorEntry<E extends Error>(type: ErrorClass<E>, answer: DomainErrorAnswer<E>): DomainErrorEntry`;
  - `defineErrorMap(entries: Iterable<DomainErrorEntry>): DomainErrorMap`;
  - `createDomainErrorResolver(map: DomainErrorMap): (error: Error) => ResolvedError | undefined`;
  - `UpstreamErrorAnswer extends ErrorStatus { code: string; detail?: string; links?: ErrorLinks; meta?: (upstream: Meta | undefined) => Meta | undefined }`;
  - `createUpstreamErrorTranslator(answers: UpstreamErrorMap, fallback: Omit<UpstreamErrorAnswer, 'meta'>): (document: ErrorDocument) => JsonApiError`.

- [ ] **Step 1: Write the failing tests**

Replace the whole of `packages/response/src/domain-error-resolver.spec.ts`:

```ts
import { createDomainErrorResolver, defineErrorMap, errorEntry } from './domain-error-resolver.js';

class ThingNotFound extends Error {
  constructor() {
    super('Thing not found.');
  }
}

/** Carries the request slot it refused, the way a query parser's error carries the parameter it read. */
class ThingRefused extends Error {
  constructor(readonly parameter: string) {
    super(`The parameter "${parameter}" was refused.`);
  }
}

/** Carries the data a client acts on, the way a trip that cannot shrink names the days still planned. */
class ThingStillHeld extends Error {
  constructor(readonly holders: readonly string[]) {
    super('The thing is still held.');
  }
}

/** A subclass of a mapped class. */
class ThingNotFoundAgain extends ThingNotFound {}

/** Not registered - stands in for a programming bug or a forgotten registration. */
class UnmappedFailure extends Error {}

const resolve = createDomainErrorResolver(
  defineErrorMap([
    errorEntry(ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }),
    errorEntry(ThingRefused, {
      status: 400,
      title: 'Bad Request',
      code: 'thing.refused',
      source: ({ parameter }) => ({ parameter }),
    }),
    errorEntry(ThingStillHeld, {
      status: 409,
      title: 'Conflict',
      code: 'thing.still_held',
      links: { type: 'https://example.com/problems/still-held' },
      meta: ({ holders }) => ({ holders: [...holders] }),
    }),
  ]),
);

describe('createDomainErrorResolver', () => {
  it('renders a mapped error with its message as detail, and no member its answer leaves out', () => {
    expect(resolve(new ThingNotFound())).toStrictEqual({
      status: 404,
      errors: [{ status: '404', code: 'thing.not_found', title: 'Not Found', detail: 'Thing not found.' }],
    });
  });

  it('renders the request slot an answer reads off the error under `source`', () => {
    expect(resolve(new ThingRefused('sort'))?.errors[0]).toStrictEqual({
      status: '400',
      code: 'thing.refused',
      title: 'Bad Request',
      detail: 'The parameter "sort" was refused.',
      source: { parameter: 'sort' },
    });
  });

  it('renders the links an answer declares, and the data it reads off the error under `meta`', () => {
    expect(resolve(new ThingStillHeld(['a', 'b']))?.errors[0]).toStrictEqual({
      links: { type: 'https://example.com/problems/still-held' },
      status: '409',
      code: 'thing.still_held',
      title: 'Conflict',
      detail: 'The thing is still held.',
      meta: { holders: ['a', 'b'] },
    });
  });

  it('answers undefined for a class the map does not name, so the handler renders a 500', () => {
    expect(resolve(new UnmappedFailure('boom'))).toBeUndefined();
  });

  it('answers undefined for a subclass of a mapped class, because the lookup is identity', () => {
    expect(resolve(new ThingNotFoundAgain())).toBeUndefined();
  });
});

describe('defineErrorMap', () => {
  it('takes an entry only as errorEntry builds it, and an answer only with a code', () => {
    // @ts-expect-error - a tuple is not an entry
    defineErrorMap([[ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }]]);
    // @ts-expect-error - an answer without a code publishes a failure a client cannot switch on
    errorEntry(ThingNotFound, { status: 404, title: 'Not Found' });
  });
});
```

The `defineErrorMap` case fails in `typecheck`, not in `test`: removing either refusal leaves its
`@ts-expect-error` unused, which is TS2578.

Replace the whole of `packages/response/src/upstream-error.spec.ts`:

```ts
import { z } from 'zod';
import type { UpstreamErrorMap } from './error-map.js';
import { toErrorObject } from './errors/to-error-document.js';
import { createUpstreamErrorTranslator, type UpstreamErrorAnswer } from './upstream-error.js';

/** What the fronted service promises in the `meta` of a `place.held` error. */
const heldMetaSchema = z.object({ holders: z.array(z.string()) });

const answers = {
  'place.blocked': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.blocked',
    detail: 'This place cannot be booked.',
  },
  'place.held': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.held',
    links: { type: 'https://example.com/problems/place-held' },
    meta: (upstream) => {
      const parsed = heldMetaSchema.safeParse(upstream);
      return parsed.success ? parsed.data : undefined;
    },
  },
} satisfies UpstreamErrorMap;
const fallback = { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' } satisfies UpstreamErrorAnswer;
const rendersFallback = { status: '502', code: 'api.upstream_failed', title: 'Bad Gateway' };

const translate = createUpstreamErrorTranslator(answers, fallback);

describe('createUpstreamErrorTranslator', () => {
  it('answers a mapped code with this transport answer, dropping what the upstream error carried', () => {
    const error = translate({
      errors: [
        { code: 'place.blocked', detail: 'Place is blocked', source: { pointer: '/data' }, meta: { placeId: 'p1' } },
      ],
    });

    expect(toErrorObject(error)).toStrictEqual({
      status: '409',
      code: 'api.place.blocked',
      title: 'Conflict',
      detail: 'This place cannot be booked.',
    });
  });

  it('answers the fallback for a code this transport never declared', () => {
    expect(toErrorObject(translate({ errors: [{ code: 'place.unknown' }] }))).toStrictEqual(rendersFallback);
  });

  it('answers the fallback for an error object carrying no code at all', () => {
    expect(toErrorObject(translate({ errors: [{ detail: 'something' }] }))).toStrictEqual(rendersFallback);
  });

  it('reads the first error object only', () => {
    const document = { errors: [{ code: 'place.unknown' }, { code: 'place.blocked' }] };

    expect(toErrorObject(translate(document))).toStrictEqual(rendersFallback);
  });

  it('renders the record a meta callback returns, which is its parse rather than the upstream meta', () => {
    const error = translate({ errors: [{ code: 'place.held', meta: { holders: ['a'], internal: 'x' } }] });

    expect(toErrorObject(error)).toStrictEqual({
      links: { type: 'https://example.com/problems/place-held' },
      status: '409',
      code: 'api.place.held',
      title: 'Conflict',
      meta: { holders: ['a'] },
    });
  });

  it('answers the fallback where a meta callback returns undefined', () => {
    const error = translate({ errors: [{ code: 'place.held', meta: { holders: 'a' } }] });

    expect(toErrorObject(error)).toStrictEqual(rendersFallback);
  });
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `pnpm nx run-many -t typecheck test -p @zeroxsolutions/response`
Expected: FAIL - `test` fails because `createUpstreamErrorTranslator` is not exported and the resolver
renders no `links` or `meta`; `typecheck` fails TS2578 on the tuple's `@ts-expect-error`, because
`defineErrorMap` still takes tuples.

- [ ] **Step 3: Write the maps**

Replace the whole of `packages/response/src/error-map.ts`:

```ts
import type { DomainErrorAnswer } from './domain-error-resolver.js';
import type { UpstreamErrorAnswer } from './upstream-error.js';

/** A constructor of an `Error` subclass - the key of a type-keyed error map, never called through. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- no parameter list is a supertype of all constructors
export type ErrorClass<E extends Error = Error> = new (...args: any[]) => E;

/** A transport's map from an error's CONSTRUCTOR IDENTITY to the answer this wire renders for it. */
export type DomainErrorMap = ReadonlyMap<ErrorClass, DomainErrorAnswer>;

/**
 * A transport's map from the `code` a fronted service rendered to this transport's own answer.
 *
 * A plain object rather than a `Map`: the key is a string the source spells literally, so an object literal already
 * carries the lookup and the literal keys a builder would otherwise have to hand back.
 */
export type UpstreamErrorMap = Readonly<Record<string, UpstreamErrorAnswer>>;
```

Replace the whole of `packages/response/src/domain-error-resolver.ts`:

```ts
import type { DomainErrorMap, ErrorClass } from './error-map.js';
import type { ErrorLinks, ErrorSource } from './errors/error-document.js';
import type { ErrorStatus } from './errors/error-registry.js';
import type { ResolvedError } from './errors/resolved-error.js';
import type { Meta } from './primitives.js';

/** What a transport renders for one domain-error class. */
export interface DomainErrorAnswer<E extends Error = Error> extends ErrorStatus {
  /** This transport's own word for the failure, which a client switches on. */
  code: string;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /**
   * The request slot to blame, read off the raised error - omit to render no `source` member.
   *
   * It lives in the MAP and not on the error because the two name different things: an error knows it refused a query
   * parameter, and which member of the standard's `source` carries that is what this transport decides.
   */
  source?: (error: E) => ErrorSource;
  /** The data a client acts on, read off the raised error - omit to render no `meta` member. */
  meta?: (error: E) => Meta;
}

/** One entry of a domain error map: the class it answers for, and that answer. */
export interface DomainErrorEntry {
  readonly type: ErrorClass;
  readonly answer: DomainErrorAnswer;
}

/** One entry of that map, inferring the error type so its `source` and `meta` read the members that class has. */
export function errorEntry<E extends Error>(type: ErrorClass<E>, answer: DomainErrorAnswer<E>): DomainErrorEntry {
  // The map is keyed by constructor identity and only ever read back through that key, so the answer declared here is
  // only ever handed an instance of `type`.
  return { type, answer: answer as DomainErrorAnswer };
}

/** Builds a transport's type-keyed error map - the one place deciding how each error type answers on the wire. */
export function defineErrorMap(entries: Iterable<DomainErrorEntry>): DomainErrorMap {
  return new Map(Array.from(entries, ({ type, answer }) => [type, answer] as const));
}

/**
 * A `createErrorHandler` `resolve` hook mapping a raised error by its constructor identity - a hit renders the entry's
 * answer with the error's `message` as `detail`, a miss returns `undefined` so an unregistered type falls through to a
 * generic 500.
 */
export function createDomainErrorResolver(map: DomainErrorMap): (error: Error) => ResolvedError | undefined {
  return (error) => {
    const answer = map.get(error.constructor as ErrorClass);
    if (!answer) {
      return undefined;
    }
    const source = answer.source?.(error);
    const meta = answer.meta?.(error);
    return {
      status: answer.status,
      errors: [
        {
          ...(answer.links !== undefined ? { links: answer.links } : {}),
          status: String(answer.status),
          code: answer.code,
          title: answer.title,
          detail: error.message,
          ...(source !== undefined ? { source } : {}),
          ...(meta !== undefined ? { meta } : {}),
        },
      ],
    };
  };
}
```

Replace the whole of `packages/response/src/upstream-error.ts`:

```ts
import type { UpstreamErrorMap } from './error-map.js';
import type { ErrorDocument, ErrorLinks } from './errors/error-document.js';
import type { ErrorStatus } from './errors/error-registry.js';
import { JsonApiError } from './errors/jsonapi-error.js';
import type { Meta } from './primitives.js';

/**
 * This transport's answer to one `code` a fronted service renders - its own title and detail, since the service's were
 * written for its single internal caller.
 */
export interface UpstreamErrorAnswer extends ErrorStatus {
  code: string;
  /** Human-readable and request-specific; the error's `message` falls back to the title without one. */
  detail?: string;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /**
   * Reads what the upstream error's `meta` promises into this error's `meta` - omit to render none.
   *
   * It returns what its parse produced, never `upstream` as received: the schema is what keeps a member the service
   * adds later from crossing. `undefined` answers the fallback, because a mapped code missing the data its contract
   * promises is an answer this transport does not recognise.
   */
  meta?: (upstream: Meta | undefined) => Meta | undefined;
}

function toJsonApiError(answer: Omit<UpstreamErrorAnswer, 'meta'>, meta?: Meta): JsonApiError {
  return new JsonApiError({
    status: answer.status,
    title: answer.title,
    code: answer.code,
    detail: answer.detail,
    links: answer.links,
    meta,
  });
}

/**
 * Binds one fronted service's answers and fallback into the function translating its rendered document into this
 * transport's own error, to be thrown so `onError` renders it.
 *
 * The document's FIRST error decides, because `createErrorHandler` renders exactly one per failure. Nothing else of the
 * service's error survives unless an answer's `meta` reads it: its `code` names a namespace this surface's contract
 * never declared, and its `detail` and `source` describe a request this client never sent.
 */
export function createUpstreamErrorTranslator(
  answers: UpstreamErrorMap,
  fallback: Omit<UpstreamErrorAnswer, 'meta'>,
): (document: ErrorDocument) => JsonApiError {
  return (document) => {
    const [upstream] = document.errors;
    const answer: UpstreamErrorAnswer | undefined = upstream?.code === undefined ? undefined : answers[upstream.code];
    if (answer === undefined) {
      return toJsonApiError(fallback);
    }
    if (answer.meta === undefined) {
      return toJsonApiError(answer);
    }
    const meta = answer.meta(upstream?.meta);
    return meta === undefined ? toJsonApiError(fallback) : toJsonApiError(answer, meta);
  };
}
```

- [ ] **Step 4: Run the tests and typecheck, and see them pass**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/response @zeroxsolutions/server @zeroxsolutions/jsonapi`
Expected: `Successfully ran targets lint, typecheck, test for 3 projects`.

- [ ] **Step 5: Commit**

```bash
cat > "$SCRATCH/task2-msg.txt" <<'EOF'
refactor(response)!: answer mapped errors with links and meta

Why: a domain map entry could render no `meta`, so the trip service
wrapped the resolver to add one, and the upstream translation kept
nothing of the upstream error but its code, so the gateway wrote a
second translator to carry the days a trip still plans. `code` was
optional on a domain answer, which let a surface publish a failure a
client cannot switch on beside errors that have one.

The translator is a factory bound once per fronted service, and an
answer's `meta` callback is the one place an upstream member survives.

BREAKING CHANGE: `ErrorMeta` is `DomainErrorAnswer`, whose `code` is
required. `defineErrorMap` takes `DomainErrorEntry` objects, which
`errorEntry(type, answer)` builds, in place of `[type, meta]` tuples.
`ErrorMap<TMeta>` is `DomainErrorMap`, and `UpstreamErrorMap` takes no
type argument. `UpstreamErrorMeta` is `UpstreamErrorAnswer`, and
`toUpstreamError(map, document, fallback)` is
`createUpstreamErrorTranslator(map, fallback)(document)`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git commit -F "$SCRATCH/task2-msg.txt" -- packages/response/src/error-map.ts packages/response/src/domain-error-resolver.ts packages/response/src/domain-error-resolver.spec.ts packages/response/src/upstream-error.ts packages/response/src/upstream-error.spec.ts
git show --stat --format= HEAD
```

Expected: the hook's gate prints `Successfully ran targets lint, typecheck, build, test for 12 projects`.

---

### Task 3: server - the rejected request renders through the error handler

**Files:**

- Create: `packages/server/src/request-invalid.ts`
- Modify: `packages/server/src/validation-hook.ts`
- Modify: `packages/server/src/validation-hook.spec.ts`
- Modify: `packages/server/src/error-handler.ts`
- Modify: `packages/server/src/error-handler.spec.ts`
- Modify: `packages/server/src/index.ts`
- Modify: `packages/server/README.md` (a new section before `## Why a binder rather than a ready middleware`)

**Interfaces:**

- Consumes: `toErrorDocument`, `toErrorObject`, `JsonApiError`, `BASE_ERROR_CODES`, `ErrorObject`,
  `ErrorSource`, `ResolvedError` from `@zeroxsolutions/response` (Task 1).
- Produces: `RequestInvalid` (module export only, not listed by `index.ts`);
  `createValidationHook<E extends Env = Env>(options: SurfaceVocabulary): Hook<unknown, E, string, undefined>`;
  `createErrorHandler` dispatch order `resolve`, `RequestInvalid`, `JsonApiError`, status.

- [ ] **Step 1: Write the failing tests**

In `packages/server/src/error-handler.spec.ts`, add below `import { createErrorHandler } from './error-handler.js';`:

```ts
import { RequestInvalid } from './request-invalid.js';
```

and add these two cases inside `describe('createErrorHandler', ...)`, after `'lets a transport resolve its own error type before the default dispatch'`:

```ts
it('renders a request the validation hook rejected at its status, with every error object it carries', () => {
  const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
  const { c, calls } = fakeContext();
  const errors = [
    {
      status: '422',
      code: 'test.unprocessable_entity',
      title: 'Unprocessable Entity',
      detail: 'Required',
      source: { pointer: '/name' },
    },
    {
      status: '422',
      code: 'test.unprocessable_entity',
      title: 'Unprocessable Entity',
      detail: 'Too big',
      source: { pointer: '/gradeLevel' },
    },
  ];

  void handler(new RequestInvalid(422, errors), c);

  expect(calls[0].status).toBe(422);
  expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
  expect(JSON.parse(calls[0].data).errors).toStrictEqual(errors);
  expect(captured).toHaveLength(0);
});

it('asks resolve before a rejected request and a JsonApiError', () => {
  const claimed = { status: 502, errors: [{ status: '502', code: 'test.claimed', title: 'Bad Gateway' }] };
  const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, resolve: () => claimed });
  const { c, calls } = fakeContext();

  void handler(new RequestInvalid(400, [{ status: '400', code: 'test.bad_request', title: 'Bad Request' }]), c);
  void handler(new JsonApiError({ code: 'test.not_found', status: 404, title: 'Not Found' }), c);

  expect(calls.map((call) => call.status)).toStrictEqual([502, 502]);
});
```

In `packages/server/src/validation-hook.spec.ts`, add below the `@hono/zod-openapi` import:

```ts
import { createErrorHandler } from './error-handler.js';
```

replace the `const app = ...` statement with:

```ts
const app = new OpenAPIHono({ defaultHook: createValidationHook({ namespace: 'test' }) })
  .openapi(createClassRoute, (c) => c.json({}, 201))
  .openapi(bookWindowRoute, (c) => c.json({}, 201));
app.onError(createErrorHandler({ namespace: 'test', category: ['test', 'http'], requestId: () => 'request-1' }));
```

and add this case first inside `describe('createValidationHook', ...)`:

```ts
it('reaches the app error handler, which stamps the request id on each error object', async () => {
  const res = await post(`/orgs/${ORG_ID}/classes`, { name: '', gradeLevel: 47 });

  const doc = (await res.json()) as { errors: { id?: string }[] };
  expect(doc.errors.map((error) => error.id)).toStrictEqual(['request-1', 'request-1']);
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `pnpm nx run-many -t typecheck test -p @zeroxsolutions/server`
Expected: FAIL - `./request-invalid.js` does not exist, and the hook's documents carry no `id`.

- [ ] **Step 3: Write the rejection and throw it**

Create `packages/server/src/request-invalid.ts`:

```ts
import type { ErrorObject } from '@zeroxsolutions/response';

/**
 * A request its route's own schema rejected, thrown by the validation hook so the app's one `onError` renders it.
 *
 * The package root does not list it: the hook is its only producer and the error handler its only reader.
 */
export class RequestInvalid extends Error {
  constructor(
    readonly status: 400 | 422,
    readonly errors: ErrorObject[],
  ) {
    super('The request does not match its route schema');
    this.name = 'RequestInvalid';
  }
}
```

In `packages/server/src/validation-hook.ts`, replace the import block (lines 1-10) with:

```ts
import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import { BASE_ERROR_CODES, type ErrorObject, type ErrorSource } from '@zeroxsolutions/response';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';
```

and replace everything from the docblock above `export function createValidationHook` to the end of the file with:

```ts
/**
 * The `defaultHook` an `OpenAPIHono` is constructed with, rejecting a request its own schema refuses as one error
 * object per issue - 422 for a `json` or `form` target, 400 otherwise.
 *
 * It throws rather than answering, so the rejection renders through the app's `createErrorHandler` like every other
 * failure, carrying the request id that handler stamps; an app without that handler answers the throw with hono's
 * text 500. @hono/zod-validator 0.9.0 lets a hook's throw through, and answers `c.json(result, 400)` itself only where
 * no hook is given - which is why the hook is still passed to the constructor.
 */
export function createValidationHook<E extends Env = Env>(
  options: SurfaceVocabulary,
): Hook<unknown, E, string, undefined> {
  return (result) => {
    if (result.success) return;

    const target = result.target as ValidationTarget;
    const body = target === 'json' || target === 'form';
    const { status, title } = body ? BASE_ERROR_CODES.UNPROCESSABLE_ENTITY : BASE_ERROR_CODES.BAD_REQUEST;
    const code = `${options.namespace}.${body ? 'unprocessable_entity' : 'bad_request'}`;

    const errors: ErrorObject[] = result.error.issues.map((issue) => ({
      status: String(status),
      code,
      title,
      detail: issue.message,
      // A whole-object refinement carries an empty path, so the slot it was read from stands in.
      ...sourceFor(target, issue.path.map(String).join('.') || target),
    }));

    throw new RequestInvalid(status, errors);
  };
}
```

- [ ] **Step 4: Dispatch it in the handler, and list the root**

In `packages/server/src/error-handler.ts`, replace the import block (lines 5-14) with:

```ts
import {
  BASE_ERROR_CODES,
  JsonApiError,
  JSON_API_MEDIA_TYPE,
  toErrorDocument,
  toErrorObject,
  type ErrorObject,
  type ResolvedError,
} from '@zeroxsolutions/response';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';
```

replace the docblock above `export function createErrorHandler` with:

```ts
/**
 * The one central `onError` a transport installs, rendering every failure as one `application/vnd.api+json`
 * `errors[]` document. It asks, in order: `resolve`, then a request the validation hook rejected, then a
 * {@link JsonApiError} as thrown, then the HTTP status alone.
 *
 * A failure none of those claimed is written to the log before it answers, because the generic 500 it renders
 * carries nothing of the error itself.
 */
```

replace the `claimed` statement with:

```ts
const claimed: ResolvedError | undefined =
  options.resolve?.(err, c) ??
  (err instanceof RequestInvalid ? { status: err.status, errors: err.errors } : undefined) ??
  (err instanceof JsonApiError ? { status: err.status, errors: [toErrorObject(err)] } : undefined);
```

and replace `const doc = buildErrorDocument(resolved.errors.map(stamp));` with:

```ts
const doc = toErrorDocument(resolved.errors.map(stamp));
```

Replace the whole of `packages/server/src/index.ts`:

```ts
/**
 * Every Hono handler the house ships - the bindings gate, and the three the wire spelling decides.
 */
export { createEnvironment, type EnvironmentOptions } from './environment.js';
export type { SurfaceVocabulary } from './surface-vocabulary.js';
export { jsonApiContentNegotiation } from './content-negotiation.js';
export { createErrorHandler, type ErrorHandlerOptions } from './error-handler.js';
export { createValidationHook } from './validation-hook.js';
```

In `packages/server/README.md`, insert before the line `## Why a binder rather than a ready middleware`:

````md
## One error seat

`createErrorHandler` is the app's `onError`, and every failure renders through it as one
`application/vnd.api+json` error document carrying `jsonapi: { version: '1.1' }`. It asks, in order:

1. `resolve(err, c)` - where a surface's domain error map answers, through
   `@zeroxsolutions/response`'s `createDomainErrorResolver`;
2. a request the validation hook rejected, one error object per issue;
3. a `JsonApiError`, rendered as it was thrown;
4. otherwise the status alone - a hono `HTTPException` at its own, anything else as a 500, written to
   the log first because that 500 carries nothing of the error.

The `requestId` option's value becomes each error object's `id`, so a client quotes the id the
request's log lines carry.

`createValidationHook` throws its rejection rather than answering, which is what puts a 400 or 422 on
that same path. It is still passed to the `OpenAPIHono` constructor, because without a hook
`@hono/zod-validator` (0.9.0) answers a rejected parse with its own raw 400. And it needs
`createErrorHandler` on the same app: hono answers an error no `onError` catches with a text 500.

```ts
// entrypoints/http/app.ts
const app = new OpenAPIHono<AppEnvironment>({ defaultHook: createValidationHook({ namespace: 'api' }) });
app.onError(
  createErrorHandler({
    namespace: 'api',
    category: LOG_CATEGORY,
    resolve: createDomainErrorResolver(apiErrors),
    requestId: (c) => c.var.requestId,
  }),
);
```
````

- [ ] **Step 5: Run the tests and typecheck, and see them pass**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/server`
Expected: `Successfully ran targets lint, typecheck, test for 1 project`.

Then check what the root publishes:

Run: `pnpm nx build @zeroxsolutions/server && node --input-type=module -e "import('@zeroxsolutions/server').then((m) => console.log(Object.keys(m).sort().join(',')))"` from `packages/server`
Expected: `createEnvironment,createErrorHandler,createValidationHook,jsonApiContentNegotiation`

- [ ] **Step 6: Commit**

```bash
cat > "$SCRATCH/task3-msg.txt" <<'EOF'
refactor(server)!: render a rejected request through the error handler

Why: the validation hook answered its own 400 and 422, so those were the
one error documents with no `id` - only the error handler knows the
request id - and the only failures its dispatch never saw. The root
re-exported every module with `export *`, so nothing at the boundary
said which leaving name is a value.

BREAKING CHANGE: `createValidationHook` throws the rejection instead of
answering it, so an app passing it to `OpenAPIHono` also needs
`createErrorHandler` as its `onError`; without one hono answers the
rejection with a text 500. Every error document the handler renders
carries `jsonapi: { version: '1.1' }`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git add -- packages/server/src/request-invalid.ts
git commit -F "$SCRATCH/task3-msg.txt" -- packages/server/src/request-invalid.ts packages/server/src/validation-hook.ts packages/server/src/validation-hook.spec.ts packages/server/src/error-handler.ts packages/server/src/error-handler.spec.ts packages/server/src/index.ts packages/server/README.md
git show --stat --format= HEAD
```

Expected: the hook's gate prints `Successfully ran targets lint, typecheck, build, test for 12 projects`,
and the stat lists paths under `packages/server/` only.

---

### Task 4: response - the root lists its names

**Files:**

- Modify: `packages/response/src/index.ts`
- Modify: `packages/response/src/errors/to-error-document.ts` (delete the alias)
- Modify: `packages/response/README.md:54-196` (sections "Errors", "A fronted service's failure", "Exports")

**Interfaces:**

- Consumes: every name from Tasks 1 and 2.
- Produces: the root list below; no `buildErrorDocument`, no `JSON_API_VERSION`, no serializer
  functions or schema consts except `errorDocumentSchema`.

- [ ] **Step 1: Delete the alias and see what still names it**

Delete these lines from the end of `packages/response/src/errors/to-error-document.ts`:

```ts
/** @deprecated Use {@link toErrorDocument}. */
export const buildErrorDocument = toErrorDocument;
```

Run: `rg -n 'buildErrorDocument' packages --glob '!**/CHANGELOG.md' --glob '!**/dist/**' --glob '!**/out-tsc/**' --glob '!**/node_modules/**'`
Expected: hits in `packages/response/README.md` only (Step 3 rewrites them).

- [ ] **Step 2: List the root**

Replace the whole of `packages/response/src/index.ts`:

```ts
/**
 * The response half of the HTTP contract, in the one wire spelling this house answers: a JSON:API document.
 */
export { errorResponse, listResponse, okResponse, type JsonApiResponse } from './api-response.js';
export type { CollectionDocument, Relationship, ResourceDocument, ResourceObject } from './document.js';
export { declaredDocumentShape, type DeclaredDocumentShape } from './document-shape.js';
export {
  createDomainErrorResolver,
  defineErrorMap,
  errorEntry,
  type DomainErrorAnswer,
  type DomainErrorEntry,
} from './domain-error-resolver.js';
export type { DomainErrorMap, ErrorClass, UpstreamErrorMap } from './error-map.js';
export {
  BASE_ERROR_CODES,
  errorDocumentSchema,
  JsonApiError,
  toErrorDocument,
  toErrorObject,
  type ErrorDocument,
  type ErrorLinks,
  type ErrorObject,
  type ErrorSource,
  type ErrorStatus,
  type JsonApiErrorInit,
  type ResolvedError,
} from './errors/index.js';
export { JSON_API_MEDIA_TYPE } from './media-type.js';
export type { JsonApiObject, Link, Meta, PaginationLinks, ResourceIdentifier, ResourceLinks } from './primitives.js';
export { toMany, toOne, type RelatedResource, type RelationshipDef } from './relationship.js';
export { jsonApiResource, type JsonApiResource, type ResourceOptions } from './resource.js';
export type { CollectionExtras, RequestedDocumentShape, ResourceSerializer, Row } from './serialize.js';
export { createUpstreamErrorTranslator, type UpstreamErrorAnswer } from './upstream-error.js';
```

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/response @zeroxsolutions/server @zeroxsolutions/jsonapi`
Expected: `Successfully ran targets lint, typecheck, build, test for 3 projects`.

Run from `packages/response`: `node --input-type=module -e "import('@zeroxsolutions/response').then((m) => console.log(Object.keys(m).sort().join(',')))"`
Expected: `BASE_ERROR_CODES,JSON_API_MEDIA_TYPE,JsonApiError,createDomainErrorResolver,createUpstreamErrorTranslator,declaredDocumentShape,defineErrorMap,errorDocumentSchema,errorEntry,errorResponse,jsonApiResource,listResponse,okResponse,toErrorDocument,toErrorObject,toMany,toOne`

- [ ] **Step 3: Rewrite the three README sections**

In `packages/response/README.md`, replace everything from the line `## Errors` down to (not including)
the line `` `zod` is the only peer. `hono` left with the plain spelling: nothing here needs its `` with:

````md
## Errors

The domain raises a plain `Error` subclass carrying only domain data; the transport decides what it
means on the wire, from a table keyed on the error's **constructor identity**.

```ts
// entrypoints/http/error-map.ts - the transport's type -> wire table
import { defineErrorMap, errorEntry } from '@zeroxsolutions/response';

export const academicsErrors = defineErrorMap([
  errorEntry(ClassNotFound, { status: 404, title: 'Not Found', code: 'academics.class.not_found' }),
  errorEntry(ClassFull, {
    status: 409,
    title: 'Conflict',
    code: 'academics.class.full',
    meta: (error) => ({ capacity: error.capacity }), // `capacity` is typed off ClassFull
  }),
]);
```

Map membership is the discriminator between a known failure and a bug: an error type the map does not
name answers `500` carrying nothing of itself, so a forgotten entry is loud rather than a lenient 4xx. A
subclass of a mapped class is not mapped either - the lookup is identity, never `instanceof`.

An answer is `{ status, title, code }`, all three required: an error object needs a `title`, and the
`code` is this transport's own word for the failure, never the domain's. `errorEntry` infers the class, so
an answer's optional members read what that class carries:

- `meta` renders the error's own data a client acts on, in the member the standard gives it, rather than
  a `detail` a client would have to parse;
- `source` names the request slot to blame;
- `links` points at a page about the problem.

The rendered error object carries the error's `message` as `detail`.

The `onError` handler itself is not in this package. It is a `hono` `ErrorHandler`, and keeping it out is
what leaves this one with no framework peer: `createErrorHandler` and `createValidationHook` ship from
`@zeroxsolutions/server`, and the map reaches the handler through `createDomainErrorResolver(map)`.

```ts
// entrypoints/http/app.ts - one central onError per transport
import { createDomainErrorResolver } from '@zeroxsolutions/response';
import { createErrorHandler } from '@zeroxsolutions/server';

app.onError(
  createErrorHandler({
    namespace: 'academics', // every code THESE handlers mint carries it, so one surface has one vocabulary
    category: ['academics', 'http'],
    resolve: createDomainErrorResolver(academicsErrors),
  }),
);
```

`JsonApiError` is for a failure whose wire answer is already decided at the throw site - a guard refusing
a caller, or a gateway translating what a fronted service returned. It takes a `BASE_ERROR_CODES` entry
for its `{ status, title }` and this transport's own `code` beside it, and may carry `detail`, `source`,
`links` and `meta`.

```ts
throw new JsonApiError({ ...BASE_ERROR_CODES.FORBIDDEN, code: '<context>.forbidden' });
// the spread FIRST: the entry carries no `code` today, and the explicit one has to win the day it does
```

Every error document renders through `toErrorDocument`, which stamps `jsonapi: { version: '1.1' }` as a
success document carries it. No producer sets an error object's `id`: the handler stamps the request id,
so a client quotes the id the request's log lines carry.

## A fronted service's failure

A gateway never re-emits the body a service below it rendered: that `code` names a namespace the public
contract never declared, and that message was written for the gateway, which is the service's only caller.
So the gateway owns a **second** map - keyed by the upstream `code`, because a rendered document carries no
class and `defineErrorMap` resolves by constructor identity, which cannot reach one.

It is a plain object, not a `Map`: the key is a string the source spells literally, so an object literal
already carries the lookup and the literal keys. An entry earns its place by producing an answer no other
entry produces - two keys reaching one `{ status, code }` is the fallback's job.

```ts
// entrypoints/http/error-map.ts - the gateway answers in ITS OWN vocabulary, and the status moves with it:
// a lifecycle the public contract never published is no conflict to the caller, it is an absence.
import {
  createUpstreamErrorTranslator,
  type Meta,
  type UpstreamErrorAnswer,
  type UpstreamErrorMap,
} from '@zeroxsolutions/response';

// 502, not 500: reaching the fallback means the gateway did not RECOGNISE what its dependency said, which is
// what 502 states - 500 would claim the gateway itself broke, and a client retries the two differently.
export const PLACE_UPSTREAM_FALLBACK = {
  status: 502,
  title: 'Bad Gateway',
  code: 'api.upstream_failed',
} as const satisfies UpstreamErrorAnswer;

export const PLACE_UPSTREAM_ERRORS = {
  'place.place.not_published': {
    status: 404,
    title: 'Not Found',
    code: 'api.place.unavailable',
    detail: 'This place is not available.',
  },
  'place.place.full': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.full',
    // the return type is spelled: a callback in an object checked by `satisfies` alone is not a typed function
    // expression to @typescript-eslint/explicit-function-return-type
    meta: (upstream): Meta | undefined => {
      const parsed = placeFullMetaSchema.safeParse(upstream); // what the service promises, and nothing else
      return parsed.success ? parsed.data : undefined;
    },
  },
} satisfies UpstreamErrorMap;

export const translatePlaceUpstreamError = createUpstreamErrorTranslator(
  PLACE_UPSTREAM_ERRORS,
  PLACE_UPSTREAM_FALLBACK,
);
```

A route throws what the translator returns, so the one `onError` renders it like every other failure:

```ts
// entrypoints/http/routes/places.ts - the route declares EVERY status it can emit, including its own 500, or
// `ok` has nothing to narrow to. `ok` is typed `U extends SuccessStatusCode ? true : false` per declared
// status (hono@4.13.3 dist/types/client/types.d.ts:108), so `!ok` IS the error arm - a `status !== 200` test
// calls a declared 201 or 204 a failure.
import type { ErrorDocument } from '@zeroxsolutions/response';

const upstream = await c.var.place.v1.places[':placeId'].$get({ param });
if (!upstream.ok) {
  const body: ErrorDocument = await upstream.json();
  throw translatePlaceUpstreamError(body);
}
```

The translator reads the code off the document's FIRST error object, because `createErrorHandler` renders
exactly one error per failure. Of that error it keeps only what an answer's `meta` reads: its `source`
pointers name the SERVICE's request shape, not the one this caller sent, so echoing them would point a
client at members it has no way to correct.

A `meta` callback returns its parse, never `upstream` as received - the schema is what keeps a member the
service adds later from crossing. Returning `undefined` answers the fallback: a mapped code missing the
data its contract promises is an answer the gateway does not recognise.

A request the route's own schema rejects reaches that same `onError`. `@hono/zod-validator` (0.9.0)
answers a rejected parse with its own `c.json(result, 400)` unless a hook answers or throws first, so
`createValidationHook` is passed to the constructor, and it throws the rejection for `createErrorHandler`
to render.

```ts
// entrypoints/http/app.ts - the same shape for a request the route's own schema rejects
import { createValidationHook } from '@zeroxsolutions/server';

const app = new OpenAPIHono<AppEnvironment>({
  defaultHook: createValidationHook<AppEnvironment>({ namespace: 'academics' }),
});
```

It reads the status off the validation target - a `json` or `form` target is `422`, a
param/query/header/cookie one is `400` - and renders **every** offending member as its own error object,
not just the first. The target is the validator's own fact rather than a product's choice, so nothing here
is configurable: an option would let two transports answer one failure two ways, which is the uniformity
this package exists to hold.

It locates each issue by the slot it was read from: a body member as `source.pointer`, a query member as
`source.parameter`, a header as `source.header`. A path segment gets `meta` instead - the spec defines
those three members and none of them means a path segment, so borrowing one would say something false.

## Exports

One root, no subpath, and `src/index.ts` lists every name it publishes:

- `okResponse` / `listResponse` / `errorResponse`, the `JsonApiResponse` they return (exported so a
  consumer's declaration emit can name it), and `errorDocumentSchema`, which `errorResponse` returns
  inside it;
- the resource declaration - `jsonApiResource`, `toOne` / `toMany`, `declaredDocumentShape` - and the
  types their signatures name;
- the error document's types, `JsonApiError`, `BASE_ERROR_CODES`, `toErrorObject` / `toErrorDocument`;
- `defineErrorMap` / `errorEntry` / `createDomainErrorResolver` and `createUpstreamErrorTranslator`, with
  the answer, entry and map types they take;
- `JSON_API_MEDIA_TYPE`.

The document and resource-object schemas, the link and identifier primitives and the serializer
functions are what `jsonApiResource` is built from, and the root does not publish them: a resource's own
`document`, `collectionDocument`, `serialize` and `serializeMany` are the one way to declare and render a
document.
````

- [ ] **Step 4: Check the retired names and the ASCII rule**

Run: `rg -n 'buildErrorDocument|toUpstreamError|ErrorCodeMeta|ErrorRegistry|ErrorLike|UpstreamErrorMeta|\bErrorMeta\b|\bErrorMap<' packages --glob '!**/CHANGELOG.md' --glob '!**/dist/**' --glob '!**/out-tsc/**' --glob '!**/node_modules/**'`
Expected: no output.

Run: `grep -nP '[^\x00-\x7F]' packages/response/README.md packages/response/src/index.ts packages/response/src/errors/to-error-document.ts`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
cat > "$SCRATCH/task4-msg.txt" <<'EOF'
refactor(response)!: list the names the package root publishes

Why: the root re-exported every module with `export *`, so the
serializer functions and schema builders `jsonApiResource` is made of
were public beside it - a second way to declare and render a document -
and nothing at the boundary said which leaving name is a value.

BREAKING CHANGE: the root no longer exports `createSerializer`,
`serializeResource`, `serializeCollection`, `reachableResources`,
`resourceObjectSchema`, `resourceDocumentSchema`,
`collectionDocumentSchema`, `relationshipSchema`, `relationshipsSchema`,
`linkSchema`, `metaSchema`, `resourceLinksSchema`, `paginationLinksSchema`,
`resourceIdentifierSchema`, `jsonApiObjectSchema`, `errorSourceSchema` or
`errorObjectSchema`. Their inferred types stay; a resource's own
`document`, `collectionDocument`, `serialize` and `serializeMany` replace
the rest.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git commit -F "$SCRATCH/task4-msg.txt" -- packages/response/src/index.ts packages/response/src/errors/to-error-document.ts packages/response/README.md
git show --stat --format= HEAD
```

Expected: the hook's gate prints `Successfully ran targets lint, typecheck, build, test for 12 projects`.

---

### Task 5: jsonapi - both entries list their names, and `./client` is a folder

**Files:**

- Move: `packages/jsonapi/src/lib/deserialize/{deserialize.ts,deserialize.spec.ts,read-document.ts,read-document.spec.ts}` -> `packages/jsonapi/src/client/`
- Move: `packages/jsonapi/src/lib/failure/{api-error.ts,api-error.spec.ts}` -> `packages/jsonapi/src/client/`
- Delete: `packages/jsonapi/src/lib/deserialize/index.ts`, `packages/jsonapi/src/lib/failure/index.ts`, `packages/jsonapi/src/client.ts`
- Create: `packages/jsonapi/src/client/index.ts`
- Modify: `packages/jsonapi/src/index.ts`
- Modify: `packages/jsonapi/package.json` (the `./client` export)
- Modify: `packages/jsonapi/README.md:29`

**Interfaces:**

- Produces: root `negotiateJsonApi`; `./client` `deserializeDocument`, `readResource`,
  `readCollection`, `readRelated`, `ApiError`, and the types `Resource`, `Collection`, `ResourceOf`,
  `CollectionOf`.

- [ ] **Step 1: Record what `./client` publishes today**

Run from `packages/jsonapi`: `pnpm nx build @zeroxsolutions/jsonapi && node --input-type=module -e "import('@zeroxsolutions/jsonapi/client').then((m) => console.log(Object.keys(m).sort().join(',')))"`
Expected: `ApiError,deserializeDocument,readCollection,readRelated,readResource`

- [ ] **Step 2: Move the modules**

```bash
mkdir -p packages/jsonapi/src/client
for f in deserialize.ts deserialize.spec.ts read-document.ts read-document.spec.ts; do git mv "packages/jsonapi/src/lib/deserialize/$f" "packages/jsonapi/src/client/$f"; done
for f in api-error.ts api-error.spec.ts; do git mv "packages/jsonapi/src/lib/failure/$f" "packages/jsonapi/src/client/$f"; done
git rm -q packages/jsonapi/src/lib/deserialize/index.ts packages/jsonapi/src/lib/failure/index.ts packages/jsonapi/src/client.ts
rg -n "from '\.\./|from '\./" packages/jsonapi/src/client
```

Expected from the `rg`: only `./deserialize.js`, `./read-document.js` and `./api-error.js` - every
import inside the moved files already names a sibling, so none changes.

- [ ] **Step 3: List both entries and point the map at the folder**

Create `packages/jsonapi/src/client/index.ts`:

```ts
/**
 * The client half of the standard: the document a response carries, flattened once, and the failure a caller throws.
 */
export { ApiError } from './api-error.js';
export { deserializeDocument } from './deserialize.js';
export {
  readCollection,
  readRelated,
  readResource,
  type Collection,
  type CollectionOf,
  type Resource,
  type ResourceOf,
} from './read-document.js';
```

Replace the whole of `packages/jsonapi/src/index.ts`:

```ts
export { negotiateJsonApi } from './lib/negotiation/index.js';
```

In `packages/jsonapi/package.json`, replace the `./client` entry with:

```json
    "./client": {
      "types": "./dist/client/index.d.ts",
      "import": "./dist/client/index.js",
      "default": "./dist/client/index.js"
    }
```

In `packages/jsonapi/README.md`, line 29, replace
``| `@zeroxsolutions/jsonapi` | services, gateway | `parseMediaType` / `isJsonApiWithDisallowedParams`, and `negotiateJsonApi` - the whole decision,``
with
``| `@zeroxsolutions/jsonapi` | services, gateway | `negotiateJsonApi` - the whole decision,``
leaving the rest of the row as it is.

- [ ] **Step 4: Build clean and read both entries**

```bash
rm -rf packages/jsonapi/dist
pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/jsonapi @zeroxsolutions/server
cd packages/jsonapi
node --input-type=module -e "import('@zeroxsolutions/jsonapi/client').then((m) => console.log(Object.keys(m).sort().join(',')))"
node --input-type=module -e "import('@zeroxsolutions/jsonapi').then((m) => console.log(Object.keys(m).sort().join(',')))"
ls dist/client
cd ../..
```

Expected: `Successfully ran targets lint, typecheck, build, test for 2 projects`; then
`ApiError,deserializeDocument,readCollection,readRelated,readResource` (identical to Step 1); then
`negotiateJsonApi`; and `dist/client` holds `index.js` and `index.d.ts`.

- [ ] **Step 5: Commit**

```bash
cat > "$SCRATCH/task5-msg.txt" <<'EOF'
refactor(jsonapi)!: list the names each entry publishes

Why: the root re-exported `parseMediaType` and
`isJsonApiWithDisallowedParams`, which only `negotiateJsonApi` calls, and
the `./client` entry was a file re-exporting two folders, so the code it
publishes sat in modules no boundary named.

BREAKING CHANGE: the root no longer exports `parseMediaType`,
`isJsonApiWithDisallowedParams` or `ParsedMediaType`; `negotiateJsonApi`
is the negotiation decision. `./client` publishes the same names as
before, from `dist/client/index.js`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
git add -- packages/jsonapi/src/client/index.ts
git commit -F "$SCRATCH/task5-msg.txt" -- packages/jsonapi
git status --short packages/jsonapi
git show --stat --format= HEAD
```

Expected: the hook's gate prints `Successfully ran targets lint, typecheck, build, test for 12 projects`;
`git status` prints nothing for `packages/jsonapi`; the stat lists the six renames, the three deletions,
`src/client/index.ts`, `src/index.ts`, `package.json` and `README.md`, all under `packages/jsonapi/`.

---

### Task 6: Land, release and publish (controller)

**Files:** none authored; `nx release` writes the versions, changelogs, commits and tags.

- [ ] **Step 1: Land the branch on master**

```bash
git fetch origin
git merge-base --is-ancestor origin/master refactor/error-document && echo BASE-CURRENT
git switch master
git merge --ff-only refactor/error-document
git branch -d refactor/error-document
```

Expected: `BASE-CURRENT`. Without it another session pushed to master; rebase the branch onto
`origin/master` and rerun Step 2 before releasing, because the release commit and tags are written on
top of whatever master holds.

- [ ] **Step 2: The gate from a clean state**

```bash
find . -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
LOG="$SCRATCH/gate-release.log"
pnpm nx run-many -t lint typecheck build test --skip-nx-cache | tee "$LOG"
grep -q 'Successfully ran targets lint, typecheck, build, test for 12 projects' "$LOG" && echo GATE-GREEN
```

Expected: `GATE-GREEN`.

- [ ] **Step 3: Read the versioning half of a dry run**

Run: `pnpm nx release --dry-run 2>&1 | tee "$SCRATCH/release-dry.log"`
Expected: the versioning half bumps `@zeroxsolutions/response`, `@zeroxsolutions/server` and
`@zeroxsolutions/jsonapi` for breaking changes and no other project. A fourth project bumping stops the
task until its cause is read (`CLAUDE.md`, "Two things widen a release").

- [ ] **Step 4: Release**

Run: `pnpm nx release --yes 2>&1 | tee "$SCRATCH/release.log"`
Expected: three versions written, three changelog entries, a `chore(release): publish` commit, three tags,
and three successful publishes. Record the three versions from the log; nothing downstream predicts them.

- [ ] **Step 5: Read the published tarballs**

From the publish half of `$SCRATCH/release.log`, read each tarball's file listing:

- response: holds `dist/errors/to-error-document.js`, and no `build-error-document`;
- jsonapi: holds `dist/client/index.js`, and no `dist/client.js`, `dist/lib/deserialize` or `dist/lib/failure`;
- server: holds `dist/request-invalid.js`.

- [ ] **Step 6: Push**

```bash
git push origin master
git push origin '@zeroxsolutions/response@<response version>' '@zeroxsolutions/server@<server version>' '@zeroxsolutions/jsonapi@<jsonapi version>'
```

The three versions are the ones Step 4 printed.

---

### Task 7: agent-plugins - teach the skills (controller)

Repository `/Users/tus/ZeroXSolutions/agent-plugins`, branch master, no hook. Invoke
`gundam:authoring-doctrine` and `gundam:writing-plain-ascii` before editing. `<response>` and `<server>`
below are the versions Task 6 printed.

**Files:**

- Modify: `plugins/gundam/skills/composing-a-hono-app/SKILL.md:130-142, 285-296, 330-409, 415`
- Modify: `plugins/gundam/skills/writing-typescript/SKILL.md:336-364`
- Modify: `plugins/gundam/skills/calling-another-service/SKILL.md:72-145`
- Modify: `plugins/gundam/skills/composing-house-packages/SKILL.md:39`
- Modify: `plugins/gundam/skills/releasing-a-library/SKILL.md:121-123, 334`

- [ ] **Step 1: The container condition** (`composing-a-hono-app` 130-142, 285-296, 415)

Replace lines 130-142 (from `**Register what the request decides; let everything else self-register.**`
through the closing `</Bad>`) with:

````md
**The container holds what a test replaces or pins: a value that does I/O (a database, a service
binding, a queue, a model), holds state (a unit of work), is nondeterministic (a clock, an id
generator), or is decided by the request (the request id, a value read off `c.env`).** Logic over
constants - an error map, a translator, a schema, a domain rule - is imported where it is used, and its
test runs the real thing.

That is Cosmic Python's line. Its domain model is "entirely free of dependencies and side effects", and
dependency injection provides "those services with stateful components" (chapter 3 at `5574eb4`, "So
Which Do We Use In This Book?"). An imported `email.send` becomes an injected dependency because every
test reaching it has to patch its side effect (chapter 13 at `520d63a`, "Aren't Explicit Dependencies
Totally Weird and Java-y?"), and its Flask entrypoint maps `OutOfStock` and `InvalidSku` to a 400 inline,
importing both (chapter 4).

**A `register` call here supplies what the container cannot construct itself** - a value built from the
request, or a port's object literal like `systemClock`. A class carrying `@injectable({ token })`
registers itself.

<Good>
```ts
container.register(TOKENS.DATABASE, { useValue: db });   // built from c.env, which only the request has
```
</Good>

<Bad>
```ts
container.register(TOKENS.<ENTITY>_REPOSITORY, { useValue: new <Entity>Repository(db) });
```
Each concrete carries its own `@injectable({ token })`, so a repository or handler is wired by
existing rather than by a line here - and this line is a second place to keep in step with its
constructor.
</Bad>
````

Replace the body of `### When NOT to reach for the container` (lines 287-296) with:

```md
The condition is the one under "The database client is built per invocation": I/O, state,
nondeterminism, or a value the request decides. A value meeting none of the four gets no token, because a
token buys a runtime lookup for what could have been a compile-time import.

Every adapter meets it: it holds a binding or a client only the entrypoint has, registered under its own
token for the adapter to `@inject`. The form that gives it is `writing-typescript`'s.

An error map, the resolver and translator built over one, a schema, a pure function and a value object's
rule meet none of the four. Each is imported, a pure function's collaborator is a parameter, and giving any
of them a token moves a compile error to runtime for nothing.
```

Replace checklist line 415 `- [ ] Every \`register\` in \`dependencies.ts\` is a value the request decided` with:

```md
- [ ] Every `register` in `dependencies.ts` supplies what the container cannot construct: a value built from the request, or a port's object literal
- [ ] No error map, translator or schema has a token; each is imported
```

- [ ] **Step 2: The form** (`writing-typescript` 336-364)

Insert directly below `### The TypeScript form, not the class diagram`:

```md
**Whether a seam is a class is decided by the container and the dispatcher, before any pattern.** What
goes into the container is `composing-a-hono-app`'s condition. Given that:

| The seam is...                                            | Its form                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| a port the container holds                                | an `I<Concern>` interface, because a fake takes its place in a test                                                                  |
| that port's implementation, constructed by the container  | a class carrying `@injectable({ token })`, because the decorator attaches to a class                                                 |
| a value an entrypoint hands the container with `useValue` | whatever satisfies the port - `@zeroxsolutions/cosmic`'s `systemClock: IClock` (`src/lib/clock.ts`) is an object literal             |
| a message the bus routes, or an error a map keys          | a class - `MessageBus` finds a handler by `command.constructor` (`src/lib/message-bus.ts`), and `defineErrorMap` keys by constructor |
| anything else a caller calls or passes                    | the form the table below gives                                                                                                       |

Injection does not make a dependency a class: Cosmic Python chapter 13 at `520d63a` ("Two types of
dependencies") injects its unit of work as an abstract base class, and `send_mail` and `publish` as plain
callables.
```

Below the pattern table, after `| Mediator | a message bus |` and its blank line, insert:

```md
The Command row is a deferred call a caller holds, like an undo stack's entry - not the message the bus
routes, which the table above makes a class.
```

Replace the paragraph beginning `**Adapter is absent from that column, and the container is why.**` with:

```md
**Adapter is absent from that column** because an adapter is a port's implementation the container
constructs, so it takes the form `lib/adapters/` gives it, `<Vendor><Concern> implements I<Concern>`,
with its client passed to the constructor. A factory returning an object literal cannot self-register, and
the `useValue` that stands in for it puts the wiring back in the entrypoint the decorator exists to keep
it out of.
```

- [ ] **Step 3: The upstream recipe** (`calling-another-service` 72-145)

Replace the fence under `## A fronted service's error is TRANSLATED` (the one beginning
`// entrypoints/http/error-map.ts - beside the class map, one export per fronted service`) with:

```ts
// entrypoints/http/error-map.ts - beside the class map, one translator per fronted service
import {
  createUpstreamErrorTranslator,
  type Meta,
  type UpstreamErrorAnswer,
  type UpstreamErrorMap,
} from '@zeroxsolutions/response';

// the fallback is a named constant here, because every answer this service reaches shares it
export const <SERVICE>_UPSTREAM_FALLBACK = {
  status: 502,
  code: '<gateway>.upstream_failed',
  title: 'Bad Gateway',
  detail: '<what an operator needs, not the upstream text>',
} as const satisfies UpstreamErrorAnswer;

export const <SERVICE>_UPSTREAM_ERRORS = {
  '<service>.<entity>.not_published': {
    status: 404, code: '<gateway>.<entity>.unavailable', title: 'Not Found',
    detail: '<what THIS caller can do>',
  },
  '<service>.<entity>.<reason>': {
    status: 409, code: '<gateway>.<entity>.<reason>', title: 'Conflict',
    meta: (upstream): Meta | undefined => {   // spelled: `satisfies` alone does not type it for explicit-function-return-type
      const parsed = <reason>MetaSchema.safeParse(upstream);   // the gateway's schema: what the service promises, ids encoded
      return parsed.success ? parsed.data : undefined;
    },
  },
} satisfies UpstreamErrorMap;

export const translate<Service>UpstreamError = createUpstreamErrorTranslator(<SERVICE>_UPSTREAM_ERRORS, <SERVICE>_UPSTREAM_FALLBACK);
```

Directly after `A lifecycle the public contract never published is an **absence** to this caller, not a conflict:` and its `` `404`, not `409`. `` line, insert:

```md
**A member of the upstream error survives only through an answer's `meta`.** The callback parses what the
service's contract promises, encoding ids for this wire, and returns what the parse produced - never
`upstream` as received, because the schema is what keeps a member the service adds later from crossing.
`undefined` answers the fallback: a mapped code missing the data its contract promises is an answer the
gateway does not recognise. An answer with no callback renders none of the upstream `meta`, `source`,
`detail` or `links` (`@zeroxsolutions/response@<response>`).

**One translator per map-and-fallback pair, declared beside the map**, named `translate` plus the map's
name in PascalCase with `Errors` made singular. The route imports it - see `composing-a-hono-app` for why
it holds no token.
```

Replace the fence under `### Reading the upstream response` with:

```ts
// entrypoints/http/routes/<entities>.ts
import type { ErrorDocument } from '@zeroxsolutions/response';
import { translate<Service>UpstreamError } from '../error-map.js';

const upstream = await c.var.<service>.<entity>.$post({ param, json });
if (!upstream.ok) {
  const body: ErrorDocument = await upstream.json();
  throw translate<Service>UpstreamError(body);
}
return c.json(await upstream.json(), upstream.status);
```

Replace the sentence `The upstream's \`fields\` name the SERVICE's request shape rather than the one this caller sent, so they are dropped.` with:

```md
The translator reads the document's first error, because `createErrorHandler` renders one per failure;
a service answers several only for a rejected parse. The upstream's `source` names the SERVICE's request
shape rather than the one this caller sent, so it is dropped.
```

- [ ] **Step 4: The import line** (`composing-house-packages` 39)

Replace `import { defineErrorMap, toUpstreamError, type UpstreamErrorMap } from '@zeroxsolutions/response';` with:

```ts
import { createUpstreamErrorTranslator, defineErrorMap, errorEntry } from '@zeroxsolutions/response';
```

- [ ] **Step 5: The error map recipe** (`composing-a-hono-app` 330-409)

Replace the fence beginning `// entrypoints/http/error-map.ts` under `## The error map, and one rendering seat` with:

```ts
// entrypoints/http/error-map.ts
import { defineErrorMap, errorEntry } from '@zeroxsolutions/response';
import { <Entity>NotFound, <Entity>TransitionNotAllowed } from '../../lib/domain/index.js';

export const <context>Errors = defineErrorMap([
  errorEntry(<Entity>NotFound, { status: 404, title: '<Entity> Not Found', code: '<context>.<entity>.not_found' }),
  errorEntry(<Entity>TransitionNotAllowed, {
    status: 409,
    title: 'Illegal <Entity> Transition',
    code: '<context>.<entity>.illegal_transition',
    meta: (error) => ({ from: error.from, to: error.to }),   // typed off the class errorEntry infers
  }),
]);
```

Replace the paragraph `An entry is a plain \`[ErrorClass, meta]\` tuple. ...`through the line before the`QueryNotPermitted` fence with:

```md
Every entry is `errorEntry(<Class>, { status, title, code })`, all three required, and `defineErrorMap`
takes no other shape (`@zeroxsolutions/response@<response>`). `code` is namespaced
`<context>.<entity>.<reason>`, so a client can switch on it without two contexts colliding on
`not_found`; `title` is Title Case because it is human-facing text, not an identifier.

`errorEntry` infers the class, so an answer's callbacks read the members that class has. `meta` carries
the error's own data a client acts on, like the transition above; `source` names the request slot to
blame:
```

Delete the paragraph beginning `` `title` required and `code` optional reads the opposite way round ``.

Replace the paragraph beginning `The handler dispatches in one order:` with:

```md
The handler dispatches in one order: the `resolve` hook, then a request the validation hook rejected,
then a `JsonApiError` as thrown, then the status alone with the failure logged
(`@zeroxsolutions/server@<server>`). So an error that already carries its own answer needs no map entry
at all.
```

Replace the paragraph beginning `**A rejected parse never reaches \`onError\`.**` with:

```md
**A rejected parse reaches `onError` because the hook throws it.** `@hono/zod-validator` 0.9.0 answers
`return c.json(result, 400)` unless a hook answers or throws first, so `createValidationHook` is passed to the app
constructor, and it throws its rejection - one error object per offending field - for
`createErrorHandler` to render. An app with the hook and no `createErrorHandler` answers that throw with
hono's text 500.
```

Replace the fence under `### The spec derives the set from the barrel` with:

```ts
// entrypoints/http/error-map.spec.ts
const raisable = [...Object.values(<context>DomainErrors), ...TOOLKIT_ERRORS];
expect(raisable.filter((E) => !(<context>Errors.has(E)))).toEqual([]);
expect(raisable).toHaveLength(<context>Errors.size); // an empty barrel passes the line above having checked nothing
```

and add after the paragraph that follows it (`**Off the declaring barrel, never a maintained list** ...`):

```md
Membership is read off the map, never through the resolver: an answer whose `meta` reads the class's
fields (`[...error.days]`) throws on an instance built without them.
```

Add to the Verification Checklist:

```md
- [ ] Every error map entry is `errorEntry(<Class>, { status, title, code })`
```

- [ ] **Step 6: The subpath line** (`releasing-a-library` 121-123, 334)

Replace lines 121-123 with:

```md
**Code a consumer must not load is split into its own folder and subpath**, along the line between what
may load and what may not, and each entry re-exports its folder. Which names an entry lists is
`starting-a-bounded-context`'s.

This line once also said an entry listing only some of a folder's names had split that folder wrong. That answered
what a root lists a second way, and with two answers `@zeroxsolutions/response`, `server` and `jsonapi`
kept `export *` on every line of their roots (`packages/*/src/index.ts` at zeroxsolutions `561af90`), so a
helper only a sibling imported had no way off the surface.
```

Replace checklist line 334 with:

```md
- [ ] Code a consumer must not load sits in its own folder and subpath
```

- [ ] **Step 7: Check and commit**

````bash
cd /Users/tus/ZeroXSolutions/agent-plugins/plugins/gundam/skills
grep -rn 'toUpstreamError\|UpstreamErrorMeta\|\[ErrorClass, meta\]\|Object.create(E.prototype)\|hand-picked subset' . ; echo "retired: $?"
grep -nP '[^\x00-\x7F]' composing-a-hono-app/SKILL.md writing-typescript/SKILL.md calling-another-service/SKILL.md composing-house-packages/SKILL.md releasing-a-library/SKILL.md; echo "ascii: $?"
for f in composing-a-hono-app writing-typescript calling-another-service composing-house-packages releasing-a-library; do awk '/^```$/{c=NR} /^```[a-z]/ && NR==c+1 {print FILENAME": "NR}' "$f/SKILL.md"; done
````

Expected: `retired: 1`, `ascii: 1`, and no adjacent-fence line printed.

Commit as three changes, each by path with `-F`:

1. `docs(gundam): key the container to what cosmic python injects` - `composing-a-hono-app/SKILL.md` (Step 1 hunks) and `writing-typescript/SKILL.md`. Because Steps 1 and 5 touch one file, commit Steps 1-2 before making Step 5's edits.
2. `docs(gundam): teach the error answers response <response> ships` - `calling-another-service/SKILL.md`, `composing-house-packages/SKILL.md`, `composing-a-hono-app/SKILL.md` (Step 5 hunks).
3. `docs(releasing-a-library): leave what a root lists to one skill` - `releasing-a-library/SKILL.md`.

Each body opens `Why:` with the "Reading it produced" line of its spec entry, and ends with the
`Co-Authored-By` line. Then `git push origin master`.
