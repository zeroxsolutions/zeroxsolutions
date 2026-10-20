# @zeroxsolutions/realtime

The WebRTC SFU room mechanism: the signaling wire contract between client and server, a
runtime-free room session machine that brokers media negotiation frames, and the Cloudflare
Realtime provider impl with its Durable Object base and the WebSocket upgrade hop.

## Entry points

Three subpaths, each for a different audience. Each publishes exactly what this table names; anything else
in the package is internal and moves without a breaking release. `./cloudflare` is offered under the
`workerd` condition alone, so a runtime that cannot load `cloudflare:workers` fails to resolve it rather
than failing on its first line.

| Import                                | Use in                                    | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@zeroxsolutions/realtime`            | SPA, server, Cloudflare Workers           | The signaling wire contract the SFU broker understands - `clientMessageSchema` / `ClientMessage`, `serverMessageSchema` / `ServerMessage`, `negotiationContextSchema` / `NegotiationContext` - and the shapes its frames carry: `Participant`, `RemoteTrack`, `LocalTrack` and `SubscribedTrack`, each with its schema.                                                                                                                                                                                                                                                                                                                                            |
| `@zeroxsolutions/realtime/server`     | Any server runtime (Node, Deno, Bun, ...) | The room session machine `createRealtime(config: RealtimeConfig)` that returns `Realtime`, its `FrameResult`, the `PresenceConnection` a transport stores and the `Dispatch` / `DispatchAudience` it executes, and `IRealtimeProvider` with the input and result types it names. Plus the caller-identity contract the room admits a participant by - `isCallerId(value)`, the `MAX_USER_ID_LENGTH` that bounds one, and the `RealtimeIdentityRejected` a rejected id raises, which is the class an error map keys on. A spec enforces that `./server` names no Cloudflare type anywhere it reaches, and that it publishes those four and nothing else at runtime. |
| `@zeroxsolutions/realtime/cloudflare` | Cloudflare Workers only                   | `cloudflareRealtime(config)` - the SFU control API wrapper, with the `CloudflareRealtimeProvider` behind it and the `RealtimeCallFailed` it throws; `RealtimeRoom` - the Durable Object base; `realtimeUpgrade(config)` and `RealtimeUpgradeTarget` - the routing hop that stamps the caller onto the raw WebSocket upgrade and gets it to the room object; and the `RealtimeIdentityRejected` and `MAX_USER_ID_LENGTH` that `./server` also publishes, from the one module, so a class caught here is the class matched there.                                                                                                                                    |

## Wiring example

```ts
import { createRealtime, type Realtime } from '@zeroxsolutions/realtime/server';
import { cloudflareRealtime, RealtimeRoom } from '@zeroxsolutions/realtime/cloudflare';

type AppBindings = { APP_ID: string; APP_SECRET: string };

export class SignalingRoom extends RealtimeRoom<AppBindings> {
  protected override realtime(env: AppBindings): Realtime {
    return createRealtime({
      provider: cloudflareRealtime({ appId: env.APP_ID, appSecret: env.APP_SECRET }),
    });
  }
}
```

A client reaches that room through the routing hop. `realtimeUpgrade({ room: env.ROOM })` returns a
handler taking the request plus `{ key, userId }`: it checks the upgrade header, stamps `userId` onto the
forwarded request, and dispatches to the room Durable Object named by `key`.

```ts
import { realtimeUpgrade } from '@zeroxsolutions/realtime/cloudflare';

