# @zeroxsolutions/source

Nx monorepo of the house libraries every ZeroXSolutions product depends on: the backend's
domain and persistence toolkits, the JSON:API wire toolkits (the query a caller may send, the
document a server answers, and the negotiation and client reading around them), the Hono handlers
that wire them, the mail and queue seams, and the isomorphic routing and id helpers.
Nothing here is product code - a library that only one product needs belongs in that product's
repo.

Each package is published independently and consumed through the pnpm `catalog:` of the repo
that uses it, so an upgrade there is one line.

## Packages

Versions are not listed here on purpose - they move with every release and a table nobody
edits goes stale. Read them from the registry (`npm view @zeroxsolutions/<name> version`) or
the consuming repo's catalog. Each package's own README is the current surface.

| Package                                         | Import subpaths                                                    | What it owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`cosmic`](./packages/cosmic)                   | `.`                                                                | The Cosmic Python domain core: `Entity` / `ValueObject` / `AggregateRoot`, the `DomainCommand` / `DomainEvent` bases, the in-process `MessageBus` and the `bootstrap` that wires it from a DI container, the `IUnitOfWork` / `IOutboxWriter` / `ICommandHandler` / `IEventHandler` ports, and `IIdGenerator` (uuid v7) / `IClock`. DB-agnostic - the driver impls live in `db`.                                                                                                                    |
| [`db`](./packages/db)                           | `./postgres` `./d1` `./utils` `./testing`                          | The generic Drizzle toolkit: the id column and audit timestamps a table takes, a base repository split as Spring Data's is (public reads and writes by id or over options, protected ones over a `where` for named finders), reading a neutral `read`/`filter`/`orderBy`, and the Unit of Work and transactional outbox impls, for Postgres and D1; `defineReads`, `relationsOf` and the filter vocabulary (`./utils`); a disposable Postgres for tests (`./testing`). Ships **no** domain schema. |
| [`query`](./packages/query)                     | `.`                                                                | The query a caller may send a read, in the JSON:API spelling (`page`, `sort`, the labelled `filter`, `fields[TYPE]`, `include`): one permit-list declaration and one guard for a collection and a single resource. The guard answers every permitted type's fieldset, and a permit-list declared `as const` types the result.                                                                                                                                                                      |
| [`response`](./packages/response)               | `.`                                                                | The document a server answers: resource declarations and their serializers, the `okResponse` / `listResponse` / `errorResponse` descriptors, `declaredDocumentShape` (the permit-list a declaration implies), the `errors[]` document and the type-keyed error map.                                                                                                                                                                                                                                |
| [`jsonapi`](./packages/jsonapi)                 | `.` `./client`                                                     | The JSON:API halves that are not a response body: content negotiation from two header strings and `findOptionsOf`, which turns a guarded query into a finder's options (`.`); document deserialization for a client (`./client`).                                                                                                                                                                                                                                                                  |
| [`server`](./packages/server)                   | `.` `./hono`                                                       | The guards' errors, the surface vocabulary and the HTTP server span rule over telemetry's `ISpan` (`.`); every Hono handler the house ships: the environment gate over a worker's own bindings schema, the central `onError`, the OpenAPIHono `defaultHook`, the content-negotiation middleware and `traceRequest` (`./hono`) - kept here so `query`, `response` and `jsonapi` carry no framework peer.                                                                                            |
| [`mail`](./packages/mail)                       | `.` `./cloudflare`                                                 | The mail seam: a composed message, the port that sends it and its typed refusals (`.`); the Cloudflare Email Sending adapter (`./cloudflare`). Templates, locales and delivery records stay in the product.                                                                                                                                                                                                                                                                                        |
| [`queue`](./packages/queue)                     | `.` `./cloudflare`                                                 | The queue seam: the send port and its failure, the consumer that decodes and settles every message of a batch exactly once, and the span over one message, written through telemetry's `ISpan` (`.`); the Cloudflare Queues adapter (`./cloudflare`). What a message means stays in the product.                                                                                                                                                                                                   |
| [`sms`](./packages/sms)                         | `.` `./esms` `./twilio`                                            | The SMS seam: a composed message, the port that sends it and its typed refusals (`.`); the eSMS and Twilio adapters (`./esms`, `./twilio`). Templates, locales and delivery records stay in the product.                                                                                                                                                                                                                                                                                           |
| [`media`](./packages/media)                     | `.` `./cloudflare-images` `./r2` `./cloudflare-stream` `./testing` | The media seams: the image encoder, image store and video host ports and their typed refusals (`.`); the Cloudflare Images, R2 and Cloudflare Stream adapters (one subpath each); the fakes a spec stands in with (`./testing`). Sizes, formats, keys and wire codes stay in the product.                                                                                                                                                                                                          |
| [`telemetry`](./packages/telemetry)             | `.` `./cloudflare` `./opentelemetry`                               | The span port every trigger writes, `ISpan` (`rename`, `setAttribute`, `fail`), with `untracedSpan` for a runtime with no span open, and what a failed unit of work records: `errorType` and `exceptionOf`, the exception log record's attributes (`.`, runtime-free); the Workers adapter `CloudflareSpan` (`./cloudflare`); the `@opentelemetry/api` adapter `OpenTelemetrySpan` (`./opentelemetry`).                                                                                            |
| `template`                                      | -                                                                  | Moved to `@zeroxsolutions/editor-core`'s `template/*` entries in zeroxsolutions/ui ([`src/template`](https://github.com/zeroxsolutions/ui/tree/master/packages/editor-core/src/template)).                                                                                                                                                                                                                                                                                                         |
| [`routing`](./packages/routing)                 | `.`                                                                | Typed static/dynamic route builders and matchers over path-to-regexp. Isomorphic.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| [`realtime`](./packages/realtime)               | `.` `./server` `./cloudflare`                                      | The WebRTC SFU room mechanism: the signaling wire contract (`.`); a runtime-free room session machine and the provider port (`./server`); the Cloudflare Realtime SFU impl, the Durable Object base and the upgrade hop (`./cloudflare`). Owns no table and ships no CLI.                                                                                                                                                                                                                          |
| [`realtime-client`](./packages/realtime-client) | `.` `./react`                                                      | The browser half of the realtime room: the signaling transport, the room-state reducer and local-track helpers (`.`); the `useRealtimeRoom` binding (`./react`). Peers on `realtime` so one wire contract cannot be satisfied by two versions.                                                                                                                                                                                                                                                     |
| [`typeid`](./packages/typeid)                   | `.` `./zod`                                                        | The TypeID codec over uuid v7, plus the optional zod entry that adds `.typeid(prefix)` to `z.uuid()`.                                                                                                                                                                                                                                                                                                                                                                                              |
| [`units`](./packages/units)                     | `.`                                                                | Money in its smallest unit, an exchange rate read with a whole unit first, and distance, temperature and weight converted on the device. Pure functions over `Intl` and exact definitions.                                                                                                                                                                                                                                                                                                         |
| [`observer`](./packages/observer)               | `.`                                                                | The GoF Observer's `Subject`: `attach` answers a detach that undoes that attach alone, `detach` removes it for every caller, and `notify` hands every observer the change and never throws; an observer that throws or rejects is reported to the `report` the Subject was built with and stops neither the others nor the caller. Runtime-free.                                                                                                                                                   |

