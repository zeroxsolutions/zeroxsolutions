# @zeroxsolutions/identity

Provider- and framework-agnostic identity seam for the ZeroX stack. A normalized
`Principal` / `Permission` port with provider adapters (Clerk, Firebase) and
framework bindings (Hono) - so a fix to auth lands once across every product,
and swapping provider (Clerk <-> Firebase) touches only the adapter import and
the injected instance. Mirrors the
[`@zeroxsolutions/db`](../db) house lib: one package, curated subpath `exports`
(`types` condition first), optional peer SDKs.

> The core (`.` entry) imports **no** auth provider SDK and **no** web framework
> - enforced by an eslint module-boundary rule. Provider adapters live at
> `./clerk` and `./firebase`; framework bindings at `./hono`. Install only the
> adapter you need.

## Install

Install the core plus the adapter(s) and binding(s) your product uses. The
provider/framework SDKs are **optional peers** - a Clerk + Hono product never
installs `firebase-admin`:

```sh
pnpm add @zeroxsolutions/identity @clerk/backend hono
```

| Subpath     | Peer you must install | What it gives you                                          |
| ----------- | --------------------- | --------------------------------------------------------- |
| `.`         | (none)                | `IIdentityProvider` port, `Principal`, `AccessRequest`, `AccessDecision`, `Unauthenticated` |
| `./clerk`   | `@clerk/backend`      | `ClerkIdentityProvider`, `createClerkIdentityProvider`     |
| `./firebase`| `firebase-admin`      | `FirebaseIdentityProvider`                                 |
| `./hono`    | `hono`                | `identityMiddleware`, `requirePermission`, `requireRole`   |

## Quickstart (Clerk + Hono gateway)

```ts
import { Hono } from 'hono';
import { createClerkIdentityProvider } from '@zeroxsolutions/identity/clerk';
import { identityMiddleware, requirePermission } from '@zeroxsolutions/identity/hono';

// Build per invocation in a worker - mirrors `db-client-per-invocation`.
const provider = createClerkIdentityProvider({
  secretKey: process.env.CLERK_SECRET_KEY!,
  publishableKey: process.env.CLERK_PUBLISHABLE_KEY!,
  jwtKey: process.env.CLERK_JWT_KEY, // networkless local verification
});

const app = new Hono();
app.use('/orgs/:orgId/*', identityMiddleware(provider));
app.get(
  '/orgs/:orgId/classes',
  requirePermission(provider, 'org:classes:manage'),
  (c) => c.json({ principalId: c.get('principal').id }),
);
```

Invalid or missing token -> `401`. Missing permission/role -> `403`. The
resolved `Principal` is available as `c.get('principal')` downstream.

## The provider swap

Switching provider is one import + one injected instance; core types and
handlers are unchanged:

```ts
// before (Clerk)
import { createClerkIdentityProvider } from '@zeroxsolutions/identity/clerk';
const provider = createClerkIdentityProvider({ secretKey, publishableKey, jwtKey });

// after (Firebase) - same IIdentityProvider, same binding, same handlers
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FirebaseIdentityProvider } from '@zeroxsolutions/identity/firebase';

const app = initializeApp({ credential: cert(serviceAccount) });
const provider = new FirebaseIdentityProvider(getAuth(app));
```

## Why a seam

The org runs multiple products across different auth providers (Clerk, Firebase)
and frameworks (Hono, Next). Wiring a provider straight into a transport couples
the auth concept to one provider and one framework; a fix lands per product, and
the `mw-single-global-gate-per-route-rbac` rule's `requirePermission` middleware
shape leaked Hono into the auth concept. This lib corrects that:

- **Core** (`.`): the `IIdentityProvider` port and normalized types - pure,
  transport- and provider-agnostic. Authorization is a delegating seam: core
  holds no policy, ownership, or attribute logic; `authorize` calls the
  provider's check.
- **Provider adapters** (`./clerk`, `./firebase`): each implements the port
  against its server SDK, verifying the token server-side.
- **Framework bindings** (`./hono`, `./next` later): thin adapters that resolve
  a `Principal` from a web-standard `Request` through an injected provider. All
  decisions delegate to the provider; the binding holds no auth logic.

---

## Clerk adapter (`./clerk`)

Implements `IIdentityProvider` using `@clerk/backend`'s
`createClerkClient({ secretKey, publishableKey, jwtKey })` and
`clerkClient.authenticateRequest(request, options?)`.

### Required secrets

| Env / option        | Purpose                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `CLERK_SECRET_KEY`    | Backend API key. Required.                                              |
| `CLERK_PUBLISHABLE_KEY` | Frontend publishable key. Required.                                   |
| `CLERK_JWT_KEY`       | PEM public key for **networkless** local JWT verification. Optional.    |

