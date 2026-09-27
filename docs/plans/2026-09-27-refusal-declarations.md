# Refusal Declarations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `response` and `server` supply the `Retry-After` declaration, the 429 base code and the 406/415 declarations travel hand-wrote, and an unclaimed 500 stops repeating its title as `detail`.

**Architecture:** `errorResponse` takes an optional `{ retryAfterSeconds }` and returns a plain OpenAPI header object. `BASE_ERROR_CODES` gains `TOO_MANY_REQUESTS`, which `createErrorHandler`'s by-status table picks up on its own. `server` exports `NEGOTIATION_RESPONSES` beside `jsonApiContentNegotiation`, and `errorObjectByStatus` sets `detail` only from an `HTTPException`.

**Tech Stack:** TypeScript, zod 4, Hono 4, `@hono/zod-openapi` (dev dependency of `server` only), Vitest via `@nx/vitest`, nx release.

**Spec:** `docs/specs/2026-09-27-refusal-declarations-design.md`

## Global Constraints

- Work in `/Users/tus/ZeroXSolutions/zeroxsolutions/.claude/worktrees/refusal-declarations`, branch `feat/refusal-declarations`. Never commit in `/Users/tus/ZeroXSolutions/zeroxsolutions` itself.
- Run every target through nx: `pnpm nx run @zeroxsolutions/<pkg>:<target>`.
- Every `feat`/`fix` commit touches files under one `packages/<pkg>/` only. No commit changes `pnpm-lock.yaml`, and no dependency is added.
- `retryAfterSeconds` has no default; a value that is not a positive integer throws `RangeError`.
- The emitted header is exactly `{ "description": "Seconds to wait before calling again: <n>", "required": true, "schema": { "type": "integer", "minimum": 1 } }`.
- `NEGOTIATION_RESPONSES` descriptions are verbatim: `'The Accept header names no type this surface answers in'` (406), `'The Content-Type header names a type this surface does not read'` (415).
- `TOO_MANY_REQUESTS: { status: 429, title: 'Too Many Requests' }`, between `UNPROCESSABLE_ENTITY` and `INTERNAL_SERVER_ERROR`.
- Commit messages go in a file passed with `git commit -F <file> -- <paths>`, and end with `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`. The pre-commit hook runs the full gate; never skip it.
- Every authored character is ASCII.
- Never edit a `version` field by hand. Under 0.x a `feat` releases as a patch; read the released numbers off the run.

## Review Focus

1. `errorResponse` called with `{ retryAfterSeconds: Number.NaN }` or `Infinity` must throw, not publish `NaN`; Task 1's spec includes both.
2. A consumer spreading `NEGOTIATION_RESPONSES` into a `createRoute` must still typecheck its chained app; Task 3's spec builds a real `OpenAPIHono` route from it, and `typecheck` reads the spec.
3. An `HTTPException` whose message equals its base title (for example `new HTTPException(404, { message: 'Not Found' })`) keeps omitting `detail` after Task 4; Task 4 pins it.
4. `RetryAfterHeader` must be reachable from the package root, or a consumer emitting declarations for a route that uses the option fails TS4023; Task 1 exports it and its spec imports it from `./index.js`.
5. The `jsonapi` package reads `BASE_ERROR_CODES` for 406/415 and must be unaffected by the new entry; the full-workspace hook gate on Task 2's commit runs `jsonapi`'s suite.

---

### Task 1: `errorResponse` declares a `Retry-After`

**Files:**
- Modify: `packages/response/src/api-response.ts` (the `JsonApiResponse` interface at 13-16, `errorResponse` at 23-26)
- Modify: `packages/response/src/index.ts:4`
- Create: `packages/response/src/api-response.spec.ts`

**Interfaces:**
- Produces: `errorResponse(description: string, options?: { retryAfterSeconds: number }): JsonApiResponse<typeof errorDocumentSchema>`; `export interface RetryAfterHeader { description: string; required: true; schema: { type: 'integer'; minimum: 1 } }`; `JsonApiResponse` gains `headers?: { 'Retry-After': RetryAfterHeader }`. Both types exported from the package root.

