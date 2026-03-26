# @zeroxsolutions/source

Nx monorepo containing shared libraries for ZeroX Solutions backend services.

## Packages

| Package | Description | Version |
| ------- | ----------- | ------- |
| [`@zeroxsolutions/common`](./packages/common) | Hono middleware, Firebase auth, response schemas, routing utilities | `0.0.3` |
| [`@zeroxsolutions/db`](./packages/db) | Base entities, repository patterns, and query utilities on Drizzle ORM (PostgreSQL & D1) | `1.1.3` |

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
