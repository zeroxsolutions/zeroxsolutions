# identity-core Specification

## Purpose
TBD - created by archiving change add-identity-lib. Update Purpose after archive.
## Requirements
### Requirement: Core is provider- and framework-agnostic

The core entry (`@zeroxsolutions/identity`) SHALL export the identity port and normalized types only. It imports no auth provider SDK and no web framework. The agnostic surface SHALL be enforced by eslint module boundaries.

#### Scenario: No provider SDK or framework in core

- **WHEN** the core source is inspected for imports
- **THEN** it contains no import of `@clerk/backend`, `firebase-admin`, `hono`, or `next`

#### Scenario: Provider swap does not touch core types

- **WHEN** a product changes its provider from Clerk to Firebase
- **THEN** the `Principal`, `Permission`, `AccessRequest`, and `AccessDecision` types and any handler consuming them are unchanged; only the adapter import and the injected provider instance change

### Requirement: Authentication yields a normalized Principal

The port's `authenticate` SHALL take a web-standard `Request` and resolve a `Principal` carrying the caller's identity (`id`), tenant scope (`orgId` when applicable), `roles`, `permissions`, and the raw provider `claims`.

#### Scenario: Valid token resolves a Principal

- **WHEN** a provider adapter receives a `Request` carrying a valid, unexpired token
- **THEN** `authenticate` returns a `Principal` whose `id` is the verified caller identity and whose `roles` and `permissions` are derived from the provider's claims

#### Scenario: Missing or invalid token is a defined outcome, not a crash

- **WHEN** a provider adapter receives a `Request` with a missing, malformed, or expired token
- **THEN** authentication fails with a defined unauthenticated outcome that the binding translates to a 401 response, rather than an unhandled exception

### Requirement: Authorization is a delegating seam

The port SHALL expose `authorize(AccessRequest) -> AccessDecision`. Core holds no policy, ownership, or attribute logic; `authorize` SHALL delegate to the provider's permission check and return an `AccessDecision` (`allowed`, optional `reason`).

#### Scenario: authorize delegates to the provider

- **WHEN** `authorize` is called with a principal, an action, and a permission
- **THEN** the decision is produced by the provider's own permission check, not by core logic

### Requirement: Provider contract is framework-free

The provider interface (`IIdentityProvider`) SHALL declare `authenticate(Request)` and `authorize(AccessRequest)` referencing only the web-standard `Request` and core types, so any provider can implement it without a framework.

#### Scenario: A provider implements the port without a framework

- **WHEN** a new provider adapter is written
- **THEN** it implements `IIdentityProvider` importing only its own SDK, the web-standard `Request`, and core types - never a framework

