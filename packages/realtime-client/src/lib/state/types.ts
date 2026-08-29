import type { Participant, RemoteTrack } from '@zeroxsolutions/realtime';

/** The room's live presence + published-track state; display state only, the actual MediaStreams and peer connection live in the connection hook. */
export interface RoomState {
  readonly self: Participant | null;
  readonly roster: readonly Participant[];
  readonly remoteTracks: readonly RemoteTrack[];
}