- [ ] **Step 1: Write the failing test**

Create `packages/response/src/api-response.spec.ts`:

```ts
import { errorResponse, type RetryAfterHeader } from './index.js';

describe('errorResponse', () => {
  it('declares no header when no wait is given', () => {
    expect(errorResponse('Refused')).not.toHaveProperty('headers');
  });

  it('declares a required Retry-After in whole seconds, naming the wait it was given', () => {
    const header: RetryAfterHeader = {
      description: 'Seconds to wait before calling again: 10',
      required: true,
      schema: { type: 'integer', minimum: 1 },
    };

    expect(errorResponse('Over the ceiling', { retryAfterSeconds: 10 }).headers).toStrictEqual({
      'Retry-After': header,
    });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses %s seconds, which no Retry-After can carry',
    (retryAfterSeconds) => {
      expect(() => errorResponse('Over the ceiling', { retryAfterSeconds })).toThrow(RangeError);
    },
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm nx run @zeroxsolutions/response:test --skip-nx-cache -- src/api-response.spec.ts`
Expected: FAIL. The first case passes; the second fails because `headers` is `undefined`; each `it.each` case fails because nothing throws. `typecheck` would also refuse the `RetryAfterHeader` import, which does not exist yet.

- [ ] **Step 3: Implement**

In `packages/response/src/api-response.ts`, replace the `JsonApiResponse` interface and `errorResponse` with:

```ts
/**
 * An OpenAPI response object for this spelling - one media type, one schema, and the `Retry-After` a
 * refusal that tells its caller how long to wait declares.
 *
 * Exported because a consumer emitting declarations has to NAME it: a route built from these helpers
 * is an exported const whose type mentions it, and a private one fails that emit with TS4023.
 */
export interface JsonApiResponse<S extends ZodType> {
  description: string;
  content: Record<typeof JSON_API_MEDIA_TYPE, { schema: S }>;
  headers?: { 'Retry-After': RetryAfterHeader };
}

/** The `Retry-After` header object a refusal declares: whole seconds, sent on every answer it gives. */
export interface RetryAfterHeader {
  description: string;
  required: true;
  schema: { type: 'integer'; minimum: 1 };
}
```

```ts
/**
 * The response object for a failure status - the `errors[]` document.
 *
 * @param options.retryAfterSeconds - how long a refused caller is told to wait, in whole seconds.
 *   Pass it only where the refusal always sets `Retry-After`, since the header is declared required.
 * @throws {RangeError} when `retryAfterSeconds` is not a positive integer.
 */
export function errorResponse(
  description: string,
  options?: { retryAfterSeconds: number },
): JsonApiResponse<typeof errorDocumentSchema> {
  const response = answers(description, errorDocumentSchema);
  if (!options) {
    return response;
  }

  const { retryAfterSeconds } = options;
  if (!Number.isInteger(retryAfterSeconds) || retryAfterSeconds < 1) {
    throw new RangeError(`retryAfterSeconds must be a positive integer, got ${retryAfterSeconds}`);
  }

  return {
    ...response,
    headers: {
      'Retry-After': {
        description: `Seconds to wait before calling again: ${retryAfterSeconds}`,
        required: true,
        schema: { type: 'integer', minimum: 1 },
      },
    },
  };
}
```

In `packages/response/src/index.ts`, change line 4 to:

```ts
export {
  errorResponse,
  listResponse,
  okResponse,
  type JsonApiResponse,
  type RetryAfterHeader,
} from './api-response.js';
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm nx run @zeroxsolutions/response:test --skip-nx-cache -- src/api-response.spec.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Run the package's gate**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/response --skip-nx-cache > /tmp/refusal-declarations-t1.log 2>&1; grep -E "Successfully ran targets|Failed tasks" /tmp/refusal-declarations-t1.log`
Expected: `Successfully ran targets lint, typecheck, build, test for project @zeroxsolutions/response`.

