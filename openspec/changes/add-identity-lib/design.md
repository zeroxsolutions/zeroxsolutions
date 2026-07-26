## Context

The org has multiple products on different auth providers (Clerk, Firebase) and frameworks (Hono, Next). Today every product wires its provider directly into its transport. The scaffold rule `auth-verify-server-side` describes a per-product `IAuthVerifier` port that does not exist, and `mw-single-global-gate-per-route-rbac` expresses authorization as a Hono-shaped `requirePermission` middleware - coupling the auth concept to one framework and implicitly one provider.

The established house lib `@zeroxsolutions/db` already abstracts two databases (Postgres, D1) behind ONE package using curated subpath exports. This change adds an analogous `@zeroxsolutions/identity` lib: one package, agnostic core, provider and framework adapters as subpaths. The lib lives in the `zeroxsolutions` house-libs monorepo and is consumed via the workspace `catalog:`.

## Goals / Non-Goals

**Goals:**
- One provider-agnostic, framework-agnostic identity seam shared across products.
- Core (`.`) with zero provider/framework imports, enforced by eslint boundaries.
- Clerk and Firebase provider adapters, each verified server-side.
- A Hono framework binding (thin, injects a provider).
- Optional peer dependencies so a single-provider consumer does not pull the other SDKs.

**Non-Goals:**
- Not an IAM: no user provisioning, org/membership tables, session stores, or token issuance.
- No composite policy engine (Specification/Composite over ownership/attributes). `authorize` delegates to the provider only.
- No UI components, no client SDK.
- No AffiTrack runtime auth migration (separate adoption change).
- `./next` binding is designed for but may ship as an immediate follow-up.

## Decisions

### D1. One package, curated subpath exports (mirror `@zeroxsolutions/db`)

`@zeroxsolutions/identity` uses a curated `exports` map (not a wildcard `"./*"`) with the `types` condition first in each entry, identical in shape to `@zeroxsolutions/db`:

```jsonc
"exports": {
  ".":          { "types": "./dist/index.d.ts",          "import": "./dist/index.js" },
  "./clerk":    { "types": "./dist/providers/clerk.d.ts",    "import": "./dist/providers/clerk.js" },
  "./firebase": { "types": "./dist/providers/firebase.d.ts", "import": "./dist/providers/firebase.js" },
  "./hono":     { "types": "./dist/bindings/hono.d.ts",      "import": "./dist/bindings/hono.js" }
}
```

Rationale: matches the `lib-public-exports-and-semver` rule (deliberate surface, subpath map) and Node.js multi-adapter best practice (Drizzle, Hono, Clerk backend all ship subpath entries). Avoids fragmenting into `identity-clerk` / `identity-hono` packages, which would force coordinated versioning for adapters that share one core.

### D2. Core port takes a web-standard `Request`, returns a `Principal`

The core port and types reference only the web-standard `Request` and the library's own types. This is what makes the seam both provider-agnostic and framework-agnostic: Hono, Next, and a queue worker can all produce a `Request`.

```ts
// core (no provider/framework imports)
interface IIdentityProvider {
  authenticate(request: Request): Promise<Principal>;
  authorize(request: AccessRequest): Promise<AccessDecision>;
}
type Principal      = { id: string; email?: string; orgId?: string; roles: string[]; permissions: string[]; claims: Record<string, unknown> };
type AccessRequest  = { principal: Principal; permission?: string; role?: string };
type AccessDecision = { allowed: boolean; reason?: string };
```

`Principal.claims` carries the raw provider claims so a consumer can read provider-specific fields without the core knowing them.

### D3. Provider SDKs are optional peer dependencies

Declared via `peerDependencies` + `peerDependenciesMeta.<pkg>.optional = true`, mirroring the multi-adapter best practice so a Clerk-only consumer never installs `firebase-admin`:

```jsonc
"peerDependencies":      { "@clerk/backend": ">=1", "firebase-admin": ">=12", "hono": ">=4" },
"peerDependenciesMeta":  { "@clerk/backend": { "optional": true }, "firebase-admin": { "optional": true }, "hono": { "optional": true } }
```

### D4. Confirmed provider API shapes (grounded via docs, recorded for implementation)

**Clerk (`@clerk/backend`)** - confirmed against clerk-docs:
- `createClerkClient({ secretKey, publishableKey, jwtKey })` - on Cloudflare Workers/edge, pass `jwtKey` (`CLERK_JWT_KEY`) for **networkless** local JWT verification (no outbound HTTP per request).
- `clerkClient.authenticateRequest(request, { authorizedParties, jwtKey })` - takes a web-standard `Request`, returns a result exposing `isAuthenticated` and `toAuth()` (the `Auth` object).
- Organization session claims: `org_id`, `org_slug`, `org_role`, `org_permissions` (present when the user is in an active org).
- Authorization: `auth.has({ permission: 'org:feature:action' })` or `auth.has({ role: 'org:admin' })` - reads signed session claims. `publicMetadata` must NOT be used as an auth source.

