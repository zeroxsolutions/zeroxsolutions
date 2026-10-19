# Realtime Libraries Implementation Plan

> **SUPERSEDED - do not implement this plan.** It was executed on branch `feat/realtime-libraries`
> and its 58 unchecked boxes record what was planned, not what remains. Two later review rounds
> reversed decisions this plan argues for, so its inline code is NOT a source to copy: in
> particular the `identity: { header }` shape at the lines below, whose `fetch` body reads a
> caller from a consumer-named header with no strip, is the identity-forgery path the review
> removed. Read `docs/specs/2026-08-29-realtime-library-design.md` and the shipped source instead.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish `@zeroxsolutions/realtime` and `@zeroxsolutions/realtime-client` so a product gets a
complete WebRTC SFU room mechanism from two installs instead of twelve hand-written modules.

**Architecture:** `realtime` splits by what a consumer may load - `.` is the zod wire contract, `./server`
is a runtime-free session machine that names no Cloudflare type, `./cloudflare` holds the SFU impl and the
Durable Object. `realtime-client` is a second package because every `tsconfig.lib.json` in this repo pins
`types: ["node"]` and browser code needs a DOM; it peer-depends on `realtime` so the protocol version is an
install-time constraint.

**Tech Stack:** TypeScript 5, zod 4, vitest via `@nx/vitest`, plain `tsc --build`, nx release.

**Spec:** `docs/specs/2026-08-29-realtime-library-design.md`

**Source of every moved file:** the `classify` repo at `/Users/tus/ZeroXSolutions/classify`. It is READ-ONLY
for this plan - never edit, stage or commit anything there. Its migration is a separate plan.

## Global Constraints

- **`./server` must not import `cloudflare:workers`** and must name no `DurableObject`,
  `DurableObjectNamespace`, `DurableObjectState` or `WebSocketPair`. Checked by a spec in Task 4.
- **Neither package owns a table, a migration, an ORM or a CLI.** Never add `drizzle` to either.
- **An unrecognized frame is answered with `{ type: 'error', code: 'bad-message' }` and the connection
  stays open.** Never a close, never a throw.
- **`realtime-client` takes `@zeroxsolutions/realtime` as a `peerDependency`**, not a dependency.
- Scaffold `realtime` with `--testEnvironment=node`; scaffold `realtime-client` with jsdom.
- **Every new project needs `{ "path": "./tsconfig.lib.json" }` in its `tsconfig.spec.json` `references`.**
  `@nx/vitest:configuration` emits none, and `typecheck` fails TS6307 without it.
- House package conventions, copied from `packages/jsonapi/package.json`: `"type": "module"`,
  `"sideEffects": false`, `"private": false`, a `files` array of `["dist", "README.md", "CHANGELOG.md",
  "!**/*.tsbuildinfo"]`, and an `exports` map whose first key is `"./package.json"`.
- vitest here sets `globals: true`, so a spec never imports `describe`, `it` or `expect`.
- Plain ASCII in every file: no em dash, no curly quotes, no ellipsis character, no arrows.
- The gate is `pnpm nx run-many -t lint typecheck build test`, run by `.husky/pre-commit`. Never
  `--no-verify`.
- Do not run `nx release` in any task. Releasing is a human step after this plan.

---

## File Structure

```
packages/realtime/src/
|-- lib/
|   |-- protocol/       participant.ts  signaling.ts  index.ts
|   |-- presence/       roster.ts  tracks.ts  types.ts  index.ts
|   |-- session/        machine.ts  index.ts
|   |-- provider/       port.ts  index.ts
|   `-- cloudflare/     sfu.ts  realtime-room.ts  upgrade.ts  index.ts
|-- index.ts            -> lib/protocol
|-- server.ts           -> lib/presence + lib/session + lib/provider
`-- cloudflare.ts       -> lib/cloudflare

packages/realtime-client/src/
|-- lib/
|   |-- frames/         parse-server-frame.ts  index.ts
|   |-- transport/      signaling-client.ts  types.ts  index.ts
|   |-- state/          room-state.ts  local-tracks.ts  types.ts  index.ts
|   `-- react/          use-realtime-room.ts  index.ts
|-- index.ts            -> lib/frames + lib/transport + lib/state
`-- react.ts            -> lib/react
```

`tsc --build` with `rootDir: src` emits `dist/<name>.js` for every top-level `src/<name>.ts`, which is what
makes each `exports` subpath resolve. No `additionalEntryPoints` exists in this repo and none is needed.

---

## Task 1: Scaffold `realtime` and ship the wire contract

**Files:**

- Create: `packages/realtime/` (via generator)
- Create: `packages/realtime/src/lib/protocol/participant.ts`
- Create: `packages/realtime/src/lib/protocol/signaling.ts`
- Create: `packages/realtime/src/lib/protocol/index.ts`
- Create: `packages/realtime/src/index.ts`
- Test: `packages/realtime/src/lib/protocol/signaling.spec.ts`
- Modify: `packages/realtime/package.json`, `packages/realtime/tsconfig.spec.json`

**Interfaces:**

- Produces: `participantSchema`, `remoteTrackSchema`, `localTrackSchema`, `clientMessageSchema`,
  `serverMessageSchema`, `negotiationContextSchema` and the types `Participant`, `RemoteTrack`,
  `LocalTrack`, `ClientMessage`, `ServerMessage`, `NegotiationContext`.

- [ ] **Step 1: Generate the project**

```bash
cd /Users/tus/ZeroXSolutions/zeroxsolutions
npx nx g @nx/js:library packages/realtime --name=@zeroxsolutions/realtime \
  --unitTestRunner=vitest --bundler=tsc --linter=eslint --importPath=@zeroxsolutions/realtime
npx nx g @nx/vitest:configuration --project=@zeroxsolutions/realtime --testEnvironment=node
```

- [ ] **Step 2: Add the `references` entry the generator omits**

Open `packages/realtime/tsconfig.spec.json` and ensure it contains:

```json
"references": [{ "path": "./tsconfig.lib.json" }]
```

Without it `nx typecheck @zeroxsolutions/realtime` fails `TS6307`.

- [ ] **Step 3: Copy the protocol modules verbatim**

Copy these two files with no edits at all - they import only `zod`, so nothing needs rewriting:

```bash
cp /Users/tus/ZeroXSolutions/classify/packages/room-protocol/src/lib/participant.ts \
   packages/realtime/src/lib/protocol/participant.ts
cp /Users/tus/ZeroXSolutions/classify/packages/room-protocol/src/lib/signaling.ts \
   packages/realtime/src/lib/protocol/signaling.ts
```

- [ ] **Step 4: Write the barrels**

`packages/realtime/src/lib/protocol/index.ts`:

```ts
export * from './participant.js';
export * from './signaling.js';
```

`packages/realtime/src/index.ts`:

```ts
export * from './lib/protocol/index.js';
```

- [ ] **Step 5: Write the failing spec**

Copy `/Users/tus/ZeroXSolutions/classify/packages/room-protocol/src/lib/signaling.spec.ts` to
`packages/realtime/src/lib/protocol/signaling.spec.ts`, then delete any `import { describe, it, expect }`
line it carries - vitest here runs with `globals: true`. Add this case, which pins the guarantee the Global
Constraints name:

```ts
describe('clientMessageSchema', () => {
  it('rejects an unknown frame type rather than widening the union', () => {
    expect(clientMessageSchema.safeParse({ type: 'raise-hand' }).success).toBe(false);
  });
});
```

- [ ] **Step 6: Run the spec and watch it fail**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: FAIL - `Cannot find module './signaling.js'` until Step 3's files are in place, or an assertion
error if a schema name differs from the copied source.

- [ ] **Step 7: Set the package manifest**

Replace `packages/realtime/package.json` with this, keeping whatever `version` the generator wrote:

```jsonc
{
  "name": "@zeroxsolutions/realtime",
  "version": "0.0.1",
  "private": false,
  "type": "module",
  "sideEffects": false,
  "description": "The WebRTC SFU room mechanism: the signaling wire contract, a runtime-free room session machine, and the Cloudflare Realtime provider with its Durable Object.",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist", "README.md", "CHANGELOG.md", "!**/*.tsbuildinfo"],
  "exports": {
    "./package.json": "./package.json",
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js", "default": "./dist/index.js" },
  },
  "dependencies": { "tslib": "^2.3.0" },
  "peerDependencies": { "zod": "^4.0.0" },
}
```

`./server` and `./cloudflare` are added to `exports` in Tasks 3 and 4, when the files they name exist. A
subpath that names a `.js` the build does not emit resolves to nothing, and only `import type` hides it.

- [ ] **Step 8: Run the full gate**

```bash
pnpm nx run-many -t lint typecheck build test
```

Expected: `NX   Successfully ran targets lint, typecheck, build, test for N projects`.
Then confirm the entry exists: `ls packages/realtime/dist/index.js`.

- [ ] **Step 9: Commit**

```bash
git add packages/realtime tsconfig.json
git commit -m "feat(realtime): add the signaling wire contract

Why: classify holds this union in a package named for a bounded context it is
not, so a browser can avoid a barrel that opens \`import 'reflect-metadata'\`.
The schemas name no product concept, so they are house infrastructure."
```

---

## Task 2: The presence and track reducers

**Files:**

- Create: `packages/realtime/src/lib/presence/types.ts`
- Create: `packages/realtime/src/lib/presence/roster.ts`
- Create: `packages/realtime/src/lib/presence/tracks.ts`
- Create: `packages/realtime/src/lib/presence/index.ts`
- Test: `packages/realtime/src/lib/presence/roster.spec.ts`, `packages/realtime/src/lib/presence/tracks.spec.ts`

**Interfaces:**

- Consumes: `Participant`, `RemoteTrack`, `LocalTrack`, `ServerMessage` from Task 1.
- Produces: `PresenceConnection`, `DispatchAudience`, `Dispatch`; `rosterOf`, `joinDispatches`,
  `departureDispatches`; `recordPublishedTracks`, `publishedTracksOf`, `publishDispatches`,
  `existingTracksDispatches`, `subscribeDispatches`, `renegotiateDispatches`.

- [ ] **Step 1: Copy the three sources and rewrite only their imports**

```bash
cp /Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/types/room-presence.ts \
   packages/realtime/src/lib/presence/types.ts
cp /Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/utils/room-presence.ts \
   packages/realtime/src/lib/presence/roster.ts
cp /Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/utils/room-tracks.ts \
   packages/realtime/src/lib/presence/tracks.ts
```

In all three, replace `from '@zeroxsolutions/room-protocol'` with `from '../protocol/index.js'`.
In `roster.ts` and `tracks.ts`, replace `from '../types/index.js'` with `from './types.js'`.
Change nothing else - the bodies are already pure.

- [ ] **Step 2: Write the barrel**

`packages/realtime/src/lib/presence/index.ts`:

```ts
export * from './types.js';
export * from './roster.js';
export * from './tracks.js';
```

- [ ] **Step 3: Copy the two specs**

```bash
cp /Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/utils/room-presence.spec.ts \
   packages/realtime/src/lib/presence/roster.spec.ts
cp /Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/utils/room-tracks.spec.ts \
   packages/realtime/src/lib/presence/tracks.spec.ts
```

In both, replace `from '@zeroxsolutions/room-protocol'` with `from '../protocol/index.js'`,
`from '../types/index.js'` with `from './types.js'`, `from './room-presence.js'` with `from './roster.js'`,
and `from './room-tracks.js'` with `from './tracks.js'`.

- [ ] **Step 4: Run the specs**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: PASS, and the total case count rises by the number the two copied specs carry. If a spec fails,
an import rewrite in Step 1 or Step 3 was missed - read the failure's module path.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm nx run-many -t lint typecheck build test
git add packages/realtime
git commit -m "feat(realtime): add the presence and track reducers

