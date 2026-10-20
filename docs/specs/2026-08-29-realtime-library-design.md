# `@zeroxsolutions/realtime` - Design

**Status:** proposed
**Date:** 2026-08-29
**Consuming repo at time of writing:** `classify` (the only product with signaling code)

## The problem

Classify carries a complete WebRTC SFU room mechanism spread across three places, none of
which is a library:

```
packages/room-protocol/          a project holding only wire schemas
packages/rooms/src/lib/utils/    room-presence.ts, room-tracks.ts  - pure reducers
packages/rooms/src/lib/types/    room-presence.ts                  - Dispatch, PresenceConnection
packages/rooms/src/lib/adapters/ realtime-provider.ts              - IRealtimeProvider + Cloudflare impl
packages/rooms/src/entrypoints/  signaling/app.ts                  - the Durable Object
apps/web-app/src/lib/            signaling-client, room-state, local-tracks, parse-server-frame
apps/web-app/src/types/          signaling.ts, room-state.ts
```

Measured against classify's own vocabulary (`session|attempt|exam|class|org|student|teacher|
enroll`), every hit in those twelve files is either the SFU's own `session` or the keyword
`class` in `export class`. **The mechanism names no product concept.**

Two consequences the product pays for today:

- `packages/room-protocol` exists only because `apps/web-app` must not import
  `@zeroxsolutions/rooms` - that barrel opens `import 'reflect-metadata'` and pulls tsyringe,
  Hono, drizzle and postgres into a browser bundle. It is a bundling workaround wearing the
  name of a bounded context.
- `packages/rooms/src/room-key/` is a published subpath whose whole body is a template
  literal, existing so the gateway can spell a Durable Object name without importing the
  server graph.

## Goal

One published package that owns the entire generic mechanism, split by what a consumer may
LOAD, shaped after `better-auth`: a server factory whose instance answers requests, a client
factory, and a schema the product owns.

Both `packages/room-protocol` and `packages/rooms/src/room-key/` are **deleted** from classify
as a result. Neither is replaced by an equivalent inside classify.

### Non-goals

- A framework binding other than React. `./svelte` and `./vue` are where the client package
  grows; neither is written until a product asks.
- A second SFU vendor. The port already exists; a second impl is written when a second vendor
  does.

## Why a house library and not a classify package

The README's line - _"a library that only one product needs belongs in that product's repo"_ -
is not what this repo practises:

```
routing    classify                                              1 product
jsonapi    (no product)                                          0 products
cosmic     affitrack chiselhub classify                          3
db         affitrack centify chiselhub classify mmovn pixel-platform   6
```

`routing` ships with one consumer and `jsonapi` with none. The admission test this repo
actually applies is whether the package owns a house-wide concern with no product code in it,
which the measurement above answers.

The infrastructure for a second consumer is already shared and flag-gated:
`tf-modules/cloudflare/realtime.tf` declares `cloudflare_calls_sfu_app` under
`count = var.realtime_enabled ? 1 : 0`, and `travel/iac/main.tf` already carries its `moved`
block.

## Package shape

Name: **`realtime`** - one word, like every package here, and the name Cloudflare gives the
product plus the name the terraform module already uses.

This repo builds with plain `tsc --build` (`rootDir: src`, `include: src/**/*.ts`), so every
top-level `src/<name>.ts` becomes `dist/<name>.js` with no `additionalEntryPoints`. Entries are
top-level files; concerns are folders under `src/lib/`. That is `jsonapi`'s layout.

| subpath        | entry               | owns                                                                                                                                                                                                                                 | may be loaded by   |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| `.`            | `src/index.ts`      | the wire contract: `participantSchema`, `localTrackSchema`, `remoteTrackSchema`, `clientMessageSchema`, `serverMessageSchema` and their inferred types                                                                               | both sides         |
| `./server`     | `src/server.ts`     | `createRealtime()` - the room session machine - plus the types its signature names: `Realtime`, `Dispatch`, `PresenceConnection`, the `IRealtimeProvider` port. The reducers stay internal, so renaming one is not a breaking change | any server runtime |
| `./cloudflare` | `src/cloudflare.ts` | everything Cloudflare: `cloudflareRealtime()` (the SFU control-API impl), `RealtimeRoom extends DurableObject`, and `realtimeUpgrade()` (the routing hop)                                                                            | a Worker only      |

`.` depends on zod alone and is the half a browser reaches, through the client package below.

**`./server` must not import `cloudflare:workers`, and must name no Cloudflare type** -
`DurableObject`, `DurableObjectNamespace`, `DurableObjectState`, `WebSocketPair`. That line is
where this package's honesty lives, and it is checkable:

```sh
grep -rn "cloudflare:workers\|DurableObject\|WebSocketPair" src/lib/{presence,provider} src/server.ts   # -> 0
```

This is the split `db` already ships: a generic `.` with `./postgres` and `./d1` beside it.

```
packages/realtime/src/
|-- lib/
|   |-- protocol/       participant.ts  signaling.ts
|   |-- presence/       roster.ts  tracks.ts          (the pure reducers)
|   |-- session/        machine.ts                     (ClientMessage -> Dispatch[], runtime-free)
|   |-- provider/       port.ts
|   `-- cloudflare/     sfu.ts  realtime-room.ts  upgrade.ts
|-- index.ts
|-- server.ts
`-- cloudflare.ts
```

## The server API

Shaped after `betterAuth(config)`: a factory taking already-resolved ports, returning an
instance a transport mounts. Two things the shape must not copy from HTTP.

**A binding is not config.** In-house, the auth instance is built per invocation on the
request-scoped container, and `dependencies.ts` states why:

> on Workers a binding exists only on `c.env`, so a callback installed where no `c` is in scope
> could register nothing but module-scope values shared across invocations.

`createBetterAuth` takes `db` and `emailSender` - values already resolved from `c.env` - never
`c.env` itself. `createRealtime` does the same.

**A 101 upgrade is not runtime-portable.** `betterAuth().handler(Request)` is generic because
HTTP is; a WebSocket upgrade with hibernation is a Cloudflare mechanism. So the factory is
generic and the handler ships from `./cloudflare`.

```ts
// @zeroxsolutions/realtime/server - no Cloudflare type appears here
export function createRealtime(config: {
  provider: IRealtimeProvider; // the SFU port, already constructed
}): Realtime;

