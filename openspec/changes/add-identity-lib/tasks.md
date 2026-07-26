## 1. Scaffold package (in the `zeroxsolutions` repo)

- [ ] 1.1 On a worktree + branch `feat/identity-lib` in the `zeroxsolutions` repo, generate `@zeroxsolutions/identity` with the workspace nx generator (typed lib, ESM, bundler/linter/test-runner per the repo's configured values).
- [ ] 1.2 Configure the curated `exports` map (`.`, `./clerk`, `./firebase`, `./hono`) with the `types` condition first in each entry, mirroring `@zeroxsolutions/db`.
- [ ] 1.3 Declare optional peer dependencies (`@clerk/backend`, `firebase-admin`, `hono`) via `peerDependencies` + `peerDependenciesMeta.<pkg>.optional = true`.
- [ ] 1.4 Add the package to the workspace `catalog:` and wire Nx Release (independent version + changelog).

## 2. Core (agnostic port + types)

- [ ] 2.1 Implement `src/core`: `IIdentityProvider` (`authenticate(Request)`, `authorize(AccessRequest)`), and types `Principal`, `Permission`, `AccessRequest`, `AccessDecision`, plus the `Unauthenticated` outcome.
- [ ] 2.2 Add an eslint module-boundary rule that fails if `src/core` imports `@clerk/backend`, `firebase-admin`, `hono`, or `next`.
- [ ] 2.3 Export the core surface from the `.` entry (`src/index.ts`); no `export *` (deliberate surface).
- [ ] 2.4 Unit tests: type contracts and the `Unauthenticated` -> 401 mapping contract.

## 3. Clerk provider adapter (`./clerk`)

- [ ] 3.1 Confirm the `authenticateRequest(request)` -> `Auth` accessor (`toAuth()`) against the installed `@clerk/backend` types; record the confirmed shape in a code comment.
- [ ] 3.2 Implement `ClerkIdentityProvider`: `createClerkClient({ secretKey, publishableKey, jwtKey })` built per invocation, `authenticate(Request)` -> `Principal` (id, `org_id`, `org_role`, `org_permissions`), `authorize` delegates to `auth.has(...)`.
- [ ] 3.3 Tests: valid session -> `Principal` with org claims; invalid/expired token -> `Unauthenticated`; permission allow/deny via `has()`.

## 4. Firebase provider adapter (`./firebase`)

- [ ] 4.1 Decide and document the org convention (custom claim `orgId` vs `firebase.tenant` / `TenantAwareAuth`) based on the Firebase-based products; set the default mapping.
- [ ] 4.2 Implement `FirebaseIdentityProvider`: read bearer token from `Authorization`, `getAuth().verifyIdToken(token)` -> `Principal` (uid + custom claims), `authorize` checks the claim set.
- [ ] 4.3 Tests: valid token with claims -> `Principal`; valid token without claims -> empty roles/permissions (not an error); invalid token -> `Unauthenticated`.

## 5. Hono framework binding (`./hono`)

- [ ] 5.1 Implement `identityMiddleware(provider)` (resolve `Principal` from `c.req.raw`, store on context, map `Unauthenticated` -> 401) and `requirePermission(provider, perm)` / `requireRole(provider, role)` guards (deny -> 403).
- [ ] 5.2 Tests: resolve + Principal on context; missing permission -> 403; present -> continues; invalid token -> 401.

## 7. Documentation

- [ ] 7.1 Write the package `README.md`: purpose (provider- and framework-agnostic identity seam), "install only the adapter you need" (optional peers), a Clerk + Hono usage example, and the provider-swap story.
- [ ] 7.2 Document the Clerk adapter: required secrets (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_JWT_KEY`), networkless `jwtKey` verification with the revocation-lag caveat, and the `org_*` claims -> `Principal` mapping.
- [ ] 7.3 Document the Firebase adapter: service-account secret, the custom-claim key contract (`roles`/`permissions`/`orgId`) or the `firebase.tenant` / `TenantAwareAuth` option, and the empty-claims behavior.
- [ ] 7.4 Document the Hono binding: inject a provider, `identityMiddleware`, and the `requirePermission`/`requireRole` guards (401/403). Ensure `README.md` is listed in package `files` for publish.

## 8. Validation

- [ ] 8.1 In the `zeroxsolutions` repo: `nx lint build test @zeroxsolutions/identity` is green.
- [ ] 8.2 Assert core has zero provider/framework imports (boundary rule green + a grep over `src/core`).
- [ ] 8.3 Assert a Clerk-only consumer install does not resolve `firebase-admin` (`pnpm why firebase-admin` finds nothing).
- [ ] 8.4 `README.md` exists, is listed in `files`, and the adapter/binding docs are present.