- [ ] **Step 6: Commit**

Write `.commit-msg.txt`:

```
feat(response): declare a refusal's Retry-After off errorResponse

Why: a consumer whose limiter sets Retry-After had to rebuild the
response object to declare it; travel's two gateways each did.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

Run:

```bash
git add packages/response/src/api-response.ts packages/response/src/api-response.spec.ts packages/response/src/index.ts
git commit -F .commit-msg.txt -- packages/response/src/api-response.ts packages/response/src/api-response.spec.ts packages/response/src/index.ts
rm .commit-msg.txt
git status --short
```

Expected: the status is empty. If it shows `MM` on a committed path, the hook's formatter left the pre-format copy staged; run `git restore --staged <path>` and confirm `git diff HEAD` is empty.

---

### Task 2: `BASE_ERROR_CODES` carries 429

**Files:**
- Modify: `packages/response/src/errors/error-registry.ts:8-19`
- Test: `packages/server/src/error-handler.spec.ts` (new case after `maps a bare HTTPException by status via the base registry`, currently 72-85)

**Interfaces:**
- Produces: `BASE_ERROR_CODES.TOO_MANY_REQUESTS: { status: 429, title: 'Too Many Requests' }`.

- [ ] **Step 1: Write the failing test**

In `packages/server/src/error-handler.spec.ts`, add after the `maps a bare HTTPException by status via the base registry` case:

```ts
  it('maps a bare 429 HTTPException to the base registry title and code', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(429, { message: 'slow down' }), c);

    expect(calls[0].status).toBe(429);
    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '429',
      code: 'test.too_many_requests',
      title: 'Too Many Requests',
      detail: 'slow down',
    });
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/error-handler.spec.ts -t "429"`
Expected: FAIL, received `code: 'test.error'` and `title: 'Error'`.

- [ ] **Step 3: Implement**

In `packages/response/src/errors/error-registry.ts`, add between `UNPROCESSABLE_ENTITY` and `INTERNAL_SERVER_ERROR`:

```ts
  TOO_MANY_REQUESTS: { status: 429, title: 'Too Many Requests' },
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/error-handler.spec.ts -t "429"`
Expected: PASS. The run rebuilds `response` first, because `server:test` depends on its build.

- [ ] **Step 5: Commit, as two commits so each stays inside its package**

Write `.commit-msg.txt`:

```
feat(response): add the 429 status to the base error codes

Why: a consumer answering a rate limit had to spell 429 and its title by
hand, and an unclaimed 429 HTTPException rendered as a bare "Error".

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

Run:

```bash
git add packages/response/src/errors/error-registry.ts
git commit -F .commit-msg.txt -- packages/response/src/errors/error-registry.ts
```

Then write `.commit-msg.txt`:

