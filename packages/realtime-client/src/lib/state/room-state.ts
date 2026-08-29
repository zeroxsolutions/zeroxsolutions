import type { RemoteTrack, ServerMessage } from '@zeroxsolutions/realtime';

import type { RoomState } from './types.js';

/** The empty room before the `welcome` handshake. */
export const initialRoomState: RoomState = { self: null, roster: [], remoteTracks: [] };

/** Whether a remote track is already in state - the SFU session + track name are its identity. */
function hasTrack(tracks: readonly RemoteTrack[], track: RemoteTrack): boolean {
  return tracks.some((t) => t.sfuSessionId === track.sfuSessionId && t.trackName === track.trackName);
}

/** Apply one inbound signaling message to the room state, the pure heart of the client; idempotent for presence, so a reconnection replay cannot corrupt the roster. */
export function reduceRoomState(state: RoomState, message: ServerMessage): RoomState {
  switch (message.type) {
    case 'welcome':
      return { ...state, self: message.self, roster: message.roster };
    case 'roster':
      return { ...state, roster: message.roster };
    case 'track-available':
      return hasTrack(state.remoteTracks, message.track)
        ? state
        : { ...state, remoteTracks: [...state.remoteTracks, message.track] };
    case 'participant-left':
      return {
        ...state,
        roster: state.roster.filter((participant) => participant.userId !== message.userId),
        remoteTracks: state.remoteTracks.filter((track) => track.ownerUserId !== message.userId),
      };
    case 'answer':
    case 'error':
      return state;
    default:
      return state;
  }
}
