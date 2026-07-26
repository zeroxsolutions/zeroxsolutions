## Why

The org runs multiple products on different auth providers (Clerk, Firebase) and frameworks (Hono, Next). Today there is no shared abstraction: each product wires its provider straight into its transport, and the scaffold rule `auth-verify-server-side` only describes a per-product `IAuthVerifier` port that does not exist yet. Worse, the related rule `mw-single-global-gate-per-route-rbac` expresses authorization as a Hono-shaped middleware (`requirePermission`), which couples the auth concept to one framework and implicitly to one provider - a design flaw we are correcting.

We need ONE provider-agnostic, framework-agnostic identity seam that every product can share and be refactored onto, so a fix lands once. This mirrors the existing `@zeroxsolutions/db` house lib, which already abstracts two databases (Postgres, D1) behind one package with subpath adapters.

## What Changes

- Add a new house lib `@zeroxsolutions/identity` in the `zeroxsolutions/packages/` monorepo, structured like `@zeroxsolutions/db`:
  - `.` core: a provider- and framework-agnostic port plus normalized types (`Principal`, `Permission`, `AccessRequest`, `AccessDecision`). Zero imports of any provider SDK or web framework.
  - `./clerk` and `./firebase`: provider adapters that implement the port using each provider's server SDK.
  - `./hono` (and `./next` as a near-term follow-up): framework bindings - thin middleware/helpers that resolve a `Principal` from a web-standard `Request` via an injected provider.
- Provider and framework SDKs are declared as optional peer dependencies, so a Clerk-only consumer never installs `firebase-admin`.
- Update scaffold rules `auth-verify-server-side` and `mw-single-global-gate-per-route-rbac` to reference this lib and to correct the Hono-coupling flaw: RBAC enforcement is a gateway-only transport concern that calls the provider through this seam; `lib/` holds no authorization code and no provider-coupled port.

Implementation lands in the `zeroxsolutions` repo; AffiTrack and other products consume the lib via the workspace `catalog:`. This change covers the lib itself; product adoption is a separate change.

## Success Criteria

- `@zeroxsolutions/identity` core (`.`) exports the port and types with no import of `@clerk/backend`, `firebase-admin`, `hono`, or `next` (enforced by eslint module boundaries).
- `./clerk` verifies a Clerk session token server-side and yields a `Principal`; `./firebase` verifies a Firebase ID token (Admin SDK) and yields a `Principal`.
- `./hono` exposes a middleware that, given an injected provider, resolves the `Principal` from `c.req.raw` and gates a route via the provider's authorization - with no Hono type leaking into core.
- A consumer importing only `@zeroxsolutions/identity/clerk` does not pull `firebase-admin` into its dependency graph.
- Swapping provider (Clerk <-> Firebase) at a product requires changing only the adapter import and the injected instance; core types and handlers are unchanged.
- Rules `auth-verify-server-side` and `mw-single-global-gate-per-route-rbac` are updated to point at the lib and to state that authorization enforcement is gateway-only transport.

## Non-Goals

- This is NOT an IAM: no user provisioning, organization/membership tables, session stores, or token issuance. The lib is the seam; IAM logic stays in the provider and in product bounded contexts.
- No composite policy engine / PDP (Specification/Composite authorization over ownership or attributes) in this change. The core carries an `authorize` seam that may delegate to a provider's permission check; richer policy logic is consumer-side or a later change.
- No UI components (sign-in widgets), no client-side SDK.
- No migration of AffiTrack's real auth in this change (adoption is a separate change).
- `./next` binding is designed for but may ship as an immediate follow-up rather than block v1.

## Capabilities

### New Capabilities

- `identity-core`: the provider- and framework-agnostic port and normalized types (Principal, Permission, AccessRequest, AccessDecision) plus the adapter contracts.
- `identity-providers`: the Clerk and Firebase provider adapters implementing the core port via their server SDKs.
- `identity-bindings`: the Hono (and Next) framework bindings - thin adapters resolving a Principal from a web-standard Request through an injected provider.

### Modified Capabilities

- None (no existing specs under `openspec/specs/`).

## Impact

- New package `zeroxsolutions/packages/identity` with an ESM `exports` map mirroring `@zeroxsolutions/db` (curated subpaths, `types` condition first), released via Nx Release and pinned through the workspace `catalog:`.
- New optional peer dependencies: `@clerk/backend`, `firebase-admin`, `hono`, `next`.
- Consumers: AffiTrack first (`@zeroxsolutions/identity/clerk` + `/hono`), then other org products during their refactor wave.
- No runtime behavior change in AffiTrack from this change alone.