```
test(server): pin an unclaimed 429 to the base registry's code and title

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

Run:

```bash
git add packages/server/src/error-handler.spec.ts
git commit -F .commit-msg.txt -- packages/server/src/error-handler.spec.ts
rm .commit-msg.txt
git status --short
```

Expected: the status is empty; handle an `MM` entry as in Task 1.

---

### Task 3: `server` declares what negotiation answers

**Files:**
- Modify: `packages/server/src/content-negotiation.ts` (imports at 1-4; the new export after `jsonApiContentNegotiation`)
- Modify: `packages/server/src/index.ts:6`
- Test: `packages/server/src/content-negotiation.spec.ts`

**Interfaces:**
- Consumes: `errorResponse(description, { retryAfterSeconds })` from Task 1.
- Produces: `export const NEGOTIATION_RESPONSES: { readonly 406: JsonApiResponse<...>; readonly 415: JsonApiResponse<...> }` from the `server` root.

- [ ] **Step 1: Write the failing tests**

In `packages/server/src/content-negotiation.spec.ts`, change the imports to:

```ts
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { errorResponse, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { jsonApiContentNegotiation, NEGOTIATION_RESPONSES } from './content-negotiation.js';
```

Append at the end of the file:

```ts
describe('NEGOTIATION_RESPONSES', () => {
  it('declares exactly the statuses the gate answers', async () => {
    const app = appWithNegotiation();
    const answered = [
      (await app.request('/', { headers: { Accept: 'text/html' } })).status,
      (await app.request(write('application/json'))).status,
    ];

    expect(answered.map(String)).toEqual(Object.keys(NEGOTIATION_RESPONSES));
  });

  it('spreads into a route the document then publishes, beside a Retry-After refusal', () => {
    const route = createRoute({
      method: 'get',
      path: '/things',
      responses: {
        200: { description: 'The things', content: { 'application/json': { schema: z.object({ ok: z.boolean() }) } } },
        ...NEGOTIATION_RESPONSES,
        429: errorResponse('Over the ceiling', { retryAfterSeconds: 10 }),
      },
    });
    const app = new OpenAPIHono().openapi(route, (c) => c.json({ ok: true }, 200));

    const operation = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'test', version: '1' } }).paths?.[
      '/things'
    ]?.get;

    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '406', '415', '429']);
    expect(operation?.responses?.['429']).toMatchObject({
      headers: {
        'Retry-After': {
          description: 'Seconds to wait before calling again: 10',
          required: true,
          schema: { type: 'integer', minimum: 1 },
        },
      },
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/content-negotiation.spec.ts`
Expected: FAIL. `NEGOTIATION_RESPONSES` is not exported, so both new cases fail on `undefined`.

- [ ] **Step 3: Implement**

In `packages/server/src/content-negotiation.ts`, change the response import to `import { errorResponse, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';` and append:

```ts
/**
 * The refusals {@link jsonApiContentNegotiation} answers with, for a route to spread into its declared
 * responses, so a status the gate gains is declared wherever it is mounted.
 *
 * @example
 * ```ts
 * responses: { 200: okResponse('The place', placeResource), ...NEGOTIATION_RESPONSES, 500: errorResponse('An unhandled failure') }
 * ```
 */
export const NEGOTIATION_RESPONSES = {
  406: errorResponse('The Accept header names no type this surface answers in'),
  415: errorResponse('The Content-Type header names a type this surface does not read'),
} as const;
```

In `packages/server/src/index.ts`, change line 6 to:

```ts
export { jsonApiContentNegotiation, NEGOTIATION_RESPONSES } from './content-negotiation.js';
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/content-negotiation.spec.ts`
Expected: PASS for the whole file, the two new cases included.

- [ ] **Step 5: Run the package's gate**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/server --skip-nx-cache > /tmp/refusal-declarations-t3.log 2>&1; grep -E "Successfully ran targets|Failed tasks" /tmp/refusal-declarations-t3.log`
Expected: `Successfully ran targets lint, typecheck, build, test for project @zeroxsolutions/server` and the tasks it depends on.

- [ ] **Step 6: Commit**

Write `.commit-msg.txt`:

```
feat(server): declare the refusals content negotiation answers

Why: every route behind jsonApiContentNegotiation declares its 406 and
415 by hand; travel carries the same two lines in 17 route modules.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

Run:

```bash
git add packages/server/src/content-negotiation.ts packages/server/src/content-negotiation.spec.ts packages/server/src/index.ts
git commit -F .commit-msg.txt -- packages/server/src/content-negotiation.ts packages/server/src/content-negotiation.spec.ts packages/server/src/index.ts
rm .commit-msg.txt
git status --short
```

Expected: the status is empty; handle an `MM` entry as in Task 1.

---

### Task 4: An unclaimed 500 carries no `detail`

**Files:**
- Modify: `packages/server/src/error-handler.ts:44`
- Test: `packages/server/src/error-handler.spec.ts` (`maps an unhandled error to a 500 document`, currently 116-128, plus one new case after it)

**Interfaces:**
- None consumed or produced.

- [ ] **Step 1: Write the failing test**

In `packages/server/src/error-handler.spec.ts`, change the assertion in `maps an unhandled error to a 500 document` from `toMatchObject` to:

```ts
    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '500',
      code: 'test.internal_server_error',
      title: 'Internal Server Error',
    });
```

and add after that case:

```ts
  it('omits the detail of an HTTPException whose message only repeats its title', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(404, { message: 'Not Found' }), c);

    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '404',
      code: 'test.not_found',
      title: 'Not Found',
    });
  });
