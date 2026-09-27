# Refusals a consumer can declare without re-spelling them

Measured at zeroxsolutions `0e7135d`, travel `024f8129`.

## Why

travel#293 made both travel gateways declare the 429 their product ceiling answers, and in doing so
hand-wrote three things these packages should have supplied:

- **A `Retry-After` header on a declared refusal.** `errorResponse(description)` takes a description
  alone, so each gateway builds `{ ...errorResponse(...), headers: z.object({ 'Retry-After': ... }) }`
  itself (`packages/api` and `packages/back-office-api`, `entrypoints/http/error-map.ts`).
- **The 429 status and title.** `response@0.12.1`, the version travel installs, has no 429 in
  `BASE_ERROR_CODES`, so each gateway spells `{ status: 429, title: 'Too Many Requests' }` by hand.
  `910c52d` added it on master, and no release has carried it yet.
- **The 406 and 415 declarations.** `jsonApiContentNegotiation` is what answers both, and 17 travel
  route modules (9 in `packages/api`, 8 in `packages/back-office-api`) each declare them with the same
  two lines, word for word.

Reading `createErrorHandler` for the 500 it renders turned up a fourth. An error nothing claimed is
answered with `detail: 'Internal server error'` beside `title: 'Internal Server Error'`
(`packages/server/src/error-handler.ts:44-49`). The line means to drop a detail equal to the title,
and the two differ only in case, so every such 500 repeats its title.

## `errorResponse` declares a `Retry-After`

```ts
// packages/response/src/api-response.ts
export function errorResponse(
  description: string,
  options?: { retryAfterSeconds: number },
): JsonApiResponse<typeof errorDocumentSchema>;
```

With the option, the response object carries a header the emitted document spells as:

```json
"headers": {
  "Retry-After": {
    "description": "Seconds to wait before calling again: 10",
    "required": true,
    "schema": { "type": "integer", "minimum": 1 }
  }
}
```

Without it, the object is what it is today, so no existing call changes.

- The header is a plain OpenAPI header object, not a zod schema. `response` depends on `zod` alone,
  and `@hono/zod-openapi` takes a response's `headers` as a zod object or a headers object alike.
- `retryAfterSeconds` has no default. How long a refused caller waits is the consumer's ceiling; travel
  answers 60 on `/auth/*` and 10 on `/v1/*`.
- A value that is not a positive integer throws a `RangeError` at the call. The call runs when a route
  module loads, so a wrong constant fails at startup rather than publishing a bad document.
- `required: true` holds because a caller passes the option only where its limiter sets the header. A
  refusal that sometimes omits it is declared without the option.
- `JsonApiResponse` gains `headers?: Record<'Retry-After', RetryAfterHeader>`, and `RetryAfterHeader`
  is exported, for the TS4023 reason the interface's own comment gives.

The option is `retryAfterSeconds` rather than a general `headers` member: a general member would pass
the OpenAPI shape through unchanged and add nothing a consumer cannot write, while `Retry-After` in
seconds is the one header the house's refusals set.

## `BASE_ERROR_CODES` carries 429

`TOO_MANY_REQUESTS: { status: 429, title: 'Too Many Requests' }` is already on master (`910c52d`), so this
release publishes it and adds no code for it. A consumer's answer becomes
`{ ...BASE_ERROR_CODES.TOO_MANY_REQUESTS, code: '<namespace>.rate_limited' }`; the code stays the
consumer's, because each surface has its own namespace.

`createErrorHandler` builds its by-status table from `BASE_ERROR_CODES`, so an `HTTPException` with
status 429 that nothing else claims is answered `<namespace>.too_many_requests` and `Too Many Requests`,
where under 0.12.1 it is `<namespace>.error` and `Error`. `910c52d` carried no spec of that, so this
change adds one.

## `server` declares what negotiation answers

