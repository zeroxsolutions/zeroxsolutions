# The rate-limit middleware: one counted caller, one package

## Why

`zeroxsolutions/travel` carries two copies of this middleware, one per gateway:

- `packages/api/src/entrypoints/http/middlewares/rate-limit.ts`
- `packages/back-office-api/src/entrypoints/http/middlewares/rate-limit.ts`

`diff` between them is empty. They are the same file twice.

Apply the sharing question `adding-a-project` asks - *if two consumers held different versions of
this, would the product be wrong, or would one of them have made a different choice?* - and the two
halves answer differently:

| What | Answer |
| --- | --- |
| the mechanism: what a key is built from, what an unreportable address means, how a path picks a ceiling | the product would be **wrong**; two edges counting a caller differently is a defect |
| the policy: which calls spend which ceiling, and what the ceilings are | one of them would have **chosen differently**; the staff edge and the customer edge front different surfaces |

So the mechanism becomes one package, and the policy table stays in each gateway where it already is
(`lib/constants/rate-limit.ts`, `AUTH_RATE_LIMIT`).

## What the package publishes

`@zeroxsolutions/ratelimit`, exporting from its root alone:

| Export | What it is for |
| --- | --- |
| `rateLimit<E>(options)` | the middleware; calls `next()` only where the ceiling it picked had room |
| `Limiter` | the counter, declared structurally so this package names no runtime |
| `LimiterBinding<E>` | the bindings of `E` that hold a counter, so a ceiling naming any other is a compile error |
| `Ceiling<E>` | one ceiling: the binding holding the count |
| `Bucket<E>` | a ceiling plus the calls under this mount that spend it |
| `RateLimitOptions<E>` | `buckets`, `fallback`, `namespace`, `connInfo` |

Each carries its contract on the declaration rather than in the body. A consumer reads these on hover
and never opens the file.

## What the caller passes in

Three things the middleware needs and does not import. Each one, imported instead, would pin this
package to something it has no business pinning.

**The counter.** `Limiter` is written out as

```ts
interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
```

which is the shape of `@cloudflare/workers-types`' `RateLimit`, spelled rather than imported. Not
merely compatible with it: `RateLimit` declares `limit(options: RateLimitOptions):
Promise<RateLimitOutcome>` over `RateLimitOptions { key: string }` and `RateLimitOutcome
{ success: boolean }`, which is this interface member for member. A Workers `ratelimits` binding
satisfies it unchanged, and so does a fake a spec hands the app instead. Importing the Cloudflare type
would make a Bun or Deno app depend on Cloudflare's type package to compile.

**The address.** `connInfo: GetConnInfo` takes whichever adapter Hono ships for the runtime the app
deploys on - `getConnInfo` from `hono/cloudflare-workers`, from `hono/bun`, from `hono/deno`. Required
rather than defaulted: a default would be one runtime's adapter, and the package would then be a
Cloudflare package wearing a general name.

**The vocabulary.** `namespace` builds the refusal's code, so a client reads `api.rate_limited` or
`back_office.rate_limited` rather than a bare `rate_limited` it cannot attribute to a surface.

The status and title are **not** passed in, and are not written here either. `BASE_ERROR_CODES` in
`@zeroxsolutions/response` is where this house keeps the status and title of every transport-level
failure, and it had no 429 because nothing in the house refused with one until now. This change adds

```ts
TOO_MANY_REQUESTS: { status: 429, title: 'Too Many Requests' },
```

between `UNPROCESSABLE_ENTITY` and `INTERNAL_SERVER_ERROR`, where the table's own ordering by status
puts it, and the middleware spreads it. Adding the entry in the same change rather than after it is
the point: a package that hand-writes `{ status: 429, title: 'Too Many Requests' }` beside a table
holding every other status is a second copy of a fact, and the copy is what drifts when a title is
reworded. The entry is additive, so it is a minor bump of `response` and breaks no consumer.

The table needs no spec case for it. A spec there could only read back what it set - nothing outside
this repository can make `429` mean something else - which is why `packages/response/src/errors/`
carries no `error-registry.spec.ts` for any of the ten entries already in it.

## The two decisions with teeth