Why: these are pure functions over a connection list and they already sit in
their own modules in the product, importing nothing but the wire contract. They
move with their specs unchanged, which is what proves the move lossless."
```

---

## Task 3: The room session machine and the `./server` entry

**Files:**

- Create: `packages/realtime/src/lib/provider/port.ts`
- Create: `packages/realtime/src/lib/provider/index.ts`
- Create: `packages/realtime/src/lib/session/machine.ts`
- Create: `packages/realtime/src/lib/session/index.ts`
- Create: `packages/realtime/src/server.ts`
- Test: `packages/realtime/src/lib/session/machine.spec.ts`
- Modify: `packages/realtime/package.json`

**Interfaces:**

- Consumes: everything from Tasks 1 and 2.
- Produces: `IRealtimeProvider`, `RealtimeSession`, `PublishTracksInput`, `PublishTracksResult`,
  `SubscribeTrackInput`, `SubscribeTrackResult`, `RenegotiateInput`, `CloseTracksInput`;
  `createRealtime(config: RealtimeConfig): Realtime`; `RealtimeConfig`; `Realtime`; `FrameResult`.

- [ ] **Step 1: Move the port, leaving the vendor impl behind**

Open `/Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/adapters/realtime-provider.ts`. It holds
both halves. Copy into `packages/realtime/src/lib/provider/port.ts` ONLY the `IRealtimeProvider` interface
and the input/result types it names - `RealtimeSession`, `PublishTracksInput`, `PublishTracksResult`,
`SubscribeTrackInput`, `SubscribeTrackResult`, `RenegotiateInput`, `CloseTracksInput`. Leave
`CloudflareRealtimeProvider`, the `SFU_BASE` constant and every `fetch` behind; they are Task 4's.

Then `packages/realtime/src/lib/provider/index.ts`:

```ts
export * from './port.js';
```

- [ ] **Step 2: Write the failing spec for the machine**

`packages/realtime/src/lib/session/machine.spec.ts`:

```ts
import { createRealtime } from './machine.js';
import type { IRealtimeProvider } from '../provider/index.js';
import type { PresenceConnection } from '../presence/index.js';

const participant = (userId: string) => ({ userId, displayName: userId, sfuSessionId: `sfu-${userId}` });
const connection = (userId: string, joined: boolean): PresenceConnection => ({
  participant: participant(userId),
  joined,
  publishedTracks: [],
});

const provider = (overrides: Partial<IRealtimeProvider> = {}): IRealtimeProvider =>
  ({
    appId: 'app-1',
    createSession: async () => ({ sessionId: 'sfu-1' }),
    publishTracks: async () => ({ answerSdp: 'answer-sdp', tracks: [] }),
    subscribeTrack: async () => ({ offerSdp: 'sfu-offer' }),
    renegotiate: async () => undefined,
    closeTracks: async () => undefined,
    ...overrides,
  }) as IRealtimeProvider;

const realtime = (p = provider()) => createRealtime({ provider: p, identity: { header: 'X-User-Id' } });

describe('createRealtime onFrame', () => {
  it('answers an unrecognized frame with bad-message and keeps the connection', async () => {
    const result = await realtime().onFrame({ type: 'raise-hand' }, connection('alice', true), []);

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' } },
    ]);
  });

  it('marks the connection joined and welcomes it', async () => {
    const result = await realtime().onFrame({ type: 'join' }, connection('alice', false), []);

    expect(result.connection?.joined).toBe(true);
    expect(result.dispatches[0]).toEqual({
      audience: 'self',
      message: { type: 'welcome', self: participant('alice'), roster: [participant('alice')] },
    });
  });

  it('records published tracks onto the connection and answers the publisher', async () => {
    const result = await realtime().onFrame(
      { type: 'publish', sdp: 'offer', tracks: [{ mid: '0', trackName: 'cam', kind: 'video' }] },
      connection('alice', true),
      [],
    );

    expect(result.connection?.publishedTracks).toEqual([
      { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'cam', kind: 'video' },
    ]);
    expect(result.dispatches[0]).toEqual({
      audience: 'self',
      message: { type: 'answer', context: 'publish', sdp: 'answer-sdp' },
    });
  });

  it('reports media-failed when the provider throws, without closing', async () => {
    const failing = provider({
      publishTracks: async () => {
        throw new Error('sfu down');
      },
    });
    const result = await realtime(failing).onFrame(
      { type: 'publish', sdp: 'offer', tracks: [] },
      connection('alice', true),
      [],
    );

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'media-failed', detail: 'publish negotiation failed' } },
    ]);
  });

  it('asks the transport to close on leave, after telling the room', async () => {
    const result = await realtime().onFrame({ type: 'leave' }, connection('alice', true), [connection('bob', true)]);

    expect(result.close).toEqual({ code: 1000, reason: 'left' });
    expect(result.dispatches.some((d) => d.message.type === 'roster')).toBe(true);
  });
});

describe('createRealtime onDropped', () => {
  it('emits a departure for a joined connection', () => {
    expect(realtime().onDropped(connection('alice', true), []).length).toBeGreaterThan(0);
  });

  it('emits nothing for a connection that never joined', () => {
    expect(realtime().onDropped(connection('alice', false), [])).toEqual([]);
  });
});
```

- [ ] **Step 3: Run it and watch it fail**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: FAIL with `Failed to resolve import "./machine.js"`.

- [ ] **Step 4: Write the machine**

`packages/realtime/src/lib/session/machine.ts`:

```ts
import { clientMessageSchema, type ClientMessage, type Participant } from '../protocol/index.js';
import type { IRealtimeProvider } from '../provider/index.js';
import {
  departureDispatches,
  existingTracksDispatches,
  joinDispatches,
  publishDispatches,
  publishedTracksOf,
  recordPublishedTracks,
  renegotiateDispatches,
  rosterOf,
  subscribeDispatches,
  type Dispatch,
  type PresenceConnection,
} from '../presence/index.js';

/** The media-negotiation frames the machine brokers through the SFU. */
type MediaFrame = Extract<ClientMessage, { type: 'publish' | 'subscribe' | 'renegotiate' }>;

/** What a transport does after one frame: send these, store this connection, and close if asked. */
export interface FrameResult {
  readonly dispatches: readonly Dispatch[];
  /** The connection to persist, when the frame changed it; absent means unchanged. */
  readonly connection?: PresenceConnection;
  /** Present only when the caller asked to leave. */
  readonly close?: { readonly code: number; readonly reason: string };
}

export interface RealtimeConfig {
  readonly provider: IRealtimeProvider;
  /** Which request header carries the server-derived caller. The machine never reads a caller from a frame. */
  readonly identity: { readonly header: string };
}

/** The room session machine: a frame plus the room's current connections in, dispatches out. Holds no socket and no state. */
export interface Realtime {
  readonly identityHeader: string;
  /** Provision the SFU session a joining caller publishes on. */
  admit(userId: string): Promise<Participant>;
  onFrame(frame: unknown, connection: PresenceConnection, others: readonly PresenceConnection[]): Promise<FrameResult>;
  onDropped(connection: PresenceConnection, others: readonly PresenceConnection[]): Dispatch[];
}