interface Realtime {
  admit(userId: string): Promise<Participant>;
  onFrame(frame: unknown, connection: PresenceConnection, others: readonly PresenceConnection[]): Promise<FrameResult>;
  onDropped(connection: PresenceConnection, others: readonly PresenceConnection[]): Dispatch[];
}
```

That is the whole generic surface: inbound frame plus current connections in, outbound
dispatches out. It holds no socket, no state and no binding, so its specs need neither.

### No plugin system, and the one guarantee that keeps the door open

`Realtime` is not generic over its message union and there is no `$Infer`. better-auth needs
one because its config changes the shapes it answers with - `Auth<Options>` reads
`InferPluginTypes<Options>` off the `plugins` array, so `betterAuth({ plugins: [organization()] })`
has a `Session` no static export can name. This union is fixed: five client frames, six server
frames, no plugin argument. Every consumer's `ClientMessage` and `ServerMessage` are identical
and already exported from `.`, so `$Infer` would read back exactly what an `import type` gives.

Adding extensibility later is additive on the type side - `interface Realtime` widening to
`interface Realtime<TExtra = never>` breaks no consumer who wrote `Realtime`. The runtime side
is the half that could be closed off by accident, so v0 states it as a guarantee:

**An unrecognized frame is answered with `{ type: 'error', code: 'bad-message' }` and the
connection stays open.** Never a close, never a throw.

Classify already behaves this way (`entrypoints/signaling/app.ts:51`), which is why this costs
nothing to promise. It is written down because the alternative - closing the socket - would make
a later message type a behaviour change for every deployed client, and that is not a thing a
minor version may do.

### Wiring it in the product

```ts
// packages/rooms/src/lib/utils/room-realtime.ts - the product's own factory, mirroring createBetterAuth
export function createRoomRealtime(config: { provider: IRealtimeProvider }): Realtime {
  return createRealtime({ provider: config.provider });
}
```

```ts
// entrypoints/http/middlewares/dependencies.ts - built where `c` is in scope, like TOKENS.AUTH
tsyringe((container) => {
  container.register(TOKENS.REALTIME, {
    useValue: createRoomRealtime({
      provider: cloudflareRealtime({ appId: c.env.REALTIME_APP_ID, appSecret: c.env.REALTIME_APP_SECRET }),
    }),
  });
});
```

**Reversed after review: the identity header is a constant internal to the hop, not
configuration.** It was specified as `identity.header` on the theory that the header name is
product policy the library takes as input. That was wrong for one reason: a name the consumer
supplies is a name two halves can disagree about, and neither half owned stripping a
client-supplied value. `realtimeUpgrade` now takes the caller the consumer's own authorization
resolved and stamps it, and `Headers.set` drops every inbound value of that name in the same
call - the stamp is the strip. The header name lives in one internal module both halves import,
so a consumer cannot name it or spell it differently in the two halves. What stays product policy
is who the caller IS; what stopped being configuration is which header carries them.

**What this does NOT do, and the wiring rule that still matters.** `RealtimeRoom` reads the header
off whatever request reached it. It verifies presence, not provenance - there is no secret, no
marker, and nothing distinguishing a stamped request from a raw one. So a consumer who reaches the
namespace binding directly, `env.ROOM.get(id).fetch(request)`, hands the client's own header
straight to `admit()`. The room is a private binding-only object that trusts its caller, which the
trust boundary permits; what makes it safe is that `realtimeUpgrade` is the ONLY path to it. That
is the consumer's invariant to hold, and no type can hold it for them.

### The Cloudflare half

Five exports, all in `./cloudflare`: `cloudflareRealtime` and its class `CloudflareRealtimeProvider`,
the error `RealtimeCallFailed` it throws, `RealtimeRoom`, and `realtimeUpgrade`.

`realtimeUpgrade` is the routing hop - it answers `426` when the request is not an upgrade and
otherwise hands the raw request to the object named by `key`:

```ts
// entrypoints/http/routes/room-ws.ts - the key and the caller both come from the authorized
// session, never from the path: a room key off the URL lets a client name any room.
const upgrade = realtimeUpgrade({ room: c.env.ROOM });
app.get('/orgs/:orgId/rooms/:roomKey/ws', async (c) => {
  const session = await authorize(c);
  return upgrade(c.req.raw, { key: `session:${session.roomId}`, userId: session.userId });
});
```

**The library never derives that key.** How a product addresses a room is the product's
business: in classify it is `RoomKey`, whose two kinds are `session` and `attempt`.

`RealtimeRoom` is the Durable Object. Wrangler names a class in the deploying worker's entry and
that class needs the product's bindings type, so the library ships a base and the product
declares the class:

```ts
// packages/rooms/src/entrypoints/signaling/app.ts - all that survives
import { RealtimeRoom, cloudflareRealtime } from '@zeroxsolutions/realtime/cloudflare';
import { createRoomRealtime } from '../../lib/utils/index.js';

