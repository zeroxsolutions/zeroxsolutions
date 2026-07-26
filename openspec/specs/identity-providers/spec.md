# identity-providers Specification

## Purpose
TBD - created by archiving change add-identity-lib. Update Purpose after archive.
## Requirements
### Requirement: Clerk adapter verifies session tokens server-side

The `./clerk` adapter SHALL implement `IIdentityProvider` using `@clerk/backend`. It SHALL verify the Clerk session JWT from the request and produce a `Principal` with `id`, `orgId` (from Clerk Organizations), `roles`, and `permissions` read from the session claims.

#### Scenario: Valid Clerk session for an org member

- **WHEN** a Request carries a valid Clerk session JWT for an organization member
- **THEN** `authenticate` returns a `Principal` with the Clerk user id, the organization id, and the member's roles and permissions from claims

#### Scenario: Invalid Clerk token

- **WHEN** a Request carries an expired or tampered Clerk token
- **THEN** `authenticate` fails with a defined unauthenticated outcome without throwing an unhandled error

### Requirement: Firebase adapter verifies ID tokens via Admin SDK

The `./firebase` adapter SHALL implement `IIdentityProvider` using `firebase-admin`. It SHALL verify the Firebase ID token and produce a `Principal` with `id` (the uid), and `roles`, `permissions`, and `orgId` read from custom claims.

#### Scenario: Valid Firebase ID token with claims

- **WHEN** a Request carries a valid Firebase ID token whose custom claims set roles and an org
- **THEN** `authenticate` returns a `Principal` with the uid, the roles, and the orgId from claims

#### Scenario: Valid token without claims

- **WHEN** a Request carries a valid Firebase ID token with no custom claims
- **THEN** `authenticate` returns a `Principal` with empty roles and permissions rather than failing

### Requirement: Provider SDKs are optional peer dependencies

Each provider SDK SHALL be declared as an optional peer dependency, so a consumer that uses only one provider does not install the other.

#### Scenario: Clerk-only consumer does not pull Firebase

- **WHEN** a product imports only `@zeroxsolutions/identity/clerk`
- **THEN** `firebase-admin` is not resolved into its dependency graph

### Requirement: Adapters reference no framework

Provider adapters SHALL import only their SDK, the web-standard `Request`, and core types; they never import Hono, Next, or any framework.

#### Scenario: Adapter is framework-free

- **WHEN** a provider adapter source is inspected
- **THEN** it contains no import of `hono` or `next`