const selfError = (code: string, detail: string): Dispatch[] => [
  { audience: 'self', message: { type: 'error', code, detail } },
];

export function createRealtime(config: RealtimeConfig): Realtime {
  const { provider } = config;

  async function broker(frame: MediaFrame, connection: PresenceConnection): Promise<FrameResult> {
    const { sfuSessionId } = connection.participant;
    try {
      switch (frame.type) {
        case 'publish': {
          const published = recordPublishedTracks(connection.participant, frame.tracks);
          const result = await provider.publishTracks({
            sessionId: sfuSessionId,
            offerSdp: frame.sdp,
            tracks: frame.tracks.map((track) => ({ mid: track.mid, trackName: track.trackName })),
          });
          return {
            dispatches: publishDispatches(published, result.answerSdp),
            connection: { ...connection, publishedTracks: [...connection.publishedTracks, ...published] },
          };
        }
        case 'subscribe': {
          const result = await provider.subscribeTrack({
            sessionId: sfuSessionId,
            remoteSessionId: frame.track.sfuSessionId,
            trackName: frame.track.trackName,
          });
          return { dispatches: subscribeDispatches(result.offerSdp) };
        }
        case 'renegotiate': {
          await provider.renegotiate({ sessionId: sfuSessionId, answerSdp: frame.sdp });
          return { dispatches: renegotiateDispatches(frame.sdp) };
        }
      }
    } catch {
      return { dispatches: selfError('media-failed', `${frame.type} negotiation failed`) };
    }
  }

  return {
    identityHeader: config.identity.header,

    async admit(userId) {
      const session = await provider.createSession();
      return {
        userId,
        // The display name lives on the auth provider's record, which only the gateway holds.
        displayName: userId,
        sfuSessionId: session.sessionId,
      };
    },

    async onFrame(frame, connection, others) {
      const parsed = clientMessageSchema.safeParse(frame);
      if (!parsed.success) {
        // Never a close and never a throw: a later message type must not be a behaviour change.
        return { dispatches: selfError('bad-message', 'unrecognized signaling message') };
      }
      const message = parsed.data;
      switch (message.type) {
        case 'join': {
          const joined = { ...connection, joined: true } satisfies PresenceConnection;
          return {
            dispatches: [
              ...joinDispatches(connection.participant, rosterOf([...others, joined])),
              ...existingTracksDispatches(publishedTracksOf(others)),
            ],
            connection: joined,
          };
        }
        case 'leave': {
          const left = { ...connection, joined: false } satisfies PresenceConnection;
          return {
            dispatches: connection.joined ? departureDispatches(connection.participant, rosterOf(others)) : [],
            connection: left,
            close: { code: 1000, reason: 'left' },
          };
        }
        case 'publish':
        case 'subscribe':
        case 'renegotiate':
          return broker(message, connection);
      }
    },

    onDropped(connection, others) {
      if (!connection.joined) {
        return [];
      }
      return departureDispatches(connection.participant, rosterOf(others));
    },
  };
}
```

`packages/realtime/src/lib/session/index.ts`:

```ts
export * from './machine.js';
```

- [ ] **Step 5: Write the `./server` entry**

`packages/realtime/src/server.ts`:

```ts
export * from './lib/presence/index.js';
export * from './lib/provider/index.js';
export * from './lib/session/index.js';
```

- [ ] **Step 6: Run the specs**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: PASS, all seven new cases green.

- [ ] **Step 7: Add the `./server` subpath**

In `packages/realtime/package.json`, add to `exports` after `"."`:

```jsonc
"./server": { "types": "./dist/server.d.ts", "import": "./dist/server.js", "default": "./dist/server.js" }
```

- [ ] **Step 8: Run the full gate, then prove the entry exists**

```bash
pnpm nx run-many -t lint typecheck build test
ls packages/realtime/dist/server.js
```

Both must succeed. A missing `dist/server.js` means `src/server.ts` is not top-level.

- [ ] **Step 9: Commit**

```bash
git add packages/realtime
git commit -m "feat(realtime): add the room session machine behind ./server

Why: the product's Durable Object mixes three things - socket plumbing, SFU
calls and the reduction to dispatches. Only the first is Cloudflare's. Pulling
the other two out gives a machine whose specs need neither workerd nor a socket,
and whose result carries the updated connection so the transport stays dumb.

An unrecognized frame answers \`bad-message\` and keeps the connection, which the
spec pins: closing it would make a later message type a behaviour change."
```

---

## Task 4: The Cloudflare half

**Files:**

- Create: `packages/realtime/src/lib/cloudflare/sfu.ts`
- Create: `packages/realtime/src/lib/cloudflare/realtime-room.ts`
- Create: `packages/realtime/src/lib/cloudflare/upgrade.ts`
- Create: `packages/realtime/src/lib/cloudflare/index.ts`
- Create: `packages/realtime/src/cloudflare.ts`
- Test: `packages/realtime/src/lib/cloudflare/upgrade.spec.ts`, `packages/realtime/src/server.spec.ts`
- Modify: `packages/realtime/package.json`

**Interfaces:**

- Consumes: `IRealtimeProvider`, `Realtime`, `PresenceConnection`, `Dispatch`, `ServerMessage`.
- Produces: `cloudflareRealtime(config: { appId: string; appSecret: string }): IRealtimeProvider`;
  `RealtimeRoom<Bindings>`; `realtimeUpgrade(config: { room: DurableObjectNamespace }): (request: Request, key: string) => Promise<Response>`.

- [ ] **Step 1: Add the Workers types as a dev and peer dependency**

```bash
npx pnpm add -D @cloudflare/workers-types --filter @zeroxsolutions/realtime
```

Then in `packages/realtime/package.json` add `"@cloudflare/workers-types": "^5.0.0"` to
`peerDependencies`, and mark it optional so a non-Worker consumer of `.` is not warned:

```jsonc
"peerDependenciesMeta": { "@cloudflare/workers-types": { "optional": true } }
```

- [ ] **Step 2: Move the vendor provider**

Copy `CloudflareRealtimeProvider`, its `SFU_BASE` constant and its comments from
`/Users/tus/ZeroXSolutions/classify/packages/rooms/src/lib/adapters/realtime-provider.ts` into
`packages/realtime/src/lib/cloudflare/sfu.ts`, importing the port from `../provider/index.js`. Then add the
factory the spec's Interfaces block names, so a consumer never writes `new`:

```ts
/** Back the realtime port with the Cloudflare Realtime SFU control API. */
export function cloudflareRealtime(config: { appId: string; appSecret: string }): IRealtimeProvider {
  return new CloudflareRealtimeProvider(config.appId, config.appSecret);
}
```

- [ ] **Step 3: Write the failing spec for the boundary and the upgrade**

`packages/realtime/src/server.spec.ts` - this is the Global Constraint made checkable:

```ts
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BANNED = /cloudflare:workers|DurableObject|WebSocketPair/;

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

describe('the ./server entry', () => {
  it('names no Cloudflare type anywhere it reaches', () => {
    const reachable = [
      'src/server.ts',
      ...['presence', 'provider', 'session'].flatMap((d) => filesUnder(`src/lib/${d}`)),
    ];
    const offenders = reachable.filter((file) => BANNED.test(readFileSync(file, 'utf8')));

    expect(offenders).toEqual([]);
  });

  it('would catch a Cloudflare type if one appeared', () => {
    expect(BANNED.test("import { DurableObject } from 'cloudflare:workers';")).toBe(true);
  });
});
```

The second case is the control: without it, a passing first case cannot be told apart from a regex that
matches nothing.

`packages/realtime/src/lib/cloudflare/upgrade.spec.ts`:

```ts
import { realtimeUpgrade } from './upgrade.js';

const namespace = (seen: string[]) =>
  ({
    idFromName: (name: string) => {
      seen.push(name);
      return { name };
    },
    get: () => ({ fetch: async () => new Response(null, { status: 101 }) }),
  }) as never;

describe('realtimeUpgrade', () => {
  it('refuses a request that is not a WebSocket upgrade', async () => {
    const response = await realtimeUpgrade({ room: namespace([]) })(new Request('https://x/ws'), 'session:1');

    expect(response.status).toBe(426);
  });

  it('routes an upgrade to the object named by the key it is given', async () => {
    const seen: string[] = [];
    const request = new Request('https://x/ws', { headers: { upgrade: 'websocket' } });

    const response = await realtimeUpgrade({ room: namespace(seen) })(request, 'session:1');

    expect(response.status).toBe(101);
    expect(seen).toEqual(['session:1']);
  });
});
```

- [ ] **Step 4: Run and watch both fail**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: FAIL - `Failed to resolve import "./upgrade.js"`, and `server.spec.ts` failing only if a
Cloudflare type already leaked into `src/lib/{presence,provider,session}`.

- [ ] **Step 5: Write the upgrade hop**

`packages/realtime/src/lib/cloudflare/upgrade.ts`:

```ts
/**
 * The routing hop: hand a raw upgrade to the room object named by `key`.
 *
 * The key is the caller's to derive - how a product addresses a room is its own business, and this
 * function never parses or validates it.
 */
export function realtimeUpgrade(config: { room: DurableObjectNamespace }) {
  return async (request: Request, key: string): Promise<Response> => {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    return config.room.get(config.room.idFromName(key)).fetch(request);
  };
}
```

- [ ] **Step 6: Write the Durable Object base**

`packages/realtime/src/lib/cloudflare/realtime-room.ts`. This is
`/Users/tus/ZeroXSolutions/classify/packages/rooms/src/entrypoints/signaling/app.ts` with every decision
delegated to the machine:

````ts
import { DurableObject } from 'cloudflare:workers';
import type { Realtime } from '../session/index.js';
import type { Dispatch, PresenceConnection } from '../presence/index.js';
import type { ServerMessage } from '../protocol/index.js';

/**
 * One instance per room key, holding the sockets of one room. Every decision is the machine's; this class
 * owns only what the Workers runtime owns - the pair, hibernation, and the per-socket attachment.
 *
 * @example
 * ```ts
 * export class SignalingRoom extends RealtimeRoom<AppBindings> {
 *   protected override realtime(env: AppBindings) {
 *     return createRealtime({ provider: cloudflareRealtime({ appId: env.APP_ID, appSecret: env.APP_SECRET }),
 *                             identity: { header: 'X-Room-User-Id' } });
 *   }
 * }
 * ```
 */
export abstract class RealtimeRoom<Bindings> extends DurableObject<Bindings> {
  /** The machine this room runs, built from the deploying worker's own bindings. */
  protected abstract realtime(env: Bindings): Realtime;

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const machine = this.realtime(this.env);
    const userId = request.headers.get(machine.identityHeader);
    if (!userId) {
      // Identity is server-derived: without the stamped header there is no trustworthy caller.
      return new Response('Unauthorized', { status: 401 });
    }

    const participant = await machine.admit(userId);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ participant, joined: false, publishedTracks: [] } satisfies PresenceConnection);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const connection = this.attachment(ws);
    if (!connection) {
      return;
    }
    const result = await this.realtime(this.env).onFrame(this.decode(raw), connection, this.connections(ws));
    if (result.connection) {
      ws.serializeAttachment(result.connection);
    }
    this.execute(ws, result.dispatches, result.close !== undefined);
    if (result.close) {
      ws.close(result.close.code, result.close.reason);
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.onDropped(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.onDropped(ws);
  }

  private onDropped(ws: WebSocket): void {
    const connection = this.attachment(ws);
    if (!connection) {
      return;
    }
    ws.serializeAttachment({ ...connection, joined: false } satisfies PresenceConnection);
    this.execute(ws, this.realtime(this.env).onDropped(connection, this.connections(ws)), true);
  }

  private attachment(ws: WebSocket): PresenceConnection | null {
    return (ws.deserializeAttachment() as PresenceConnection | null) ?? null;
  }

  /** The live connections rebuilt from the hibernatable sockets - the reason presence needs no storage. */
  private connections(exclude?: WebSocket): PresenceConnection[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => socket !== exclude)
      .map((socket) => this.attachment(socket))
      .filter((connection): connection is PresenceConnection => connection !== null);
  }

  private execute(origin: WebSocket, dispatches: readonly Dispatch[], excludeOrigin = false): void {
    for (const dispatch of dispatches) {
      switch (dispatch.audience) {
        case 'self':
          if (!excludeOrigin) {
            this.send(origin, dispatch.message);
          }
          break;
        case 'others':
          this.broadcast(dispatch.message, origin);
          break;
        case 'broadcast':
          this.broadcast(dispatch.message, excludeOrigin ? origin : undefined);
          break;
      }
    }
  }

  private broadcast(message: ServerMessage, exclude?: WebSocket): void {
    const payload = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== exclude) {
        socket.send(payload);
      }
    }
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    socket.send(JSON.stringify(message));
  }

  private decode(raw: string | ArrayBuffer): unknown {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}