/** One instance per room key, so every participant of one room lands on the same object. */
export class SignalingRoom extends RealtimeRoom<AppBindings> {
  protected override realtime(env: AppBindings) {
    return createRoomRealtime({
      provider: cloudflareRealtime({ appId: env.REALTIME_APP_ID, appSecret: env.REALTIME_APP_SECRET }),
    });
  }
}
```

`wrangler.jsonc` is unchanged: `"durable_objects": { "bindings": [{ "name": "ROOM",
"class_name": "SignalingRoom" }] }`.

`RealtimeRoom` owns everything the machine refuses to: `acceptWebSocket`, hibernation, and
rebuilding `PresenceConnection[]` from `ctx.getWebSockets()` on wake. It reads the caller from
the header the hop stamped and from nothing else - never from a signaling message.

## The client package

A second published package, **`@zeroxsolutions/realtime-client`**, not a subpath of the first.

| subpath             | entry          | owns                                                                                                                                                                                             |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.`                 | `src/index.ts` | `SignalingClient` (a WebSocket adapter class), `parseServerFrame`, `reduceRoomState`, `initialRoomState`, `describeLocalTracks`, and the `RoomState` / `SignalingHandlers` types. Framework-free |
| `./react`           | `src/react.ts` | `useRealtimeRoom()`. `react` as a peer, `^19`                                                                                                                                                    |
| `./svelte`, `./vue` | later          | one top-level `src/<name>.ts` each; this repo's `tsc` build emits the entry with no config                                                                                                       |

Three reasons it is a package and not `@zeroxsolutions/realtime/client`:

- **The tsconfig boundary is real.** Every `tsconfig.lib.json` here pins `types: ["node"]` and
  `CLAUDE.md` scaffolds with `--testEnvironment=node`. This code drives `RTCPeerConnection`,
  `MediaStream` and `WebSocket`, and its specs need a DOM. A package gets its own
  `lib: ["DOM"]` and its own jsdom vitest config; a subpath would put a mixed `types` array on
  a project whose server half must never see one.
