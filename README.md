# @zeroxsolutions/source

Nx monorepo of the house libraries every ZeroXSolutions product depends on: the backend's
domain and persistence toolkits, the HTTP wire toolkits (error body, query string, and the
JSON:API envelope for a product that answers one), and the isomorphic routing and id helpers.
Nothing here is product code - a library that only one product needs belongs in that product's
repo.

Each package is published independently and consumed through the pnpm `catalog:` of the repo
that uses it, so an upgrade there is one line.

## Packages

Versions are not listed here on purpose - they move with every release and a table nobody
edits goes stale. Read them from the registry (`npm view @zeroxsolutions/<name> version`) or
the consuming repo's catalog. Each package's own README is the current surface.

| Package | Import subpaths | What it owns |
| --- | --- | --- |
| [`cosmic`](./packages/cosmic) | `.` | The Cosmic Python domain core: `Entity` / `ValueObject` / `AggregateRoot`, the `DomainCommand` / `DomainEvent` bases, the in-process `MessageBus` and the `bootstrap` that wires it from a DI container, the `IUnitOfWork` / `IOutboxWriter` / `ICommandHandler` / `IEventHandler` ports, and `IIdGenerator` (uuid v7) / `IClock`. DB-agnostic - the driver impls live in `db`. |
| [`db`](./packages/db) | `.` `./postgres` `./d1` `./utils` | The generic Drizzle toolkit: base table + base repository, the Unit of Work and transactional outbox impls, and the query helpers (filter/sort builders, the queryable-field whitelist, the shared omit masks). Ships **no** domain schema. |
| [`http-error`](./packages/http-error) | `.` `./server` | The plain HTTP error contract: the `{ code, message, fields? }` body, the type-keyed `defineErrorMap` a transport answers a raised domain error from, `HttpError` for a failure decided at the throw site (`.`); the Hono `onError` that renders it (`./server`). Ships no envelope. |
| [`query`](./packages/query) | `.` `./http` `./jsonapi` | The list query for a collection read: one permit-list declaration and one guard (`.`), in two wire spellings that export the same names and produce the same result - plain JSON, read by zod alone (`./http`), and JSON:API bracket params, read by a tokenizer (`./jsonapi`). |
| [`jsonapi`](./packages/jsonapi) | `.` `./server` `./client` | The JSON:API v1.1 **envelope** toolkit, for a product that answers that media type: the zod document/resource schemas and the `errors[]` builder (`.`); ts-japi serialization and content negotiation (`./server`); jsona deserialization (`./client`). The query families are `query/jsonapi`'s. |
| [`routing`](./packages/routing) | `.` | Typed static/dynamic route builders and matchers over path-to-regexp. Isomorphic. |
| [`realtime`](./packages/realtime) | `.` `./server` `./cloudflare` | The WebRTC SFU room mechanism: the signaling wire contract (`.`); a runtime-free room session machine and the provider port (`./server`); the Cloudflare Realtime SFU impl, the Durable Object base and the upgrade hop (`./cloudflare`). Owns no table and ships no CLI. |
| [`realtime-client`](./packages/realtime-client) | `.` `./react` | The browser half of the realtime room: the signaling transport, the room-state reducer and local-track helpers (`.`); the `useRealtimeRoom` binding (`./react`). Peers on `realtime` so one wire contract cannot be satisfied by two versions. |
| [`typeid`](./packages/typeid) | `.` `./zod` | The TypeID codec over uuid v7, plus the optional zod entry that adds `.typeid(prefix)` to `z.uuid()`. |

`cosmic` and `db` are backend-only; the rest are consumed on both sides of the wire.

**Three wire concerns, split by what actually differs.** The error body (`http-error`), the query
string (`query`) and the response envelope (`jsonapi`) are chosen independently: a product answering a
plain body takes the first two, one answering JSON:API takes all three. Inside `query` the split is by
**parser**, not by name - a JSON family needs no grammar and a bracket key needs a tokenizer - which is
why both spellings sit in one package over one permit-list rather than in two packages that would each
own a copy of it.

## Consuming a package

These publish to a private registry, so a consuming repo points the scope at it before
installing:

```
# .npmrc in the consuming repo (or ~/.npmrc)
@zeroxsolutions:registry=https://npm.zeroxsolutions.com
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
