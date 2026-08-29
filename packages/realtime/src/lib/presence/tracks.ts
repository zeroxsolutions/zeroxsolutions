import type { LocalTrack, Participant, RemoteTrack } from '../protocol/index.js';
import { isInRoom } from './roster.js';
import type { Dispatch, PresenceConnection } from './types.js';

/** The pure track-table reducer - it touches no SFU and no binding, which leaves the Durable Object the one I/O seam. */

/** Map a publisher's local track descriptors to the pullable remote tracks the room advertises. */
export function recordPublishedTracks(owner: Participant, tracks: readonly LocalTrack[]): RemoteTrack[] {
  return tracks.map((track) => ({
    ownerUserId: owner.userId,
    sfuSessionId: owner.sfuSessionId,
    trackName: track.trackName,
    kind: track.kind,
  }));
}

/** The room track table: every joined connection's published tracks, in registration order. */
export function publishedTracksOf(connections: readonly PresenceConnection[]): RemoteTrack[] {
  return connections
    .filter((connection) => isInRoom(connection))
    .flatMap((connection) => [...connection.publishedTracks]);
}

/** The dispatches for a successful publish: the SFU's answer to the publisher, then the track to the rest. */
export function publishDispatches(published: readonly RemoteTrack[], answerSdp: string): Dispatch[] {
  return [
    { audience: 'self', message: { type: 'answer', context: 'publish', sdp: answerSdp } },
    ...published.map((track): Dispatch => ({ audience: 'others', message: { type: 'track-available', track } })),
  ];
}

/** The dispatches telling a just-joined participant about the tracks already published in the room. */
export function existingTracksDispatches(tracks: readonly RemoteTrack[]): Dispatch[] {
  return tracks.map((track) => ({
    audience: 'self',
    message: { type: 'track-available', track },
  }));
}

/** The dispatch for a subscribe pull: despite the `answer` type its `sdp` is the SFU's OFFER, so the client answers it and renegotiates. */
export function subscribeDispatches(offerSdp: string): Dispatch[] {
  return [{ audience: 'self', message: { type: 'answer', context: 'subscribe', sdp: offerSdp } }];
}

/** The dispatch acknowledging a renegotiate; the SFU returns no body, so this carries only the ack. */
export function renegotiateDispatches(sdp: string): Dispatch[] {
  return [{ audience: 'self', message: { type: 'answer', context: 'renegotiate', sdp } }];
}