Store all three in the secret store (`wrangler secret put ...`), never in
`vars` or committed config - see `secrets-and-logging`.

### Networkless verification (`jwtKey`)

When `jwtKey` is supplied, verification happens locally against the signed JWT -
no outbound HTTP per request, ideal for the gateway hot path. Trade-off: Clerk
session revocation may lag (revoked sessions stay valid until the JWT exp).
Products needing live revocation can layer a follow-up check.

### Claim -> Principal mapping

`authenticateRequest(request)` resolves a `RequestState`:
- `isAuthenticated: true` -> `toAuth()` exposes `userId`, `orgId`, `orgRole`,
  `orgPermissions`, `sessionClaims`. The adapter maps:
  - `Principal.id` <- `auth.userId`
  - `Principal.orgId` <- `auth.orgId`
  - `Principal.roles` <- `[auth.orgRole]` (when set)
  - `Principal.permissions` <- `auth.orgPermissions ?? []`
  - `Principal.claims` <- the raw signed `sessionClaims`
- `isAuthenticated: false` -> the adapter raises `Unauthenticated`, which the
  Hono binding surfaces as a `401`. `HandshakeState` (Clerk-internal
  cross-domain sync) is also surfaced as `Unauthenticated`.

`authorize` is **stateless**: it reads the signed `org_role` / `org_permissions`
claims the adapter already populated at `authenticate` time. Clerk's own
`auth.has()` is itself a claims-only check, so this is equivalent - no need to
cache the `Auth` object between calls or re-authenticate.

---

## Firebase adapter (`./firebase`)

Implements `IIdentityProvider` using `firebase-admin`'s
`getAuth(app).verifyIdToken(token)`.

### Service account

Initialize the Admin SDK once per process and pass the resulting `Auth` to the
adapter. The `Auth` is the only Firebase object the adapter holds; it never
calls `initializeApp` itself, so the consumer owns app lifecycle.

```ts
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FirebaseIdentityProvider } from '@zeroxsolutions/identity/firebase';

const app = initializeApp({ credential: cert(serviceAccount) });
const provider = new FirebaseIdentityProvider(getAuth(app));
```

The service-account key is a **secret** - secret store or Terraform-managed,
never `vars` or committed config.

### Custom-claim contract

`verifyIdToken` returns a `DecodedIdToken`; Firebase has no built-in `has()`,
so the adapter reads the **custom claims** set via
`getAuth().setCustomUserClaims(uid, {...})`. The default claim keys:

| Principal field  | Default claim key | Override via                       |
| ---------------- | ----------------- | ---------------------------------- |
| `roles`          | `roles`           | `{ rolesClaimKey: '...' }`         |
| `permissions`    | `permissions`     | `{ permissionsClaimKey: '...' }`   |
| `orgId`          | `orgId`           | `{ orgIdClaimKey: '...' }`         |

**Org convention**: the default mapping reads `orgId` from the custom claims
(the ZeroXSolutions convention). For Firebase Identity Platform multi-tenancy
where the tenant id rides the reserved `firebase.tenant` claim, switch the
`orgIdClaimKey` or pass a `TenantAwareAuth` from
`tenantManager().getAuthForTenant(tenantId)` - the adapter only calls
`verifyIdToken`.

### Empty claims are valid

A verified token with **no** custom claims resolves to a `Principal` with
**empty** `roles` and `permissions` - not an error. `authorize` will then deny
any specific permission/role check but `authenticate` succeeds.

---

## Hono binding (`./hono`)

`identityMiddleware(provider)` - call `provider.authenticate(c.req.raw)`,
store the `Principal` on context (`c.get('principal')`), map `Unauthenticated`
to `401`. Mount once on the protected surface.

`requirePermission(provider, permission)` / `requireRole(provider, role)` -
read the contextualized `Principal`, call `provider.authorize(...)`, return
`403` on deny, continue on allow. Mount per route.

```ts
app.use('/orgs/:orgId/*', identityMiddleware(provider));
app.get('/orgs/:orgId/classes',
  requirePermission(provider, 'org:classes:manage'),
  handler);
```

The binding imports Hono and core types only; all decisions delegate to the
injected provider. Mounting `identityMiddleware` before the guards is required
- the guards read the `Principal` it set.

## Errors

`Unauthenticated` is a plain `Error` subclass carrying no wire shape - the
binding owns the 401 translation. Provider adapters never throw a wire-format
error; they raise `Unauthenticated`, which any transport can catch by type.

## Versioning

Released via Nx Release with independent per-project version + changelog (see
`naming-projects`, `lib-public-exports-and-semver`). Conventional commits drive
the bump - patch for a fix, minor for additive, major for breaking.