````

- [ ] **Step 7: Write the barrel and the entry**

`packages/realtime/src/lib/cloudflare/index.ts`:

```ts
export * from './sfu.js';
export * from './realtime-room.js';
export * from './upgrade.js';
```

`packages/realtime/src/cloudflare.ts`:

```ts
export * from './lib/cloudflare/index.js';
```

- [ ] **Step 8: Run the specs**

```bash
npx nx test @zeroxsolutions/realtime
```

Expected: PASS, including both `server.spec.ts` cases.

- [ ] **Step 9: Add the subpath, gate, and prove the boundary by hand**

In `packages/realtime/package.json` add to `exports`:

```jsonc
"./cloudflare": { "types": "./dist/cloudflare.d.ts", "import": "./dist/cloudflare.js", "default": "./dist/cloudflare.js" }
```

```bash
pnpm nx run-many -t lint typecheck build test
ls packages/realtime/dist/cloudflare.js
grep -rn "cloudflare:workers\|DurableObject\|WebSocketPair" packages/realtime/dist/server.js   # -> 0
```

The grep is the shipped-artifact check the spec cannot do; it must print nothing.

- [ ] **Step 10: Commit**

```bash
git add packages/realtime pnpm-lock.yaml
git commit -m "feat(realtime): add the Cloudflare provider, room and upgrade hop

Why: a Durable Object is not portable and neither is a 101 upgrade, so the half
that names \`cloudflare:workers\` ships behind its own subpath - the split \`db\`
already makes with ./postgres and ./d1.

The boundary is a spec, not an intention: server.spec.ts reads the files ./server
reaches and fails on a Cloudflare name, with a control case so a passing run is
not a regex that matches nothing."
```

---

## Task 5: `realtime` README

**Files:**

- Create: `packages/realtime/README.md`
- Modify: `README.md` (the repo root package table)

- [ ] **Step 1: Write the package README**

Cover, in this order: what the package owns; the three subpaths and who may load each; a server wiring
example using `createRealtime` + `cloudflareRealtime` + a `RealtimeRoom` subclass; the unknown-frame
guarantee; and one line saying it owns no table, no migration and no CLI, because a product stores what it
chooses. Model the tone on `packages/jsonapi/README.md`.

- [ ] **Step 2: Add the row to the root README package table**

Insert a `realtime` row in the same shape the existing rows use:

```
| [`realtime`](./packages/realtime) | `.` `./server` `./cloudflare` | The WebRTC SFU room mechanism: the signaling wire contract (`.`); a runtime-free room session machine and the provider port (`./server`); the Cloudflare Realtime SFU impl, the Durable Object base and the upgrade hop (`./cloudflare`). Owns no table and ships no CLI. |
```

- [ ] **Step 3: Gate and commit**

```bash
pnpm nx run-many -t lint typecheck build test
git add packages/realtime/README.md README.md
git commit -m "docs(realtime): document the package and its three subpaths

Why: the root table is where a product learns a package exists, and a subpath
whose audience is unstated gets loaded by the wrong side."
```

---

## Task 6: Scaffold `realtime-client` and move the browser transport

**Files:**

- Create: `packages/realtime-client/` (via generator)
- Create: `packages/realtime-client/src/lib/frames/parse-server-frame.ts` + `index.ts`
- Create: `packages/realtime-client/src/lib/transport/signaling-client.ts`, `types.ts`, `index.ts`
- Create: `packages/realtime-client/src/lib/state/room-state.ts`, `local-tracks.ts`, `types.ts`, `index.ts`
- Create: `packages/realtime-client/src/index.ts`
- Test: `packages/realtime-client/src/lib/frames/parse-server-frame.spec.ts`,
  `packages/realtime-client/src/lib/state/room-state.spec.ts`

**Interfaces:**

- Consumes: `ClientMessage`, `ServerMessage`, `serverMessageSchema`, `Participant`, `RemoteTrack` from
  `@zeroxsolutions/realtime`.
- Produces: `parseServerFrame`, `SignalingClient`, `SignalingHandlers`, `RoomState`, `initialRoomState`,
  `reduceRoomState`, `describeLocalTracks`.

- [ ] **Step 1: Generate with jsdom, not the repo default**

```bash
cd /Users/tus/ZeroXSolutions/zeroxsolutions
npx nx g @nx/js:library packages/realtime-client --name=@zeroxsolutions/realtime-client \
  --unitTestRunner=vitest --bundler=tsc --linter=eslint --importPath=@zeroxsolutions/realtime-client
npx nx g @nx/vitest:configuration --project=@zeroxsolutions/realtime-client --testEnvironment=jsdom
```

- [ ] **Step 2: Give it the DOM and the `references` entry**

In `packages/realtime-client/tsconfig.lib.json`, set `"lib": ["ES2022", "DOM"]` and remove
`"types": ["node"]` if the generator wrote one - this package targets a browser.

In `packages/realtime-client/tsconfig.spec.json`, ensure `"references": [{ "path": "./tsconfig.lib.json" }]`.

- [ ] **Step 3: Copy the six modules and rewrite their imports**

```bash
S=/Users/tus/ZeroXSolutions/classify/apps/web-app/src
cp $S/lib/parse-server-frame.ts   packages/realtime-client/src/lib/frames/parse-server-frame.ts
cp $S/lib/signaling-client.ts     packages/realtime-client/src/lib/transport/signaling-client.ts
cp $S/types/signaling.ts          packages/realtime-client/src/lib/transport/types.ts
cp $S/lib/room-state.ts           packages/realtime-client/src/lib/state/room-state.ts
cp $S/lib/local-tracks.ts         packages/realtime-client/src/lib/state/local-tracks.ts
cp $S/types/room-state.ts         packages/realtime-client/src/lib/state/types.ts
```

In every copied file: replace `from '@zeroxsolutions/room-protocol'` with `from '@zeroxsolutions/realtime'`,
replace each `@/lib/<name>` and `@/types/<name>` alias with the relative path the new tree gives it, and
delete every `'use client';` directive - that is a Next.js marker and this package is framework-free.

