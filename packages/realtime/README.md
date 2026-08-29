# @zeroxsolutions/realtime

The WebRTC SFU room mechanism: the signaling wire contract between client and server, a
runtime-free room session machine that brokers media negotiation frames, and the Cloudflare
Realtime provider impl with its Durable Object base and the WebSocket upgrade hop.

## Entry points

Three subpaths, each for a different audience.

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/realtime` | SPA, server, Cloudflare Workers | The signaling wire contract (`ClientMessage` and `ServerMessage`) the SFU broker understands, and the `Participant` shape. |
| `@zeroxsolutions/realtime/server` | Any server runtime (Node, Deno, Bun, ...) | The room session machine `createRealtime(config: RealtimeConfig)` that returns `Realtime`, and `IRealtimeProvider` - the port the machine talks through. A spec enforces that `./server` names no Cloudflare type anywhere it reaches. |
| `@zeroxsolutions/realtime/cloudflare` | Cloudflare Workers only | `cloudflareRealtime(config)` - the SFU control API wrapper; `RealtimeRoom` - the Durable Object base; `realtimeUpgrade(config)` - the routing hop that gets the raw WebSocket upgrade to the room object. |

## Wiring example

```ts
import { createRealtime, type Realtime } from '@zeroxsolutions/realtime/server';
import { cloudflareRealtime, RealtimeRoom } from '@zeroxsolutions/realtime/cloudflare';

type AppBindings = { APP_ID: string; APP_SECRET: string };

export class SignalingRoom extends RealtimeRoom<AppBindings> {
  protected override realtime(env: AppBindings): Realtime {
    return createRealtime({
      provider: cloudflareRealtime({ appId: env.APP_ID, appSecret: env.APP_SECRET }),
      identity: { header: 'X-Room-User-Id' },
    });
  }
}
```

A client establishes a WebSocket connection through a routing hop: `realtimeUpgrade({ room: env.ROOM })`
returns a handler that takes a request and a room key, checks for the upgrade header, and dispatches to
the room Durable Object by name. `room` is the Durable Object *namespace binding* -
`"durable_objects": { "bindings": [{ "name": "ROOM", "class_name": "SignalingRoom" }] }` in
`wrangler.jsonc` - not the class the binding points at.

## Refused frames

Every refusal is an error frame on an open connection. Never a close, never a throw.

| Frame | Answer |
| --- | --- |
| one that does not parse against the signaling schema | `{ type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' }` - a frame that arrives later must not change behavior as a result |
| a `subscribe` naming a track the room never advertised to the caller | `{ type: 'error', code: 'unknown-track', detail: 'no such track in this room' }` - which SFU session and track a pull reaches the provider with is the room's to determine, not the caller's |
| one the SFU refuses | `{ type: 'error', code: 'media-failed', detail: '<publish\|subscribe\|renegotiate> negotiation failed' }` - a failed negotiation is recoverable, so the room stays up |

## What it does not own

The package owns no database table, no migration, no ORM integration, and no CLI - a product
stores what it chooses about who joined, who left, and what they did. The machine brokers
frames; storage is the product's decision.