```ts
// packages/server/src/content-negotiation.ts, beside jsonApiContentNegotiation
export const NEGOTIATION_RESPONSES = {
  406: errorResponse('The Accept header names no type this surface answers in'),
  415: errorResponse('The Content-Type header names a type this surface does not read'),
} as const;
```

It is exported from `packages/server/src/index.ts`. The descriptions are travel's, verbatim, so adopting
it changes no text in either gateway's document. It sits beside the middleware because the middleware
decides which statuses exist: a status negotiation adds later is added to both in one change.

## An unclaimed 500 carries no `detail`

`errorObjectByStatus` sets `detail` only from an `HTTPException`'s own message. An error nothing claimed
is answered with `status`, `code` and `title` alone, and with `id` where the transport stamps one. The
error's message still never reaches the client, and the handler's log line still carries it.

This changes what a client reads: a 500 that carried `detail: 'Internal server error'` no longer
carries a `detail`. JSON:API makes `detail` optional, and the removed value repeated the title.

## Tests

- `packages/response/src/api-response.spec.ts` (new): `errorResponse` with no option has no `headers`;
  with `{ retryAfterSeconds: 10 }` it has the header object above; `0`, `-1`, `1.5`, `NaN` and
  `Infinity` each throw `RangeError`.
- `packages/server/src/content-negotiation.spec.ts`: an app declaring a route with
  `...NEGOTIATION_RESPONSES` and `429: errorResponse('...', { retryAfterSeconds: 10 })` emits a
  document whose operation carries 406, 415 and a 429 with that `Retry-After` header; and a request with
  an unacceptable `Accept` and one with an unsupported `Content-Type` are answered 406 and 415, so the
  keys of `NEGOTIATION_RESPONSES` are the statuses the middleware actually answers.
- `packages/server/src/error-handler.spec.ts`: an unclaimed `Error` renders no `detail`; an
  `HTTPException` with a message keeps it as `detail`; an unclaimed `HTTPException(429)` renders
  `<namespace>.too_many_requests` and `Too Many Requests`.

The emitted-document case lives in `server` because `server` already has `@hono/zod-openapi` as a dev
dependency. Adding it to `response` would change `pnpm-lock.yaml`, and a release-triggering commit
touching a file outside every project is attributed to every project.

## Release

One release carries all four. Each commit stays inside its own package directory: `feat(response)` for
the option (the 429 entry's `feat(response)` is already on master), `feat(server)` for
`NEGOTIATION_RESPONSES`, `fix(server)` for the
`detail`. `server` depends on `response`, and `jsonapi` does too, so the version bump fans out; read
the versioning half of the run for every package it bumps, publish each one, and take the released
numbers off the run.

## What travel changes afterwards

A separate travel change, after the release:

- bump `@zeroxsolutions/response` and `@zeroxsolutions/server` in `pnpm-workspace.yaml`'s catalog;
- replace both gateways' `RATE_LIMITED_RESPONSE` with `errorResponse(..., { retryAfterSeconds })`,
  and spell both `RATE_LIMITED` answers off `BASE_ERROR_CODES.TOO_MANY_REQUESTS`;
- replace the 406 and 415 lines in the 17 route modules with `...NEGOTIATION_RESPONSES`;
- drop `detail: 'Internal server error'` from the 8 travel specs that assert it (4 in `packages/api`,
  4 in `packages/back-office-api`).

The existing document case in each gateway's `app.spec.ts` keeps checking the 429, and the pinned status
lists in `places`, `regions` and `diagnostics` keep checking 406 and 415.

## Out of scope

- A list of the `code` values each status can carry, so a client could tell `write_not_visible` from
  `internal_server_error` on a 500. It changes every route's declaration, and the case it serves is
  rare: travel's customer writes take an `Idempotency-Key`, and the staff answer's `detail` already says
  not to resend.
- A shared declaration for 500. Travel describes it per route, because about 20 routes can answer a
  write that committed and could not be read back.
- A house rate-limit middleware in `server`. The two travel gateways choose their auth bucket
  differently, so it is a design of its own.