Adapter mapping: `authenticateRequest(req)` -> on `isAuthenticated`, read `org_id`/`org_role`/`org_permissions` from claims into `Principal`; `authorize()` delegates to `auth.has(...)`. The exact accessor from the `authenticateRequest` result to the `Auth` object (`toAuth()`) is to be confirmed against the installed `@clerk/backend` types at implementation.

**Firebase (`firebase-admin`)** - confirmed against firebase-admin-node:
- `getAuth().verifyIdToken(idToken, checkRevoked?)` -> `DecodedIdToken` (`uid`, `email?`, `firebase.tenant?`, plus arbitrary custom claims via index signature).
- Custom claims are set with `getAuth().setCustomUserClaims(uid, { ... })` and land on the decoded token; we define the claim keys (e.g. `roles`, `permissions`, `orgId`).
- Multi-tenant alternative: `tenantManager().getAuthForTenant(tenantId)` whose `verifyIdToken` enforces `firebase.tenant` matches.

Adapter mapping: `verifyIdToken(idToken)` -> map `uid` to `Principal.id`, read our custom claim keys for `roles`/`permissions`/`orgId` (empty is valid, not an error); `authorize()` checks the custom-claim set (Firebase has no built-in `has()`). The token is read from the `Authorization: Bearer <token>` header.

### D5. `authorize` delegates; no policy engine

`authorize` calls the provider's permission check (Clerk `has()` / Firebase custom-claim lookup). Core and adapters hold no ownership, attribute, or composite policy logic. Richer policy is consumer-side and out of scope.

### D6. Invalid token is a defined outcome, not a crash

`authenticate` resolves to a typed `Unauthenticated` result (or raises a typed `UnauthenticatedError` the binding catches) on missing/invalid tokens. The framework binding translates it to `401`. This keeps verification failures observable and testable instead of surfacing as unhandled exceptions.

### D7. Framework binding injects the provider

The `./hono` binding exposes `identityMiddleware(provider: IIdentityProvider)` which calls `provider.authenticate(c.req.raw)` and stores the `Principal` on context, plus `requirePermission(provider, permission)` / `requireRole(provider, role)` guards that call `provider.authorize(...)` and return `403` on deny. The binding imports Hono and core only; all decisions delegate to the injected provider.

## Risks / Trade-offs

- **Clerk `authenticateRequest` result shape**: the docs confirm `isAuthenticated` and the `Auth`/`has()` path, but the exact accessor (`toAuth()`) from the edge result must be verified against the installed types. Mitigation: confirm in implementation; the port isolates this to the `./clerk` adapter.
- **Firebase org model is not first-class**: unlike Clerk Organizations, Firebase encodes tenant/roles in custom claims or `firebase.tenant`. The `Principal` normalizes both, but consumers must agree on claim key conventions. Mitigation: document the claim-key contract in the adapter README.
- **Networkless verification freshness**: Clerk `jwtKey` verification is local (fast, edge-friendly) but does not hit the Clerk API, so session revocation may lag. Acceptable for the gateway hot path; products needing live revocation can layer it.
- **Optional peers and install ergonomics**: a consumer that forgets to install its chosen provider SDK gets a runtime import error. Mitigation: clear adapter README + a `doctor`-style hint is a possible follow-up.
- **Cross-repo build**: the package is built in the `zeroxsolutions` repo while this change is planned in `affitrack`. The plan and specs live here; the implementation PR lands in `zeroxsolutions`.

## State Model

Per-request authentication/authorization decision flow (stateless; the provider is rebuilt or reused per invocation, like the Drizzle client):

```
                incoming Request
                       |
                       v
          [ Unauthenticated ] ----- invalid/missing token -----> 401 (binding)
                       |
                  valid token
                       |
                       v
          [ Authenticated: Principal resolved ]
                       |
                 authorize(permission)
                       |
              +--------+--------+
              |                 |
              v                 v
        [ Authorized ]     [ Denied ] ----> 403 (binding)
              |
              v
        handler runs (Principal on context)
```

States are per-request values, not long-lived; there is no session store in this library.

## Migration Plan

1. Create `zeroxsolutions/packages/identity` via the workspace's nx generator, scoped `@zeroxsolutions/identity`, ESM, with the curated `exports` map (D1) and optional peers (D3). Wire into the workspace `catalog:` and Nx Release.
2. Implement core (`.`): port + types (D2), zero provider/framework imports, eslint boundary rule forbidding those imports in `src/core`.
3. Implement `./clerk` and `./firebase` adapters per D4; unit-test each with a fake/stub token.
4. Implement `./hono` binding (D7); test resolve + 403/401 mapping.
5. Publish/consume: release the lib; AffiTrack adopts it in a separate change (`adopt-identity`).
6. Rollback: the lib is additive; removing it reverts cleanly.

## Open Questions

- `./next` binding: ship in v1 or as an immediate follow-up? (Leaning follow-up to keep v1 tight; the seam already supports it.)
- Clerk `authenticateRequest` -> `Auth` accessor: confirm `toAuth()` against installed `@clerk/backend` types.
- Firebase org representation convention: custom claim key (`orgId`) vs `firebase.tenant` via `TenantAwareAuth` - which do the Firebase-based products use? Affects the adapter's default mapping.
- Where do the lib's own tests live and what runner (the `zeroxsolutions` repo's configured runner)?
