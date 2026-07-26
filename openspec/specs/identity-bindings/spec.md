# identity-bindings Specification

## Purpose
TBD - created by archiving change add-identity-lib. Update Purpose after archive.
## Requirements
### Requirement: Hono binding resolves a Principal via an injected provider

The `./hono` binding SHALL expose a middleware that takes an injected `IIdentityProvider`, calls `provider.authenticate(c.req.raw)`, and places the resolved `Principal` on the request context.

#### Scenario: Principal is resolved and contextualized

- **WHEN** the Hono middleware runs on a request with a valid token, given an injected provider
- **THEN** the resolved `Principal` is available on the Hono context for downstream handlers

#### Scenario: No core or provider type depends on Hono

- **WHEN** the core and provider sources are inspected
- **THEN** no core or provider type references Hono; only the `./hono` binding does

### Requirement: Hono binding gates a route via provider authorization

The binding SHALL offer a route guard that calls the provider's `authorize` with the resolved principal and the required permission, returning `403` when denied and continuing when allowed.

#### Scenario: Missing permission is denied

- **WHEN** a route requires a permission the resolved Principal lacks
- **THEN** the binding returns a 403 response

#### Scenario: Present permission continues

- **WHEN** a route requires a permission the resolved Principal has
- **THEN** the request proceeds to the handler

### Requirement: Bindings are thin adapters

A binding SHALL import core types and its framework only; all authentication and authorization decisions SHALL delegate to the injected provider. The binding holds no auth logic of its own.

#### Scenario: Binding delegates every decision

- **WHEN** the binding source is inspected
- **THEN** every auth decision is a call into the injected provider; the binding contains no token verification or permission logic

### Requirement: Framework SDKs are optional peer dependencies

Each framework SDK SHALL be an optional peer dependency, so a consumer installs only the framework it uses.

#### Scenario: Hono consumer does not pull Next

- **WHEN** a product imports `@zeroxsolutions/identity/hono`
- **THEN** `next` is not resolved into its dependency graph

