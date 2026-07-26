# @zeroxsolutions/identity

## 0.1.0

Initial release of the provider- and framework-agnostic identity seam for the
ZeroX stack.

### Added

- Core (`.`): `IIdentityProvider` port (`authenticate(Request)`,
  `authorize(AccessRequest)`) and normalized types `Principal`, `Permission`,
  `Role`, `AccessRequest`, `AccessDecision`, plus the `Unauthenticated` defined
  verification-failure outcome. Zero provider/framework imports - enforced by an
  eslint module-boundary rule on `src/core` and `src/index.ts`.
- `./clerk` provider adapter (`ClerkIdentityProvider`,
  `createClerkIdentityProvider`) using `@clerk/backend`
  `authenticateRequest(request)` -> `toAuth()` -> `Principal` with `org_*`
  claims; `authorize` reads the signed claims statelessly (equivalent to
  `auth.has()`).
- `./firebase` provider adapter (`FirebaseIdentityProvider`) using
  `firebase-admin/auth`'s `verifyIdToken(token)` -> `Principal` (uid + custom
  claim keys for `roles` / `permissions` / `orgId`, all overridable; empty
  claims are valid).
- `./hono` framework binding: `identityMiddleware(provider)` (resolve + 401 on
  `Unauthenticated`), `requirePermission(provider, permission)` and
  `requireRole(provider, role)` guards (deny -> 403).
- `@clerk/backend`, `firebase-admin`, and `hono` declared as **optional peer
  dependencies** so a single-provider consumer does not install the other SDKs.
