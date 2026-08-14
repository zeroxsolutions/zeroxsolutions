# @zeroxsolutions/source

Nx monorepo of the house libraries every ZeroXSolutions product depends on: the backend's
domain and persistence toolkits, the JSON:API wire toolkit shared by services and frontends,
and the isomorphic routing and id helpers. Nothing here is product code - a library that only
one product needs belongs in that product's repo.

Each package is published independently and consumed through the pnpm `catalog:` of the repo
that uses it, so an upgrade there is one line.

## Packages

Versions are not listed here on purpose - they move with every release and a table nobody
edits goes stale. Read them from the registry (`npm view @zeroxsolutions/<name> version`) or
the consuming repo's catalog. Each package's own README is the current surface.

| Package | Import subpaths | What it owns |
| --- | --- | --- |
| [`cosmic`](./packages/cosmic) | `.` | The Cosmic Python domain core: `Entity` / `ValueObject` / `AggregateRoot`, the `DomainCommand` / `DomainEvent` bases, the in-process `MessageBus` and the `bootstrap` that wires it from a DI container, the `IUnitOfWork` / `IOutboxWriter` / `ICommandHandler` / `IEventHandler` ports, `IIdGenerator` (uuid v7) / `IClock`, and `Brand`. DB-agnostic - the driver impls live in `db`. |
| [`db`](./packages/db) | `.` `./postgres` `./d1` `./utils` | The generic Drizzle toolkit: base table + base repository, the Unit of Work and transactional outbox impls, and the query helpers (filter/sort builders, the queryable-field whitelist, the shared omit masks). Ships **no** domain schema. |
| [`jsonapi`](./packages/jsonapi) | `.` `./server` `./client` | The JSON:API v1.1 toolkit: the zod document/resource schemas, the query permit-list and its bracket-param parser/renderer, the `errors[]` builder and type-keyed error map (`.`); ts-japi serialization and content negotiation (`./server`); jsona deserialization (`./client`). |
| [`routing`](./packages/routing) | `.` | Typed static/dynamic route builders and matchers over path-to-regexp. Isomorphic. |
| [`typeid`](./packages/typeid) | `.` `./zod` | The TypeID codec over uuid v7, a type-to-prefix registry, and an optional zod boundary schema. |

`cosmic` and `db` are backend-only; `jsonapi`, `routing` and `typeid` are consumed on both
sides of the wire.

## Consuming a package

These publish to a private registry, so a consuming repo points the scope at it before
installing:

```
# .npmrc in the consuming repo (or ~/.npmrc)
@zeroxsolutions:registry=https://npm.chiselart.dev
```

Pin the version once in that repo's `pnpm-workspace.yaml` catalog and reference `catalog:`
from every package that needs it - two projects on two versions of one toolkit is the failure
this avoids.

## Working in this repo

Requires Node and Nx as pinned in `.tool-versions`; pnpm is the only package manager. Drive
every task through Nx rather than a tool binary, and address a project by its scoped name:

```bash
pnpm install
pnpm nx run-many -t lint typecheck build test          # the gate the pre-commit hook runs
pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/jsonapi
pnpm nx graph
```

`typecheck` is a separate target from `build` on purpose: `tsconfig.lib.json` excludes
`*.spec.ts` from the build and the test runner transpiles without checking, so specs are only
type-checked by that fourth target.

### Adding a library

```bash
pnpm nx g @nx/js:library packages/<name> --name=@zeroxsolutions/<name> \
  --bundler=tsc --unitTestRunner=vitest --linter=eslint --publishable --dry-run
```

Read the file list, then run it without `--dry-run`. Three things the flags are load-bearing
for:

- The positional is the **directory**. Passing the scoped name there instead puts the project
  in a folder literally named `@zeroxsolutions/<name>` at the repo root - `--name` is what
  carries the scope onto `package.json`, which is the identity Nx and every `-p` flag resolve.
- `--bundler`, `--unitTestRunner` and `--linter` each default to `none`, and an omitted one
  silently leaves the project without that target - invisible until the gate skips it.
- Steer the output with generator options, never by hand-editing the generated config
  afterwards: Nx cannot see the edit and the next run overwrites it.

## Releasing

Projects are versioned **independently** from conventional commits:

```bash
pnpm nx release -p @zeroxsolutions/<name> --dry-run
pnpm nx release -p @zeroxsolutions/<name> --yes
git push origin master --follow-tags
```

Two things the dry run will show you and it is worth expecting:

- Below `1.0.0`, a `feat` bumps the **patch**, not the minor - semver's pre-release rules, not
  a misconfiguration.
- A package that **depends** on the one you are releasing is version-bumped too. Release it in
  the same command, or its manifest claims a version the registry does not have.

## Specs

Capabilities are specified under `openspec/`: `specs/` holds the living specification per
capability, `changes/` holds proposals in flight, and `changes/archive/` holds those already
shipped. A completed change is folded into the living specs and archived in one step:

```bash
openspec list
openspec archive <change-name> --yes
```