```

- [ ] **Step 2: Run the tests to verify the first fails**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/error-handler.spec.ts`
Expected: FAIL on `maps an unhandled error to a 500 document`, received an extra `detail: 'Internal server error'`. The new 404 case passes already; it pins behaviour the change must keep.

- [ ] **Step 3: Implement**

In `packages/server/src/error-handler.ts`, change line 44 to:

```ts
  const detail = err instanceof HTTPException ? err.message : undefined;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/server:test --skip-nx-cache -- src/error-handler.spec.ts`
Expected: PASS for the whole file.

- [ ] **Step 5: Commit**

Write `.commit-msg.txt`:

```
fix(server): stop repeating an unclaimed 500's title as its detail

Why: the handler meant to drop a detail equal to the title, and wrote
'Internal server error' beside 'Internal Server Error', so every
unclaimed 500 carried a detail that said nothing. A client now reads a
500 with no detail; JSON:API makes the member optional.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

Run:

```bash
git add packages/server/src/error-handler.ts packages/server/src/error-handler.spec.ts
git commit -F .commit-msg.txt -- packages/server/src/error-handler.ts packages/server/src/error-handler.spec.ts
rm .commit-msg.txt
git status --short
```

Expected: the status is empty; handle an `MM` entry as in Task 1.

---

### Task 5: Land and release

Both steps below reach outside this worktree. Stop before each and get an explicit yes from the human.

- [ ] **Step 1: Rebase onto the current master**

```bash
git fetch origin
git rebase origin/master
pnpm nx run-many -t lint typecheck build test --skip-nx-cache > /tmp/refusal-declarations-land.log 2>&1; grep -E "Successfully ran targets|Failed tasks" /tmp/refusal-declarations-land.log
```

Expected: `Successfully ran targets lint, typecheck, build, test for 13 projects`.

- [ ] **Step 2: STOP. Ask the human to approve landing on master, then push**

```bash
git push origin feat/refusal-declarations:master
```

Expected: a fast-forward of `master`. A rejection means `master` moved: repeat Step 1, never force.

- [ ] **Step 3: Dry-run the release from this worktree, which is now clean at `origin/master`**

```bash
git status --short
pnpm nx release --dry-run > /tmp/refusal-declarations-release-dry.log 2>&1; cat /tmp/refusal-declarations-release-dry.log | head -120
```

Expected: an empty status, then a versioning section. Read the versioning half, not the publish half: it lists every package the run bumps, `response` and `server` at least, and every package the fan-out from `response` reaches (`jsonapi` among them). Write the list and each version down.

- [ ] **Step 4: STOP. Show the human that list and get approval to publish, then release**

```bash
pnpm nx release --yes > /tmp/refusal-declarations-release.log 2>&1; tail -60 /tmp/refusal-declarations-release.log
```

Expected: a `chore(release): publish` commit, one tag per bumped package, and a publish line for each. Compare the published set against Step 3's list; any package versioned and tagged but not published is published with `pnpm nx release publish --projects=<that package>`. Report the released numbers as the run printed them.

- [ ] **Step 5: Push the release commit and its tags**

The release config commits and tags locally and pushes nothing, and `origin/master` carries every earlier release's commit and tags, so the next release reads its versions from them.

```bash
git push origin HEAD:master --follow-tags
git ls-remote --tags origin | grep -E "@zeroxsolutions/(response|server)@"
```

Expected: a fast-forward of `master`, and the new `response` and `server` tags listed on the remote.
