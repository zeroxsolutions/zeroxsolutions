# @zeroxsolutions/realtime-client

The browser half of the realtime room: a caller-driven WebSocket adapter over the gateway
signaling channel, a pure reducer that folds inbound frames into room state, local-track
description helpers, and a React binding that owns the whole connection lifecycle.

## Install

```sh
pnpm add @zeroxsolutions/realtime-client
```

## Entry points

Two subpaths.

| Import                                  | Use in                                  | What it holds                                                                                                                                                                                                                                                                       |
| --------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@zeroxsolutions/realtime-client`       | Any browser-side caller, framework-free | `SignalingClient` (a WebSocket adapter class), `parseServerFrame`, `reduceRoomState`, `initialRoomState`, `describeLocalTracks`, and the `RoomState` / `SignalingHandlers` / `SendOutcome` types.                                                                                   |
| `@zeroxsolutions/realtime-client/react` | A React app                             | `useRealtimeRoom(options)` - the connection lifecycle owner: it resolves the ticket URL, opens the socket, negotiates the peer connection, and tears both down on leave or unmount. Plus `UseRealtimeRoomOptions`, `RoomConnection`, `RoomConnectionStatus`, `RoomConnectionError`. |

`react` is a peer dependency marked optional, so `.` installs without pulling it in - only
`./react` needs it at runtime.

## The framework-free half

`SignalingClient` is a thin adapter the caller drives directly, not an owning facade: it opens
the socket, and the caller feeds every inbound message through `reduceRoomState` to fold it
into `RoomState`.

```ts
import { SignalingClient, reduceRoomState, initialRoomState, type RoomState } from '@zeroxsolutions/realtime-client';

let state: RoomState = initialRoomState;
const socket = new SignalingClient(ticketUrl, {
  onOpen: () => socket.send({ type: 'join' }),
  onMessage: (message) => {
    state = reduceRoomState(state, message);
  },
});

declare const ticketUrl: string;
```

`reduceRoomState` is pure and idempotent for presence, so replaying a message a reconnect
already delivered cannot corrupt the roster.

`send` returns a `SendOutcome` - `'sent'`, `'not-open'`, or `'invalid-frame'` - and never throws or
closes the channel. It parses every outbound frame against the same `clientMessageSchema` the room
parses it with, so a frame the room would answer `bad-message` to does not reach the wire and the
caller is told why. TypeScript does not catch that class at the call site: excess-property checking
does not reach a value passed by reference, so a whole `RemoteTrack` handed to a `subscribe` frame
compiles. `'not-open'` is the one worth resending once the socket opens; `'invalid-frame'` never is.

## The React half

`useRealtimeRoom` owns the whole connection - media, peer connection and signaling socket alike.
The product supplies only `resolveUrl`; how the ticket is fetched is the product's concern, not
the hook's - it never calls an endpoint itself.

```ts
import { useRealtimeRoom, type RoomConnection } from '@zeroxsolutions/realtime-client/react';

export function useClassroomConnection(sessionId: string): RoomConnection {
  return useRealtimeRoom({
    resolveUrl: () => fetchRoomTicket(sessionId).then((ticket) => ticket.url),
  });
}

declare function fetchRoomTicket(sessionId: string): Promise<{ url: string }>;
```

### `autoSubscribe` and its cost

`track-available` fires once per remote track a room advertises. Left at its default (`true`),
`useRealtimeRoom` subscribes to every one - egress that grows `N(N-1)` in a room of `N`, since
every participant pulls every other participant's tracks. Pass a predicate to narrow it:

```ts
import { useRealtimeRoom, type RoomConnection } from '@zeroxsolutions/realtime-client/react';

export function useActiveSpeakerRoom(activeSpeakerId: string): RoomConnection {
  return useRealtimeRoom({
    resolveUrl,
    autoSubscribe: (track) => track.ownerUserId === activeSpeakerId,
  });
}

declare const resolveUrl: () => Promise<string>;
```

That is a cost decision, not a correctness one - the default is correct-and-simple, and the
knob only matters once egress does.

## Why `@zeroxsolutions/realtime` is a peer dependency

`realtime-client` speaks the wire contract `@zeroxsolutions/realtime` defines - `ClientMessage`,
`ServerMessage`, `Participant`, `RemoteTrack`. Two packages can drift across one wire contract:
a client at `0.3` talking to a server still on `0.1` fails at the socket, not at install time.
A peer dependency turns that into an install-time constraint instead of a runtime surprise - a
consuming app resolves one copy of the protocol types, at a version both packages agree on, and
a mismatched range fails `pnpm install` rather than a WebSocket handshake in production.

The range spans two majors - `>=0.1.0 <0.3.0` - because the two packages version independently and
`nx release` refuses a release whose new version falls outside it. That is a versioning bound, not a
compatibility claim. `@zeroxsolutions/realtime` has exactly one published version, `0.2.0`, so there
is no `0.1.x` room; what decides whether a pairing works is the section below.

## Deployment order

**A room and a client that disagree about the wire fail silently, so read the direction of the
change before choosing an order.** A refused frame answers `bad-message` on an open connection:
nothing crashes and no error reaches a log, every participant joins, publishes and appears in the
roster, and no participant ever receives another's media.

The change behind `0.2.0` is breaking in BOTH directions, so a room and a client across it land in
one deploy. `subscribedTrackSchema` became a strict two-field object where it had been a four-field
one, and neither payload survives the other's schema:

| a `subscribe` carrying       | a `0.2.x` room                | a four-field room                    |
| ---------------------------- | ----------------------------- | ------------------------------------ |
| `{sfuSessionId, trackName}`  | accepted                      | refused - `invalid_type ownerUserId` |
| the four-field advertisement | refused - `unrecognized_keys` | accepted                             |

An order exists only where one side accepts strictly more than the other sends. Widening what a
room accepts lets the room go first; narrowing it, or making a field required, leaves no safe point
in between.

Nothing enforces the order. The peer dependency above resolves one copy of the wire contract inside
the app's own bundle; the room the app opens a socket to is deployed separately, and no install-time
constraint says which version is on the other end.

## What it does not own

No table, no migration, no ORM, no CLI. Who joined a room, who left, and what a product records
about it is the product's decision; this package only carries frames and media between the
browser and the gateway.
