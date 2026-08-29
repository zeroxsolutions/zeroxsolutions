# @zeroxsolutions/realtime

The WebRTC SFU room mechanism: the signaling wire contract between client and server, a
runtime-free room session machine that brokers media negotiation frames, and the Cloudflare
Realtime provider impl with its Durable Object base and the WebSocket upgrade hop.

## Entry points

Three subpaths, each for a different audience.

| Import | Use in | What it holds |
| --- | --- | --- |
| `@zeroxsolutions/realtime` | SPA, server, Cloudflare Workers | The signaling wire contract (`ClientMessage` and `ServerMessage`) the SFU broker understands, the `Participant` shape, and `IRealtimeProvider` - the port the machine talks through. |
| `@zeroxsolutions/realtime/server` | Any server runtime (Node, Deno, Bun, ...) | The room session machine `createRealtime(config: RealtimeConfig)` that returns `Realtime` - no Cloudflare types at all. A spec enforces that `./server` names only a single runtime. |
| `@zeroxsolutions/realtime/cloudflare` | Cloudflare Workers only | `cloudflareRealtime(config)` - the SFU control API wrapper; `RealtimeRoom` - the Durable Object base; `realtimeUpgrade(config)` - the routing hop that gets the raw WebSocket upgrade to the room object. |

## Wiring example

```ts
import { createRealtime, type Realtime } from '@zeroxsolutions/realtime/server';
import { cloudflareRealtime, RealtimeRoom } from '@zeroxsolutions/realtime/cloudflare';

type AppBindings = { Bindings: { APP_ID: string; APP_SECRET: string } };

export class SignalingRoom extends RealtimeRoom<AppBindings> {
  protected override realtime(env: AppBindings): Realtime {
    return createRealtime({
      provider: cloudflareRealtime({ appId: env.APP_ID, appSecret: env.APP_SECRET }),
      identity: { header: 'X-Room-User-Id' },
    });
  }
}
```

A client establishes a WebSocket connection through a routing hop: `realtimeUpgrade({ room: env.SignalingRoom })`
returns a handler that takes a request and a room key, checks for the upgrade header, and dispatches to
the room Durable Object by name.

## Unrecognized frames

When a frame does not parse against the signaling schema, the machine answers with
`{ type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' }`.
The connection stays open - a frame that arrives later must not change behavior as a result.
Never a close, never a throw.

## What it does not own

The package owns no database table, no migration, no ORM integration, and no CLI - a product
stores what it chooses about who joined, who left, and what they did. The machine brokers
frames; storage is the product's decision.