export default {
  async fetch(request: Request, env: AppBindings): Promise<Response> {
    const session = await authorize(request); // the product's own authorization, whatever it is
    if (!session) {
      return new Response('Unauthorized', { status: 401 });
    }
    const upgrade = realtimeUpgrade({ room: env.ROOM });
    return upgrade(request, { key: `session:${session.roomId}`, userId: session.userId });
  },
};
```

`userId` is the room's only source of participant identity, and must be 1 to 256 printable ASCII
characters (U+0021 to U+007E) with no space - `realtimeUpgrade` throws `RealtimeIdentityRejected` rather
than let a value no HTTP header can carry reach the platform as a `TypeError`. Ask `isCallerId(value)`
before you get there, and read the bound off `MAX_USER_ID_LENGTH`; both come from `./server`, so a route
module on any runtime states the contract rather than transcribing the pattern. The hop carries it in an
internal header the room reads, replacing any value the client put there, and an upgrade that reaches the
room without one meeting that contract is refused 401.

**Keep this hop the only path to the namespace binding.** The room verifies that header's presence, not
its provenance: nothing marks a request as having come through `realtimeUpgrade`, so a worker calling
`env.ROOM.get(id).fetch(request)` itself hands the client's own header straight through. That is the
consumer's invariant to hold, and no signature can hold it for them.

`room` is the Durable Object _namespace binding_ -
`"durable_objects": { "bindings": [{ "name": "ROOM", "class_name": "SignalingRoom" }] }` in
`wrangler.jsonc` - not the class the binding points at.

## Refused frames

Every refusal is an error frame on an open connection. Never a close, never a throw.

| Frame                                                                       | Answer                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| one that does not parse against the signaling schema                        | `{ type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' }` - a frame that arrives later must not change behavior as a result                                                                                                                                                                             |
| a `subscribe` naming a track the room never advertised to the caller        | `{ type: 'error', code: 'unknown-track', detail: 'no such track in this room' }` - which SFU session and track a pull reaches the provider with is the room's to determine, not the caller's                                                                                                                                     |
| a `publish`, `subscribe` or `renegotiate` from a socket that has not joined | `{ type: 'error', code: 'not-joined', detail: 'join the room before this frame' }` - media is for the room's members, and a socket that only opened is in no roster, so it may neither pull what the room advertised nor advertise anything itself. `join` and `leave` stay open to it, or an abandoned socket could never close |
| one the SFU refuses                                                         | `{ type: 'error', code: 'media-failed', detail: '<publish\|subscribe\|renegotiate> negotiation failed' }` - a failed negotiation is recoverable, so the room stays up                                                                                                                                                            |
| a `publish` taking the connection past the tracks it may advertise          | `{ type: 'error', code: 'track-limit', detail: 'too many published tracks on this connection' }` - a connection's tracks are advertised until its socket drops and nothing removes one, so the table is bounded where it grows                                                                                                   |

The schema also bounds what one frame may carry: an SDP up to 65536 code units, at most 8 track
descriptors on a publish and 8 advertised per connection, ids and track names up to 128 code units, and an
SDP `mid` up to 16. Every frame and every shape nested in one is strict, so a key the contract does not
declare is refused rather than dropped - a `subscribe` echoing back the four-field advertisement it is
answering names two slots the room determines, and is refused for them. The whole frame is bounded too, at
131072 code units, checked before it is parsed - otherwise each of those figures bounds only a member the
parser has already built. A frame over any of them does not parse, so it draws the `bad-message` answer.

**Every figure above is a count of UTF-16 code units, on both transports.** That is what `String.length` and
so `z.string().max()` count, and a binary frame is decoded before it is measured rather than weighed in
bytes - otherwise the two disagree about the same frame, since only ASCII costs one byte per code unit. An
SDP of 65536 CJK code points is 65536 code units and 196608 bytes: schema-legal, and a frame carrying it is
accepted whether the client sent it as text or as bytes.

## One frame at a time

A room handles one signaling frame to completion before the next is delivered to it, its own other
sockets included. `webSocketMessage` reads the socket's attachment, awaits the SFU and writes the
attachment back, and only a STORAGE operation closes a Durable Object's input gate - a `fetch` does
not, and `serializeAttachment` is not one either. So the handler runs inside
`ctx.blockConcurrencyWhile`.

That is what makes the advertised-track cap hold, and what makes every `track-available` the room
sends one its own table will honour on a pull. Gating publish on membership is not enough on its own,
which is what an earlier round claimed: measured under workerd, five publishes sent back to back on
one joined socket each passed the cap check against a table none of them had written yet, so 40
tracks reached the SFU and 40 advertisements reached the peers against a table holding 8 - and 32 of
those advertisements would have answered `unknown-track`.

The cost is that the block is object-wide, so a second participant's frame waits behind the first
participant's SFU round trip: a room's signaling throughput is one SFU round trip per frame. A room
carries signaling only - media never passes through it - but that is the ceiling to size one against.

## Deployment order

**Ship `@zeroxsolutions/realtime-client` before this package, never the other way round.** A room
running the current wire contract refuses every `subscribe` a client built before it sends: that
client echoed back the whole four-field advertisement it was answering, and `subscribedTrackSchema`
now refuses an undeclared key rather than trimming it. The answer is `bad-message` on an open
connection, so nothing crashes and no error reaches a log - every participant joins, publishes, and
appears in the roster, and no participant ever receives another's media.

The reverse pairing is safe: a client sending the two fields is accepted by a room whose schema
trimmed the other two anyway.

Nothing enforces the order. `@zeroxsolutions/realtime` is a peer dependency of the client, so an app
resolves one copy of the wire contract at install time - but the room it opens a socket to is
deployed separately, and no install-time constraint says which version is on the other end.

## What it does not own

The package owns no database table, no migration, no ORM integration, and no CLI - a product
stores what it chooses about who joined, who left, and what they did. The machine brokers
frames; storage is the product's decision.