**The key is the caller, never the path.** `key` is `` `${binding}:${address}` ``. Cloudflare's own
documented example for the rate-limit binding keys on `pathname`, which puts every caller of one route
into one bucket - a single attacker then spends the ceiling for everybody, and the counter reports a
healthy service while nobody can sign in. The path decides only *which* ceiling is spent. The binding
name is in the key so two ceilings sharing a counter cannot spend each other.

**A caller with no reportable address is refused, not pooled.** A sibling worker calling over a
service binding sets no address of its own. Counting all of them as one caller means any one of them
can exhaust that bucket for all the others, and the failure then looks like an outage rather than a
limit. Refusing is the conservative half: the caller forwards an address or does not get through.

**A path no bucket names falls to `fallback`, which is required rather than optional.** A mount whose
table carries no default exempts every route its upstream goes on to add. The new endpoint arrives
with a version bump, matches no bucket, and passes through counted by nothing until somebody notices.

**`calls` are spelled relative to the mount**, with no leading slash - `sign-in`,
`email-otp/send-verification-otp` - and each claims that path and everything below it. The middleware
takes the pattern it was registered under from `routePath(c)`, strips the trailing wildcard, and
matches what is left of `c.req.path` against the table. So the same table works under `/auth/*` and
under `/api/auth/*`, and a gateway that gains a base path does not rewrite its policy. Such a list is
usually a dependency's own route table, and that dependency does not know where it was mounted.

## What it does not do

`Limiter`'s answer is `{ success }` and nothing else - no remaining count, no window. So nothing built
on this can tell a caller how much is left or when to come back, and no `Retry-After` is possible.
That is the platform binding's shape, not a choice made here.

It renders nothing. It throws `JsonApiError`, so the app's one error handler writes the refusal in
that surface's own wire spelling.

## Release

`@zeroxsolutions/ratelimit@0.0.1`, `private: false`, one root export, `sideEffects: false`.

- `dependencies`: `@zeroxsolutions/response` (workspace), `tslib`
- `peerDependencies`: `hono ^4.0.0` - the host owns the Hono instance, so this package reads it and
  never installs a second one
- `devDependencies`: `hono ^4.12.27`

Two packages move together, in one change:

- `@zeroxsolutions/response` takes the `TOO_MANY_REQUESTS` entry - additive, a minor bump
- `@zeroxsolutions/ratelimit@0.0.1` is published for the first time and consumes it

`ratelimit` depends on `response` as `workspace:*`, so the publish resolves it to whatever version
that bump produces. travel then raises its catalog pin for `@zeroxsolutions/response` from `0.12.1` to
that version in the same change that adds the `@zeroxsolutions/ratelimit` entry - one bump, not two,
because taking the middleware without the table entry it spreads would install two `response`
versions and break `instanceof JsonApiError` in travel's own error handler.

## Travel adoption

The package is a **generalisation** of travel's file, not a change to what it does. Four differences,
and no fifth:

| travel today | the package |
| --- | --- |
| `MiddlewareHandler<AppEnvironment>`, `AppBindings` hardcoded | generic over `E extends Env` |
| `RateLimit` from `@cloudflare/workers-types`, via a `///` reference directive | `Limiter`, structural |
| `getConnInfo` imported from `hono/cloudflare-workers` | `connInfo` passed in |
| mount as `routePath(c).slice(0, -1)`, matched on `` `/${path.slice(mount.length)}` `` | mount as `routePath(c).replace(/\/?\*$/, '')`, matched on `path.slice(mount.length)` |

The fourth is arithmetic, and the two forms agree. On `/auth/*` the first yields mount `/auth/` and
matches `/sign-in`; the second yields `/auth` and matches `/sign-in`. Under a base path, on
`/api/auth/*`, both again reach `/sign-in`. The package's form is the one that says out loud what it
is removing.

### What each gateway changes

Identically in `packages/api` and `packages/back-office-api`:

1. Delete `src/entrypoints/http/middlewares/rate-limit.ts`.
2. Delete `src/entrypoints/http/middlewares/rate-limit.spec.ts` - see **Tests**.
3. In `src/entrypoints/http/middlewares/index.ts`, drop line 6,
   `export type { Bucket, Ceiling, LimiterBinding, RateLimitOptions } from './rate-limit.js';`. These
   were re-exported for the gateway's own table to type against; the table imports them from the
   package now.