`cosmic`, `db`, `server`, `mail`, `sms`, `media` and `queue` are backend-only; the rest are consumed on both sides of the wire.

**Three packages for one standard, split by which side of the exchange each serves:** what a caller may
address (`query`), what a server answers (`response`), and what a client negotiates and reads back
(`jsonapi`). Each holds its decisions as plain functions over values; `server` holds the Hono handlers
that call them.

## Consuming a package

These publish to the public npm registry, so a consuming repo needs no scope or registry
configuration to install them.

Pin the version once in that repo's `pnpm-workspace.yaml` catalog and reference `catalog:`
from every package that needs it - two projects on two versions of one toolkit is the failure
this avoids.

## Working in this repo

Requires Node and Nx as pinned in `.tool-versions`; pnpm is the only package manager. Drive
every task through Nx rather than a tool binary, and address a project by its scoped name:

```bash
pnpm install
pnpm nx run-many -t lint typecheck build test          # the targets the pull-request gate runs
pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/jsonapi
pnpm nx graph
```

`typecheck` is a separate target from `build` on purpose: `tsconfig.lib.json` excludes
`*.spec.ts` from the build and the test runner transpiles without checking, so specs are only
type-checked by that fourth target.

### Adding a library

```bash
pnpm nx g @nx/js:library packages/<name> --name=@zeroxsolutions/<name> \
  --bundler=tsc --unitTestRunner=vitest --linter=oxlint --publishable --dry-run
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

Projects are versioned **independently** from conventional commits, one subcommand at a time:

```bash
pnpm nx release version -p @zeroxsolutions/<name> --dry-run
pnpm nx release version -p @zeroxsolutions/<name>
pnpm nx release changelog <new version> -p @zeroxsolutions/<name> \
  --from @zeroxsolutions/<name>@<previous version> --git-commit=false --git-tag=false
git commit -- packages/<name>/CHANGELOG.md
pnpm nx release publish -p @zeroxsolutions/<name>
git push origin master --follow-tags
```

The top-level `nx release` refuses to run while `nx.json` sets `git` under `release.version` and
`release.changelog`. The version step tags before the changelog runs, so a changelog without
`--from` finds no commits after the tag and writes an empty entry.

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