- **Release independence.** `nx release` here is per-project on conventional commits. A React
  fix must not bump the version every Worker installs.
- **It is this repo's first React project.** That is worth a boundary rather than a subpath.

better-auth ships `./client` and `./react` inside one package, so the divergence is deliberate:
better-auth's server half is Node-typed and its client half is DOM-typed inside a repo that
never pinned `types` globally. This one did.

**The version-drift objection, and its fix.** Two packages can drift across one wire contract -
a client at `0.3` talking to a server at `0.1`. So `realtime-client` takes
`@zeroxsolutions/realtime` as a **peer dependency** with a caret range, not a normal one. The
protocol version becomes an install-time constraint instead of a runtime surprise, and `.` -
zod schemas only - is the sole thing it reaches for.

### The framework-free half

```ts
import { SignalingClient, reduceRoomState, initialRoomState, type RoomState } from '@zeroxsolutions/realtime-client';

let state: RoomState = initialRoomState;
const socket = new SignalingClient(ticketUrl, {
  onOpen: () => socket.send({ type: 'join' }),
  onMessage: (message) => {
    state = reduceRoomState(state, message);
  },
});
```

**Deferred: the imperative facade.** This section originally specified `createRealtimeClient()`
returning an object with `.on('roster', cb)`, `.join()` and `.publish(stream)` - the shape the
"." row above first named. It was not built. Building it would make `useRealtimeRoom` (below) a
thin subscription over that facade's own connection lifecycle, but the React section specifies
`useRealtimeRoom` as the lifecycle owner itself - the effect that resolves the ticket, opens the
socket, negotiates the peer connection and tears both down on leave or unmount. The two halves of
this spec disagreed on who owns the lifecycle, and the React half is what got built: `.` ships
`SignalingClient` as a caller-driven WebSocket adapter composed with the pure `reduceRoomState`
reducer, not behind an owning facade. `createRealtimeClient` stays a live idea for a
framework-free caller that wants the same lifecycle ownership `useRealtimeRoom` has - recorded
here as future work, not deleted, for whoever picks it up next.

### The React half

`apps/web-app/src/hooks/use-room-connection.ts` is 237 lines whose imports split cleanly:

```
generic   room-protocol, describeLocalTracks, reduceRoomState, RoomState, SignalingClient
product   ApiError, RoomRef, useRoomTicket
```

`RoomRef` is `{ kind: 'session' | 'exam', orgId, sessionId | attemptId }` and `useRoomTicket`
is a TanStack mutation against `api.v1.orgs[':orgId'].sessions[':sessionId'].room.ticket.$post`.
Both are classify's. But `useRoomTicket` returns exactly one thing -
`{ resolveTicketUrl: () => Promise<string> }` - and that is the seam:

```ts
// @zeroxsolutions/realtime-client/react
export function useRealtimeRoom(options: {
  resolveUrl: () => Promise<string>; // the product issues the ticket
  autoSubscribe?: boolean | ((track: RemoteTrack) => boolean); // default true
}): RoomConnection;
```

```ts
// apps/web-app/src/hooks/use-room-connection.ts - all that survives
export function useRoomConnection(ref: RoomRef): RoomConnection {
  const { resolveTicketUrl } = useRoomTicket(ref);
  return useRealtimeRoom({ resolveUrl: resolveTicketUrl });
}
```

`autoSubscribe` is why the hook can move at all. Line 101 today is an unconditional
`void subscribe(message.track)` on every `track-available`, which makes egress `N(N-1)` in a
room of `N`. That is a cost decision, and a knob hands it back to the product without leaving
237 lines of connection lifecycle behind to hold it.

The hook uses `useCallback`, `useEffect`, `useRef` and `useState` and nothing else - no Next.js,
no router, no store - so `./react` needs `react` as its only peer.

## Persistence: none

**The library owns no table, no migration and no ORM.** It never reads or writes a database,
and it ships no CLI, because there is no schema to generate.

`createRealtime()` takes a provider. `provider.createSession()` answers
a `RealtimeSession`; the machine hands that value back to its caller and forgets it. Whether the
value is stored, in what column, under whose tenancy and with what index is the product's
decision, and only the product can make it - classify's `room_connections` is
`{ id, orgId, roomKey, sfuSessionId, appId }`, of which the library could ever have known two.

