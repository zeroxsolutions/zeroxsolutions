# @zeroxsolutions/ratelimit

One Hono middleware. It counts a caller against a ceiling picked by the path, over whatever counter the
platform binds, and throws the surface's own refusal where the ceiling is spent.

Everything that differs between two surfaces is passed in - the counter, the runtime's address read, the
error vocabulary and the table of paths - so this package names no platform and no product.

## Install

```sh
pnpm add @zeroxsolutions/ratelimit
```

`hono` is a peer; the worker already declares it.

## The shape

```ts
import { getConnInfo } from 'hono/cloudflare-workers';
import { rateLimit } from '@zeroxsolutions/ratelimit';

app.use(
  '/auth/*',
  rateLimit<AppEnvironment>({
    namespace: 'api',
    connInfo: getConnInfo,
    buckets: [
      { binding: 'AUTH_CREDENTIAL_RATE_LIMITER', calls: ['sign-in', 'sign-up', 'reset-password'] },
      { binding: 'AUTH_MAIL_RATE_LIMITER', calls: ['forget-password', 'send-verification-email'] },
    ],
    fallback: { binding: 'AUTH_RATE_LIMITER' },
  }),
);
```

## Four decisions it holds

| Decision | Why it is this way |
| --- | --- |
| the key is the caller, not the path | keyed on the path, one attacker spends the ceiling for everybody on that route; the path decides only WHICH ceiling |
| `fallback` is required | a mount with no default exempts every route its upstream goes on to add, counted by nothing until somebody notices |
| `calls` are relative to the mount | the list is usually a dependency's own route table, and that dependency does not know where it was mounted |
| an unreportable address is refused | pooling the addressless gives any one of them a bucket they can exhaust for all of them |

## What it does not do

It cannot tell a caller when to come back. `Limiter` answers `success` and nothing else - no remaining
count, no window - so there is no `Retry-After` to be had from it. A surface that owes one has to hold
the period itself, and that is a different decision from this one.

## What `Limiter` is

```ts
interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
```

Declared by its shape, not imported from a runtime. A Cloudflare Workers `ratelimits` binding satisfies
it unchanged, and `LimiterBinding<E>` then narrows `binding` to the bindings of `E` that do - so a
ceiling naming any other binding is a compile error rather than an undefined read on the first request.
