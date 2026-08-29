import {
  clientMessageSchema,
  MAX_ADVERTISED_TRACKS,
  type ClientMessage,
  type Participant,
  type RemoteTrack,
  type SubscribedTrack,
} from '../protocol/index.js';
import type { IRealtimeProvider } from '../provider/index.js';
import {
  departureDispatches,
  existingTracksDispatches,
  isInRoom,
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
}

/** The room session machine: a frame plus the room's current connections in, dispatches out. Holds no socket and no state. */
export interface Realtime {
  /** Provision the SFU session a joining caller publishes on. The caller is the transport's to resolve; the machine never reads one from a frame. */
  admit(userId: string): Promise<Participant>;
  onFrame(frame: unknown, connection: PresenceConnection, others: readonly PresenceConnection[]): Promise<FrameResult>;
  onDropped(connection: PresenceConnection, others: readonly PresenceConnection[]): Dispatch[];
}

const selfError = (code: string, detail: string): Dispatch[] => [
  { audience: 'self', message: { type: 'error', code, detail } },
];

/** Whether the room advertised the track a pull names. The SFU session and track name are compared because they are the pair that reaches the provider. */
const advertises = (tracks: readonly RemoteTrack[], wanted: SubscribedTrack): boolean =>
  tracks.some((track) => track.sfuSessionId === wanted.sfuSessionId && track.trackName === wanted.trackName);

export function createRealtime(config: RealtimeConfig): Realtime {
  const { provider } = config;

  async function broker(
    frame: MediaFrame,
    connection: PresenceConnection,
    others: readonly PresenceConnection[],
  ): Promise<FrameResult> {
    // Media is for the room's members. A socket that only opened is in no roster and its tracks are in no
    // track table, so without this it both pulls every advertised stream while invisible to everyone, and
    // advertises tracks the room then refuses every pull of - two halves of one missing membership check.
    if (!isInRoom(connection)) {
      return { dispatches: selfError('not-joined', 'join the room before this frame') };
    }
    const { sfuSessionId } = connection.participant;
    try {
      switch (frame.type) {
        case 'publish': {
          // Nothing removes an entry from a connection's table - it is advertised until the socket drops - so
          // without this a sequence of publishes grows the roster's track list for every member of the room.
          if (connection.publishedTracks.length + frame.tracks.length > MAX_ADVERTISED_TRACKS) {
            return { dispatches: selfError('track-limit', 'too many published tracks on this connection') };
          }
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
          // The frame's own `sfuSessionId` and `trackName` are the room's to determine, never the caller's:
          // it may only pull what the room advertised to it, which is the same table `join` sends. Without
          // this the pair goes straight to the SFU, so a participant reaches any track in the app whose
          // session and name it can guess or saw in a room it has since left.
          if (!advertises(publishedTracksOf(others), frame.track)) {
            return { dispatches: selfError('unknown-track', 'no such track in this room') };
          }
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
    async admit(userId): Promise<Participant> {
      const session = await provider.createSession();
      return {
        userId,
        // The display name lives on the auth provider's record, which only the gateway holds.
        displayName: userId,
        sfuSessionId: session.sessionId,
      };
    },

    async onFrame(frame, connection, others): Promise<FrameResult> {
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
          return broker(message, connection, others);
      }
    },

    onDropped(connection, others): Dispatch[] {
      if (!connection.joined) {
        return [];
      }
      return departureDispatches(connection.participant, rosterOf(others));
    },
  };
}