That is the whole reason. A library owning two columns of a five-column table would own the
migration for the other three, force its own table name on every product, and drag drizzle into
the dependency list of a package whose job is a WebSocket. What the product loses is a `pgTable`
literal it can write in six lines.

Classify therefore keeps `room_connections`, its aggregate, its repository and its migrations
exactly as they are. Nothing in this spec touches them.

## What classify keeps

| Stays                                                        | Why                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `RoomKey`, `RoomTarget = 'session' \| 'attempt'`             | a class session and an exam attempt are classify's nouns                          |
| `RoomConnection` aggregate, `RoomProvisioned` event          | domain and the outbox contract other contexts read                                |
| `room_connections`, its aggregate, repository and migrations | the library persists nothing; see Persistence                                     |
| provision and ticket routes, and their authorization         | who may enter a room is a product decision                                        |
| `useRoomTicket`, `RoomRef`, and a 3-line `useRoomConnection` | issuing a ticket is a product endpoint; `RoomRef` names classify's two room kinds |
| `class SignalingRoom extends RealtimeRoom`                   | wrangler needs a named class in the worker's entry                                |

## Migration

Ordered so classify builds at every step.

1. **Publish `realtime@0.1.0`** with `.` only - `packages/room-protocol/src/lib/{participant,signaling}.ts`
   verbatim.
2. **classify**: point all 16 `@zeroxsolutions/room-protocol` import sites at
   `@zeroxsolutions/realtime`; `nx g @nx/workspace:remove @zeroxsolutions/room-protocol`.
   -> **`packages/room-protocol` is gone.**
3. **Publish `realtime-client@0.1.0`** with `.` only, peer-depending on `realtime@^0.1`. Content
   is web-app's `lib/{signaling-client,room-state,local-tracks,parse-server-frame}.ts` and
   `types/{signaling,room-state}.ts`.
4. **classify**: web-app imports those from `@zeroxsolutions/realtime-client`; delete the six
   modules.
5. **Publish `realtime@0.2.0`** adding `./server` and `./cloudflare`, and
   **`realtime-client@0.2.0`** adding `./react`.
6. **classify**: `SignalingRoom extends RealtimeRoom`; delete `lib/utils/room-{presence,tracks}.ts`,
   `lib/types/room-presence.ts`, `lib/adapters/realtime-provider.ts`; collapse
   `use-room-connection.ts` onto `useRealtimeRoom`. The db layer is untouched.
7. **classify, independent of this spec**: the room token carries `{ orgId, target, targetId }`
   instead of the joined `roomKey` string, so the gateway stops needing the format;
   `RoomTarget` moves into `lib/domain/room-key.ts` and `packages/rooms/src/room-key/` with its
   `exports` subpath and `additionalEntryPoints` entry is deleted.
   -> **`room-key` is gone.**

Step 7 does not depend on the library and is already scoped in classify; it is listed here
because it is half of the stated outcome.

After step 2 the `nx g @nx/workspace:remove` leaves stale `references` entries behind - it did
so for `rbac`, in `packages/api/tsconfig.lib.json` and `apps/web-app/tsconfig.json`. Grep for
the removed name in every `tsconfig*.json` before calling the step done.

## House-repo mechanics these packages must respect

From `CLAUDE.md`, each one a defect this repo has already shipped:

- **`tsconfig.spec.json` needs a hand-written `references` entry.** `@nx/vitest:configuration`
  emits none and has no option for one; without `{ "path": "./tsconfig.lib.json" }`,
  `typecheck` fails TS6307.
- **Scaffold `realtime` with `--testEnvironment=node`**, which is what the generator defaults
  away from. **Scaffold `realtime-client` with jsdom** - it is the first project here that wants
  the generator's own default, and the first whose `tsconfig.lib.json` carries `lib: ["DOM"]`
  instead of this repo's usual `types: ["node"]`. That divergence is the reason it is a package.
- **Delete `dist/` before the first release.** `tsc --build` never removes orphaned outputs;
  `typeid@0.2.0` shipped a deleted module's `.js` that its own release announced as removed.
- **Release from a clean tree.** `nx release` publishes whatever `dist/` holds, not `HEAD`;
  `db@2.0.4` shipped an unstaged change.
- **`--dry-run` does not name the publishing packages.** Read the versioning half of the output.

## Open questions

None. The two that stood when this was drafted are decided above: the client is a separate
package because this repo pins `types: ["node"]` and that code needs a DOM, and the library
owns no table because it could ever have known two of the five columns a product stores.