- [ ] **Step 4: Write the barrels**

```ts
// src/lib/frames/index.ts
export * from './parse-server-frame.js';
// src/lib/transport/index.ts
export * from './signaling-client.js';
export * from './types.js';
// src/lib/state/index.ts
export * from './room-state.js';
export * from './local-tracks.js';
export * from './types.js';
// src/index.ts
export * from './lib/frames/index.js';
export * from './lib/transport/index.js';
export * from './lib/state/index.js';
```

- [ ] **Step 5: Copy the two specs**

```bash
S=/Users/tus/ZeroXSolutions/classify/apps/web-app/src
cp $S/lib/parse-server-frame.spec.ts packages/realtime-client/src/lib/frames/parse-server-frame.spec.ts
cp $S/lib/room-state.spec.ts         packages/realtime-client/src/lib/state/room-state.spec.ts
```

Rewrite their imports the same way, and delete any `import { describe, it, expect }` line.

- [ ] **Step 6: Run the specs**

```bash
npx nx test @zeroxsolutions/realtime-client
```

Expected: PASS. A `WebSocket is not defined` failure means Step 1 wrote `node` instead of `jsdom` - fix the
`environment` key in `packages/realtime-client/vitest.config.mts`.

- [ ] **Step 7: Set the manifest, with `realtime` as a PEER**

```jsonc
{
  "name": "@zeroxsolutions/realtime-client",
  "version": "0.0.1",
  "private": false,
  "type": "module",
  "sideEffects": false,
  "description": "The browser half of the realtime room: the signaling transport, the room-state reducer and local-track helpers, plus the React binding.",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist", "README.md", "CHANGELOG.md", "!**/*.tsbuildinfo"],
  "exports": {
    "./package.json": "./package.json",
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js", "default": "./dist/index.js" },
  },
  "dependencies": { "tslib": "^2.3.0" },
  "peerDependencies": {
    "@zeroxsolutions/realtime": "^0.1.0",
    "zod": "^4.0.0",
  },
  "devDependencies": { "@zeroxsolutions/realtime": "workspace:*" },
}
```

A peer, not a dependency: the two packages share one wire contract, and a peer makes a mismatched pair fail
at install rather than at runtime. Set the caret to whatever version Task 1 through 5 left on
`packages/realtime/package.json`.

- [ ] **Step 8: Gate and commit**

```bash
pnpm nx run-many -t lint typecheck build test
ls packages/realtime-client/dist/index.js
git add packages/realtime-client pnpm-lock.yaml tsconfig.json
git commit -m "feat(realtime-client): add the browser signaling transport

Why: a package rather than a subpath of realtime, because every tsconfig.lib.json
here pins types:[\"node\"] and this code drives RTCPeerConnection and MediaStream.
Its specs want jsdom, which is the generator default this repo otherwise turns off.

realtime is a peer, so one wire contract cannot be satisfied by two versions."
```

---

## Task 7: The React binding

**Files:**

- Create: `packages/realtime-client/src/lib/react/use-realtime-room.ts`
- Create: `packages/realtime-client/src/lib/react/index.ts`
- Create: `packages/realtime-client/src/react.ts`
- Test: `packages/realtime-client/src/lib/react/use-realtime-room.spec.tsx`
- Modify: `packages/realtime-client/package.json`

**Interfaces:**

- Consumes: `SignalingClient`, `parseServerFrame`, `reduceRoomState`, `initialRoomState`,
  `describeLocalTracks`, `RoomState` from Task 6; `RemoteTrack` from `@zeroxsolutions/realtime`.
- Produces: `useRealtimeRoom(options: UseRealtimeRoomOptions): RoomConnection`;
  `UseRealtimeRoomOptions`; `RoomConnection`; `RoomConnectionStatus`; `RoomConnectionError`.

- [ ] **Step 1: Add React as a peer and a dev dependency**

```bash
npx pnpm add -D react react-dom @types/react @testing-library/react --filter @zeroxsolutions/realtime-client
```

Then add to `peerDependencies`: `"react": "^19.0.0"`, and mark it optional in
`peerDependenciesMeta` so a consumer of `.` alone is not warned.

- [ ] **Step 2: Read the source hook**

Read `/Users/tus/ZeroXSolutions/classify/apps/web-app/src/hooks/use-room-connection.ts` in full. It is 237
lines. Everything in it moves EXCEPT the three product imports - `ApiError`, `RoomRef`, `useRoomTicket` -
and the two lines that use them. The hook resolves its URL through `useRoomTicket(ref)`; the library takes
that as the `resolveUrl` option instead.

Copy `/Users/tus/ZeroXSolutions/classify/apps/web-app/src/types/room-connection.ts` into
`use-realtime-room.ts` as the exported `RoomConnection`, `RoomConnectionStatus` and `RoomConnectionError`
types, dropping its `'use client';` line.

- [ ] **Step 3: Write the failing spec**

`packages/realtime-client/src/lib/react/use-realtime-room.spec.tsx`:

```tsx
import { act, renderHook, waitFor } from '@testing-library/react';
import { useRealtimeRoom } from './use-realtime-room.js';

class FakeSocket {
  static last: FakeSocket | null = null;
  readonly sent: unknown[] = [];
  onmessage: ((data: string) => void) | null = null;
  constructor() {
    FakeSocket.last = this;
  }
}

describe('useRealtimeRoom', () => {
  it('starts connecting and asks the caller for the url exactly once', async () => {
    let calls = 0;
    const resolveUrl = async () => {
      calls += 1;
      return 'wss://room/ws?token=t';
    };

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl }));

    expect(result.current.status).toBe('connecting');
    await waitFor(() => expect(calls).toBe(1));
  });

  it('reports an error status when the url cannot be resolved', async () => {
    const { result } = renderHook(() =>
      useRealtimeRoom({
        resolveUrl: async () => {
          throw new Error('no ticket');
        },
      }),
    );

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('generic');
  });

  it('leaves on demand', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: async () => 'wss://room/ws' }));

    act(() => result.current.leave());

    await waitFor(() => expect(result.current.status).toBe('left'));
  });
});
```

- [ ] **Step 4: Run it and watch it fail**

```bash
npx nx test @zeroxsolutions/realtime-client
```

Expected: FAIL with `Failed to resolve import "./use-realtime-room.js"`.

- [ ] **Step 5: Write the hook**

