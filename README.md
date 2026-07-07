# @zeroxsolutions/source

Nx monorepo of shared libraries for the ZeroX stack (backend services + shared frontend contracts).

## Packages

| Package | Description | Version |
| ------- | ----------- | ------- |
| [`@zeroxsolutions/cosmic`](./packages/cosmic) | DB-agnostic Cosmic Python domain toolkit — aggregates, value objects, message bus, unit-of-work port | `0.0.2` |
| [`@zeroxsolutions/db`](./packages/db) | Base entities, repository patterns, query utilities, unit of work + transactional outbox on Drizzle ORM (PostgreSQL & D1) | `1.2.0` |
| [`@zeroxsolutions/jsonapi`](./packages/jsonapi) | Full JSON:API v1.1 building blocks — document/error/query schemas, server serializer, client deserializer | `0.0.4` |
| [`@zeroxsolutions/routing`](./packages/routing) | Typed static/dynamic route helpers on path-to-regexp — isomorphic | `0.0.2` |

## Prerequisites

- **Node.js** >= 20
- **pnpm** (package manager)
- **Nx** 22.x

## Getting Started

```bash
# Install dependencies
pnpm install

# Build all packages
nx run-many -t build

# Test all packages
nx run-many -t test

# Lint all packages
nx run-many -t lint
```

## Generate a New Library

```bash
nx g @nx/js:lib packages/<name> --publishable --importPath=@zeroxsolutions/<name>
```

## Releasing

```bash
# Version and publish (uses conventional commits)
nx release

# Preview without publishing
nx release --dry-run
```

## Project Graph

```bash
nx graph
```
