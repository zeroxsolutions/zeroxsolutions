import type { Participant, RemoteTrack, ServerMessage } from '../protocol/index.js';

/** The per-connection state attached to each hibernatable WebSocket, so the roster and track table are rebuilt from `ctx.getWebSockets()` on wake. */
export interface PresenceConnection {
  readonly participant: Participant;
  readonly joined: boolean;
  readonly publishedTracks: readonly RemoteTrack[];
}

/** Who a reduced Dispatch reaches: the originating socket alone (`self`), every socket in the room (`broadcast`), or every socket but the origin (`others`). */
export type DispatchAudience = 'self' | 'broadcast' | 'others';

/** One reduced outbound instruction the Room Durable Object executes: a server message and its audience. */
export interface Dispatch {
  readonly audience: DispatchAudience;
  readonly message: ServerMessage;
}