Port the body of the source hook read in Step 2, with exactly these three changes and no others:

1. The signature becomes:

```ts
export interface UseRealtimeRoomOptions {
  /** Resolve the presigned WebSocket URL. The product issues the ticket; this hook never calls an endpoint. */
  readonly resolveUrl: () => Promise<string>;
  /**
   * Which advertised tracks to pull. `true` subscribes to every one, which makes egress N(N-1) in a room of
   * N - a cost the product owns, so a predicate narrows it.
   *
   * @defaultValue true
   */
  readonly autoSubscribe?: boolean | ((track: RemoteTrack) => boolean);
}

export function useRealtimeRoom(options: UseRealtimeRoomOptions): RoomConnection;
```

2. Every `useRoomTicket(...)`/`resolveTicketUrl()` call site becomes `options.resolveUrl()`.

3. The `track-available` branch - which in the source is an unconditional `void subscribe(message.track)` -
   consults the policy first:

```ts
const wanted =
  options.autoSubscribe === undefined ||
  options.autoSubscribe === true ||
  (typeof options.autoSubscribe === 'function' && options.autoSubscribe(message.track));
if (wanted) {
  void subscribe(message.track);
}
```

Drop the `ApiError` import; a failure to resolve the URL maps to `error: 'generic'` unless the thrown value
carries a numeric `status` of 403, which maps to `'forbidden'`.

- [ ] **Step 6: Write the barrel and the entry**

```ts
// src/lib/react/index.ts
export * from './use-realtime-room.js';
// src/react.ts
export * from './lib/react/index.js';
```

- [ ] **Step 7: Run the specs**

```bash
npx nx test @zeroxsolutions/realtime-client
```

Expected: PASS, all three new cases green.

- [ ] **Step 8: Add the subpath, gate, commit**

```jsonc
"./react": { "types": "./dist/react.d.ts", "import": "./dist/react.js", "default": "./dist/react.js" }
```

```bash
pnpm nx run-many -t lint typecheck build test
ls packages/realtime-client/dist/react.js
git add packages/realtime-client pnpm-lock.yaml
git commit -m "feat(realtime-client): add the React binding behind ./react

Why: the product's hook is 237 lines of connection lifecycle wrapped around two
product calls - issue a ticket, name a room. Taking the url as a thunk leaves the
product three lines and moves the rest here.

autoSubscribe is what let the lifecycle move at all: the source subscribes to
every advertised track unconditionally, which is N(N-1) egress in a room of N.
That is a cost decision, and a knob hands it back without keeping the lifecycle
hostage to it."
```

---

## Task 8: `realtime-client` README and release readiness

**Files:**

- Create: `packages/realtime-client/README.md`
- Modify: `README.md` (root package table)

- [ ] **Step 1: Write the package README**

Cover: the two subpaths; a `.` example using `createRealtimeClient`; a `./react` example showing the product
supplying `resolveUrl`; the `autoSubscribe` cost note; and why `@zeroxsolutions/realtime` is a peer.

- [ ] **Step 2: Add the root README row**

```
| [`realtime-client`](./packages/realtime-client) | `.` `./react` | The browser half of the realtime room: the signaling transport, the room-state reducer and local-track helpers (`.`); the `useRealtimeRoom` binding (`./react`). Peers on `realtime` so one wire contract cannot be satisfied by two versions. |
```

- [ ] **Step 3: Delete both `dist/` directories**

```bash
rm -rf packages/realtime/dist packages/realtime-client/dist
pnpm nx run-many -t build
```

`tsc --build` never removes an orphaned output, and `nx release` publishes whatever `dist/` holds. Both
packages have had files moved between directories during this plan, so a stale `.js` from an earlier task
would otherwise ship. `typeid@0.2.0` shipped exactly that.

- [ ] **Step 4: Gate on a clean tree and commit**

```bash
git status --short          # must be empty except the two files this task adds
pnpm nx run-many -t lint typecheck build test
git add packages/realtime-client/README.md README.md
git commit -m "docs(realtime-client): document the package and its React binding

Why: the root table is where a product learns a package exists, and a peer range
nobody explains gets converted to a dependency by the next person to see the
install warning."
```

- [ ] **Step 5: Report release readiness - do NOT release**

Print, for a human to act on:

```bash
git log --oneline -12
npx nx release --dry-run
```

Read the VERSIONING half of the dry-run output, not the publish half: the publish half reports every
project as "skipped, vX already published", which reads as "not in this release" and only means the version
file has not moved. Releasing is a human step outside this plan.

---

## Self-Review

**Spec coverage.** `.` -> Task 1. `./server` (machine, reducers, port) -> Tasks 2 and 3. `./cloudflare`
(SFU, `RealtimeRoom`, `realtimeUpgrade`) -> Task 4. The no-Cloudflare-in-`./server` constraint -> Task 4
Step 3, as a spec with a control case. The unknown-frame guarantee -> Task 1 Step 5 and Task 3 Step 2. The
separate client package with jsdom and a peer range -> Task 6. `./react` with `autoSubscribe` -> Task 7. No
table, no ORM, no CLI -> Global Constraints, and no task adds drizzle. `rm -rf dist` before release ->
Task 8 Step 3. READMEs -> Tasks 5 and 8.

**Not covered here, by design:** the classify-side migration (spec steps 2, 4, 6 and 7, including deleting
`packages/room-protocol` and `packages/rooms/src/room-key/`). Those belong to a second plan against a
second repo, and one of them is blocked on another branch.

**Type consistency.** `PresenceConnection`, `Dispatch`, `DispatchAudience` are defined once in Task 2 and
consumed unchanged in Tasks 3 and 4. `IRealtimeProvider` is defined in Task 3 Step 1 and implemented in
Task 4 Step 2. `Realtime` and `FrameResult` are defined in Task 3 Step 4 and consumed in Task 4 Step 6 -
`RealtimeRoom` reads `result.connection`, `result.dispatches` and `result.close`, all three of which
`FrameResult` declares. `RoomConnection` is defined in Task 7 Step 2 and returned by `useRealtimeRoom` in
Step 5.

**One behaviour change from the source, deliberate.** Classify's `leave` calls `depart` before closing,
which sends departure dispatches with `excludeOrigin`. The machine returns `close` and the transport applies
it after `execute(..., excludeOrigin=true)`, which is the same ordering. Task 3's fifth case pins it.