4. In `src/entrypoints/http/app.ts`, import `rateLimit` from `@zeroxsolutions/ratelimit` and change
   the call at the `/auth/*` mount to pass the type argument and the adapter:

   ```ts
   import { getConnInfo } from 'hono/cloudflare-workers';
   import { rateLimit } from '@zeroxsolutions/ratelimit';

   healthApp.use('/auth/*', rateLimit<AppEnvironment>({ ...AUTH_RATE_LIMIT, connInfo: getConnInfo }));
   ```

   The type argument is **not optional**. `E` appears only inside `LimiterBinding<E>`, a mapped-type
   lookup, which is not a position TypeScript infers from; left off, `E` falls back to its constraint
   and the binding names stop being checked. The package's own spec writes
   `rateLimit<TestEnvironment>({ ... })` for the same reason.
5. Declare the dependency: `"@zeroxsolutions/ratelimit": "catalog:"` in the package manifest, and one
   catalog entry in `pnpm-workspace.yaml` beside `"@zeroxsolutions/response": "0.12.1"`. Two
   declaring projects is what earns the entry.

`AUTH_RATE_LIMIT` in `lib/constants/rate-limit.ts` is unchanged. It is `as const` and typed by nothing
today; it stays that way, and `connInfo` is spread in at the call site rather than written into the
table, because the table is policy and the adapter is deployment.

### Compatibility, checked

- travel catalog pins `@zeroxsolutions/response` at `0.12.1`, which is what `packages/response` is at
  before this change. It has to move with the `ratelimit` entry, for the reason **Release** gives:
  one `response` in the tree is what keeps `instanceof JsonApiError` true in travel's error handler
  for a refusal this package throws.
- travel catalog pins `hono` at `4.13.3`, which satisfies the peer range `^4.0.0`.
- Both gateways declare their three counters in `entrypoints/http/env.ts` as
  `z.custom<RateLimit>((value) => typeof (value as RateLimit | null)?.limit === 'function')`.
  `RateLimit` is `Limiter` member for member, so `LimiterBinding<AppEnvironment>` resolves to exactly
  `AUTH_CREDENTIAL_RATE_LIMITER | AUTH_MAIL_RATE_LIMITER | AUTH_RATE_LIMITER` and the existing table
  compiles unchanged. `SOME_OTHER_BINDING`-shaped members - `ADMIN_DATABASE`, `CATALOGUE_SERVICE`,
  `BETTER_AUTH_SECRET` - resolve to `never` and drop out, which is the compile error a mistyped
  binding name gets.
- `hono/cloudflare-workers` declares `export declare const getConnInfo: GetConnInfo`, the exact type
  `connInfo` takes. The call site passes it through with no cast.

## Tests

The two suites are not the same suite, and the split is what decides which lines move.

`packages/ratelimit/src/rate-limit.spec.ts` carries six cases, all **mechanism**: a call the bucket
had room for is served and counted under the reported address; a spent ceiling is refused with the
surface's code and never reaches the handler; a call no bucket names goes to the fallback; a path
below a named call goes to the bucket claiming its prefix; a caller with no reported address is
refused without spending a ceiling; the same table answers under any mount.

Each gateway's `middlewares/rate-limit.spec.ts` carries eight, and they are **policy**: a password
submission counts against the credential ceiling; a one-time code being sent counts against the mail
ceiling; `email-otp/change-email` counts as a submission because it verifies an OTP the caller already
holds; a session read counts against the fallback rather than a credential budget.

On adoption those eight are read once against the six. What is mechanism is already covered and goes
(`choosing-what-to-test`, the second reason: the case is given to another file's spec and that spec
carries it). What is policy is a claim about `AUTH_RATE_LIMIT`'s own table, so it belongs with the
table - `lib/constants/rate-limit.spec.ts`, which already asserts that every call the table names is
one Better Auth actually serves. The middleware file goes, and no case is dropped without naming
which of `choosing-what-to-test`'s three reasons applies to it.

## Skills (agent-plugins)

`gundam:limiting-a-caller` governs these decisions and predates the package. Two lines it must now
carry:

- the key is the caller, and the path selects only which ceiling is spent - with Cloudflare's
  `pathname` example named as the thing not to copy
- an unreportable address is refused rather than pooled

And `gundam:composing-house-packages` gains this package in whatever list it keeps of what the house
publishes.
